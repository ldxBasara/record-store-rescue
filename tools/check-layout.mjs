// 布局校验：格子 / 槽位 / 展示牌数量、槽位不重叠、射线解析全量校验。
// 用法：node tools/check-layout.mjs   （任何一条不满足就 exit 1）

import { buildCatalog, RECORD_COUNT, ALBUM_COUNT } from '../src/data/catalog.js';
import { buildLayout, rayFace, resolveSlot, recordAtCellSlot, facePoint, displayRects, tagRect } from '../src/data/layout.js';
import { ROOM, SLOT, REC, PLAYER, SHELF } from '../src/config.js';

let failed = 0;
function ok(cond, msg) {
  if (cond) {
    console.log('  ✓ ' + msg);
  } else {
    failed++;
    console.log('  ✗ ' + msg);
  }
}

const t0 = performance.now();
const catalog = buildCatalog();
const layout = buildLayout(catalog);
const { faces, cells } = layout;

console.log('【数量】');
ok(catalog.albums.length === ALBUM_COUNT, `专辑 ${catalog.albums.length} 个`);
const tens = catalog.albums.filter((a) => a.size === 10).length;
const fives = catalog.albums.filter((a) => a.size === 5).length;
ok(tens === 160 && fives === 320, `10 张专辑 ${tens} 个、5 张专辑 ${fives} 个`);
ok(catalog.recordCount === RECORD_COUNT && catalog.albums.at(-1).first + catalog.albums.at(-1).size === 3200, `唱片 ${catalog.recordCount} 张`);
ok(cells.length === 480, `专辑格 ${cells.length} 个`);
const slots = cells.reduce((s, c) => s + c.size, 0);
ok(slots === 3200, `槽位 ${slots} 个`);
ok(cells.filter((c) => c.hasDisplay).length === 320, `封面展示牌 ${cells.filter((c) => c.hasDisplay).length} 个`);
const perFace = faces.map((f) => `${f.name} ${f.cols}×${f.rows}=${f.cellCount}`).join('，');
ok(faces.reduce((s, f) => s + f.cellCount, 0) === 480, `各面：${perFace}`);
ok(catalog.artists.length === 160 && new Set(catalog.artists.map((a) => a.name)).size === 160, '作者 160 位且不重名');
ok(new Set(catalog.albums.map((a) => a.title + '|' + a.artist)).size === 480, '同一作者内专辑名不重复');
ok(new Set(catalog.albums.map((a) => a.seed)).size === 480, '专辑种子互不相同');

console.log('【几何】');
const pos = layout.slotPoses;
const seen = new Set();
let dup = 0;
let outside = 0;
let minGap = Infinity;
const key = (i) => `${pos[i * 7].toFixed(4)},${pos[i * 7 + 1].toFixed(4)},${pos[i * 7 + 2].toFixed(4)}`;
for (let r = 0; r < RECORD_COUNT; r++) {
  const k = key(r);
  if (seen.has(k)) dup++;
  seen.add(k);
  const x = pos[r * 7];
  const y = pos[r * 7 + 1];
  const z = pos[r * 7 + 2];
  if (Math.abs(x) > ROOM.x / 2 || Math.abs(z) > ROOM.z / 2 || y < 0 || y > ROOM.h) outside++;
}
ok(dup === 0, `槽位位置无重复（重复 ${dup}）`);
ok(outside === 0, `槽位全部在店内（越界 ${outside}）`);
// 同格相邻唱片的净间距
for (const cell of cells) {
  for (let k = 0; k + 1 < cell.size; k++) {
    if (k === SLOT.perRow - 1) continue; // 跨排
    const a = recordAtCellSlot(layout, cell, k);
    const b = recordAtCellSlot(layout, cell, k + 1);
    minGap = Math.min(minGap, Math.hypot(pos[a * 7] - pos[b * 7], pos[a * 7 + 1] - pos[b * 7 + 1], pos[a * 7 + 2] - pos[b * 7 + 2]) - REC.w);
  }
}
ok(minGap > 0.0025 && minGap < 0.0035, `同排相邻唱片净间距 ${(minGap * 1000).toFixed(2)} mm（应为 3 mm）`);
// 墙架必须朝店内；中岛两面必须背靠背（各自朝外）
let facing = 0;
for (const f of faces) {
  if (f.kind === 'wall') {
    const c = facePoint(f, f.width / 2, 0, 0);
    if (-c[0] * f.n[0] + -c[2] * f.n[2] > 0) facing++;
  } else {
    const zc = SHELF.islandZ[f.island];
    if ((f.o[2] - zc) * f.n[2] > 0) facing++;
  }
}
ok(facing === faces.length, `8 个货架面朝向正确（墙架朝内、中岛背靠背）（${facing}/${faces.length}）`);

