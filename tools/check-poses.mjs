// 复核一份位姿快照的视觉穿插 / 越界（离线震后布局、运行期导出都用它）。
// 用法：node tools/check-poses.mjs <位姿.bin> [--strict]
//   位姿文件 = Float32 小端，N × 7（x y z qx qy qz qw）
//   --strict：唱片之间 >5 mm 的占比超过 1% 时退出码 1（docs/PLAN.md §8 的验收线）
// 厚度按 10 mm 的模型算（碰撞体是 12 mm），比运行时更严。

import { readFile } from 'node:fs/promises';
import { buildCatalog } from '../src/data/catalog.js';
import { buildLayout } from '../src/data/layout.js';
import { staticBoxes } from '../src/physics/statics.js';
import { REC } from '../src/config.js';
import { obbFromPose, obbFromAabb, obbCorners, maxPenetrations, penetration } from './lib/obb.mjs';

const file = process.argv[2];
if (!file) {
  console.error('用法：node tools/check-poses.mjs <位姿.bin> [--strict]');
  process.exit(2);
}
const strict = process.argv.includes('--strict');

const buf = await readFile(file);
const poses = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const N = poses.length / 7;
if (!Number.isInteger(N) || N === 0) {
  console.error(`位姿文件长度不对：${buf.byteLength} 字节`);
  process.exit(2);
}

const catalog = buildCatalog();
const layout = buildLayout(catalog);
const staticObbs = staticBoxes(layout).map((b) => obbFromAabb(b.min, b.max));
const HX = REC.w / 2;
const HY = REC.h / 2;
const HZ = REC.t / 2;

const obbs = [];
for (let r = 0; r < N; r++) obbs.push(obbFromPose(poses.subarray(r * 7, r * 7 + 7), HX, HY, HZ));

// 唱片之间
const worst = maxPenetrations(obbs);
let over1 = 0;
let over5 = 0;
let maxP = 0;
let maxPi = -1;
for (let r = 0; r < N; r++) {
  const w = worst[r];
  if (w > 0.001) over1++;
  if (w > 0.005) over5++;
  if (w > maxP) {
    maxP = w;
    maxPi = r;
  }
}

// 唱片与地板 / 墙 / 货架
let sOver5 = 0;
let sMax = 0;
for (let r = 0; r < N; r++) {
  let w = 0;
  for (const s of staticObbs) w = Math.max(w, penetration(obbs[r], s));
  if (w > 0.005) sOver5++;
  if (w > sMax) sMax = w;
}

// 越界 / 落进货架体内 / 高度
const b = layout.bounds;
let outside = 0;
let inShelf = 0;
let minY = Infinity;
let top = 0;
for (let r = 0; r < N; r++) {
  const o = r * 7;
  const x = poses[o];
  const y = poses[o + 1];
  const z = poses[o + 2];
  if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ || y < 0) outside++;
  for (const c of layout.colliders) {
    if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ && y < c.maxY) inShelf++;
  }
  if (y < minY) minY = y;
  for (const c of obbCorners(obbs[r])) if (c[1] > top) top = c[1];
}

const pct = (n) => ((n / N) * 100).toFixed(2) + '%';
console.log(`位姿 ${N} 张${N === catalog.recordCount ? '（全部）' : `（全店 ${catalog.recordCount} 张的一部分）`}`);
console.log(`唱片之间  >1 mm ${over1}（${pct(over1)}）  >5 mm ${over5}（${pct(over5)}）  最深 ${(maxP * 1000).toFixed(1)} mm${maxPi >= 0 ? `（第 ${maxPi} 张）` : ''}`);
console.log(`唱片与静态  >5 mm ${sOver5}  最深 ${(sMax * 1000).toFixed(1)} mm`);
console.log(`越界 ${outside}  落进货架体内 ${inShelf}  最低中心 ${minY.toFixed(4)} m  堆顶 ${top.toFixed(3)} m`);

if (strict && over5 / N > 0.01) {
  console.error(`不合格：>5 mm 占 ${pct(over5)}，超过 1%`);
  process.exit(1);
}
