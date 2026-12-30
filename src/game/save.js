// 存档（M5）：快照、校验、读写 localStorage、应用到运行中的世界。
// 格式见 docs/PLAN.md §5.6：状态字节 + 「唱片 → 槽位」表 + 位姿 + 手牌栈 + 用时 + 技能 + 玩家位姿，
// 数组一律 base64，整份约 133 KB。读档时校验版本、布局 id、数组长度与数值范围。
// 校验不过：手动读档时世界保持原样（main.js 给提示）；启动时发现读不了的旧档则提示原因并清掉，
// 不然每一局开局都会再报一次同样的错（与 PRD「保留旧档」的偏离，记在 docs/CHANGELOG.md 的 M5 段）。

import { SAVE, HAND } from '../config.js';
import { GROUND, IN_HAND, SLOT_OK, SLOT_BAD, IN_TURNTABLE } from './state.js';
import { encodeBytes, decodeFloat32, decodeInt16, decodeUint8 } from '../util/base64.js';

/**
 * @param deps.catalog 目录（唱片数 n）
 * @param deps.layout 货架布局（槽位位姿）
 * @param deps.layouts 预置布局数组 [{ id, poses }]
 * @param deps.useLayout (index) => void 切换当前布局（只改记录，不动物理；物理由 apply / 重开重置）
 * @param deps.turntable 唱片机（v0.3.0）：serialize() / restore()
 */
