// OBB（有向包围盒）工具：四元数 → 轴、分离轴定理求两个盒子的最小穿透深度。
// 离线地震模拟与物理穿插抽查脚本共用。

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** 四元数 [x, y, z, w] 旋转向量 */
export function quatRotate(q, v) {
  const [x, y, z, w] = q;
  const t = cross([x, y, z], v);
  const t2 = cross([x, y, z], t);
  return [
    v[0] + 2 * (w * t[0] + t2[0]),
    v[1] + 2 * (w * t[1] + t2[1]),
    v[2] + 2 * (w * t[2] + t2[2]),
  ];
}

/** 位姿 [x, y, z, qx, qy, qz, qw] + 半尺寸 → OBB */
export function obbFromPose(pose, hx, hy, hz) {
  const q = [pose[3], pose[4], pose[5], pose[6]];
  return {
    c: [pose[0], pose[1], pose[2]],
    ax: [quatRotate(q, [1, 0, 0]), quatRotate(q, [0, 1, 0]), quatRotate(q, [0, 0, 1])],
    h: [hx, hy, hz],
  };
}

/** 轴对齐长方体 {min, max} → OBB */
export function obbFromAabb(min, max) {
  return {
    c: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
    ax: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    h: [(max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2]) / 2],
  };
}

function radius(o, n) {
  return o.h[0] * Math.abs(dot(o.ax[0], n)) + o.h[1] * Math.abs(dot(o.ax[1], n)) + o.h[2] * Math.abs(dot(o.ax[2], n));
}

/** 两个 OBB 的最小穿透深度；不相交返回 0 */
export function penetration(A, B) {
  const d = [B.c[0] - A.c[0], B.c[1] - A.c[1], B.c[2] - A.c[2]];
  let min = Infinity;
  const test = (L) => {
    const len = Math.hypot(L[0], L[1], L[2]);
    if (len < 1e-6) return true; // 退化轴（两边平行），跳过
    const n = [L[0] / len, L[1] / len, L[2] / len];
    const o = radius(A, n) + radius(B, n) - Math.abs(dot(d, n));
    if (o <= 0) return false;
    if (o < min) min = o;
    return true;
  };
  for (const a of A.ax) if (!test(a)) return 0;
  for (const b of B.ax) if (!test(b)) return 0;
  for (const a of A.ax) for (const b of B.ax) if (!test(cross(a, b))) return 0;
  return min;
}

/** OBB 的 8 个角点 */
export function obbCorners(o) {
  const out = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    out.push([
      o.c[0] + sx * o.h[0] * o.ax[0][0] + sy * o.h[1] * o.ax[1][0] + sz * o.h[2] * o.ax[2][0],
      o.c[1] + sx * o.h[0] * o.ax[0][1] + sy * o.h[1] * o.ax[1][1] + sz * o.h[2] * o.ax[2][1],
      o.c[2] + sx * o.h[0] * o.ax[0][2] + sy * o.h[1] * o.ax[1][2] + sz * o.h[2] * o.ax[2][2],
    ]);
  }
  return out;
}

/**
 * 一组 OBB 里，每两个都测一遍最小穿透深度。
 * @param {Array} obbs
 * @param {number} cell 均匀网格的格子边长（要 ≥ 两个盒子的最大外接半径之和）
 * @returns {Float32Array} 每个盒子与其它盒子的最大穿透深度
 */
export function maxPenetrations(obbs, cell = 0.25) {
  const n = obbs.length;
  const worst = new Float32Array(n);
  const grid = new Map();
  const key = (ix, iy, iz) => (ix + 512) * 1048576 + (iy + 512) * 1024 + (iz + 512);
  for (let i = 0; i < n; i++) {
    const c = obbs[i].c;
    const k = key(Math.floor(c[0] / cell), Math.floor(c[1] / cell), Math.floor(c[2] / cell));
    let list = grid.get(k);
    if (!list) grid.set(k, (list = []));
    list.push(i);
  }
  for (let i = 0; i < n; i++) {
    const c = obbs[i].c;
    const ix = Math.floor(c[0] / cell), iy = Math.floor(c[1] / cell), iz = Math.floor(c[2] / cell);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const list = grid.get(key(ix + dx, iy + dy, iz + dz));
      if (!list) continue;
      for (const j of list) {
        if (j <= i) continue;
        const p = penetration(obbs[i], obbs[j]);
        if (p > worst[i]) worst[i] = p;
        if (p > worst[j]) worst[j] = p;
      }
    }
  }
  return worst;
}
