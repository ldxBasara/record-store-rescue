// 绿植的叶片与茎干：全部是程序化几何（three.js）；花盆走 sculta（见 decor-geometry.js）。
//
// 每片叶子是「中脉 + 左右两半」的条带：沿长度方向分几段，边缘比中脉高一点（V 形折），
// 颜色从叶基到叶尖渐变、中脉更亮。正反两面都烘进几何里（MeshBuilder 的 doubleSided），
// 这样整株植物可以和道具共用一个 FrontSide 材质，不额外占 draw call。
//
// 坐标系：叶片本地 +Y = 生长方向、+X = 宽度方向、+Z = 叶面朝向。

import * as THREE from 'three';
import { mulberry32 } from '../util/rng.js';
import { MeshBuilder } from './mesh-builder.js';

const col = (hex) => new THREE.Color(hex);

export const LEAF = {
  deep: col(0x356f40),
  mid: col(0x55964f),
  light: col(0x7fb866),
  pale: col(0xa6cc78),
  rib: col(0xb9dc8e),
  blue: col(0x6c9f8c), // 多肉
  pink: col(0xd8868a), // 多肉叶尖
  edge: col(0xc6d766), // 虎尾兰的金边
  stem: col(0x6c8c4a),
  trunk: col(0x77593a),
  soil: col(0x4a3626),
};

/** 叶片轮廓：t ∈ [0,1] → 相对半宽（0..1） */
const PROFILE = {
  ovate: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.85),
  violin: (t) => 0.3 * Math.sin(Math.PI * t) + 0.75 * Math.exp(-Math.pow((t - 0.68) / 0.24, 2)), // 琴叶榕：基部窄、近叶尖最宽
  heart: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.55)), 0.8), // 绿萝 / 龟背竹：基部最宽
  sword: (t) => Math.min(1, t / 0.12) * Math.pow(1 - Math.pow(t, 3), 0.6), // 虎尾兰：等宽、叶尖收尖
  fat: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.7)), 0.6), // 多肉：短胖
};

/**
 * 一片叶子（带索引、顶点色、平滑法线）。
 * @param {object} o
 * @param {number} o.len 长度（米）
 * @param {number} o.wid 最大宽度（米）
 * @param {keyof PROFILE} [o.profile]
 * @param {number} [o.segs] 沿长度分几段
 * @param {number} [o.droop] 叶尖向 -Z 垂下多少（占长度的比例）
 * @param {number} [o.fold] 边缘比中脉高多少（占半宽的比例）
 * @param {number} [o.sway] 叶尖向 +X 偏多少（占长度的比例）
 */
