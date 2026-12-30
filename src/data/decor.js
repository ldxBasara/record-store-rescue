// 装饰与绿植的摆放表（M8）。纯数据、不依赖 three：
//   · data/layout.js 用 decorColliders() 生成玩家碰撞体与物理静态盒（statics.js 会自动派生）
//   · gfx/decor.js 用同一份表生成模型
//   · tools/check-decor.mjs 用它做数量 / 净空 / 可达性复核
// 坐标：原点在店中心，X 向右、Z 向前、Y 向上（与 layout.js 一致）。
//
// 摆放原则（docs/PLAN.md §8 的验收线）：
//   1. 落地 / 台面上的东西一律有碰撞体，唱片掉下来会被挡住，不会穿进模型里。
//   2. 天花板上的东西（吊篮、和纸吊灯、纸灯笼、吊扇）全部高于 3.0 m：玩家丢弃的唱片最高只能到 1.5 m、
//      演示飞行的巡航高度是 2.8 m，都够不着，所以不加碰撞体。
//   3. 位置对两套震后布局都留净空（tools/check-decor.mjs 复核），所以不需要重跑离线地震模拟。

import { ROOM, SHELF, SLOT, COUNTER } from '../config.js';

// ───────────── 花盆（sculta 部件，尺寸取自 tools/sculta-to-geometry.mjs 的包围盒） ─────────────
export const POT = {
  large: { part: 'pot_large_pot', saucer: 'pot_large_saucer', r: 0.268, h: 0.4, soilY: 0.385, trunkR: 0.12, trunkTop: 2.0 },
  small: { part: 'pot_small_pot', r: 0.142, h: 0.2, soilY: 0.188 },
  basket: { part: 'basket_basket', r: 0.172, h: 0.14, soilY: 0.13 },
};

// ───────────── 尺寸 ─────────────
const HX = ROOM.x / 2;
const HZ = ROOM.z / 2;
const ISLAND_TOP = SHELF.islandBaseY + SLOT.rows * SLOT.cellH + SHELF.capH; // 1.94
const COUNTER_TOP = COUNTER.h + COUNTER.top; // 1.0
const WALL_SHELF_TOP = SHELF.wallBaseY + SLOT.rows * SLOT.cellH + SHELF.capH; // 2.58
const BEAM_X_BOTTOM = ROOM.h - 0.3; // 沿 X 方向的梁（z = -4 / 0 / 4）底面
const CEIL = ROOM.h;

export const SIZE = {
  islandTop: ISLAND_TOP,
  counterTop: COUNTER_TOP,
  wallShelfTop: WALL_SHELF_TOP,
  beamBottom: BEAM_X_BOTTOM,
  lantern: { r: 0.16, h: 0.902 },
  chochin: { r: 0.215, half: 0.176 },
  pendant: { r: 0.22, h: 0.19 },
  fan: { r: 0.7, hubR: 0.09, hubH: 0.12, y: 3.62 },
  basketBottom: 3.25, // 吊篮篮底高度
  fernDroop: 0.25, // 波士顿蕨的叶子最多垂到篮底以下这么多
  pendantBottom: 3.05, // 和纸吊灯灯罩底面高度
  chochinCenter: 3.25, // 纸灯笼中心高度（底 3.074 > 3.0）
  neko: { h: 0.246 },
  stool: { r: 0.17, h: 0.42 },
  station: { w: 0.6, d: 0.9, h: 0.94, x: 11.65 }, // w 沿 X（进深），d 沿 Z（面宽）
  tatami: { x0: -11.9, x1: -9.3, z0: -7.9, z1: -5.9, h: 0.12 },
  table: { x: -10.6, z: -6.9, w: 1.0, d: 0.6, h: 0.36 },
  cushion: 0.5,
  cushionH: 0.06,
  crate: { w: 0.52, h: 0.38, d: 0.4 },
  ladder: { x: 8.2, w: 0.4, h: 2.2, lean: 0.2, zBase: -7.45 },
  shopping: { w: 0.42, h: 0.22, d: 0.28 },
  blackboard: { w: 0.72, h: 1.0, d: 0.4 }, // 立式 A 字板（板面竖版 0.64 × 0.86，对应图集里 192×256 的竖版黑板）
  wallBoard: { w: 0.75, h: 1.0 },
  poster: { w: 0.5, h: 0.667, y: 3.1 },
  noren: { y0: 1.9, y1: 2.44, z: 7.95, panels: 3, gap: 0.03 },
  doorMat: { x0: 6.25, x1: 8.75, z0: 7.05, z1: 7.85 },
};

