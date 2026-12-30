// 辅助技能（M4；v0.8.0 重排）：提示①（地上同专辑透视）、提示②（栈顶那张的原位指引）、召唤、幽灵。
// 规则见 docs/PRD.md §7：
//   · 四个技能各 1 级起步、各有独立等级上限（提示① ② 各 10 级、召唤 9 级、幽灵 10 级）；
//   · 提示① ② 各用各的等级算显示时长与冷却（同一条公式：1 级 10 s / 20 s → 满级 30 s / 10 s）；
//   · 召唤只召地上的，架上的（含错放的）召不到；受 10 张手牌上限约束；
//   · 幽灵（v0.8.0）：把手里的唱片归位到各自唯一正确的槽位，再从地上随机找 2～20 张（随等级）归位；
//     手里没有唱片也能放；目标槽位被占的那张跳过；幽灵归位的唱片照常计入专辑完成 → 经验。
// 技能点来自玩家等级（v0.8.0）：每升 1 级给 1 点，points = (等级 − 1) − 已用点数。

import { SKILLS, HAND, DEMO } from '../config.js';
import { GROUND, IN_HAND, SLOT_OK } from './state.js';
import { targetGranularity } from '../gfx/highlight.js';
import { encodeBytes, decodeUint8 } from '../util/base64.js';
import { levelProgress } from './level.js';

const KEYS = ['hint1', 'hint2', 'summon', 'ghost'];
const GRAN_LABEL = { row: '层', cell: '专辑格', slot: '槽位' };

