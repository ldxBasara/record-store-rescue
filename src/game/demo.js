// 演示模式（M6）：把地上还没正确归位的唱片一张张飞回它唯一正确的槽位。
// 规则见 docs/PRD.md §8：
//   · 沿「升起 → 平移 → 降到槽位高度 → 推入槽位」的路线飞回（升到 DEMO.cruiseY，避开中岛和墙架）；
//   · 目标槽位被错放的唱片占着时，先把那张弹到地上，再放正确的；
//   · 1× / 4× / 16× 三档，随时可以停止，停止后已归位的保持归位。
// 演示只动「在地上」的唱片：手牌里的、唱片机里的不碰（PRD 写的是「从地上飞起」）。
// 演示期间禁用拾取与技能、不计时 —— 这三件由 main.js 负责（actions.setEnabled / skills.setDemo / 计时）。

import { DEMO } from '../config.js';
import { GROUND } from './state.js';

export function createDemo({ catalog, layout, state, physics, records, flights, shelf, slots, hud, skills }) {
  const n = catalog.recordCount;
  const sp = layout.slotPoses;
  const claimed = new Uint8Array(n); // 本轮演示已经接手（或已经归位）的唱片
  const from = new Float32Array(7);

  let running = false;
  let speed = DEMO.speeds[0];
  let cur = null; // 正在处理的那一张：{ stage: 'eject' | 'fly', r, ej }
  let gap = 0; // 上一张落地后隔多久再起飞下一张

  const flyDur = () => DEMO.flySec / speed;
  const ejectDur = () => DEMO.ejectSec / speed;
  /** 当前速度档下同时活跃的刚体上限（超过就不再解冻周围的唱片，免得塌落拖垮帧率） */
  const maxActive = () => DEMO.maxActive[Math.max(0, DEMO.speeds.indexOf(speed))] ?? DEMO.maxActive[0];

  function slotPose(r, out) {
    for (let i = 0; i < 7; i++) out[i] = sp[r * 7 + i];
    return out;
  }

  /** 槽位 r 正前方 dist 米、高度 y 的位置，朝向与槽位里一致 */
  function frontPose(r, dist, y) {
    const face = layout.faces[layout.slotFace[r]];
    const out = new Float32Array(7);
    out[0] = sp[r * 7] + face.n[0] * dist;
    out[1] = y;
    out[2] = sp[r * 7 + 2] + face.n[2] * dist;
    for (let i = 3; i < 7; i++) out[i] = sp[r * 7 + i];
    return out;
  }

  function refreshHud() {
    hud.setProgress({ ok: shelf.stats.ok, bad: shelf.stats.bad, total: n });
  }

  /**
   * 地上还没归位的张数。演示进行中 = 还没被本轮演示接手的（已接手的正在飞或已归位）；
   * 没在演示 = 地上全部还没归位的。
   */
  function remaining() {
    let c = 0;
    for (let i = 0; i < n; i++) if (state[i] === GROUND && (!running || !claimed[i])) c++;
    return c;
  }

  function info() {
    // stage：当前正在处理的那一张处于哪一步（'eject' 正在弹开占位的那张 / 'fly' 正在飞回 / null 空闲）
    return { running, speed, remaining: remaining(), total: n, stage: cur ? cur.stage : null };
  }

  function pushHud() {
    hud.setDemo(info());
  }

  /** 落地：把唱片 r 记进它唯一正确的槽位 r */
  function settle(r) {
    const res = shelf.place(r, r);
    if (!res) return false;
    slots.setSlot(r, 'ok');
    if (res.albumChanged) slots.setDone(res.album, shelf.isDone(res.album));
    refreshHud();
    return true;
  }

  /** 弹开：把占着槽位 r 的那张错放唱片退到地上（重新进物理世界）。返回 { x, pose, drop } 或 null */
  function eject(r) {
    const x = shelf.occupant[r];
    if (x < 0) return null;
    const info2 = shelf.lift(x);
    if (!info2) return null;
    state[x] = GROUND; // 不进手牌，直接回到地上
    slots.setSlot(info2.slot, 'empty');
    if (info2.albumChanged) slots.setDone(info2.album, shelf.isDone(info2.album));
    refreshHud();
    const s = info2.slot;
    const face = layout.faces[layout.slotFace[s]];
    const pose = frontPose(s, DEMO.frontDist, sp[s * 7 + 1]);
    return {
      x,
      pose,
      drop() {
        physics.drop(x, pose, face.n[0] * DEMO.ejectSpeed, DEMO.ejectDrop, face.n[2] * DEMO.ejectSpeed);
      },
    };
  }

  /** 起飞：把唱片 r 从地上拿起来，沿折线飞进它的正确槽位 */
  function startFly(r, startPose) {
    physics.take(r, physics.activeCount < maxActive());
    const y = sp[r * 7 + 1];
    const top = new Float32Array(7);
    top[0] = startPose[0];
    top[1] = DEMO.cruiseY;
    top[2] = startPose[2];
    for (let i = 3; i < 7; i++) top[i] = startPose[i];
    const pts = [top, frontPose(r, DEMO.frontDist, DEMO.cruiseY), frontPose(r, DEMO.frontDist, y), slotPose(r, new Float32Array(7))];
    cur = { stage: 'fly', r, ej: null };
    flights.startPath(r, startPose, pts, DEMO.fracs, flyDur(), () => {
      settle(r);
      cur = null;
      gap = DEMO.gapSec / speed;
      pushHud();
    }, DEMO.rotEnd);
  }

  /** 接手下一张：地上、还没被本轮演示接手、也不在飞行中的最小编号那张 */
  function begin() {
    let r = -1;
    for (let i = 0; i < n; i++) {
      if (state[i] === GROUND && !claimed[i] && !flights.has(i)) {
        r = i;
        break;
      }
    }
    if (r < 0) return false;
    claimed[r] = 1;
    const startPose = Float32Array.from(physics.poseOf(r, from));
    const ej = shelf.occupant[r] >= 0 ? eject(r) : null;
    if (ej) {
      // 先把占位的那张弹开，弹开落地后再起飞（同一时刻只有一张在飞，槽位不会撞车）
      cur = { stage: 'eject', r, ej };
      const ejFrom = Float32Array.from(records.poseOf(ej.x, from));
      flights.startPath(ej.x, ejFrom, [ej.pose], [1], ejectDur(), () => {
        ej.drop();
        startFly(r, startPose);
        pushHud();
      });
    } else {
      startFly(r, startPose);
    }
    pushHud();
    return true;
  }

  /** 立刻把当前这一步做完（玩家中途停止时用：不停在半空，状态保持一致） */
  function finishNow() {
    if (!cur) return;
    const c = cur;
    cur = null;
    if (c.stage === 'eject') {
      flights.cancel(c.ej.x);
      const p = c.ej.pose;
      records.setPose(c.ej.x, p[0], p[1], p[2], p[3], p[4], p[5], p[6]);
      c.ej.drop(); // 落进物理世界；唱片 r 还没动，仍在地上
    } else {
      flights.cancel(c.r);
      const p = slotPose(c.r, new Float32Array(7));
      records.setPose(c.r, p[0], p[1], p[2], p[3], p[4], p[5], p[6]);
      settle(c.r);
    }
    pushHud();
  }

  /** 开始演示。地上没有可归位的唱片时不开，给一句提示 */
  function start() {
    if (running) return false;
    claimed.fill(0);
    cur = null;
    gap = 0;
    const left = remaining();
    if (left === 0) {
      hud.toast('地上没有需要归位的唱片');
      return false;
    }
    running = true;
    skills.setDemo(true);
    pushHud();
    hud.toast(`演示开始（${speed}×）：地上还有 ${left} 张`);
    return true;
  }

  /** 玩家停止：当前这张立刻落位（或把占位的那张弹到地上），之后不再接手新的 */
  function stop(reason) {
    if (!running) return;
    finishNow();
    running = false;
    claimed.fill(0);
    skills.setDemo(false);
    pushHud();
    hud.toast(reason === 'done' ? '演示完成：地上的唱片都归位了' : '演示已停止');
  }

  /** 放弃（读档 / 重开 / 换一批之前调用）：不做任何落地动作，飞行由调用方 flights.clear() 清掉 */
  function cancel() {
    if (!running) return;
    running = false;
    cur = null;
    claimed.fill(0);
    skills.setDemo(false);
    pushHud();
  }

  /** 切到下一档速度（演示中随时可切） */
  function cycleSpeed() {
    const i = DEMO.speeds.indexOf(speed);
    speed = DEMO.speeds[(i + 1) % DEMO.speeds.length];
    pushHud();
    return speed;
  }

  /**
   * 镜头跟随（v0.8.0）：演示期间镜头该站哪、该看哪。
   * 位置 = 目标槽位正前方 DEMO.view.dist 米、抬高 DEMO.view.lift（夹在 minY / maxY 之间）；
   * 视线 = 正在飞的那张唱片（弹开阶段看被弹开的那张）。没有正在处理的那张时返回 null。
   * 位置与视线的平滑由调用方（main.js）做。
   */
  function view() {
    if (!running || !cur) return null;
    const s = cur.r; // 目标槽位 = 这张唱片自己的槽位
    const r = cur.stage === 'eject' && cur.ej ? cur.ej.x : s;
    const face = layout.faces[layout.slotFace[s]];
    records.poseOf(r, from);
    return {
      px: sp[s * 7] + face.n[0] * DEMO.view.dist,
      py: Math.min(DEMO.view.maxY, Math.max(DEMO.view.minY, sp[s * 7 + 1] + DEMO.view.lift)),
      pz: sp[s * 7 + 2] + face.n[2] * DEMO.view.dist,
      lx: from[0],
      ly: from[1],
      lz: from[2],
    };
  }

  return {
    get running() {
      return running;
    },
    get speed() {
      return speed;
    },
    info,
    view,
    remaining,
    start,
    stop,
    cancel,
    cycleSpeed,

    /** 每帧调用（主循环里，暂停时不会进来） */
    update(dt) {
      if (!running || cur) return;
      gap -= dt;
      if (gap > 0) return;
      if (!begin()) stop('done');
    },
  };
}