// ───────────── 绿植 22 盆 ─────────────
/** 大型盆栽 8 盆：琴叶榕 / 橡皮树 / 散尾葵 / 龟背竹 各 2 盆 */
export const LARGE_PLANTS = [
  { id: 'fig-fl', species: 'fig', x: -11.2, z: 7.2, yaw: 0.6, seed: 11 },
  { id: 'rubber-fr', species: 'rubber', x: 11.2, z: 7.2, yaw: 2.4, seed: 12 },
  { id: 'palm-br', species: 'palm', x: 11.0, z: -7.0, yaw: 4.1, seed: 13 },
  { id: 'monstera-lu', species: 'monstera', x: -11.1, z: -4.6, yaw: 1.2, seed: 14 },
  { id: 'palm-ll', species: 'palm', x: -11.1, z: 4.6, yaw: 3.3, seed: 15 },
  { id: 'fig-ru', species: 'fig', x: 11.3, z: -4.4, yaw: 5.0, seed: 16 },
  { id: 'rubber-bl', species: 'rubber', x: -6.4, z: -7.3, yaw: 0.2, seed: 17 },
  { id: 'monstera-counter', species: 'monstera', x: 2.9, z: 5.3, yaw: 2.0, seed: 18 },
];

/** 中小盆栽 8 盆：多肉 / 虎尾兰 / 绿萝。baseY = 花盆底面所在的高度（台面 / 岛顶 / 桌面） */
export const SMALL_PLANTS = [
  { id: 'succulent-a1', species: 'succulent', x: -4.7, z: -2.6, baseY: ISLAND_TOP, yaw: 0.4, seed: 21 },
  { id: 'snake-a2', species: 'snake', x: 4.7, z: -2.6, baseY: ISLAND_TOP, yaw: 1.9, seed: 22 },
  { id: 'snake-b1', species: 'snake', x: -4.7, z: 2.6, baseY: ISLAND_TOP, yaw: 3.1, seed: 23 },
  { id: 'pothos-b2', species: 'pothos', x: 4.7, z: 2.6, baseY: ISLAND_TOP, yaw: 4.4, seed: 24 },
  { id: 'succulent-st1', species: 'succulent', x: 11.62, z: -5.62, baseY: SIZE.station.h, yaw: 5.2, seed: 25 },
  { id: 'pothos-st2', species: 'pothos', x: 11.62, z: 6.18, baseY: SIZE.station.h, yaw: 0.9, seed: 26 },
  { id: 'succulent-counter', species: 'succulent', x: 4.45, z: 5.44, baseY: COUNTER_TOP, yaw: 2.7, seed: 27 },
  { id: 'snake-tatami', species: 'snake', x: -10.25, z: -6.9, baseY: SIZE.tatami.h + SIZE.table.h, yaw: 1.3, seed: 28 },
];

/** 吊篮 6 盆：波士顿蕨，挂在沿 X 方向的梁下（梁在 z = -4 / 0 / 4），篮底高 3.15 m */
export const HANGING_PLANTS = [
  { id: 'fern-1', x: -7.6, z: -4, seed: 31 },
  { id: 'fern-2', x: 7.6, z: -4, seed: 32 },
  { id: 'fern-3', x: -7.6, z: 0, seed: 33 },
  { id: 'fern-4', x: 7.6, z: 0, seed: 34 },
  { id: 'fern-5', x: -7.6, z: 4, seed: 35 },
  { id: 'fern-6', x: 7.6, z: 4, seed: 36 },
];

// ───────────── 13 类装饰 ─────────────
/** 榻榻米上的两只坐垫（矮桌前后各一只，z 坐标） */
export const CUSHIONS = [-6.25, -7.55];
/** 矮桌上的茶具（相对矮桌中心） */
export const TEA = { x: -0.28, w: 0.34, d: 0.22, h: 0.13 };

/** 落地提灯 2 盏：门洞两侧 */
export const LANTERNS = [
  { x: 5.55, z: 7.45 },
  { x: 9.45, z: 7.45 },
];

/** 天花板纸灯笼 6 盏 */
export const CHOCHIN = [
  { x: -4.5, z: 6.6 },
  { x: 4.5, z: 6.6 },
  { x: -10.5, z: 6.6 },
  { x: 10.5, z: 6.6 },
  { x: -4.5, z: -6.6 },
  { x: 4.5, z: -6.6 },
];

/** 和纸吊灯 6 盏：挂在梁下（梁在 z = -4 / 0 / 4） */
export const PENDANTS = [
  { x: -6, z: -4 },
  { x: 6, z: -4 },
  { x: -6, z: 0 },
  { x: 6, z: 0 },
  { x: -6, z: 4 },
  { x: 6, z: 4 },
];