export function createSkills({ catalog, state, hand, physics, records, flights, shelf, player, actions, hud, highlight, layout, slots, spirit, onLevelUp }) {
  const n = catalog.recordCount;
  const sp = layout.slotPoses;
  const level = { hint1: SKILLS.startLevel, hint2: SKILLS.startLevel, summon: SKILLS.startLevel, ghost: SKILLS.startLevel };
  let spent = 0;
  // 累计完成专辑数（某个专辑第一次全部正确归位时计 1 次，之后取回不再回退——否则反复摆放能刷点）
  const everDone = new Uint8Array(catalog.albums.length);
  let everCount = 0;
  let playerLevel = 1; // 玩家等级（由 everCount 推出）

  const cd = { hint1: 0, hint2: 0, summon: 0, ghost: 0 }; // 剩余冷却（秒）
  const cdMax = { hint1: 1, hint2: 1, summon: 1, ghost: 1 }; // 本轮冷却总长（画冷却圈用）
  const show = { hint1: 0, hint2: 0 }; // 剩余显示时长（秒）
  let hint1Album = -1;
  let demoOn = false; // 演示期间技能不可用，也不给技能点（M6）

  // 幽灵（v0.8.0）：待起飞的队列 + 正在飞的张数 + 「这一张正被幽灵处理」的标记
  const ghostJobs = []; // { r, fromHand }
  let ghostGap = 0;
  let ghostFlying = 0;
  let ghostSlot = -1; // 最近一次起飞的唱片要去的槽位（落地后小幽灵停到它前面；v0.9.1）
  let ghostCur = -1; // 正在被幽灵归位的那张唱片（v0.9.1 追评：一张一张来，小幽灵跟着它、蓝框套着它）
  // 技能使用次数（v0.9.1 追评：通关结算用）
  const uses = { hint1: 0, hint2: 0, summon: 0, ghost: 0 };
  const transit = new Uint8Array(n); // 1 = 幽灵已接手（state 还没变，但已经不在物理世界 / 正在飞）

  const cand = [];
  const dist = [];
  const from = new Float32Array(7);
  const tmp = new Float32Array(7);
  let clock = 0;
  let cdToastAt = -1e9;

  /** 提示的显示时长 / 冷却：按该提示自己的等级在 base → top 之间线性取值 */
  const lerpByLevel = (range, k) => {
    const max = SKILLS.max[k];
    const t = max > 1 ? (level[k] - SKILLS.startLevel) / (max - SKILLS.startLevel) : 0;
    return range.base + (range.top - range.base) * t;
  };
  const hintDur = (k) => lerpByLevel(SKILLS.hintDur, k);
  const hintCd = (k) => lerpByLevel(SKILLS.hintCd, k);
  const summonCd = () => SKILLS.summonBase + SKILLS.summonPerLevel * level.summon;
  const ghostCount = () => SKILLS.ghostBase + SKILLS.ghostPerLevel * (level.ghost - SKILLS.startLevel);
  const ghostCd = () => SKILLS.ghostCooldown;
  /** 幽灵正在忙（有排队或正在飞的） */
  const ghostBusy = () => ghostJobs.length > 0 || ghostFlying > 0;
  const points = () => Math.max(0, playerLevel - 1 - spent);
  const topAlbum = () => {
    const r = hand.top();
    return r < 0 ? -1 : catalog.recordToAlbum[r];
  };

  /** 把专辑 a 里还在地上、且没被幽灵接手的唱片收进 cand，返回张数 */
  function groundOf(a) {
    cand.length = 0;
    if (a < 0) return 0;
    const album = catalog.albums[a];
    for (let k = 0; k < album.size; k++) {
      const r = album.first + k;
      if (state[r] === GROUND && !transit[r]) cand.push(r);
    }
    return cand.length;
  }

  function say(text) {
    hud.toast(text);
  }
  function sayCooldown(remain) {
    if (clock - cdToastAt < 1.0) return;
    cdToastAt = clock;
    say(`冷却中，还要 ${remain.toFixed(1)} 秒`);
  }
  function needCard() {
    if (demoOn) {
      say('演示中，技能用不了');
      return true;
    }
    if (hand.top() >= 0) return false;
    say('手上没有唱片，技能用不了');
    return false;
  }

  function refreshProgress() {
    hud.setProgress({ ok: shelf.stats.ok, bad: shelf.stats.bad, total: n });
  }

  /** 清掉冷却、显示时长、高亮与幽灵队列（重开 / 换一批 / 读档） */
  function clearTransient() {
    for (const k of KEYS) cd[k] = 0;
    show.hint1 = show.hint2 = 0;
    hint1Album = -1;
    highlight.hideRecords();
    highlight.hideTarget();
    ghostJobs.length = 0;
    ghostGap = 0;
    ghostFlying = 0;
    ghostSlot = -1;
    ghostCur = -1;
    transit.fill(0);
    if (spirit) spirit.hide();
    if (highlight) highlight.hideGhostTarget();
  }

  /** 提示①：金色透视地上所有同专辑的唱片 */
  function castHint1() {
    if (needCard()) return false;
    if (cd.hint1 > 0) {
      sayCooldown(cd.hint1);
      return false;
    }
    const a = topAlbum();
    const m = groundOf(a);
    if (m === 0) {
      say(`地上已经没有 ${catalog.albums[a].label} 的唱片了`);
      return false;
    }
    hint1Album = a;
    show.hint1 = hintDur('hint1');
    cdMax.hint1 = cd.hint1 = hintCd('hint1');
    say(`高亮唱片：地上有 ${m} 张 ${catalog.albums[a].label} 的唱片`);
    uses.hint1++;
    return true;
  }

  /** 提示②：金色高亮栈顶那张原本该去的货架位置（粒度随等级：层 / 专辑格 / 槽位） */
  function castHint2() {
    if (needCard()) return false;
    if (cd.hint2 > 0) {
      sayCooldown(cd.hint2);
      return false;
    }
    show.hint2 = hintDur('hint2');
    cdMax.hint2 = cd.hint2 = hintCd('hint2');
    const g = targetGranularity(level.hint2);
    say(`高亮货架：${actions.describe(hand.top())} 该去「${GRAN_LABEL[g]}」`);
    uses.hint2++;
    return true;
  }

  /** 召唤：把地上同专辑的 N 张（等级）召到手上，受手牌上限约束；架上的召不到 */
  function castSummon() {
    if (needCard()) return false;
    if (cd.summon > 0) {
      sayCooldown(cd.summon);
      return false;
    }
    const a = topAlbum();
    const m = groundOf(a);
    if (m === 0) {
      say(`地上已经没有 ${catalog.albums[a].label} 的唱片了`);
      return false;
    }
    const room = HAND.max - hand.size();
    if (room <= 0) {
      say(`手牌已满 ${HAND.max} 张，先摆上货架或按 G 丢弃`);
      return false;
    }
    // 离玩家近的优先
    const px = player.state.x;
    const pz = player.state.z;
    dist.length = 0;
    for (let i = 0; i < m; i++) {
      physics.poseOf(cand[i], from);
      dist.push({ r: cand[i], d: Math.hypot(from[0] - px, from[2] - pz) });
    }
    dist.sort((p, q) => p.d - q.d);
    const take = Math.min(level.summon, room, m);
    for (let i = 0; i < take; i++) {
      const { r, d } = dist[i];
      physics.poseOf(r, from);
      physics.take(r); // 离开物理世界 + 解冻周围 → 局部塌落
      state[r] = IN_HAND;
      hand.push(r);
      const dur = Math.min(SKILLS.summonFlyMax, SKILLS.summonFlyBase + SKILLS.summonFlyPerMeter * d);
      const arc = Math.min(SKILLS.summonArcMax, Math.max(SKILLS.summonArcMin, SKILLS.summonArcPerMeter * d));
      flights.start(r, from, actions.handAnchor, dur, () => records.hide(r), arc);
    }
    cdMax.summon = cd.summon = summonCd();
    hud.setHand(hand); // 手牌栈变了，重画手牌栏
    say(`召唤了 ${take} 张 ${catalog.albums[a].label}`);
    uses.summon++;
    return true;
  }

  // ───────────── 幽灵（v0.8.0）─────────────

  /** 槽位 r 正前方 dist 米、高度 y 的位置，朝向与槽位里一致 */
  function frontPose(r, dist, y, out) {
    const face = layout.faces[layout.slotFace[r]];
    out[0] = sp[r * 7] + face.n[0] * dist;
    out[1] = y;
    out[2] = sp[r * 7 + 2] + face.n[2] * dist;
    for (let i = 3; i < 7; i++) out[i] = sp[r * 7 + i];
    return out;
  }

  function slotPose(r, out) {
    for (let i = 0; i < 7; i++) out[i] = sp[r * 7 + i];
    return out;
  }

  /** 幽灵把一张唱片落到它唯一正确的槽位 r */
  function landGhost(r) {
    transit[r] = 0;
    ghostFlying--;
    if (ghostCur === r) ghostCur = -1;
    ghostGap = SKILLS.ghostGapSec; // 两张之间停一下（v0.9.1 追评：一张一张来）
    if (highlight) highlight.hideGhostTarget();
    if (spirit && ghostSlot === r) {
      // 落地后小幽灵停在槽位正前方
      const fp = frontPose(r, DEMO.frontDist + 0.25, sp[r * 7 + 1] + 0.18, tmp);
      spirit.setTarget(fp[0], fp[1], fp[2]);
    }
    const res = shelf.place(r, r);
    if (res) {
      slots.setSlot(r, 'ok');
      if (res.albumChanged) slots.setDone(res.album, shelf.isDone(res.album));
    } else {
      // 飞行途中槽位被别人（玩家 / 另一张）占了：放回地上（用当前渲染位姿），别让这张唱片凭空消失
      // v0.9.2：state 也要改回地面（以前玩家被冻结不会遇到；现在玩家能同时占槽位）
      state[r] = GROUND;
      records.poseOf(r, tmp);
      physics.drop(r, tmp, 0, 0, 0);
    }
    refreshProgress();
  }

  /** 起飞一张：沿演示模式那条折线飞进正确槽位 */
  function launchGhost(job) {
    const r = job.r;
    // 排队期间玩家可能已经把它摆走 / 或把别的唱片放进了它的槽位：这张跳过
    if (!shelf.isEmpty(r)) {
      transit[r] = 0;
      if (job.fromHand) {
        // v0.9.2：手牌在放技能那一刻就被幽灵拿走了——槽位被占的这张塞回玩家手里（手牌满了就落回脚边）
        if (hand.push(r)) {
          hud.setHand(hand);
        } else {
          const a = actions.handAnchor();
          state[r] = GROUND;
          physics.drop(r, a, 0, 0, 0);
        }
      }
      return false;
    }
    let start;
    if (job.fromHand) {
      // v0.9.2：手牌已经在 castGhost 里拿走（手牌立刻清空）；从这里起飞时从玩家当前手上位置出手
      start = Float32Array.from(actions.handAnchor());
    } else {
      if (state[r] !== GROUND) {
        transit[r] = 0;
        return false;
      }
      start = Float32Array.from(physics.poseOf(r, from));
      physics.take(r, physics.activeCount < SKILLS.ghostMaxActive);
    }
    const y = sp[r * 7 + 1];
    const top = new Float32Array(7);
    top[0] = start[0];
    top[1] = DEMO.cruiseY;
    top[2] = start[2];
    for (let i = 3; i < 7; i++) top[i] = start[i];
    const pts = [
      top,
      frontPose(r, DEMO.frontDist, DEMO.cruiseY, new Float32Array(7)),
      frontPose(r, DEMO.frontDist, y, new Float32Array(7)),
      slotPose(r, new Float32Array(7)),
    ];
    ghostFlying++;
    ghostSlot = r;
    ghostCur = r;
    flights.startPath(r, start, pts, DEMO.fracs, SKILLS.ghostFlySec, () => landGhost(r), DEMO.rotEnd);
    if (spirit) {
      // 小幽灵跟着这一张飞到目标槽位正前方；干活时面朝货架（本地 +Z 指向货架里面 = -face.n）
      const fp = frontPose(r, DEMO.frontDist + 0.25, y + 0.18, tmp);
      spirit.setTarget(fp[0], fp[1], fp[2]);
      const face = layout.faces[layout.slotFace[r]];
      spirit.setFacingYaw(Math.atan2(-face.n[0], -face.n[2]));
    }
    return true;
  }

  /**
   * 幽灵：把手里的唱片（栈顶优先）归位，再从地上随机找 2～20 张（随等级）归位。
   * 手里没有唱片也能放（只做地面随机归位）；目标槽位被占的那张跳过，不弹飞别人的唱片。
   */
  function castGhost() {
    if (demoOn) {
      say('演示中，技能用不了');
      return false;
    }
    if (cd.ghost > 0) {
      sayCooldown(cd.ghost);
      return false;
    }
    if (ghostJobs.length || ghostFlying > 0) {
      say('幽灵打工还在忙');
      return false;
    }
    const picked = [];
    // 1) 手里的：栈顶优先，目标槽位是空的才归位
    for (let i = hand.stack.length - 1; i >= 0; i--) {
      const r = hand.stack[i];
      if (shelf.isEmpty(r) && !transit[r]) picked.push({ r, fromHand: true });
    }
    // 2) 地上的（v0.9.1 追评优先级）：先补齐「玩家已经摆上一部分」的专辑，然后才随机
    const want = ghostCount();
    let left = want;
    const eligible = (r) => state[r] === GROUND && !transit[r] && shelf.isEmpty(r) && !flights.has(r);
    for (let a = 0; a < catalog.albums.length && left > 0; a++) {
      const album = catalog.albums[a];
      let placedOk = 0;
      for (let k = 0; k < album.size; k++) if (state[album.first + k] === SLOT_OK) placedOk++;
      if (placedOk === 0 || placedOk >= album.size) continue; // 没开始摆 / 已经集齐的都不算「补齐」
      for (let k = 0; k < album.size && left > 0; k++) {
        const r = album.first + k;
        if (!eligible(r)) continue;
        picked.push({ r, fromHand: false });
        transit[r] = 1; // 先占位，随机那一轮不会重复挑到
        left--;
      }
    }
    // 3) 剩下的名额随机
    if (left > 0) {
      const pool = [];
      for (let r = 0; r < n; r++) if (eligible(r)) pool.push(r);
      for (let i = 0; i < left && i < pool.length; i++) {
        const j = i + Math.floor(Math.random() * (pool.length - i));
        const t = pool[i];
        pool[i] = pool[j];
        pool[j] = t;
        picked.push({ r: pool[i], fromHand: false });
      }
    }
    if (picked.length === 0) {
      say('没有可以归位的唱片');
      return false;
    }
    // v0.9.2：手牌当场就交给幽灵（手牌立刻清空，玩家可以马上捡别的、干别的）；不冻结玩家、不抢镜头
    let handTaken = 0;
    for (const p of picked) {
      transit[p.r] = 1;
      if (p.fromHand) {
        hand.remove(p.r);
        handTaken++;
      }
      ghostJobs.push(p);
    }
    if (handTaken > 0) hud.setHand(hand);
    ghostGap = 0;
    cdMax.ghost = cd.ghost = ghostCd();
    if (spirit) {
      const a = actions.handAnchor();
      spirit.appear(a[0], a[1], a[2]);
      // 一出现就面朝第一个要去的货架
      const f0 = layout.faces[layout.slotFace[picked[0].r]];
      spirit.setFacingYaw(Math.atan2(-f0.n[0], -f0.n[2]));
    }
    const handCount = picked.filter((p) => p.fromHand).length;
    say(handCount > 0 ? `幽灵打工：手里 ${handCount} 张 + 地上 ${picked.length - handCount} 张` : `幽灵打工：地上 ${picked.length} 张`);
    uses.ghost++;
    return true;
  }

  /** 给某个技能加 1 级；点数不够或已满级返回 false */
  function upgrade(which) {    if (!KEYS.includes(which)) return false;
    if (points() <= 0 || level[which] >= SKILLS.max[which]) return false;
    level[which]++;
    spent++;
    return true;
  }

  /** 有新专辑完成时调用：累计数 +1，并看看有没有升级 */
  function recount() {
    let add = 0;
    for (let a = 0; a < everDone.length; a++) {
      if (shelf.albumDone[a] && !everDone[a]) {
        everDone[a] = 1;
        add++;
      }
    }
    if (add === 0) return;
    everCount += add;
    const lv = levelProgress(everCount).level;
    if (lv > playerLevel) {
      hud.levelUp(lv); // 准星下方白字「升级，技能点+1」
      if (onLevelUp) onLevelUp(lv); // v0.9.1 追评：角色周围升起特效圈
    }
    playerLevel = lv;
  }

  function snapshot() {
    const p = levelProgress(everCount);
    return {
      level: p.level,
      need: p.need,
      done: p.done,
      left: p.left,
      points: points(),
      everCount,
      skills: {
        hint1: { lv: level.hint1, max: SKILLS.max.hint1, dur: hintDur('hint1'), cd: hintCd('hint1') },
        hint2: {
          lv: level.hint2,
          max: SKILLS.max.hint2,
          dur: hintDur('hint2'),
          cd: hintCd('hint2'),
          gran: targetGranularity(level.hint2),
          granLabel: GRAN_LABEL[targetGranularity(level.hint2)],
        },
        summon: { lv: level.summon, max: SKILLS.max.summon, count: level.summon, cd: summonCd() },
        ghost: { lv: level.ghost, max: SKILLS.max.ghost, count: ghostCount(), cd: ghostCd() },
      },
    };
  }

  return {
    level,
    points,
    snapshot,
    upgrade,
    castHint1,
    castHint2,
    castSummon,
    castGhost,
    /** 幽灵正在忙（有排队或正在飞的） */
    ghostBusy,
    /** 幽灵这一趟要去的槽位（-1 = 没有；v0.9.2 起只给验收用——镜头不再跟着幽灵） */
    get ghostTarget() {
      return ghostSlot;
    },
    /** 本局四个技能各用了多少次（v0.9.1 追评：结算界面用） */
    uses,
    /** 某张唱片是否已被幽灵接手（演示 / 其它技能要跳过它） */
    isTransit: (r) => transit[r] === 1,
    /** 强制把幽灵正在飞的那几张立刻落位、清掉队列（强制存档前调用，保证存档里没有半空的唱片） */
    flushGhost() {
      const list = ghostJobs.splice(0, ghostJobs.length);
      for (const job of list) {
        const r = job.r;
        transit[r] = 0; // 还没起飞的
        if (!job.fromHand) continue; // 地上的原样留在地上
        // v0.9.2：手里的在放技能时就被拿走了（不在手牌里）——直接放回原位，存档里不能留半空的唱片
        const p = slotPose(r, new Float32Array(7));
        records.setPose(r, p[0], p[1], p[2], p[3], p[4], p[5], p[6]);
        const res = shelf.place(r, r);
        if (res) {
          slots.setSlot(r, 'ok');
          if (res.albumChanged) slots.setDone(res.album, shelf.isDone(res.album));
        } else {
          state[r] = GROUND;
          physics.drop(r, p, 0, 0, 0);
        }
      }
      if (ghostFlying > 0) {
        for (let r = 0; r < n; r++) {
          if (!transit[r]) continue;
          flights.cancel(r);
          const p = slotPose(r, new Float32Array(7));
          records.setPose(r, p[0], p[1], p[2], p[3], p[4], p[5], p[6]);
          landGhost(r);
        }
      }
      ghostCur = -1;
      if (spirit) spirit.hide();
      if (highlight) highlight.hideGhostTarget();
      refreshProgress();
    },
    /**
     * 演示模式开关（M6）：开着时技能不可用、按钮显示为不可用；
     * 关掉时把「演示代劳完成」的专辑记成已计过但不加累计数 —— 演示归位不算玩家亲手完成，不给技能点。
     */
    setDemo(on) {
      if (demoOn === on) return;
      demoOn = on;
      if (!on) {
        // 演示代劳完成的专辑：只记成「已计过」，不加累计数、不给技能点
        for (let a = 0; a < everDone.length; a++) if (shelf.albumDone[a]) everDone[a] = 1;
      } else {
        clearTransient(); // 演示开始时把还在显示的高亮与幽灵收掉
      }
    },
    /** 每帧：累计专辑完成数、冷却与显示时长、幽灵队列、刷新高亮与 HUD */
    update(dt) {
      clock += dt;
      if (!demoOn) recount(); // 有新专辑完成 → 累计数 +1，可能升级
      for (const k of KEYS) cd[k] = Math.max(0, cd[k] - dt);

      // 幽灵（v0.9.1 追评）：一张一张来；小幽灵跟着正在归位的那张唱片走，并用蓝框套住它
      if (ghostCur >= 0) {
        records.poseOf(ghostCur, tmp);
        // 幽灵贴着正在飞的那张唱片上方（直接贴过去：唱片 1.35 s 横穿全店，lerp 追不上）
        if (spirit) spirit.snapTo(tmp[0], tmp[1] + 0.28, tmp[2]);
        if (highlight) highlight.setGhostTarget(tmp);
      }
      if (ghostJobs.length) {
        if (ghostFlying === 0) {
          ghostGap -= dt;
          if (ghostGap <= 0) launchGhost(ghostJobs.shift());
        }
      } else if (ghostFlying === 0 && spirit && spirit.holding) {
        spirit.release(); // 全部落地：小幽灵停一会儿再淡出
      }

      if (show.hint1 > 0) {
        show.hint1 -= dt;
        if (show.hint1 <= 0 || groundOf(hint1Album) === 0) {
          show.hint1 = 0;
          highlight.hideRecords();
        } else {
          highlight.setRecords(cand); // 每帧刷新：玩家可能已经把其中一张捡走了
        }
      }
      if (show.hint2 > 0) {
        show.hint2 -= dt;
        const r = hand.top();
        if (show.hint2 <= 0 || r < 0) {
          show.hint2 = 0;
          highlight.hideTarget();
        } else {
          highlight.setTarget(r, targetGranularity(level.hint2)); // 跟着栈顶那张走
        }
      }

      hud.setSkills({
        hint1: level.hint1,
        hint2: level.hint2,
        summon: level.summon,
        ghost: level.ghost,
        ghostCount: ghostCount(),
        points: points(),
        canCast: !demoOn && hand.top() >= 0,
        ghostCanCast: !demoOn && !ghostBusy(),
        ready: {
          hint1: cdMax.hint1 > 0 ? 1 - cd.hint1 / cdMax.hint1 : 1,
          hint2: cdMax.hint2 > 0 ? 1 - cd.hint2 / cdMax.hint2 : 1,
          summon: cdMax.summon > 0 ? 1 - cd.summon / cdMax.summon : 1,
          ghost: cdMax.ghost > 0 ? 1 - cd.ghost / cdMax.ghost : 1,
        },
        remain: { hint1: cd.hint1, hint2: cd.hint2, summon: cd.summon, ghost: cd.ghost },
        active: { hint1: show.hint1 > 0, hint2: show.hint2 > 0, summon: false, ghost: ghostBusy() },
      });
      const p = levelProgress(everCount);
      hud.setLevel({ level: p.level, need: p.need, done: p.done, points: points() });
    },
    /** 读档 / 重开时复位（M5 用） */
    reset() {
      for (const k of KEYS) level[k] = SKILLS.startLevel;
      uses.hint1 = uses.hint2 = uses.summon = uses.ghost = 0;
      spent = 0;
      everDone.fill(0);
      everCount = 0;
      playerLevel = 1;
      clearTransient();
    },
    /** 存档用：等级、已用点数、累计完成标记（480 字节） */
    serialize() {
      return {
        hint1: level.hint1,
        hint2: level.hint2,
        summon: level.summon,
        ghost: level.ghost,
        spent,
        everDone: encodeBytes(everDone),
      };
    },
    /** 读档：恢复等级 / 点数 / 累计标记；冷却与高亮清零。字段不合法就退回默认值；兼容 v0.7.1 的老形状（hint） */
    restore(data) {
      uses.hint1 = uses.hint2 = uses.summon = uses.ghost = 0;
      const lv = (v, max) => (Number.isInteger(v) && v >= SKILLS.startLevel && v <= max ? v : SKILLS.startLevel);
      const old = data && Number.isInteger(data.hint) ? data.hint : null; // 老档：提示① ② 共用一个等级
      level.hint1 = lv(data && data.hint1 !== undefined ? data.hint1 : old, SKILLS.max.hint1);
      level.hint2 = lv(data && data.hint2 !== undefined ? data.hint2 : old, SKILLS.max.hint2);
      level.summon = lv(data && data.summon, SKILLS.max.summon);
      level.ghost = lv(data && data.ghost, SKILLS.max.ghost);
      spent = Number.isInteger(data && data.spent) && data.spent >= 0 ? data.spent : 0;
      everDone.fill(0);
      try {
        const saved = decodeUint8(data && data.everDone ? data.everDone : '');
        for (let a = 0; a < everDone.length && a < saved.length; a++) everDone[a] = saved[a] ? 1 : 0;
      } catch {
        everDone.fill(0); // 存档里的累计标记坏了：按 0 算（之后完成的专辑照常计点）
      }
      everCount = 0;
      for (let a = 0; a < everDone.length; a++) everCount += everDone[a];
      playerLevel = levelProgress(everCount).level;
      clearTransient();
    },
  };
}
