// 离线风灾模拟（v0.9.0）：3200 张唱片按难度撒到指定区域 → 沉降 → 8 轮推离松弛 → 导出位姿。
// 用法：node tools/wind-sim.mjs --mode=gale|storm|tornado [--seed=<整数>] [--tag=<id 前缀>] [--out=<js 路径>] [--bin=<位姿.bin>] [--no-write]
//   gale    大风   ：每张落在自己那面货架前 0.2–2.2 m 的带里        tag g1 → src/data/wind-layout-gale.js
//   storm   狂风   ：每张落在「别的」货架面前（跨货架）              tag s1 → src/data/wind-layout-storm.js
//   tornado 龙卷风 ：全屋随机（1 号唱片可能落在任何地方）            tag t1 → src/data/wind-layout-tornado.js
// 产物格式与 tools/quake-sim.mjs 完全一样：Float32Array(3200 × 7) 的 base64，运行时只载入、不再跑沉降；
// 另有裸位姿 .bin 供 tools/check-poses.mjs / tools/check-decor.mjs 复核（不写进仓库）。
// 起始位置用「随机顺序吸附 + 空间哈希」保证同一层里两张唱片中心相距 ≥ PHYS.wind.minDist，起始互不重叠，
// 所以沉降阶段不会像撒豆子那样互相弹飞；层与层之间靠高度差分开，落下后自然叠在一起。

import RAPIER from '@dimforge/rapier3d-compat';
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildCatalog } from '../src/data/catalog.js';
import { buildLayout, facePoint } from '../src/data/layout.js';
import { staticBoxes } from '../src/physics/statics.js';
import { REC, PHYS } from '../src/config.js';
import { mulberry32 } from '../src/util/rng.js';
import { obbFromPose, obbFromAabb, obbCorners, maxPenetrations, penetration } from './lib/obb.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const W = PHYS.wind;
const write = !process.argv.includes('--no-write');
const arg = (name, dflt) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : dflt;
};
const mode = arg('mode', '');
if (!Object.prototype.hasOwnProperty.call(W.modes, mode)) {
  console.error(`--mode 必须是 ${Object.keys(W.modes).join(' / ')} 之一，收到「${mode}」`);
  process.exit(2);
}
const M = W.modes[mode];
const DEFAULT_TAG = { gale: 'g1', storm: 's1', tornado: 't1' }[mode];
const seed = Number(arg('seed', M.seed));
const tag = arg('tag', DEFAULT_TAG);
const outJs = path.resolve(root, arg('out', path.join('src', 'data', `wind-layout-${mode}.js`)));
const outBin = path.resolve(root, arg('bin', path.join('tools', 'out', `wind-${mode}.bin`)));
if (!Number.isInteger(seed)) {
  console.error(`--seed 必须是整数，收到 ${arg('seed', '')}`);
  process.exit(2);
}
if (!/^[a-z0-9]+$/.test(tag)) {
  console.error(`--tag 只能用小写字母和数字，收到 ${tag}`);
  process.exit(2);
}
console.log(`难度 ${mode}，种子 ${seed}，id 前缀 ${tag}，js → ${path.relative(root, outJs)}，bin → ${path.relative(root, outBin)}`);

const t00 = performance.now();
await RAPIER.init();
const catalog = buildCatalog();
const layout = buildLayout(catalog);
const N = catalog.recordCount;
const faces = layout.faces;
const rnd = mulberry32(seed);

