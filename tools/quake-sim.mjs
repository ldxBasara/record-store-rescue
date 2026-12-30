// 离线地震模拟：3200 张唱片从槽位震落到地上 → 沉降 → 8 轮推离松弛 → 导出位姿。
// 用法：node tools/quake-sim.mjs [--seed=<整数>] [--tag=<id 前缀>] [--out=<js 路径>] [--bin=<位姿.bin>] [--no-write]
//   默认：seed = PHYS.quake.seed、tag = q1、out = src/data/quake-layout.js、bin = tools/out/quake-q1.bin
//   第二套布局（给「换一批」用）：node tools/quake-sim.mjs --seed=20261229 --tag=q2 --out=src/data/quake-layout-b.js
// 产物：js 模块（位姿 Float32Array(3200×7) 的 base64），运行时直接载入、不再跑沉降；
//       另有裸位姿 .bin 供 tools/check-poses.mjs 复核（不写进仓库）。
// 报告：沉降步数与耗时、每轮松弛后的穿透、全量视觉穿插统计、唱片堆分布。

import RAPIER from '@dimforge/rapier3d-compat';
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildCatalog } from '../src/data/catalog.js';
import { buildLayout } from '../src/data/layout.js';
import { staticBoxes } from '../src/physics/statics.js';
import { REC, SHELF, PHYS } from '../src/config.js';
import { mulberry32 } from '../src/util/rng.js';
import { obbFromPose, obbFromAabb, obbCorners, maxPenetrations, penetration } from './lib/obb.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const Q = PHYS.quake;
const write = !process.argv.includes('--no-write');
const arg = (name, dflt) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : dflt;
};
const seed = Number(arg('seed', Q.seed));
const tag = arg('tag', 'q1');
const outJs = path.resolve(root, arg('out', path.join('src', 'data', 'quake-layout.js')));
const outBin = path.resolve(root, arg('bin', path.join('tools', 'out', `quake-${tag}.bin`)));
if (!Number.isInteger(seed)) {
  console.error(`--seed 必须是整数，收到 ${arg('seed', '')}`);
  process.exit(2);
}
if (!/^[a-z0-9]+$/.test(tag)) {
  console.error(`--tag 只能用小写字母和数字，收到 ${tag}`);
  process.exit(2);
}
if (!arg('out', '')) {
  // 没显式给 --out 时只允许默认种子覆盖默认文件，免得手滑把已验收的布局冲掉
  if (seed !== Q.seed || tag !== 'q1') {
    console.error('换了 seed / tag 就必须同时给 --out=<js 路径>，否则会覆盖已验收的默认布局');
    process.exit(2);
  }
}
console.log(`种子 ${seed}，id 前缀 ${tag}，js → ${path.relative(root, outJs)}，bin → ${path.relative(root, outBin)}`);

const t00 = performance.now();
await RAPIER.init();
const catalog = buildCatalog();
const layout = buildLayout(catalog);
const N = catalog.recordCount;

const world = new RAPIER.World({ x: 0, y: PHYS.gravity, z: 0 });
world.timestep = PHYS.dt;
world.lengthUnit = PHYS.lengthUnit;
world.numSolverIterations = PHYS.solverIters;

// ── 静态碰撞体：地板、四面墙、6 个货架 ──
const boxes = staticBoxes(layout);
for (const b of boxes) {
  const hx = (b.max[0] - b.min[0]) / 2;
  const hy = (b.max[1] - b.min[1]) / 2;
  const hz = (b.max[2] - b.min[2]) / 2;
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setTranslation((b.max[0] + b.min[0]) / 2, (b.max[1] + b.min[1]) / 2, (b.max[2] + b.min[2]) / 2)
      .setFriction(PHYS.friction),
  );
}

// ── 3200 张唱片：起始在各自槽位正前方（层板前沿之外），带向外的初速度 ──
const HX = REC.w / 2;
const HY = REC.h / 2;
const HZ = PHYS.colT / 2;
const rnd = mulberry32(seed);
const bodies = [];
const colliders = [];
const byHandle = new Map();
{
  const p = layout.slotPoses;
  for (let r = 0; r < N; r++) {
    const o = r * 7;
    const face = layout.faces[layout.slotFace[r]];
    const shift = SHELF.recGap + HZ + Q.startGap + rnd() * 0.02;
    const side = (rnd() * 2 - 1) * 0.012;
    const out = Q.outMin + rnd() * (Q.outMax - Q.outMin);
    const vs = (rnd() * 2 - 1) * Q.sideMax;
    const vy = (rnd() * 2 - 1) * 0.3;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(p[o] + face.n[0] * shift + face.u[0] * side, p[o + 1], p[o + 2] + face.n[2] * shift + face.u[2] * side)
        .setRotation({ x: p[o + 3], y: p[o + 4], z: p[o + 5], w: p[o + 6] })
        .setLinvel(face.n[0] * out + face.u[0] * vs, vy, face.n[2] * out + face.u[2] * vs)
        .setAngvel({
          x: (rnd() * 2 - 1) * Q.spinMax,
          y: (rnd() * 2 - 1) * Q.spinMax,
          z: (rnd() * 2 - 1) * Q.spinMax,
        })
        .setLinearDamping(PHYS.linearDamping)
        .setAngularDamping(PHYS.angularDamping),
    );
    const col = world.createCollider(
      RAPIER.ColliderDesc.cuboid(HX, HY, HZ)
        .setDensity(1)
        .setFriction(PHYS.friction)
        .setRestitution(0)
        .setContactSkin(PHYS.contactSkin),
      body,
    );
    bodies.push(body);
    colliders.push(col);
    byHandle.set(col.handle, r);
  }
}
console.log(`建好 ${N} 个刚体 + ${boxes.length} 个静态碰撞体，用时 ${(performance.now() - t00).toFixed(0)} ms`);