export function leafGeometry({ len, wid, profile = 'ovate', segs = 4, droop = 0, fold = 0.15, sway = 0, base, tip, rib, edge }) {
  const f = PROFILE[profile];
  const cBase = base || LEAF.mid;
  const cTip = tip || LEAF.light;
  const cRib = rib || LEAF.rib;
  const pos = [];
  const colr = [];
  const idx = [];
  const tmp = new THREE.Color();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const w = Math.max(0.04, Math.min(1, f(t))) * wid * 0.5;
    const cx = sway * len * t * t;
    const cy = len * t;
    const cz = -droop * len * t * t;
    pos.push(cx - w, cy, cz + fold * w, cx, cy, cz, cx + w, cy, cz + fold * w);
    tmp.copy(cBase).lerp(cTip, t);
    const cE = edge || tmp;
    colr.push(cE.r * 0.92, cE.g * 0.92, cE.b * 0.92); // 左半略暗一点，卡通画法里的「受光 / 背光」
    colr.push(cRib.r, cRib.g, cRib.b);
    colr.push(cE.r, cE.g, cE.b);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 3;
    const b = a + 3;
    idx.push(a, a + 1, b + 1, a, b + 1, b, a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 羽状复叶的小叶：4 个顶点的菱形（2 个三角形），给散尾葵 / 波士顿蕨用，数量多所以要便宜 */
export function leafletGeometry(len, wid, cBase, cTip) {
  const g = new THREE.BufferGeometry();
  const w = wid / 2;
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, w, len * 0.45, 0.01, 0, len, 0, -w, len * 0.45, 0.01], 3));
  const a = cBase;
  const b = cTip;
  g.setAttribute('color', new THREE.Float32BufferAttribute([a.r, a.g, a.b, b.r, b.g, b.b, b.r, b.g, b.b, a.r, a.g, a.b], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

/** 变截面圆管（树干 / 叶柄）：沿折线每点一个环，半径从 r0 线性变到 r1 */
export function taperedTube(points, r0, r1, radial = 6) {
  const n = points.length;
  const pos = [];
  const idx = [];
  const t = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const p = points[i];
    if (i === 0) t.subVectors(points[1], p);
    else if (i === n - 1) t.subVectors(p, points[i - 1]);
    else t.subVectors(points[i + 1], points[i - 1]);
    t.normalize();
    a.set(0, 1, 0);
    if (Math.abs(t.y) > 0.9) a.set(1, 0, 0);
    b.crossVectors(t, a).normalize();
    a.crossVectors(b, t).normalize();
    const r = r0 + (r1 - r0) * (i / (n - 1));
    for (let k = 0; k < radial; k++) {
      const ang = (k / radial) * Math.PI * 2;
      const cs = Math.cos(ang) * r;
      const sn = Math.sin(ang) * r;
      pos.push(p.x + a.x * cs + b.x * sn, p.y + a.y * cs + b.y * sn, p.z + a.z * cs + b.z * sn);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < radial; k++) {
      const k2 = (k + 1) % radial;
      const A = i * radial + k;
      const B = i * radial + k2;
      const C = (i + 1) * radial + k;
      const D = (i + 1) * radial + k2;
      idx.push(A, B, C, B, D, C);
    }
  }
  // 两端封口
  const c0 = pos.length / 3;
  pos.push(points[0].x, points[0].y, points[0].z);
  const c1 = c0 + 1;
  pos.push(points[n - 1].x, points[n - 1].y, points[n - 1].z);
  const last = (n - 1) * radial;
  for (let k = 0; k < radial; k++) {
    const k2 = (k + 1) % radial;
    idx.push(c0, k2, k);
    idx.push(c1, last + k, last + k2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 摆放矩阵：本地 +Y 对准 dir，本地 +Z 尽量对准 up（叶面朝向） */
export function place(base, dir, up) {
  const y = dir.clone().normalize();
  const z = up.clone().addScaledVector(y, -up.dot(y));
  if (z.lengthSq() < 1e-8) z.set(1, 0, 0).addScaledVector(y, -y.x);
  z.normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(base);
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const GOLDEN = 2.39996; // 黄金角：让叶片绕茎均匀又不呆板

/**
 * 羽状叶（散尾葵 / 波士顿蕨）：一条拱形叶轴 + 两侧小叶。
 * 叶轴从 elev0（相对水平面的仰角）开始，沿长度方向逐渐下垂 droopTotal 弧度。
 */
function addFrond(b, { base, az, elev0, len, droopTotal, pairs, leafletLen, leafletWid, cBase, cTip, rng, rachisR = 0.008 }) {
  const N = Math.max(6, pairs);
  const seg = len / N;
  const h = V(Math.cos(az), 0, Math.sin(az));
  const pts = [base.clone()];
  const dirs = [];
  let elev = elev0;
  let p = base.clone();
  for (let i = 0; i < N; i++) {
    const d = h.clone().multiplyScalar(Math.cos(elev)).addScaledVector(UP, Math.sin(elev));
    dirs.push(d);
    p = p.clone().addScaledVector(d, seg);
    pts.push(p.clone());
    elev -= droopTotal / N;
  }
  b.add(taperedTube(pts, rachisR, rachisR * 0.35, 3), null, LEAF.stem);
  const side = new THREE.Vector3().crossVectors(h, UP).normalize();
  for (let i = 1; i <= N; i++) {
    const t = i / N;
    const taper = 1 - 0.55 * t; // 越到叶尖越小
    const d = dirs[Math.min(i, N - 1)];
    for (const s of [-1, 1]) {
      const ld = side.clone().multiplyScalar(s * 0.9).addScaledVector(d, 0.55).normalize();
      b.add(leafletGeometry(leafletLen * taper, leafletWid, cBase, cTip), place(pts[i], ld, UP), null, { doubleSided: true });
    }
  }
  return pts[pts.length - 1];
}

// ───────────── 大型盆栽 ─────────────

/** 琴叶榕：一根直立主干 + 上半段螺旋排布的大提琴形叶 */
function addFig(b, o) {
  const rng = mulberry32(o.seed);
  const trunkPts = [V(0, 0, 0), V(0.03, 0.4, 0.02), V(-0.02, 0.8, -0.03), V(0.02, 1.15, 0.02), V(0, 1.38, 0)];
  b.add(taperedTube(trunkPts, 0.042, 0.022, 7), null, LEAF.trunk);
  const at = (y) => {
    // 主干在高度 y 处的位置（按折线线性插值）
    for (let i = 0; i + 1 < trunkPts.length; i++) {
      const a = trunkPts[i];
      const c = trunkPts[i + 1];
      if (y <= c.y) return a.clone().lerp(c, (y - a.y) / (c.y - a.y));
    }
    return trunkPts[trunkPts.length - 1].clone();
  };
  const N = 32;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const y = 0.62 + t * 0.78;
    const az = i * GOLDEN + rng() * 0.4;
    const tilt = 1.2 - 0.62 * t + (rng() - 0.5) * 0.2; // 下面的叶子更平、顶上的更立
    const dir = V(Math.cos(az) * Math.sin(tilt), Math.cos(tilt), Math.sin(az) * Math.sin(tilt));
    const up = V(Math.cos(az) * 0.35, 1, Math.sin(az) * 0.35);
    const len = 0.34 - 0.07 * t + rng() * 0.04;
    b.add(
      leafGeometry({ len, wid: len * 0.78, profile: 'violin', segs: 4, droop: 0.18 + rng() * 0.12, fold: 0.2, base: LEAF.mid, tip: LEAF.light, rib: LEAF.pale }),
      place(at(y), dir, up),
      null,
      { doubleSided: true },
    );
  }
}

/** 橡皮树：两根枝干 + 厚实的椭圆叶（深绿、中脉发亮） */
function addRubber(b, o) {
  const rng = mulberry32(o.seed);
  const stems = [
    { pts: [V(0, 0, 0), V(0.03, 0.45, 0.02), V(0.06, 0.9, 0.03), V(0.05, 1.28, 0.02)], r0: 0.03, r1: 0.015, n: 13, y0: 0.5, y1: 1.28 },
    { pts: [V(0.05, 0, -0.04), V(-0.04, 0.35, -0.06), V(-0.1, 0.7, -0.07), V(-0.12, 0.98, -0.06)], r0: 0.026, r1: 0.013, n: 10, y0: 0.38, y1: 0.98 },
  ];
  for (const s of stems) {
    b.add(taperedTube(s.pts, s.r0, s.r1, 6), null, LEAF.trunk);
    const at = (y) => {
      for (let i = 0; i + 1 < s.pts.length; i++) {
        const a = s.pts[i];
        const c = s.pts[i + 1];
        if (y <= c.y) return a.clone().lerp(c, (y - a.y) / (c.y - a.y));
      }
      return s.pts[s.pts.length - 1].clone();
    };
    for (let i = 0; i < s.n; i++) {
      const t = i / (s.n - 1);
      const y = s.y0 + t * (s.y1 - s.y0);
      const az = i * GOLDEN + rng() * 0.5 + s.r0 * 100;
      const tilt = 1.05 - 0.45 * t + (rng() - 0.5) * 0.25;
      const dir = V(Math.cos(az) * Math.sin(tilt), Math.cos(tilt), Math.sin(az) * Math.sin(tilt));
      const up = V(Math.cos(az) * 0.4, 1, Math.sin(az) * 0.4);
      const len = 0.3 - 0.05 * t + rng() * 0.03;
      b.add(
        leafGeometry({ len, wid: len * 0.55, profile: 'ovate', segs: 4, droop: 0.3 + rng() * 0.15, fold: 0.28, base: LEAF.deep, tip: LEAF.mid, rib: LEAF.pale }),
        place(at(y), dir, up),
        null,
        { doubleSided: true },
      );
    }
  }
}

/** 散尾葵：一丛从基部散开的羽状叶 */
function addPalm(b, o) {
  const rng = mulberry32(o.seed);
  const N = 10;
  for (let i = 0; i < N; i++) {
    const az = i * GOLDEN + rng() * 0.3;
    const r = 0.03 + rng() * 0.03;
    addFrond(b, {
      base: V(Math.cos(az) * r, 0, Math.sin(az) * r),
      az,
      elev0: 1.3 + rng() * 0.15,
      len: 1.1 + rng() * 0.2,
      droopTotal: 0.5 + rng() * 0.2,
      pairs: 13,
      leafletLen: 0.22 + rng() * 0.04,
      leafletWid: 0.036,
      cBase: LEAF.mid,
      cTip: LEAF.light,
      rng,
      rachisR: 0.009,
    });
  }
}

/** 龟背竹：拱形叶柄 + 裂成几瓣的大叶（中脉 + 4 对裂片 + 叶尖） */
function addMonstera(b, o) {
  const rng = mulberry32(o.seed);
  const N = 11;
  for (let i = 0; i < N; i++) {
    const az = i * GOLDEN + rng() * 0.35;
    const r = 0.12 + rng() * 0.2;
    const h = 0.5 + rng() * 0.55;
    const out = V(Math.cos(az), 0, Math.sin(az));
    const tip = out.clone().multiplyScalar(r).add(V(0, h, 0));
    const mid = out.clone().multiplyScalar(r * 0.35).add(V(0, h * 0.75, 0));
    b.add(taperedTube([V(0, 0, 0), mid, tip], 0.014, 0.008, 5), null, LEAF.stem);
    // 叶片：从叶柄末端向外、略向下垂。裂片做得很宽、彼此重叠，合起来是一片带缺刻的圆叶
    const ldir = out.clone().multiplyScalar(0.9).add(V(0, -0.3 - rng() * 0.2, 0)).normalize();
    const side = new THREE.Vector3().crossVectors(ldir, UP).normalize();
    const leafLen = 0.3 + rng() * 0.08;
    const lobes = 5;
    for (let j = 0; j <= lobes; j++) {
      const t = j / lobes;
      const at = tip.clone().addScaledVector(ldir, leafLen * (0.04 + t * 0.9));
      if (j === lobes) {
        // 叶尖
        b.add(
          leafGeometry({ len: leafLen * 0.3, wid: leafLen * 0.36, profile: 'heart', segs: 3, droop: 0.1, fold: 0.12, base: LEAF.mid, tip: LEAF.light, rib: LEAF.rib }),
          place(at, ldir, UP),
          null,
          { doubleSided: true },
        );
        break;
      }
      for (const s of [-1, 1]) {
        const ld = side.clone().multiplyScalar(s).addScaledVector(ldir, 0.28).normalize();
        const ll = leafLen * (0.6 - 0.14 * Math.abs(t - 0.35));
        b.add(
          leafGeometry({ len: ll, wid: ll * 0.95, profile: 'heart', segs: 3, droop: 0.1, fold: 0.08, base: LEAF.deep, tip: LEAF.mid, rib: LEAF.light }),
          place(at, ld, UP),
          null,
          { doubleSided: true },
        );
      }
    }
    // 中脉
    b.add(taperedTube([tip.clone(), tip.clone().addScaledVector(ldir, leafLen)], 0.008, 0.003, 3), null, LEAF.light);
  }
}

// ───────────── 中小盆栽 ─────────────

/** 虎尾兰：直立的剑形叶，深绿底、金边 */
function addSnake(b, o) {
  const rng = mulberry32(o.seed);
  const N = 9;
  for (let i = 0; i < N; i++) {
    const az = i * GOLDEN + rng() * 0.4;
    const tilt = 0.05 + rng() * 0.28;
    const r = 0.02 + rng() * 0.035;
    const dir = V(Math.cos(az) * Math.sin(tilt), Math.cos(tilt), Math.sin(az) * Math.sin(tilt));
    const up = V(Math.cos(az), 0.15, Math.sin(az));
    const len = 0.4 + rng() * 0.22;
    b.add(
      leafGeometry({ len, wid: 0.075, profile: 'sword', segs: 4, droop: -0.06, fold: 0.3, sway: (rng() - 0.5) * 0.12, base: LEAF.deep, tip: LEAF.mid, rib: LEAF.deep, edge: LEAF.edge }),
      place(V(Math.cos(az) * r, 0, Math.sin(az) * r), dir, up),
      null,
      { doubleSided: true },
    );
  }
}

/** 多肉：三圈短胖叶的莲座，叶尖泛粉 */
function addSucculent(b, o) {
  const rng = mulberry32(o.seed);
  const rings = [
    { n: 9, len: 0.1, tilt: 1.2, y: 0.01 },
    { n: 7, len: 0.08, tilt: 0.8, y: 0.02 },
    { n: 5, len: 0.055, tilt: 0.35, y: 0.03 },
  ];
  let k = 0;
  for (const ring of rings) {
    for (let i = 0; i < ring.n; i++) {
      const az = (i / ring.n) * Math.PI * 2 + k * 0.7 + rng() * 0.2;
      const dir = V(Math.cos(az) * Math.sin(ring.tilt), Math.cos(ring.tilt), Math.sin(az) * Math.sin(ring.tilt));
      const up = V(Math.cos(az) * 0.5, 1, Math.sin(az) * 0.5);
      b.add(
        leafGeometry({ len: ring.len, wid: ring.len * 0.62, profile: 'fat', segs: 3, droop: -0.12, fold: 0.35, base: LEAF.blue, tip: LEAF.pink, rib: LEAF.pale }),
        place(V(0, ring.y, 0), dir, up),
        null,
        { doubleSided: true },
      );
    }
    k++;
  }
}

/** 绿萝：一丛心形叶 + 几条垂出盆沿的藤 */
function addPothos(b, o) {
  const rng = mulberry32(o.seed);
  const leaf = (at, dir, len) =>
    b.add(
      leafGeometry({ len, wid: len * 0.85, profile: 'heart', segs: 3, droop: 0.15, fold: 0.18, base: LEAF.mid, tip: LEAF.light, rib: LEAF.pale }),
      place(at, dir, UP),
      null,
      { doubleSided: true },
    );
  for (let i = 0; i < 18; i++) {
    const az = i * GOLDEN + rng() * 0.5;
    const r = 0.03 + rng() * 0.11;
    const h = 0.05 + rng() * 0.18;
    const out = V(Math.cos(az), 0, Math.sin(az));
    const at = out.clone().multiplyScalar(r).add(V(0, h, 0));
    b.add(taperedTube([V(0, 0, 0), at], 0.005, 0.004, 3), null, LEAF.stem);
    leaf(at, out.clone().multiplyScalar(0.8).add(V(0, 0.35, 0)), 0.11 + rng() * 0.04);
  }
  for (let v = 0; v < 3; v++) {
    const az = v * 2.1 + rng();
    const out = V(Math.cos(az), 0, Math.sin(az));
    const pts = [V(0, 0, 0), out.clone().multiplyScalar(0.09).add(V(0, 0.24, 0)), out.clone().multiplyScalar(0.16).add(V(0, 0.2, 0)), out.clone().multiplyScalar(0.2).add(V(0, 0.02, 0)), out.clone().multiplyScalar(0.21).add(V(0, -0.16, 0))];
    b.add(taperedTube(pts, 0.006, 0.003, 3), null, LEAF.stem);
    for (let j = 2; j < pts.length; j++) {
      const dir = out.clone().multiplyScalar(0.6).add(V((rng() - 0.5) * 0.6, -0.5, (rng() - 0.5) * 0.6));
      leaf(pts[j], dir, 0.085);
    }
  }
}

/** 波士顿蕨（吊篮）：一圈从篮沿向外、向下垂的羽状叶 */
function addFern(b, o) {
  const rng = mulberry32(o.seed);
  const N = 22;
  for (let i = 0; i < N; i++) {
    const az = i * GOLDEN + rng() * 0.3;
    const r = 0.06 + rng() * 0.07;
    addFrond(b, {
      base: V(Math.cos(az) * r, 0, Math.sin(az) * r),
      az,
      elev0: 0.35 + rng() * 0.6,
      len: 0.42 + rng() * 0.16,
      droopTotal: 1.5 + rng() * 0.5,
      pairs: 10,
      leafletLen: 0.085,
      leafletWid: 0.024,
      cBase: LEAF.mid,
      cTip: LEAF.light,
      rng,
      rachisR: 0.005,
    });
  }
}

const LARGE = { fig: addFig, rubber: addRubber, palm: addPalm, monstera: addMonstera };
const SMALL = { snake: addSnake, succulent: addSucculent, pothos: addPothos };

/**
 * 往拼装器里加一株大型盆栽的枝叶。
 * @param {import('./mesh-builder.js').MeshBuilder} b
 * @param {{species: string, x: number, y: number, z: number, yaw: number, seed: number}} o  (x, y, z) = 土面中心
 */
export function addLargePlant(b, o) {
  const fn = LARGE[o.species];
  if (!fn) throw new Error(`不认识的大型盆栽：${o.species}`);
  const m = new THREE.Matrix4().makeRotationY(o.yaw || 0).setPosition(o.x, o.y, o.z);
  const sub = new MeshBuilder();
  fn(sub, o);
  b.append(transformed(sub, m));
}

/** 中小盆栽 */
export function addSmallPlant(b, o) {
  const fn = SMALL[o.species];
  if (!fn) throw new Error(`不认识的中小盆栽：${o.species}`);
  const m = new THREE.Matrix4().makeRotationY(o.yaw || 0).setPosition(o.x, o.y, o.z);
  const sub = new MeshBuilder();
  fn(sub, o);
  b.append(transformed(sub, m));
}

/** 吊篮里的波士顿蕨 */
export function addFernPlant(b, o) {
  const sub = new MeshBuilder();
  addFern(sub, o);
  b.append(transformed(sub, new THREE.Matrix4().makeTranslation(o.x, o.y, o.z)));
}

/** 把一个拼装器里的全部内容按矩阵变换后返回（不改动原拼装器） */
function transformed(src, matrix) {
  const out = new MeshBuilder();
  out.pos = new Array(src.pos.length);
  out.nor = new Array(src.nor.length);
  const v = new THREE.Vector3();
  const nm = new THREE.Matrix3().getNormalMatrix(matrix);
  for (let i = 0; i < src.pos.length; i += 3) {
    v.set(src.pos[i], src.pos[i + 1], src.pos[i + 2]).applyMatrix4(matrix);
    out.pos[i] = v.x;
    out.pos[i + 1] = v.y;
    out.pos[i + 2] = v.z;
    v.set(src.nor[i], src.nor[i + 1], src.nor[i + 2]).applyMatrix3(nm).normalize();
    out.nor[i] = v.x;
    out.nor[i + 1] = v.y;
    out.nor[i + 2] = v.z;
  }
  out.col = src.col.slice();
  out.idx = src.idx.slice();
  return out;
}
