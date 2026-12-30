// 货架布局：8 个货架面、480 个专辑格、3200 个槽位的几何定义与换算。
// 坐标约定：原点在店中心，X 向右、Z 向前、Y 向上。
// 货架面局部坐标：u 沿面朝右（面对货架的人视角）、v 向上、d 朝外（法线方向）。
// 「封面平面」= 唱片在槽位里封面所在的平面，射线拾取与槽位换算都以它为准。

import { ROOM, SLOT, SHELF, FACES_DEF, DISPLAY, TAG, REC, COUNTER } from '../config.js';
import { decorColliders } from './decor.js';

const UP = [0, 1, 0];

function makeFace(def, index) {
  const cols = def.cols;
  const width = cols * SLOT.cellW;
  const height = SLOT.rows * SLOT.cellH;
  const isWall = def.kind === 'wall';
  // 封面平面离墙（或中岛中心）的距离
  const depth = isWall ? SHELF.wallDepth - SHELF.recGap : SHELF.islandThick / 2 - SHELF.recGap;
  const baseY = isWall ? SHELF.wallBaseY : SHELF.islandBaseY;
  let n;
  let o;
  if (def.key === 'back') {
    n = [0, 0, 1];
    o = [-width / 2, baseY, -ROOM.z / 2 + depth];
  } else if (def.key === 'left') {
    n = [1, 0, 0];
    o = [-ROOM.x / 2 + depth, baseY, width / 2];
  } else if (def.key === 'right') {
    n = [-1, 0, 0];
    o = [ROOM.x / 2 - depth, baseY, -width / 2];
  } else if (def.key === 'front') {
    n = [0, 0, -1];
    o = [ROOM.frontShelfCenter + width / 2, baseY, ROOM.z / 2 - depth];
  } else {
    n = [0, 0, def.side];
    o = [def.side > 0 ? -width / 2 : width / 2, baseY, SHELF.islandZ[def.island] + def.side * depth];
  }
  // 面对货架时"右"= up × n
  const u = [n[2], 0, -n[0]];
  // 槽位里唱片的朝向：本地 +Z（封面法线）转到 n，等价于绕 Y 轴转 yaw
  const yaw = Math.atan2(n[0], n[2]);
  return {
    index,
    key: def.key,
    name: def.name,
    kind: def.kind,
    island: def.island ?? -1,
    side: def.side ?? 0,
    cols,
    rows: SLOT.rows,
    width,
    height,
    depth,
    baseY,
    n,
    u,
    o,
    q: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)],
    cellStart: 0,
    cellCount: cols * SLOT.rows,
  };
}

/** 面的局部坐标 (u, v, d) → 世界坐标；d 是相对封面平面、朝外的距离 */
export function facePoint(face, u, v, d = 0) {
  return [
    face.o[0] + u * face.u[0] + d * face.n[0],
    face.o[1] + v + d * face.n[1],
    face.o[2] + u * face.u[2] + d * face.n[2],
  ];
}

/** 槽位 k 在格内的中心（面局部坐标）。k=0..4 是上排，k=5..9 是下排 */
export function slotUV(face, col, row, k) {
  const upper = k < SLOT.perRow;
  return {
    u: col * SLOT.cellW + (k % SLOT.perRow) * SLOT.pitchU + SLOT.pitchU / 2,
    v: row * SLOT.cellH + (upper ? 1.5 : 0.5) * SLOT.pitchV,
  };
}

/** 槽位里唱片的位姿 [x, y, z, qx, qy, qz, qw]：封面朝外、竖直站立 */
export function slotPose(face, col, row, k) {
  const { u, v } = slotUV(face, col, row, k);
  const p = facePoint(face, u, v, -REC.t / 2);
  return [p[0], p[1], p[2], face.q[0], face.q[1], face.q[2], face.q[3]];
}

/**
 * 射线与货架面的封面平面求交。必须从正面射入。
 * @returns {{t:number,u:number,v:number}|null} 命中点在该面上的局部坐标
 */
