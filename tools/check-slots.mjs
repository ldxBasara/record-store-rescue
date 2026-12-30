// 槽位解析全量校验：3200 个槽位各发一条从 1.5 m 外指向它的射线，解析结果必须正好是那个槽位；
// 标签条 / 封面展示牌 / 地柜 / 顶板 / 端板必须解析成"非槽位"；射线被货架挡住时不能穿过货架去够后面的唱片。
// 用法：node tools/check-slots.mjs

import { buildCatalog } from '../src/data/catalog.js';
import { buildLayout, slotUV, facePoint, tagRect, displayRects } from '../src/data/layout.js';
import { createAim } from '../src/physics/pick.js';
import { SLOT, SHELF } from '../src/config.js';

const catalog = buildCatalog();
const layout = buildLayout(catalog);
const REACH = 3.0;

let fails = 0;
const fail = (msg) => {
  if (fails < 20) console.error('✗', msg);
  fails++;
};

/** 物理射线桩：按"离原点多远有唱片"回答 */
const stub = (recAt = null) => ({
  castRay(ox, oy, oz, dx, dy, dz, maxDist) {
    if (recAt === null || recAt > maxDist) return null;
    return { index: 4242, dist: recAt };
  },
});

/** 从 origin 指向 target 的射线 */
function shoot(aim, origin, target, reach = REACH) {
  const dx = target[0] - origin[0];
  const dy = target[1] - origin[1];
  const dz = target[2] - origin[2];
  const len = Math.hypot(dx, dy, dz);
  return aim.resolve(origin[0], origin[1], origin[2], dx / len, dy / len, dz / len, reach);
}

const aim = createAim(layout, stub());

// ── 1. 3200 个槽位：正面 1.5 m 外 + 斜侧 1.5 m 外，两条射线都要命中自己 ──
let checked = 0;
const seen = new Uint8Array(catalog.recordCount);
for (const cell of layout.cells) {
  const face = layout.faces[cell.face];
  const album = catalog.albums[cell.album];
  if (album.size !== cell.size) fail(`格 ${cell.index} 的张数与专辑不一致`);
  for (let k = 0; k < cell.size; k++) {
    const s = album.first + k;
    if (seen[s]) fail(`槽位 ${s} 被覆盖了两次`);
    seen[s] = 1;
    const { u, v } = slotUV(face, cell.col, cell.row, k);
    const c = facePoint(face, u, v, 0);
    const front = facePoint(face, u, v, 1.5);
    const t1 = shoot(aim, front, c);
    if (t1.kind !== 'slot' || t1.slot !== s) fail(`槽位 ${s}（格 ${cell.index} k=${k}）正面射线解析成 ${t1.kind}/${t1.slot}`);
    const side = facePoint(face, u + 0.45, v + 0.18, 1.5);
    const t2 = shoot(aim, side, c);
    if (t2.kind !== 'slot' || t2.slot !== s) fail(`槽位 ${s}（格 ${cell.index} k=${k}）斜侧射线解析成 ${t2.kind}/${t2.slot}`);
    checked++;
  }
}
for (let s = 0; s < catalog.recordCount; s++) if (!seen[s]) fail(`槽位 ${s} 没有被任何格子覆盖`);
console.log(`槽位正面 + 斜侧射线：${checked} 个槽位 × 2 条`);