// ── 沉降 ──
function maxSpeed() {
  let m = 0;
  for (const b of bodies) {
    if (b.isSleeping()) continue;
    const v = b.linvel();
    const s = Math.hypot(v.x, v.y, v.z);
    if (s > m) m = s;
  }
  return m;
}
const tSettle = performance.now();
let steps = 0;
let calm = 0;
for (; steps < Q.maxSteps; steps++) {
  world.step();
  if (steps % 20 === 19) {
    const m = maxSpeed();
    if (m < 0.03) {
      if (++calm >= 2) break;
    } else calm = 0;
  }
}
const settleMs = performance.now() - tSettle;
console.log(`沉降：${steps + 1} 步，${settleMs.toFixed(0)} ms（${(settleMs / (steps + 1)).toFixed(1)} ms/步），剩余最大速度 ${maxSpeed().toFixed(3)} m/s`);

function readPoses() {
  const out = new Float32Array(N * 7);
  for (let r = 0; r < N; r++) {
    const t = bodies[r].translation();
    const q = bodies[r].rotation();
    const o = r * 7;
    out[o] = t.x; out[o + 1] = t.y; out[o + 2] = t.z;
    out[o + 3] = q.x; out[o + 4] = q.y; out[o + 5] = q.z; out[o + 6] = q.w;
  }
  return out;
}

// ── 视觉穿插统计（用 10 mm 的模型厚度，比 12 mm 的碰撞体更严） ──
const staticObbs = boxes.map((b) => obbFromAabb(b.min, b.max));
function visualStats(poses) {
  const obbs = [];
  for (let r = 0; r < N; r++) obbs.push(obbFromPose(poses.subarray(r * 7, r * 7 + 7), HX, HY, REC.t / 2));
  const worst = maxPenetrations(obbs);
  const stat = new Float32Array(N);
  for (let r = 0; r < N; r++) {
    let w = 0;
    for (const s of staticObbs) w = Math.max(w, penetration(obbs[r], s));
    stat[r] = w;
  }
  const count = (arr, t) => arr.reduce((n, v) => n + (v > t ? 1 : 0), 0);
  const maxOf = (arr) => arr.reduce((m, v) => (v > m ? v : m), 0);
  return {
    over5: count(worst, 0.005),
    over1: count(worst, 0.001),
    maxRec: maxOf(worst),
    statOver5: count(stat, 0.005),
    statOver1: count(stat, 0.001),
    maxStat: maxOf(stat),
  };
}
function fmt(s) {
  return `唱片之间 >5mm ${s.over5} 张（${((s.over5 / N) * 100).toFixed(2)}%）、>1mm ${s.over1} 张、最深 ${(s.maxRec * 1000).toFixed(1)} mm；` +
    `与地板 / 墙 / 货架 >5mm ${s.statOver5} 张、>1mm ${s.statOver1} 张、最深 ${(s.maxStat * 1000).toFixed(1)} mm`;
}

console.log(`松弛前：${fmt(visualStats(readPoses()))}`);

// ── 推离松弛：每轮把所有唱片叫醒、步进两帧刷新接触，再按接触法线把互相穿透的一对各推一半 ──
function relaxRound(gain) {
  for (const b of bodies) {
    b.setLinvel({ x: 0, y: 0, z: 0 }, true);
    b.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }
  world.step();
  world.step();
  const corr = new Float64Array(N * 3);
  let pairs = 0;
  for (let i = 0; i < N; i++) {
    world.contactPairsWith(colliders[i], (cj) => {
      const j = byHandle.get(cj.handle);
      if (j === undefined || j <= i) return; // 每对只算一次
      let depth = 0;
      let nx = 0, ny = 0, nz = 0;
      world.contactPair(colliders[i], cj, (m) => {
        const n = m.normal();
        for (let k = 0; k < m.numContacts(); k++) {
          const d = -m.contactDist(k);
          if (d > depth) { depth = d; nx = n.x; ny = n.y; nz = n.z; }
        }
      });
      if (depth <= Q.allow) return;
      // 法线统一成"从 i 指向 j"
      const pi = bodies[i].translation();
      const pj = bodies[j].translation();
      const sgn = (pj.x - pi.x) * nx + (pj.y - pi.y) * ny + (pj.z - pi.z) * nz >= 0 ? 1 : -1;
      const s = sgn * gain * 0.5 * Math.min(depth, 0.02);
      corr[i * 3] -= nx * s; corr[i * 3 + 1] -= ny * s; corr[i * 3 + 2] -= nz * s;
      corr[j * 3] += nx * s; corr[j * 3 + 1] += ny * s; corr[j * 3 + 2] += nz * s;
      pairs++;
    });
  }
  for (let r = 0; r < N; r++) {
    const cx = corr[r * 3], cy = corr[r * 3 + 1], cz = corr[r * 3 + 2];
    if (cx === 0 && cy === 0 && cz === 0) continue;
    const t = bodies[r].translation();
    bodies[r].setTranslation({ x: t.x + cx, y: t.y + cy, z: t.z + cz }, true);
  }
  for (let k = 0; k < Q.relaxSteps; k++) world.step();
  return pairs;
}
const tRelax = performance.now();
for (let round = 0; round < Q.relaxRounds; round++) {
  const pairs = relaxRound(Q.relaxGain);
  console.log(`松弛第 ${round + 1} 轮：修正 ${pairs} 对 → ${fmt(visualStats(readPoses()))}`);
}
for (let k = 0; k < 90; k++) world.step();
console.log(`松弛 ${Q.relaxRounds} 轮 + 收尾，用时 ${(performance.now() - tRelax).toFixed(0)} ms`);

