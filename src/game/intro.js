// 开场动画（v0.9.0）：3200 张唱片从「整齐的槽位」沿解析路径飞到「布局位姿」。
// 不重跑物理：动画期间物理世界停在布局位姿上（没有活跃刚体，不步进），播完由 main.js 把物理世界重置一遍，
// 渲染实例与刚体就完全对齐了。读档不播；开新局 / 重新开始 / 换一批都播，点一下画面或按空格跳过。

import * as THREE from 'three';
import { INTRO, ROOM } from '../config.js';
import { doorSwing } from '../gfx/door-swing.js';
import { mulberry32 } from '../util/rng.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** 平滑的伪噪声（两条不同频率的正弦），镜头抖动用 */
const noise = (w, ph) => Math.sin(w + ph) * 0.6 + Math.sin(w * 2.31 + ph * 1.7) * 0.4;

/**
 * @param deps.layout 货架布局（slotPoses / slotFace / faces）
 * @param deps.records 唱片渲染实例（setPose / flush）
 * @param deps.camera 相机（抖动直接改它；每帧 main.js 会先用 player.apply() 复位）
 * @param deps.canvas 画布（只有点在画布上 / 鼠标已锁定时才算「跳过」）
 * @param deps.hud HUD（setIntro 显示 / 隐藏跳过提示）
 * @param deps.onSkipPress 点画面跳过时调用一次：让输入层别把这一下按下再算成一次作业（否则会顺手捡起准星下的唱片）
 * @param deps.onDone 播完或跳过时调用一次（main.js 在这里把物理世界重置到布局位姿）
 */