// ── 四元数小工具 ──
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qaxis = (ax, ang) => {
  const s = Math.sin(ang / 2);
  return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)];
};
/** 平躺（厚度朝上）+ 随机偏航 + 一点点随机倾斜 */
const FLAT = qaxis([1, 0, 0], -Math.PI / 2); // 本地 +Z（封面法线）转到世界 +Y
function flatQuat() {
  const yaw = qaxis([0, 1, 0], rnd() * Math.PI * 2);
  const tilt = qmul(qaxis([1, 0, 0], (rnd() * 2 - 1) * 0.12), qaxis([0, 0, 1], (rnd() * 2 - 1) * 0.12));
  return qmul(qmul(yaw, tilt), FLAT);
}
function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// ── 可落点：店内、离墙与落地碰撞体至少 margin、避开门口（开场时门扇会扫过） ──
const b = layout.bounds;
const floorBlockers = layout.colliders.filter((c) => c.minY < 0.25);
function freePoint(x, z) {
  if (x < b.minX + W.margin || x > b.maxX - W.margin || z < b.minZ + W.margin || z > b.maxZ - W.margin) return false;
  if (x > W.door.x0 && x < W.door.x1 && z > W.door.z0 && z < W.door.z1) return false;
  for (const c of floorBlockers) {
    if (x > c.minX - W.margin && x < c.maxX + W.margin && z > c.minZ - W.margin && z < c.maxZ + W.margin) return false;
  }
  return true;
}

// ── 随机顺序吸附：同层最小间距 minDist，跑到塞不下为止 ──
const CELL = W.minDist;
function poisson(sampler, maxAttempts) {
  const hash = new Map();
  const pts = [];
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const p = sampler();
    if (!p) continue;
    const [x, z] = p;
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    let ok = true;
    for (let i = -1; i <= 1 && ok; i++) {
      for (let j = -1; j <= 1 && ok; j++) {
        const list = hash.get((cx + i + 512) * 1024 + (cz + j + 512));
        if (!list) continue;
        for (const q of list) {
          if (Math.hypot(q[0] - x, q[1] - z) < W.minDist) {
            ok = false;
            break;
          }
        }
      }
    }
    if (!ok) continue;
    const k = (cx + 512) * 1024 + (cz + 512);
    let list = hash.get(k);
    if (!list) hash.set(k, (list = []));
    list.push([x, z]);
    pts.push({ x, z, layer: 0 });
  }
  return pts;
}
/** 逐层撒点直到攒够 need 个（最多 maxLayers 层）；每层各自保证最小间距，层与层之间靠高度差分开 */
function fill(sampler, need, attemptsPerLayer, maxLayers = 6) {
  const out = [];
  for (let layer = 0; layer < maxLayers && out.length < need; layer++) {
    const pts = poisson(sampler, attemptsPerLayer);
    for (const p of pts) {
      p.layer = layer;
      out.push(p);
    }
  }
  return out;
}
/** 某张唱片落点相对某个货架面的 (d, u) */
function faceCoords(face, x, z) {
  const dx = x - face.o[0];
  const dz = z - face.o[2];
  return { d: dx * face.n[0] + dz * face.n[2], u: dx * face.u[0] + dz * face.u[2] };
}
const bandSampler = (face) => () => {
  const d = M.dMin + rnd() * (M.dMax - M.dMin);
  const u = -M.uPad + rnd() * (face.width + 2 * M.uPad);
  const p = facePoint(face, u, 0, d);
  return freePoint(p[0], p[2]) ? [p[0], p[2]] : null;
};

const recordsOfFace = faces.map(() => []);
for (let r = 0; r < N; r++) recordsOfFace[layout.slotFace[r]].push(r);

