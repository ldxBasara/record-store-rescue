// 装饰与绿植的离线复核（M8）：
//   1. 数量：22 盆绿植（大型 8 / 中小 8 / 吊篮 6）+ 13 类装饰
//   2. 天花板装饰的最低点高于演示巡航高度（2.8 m）+ 唱片外接半径，唱片飞不过去
//   3. 碰撞体都在店内、彼此不重叠（同一件道具的「十」字近似除外）、不压货架与收银台
//   4. 两套震后布局里，没有任何一张唱片嵌进装饰碰撞体（>5 mm 记为不合格），并报告最小净空
//   5. 玩家可达性：从出生点出发，每个货架面的每一列前面都还站得下人
// 用法：node tools/check-decor.mjs [--strict]   （--strict：任何一条不满足就 exit 1）

import { readFile } from 'node:fs/promises';
import { buildCatalog } from '../src/data/catalog.js';
import { buildLayout, facePoint } from '../src/data/layout.js';
import { REC, PLAYER, ROOM, SLOT, DEMO } from '../src/config.js';
import * as D from '../src/data/decor.js';
import { obbFromPose, obbFromAabb } from './lib/obb.mjs';

const strict = process.argv.includes('--strict');
let failed = 0;
const ok = (cond, msg) => {
  console.log((cond ? '  ✓ ' : '  ✗ ') + msg);
  if (!cond) failed++;
};

const catalog = buildCatalog();
const layout = buildLayout(catalog);
const decor = D.decorColliders();
const base = layout.colliders.filter((c) => !c.decor);

// ───────────── 1. 数量 ─────────────
console.log('【数量】');
ok(D.LARGE_PLANTS.length === 8, `大型盆栽 ${D.LARGE_PLANTS.length} 盆（琴叶榕 ${D.LARGE_PLANTS.filter((p) => p.species === 'fig').length} / 橡皮树 ${D.LARGE_PLANTS.filter((p) => p.species === 'rubber').length} / 散尾葵 ${D.LARGE_PLANTS.filter((p) => p.species === 'palm').length} / 龟背竹 ${D.LARGE_PLANTS.filter((p) => p.species === 'monstera').length}）`);
ok(D.SMALL_PLANTS.length === 8, `中小盆栽 ${D.SMALL_PLANTS.length} 盆（多肉 ${D.SMALL_PLANTS.filter((p) => p.species === 'succulent').length} / 虎尾兰 ${D.SMALL_PLANTS.filter((p) => p.species === 'snake').length} / 绿萝 ${D.SMALL_PLANTS.filter((p) => p.species === 'pothos').length}）`);
ok(D.HANGING_PLANTS.length === 6, `吊篮 ${D.HANGING_PLANTS.length} 盆（波士顿蕨）`);
ok(D.LARGE_PLANTS.length + D.SMALL_PLANTS.length + D.HANGING_PLANTS.length === 22, '绿植合计 22 盆');
const cats = D.DECOR_COUNTS.categories;
const catNames = Object.keys(cats);
ok(catNames.length === 13, `装饰 ${catNames.length} 类：${catNames.map((k) => `${k}×${cats[k]}`).join('、')}`);
ok(catNames.every((k) => cats[k] >= 1), '13 类装饰每一类至少 1 件');
ok(D.POSTERS.length >= 12, `像素海报 ${D.POSTERS.length} 张（要求 ≥12）`);

// ───────────── 2. 天花板装饰高度 ─────────────
console.log('【天花板装饰】');
const recRadius = Math.hypot(REC.w / 2, REC.h / 2, REC.t / 2);
const need = DEMO.cruiseY + recRadius;
ok(D.CEILING_MIN_Y > need, `天花板装饰最低点 ${D.CEILING_MIN_Y.toFixed(3)} m > 演示巡航高度 ${DEMO.cruiseY} m + 唱片外接半径 ${recRadius.toFixed(3)} m = ${need.toFixed(3)} m`);
ok(D.CEILING_MIN_Y > 1.6, '高于玩家丢弃唱片能到的最高点（1.5 m）');

// ───────────── 3. 碰撞体 ─────────────
console.log('【碰撞体】');
const hx = ROOM.x / 2;
const hz = ROOM.z / 2;
let outRoom = 0;
for (const c of decor) {
  if (c.minX < -hx - 1e-6 || c.maxX > hx + 1e-6 || c.minZ < -hz - 1e-6 || c.maxZ > hz + 1e-6 || c.minY < -1e-6 || c.maxY > ROOM.h) outRoom++;
}
ok(outRoom === 0, `${decor.length} 个装饰碰撞体全部在店内（越界 ${outRoom}）`);