export function createSave(deps) {
  const { catalog, layout, state, hand, shelf, physics, skills, player, slots, records, flights, hud, layouts, useLayout, turntable } = deps;
  const n = catalog.recordCount;
  const poses = new Float32Array(n * 7);
  const slotOfOut = new Int16Array(n);
  const finalSlot = new Int16Array(n);
  const claimed = new Uint8Array(n);
  const inHand = new Uint8Array(n);

  /** 把当前世界拍成一份存档对象。调用前要保证物理已落定（见 main.js 的 requestSave） */
  function snapshot({ layoutIndex, layoutId, elapsedMs, difficultyId = '', difficultyLabel = '' }) {
    for (let r = 0; r < n; r++) {
      const o = r * 7;
      if (state[r] === GROUND) {
        physics.poseOf(r, poses.subarray(o, o + 7));
      } else {
        // 不在地上的不用位姿（读档时按槽位位姿 / 手牌隐藏处理），填一个单位四元数占位
        poses[o] = poses[o + 1] = poses[o + 2] = 0;
        poses[o + 3] = poses[o + 4] = poses[o + 5] = 0;
        poses[o + 6] = 1;
      }
      slotOfOut[r] = shelf.slotOf[r];
    }
    return {
      v: SAVE.version,
      layoutIndex,
      layoutId,
      difficulty: difficultyId, // v0.9.0：难度 id（老档没有这个字段；难度本身由布局决定）
      savedAt: Date.now(),
      // 槽位列表里显示用的摘要（v0.8.0）：不解析整份存档也能知道这一档是什么进度
      meta: {
        ok: shelf.stats.ok,
        bad: shelf.stats.bad,
        total: n,
        level: skills.snapshot().level,
        layoutName: layouts[layoutIndex].name,
        difficulty: difficultyLabel, // v0.9.0：难度名（给槽位列表显示）
      },
      state: encodeBytes(state),
      slotOf: encodeBytes(slotOfOut),
      poses: encodeBytes(poses),
      hand: hand.stack.slice(), // 栈底 → 栈顶
      elapsedMs: Math.round(elapsedMs),
      skills: skills.serialize(),
      turntable: turntable ? turntable.serialize() : null, // v0.3.0：可选字段，旧档没有 = 唱片机是空的
      player: { x: player.state.x, z: player.state.z, yaw: player.state.yaw, pitch: player.state.pitch },
    };
  }

  /** 校验并解开数组；不合格返回 { err }，合格返回 { st, so, ps, tt } */
  function parse(d) {
    if (!d || typeof d !== 'object') return { err: '存档格式不对' };
    if (d.v !== SAVE.version) return { err: `存档版本是 ${d.v}，当前是 ${SAVE.version}` };
    if (!Number.isInteger(d.layoutIndex) || d.layoutIndex < 0 || d.layoutIndex >= layouts.length) return { err: '存档里的布局不存在' };
    if (d.layoutId !== layouts[d.layoutIndex].id) return { err: '存档里的布局与当前不一致' };
    let st;
    let so;
    let ps;
    try {
      st = decodeUint8(d.state);
      so = decodeInt16(d.slotOf);
      ps = decodeFloat32(d.poses);
    } catch {
      return { err: '存档里的数组解不开' };
    }
    if (st.length !== n || so.length !== n || ps.length !== n * 7) return { err: '存档里的数组长度不对' };
    if (!Array.isArray(d.hand) || d.hand.some((r) => !Number.isInteger(r) || r < 0 || r >= n)) return { err: '存档里的手牌不对' };
    if (!Number.isFinite(d.elapsedMs) || d.elapsedMs < 0) return { err: '存档里的用时不对' };
    const p = d.player;
    if (!p || ![p.x, p.z, p.yaw, p.pitch].every(Number.isFinite)) return { err: '存档里的玩家位置不对' };

    // 唱片机（v0.3.0）：状态字节里「在唱片机里」的唱片必须正好是存档记的那一张，曲目必须在同一张专辑里
    let tt = null;
    let ttCount = 0;
    let ttRecord = -1;
    for (let r = 0; r < n; r++) {
      if (st[r] === IN_TURNTABLE) {
        ttCount++;
        ttRecord = r;
      }
    }
    if (ttCount > 1) return { err: '存档里的唱片机不对' };
    if (ttCount === 1) {
      const t = d.turntable;
      if (!t || typeof t !== 'object' || t.r !== ttRecord) return { err: '存档里的唱片机不对' };
      if (so[ttRecord] >= 0 && so[ttRecord] < n) return { err: '存档里的唱片机不对' };
      const album = catalog.albums[catalog.recordToAlbum[ttRecord]];
      if (!Number.isInteger(t.seq) || t.seq < 0 || t.seq >= album.size) return { err: '存档里的曲目不对' };
      if (typeof t.playing !== 'boolean') return { err: '存档里的唱片机不对' };
      tt = { r: ttRecord, seq: t.seq, playing: t.playing };
    }
    return { st, so, ps, tt };
  }

  /** 把一份校验过的存档应用到运行中的世界；不合格返回错误文字，世界保持原样 */
  function apply(d) {
    const parsed = parse(d);
    if (parsed.err) return parsed.err;
    const { st, so, ps, tt } = parsed;
    useLayout(d.layoutIndex);

    // 1) 状态：以「唱片 → 槽位」表为准（一个槽位只认一张）；不在架上的只可能是地面、手牌或唱片机里
    claimed.fill(0);
    for (let r = 0; r < n; r++) {
      let s = so[r];
      if (!Number.isInteger(s) || s < 0 || s >= n || claimed[s]) s = -1;
      else claimed[s] = 1;
      finalSlot[r] = s;
      state[r] =
        s >= 0
          ? s === r
            ? SLOT_OK
            : SLOT_BAD
          : st[r] === IN_HAND
            ? IN_HAND
            : st[r] === IN_TURNTABLE
              ? IN_TURNTABLE
              : GROUND;
    }
    // 2) 手牌：只留状态是「手牌」的；状态是手牌却不在手牌栈里的，退回地面（否则会凭空消失）
    inHand.fill(0);
    const handList = [];
    for (const r of d.hand) {
      if (state[r] === IN_HAND && !inHand[r] && handList.length < HAND.max) {
        inHand[r] = 1;
        handList.push(r);
      }
    }
    for (let r = 0; r < n; r++) if (state[r] === IN_HAND && !inHand[r]) state[r] = GROUND;

    shelf.restore(finalSlot);
    hand.restore(handList);
    flights.clear();
    skills.restore(d.skills);
    if (turntable) turntable.restore(tt); // v0.3.0：唱片机里的那张唱片（没有就是清空）

    // 3) 物理：地面上的按存档位姿冻结，其余离开物理世界
    physics.reset(ps, state);

    // 4) 渲染：架上的摆到槽位位姿，手牌 / 唱片机里的隐藏（地面上的已由 physics.reset 写回）
    const sp = layout.slotPoses;
    for (let r = 0; r < n; r++) {
      if (state[r] === IN_HAND || state[r] === IN_TURNTABLE) records.hide(r);
      else if (state[r] !== GROUND) {
        const s = shelf.slotOf[r];
        records.setPose(r, sp[s * 7], sp[s * 7 + 1], sp[s * 7 + 2], sp[s * 7 + 3], sp[s * 7 + 4], sp[s * 7 + 5], sp[s * 7 + 6]);
      }
    }
    records.flush();
    slots.sync(shelf);
    player.setPose(d.player.x, d.player.z, d.player.yaw, d.player.pitch);
    hud.setHand(hand);
    hud.setProgress({ ok: shelf.stats.ok, bad: shelf.stats.bad, total: n });
    return null;
  }

  // ───────────── 多槽位读写（v0.8.0）─────────────
  const slotKey = (slot) => `${SAVE.slotPrefix}${slot}`;

  function write(d, slot) {
    try {
      localStorage.setItem(slotKey(slot), JSON.stringify(d));
      return true;
    } catch {
      return false; // 存不下（隐私模式 / 配额）：不打断游戏
    }
  }

  function read(slot) {
    try {
      const s = localStorage.getItem(slotKey(slot));
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  }

  function clear(slot) {
    try {
      localStorage.removeItem(slotKey(slot));
    } catch {
      /* 忽略 */
    }
  }

  /** 最近使用的槽位（自动存档写这里）；读不到就当 1 */
  function lastSlot() {
    try {
      const v = parseInt(localStorage.getItem(SAVE.lastSlotKey) || '', 10);
      return Number.isInteger(v) && v >= 1 && v <= SAVE.slots ? v : 1;
    } catch {
      return 1;
    }
  }

  function setLastSlot(slot) {
    try {
      localStorage.setItem(SAVE.lastSlotKey, String(slot));
    } catch {
      /* 存不下就不记，下次自动存档回落到槽位 1 */
    }
  }

  /** 槽位摘要（给暂停面板的列表用）：{ slot, exists, savedAt, elapsedMs, ok, bad, total, level, layoutName } */
  function describe(slot, d) {
    if (!d || typeof d !== 'object') return { slot, exists: false };
    const m = d.meta && typeof d.meta === 'object' ? d.meta : null;
    return {
      slot,
      exists: true,
      savedAt: Number.isFinite(d.savedAt) ? d.savedAt : 0,
      elapsedMs: Number.isFinite(d.elapsedMs) ? d.elapsedMs : 0,
      ok: m && Number.isFinite(m.ok) ? m.ok : -1,
      bad: m && Number.isFinite(m.bad) ? m.bad : -1,
      total: m && Number.isFinite(m.total) ? m.total : n,
      level: m && Number.isInteger(m.level) ? m.level : 0,
      layoutName: m && typeof m.layoutName === 'string' ? m.layoutName : '',
      difficulty: m && typeof m.difficulty === 'string' ? m.difficulty : '', // v0.9.0：老档没有 = 地震
      layoutId: typeof d.layoutId === 'string' ? d.layoutId : '',
    };
  }

  /** 全部槽位的摘要 */
  function list() {
    const out = [];
    for (let slot = 1; slot <= SAVE.slots; slot++) out.push(describe(slot, read(slot)));
    return out;
  }

  /**
   * 旧单键存档迁移（v0.8.0）：槽位 1 还是空的时候，把旧的 `rsr-save-v1` 挪过去。
   * 槽位 1 已有存档就原样留着旧键（不删、不用）。返回是否真的迁移了。
   */
  function migrate() {
    try {
      const legacy = localStorage.getItem(SAVE.key);
      if (!legacy) return false;
      if (localStorage.getItem(slotKey(1))) return false;
      localStorage.setItem(slotKey(1), legacy);
      localStorage.removeItem(SAVE.key);
      setLastSlot(1);
      return true;
    } catch {
      return false;
    }
  }

  return { snapshot, parse, apply, write, read, clear, lastSlot, setLastSlot, list, describe, migrate };
}