console.log('【射线解析】');
function shoot(face, u, v, from) {
  // 从 from（相对命中点的偏移：沿法线 + 沿 u + 沿 v）射向 (u, v)
  const target = facePoint(face, u, v, 0);
  const o = [target[0] + face.n[0] * from[0] + face.u[0] * from[1], target[1] + from[2], target[2] + face.n[2] * from[0] + face.u[2] * from[1]];
  const d = [target[0] - o[0], target[1] - o[1], target[2] - o[2]];
  const len = Math.hypot(d[0], d[1], d[2]);
  d[0] /= len;
  d[1] /= len;
  d[2] /= len;
  const hit = rayFace(face, o[0], o[1], o[2], d[0], d[1], d[2], 100);
  if (!hit) return null;
  return { ...resolveSlot(layout, face, hit.u, hit.v), t: hit.t };
}
const offsets = [
  [1.5, 0, 0], // 正前方 1.5 m
  [1.2, 0.8, 0], // 斜侧
  [1.2, -0.8, 0],
  [1.2, 0, 0.5], // 俯视
  [1.2, 0, -0.5], // 仰视
  [0.4, 0.3, 0.3], // 贴近斜看
];
let slotHits = 0;
let slotMiss = 0;
let labelHits = 0;
let displayHits = 0;
let badArea = 0;
for (const face of faces) {
  for (const cell of cells) {
    if (cell.face !== face.index) continue;
    for (let k = 0; k < cell.size; k++) {
      const u = cell.col * SLOT.cellW + (k % SLOT.perRow) * SLOT.pitchU + SLOT.pitchU / 2;
      const v = cell.row * SLOT.cellH + (k < SLOT.perRow ? 1.5 : 0.5) * SLOT.pitchV;
      for (const off of offsets) {
        const res = shoot(face, u, v, off);
        if (res && res.area === 'slot' && res.cell.index === cell.index && res.k === k) slotHits++;
        else slotMiss++;
      }
    }
    // 标签条中心：必须判为 label
    const tr = tagRect(cell);
    const rl = shoot(face, tr.u, tr.v, [1.5, 0, 0]);
    if (rl && rl.area === 'label' && rl.cell.index === cell.index) labelHits++;
    else badArea++;
    // 展示牌中心：必须判为 display（只有 5 张专辑的格子有）
    const dr = displayRects(cell);
    const rd = shoot(face, dr.cover.u, dr.cover.v, [1.5, 0, 0]);
    if (cell.hasDisplay) {
      if (rd && rd.area === 'display' && rd.cell.index === cell.index) displayHits++;
      else badArea++;
    } else if (rd && rd.area === 'slot' && rd.k === SLOT.perRow + Math.min(4, Math.floor((dr.cover.u - cell.col * SLOT.cellW) / SLOT.pitchU))) {
      displayHits++; // 10 张格子的下排是槽位 6–10
    } else badArea++;
  }
}
ok(slotMiss === 0, `槽位射线 ${slotHits} 条全部命中正确槽位（未命中 ${slotMiss}）`);
ok(labelHits === 480 && badArea === 0, `标签条 ${labelHits}/480 判为 label；展示牌区域 ${displayHits}/480 判对`);

console.log('【碰撞】');
let startOk = PLAYER.start.x > -ROOM.x / 2 + PLAYER.radius && PLAYER.start.x < ROOM.x / 2 - PLAYER.radius && PLAYER.start.z > -ROOM.z / 2 + PLAYER.radius && PLAYER.start.z < ROOM.z / 2 - PLAYER.radius;
for (const c of layout.colliders) {
  const cx = Math.max(c.minX, Math.min(PLAYER.start.x, c.maxX));
  const cz = Math.max(c.minZ, Math.min(PLAYER.start.z, c.maxZ));
  if (Math.hypot(PLAYER.start.x - cx, PLAYER.start.z - cz) < PLAYER.radius) startOk = false;
  if (c.minX < -ROOM.x / 2 - 1e-6 || c.maxX > ROOM.x / 2 + 1e-6 || c.minZ < -ROOM.z / 2 - 1e-6 || c.maxZ > ROOM.z / 2 + 1e-6) startOk = false;
}
ok(startOk, `出生点 (${PLAYER.start.x}, ${PLAYER.start.z}) 不在任何碰撞体内；${layout.colliders.length} 个碰撞体都在店内`);
ok(SHELF.wallDepth > SHELF.recGap + REC.t && SHELF.islandThick / 2 > SHELF.recGap + REC.t, '层板进深容得下唱片厚度');

console.log(`\n耗时 ${(performance.now() - t0).toFixed(1)} ms`);
if (failed) {
  console.log(`\n✗ ${failed} 项不通过`);
  process.exit(1);
}
console.log('\n✓ 布局校验全部通过');