const overlap3 = (a, b) =>
  a.minX < b.maxX - 1e-6 && a.maxX > b.minX + 1e-6 && a.minZ < b.maxZ - 1e-6 && a.maxZ > b.minZ + 1e-6 && a.minY < b.maxY - 1e-6 && a.maxY > b.minY + 1e-6;
let hitBase = 0;
const hitBaseNames = new Set();
for (const c of decor) {
  for (const b of base) {
    if (overlap3(c, b)) {
      hitBase++;
      hitBaseNames.add(`${c.name} × ${b.name}`);
    }
  }
}
ok(hitBase === 0, `装饰不压货架 / 收银台（重叠 ${hitBase}${hitBaseNames.size ? '：' + [...hitBaseNames].join('，') : ''}）`);
let hitSelf = 0;
const hitSelfNames = new Set();
for (let i = 0; i < decor.length; i++) {
  for (let j = i + 1; j < decor.length; j++) {
    if (decor[i].name === decor[j].name) continue; // 同一件道具的「十」字近似本来就重叠
    if (overlap3(decor[i], decor[j])) {
      hitSelf++;
      hitSelfNames.add(`${decor[i].name} × ${decor[j].name}`);
    }
  }
}
ok(hitSelf === 0, `装饰之间不互相重叠（重叠 ${hitSelf}${hitSelfNames.size ? '：' + [...hitSelfNames].join('，') : ''}）`);

// 出生点不在任何装饰碰撞体里（check-layout.mjs 也会查一次）
{
  const c = decor.find((k) => {
    const px = Math.max(k.minX, Math.min(PLAYER.start.x, k.maxX));
    const pz = Math.max(k.minZ, Math.min(PLAYER.start.z, k.maxZ));
    return Math.hypot(PLAYER.start.x - px, PLAYER.start.z - pz) < PLAYER.radius && k.minY < 1.7;
  });
  ok(!c, `出生点 (${PLAYER.start.x}, ${PLAYER.start.z}) 不被装饰挡住${c ? '（被 ' + c.name + ' 挡住）' : ''}`);
}