/** 吊扇 3 台：挂在 z = 0 的梁下。静止不转（转起来会破坏「静止画面像素差 0」的验收线） */
export const FANS = [
  { x: -10.5, z: 0 },
  { x: 0, z: 0 },
  { x: 10.5, z: 0 },
];

/** 招财猫 2 只：一只在收银台台面、一只在入口旁的小木凳上。yaw = 正面朝向（0 = 朝 +Z） */
export const NEKO = [
  { x: 3.78, z: 5.42, y: COUNTER_TOP, yaw: Math.PI },
  { x: 10.15, z: 6.4, y: SIZE.stool.h, yaw: -Math.PI / 2 },
];

/** 试听台 2 台：右墙空段（货架只占 z ∈ [-3.3, 3.3]） */
export const STATIONS = [
  { x: SIZE.station.x, z: -5.9 },
  { x: SIZE.station.x, z: 5.9 },
];

/** 纸箱：收银台后一摞、左墙前角一摞 */
export const CRATES = [
  { x: 4.35, z: 6.15, y: 0, yaw: 0.06 },
  { x: 4.35, z: 6.15, y: SIZE.crate.h, yaw: -0.14 },
  { x: 4.95, z: 6.25, y: 0, yaw: 0.32 },
  { x: -11.45, z: 5.75, y: 0, yaw: 0.05 },
  { x: -11.45, z: 5.75, y: SIZE.crate.h, yaw: -0.2 },
];

/** 购物篮：入口右侧叠两只 */
export const SHOPPING = [
  { x: 10.2, z: 7.5, y: 0 },
  { x: 10.2, z: 7.5, y: SIZE.shopping.h },
];

/** 黑板 POP 3 块：两块立在中岛端头（朝外），一块挂在收银台后的前墙上 */
export const BLACKBOARDS = [
  { kind: 'stand', x: -6.3, z: -2.6, yaw: -Math.PI / 2 },
  { kind: 'stand', x: 6.3, z: 2.6, yaw: Math.PI / 2 },
  { kind: 'wall', x: 4.5, y: 2.0, z: HZ - 0.02 },
];

/**
 * 像素海报 18 张：全部挂在墙架顶板（2.58 m）之上、梁（4.0 m）之下的那一段墙面。
 * wall = 哪面墙；a = 沿墙坐标（后 / 前墙是 x，左 / 右墙是 z）。
 */
export const POSTERS = [
  { wall: 'back', a: -9.6 },
  { wall: 'back', a: -6.6 },
  { wall: 'back', a: -3.6 },
  { wall: 'back', a: -0.6 },
  { wall: 'back', a: 2.4 },
  { wall: 'back', a: 5.4 },
  { wall: 'back', a: 8.4 },
  { wall: 'left', a: -6.5 },
  { wall: 'left', a: 0 },
  { wall: 'left', a: 6.5 },
  { wall: 'right', a: -6.5 },
  { wall: 'right', a: 0 },
  { wall: 'right', a: 6.5 },
  { wall: 'front', a: -9 },
  { wall: 'front', a: -5.5 },
  { wall: 'front', a: -2 },
  { wall: 'front', a: 1.5 },
  { wall: 'front', a: 7.5 },
];

// ───────────── 碰撞体 ─────────────
function box(name, x0, x1, z0, z1, y0, y1) {
  return { name, decor: true, minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1), minY: y0, maxY: y1 };
}

/**
 * 圆台（花盆、提灯、凳子）用两个长方体拼成「十」字近似。
 * 直接用外接正方形的话，四个角会多出 0.11 m 的空气；用内接正方形则唱片会嵌进盆壁 3 cm。
 * 「十」字在 0° / 45° 上正好贴合圆，在 22.5° 上最多外凸 2 cm。
 */
function round(name, cx, cz, r, y0, y1) {
  const a = r / Math.SQRT2;
  return [box(name, cx - r, cx + r, cz - a, cz + a, y0, y1), box(name, cx - a, cx + a, cz - r, cz + r, y0, y1)];
}