// ── 按难度分配落点 ──
const target = new Array(N);
let crossFallback = 0;
if (mode === 'gale') {
  for (const face of faces) {
    const list = recordsOfFace[face.index];
    const pts = shuffle(fill(bandSampler(face), list.length, 150000));
    if (pts.length < list.length) throw new Error(`${face.name} 的落点不够：${pts.length} < ${list.length}`);
    list.forEach((r, i) => {
      target[r] = pts[i];
    });
    console.log(`  ${face.name}：${list.length} 张 ← ${pts.length} 个落点（${Math.max(...pts.map((p) => p.layer)) + 1} 层）`);
  }
} else if (mode === 'storm') {
  const pools = faces.map((face) => fill(bandSampler(face), N, 150000));
  console.log(`  各面落点池：${pools.map((p, i) => `${faces[i].name} ${p.length}`).join('、')}`);
  const order = shuffle(Array.from({ length: N }, (_, r) => r));
  for (const r of order) {
    const own = layout.slotFace[r];
    let total = 0;
    for (let g = 0; g < faces.length; g++) if (g !== own) total += pools[g].length;
    let pick = -1;
    if (total > 0) {
      let roll = rnd() * total;
      for (let g = 0; g < faces.length; g++) {
        if (g === own) continue;
        roll -= pools[g].length;
        if (roll < 0) {
          pick = g;
          break;
        }
      }
      if (pick < 0) for (let g = faces.length - 1; g >= 0; g--) if (g !== own && pools[g].length) pick = g;
    } else {
      for (let g = 0; g < faces.length; g++) {
        if (pools[g].length) {
          pick = g;
          break;
        }
      }
      crossFallback++;
    }
    if (pick < 0) throw new Error('落点不够：所有池子都空了');
    target[r] = pools[pick].pop();
  }
} else {
  const sampler = () => {
    const x = b.minX + rnd() * (b.maxX - b.minX);
    const z = b.minZ + rnd() * (b.maxZ - b.minZ);
    return freePoint(x, z) ? [x, z] : null;
  };
  const pts = shuffle(fill(sampler, N, 600000));
  if (pts.length < N) throw new Error(`落点不够：${pts.length} < ${N}`);
  for (let r = 0; r < N; r++) target[r] = pts[r];
  console.log(`  全屋落点 ${pts.length} 个（${Math.max(...pts.map((p) => p.layer)) + 1} 层）`);
}
{
  const layers = new Array(6).fill(0);
  for (const t of target) layers[t.layer]++;
  console.log(`  层分布：${layers.map((n, i) => (n ? `第 ${i + 1} 层 ${n} 张` : '')).filter(Boolean).join('、')}`);
}

// ── 物理世界 ──
const world = new RAPIER.World({ x: 0, y: PHYS.gravity, z: 0 });
world.timestep = PHYS.dt;
world.lengthUnit = PHYS.lengthUnit;
world.numSolverIterations = PHYS.solverIters;
const boxes = staticBoxes(layout);
for (const bx of boxes) {
  world.createCollider(
    RAPIER.ColliderDesc.cuboid((bx.max[0] - bx.min[0]) / 2, (bx.max[1] - bx.min[1]) / 2, (bx.max[2] - bx.min[2]) / 2)
      .setTranslation((bx.max[0] + bx.min[0]) / 2, (bx.max[1] + bx.min[1]) / 2, (bx.max[2] + bx.min[2]) / 2)
      .setFriction(PHYS.friction),
  );
}

const HX = REC.w / 2;
const HY = REC.h / 2;
const HZ = PHYS.colT / 2;
const bodies = [];
const colliders = [];
const byHandle = new Map();
for (let r = 0; r < N; r++) {
  const t = target[r];
  const q = flatQuat();
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(t.x, W.drop + t.layer * W.layerGap + rnd() * 0.006, t.z)
      .setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] })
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
console.log(`建好 ${N} 个刚体 + ${boxes.length} 个静态碰撞体，用时 ${(performance.now() - t00).toFixed(0)} ms`);

// ── 沉降 ──
function maxSpeed() {
  let m = 0;
  for (const body of bodies) {
    if (body.isSleeping()) continue;
    const v = body.linvel();
    const s = Math.hypot(v.x, v.y, v.z);
    if (s > m) m = s;
  }
  return m;
}
const tSettle = performance.now();
let steps = 0;
let calm = 0;
for (; steps < W.maxSteps; steps++) {
  world.step();
  if (steps % 20 === 19) {
    if (maxSpeed() < 0.03) {
      if (++calm >= 2) break;
    } else calm = 0;
  }
}
console.log(`沉降：${steps + 1} 步，${(performance.now() - tSettle).toFixed(0)} ms，剩余最大速度 ${maxSpeed().toFixed(3)} m/s`);

function readPoses() {
  const out = new Float32Array(N * 7);
  for (let r = 0; r < N; r++) {
    const t = bodies[r].translation();
    const q = bodies[r].rotation();
    const o = r * 7;
    out[o] = t.x;
    out[o + 1] = t.y;
    out[o + 2] = t.z;
    out[o + 3] = q.x;
    out[o + 4] = q.y;
    out[o + 5] = q.z;
    out[o + 6] = q.w;
  }
  return out;
}