// ───────────── 4. 唱片净空 ─────────────
console.log('【唱片净空】');
const HX = REC.w / 2;
const HY = REC.h / 2;
const HZ = REC.t / 2;
const decorObbs = decor.map((c) => obbFromAabb([c.minX, c.minY, c.minZ], [c.maxX, c.maxY, c.maxZ]));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** 分离轴下界：两个盒子在所有候选轴上的最大分离量（>0 = 不相交，数值是真实距离的下界） */
function separation(A, B) {
  const d = [B.c[0] - A.c[0], B.c[1] - A.c[1], B.c[2] - A.c[2]];
  let best = -Infinity;
  const test = (L) => {
    const len = Math.hypot(L[0], L[1], L[2]);
    if (len < 1e-6) return;
    const n = [L[0] / len, L[1] / len, L[2] / len];
    const rA = A.h[0] * Math.abs(dot(A.ax[0], n)) + A.h[1] * Math.abs(dot(A.ax[1], n)) + A.h[2] * Math.abs(dot(A.ax[2], n));
    const rB = B.h[0] * Math.abs(dot(B.ax[0], n)) + B.h[1] * Math.abs(dot(B.ax[1], n)) + B.h[2] * Math.abs(dot(B.ax[2], n));
    const s = Math.abs(dot(d, n)) - rA - rB;
    if (s > best) best = s;
  };
  for (const a of A.ax) test(a);
  for (const b of B.ax) test(b);
  for (const a of A.ax) for (const b of B.ax) test([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
  return best;
}

const files = [
  ['第一批', 'tools/out/quake.bin'],
  ['第二批', 'tools/out/quake-q2.bin'],
  ['大风', 'tools/out/wind-gale.bin'],
  ['狂风', 'tools/out/wind-storm.bin'],
  ['龙卷风', 'tools/out/wind-tornado.bin'],
];
for (const [label, file] of files) {
  const buf = await readFile(new URL('../' + file, import.meta.url));
  const poses = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const n = poses.length / 7;
  let minGap = Infinity;
  let minName = '';
  let minRec = -1;
  let over5 = 0;
  let touching = 0;
  for (let r = 0; r < n; r++) {
    const o = obbFromPose(poses.subarray(r * 7, r * 7 + 7), HX, HY, HZ);
    // 先用包围球粗筛：装饰碰撞体的外接半径 + 唱片外接半径
    for (let k = 0; k < decorObbs.length; k++) {
      const c = decor[k];
      const cx = (c.minX + c.maxX) / 2;
      const cy = (c.minY + c.maxY) / 2;
      const cz = (c.minZ + c.maxZ) / 2;
      const rad = Math.hypot(c.maxX - c.minX, c.maxY - c.minY, c.maxZ - c.minZ) / 2;
      const d = Math.hypot(o.c[0] - cx, o.c[1] - cy, o.c[2] - cz) - rad - recRadius;
      if (d > minGap && d > 0.5) continue; // 明显够不着
      const s = separation(o, decorObbs[k]);
      if (s < minGap) {
        minGap = s;
        minName = c.name;
        minRec = r;
      }
      if (s <= 0) touching++;
      if (s < -0.005) over5++;
    }
  }
  ok(over5 === 0, `${label}：嵌入装饰 >5 mm 的唱片 ${over5} 张（应为 0）`);
  console.log(`    ${label}：最小净空 ${(minGap * 1000).toFixed(1)} mm（第 ${minRec} 张 ↔ ${minName}），接触/相交 ${touching} 处`);
  ok(minGap > 0.005, `${label}：所有唱片与装饰至少留 5 mm 净空`);
}

// ───────────── 5. 玩家可达性 ─────────────
console.log('【玩家可达性】');
{
  const CELL = 0.05;
  const r = PLAYER.radius;
  const nx = Math.round(ROOM.x / CELL);
  const nz = Math.round(ROOM.z / CELL);
  const blockers = layout.colliders.filter((c) => c.minY < 1.7 && c.maxY > 0.05);
  const free = new Uint8Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const x = -hx + (ix + 0.5) * CELL;
      const z = -hz + (iz + 0.5) * CELL;
      let blocked = x < -hx + r || x > hx - r || z < -hz + r || z > hz - r;
      if (!blocked) {
        for (const c of blockers) {
          const cx = Math.max(c.minX, Math.min(x, c.maxX));
          const cz = Math.max(c.minZ, Math.min(z, c.maxZ));
          if (Math.hypot(x - cx, z - cz) < r) {
            blocked = true;
            break;
          }
        }
      }
      free[iz * nx + ix] = blocked ? 0 : 1;
    }
  }
  const cellOf = (x, z) => Math.floor((z + hz) / CELL) * nx + Math.floor((x + hx) / CELL);
  const reach = new Uint8Array(nx * nz);
  const start = cellOf(PLAYER.start.x, PLAYER.start.z);
  const queue = [start];
  if (free[start]) reach[start] = 1;
  while (queue.length) {
    const i = queue.pop();
    const ix = i % nx;
    const iz = Math.floor(i / nx);
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const jx = ix + dx;
      const jz = iz + dz;
      if (jx < 0 || jx >= nx || jz < 0 || jz >= nz) continue;
      const j = jz * nx + jx;
      if (!free[j] || reach[j]) continue;
      reach[j] = 1;
      queue.push(j);
    }
  }
  let reachCells = 0;
  for (let i = 0; i < reach.length; i++) reachCells += reach[i];
  ok(reach[start] === 1, '出生点可站立');
  ok(reachCells > 0.6 * nx * nz * 0.75, `可走区域占店内 ${((reachCells / (nx * nz)) * 100).toFixed(1)}%（含货架与道具占掉的地面）`);

  let badCols = 0;
  const badList = [];
  for (const face of layout.faces) {
    for (let col = 0; col < face.cols; col++) {
      const u = col * SLOT.cellW + SLOT.cellW / 2;
      let found = false;
      for (const d of [0.4, 0.55, 0.7, 0.85, 1.0, 1.2, 1.5]) {
        const p = facePoint(face, u, 0, d);
        if (reach[cellOf(p[0], p[2])]) {
          found = true;
          break;
        }
      }
      if (!found) {
        badCols++;
        badList.push(`${face.name} 第 ${col + 1} 列`);
      }
    }
  }
  ok(badCols === 0, `每个货架面的每一列前面都站得下人（走不到的列 ${badCols}${badList.length ? '：' + badList.join('、') : ''}）`);
}

console.log(failed === 0 ? '\n✓ 装饰复核全部通过' : `\n✗ ${failed} 项不通过`);
if (strict && failed > 0) process.exit(1);