export function rayFace(face, ox, oy, oz, dx, dy, dz, maxT = Infinity) {
  const denom = dx * face.n[0] + dz * face.n[2]; // n.y 恒为 0
  if (denom > -1e-6) return null;
  const t = ((face.o[0] - ox) * face.n[0] + (face.o[2] - oz) * face.n[2]) / denom;
  if (t < 0 || t > maxT) return null;
  const hx = ox + dx * t - face.o[0];
  const hz = oz + dz * t - face.o[2];
  const u = hx * face.u[0] + hz * face.u[2];
  const v = oy + dy * t - face.o[1];
  if (u < 0 || u >= face.width || v < 0 || v >= face.height) return null;
  return { t, u, v };
}

/**
 * 射线与货架整体（地柜 + 槽位面 + 顶板 + 两端端板）的正面求交。
 * 用它判断"射线是不是被货架挡住了"，命中点落在槽位面之外时 inside = false（挡住但不是槽位）。
 * @returns {{t:number,u:number,v:number,inside:boolean}|null}
 */
export function rayShelf(face, ox, oy, oz, dx, dy, dz, maxT = Infinity) {
  const denom = dx * face.n[0] + dz * face.n[2]; // n.y 恒为 0
  if (denom > -1e-6) return null;
  const t = ((face.o[0] - ox) * face.n[0] + (face.o[2] - oz) * face.n[2]) / denom;
  if (t < 0 || t > maxT) return null;
  const hx = ox + dx * t - face.o[0];
  const hz = oz + dz * t - face.o[2];
  const u = hx * face.u[0] + hz * face.u[2];
  const v = oy + dy * t - face.o[1];
  if (u < -SHELF.sideT || u >= face.width + SHELF.sideT) return null;
  if (v < -face.baseY || v >= face.height + SHELF.capH) return null;
  return { t, u, v, inside: u >= 0 && u < face.width && v >= 0 && v < face.height };
}

/**
 * 面上的点 (u, v) → 格子与槽位。
 * area: 'slot' 槽位 / 'label' 标签条（不是槽位）/ 'display' 封面展示牌（不是槽位）
 */
export function resolveSlot(layout, face, u, v) {
  const col = Math.floor(u / SLOT.cellW);
  const row = Math.floor(v / SLOT.cellH);
  const cu = u - col * SLOT.cellW;
  const cv = v - row * SLOT.cellH;
  const cell = layout.cells[face.cellStart + (face.rows - 1 - row) * face.cols + col];
  if (cv >= SLOT.slotH) return { area: 'label', cell, col, row, k: -1 };
  const upper = cv >= SLOT.pitchV;
  if (!upper && cell.hasDisplay) return { area: 'display', cell, col, row, k: -1 };
  const k = (upper ? 0 : SLOT.perRow) + Math.min(SLOT.perRow - 1, Math.floor(cu / SLOT.pitchU));
  return { area: 'slot', cell, col, row, k };
}

/** 格子里第 k 个槽位对应的唱片全局序号 */
export function recordAtCellSlot(layout, cell, k) {
  return layout.catalog.albums[cell.album].first + k;
}

/** 格子下方标签在面局部坐标里的矩形 {u, v, w, h}（中心点 + 尺寸） */
export function tagRect(cell) {
  return {
    u: cell.col * SLOT.cellW + SLOT.cellW / 2,
    v: cell.row * SLOT.cellH + SLOT.slotH + SLOT.labelH / 2,
    w: TAG.w,
    h: TAG.h,
  };
}

/** 5 张专辑格子的展示牌：封面与标签两个面片在面局部坐标里的矩形 */
export function displayRects(cell) {
  const u0 = cell.col * SLOT.cellW;
  const v0 = cell.row * SLOT.cellH;
  const groupW = DISPLAY.cover.size + DISPLAY.label.gap + DISPLAY.label.w;
  const left = u0 + (SLOT.cellW - groupW) / 2;
  return {
    board: { u: u0, v: v0, w: SLOT.cellW, h: SLOT.pitchV },
    cover: {
      u: left + DISPLAY.cover.size / 2,
      v: v0 + SLOT.pitchV / 2, // 展示区竖直居中（不是"下边距"）
      w: DISPLAY.cover.size,
      h: DISPLAY.cover.size,
    },
    label: {
      u: left + DISPLAY.cover.size + DISPLAY.label.gap + DISPLAY.label.w / 2,
      v: v0 + SLOT.pitchV / 2, // 展示区竖直居中（不是"下边距"）
      w: DISPLAY.label.w,
      h: DISPLAY.label.h,
    },
  };
}