// ── 视觉穿插统计（用 10 mm 的模型厚度，比 12 mm 的碰撞体更严） ──
const staticObbs = boxes.map((bx) => obbFromAabb(bx.min, bx.max));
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
  return (
    `唱片之间 >5mm ${s.over5} 张（${((s.over5 / N) * 100).toFixed(2)}%）、>1mm ${s.over1} 张、最深 ${(s.maxRec * 1000).toFixed(1)} mm；` +
    `与地板 / 墙 / 货架 / 装饰 >5mm ${s.statOver5} 张、>1mm ${s.statOver1} 张、最深 ${(s.maxStat * 1000).toFixed(1)} mm`
  );
}
console.log(`松弛前：${fmt(visualStats(readPoses()))}`);

// ── 推离松弛（与 tools/quake-sim.mjs 同一套） ──
function relaxRound(gain) {
  for (const body of bodies) {
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }
  world.step();
  world.step();
  const corr = new Float64Array(N * 3);
  let pairs = 0;
  for (let i = 0; i < N; i++) {
    world.contactPairsWith(colliders[i], (cj) => {
      const j = byHandle.get(cj.handle);
      if (j === undefined || j <= i) return;
      let depth = 0;
      let nx = 0;
      let ny = 0;
      let nz = 0;
      world.contactPair(colliders[i], cj, (m) => {
        const n = m.normal();
        for (let k = 0; k < m.numContacts(); k++) {
          const d = -m.contactDist(k);
          if (d > depth) {
            depth = d;
            nx = n.x;
            ny = n.y;
            nz = n.z;
          }
        }
      });
      if (depth <= W.allow) return;
      const pi = bodies[i].translation();
      const pj = bodies[j].translation();
      const sgn = (pj.x - pi.x) * nx + (pj.y - pi.y) * ny + (pj.z - pi.z) * nz >= 0 ? 1 : -1;
      const s = sgn * gain * 0.5 * Math.min(depth, 0.02);
      corr[i * 3] -= nx * s;
      corr[i * 3 + 1] -= ny * s;
      corr[i * 3 + 2] -= nz * s;
      corr[j * 3] += nx * s;
      corr[j * 3 + 1] += ny * s;
      corr[j * 3 + 2] += nz * s;
      pairs++;
    });
  }
  for (let r = 0; r < N; r++) {
    const cx = corr[r * 3];
    const cy = corr[r * 3 + 1];
    const cz = corr[r * 3 + 2];
    if (cx === 0 && cy === 0 && cz === 0) continue;
    const t = bodies[r].translation();
    bodies[r].setTranslation({ x: t.x + cx, y: t.y + cy, z: t.z + cz }, true);
  }
  for (let k = 0; k < W.relaxSteps; k++) world.step();
  return pairs;
}
const tRelax = performance.now();
for (let round = 0; round < W.relaxRounds; round++) {
  const pairs = relaxRound(W.relaxGain);
  console.log(`松弛第 ${round + 1} 轮：修正 ${pairs} 对 → ${fmt(visualStats(readPoses()))}`);
}
for (let k = 0; k < 90; k++) world.step();
console.log(`松弛 ${W.relaxRounds} 轮 + 收尾，用时 ${(performance.now() - tRelax).toFixed(0)} ms`);

const poses = readPoses();
const final = visualStats(poses);
console.log(`最终：${fmt(final)}`);