/** 装饰的静态碰撞体（世界坐标 AABB）。收银台本身在 layout.js 里已经加过，这里不重复。 */
export function decorColliders() {
  const out = [];
  for (const p of LARGE_PLANTS) {
    out.push(...round(`大型盆栽·${p.id}`, p.x, p.z, POT.large.r, 0, POT.large.h));
    // 主干：唱片扔不进叶丛里；顶面 2.0 m 唱片够不着（丢弃最高只能到 1.5 m）
    out.push(box(`大型盆栽主干·${p.id}`, p.x - POT.large.trunkR, p.x + POT.large.trunkR, p.z - POT.large.trunkR, p.z + POT.large.trunkR, POT.large.h, POT.large.trunkTop));
  }
  for (const p of SMALL_PLANTS) {
    out.push(...round(`中小盆栽·${p.id}`, p.x, p.z, POT.small.r, p.baseY, p.baseY + POT.small.h));
  }
  for (const l of LANTERNS) out.push(...round('提灯', l.x, l.z, SIZE.lantern.r, 0, SIZE.lantern.h));
  for (const s of STATIONS) {
    out.push(box('试听台', s.x - SIZE.station.w / 2, s.x + SIZE.station.w / 2, s.z - SIZE.station.d / 2, s.z + SIZE.station.d / 2, 0, SIZE.station.h));
  }
  // 榻榻米：整块地台 + 矮桌 + 两只坐垫 + 茶具
  const t = SIZE.tatami;
  out.push(box('榻榻米地台', t.x0, t.x1, t.z0, t.z1, 0, t.h));
  const tb = SIZE.table;
  const tableTop = t.h + tb.h;
  out.push(box('榻榻米矮桌', tb.x - tb.w / 2, tb.x + tb.w / 2, tb.z - tb.d / 2, tb.z + tb.d / 2, t.h, tableTop));
  for (const cz of CUSHIONS) {
    out.push(box('坐垫', tb.x - SIZE.cushion / 2, tb.x + SIZE.cushion / 2, cz - SIZE.cushion / 2, cz + SIZE.cushion / 2, t.h, t.h + SIZE.cushionH));
  }
  out.push(box('茶具', tb.x + TEA.x - TEA.w / 2, tb.x + TEA.x + TEA.w / 2, tb.z - TEA.d / 2, tb.z + TEA.d / 2, tableTop, tableTop + TEA.h));
  // 纸箱：按摞给一个包围盒
  out.push(box('纸箱·收银台后', 4.05, 5.25, 5.92, 6.5, 0, SIZE.crate.h * 2));
  out.push(box('纸箱·左墙前角', -11.75, -11.15, 5.5, 6.0, 0, SIZE.crate.h * 2));
  // 梯子：靠后墙斜放
  const ld = SIZE.ladder;
  out.push(box('梯子', ld.x - ld.w / 2, ld.x + ld.w / 2, -HZ + 0.02, ld.zBase + 0.05, 0, ld.h));
  // 购物篮
  const sp = SIZE.shopping;
  out.push(box('购物篮', SHOPPING[0].x - sp.w / 2, SHOPPING[0].x + sp.w / 2, SHOPPING[0].z - sp.d / 2, SHOPPING[0].z + sp.d / 2, 0, sp.h * SHOPPING.length));
  // 招财猫的小木凳
  out.push(...round('木凳', NEKO[1].x, NEKO[1].z, SIZE.stool.r, 0, SIZE.stool.h));
  for (const n of NEKO) out.push(...round('招财猫', n.x, n.z, 0.085, n.y, n.y + SIZE.neko.h));
  // 立式黑板 POP
  for (const b of BLACKBOARDS) {
    if (b.kind !== 'stand') continue;
    const alongX = Math.abs(Math.sin(b.yaw)) > 0.5; // 板面法线沿 X → 厚度沿 X
    const hw = alongX ? SIZE.blackboard.d / 2 : SIZE.blackboard.w / 2;
    const hd = alongX ? SIZE.blackboard.w / 2 : SIZE.blackboard.d / 2;
    out.push(box('黑板POP', b.x - hw, b.x + hw, b.z - hd, b.z + hd, 0, SIZE.blackboard.h));
  }
  return out;
}

/** 数量清单（tools/check-decor.mjs 与文档按这个核对） */
export const DECOR_COUNTS = {
  largePlants: LARGE_PLANTS.length,
  smallPlants: SMALL_PLANTS.length,
  hangingPlants: HANGING_PLANTS.length,
  categories: {
    暖帘: 1,
    提灯: LANTERNS.length + CHOCHIN.length,
    招财猫: NEKO.length,
    试听台: STATIONS.length,
    收银台: 1, // v0.3.0 已有，M8 只补台面摆件与招牌
    榻榻米休息角: 1,
    黑板POP: BLACKBOARDS.length,
    像素海报: POSTERS.length,
    纸箱: CRATES.length,
    梯子: 1,
    和纸吊灯: PENDANTS.length,
    吊扇: FANS.length,
    购物篮: SHOPPING.length,
  },
};

/** 天花板装饰的最低点（复核用：必须高于演示巡航高度 2.8 m） */
export const CEILING_MIN_Y = Math.min(
  SIZE.basketBottom - SIZE.fernDroop,
  SIZE.pendantBottom,
  SIZE.chochinCenter - SIZE.chochin.half,
  SIZE.fan.y - SIZE.fan.hubH / 2 - 0.03,
);

export const ROOM_HALF = { x: HX, z: HZ, ceil: CEIL };
