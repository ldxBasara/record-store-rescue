// 动作节拍：按住连续作业（按下瞬间锁定模式）、丢弃、手牌轮换。
// 准星目标由 physics/pick.js 解析：地上的唱片 / 架上的槽位（空 = 可摆放，占用 = 可取回），取最近。

import * as THREE from 'three';
import { ACTIONS, HAND, PLAYER } from '../config.js';
import { GROUND, IN_HAND } from './state.js';
import { mulberry32 } from '../util/rng.js';

export function createActions({ camera, layout, physics, hand, state, records, flights, hud, catalog, shelf, aim, ghost, slots }) {
  // 本局操作计数（v0.9.1 追评：通关结算用）
  const counts = { pick: 0, place: 0, retrieve: 0, drop: 0 };
  const origin = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler(0, 0, 0, 'YXZ');
  const from = new Float32Array(7);
  const dropPose = new Float32Array(7);
  const rnd = mulberry32(0x5eed);
  let mode = null; // 本次按住锁定的模式：'record'（只拾取 / 取回）| 'slot'（只摆放）| null
  let beat = 0;
  let dropBeat = 0;
  let clock = 0;
  let hintAt = -1e9;
  let enabled = true; // 演示期间关掉：不能拾取 / 摆放 / 取回 / 丢弃 / 轮换（M6）

  function hint(text) {
    if (clock - hintAt < ACTIONS.hintCooldown) return;
    hintAt = clock;
    hud.toast(text);
  }

  /** 手牌位置：视线前下方偏右，封面朝向玩家（跟相机走） */
  function handAnchor() {
    const m = camera.matrixWorld.elements;
    const px = m[12] - m[8] * 0.42 + m[0] * 0.2 - m[4] * 0.2;
    const py = m[13] - m[9] * 0.42 + m[1] * 0.2 - m[5] * 0.2;
    const pz = m[14] - m[10] * 0.42 + m[2] * 0.2 - m[6] * 0.2;
    q.setFromRotationMatrix(camera.matrixWorld);
    return [px, py, pz, q.x, q.y, q.z, q.w];
  }

  function refreshHud() {
    hud.setHand(hand);
    hud.setProgress({ ok: shelf.stats.ok, bad: shelf.stats.bad, total: catalog.recordCount });
  }

  const fullHint = () => hint(`手牌已满 ${HAND.max} 张，先摆上货架或按 G 丢弃`);

  /** 捡地上的唱片入手牌栈顶。返回是否真的捡到了一张 */
  function pickGround(r) {
    if (state[r] !== GROUND) return false;
    if (hand.size() >= HAND.max) {
      fullHint();
      return false;
    }
    if (flights.count() >= ACTIONS.maxFlights) return false; // 在飞的够多了，这一拍先等等
    physics.poseOf(r, from);
    physics.take(r); // 离开物理世界 + 解冻周围 → 局部塌落
    state[r] = IN_HAND;
    hand.push(r);
    flights.start(r, from, handAnchor, ACTIONS.pickFly, () => records.hide(r));
    counts.pick++;
    refreshHud();
    return true;
  }

  /** 把架上的唱片（放对的或错放的）取回手牌栈顶 */
  function retrieve(r) {
    if (hand.size() >= HAND.max) {
      fullHint();
      return false;
    }
    if (flights.count() >= ACTIONS.maxFlights) return false;
    const info = shelf.lift(r);
    if (!info) return false;
    hand.push(r);
    const pose = layout.slotPoses.subarray(info.slot * 7, info.slot * 7 + 7);
    flights.start(r, pose, handAnchor, ACTIONS.pickFly, () => records.hide(r));
    slots.setSlot(info.slot, 'empty');
    counts.retrieve++;
    if (info.albumChanged) slots.setDone(info.album, shelf.isDone(info.album));
    refreshHud();
    return true;
  }

  /** 把栈顶那张摆进空槽位 s（对错都允许） */
  function place(s) {
    if (hand.size() === 0 || !shelf.isEmpty(s)) return false;
    if (flights.count() >= ACTIONS.maxFlights) return false;
    const r = hand.pop();
    const res = shelf.place(r, s);
    if (!res) {
      hand.push(r);
      return false;
    }
    // 起点：还在飞向手牌就用它当前的渲染位姿，已经到手牌就从手牌位置出发
    const start = records.isHidden(r) ? handAnchor() : records.poseOf(r, from);
    flights.cancel(r);
    const to = layout.slotPoses.subarray(s * 7, s * 7 + 7);
    flights.start(r, start, () => to, ACTIONS.placeFly);
    slots.setSlot(s, res.ok ? 'ok' : 'bad');
    counts.place++;
    if (res.albumChanged) slots.setDone(res.album, shelf.isDone(res.album));
    refreshHud();
    return true;
  }

  /** record 模式的一拍：地上捡，或从架上取回 */
  function actRecord(t) {
    if (t.kind === 'record') return pickGround(t.index);
    if (t.kind === 'slot') {
      const r = shelf.occupant[t.slot];
      if (r >= 0) return retrieve(r);
    }
    return false;
  }

  function insideShelf(x, y, z, pad) {
    for (const c of layout.colliders) {
      if (x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad && y < c.maxY + pad) return true;
    }
    return false;
  }

  /** 把栈顶那张丢出去。返回 false 表示手里已经没牌。飞多远跟着镜头仰角走（v0.3.0） */
  function drop() {
    const r = hand.pop();
    if (r < 0) return false;
    flights.cancel(r);
    state[r] = GROUND;
    camera.getWorldPosition(origin);
    camera.getWorldDirection(dir);
    const b = layout.bounds;
    let x = origin.x;
    let z = origin.z;
    for (const d of [ACTIONS.dropForward, 0.35, 0.2]) {
      const tx = origin.x + dir.x * d;
      const tz = origin.z + dir.z * d;
      if (!insideShelf(tx, 1.0, tz, 0.1)) {
        x = tx;
        z = tz;
        break;
      }
    }
    x = Math.min(b.maxX - 0.1, Math.max(b.minX + 0.1, x));
    z = Math.min(b.maxZ - 0.1, Math.max(b.minZ + 0.1, z));
    dropPose[0] = x;
    dropPose[1] = Math.max(0.3, origin.y + dir.y * ACTIONS.dropForward - ACTIONS.dropDown);
    dropPose[2] = z;
    // 封面朝向玩家（取相机的水平朝向），加一点随机倾斜
    e.set((rnd() - 0.5) * 0.5, camera.rotation.y + (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.5);
    q.setFromEuler(e);
    dropPose[3] = q.x; dropPose[4] = q.y; dropPose[5] = q.z; dropPose[6] = q.w;

    // 仰角 → 初速度：低头（≤ dropPitchLow）最慢、落在脚边；抬头（≥ dropPitchHigh）最快。
    // 方向沿视线，但抛出仰角封顶 dropElevMax —— 再往上抬头也只会飞得更平，不会越飞越近或撞天花板。
    const pitch = Math.asin(Math.min(1, Math.max(-1, dir.y)));
    const k = Math.min(1, Math.max(0, (pitch - ACTIONS.dropPitchLow) / (ACTIONS.dropPitchHigh - ACTIONS.dropPitchLow)));
    const speed = ACTIONS.dropSpeedMin + (ACTIONS.dropSpeedMax - ACTIONS.dropSpeedMin) * k;
    const elev = Math.min(pitch, ACTIONS.dropElevMax);
    const flat = Math.hypot(dir.x, dir.z);
    const hx = flat > 1e-6 ? dir.x / flat : -Math.sin(camera.rotation.y);
    const hz = flat > 1e-6 ? dir.z / flat : -Math.cos(camera.rotation.y);
    const ce = Math.cos(elev);
    physics.drop(r, dropPose, hx * ce * speed, Math.sin(elev) * speed + ACTIONS.dropLift, hz * ce * speed);
    counts.drop++;
    refreshHud();
    return true;
  }

  return {
    target: aim.target,
    counts,
    resetCounts() {
      counts.pick = counts.place = counts.retrieve = counts.drop = 0;
    },
    handAnchor, // 技能（召唤）也要飞到同一个手牌位置
    pickGround,
    retrieve,
    place,
    drop,
    get mode() {
      return mode;
    },
    /** 唱片编号文字，如 #038-3 */
    describe(r) {
      if (r < 0) return '—';
      const album = catalog.albums[catalog.recordToAlbum[r]];
      return `${album.label}-${catalog.recordToSeq[r] + 1}`;
    },
    /** 把第 i 格手牌换到栈顶（HUD 点击手牌栏） */
    rotateToIndex(i) {
      const r = hand.stack[i];
      if (r !== undefined && hand.rotateTo(r)) refreshHud();
    },
    /** 演示期间关掉全部作业（M6）：影子收起，不响应任何输入 */
    setEnabled(v) {
      enabled = v;
      if (!v) {
        mode = null;
        ghost.hide();
      }
    },
    update(dt, inp) {
      clock += dt;
      if (!enabled) {
        ghost.hide();
        return;
      }
      camera.getWorldPosition(origin);
      camera.getWorldDirection(dir);
      const t = aim.resolve(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, PLAYER.reach);

      // —— 影子：手牌栈顶有唱片、准星对着空槽位时显示；绿 = 正确，红 = 错误 ——
      const top = hand.top();
      if (t.kind === 'slot' && top >= 0 && shelf.isEmpty(t.slot)) {
        ghost.show(layout.slotPoses.subarray(t.slot * 7, t.slot * 7 + 7), t.slot === top);
      } else {
        ghost.hide();
      }

      // —— 按住连续作业：按下瞬间锁定模式；之后每拍一次，没目标的那一拍跳过、模式保持到松手 ——
      // 触屏的「轻点」（inp.tap）也走这一支：锁定模式并只执行一次，模式随后被下面那行清掉。
      if (inp.primaryPressed || inp.tap) {
        mode = null;
        beat = 0;
        if (t.kind === 'record') mode = 'record';
        else if (t.kind === 'slot') {
          // 空槽位 + 手上有牌 → 摆放；槽位被占 → 取回那张（放对的、错放的都这样取回）
          if (shelf.isEmpty(t.slot)) mode = top >= 0 ? 'slot' : null;
          else mode = 'record';
        }
        if (mode === 'record') actRecord(t);
        else if (mode === 'slot') place(t.slot);
      } else if (inp.primary && mode) {
        beat += dt;
        while (beat >= ACTIONS.interval) {
          beat -= ACTIONS.interval;
          if (mode === 'record') actRecord(t);
          else if (t.kind === 'slot') place(t.slot);
        }
      }
      if (!inp.primary || inp.primaryCancelled) mode = null;

      // —— 丢弃：每次丢栈顶一张，按住连续丢 ——
      if (inp.dropPressed) {
        drop();
        dropBeat = 0;
      } else if (inp.drop) {
        dropBeat += dt;
        while (dropBeat >= ACTIONS.interval) {
          dropBeat -= ACTIONS.interval;
          if (!drop()) break;
        }
      }

      // —— 轮换：滚轮 / Q / E ——
      if (inp.rotate && hand.rotate(inp.rotate)) refreshHud();
    },
  };
}