export function createIntro({ layout, records, camera, canvas, hud, onSkipPress = null, onDone }) {
  const start = layout.slotPoses;
  const n = start.length / 7;
  const delay = new Float32Array(n); // 起飞时刻（秒）
  const dur = new Float32Array(n); // 飞行时长（秒）
  const ctl = new Float32Array(n * 3); // 贝塞尔控制点（drop / blow）
  const axis = new Float32Array(n * 3); // 途中翻滚的转轴
  const turns = new Float32Array(n); // 途中额外翻几圈（整数）
  const polar = new Float32Array(n * 4); // swirl：a0、r0、da、r1
  const hump = new Float32Array(n); // swirl：飞行中段抬高多少
  const landed = new Uint8Array(n);
  const q0 = new THREE.Quaternion();
  const q1 = new THREE.Quaternion();
  const qs = new THREE.Quaternion();
  const qt = new THREE.Quaternion();
  const ax = new THREE.Vector3();
  let target = null;
  let kind = null;
  let t = 0;
  let total = 0;
  let running = false;

  const onPointer = (e) => {
    if (!running || t < INTRO.skipGuardSec) return;
    if (e.target !== canvas && document.pointerLockElement !== canvas) return; // 点 HUD 按钮不算跳过
    if (onSkipPress) onSkipPress(); // pointerdown 早于 mousedown / touchstart：先把这一下按下「立牌」成只跳过、不作业
    skip();
  };
  const onKey = (e) => {
    if (!running || t < INTRO.skipGuardSec) return;
    if (e.code !== 'Space' && e.code !== 'Enter' && e.code !== 'NumpadEnter') return;
    e.preventDefault();
    skip();
  };
  const listen = (on) => {
    if (on) {
      window.addEventListener('pointerdown', onPointer, true);
      window.addEventListener('keydown', onKey, true);
    } else {
      window.removeEventListener('pointerdown', onPointer, true);
      window.removeEventListener('keydown', onKey, true);
    }
  };

  /** 门此刻开多大（弧度）。地震只有几下晃动；风灾是「撞开 → 抖 → 关上」。 */
  function doorAt(time) {
    const d = kind.door;
    if (d.rattle) return d.rattle * Math.sin(TAU * d.hz * time) * Math.exp(-time / d.decay);
    if (time < d.at) return 0;
    const openT = clamp((time - d.at) / d.openSec, 0, 1);
    let a = d.open * (1 - (1 - openT) ** 3);
    a += d.flutter * Math.sin(time * 9) * openT;
    const closeStart = total - d.closeSec;
    if (time > closeStart) {
      const c = clamp((time - closeStart) / d.closeSec, 0, 1);
      a *= 1 - c * c * (3 - 2 * c);
    }
    return a;
  }

  /** 镜头抖动（v0.9.0 地震：场景和镜头一阵抖动）；main.js 每帧先 player.apply() 复位相机 */
  function shake() {
    const s = kind.shake;
    if (!s) return;
    const k = Math.exp(-t / s.decay);
    if (k < 0.01) return;
    const w = t * s.hz;
    camera.position.x += s.amp * k * noise(w, 1.3);
    camera.position.y += s.amp * k * noise(w, 4.7);
    camera.position.z += s.amp * k * noise(w, 8.1);
    camera.rotateZ(s.roll * k * noise(w, 2.9));
    camera.updateMatrixWorld();
  }

  function stop() {
    running = false;
    listen(false);
    doorSwing.angle.value = 0;
    hud.setIntro(false);
  }

  function finish() {
    if (!running) return;
    stop();
    onDone();
  }

  /** 跳过：所有唱片直接落到布局位姿 */
  function skip() {
    if (!running) return;
    for (let r = 0; r < n; r++) {
      const o = r * 7;
      records.setPose(r, target[o], target[o + 1], target[o + 2], target[o + 3], target[o + 4], target[o + 5], target[o + 6]);
    }
    finish();
  }

  /** 中途放弃（读档 / 开演示）：不触发 onDone，世界由调用方自己摆 */
  function cancel() {
    if (!running) return;
    stop();
  }

  /**
   * 开始播一段开场。kindId = 难度 id（quake / gale / storm / tornado），poses = 该难度的布局位姿。
   * hint = 跳过提示（触屏上不提空格键）。
   * 先把所有唱片摆回槽位（整齐的货架），再按难度算出每张的起飞时刻与路径。
   */
  function begin(kindId, poses, hint = INTRO.hint) {
    kind = INTRO.kinds[kindId];
    if (!kind) throw new Error(`没有这个难度的开场参数：${kindId}`);
    target = poses;
    const rnd = mulberry32(0x1d7e + kindId.length * 977 + kindId.charCodeAt(0)); // 同一难度每次演得一样
    // 起飞的先后：地震从震中向外扩散，风灾从门口往里吹，龙卷风随机
    const ox = kind.wave === 'door' ? ROOM.door.cx : (rnd() * 2 - 1) * ROOM.x * 0.3;
    const oz = kind.wave === 'door' ? ROOM.z / 2 : (rnd() * 2 - 1) * ROOM.z * 0.3;
    const maxWave = Math.hypot(ROOM.x, ROOM.z);
    let maxEnd = 0;
    for (let r = 0; r < n; r++) {
      const o = r * 7;
      const sx = start[o];
      const sy = start[o + 1];
      const sz = start[o + 2];
      const ex = poses[o];
      const ey = poses[o + 1];
      const ez = poses[o + 2];
      const dist = Math.hypot(ex - sx, ey - sy, ez - sz);
      dur[r] = clamp(INTRO.flyMin + dist * INTRO.flyPerMeter, INTRO.flyMin, INTRO.flyMax);
      let w = rnd();
      if (kind.wave !== 'random') {
        w = clamp(Math.hypot(sx - ox, sz - oz) / maxWave, 0, 1);
        if (kind.wave === 'door') w = w ** 0.8;
      }
      delay[r] = w * INTRO.stagger + rnd() * 0.25;
      if (delay[r] + dur[r] > maxEnd) maxEnd = delay[r] + dur[r];

      const face = layout.faces[layout.slotFace[r]];
      if (kind.path === 'drop') {
        // 先朝货架外鼓出来，再往下掉
        ctl[r * 3] = sx + (ex - sx) * 0.35 + face.n[0] * kind.bulge;
        ctl[r * 3 + 1] = sy + (ey - sy) * 0.35 + kind.lift;
        ctl[r * 3 + 2] = sz + (ez - sz) * 0.35 + face.n[2] * kind.bulge;
      } else if (kind.path === 'blow') {
        // 被风从货架上吹出去：控制点在两点中点、朝货架外推出、抬高（飞得越远抬得越高，好越过中岛）
        const lift = kind.lift + Math.min(1.2, dist * 0.12);
        ctl[r * 3] = (sx + ex) / 2 + face.n[0] * kind.push;
        ctl[r * 3 + 1] = Math.max(sy, ey) + lift;
        ctl[r * 3 + 2] = (sz + ez) / 2 + face.n[2] * kind.push;
      } else {
        // 龙卷风：绕店中心转圈，半径从起点收到落点
        const a0 = Math.atan2(sz, sx);
        const r0 = Math.hypot(sx, sz);
        const a1 = Math.atan2(ez, ex);
        const r1 = Math.hypot(ex, ez);
        let da = a1 - a0;
        while (da > Math.PI) da -= TAU;
        while (da < -Math.PI) da += TAU;
        da += TAU * kind.swirlTurns; // 统一朝一个方向卷
        polar[r * 4] = a0;
        polar[r * 4 + 1] = r0;
        polar[r * 4 + 2] = da;
        polar[r * 4 + 3] = r1;
        hump[r] = kind.hump * (0.75 + rnd() * 0.5);
      }
      // 翻滚：随机轴、整数圈（落点朝向才严丝合缝）
      const u = rnd() * 2 - 1;
      const ph = rnd() * TAU;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      axis[r * 3] = s * Math.cos(ph);
      axis[r * 3 + 1] = u;
      axis[r * 3 + 2] = s * Math.sin(ph);
      turns[r] = 1 + Math.floor(rnd() * kind.turns);

      records.setPose(r, sx, sy, sz, start[o + 3], start[o + 4], start[o + 5], start[o + 6]);
    }
    total = maxEnd + INTRO.tail;
    landed.fill(0);
    t = 0;
    running = true;
    doorSwing.angle.value = 0;
    records.flush();
    hud.setIntro(true, hint);
    listen(true);
  }

  /** 每帧推进；返回是否仍在播 */
  function update(dt) {
    if (!running) return false;
    t += dt;
    const path = kind.path;
    for (let r = 0; r < n; r++) {
      if (landed[r]) continue;
      const e = (t - delay[r]) / dur[r];
      if (e <= 0) continue; // 还没起飞：留在槽位上
      const ec = e >= 1 ? 1 : e;
      // 缓动：掉落越掉越快；被风吹出去先快后慢；绕圈两头慢
      const k = path === 'drop' ? ec * ec : path === 'blow' ? 1 - (1 - ec) * (1 - ec) : ec * ec * (3 - 2 * ec);
      const o = r * 7;
      let x;
      let y;
      let z;
      if (path === 'swirl') {
        const p = r * 4;
        const a = polar[p] + polar[p + 2] * k;
        const rad = polar[p + 1] + (polar[p + 3] - polar[p + 1]) * k;
        x = Math.cos(a) * rad;
        z = Math.sin(a) * rad;
        y = start[o + 1] + (target[o + 1] - start[o + 1]) * k + hump[r] * Math.sin(Math.PI * k);
      } else {
        const u = 1 - k;
        const c = r * 3;
        x = u * u * start[o] + 2 * u * k * ctl[c] + k * k * target[o];
        y = u * u * start[o + 1] + 2 * u * k * ctl[c + 1] + k * k * target[o + 1];
        z = u * u * start[o + 2] + 2 * u * k * ctl[c + 2] + k * k * target[o + 2];
      }
      q0.set(start[o + 3], start[o + 4], start[o + 5], start[o + 6]);
      q1.set(target[o + 3], target[o + 4], target[o + 5], target[o + 6]);
      qs.slerpQuaternions(q0, q1, k);
      ax.set(axis[r * 3], axis[r * 3 + 1], axis[r * 3 + 2]);
      qt.setFromAxisAngle(ax, turns[r] * TAU * k);
      qs.premultiply(qt); // 额外翻滚叠在插值结果上（k = 1 时正好转满整数圈 = 还原）
      records.setPose(r, x, y, z, qs.x, qs.y, qs.z, qs.w);
      if (e >= 1) landed[r] = 1;
    }
    doorSwing.angle.value = doorAt(t);
    shake();
    if (t >= total) finish();
    return true;
  }

  return {
    begin,
    update,
    skip,
    cancel,
    get running() {
      return running;
    },
    get progress() {
      return running ? Math.min(1, t / total) : 1;
    },
    get seconds() {
      return total;
    },
  };
}