const poses = readPoses();
const final = visualStats(poses);
console.log(`最终：${fmt(final)}`);

// ── 分布：离最近货架面的距离、堆高、越界 ──
{
  const dist = [0, 0, 0, 0, 0]; // <0.5 / <1 / <1.5 / <2.5 / 更远
  let top = 0;
  let outside = 0;
  let inShelf = 0;
  const b = layout.bounds;
  for (let r = 0; r < N; r++) {
    const o = r * 7;
    const face = layout.faces[layout.slotFace[r]];
    const d = (poses[o] - face.o[0]) * face.n[0] + (poses[o + 2] - face.o[2]) * face.n[2];
    dist[d < 0.5 ? 0 : d < 1 ? 1 : d < 1.5 ? 2 : d < 2.5 ? 3 : 4]++;
    for (const c of obbCorners(obbFromPose(poses.subarray(o, o + 7), HX, HY, REC.t / 2))) {
      if (c[1] > top) top = c[1];
    }
    const x = poses[o], y = poses[o + 1], z = poses[o + 2];
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ || y < 0) outside++;
    for (const c of layout.colliders) {
      if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ && y < c.maxY) inShelf++;
    }
  }
  console.log(`离货架面距离：<0.5 m ${dist[0]} 张、0.5–1 m ${dist[1]}、1–1.5 m ${dist[2]}、1.5–2.5 m ${dist[3]}、>2.5 m ${dist[4]}`);
  console.log(`堆最高点 ${top.toFixed(2)} m；越出房间 ${outside} 张；中心落在货架体内 ${inShelf} 张`);
  const start = layout.slotPoses;
  let moved = 0;
  for (let r = 0; r < N; r++) {
    const o = r * 7;
    if (Math.hypot(poses[o] - start[o], poses[o + 1] - start[o + 1], poses[o + 2] - start[o + 2]) > 0.3) moved++;
  }
  console.log(`离开原槽位 0.3 m 以上的：${moved}/${N} 张`);
}

// ── 导出 ──
let hash = 0x811c9dc5;
const bytes = new Uint8Array(poses.buffer);
for (let i = 0; i < bytes.length; i++) hash = Math.imul(hash ^ bytes[i], 0x01000193) >>> 0;
const id = `${tag}-${hash.toString(16).padStart(8, '0')}`;
console.log(`布局 id ${id}，位姿 ${poses.length} 个 float32（${(bytes.length / 1024).toFixed(1)} KB）`);
if (write) {
  const b64 = Buffer.from(bytes).toString('base64');
  const cmd = `node tools/quake-sim.mjs --seed=${seed} --tag=${tag} --out=${path.relative(root, outJs)}`;
  await mkdir(path.dirname(outBin), { recursive: true });
  await writeFile(outBin, Buffer.from(bytes));
  console.log(`已写入 ${path.relative(root, outBin)}（${(bytes.length / 1024).toFixed(1)} KB，给 tools/check-poses.mjs 复核）`);
  await writeFile(
    outJs,
    `// 由 tools/quake-sim.mjs 生成，请勿手改。重新生成：${cmd}\n` +
      `// 位姿：Float32Array(${N} × 7) = [x, y, z, qx, qy, qz, qw] × ${N}，base64 编码。\n` +
      `export const QUAKE_LAYOUT_ID = '${id}';\n` +
      `export const QUAKE_POSES_B64 =\n  '${b64}';\n`,
  );
  console.log(`已写入 ${path.relative(root, outJs)}（base64 ${(b64.length / 1024).toFixed(1)} KB）`);
}
console.log(`总用时 ${((performance.now() - t00) / 1000).toFixed(1)} s`);
const ok = final.over5 / N <= 0.01 && final.statOver5 === 0;
console.log(ok ? '✓ 穿插达标（>5mm ≤ 1%，且没有唱片陷进地板 / 墙 / 货架）' : '✗ 穿插未达标');
process.exit(ok ? 0 : 1);