export function buildLayout(catalog) {
  const faces = FACES_DEF.map(makeFace);

  // 专辑格：每个面内"从上到下、从左到右"填编号
  const cells = [];
  for (const face of faces) {
    face.cellStart = cells.length;
    for (let rowTop = 0; rowTop < face.rows; rowTop++) {
      const row = face.rows - 1 - rowTop;
      for (let col = 0; col < face.cols; col++) {
        const index = cells.length;
        const album = catalog.albums[index];
        cells.push({
          index,
          face: face.index,
          col,
          row,
          album: index,
          size: album.size,
          hasDisplay: album.size === 5,
        });
      }
    }
  }
  if (cells.length !== catalog.albums.length) throw new Error(`格子数 ${cells.length} ≠ 专辑数 ${catalog.albums.length}`);

  // 每张唱片 → 它唯一正确的槽位
  const n = catalog.recordCount;
  const slotFace = new Uint8Array(n);
  const slotCell = new Uint16Array(n);
  const slotK = new Uint8Array(n);
  const slotPoses = new Float32Array(n * 7);
  for (const cell of cells) {
    const album = catalog.albums[cell.album];
    const face = faces[cell.face];
    for (let k = 0; k < album.size; k++) {
      const r = album.first + k;
      slotFace[r] = cell.face;
      slotCell[r] = cell.index;
      slotK[r] = k;
      slotPoses.set(slotPose(face, cell.col, cell.row, k), r * 7);
    }
  }

  // 玩家碰撞用的静态 AABB（不进物理世界）：墙架整体、中岛整体
  const colliders = [];
  for (const face of faces) {
    if (face.kind !== 'wall') continue;
    const a = facePoint(face, -SHELF.sideT, 0, -face.depth);
    const b = facePoint(face, face.width + SHELF.sideT, 0, SHELF.wallDepth - face.depth);
    colliders.push({
      name: face.name + '货架',
      minX: Math.min(a[0], b[0]),
      maxX: Math.max(a[0], b[0]),
      minZ: Math.min(a[2], b[2]),
      maxZ: Math.max(a[2], b[2]),
      minY: 0,
      maxY: face.baseY + face.height + SHELF.capH,
    });
  }
  for (const zc of SHELF.islandZ) {
    const w = FACES_DEF.find((f) => f.kind === 'island').cols * SLOT.cellW;
    colliders.push({
      name: '中岛',
      minX: -w / 2 - SHELF.sideT,
      maxX: w / 2 + SHELF.sideT,
      minZ: zc - SHELF.islandThick / 2,
      maxZ: zc + SHELF.islandThick / 2,
      minY: 0,
      maxY: SHELF.islandBaseY + SLOT.rows * SLOT.cellH + SHELF.capH,
    });
  }
  // 收银台（v0.3.0）：玩家走不过去，唱片也会被它挡住。位置按两套震后布局实测过净空，
  // 加进来不会和任何一张已经算好位置的唱片穿插（tools/check-poses.mjs 会复核）。
  colliders.push({
    name: '收银台',
    minX: COUNTER.x0,
    maxX: COUNTER.x1,
    minZ: COUNTER.z0,
    maxZ: COUNTER.z1,
    minY: 0,
    maxY: COUNTER.h + COUNTER.top,
  });
  // 装饰与绿植（M8）：落地 / 台面的道具同样是静态碰撞体——玩家走不过去，唱片也会被挡住。
  // 位置对两套震后布局都留了净空（tools/check-decor.mjs 复核），所以不需要重跑离线地震模拟。
  colliders.push(...decorColliders());

  return {
    catalog,
    faces,
    cells,
    colliders,
    slotFace,
    slotCell,
    slotK,
    slotPoses,
    bounds: { minX: -ROOM.x / 2, maxX: ROOM.x / 2, minZ: -ROOM.z / 2, maxZ: ROOM.z / 2 },
  };
}

export { UP };