// ── 分布与难度规则复核 ──
let outside = 0;
let inShelf = 0;
let top = 0;
let regionBad = 0;
let crossOk = 0;
const start = layout.slotPoses;
let moved = 0;
let sumDist = 0;
let maxDist = 0;
for (let r = 0; r < N; r++) {
  const o = r * 7;
  const x = poses[o];
  const y = poses[o + 1];
  const z = poses[o + 2];
  if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ || y < 0) outside++;
  for (const c of layout.colliders) {
    if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ && y < c.maxY) inShelf++;
  }
  for (const c of obbCorners(obbFromPose(poses.subarray(o, o + 7), HX, HY, REC.t / 2))) if (c[1] > top) top = c[1];
  const dist = Math.hypot(x - start[o], y - start[o + 1], z - start[o + 2]);
  sumDist += dist;
  if (dist > maxDist) maxDist = dist;
  if (dist > 0.3) moved++;
  if (mode !== 'tornado') {
    const own = layout.slotFace[r];
    let inOwn = false;
    let inOther = false;
    for (const face of faces) {
      const { d, u } = faceCoords(face, x, z);
      const hit = d > 0.02 && d < M.dMax + 0.45 && u > -M.uPad - 0.45 && u < face.width + M.uPad + 0.45;
      if (!hit) continue;
      if (face.index === own) inOwn = true;
      else inOther = true;
    }
    if (mode === 'gale' && !inOwn) regionBad++;
    if (mode === 'storm') {
      if (inOther) crossOk++;
      else regionBad++;
    }
  }
}
console.log(`堆最高点 ${top.toFixed(2)} m；越出房间 ${outside} 张；中心落在货架体内 ${inShelf} 张`);
console.log(`离开原槽位 0.3 m 以上：${moved}/${N} 张；平均离原槽位 ${(sumDist / N).toFixed(2)} m，最远 ${maxDist.toFixed(2)} m`);
{
  const o = 0;
  const d0 = Math.hypot(poses[o] - start[o], poses[o + 1] - start[o + 1], poses[o + 2] - start[o + 2]);
  console.log(`1 号唱片离原槽位 ${d0.toFixed(2)} m，落在 (${poses[o].toFixed(2)}, ${poses[o + 2].toFixed(2)})`);
}
if (mode === 'storm') console.log(`跨货架 ${crossOk}/${N} 张（${((crossOk / N) * 100).toFixed(1)}%），分配时回落到自己那面的 ${crossFallback} 张`);

// ── 导出 ──
let hash = 0x811c9dc5;
const bytes = new Uint8Array(poses.buffer);
for (let i = 0; i < bytes.length; i++) hash = Math.imul(hash ^ bytes[i], 0x01000193) >>> 0;
const id = `${tag}-${hash.toString(16).padStart(8, '0')}`;
console.log(`布局 id ${id}，位姿 ${poses.length} 个 float32（${(bytes.length / 1024).toFixed(1)} KB）`);
const EXPORT = { gale: 'GALE', storm: 'STORM', tornado: 'TORNADO' }[mode];
if (write) {
  const b64 = Buffer.from(bytes).toString('base64');
  const cmd = `node tools/wind-sim.mjs --mode=${mode} --seed=${seed} --tag=${tag} --out=${path.relative(root, outJs)}`;
  await mkdir(path.dirname(outBin), { recursive: true });
  await writeFile(outBin, Buffer.from(bytes));
  console.log(`已写入 ${path.relative(root, outBin)}（${(bytes.length / 1024).toFixed(1)} KB，给 tools/check-poses.mjs 复核）`);
  await writeFile(
    outJs,
    `// 由 tools/wind-sim.mjs 生成，请勿手改。重新生成：${cmd}\n` +
      `// 位姿：Float32Array(${N} × 7) = [x, y, z, qx, qy, qz, qw] × ${N}，base64 编码。\n` +
      `export const ${EXPORT}_LAYOUT_ID = '${id}';\n` +
      `export const ${EXPORT}_POSES_B64 =\n  '${b64}';\n`,
  );
  console.log(`已写入 ${path.relative(root, outJs)}（base64 ${(b64.length / 1024).toFixed(1)} KB）`);
}
console.log(`总用时 ${((performance.now() - t00) / 1000).toFixed(1)} s`);
const ok =
  final.over5 / N <= 0.01 &&
  final.statOver5 === 0 &&
  outside === 0 &&
  inShelf === 0 &&
  regionBad === 0;
console.log(
  ok
    ? '✓ 达标（穿插 >5mm ≤ 1%、没有唱片陷进地板 / 墙 / 货架 / 装饰、落点符合该难度规则）'
    : `✗ 未达标（区域不符 ${regionBad} 张、越界 ${outside}、落进货架 ${inShelf}）`,
);
process.exit(ok ? 0 : 1);