// ── 2. 非槽位区域 ──
let labels = 0;
let displays = 0;
let bodies = 0;
for (const cell of layout.cells) {
  const face = layout.faces[cell.face];
  const tr = tagRect(cell);
  const t = shoot(aim, facePoint(face, tr.u, tr.v, 1.5), facePoint(face, tr.u, tr.v, 0));
  if (t.kind !== 'none' || t.area !== 'label') fail(`格 ${cell.index} 的标签条解析成 ${t.kind}/${t.area}`);
  labels++;
  if (cell.hasDisplay) {
    const dr = displayRects(cell);
    for (const r of [dr.cover, dr.label, { u: dr.board.u + dr.board.w / 2, v: dr.board.v + 0.01 }]) {
      const d = shoot(aim, facePoint(face, r.u, r.v, 1.5), facePoint(face, r.u, r.v, 0));
      if (d.kind !== 'none' || d.area !== 'display') fail(`格 ${cell.index} 的展示牌解析成 ${d.kind}/${d.area}`);
      displays++;
    }
  }
}
for (const face of layout.faces) {
  const probes = [
    [face.width / 2, -face.baseY / 2], // 地柜
    [face.width / 2, face.height + SHELF.capH / 2], // 顶板
    [-SHELF.sideT / 2, face.height / 2], // 左端板
    [face.width + SHELF.sideT / 2, face.height / 2], // 右端板
  ];
  for (const [u, v] of probes) {
    const t = shoot(aim, facePoint(face, u, v, 1.5), facePoint(face, u, v, 0));
    if (t.kind !== 'none' || t.area !== 'body') fail(`${face.name} 的货架体 (u=${u.toFixed(2)}, v=${v.toFixed(2)}) 解析成 ${t.kind}/${t.area}`);
    bodies++;
  }
}
console.log(`非槽位区域：标签条 ${labels}、展示牌 ${displays}、货架体 ${bodies}，全部判为非槽位`);

// ── 3. 距离与遮挡 ──
{
  const cell = layout.cells[0];
  const face = layout.faces[cell.face];
  const { u, v } = slotUV(face, cell.col, cell.row, 0);
  const c = facePoint(face, u, v, 0);
  // 3.5 m 外：超出拾取距离
  const far = shoot(aim, facePoint(face, u, v, 3.5), c);
  if (far.kind !== 'none') fail(`3.5 m 外的射线不该有目标（得到 ${far.kind}）`);
  // 从背面射入（隔着墙 / 中岛另一侧）：不该命中这一面
  const behind = shoot(aim, facePoint(face, u, v, -1.5), c);
  if (behind.kind === 'slot' && behind.slot === catalog.albums[cell.album].first) fail('从背面射入不该命中这一面的槽位');
  // 唱片在货架前面：唱片优先
  const withRec = createAim(layout, stub(0.8));
  const t1 = shoot(withRec, facePoint(face, u, v, 1.5), c);
  if (t1.kind !== 'record' || t1.index !== 4242) fail(`唱片在货架前时应优先命中唱片（得到 ${t1.kind}）`);
  // 唱片在货架后面（隔着货架）：被挡住，不能穿过去捡
  const blocked = createAim(layout, stub(2.9));
  const t2 = shoot(blocked, facePoint(face, u, v, 1.5), c);
  if (t2.kind !== 'slot' || t2.slot !== catalog.albums[cell.album].first) fail(`唱片在货架后时应被挡住（得到 ${t2.kind}/${t2.slot}）`);
  console.log('距离与遮挡：超出 3 m 无目标、唱片优先于货架、货架挡住后面的唱片');
}

// ── 4. 5 张专辑只有 5 个槽位（k=0..4），10 张专辑 10 个 ──
{
  let n5 = 0;
  let n10 = 0;
  for (const cell of layout.cells) {
    const s = catalog.albums[cell.album].size;
    if (s === 5) n5 += 5;
    else if (s === 10) n10 += 10;
    else fail(`格 ${cell.index} 的专辑张数 ${s} 不是 5 或 10`);
  }
  if (n5 + n10 !== catalog.recordCount) fail(`槽位总数 ${n5 + n10} ≠ ${catalog.recordCount}`);
  console.log(`槽位总数：${n5 + n10}（10 张专辑 ${n10} + 5 张专辑 ${n5}）`);
}

// ── 5. 每个货架面都能解析（8 个面各取一个槽位） ──
for (const face of layout.faces) {
  const cell = layout.cells[face.cellStart + face.cellCount - 1];
  const { u, v } = slotUV(face, cell.col, cell.row, 0);
  const t = shoot(aim, facePoint(face, u, v, 1.5), facePoint(face, u, v, 0));
  if (t.kind !== 'slot' || t.face !== face.index) fail(`${face.name} 解析失败（${t.kind}）`);
}
console.log(`货架面：${layout.faces.length} 个面都能解析`);

if (fails) {
  console.error(`共 ${fails} 处不合格`);
  process.exit(1);
}
console.log('✓ 槽位解析全量校验通过');
