// 顶点色网格拼装器：把很多小几何体（各自带变换与颜色）攒成一个网格，省 draw call。
// 装饰（M8）用它把 22 盆绿植 + 十几类道具压成 4 个网格（见 gfx/decor.js）。
//
// 颜色：几何体自带 color 属性时与传入的颜色相乘；没有就整体用传入的颜色。
// 双面：doubleSided 会把背面（反向绕序 + 反向法线）也烘进几何里，
//       这样薄叶片可以和不透明道具共用一个 FrontSide 材质，不必为植物单开一个材质。

import * as THREE from 'three';

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();

export class MeshBuilder {
  /** @param {{uv?: boolean}} [opts] uv = true 时额外记录 UV（贴图网格用） */
  constructor(opts = {}) {
    this.withUv = !!opts.uv;
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.uv = [];
    this.idx = [];
  }

  get vertexCount() {
    return this.pos.length / 3;
  }

  get triangleCount() {
    return this.idx.length / 3;
  }

  /**
   * @param {THREE.BufferGeometry} geometry 需要 position 与 normal（索引可有无）
   * @param {THREE.Matrix4} [matrix]
   * @param {THREE.Color} [color]
   * @param {{doubleSided?: boolean, uvPoint?: number[]}} [opts]
   *        uvPoint：几何体没有 UV 时，给所有顶点同一个 UV（把发光体指到贴图里的纯色块上）
   */
  add(geometry, matrix, color, opts = {}) {
    const p = geometry.attributes.position;
    const n = geometry.attributes.normal;
    const c = geometry.attributes.color;
    const t = geometry.attributes.uv;
    if (!p || !n) throw new Error('几何体缺 position / normal');
    if (matrix) _nm.getNormalMatrix(matrix);
    const base = this.pos.length / 3;
    const count = p.count;
    for (let i = 0; i < count; i++) {
      _v.fromBufferAttribute(p, i);
      if (matrix) _v.applyMatrix4(matrix);
      this.pos.push(_v.x, _v.y, _v.z);
      _n.fromBufferAttribute(n, i);
      if (matrix) _n.applyMatrix3(_nm).normalize();
      this.nor.push(_n.x, _n.y, _n.z);
      if (c) {
        this.col.push(c.getX(i) * (color ? color.r : 1), c.getY(i) * (color ? color.g : 1), c.getZ(i) * (color ? color.b : 1));
      } else if (color) {
        this.col.push(color.r, color.g, color.b);
      } else {
        this.col.push(1, 1, 1);
      }
      if (this.withUv) {
        if (t) this.uv.push(t.getX(i), t.getY(i));
        else if (opts.uvPoint) this.uv.push(opts.uvPoint[0], opts.uvPoint[1]);
        else this.uv.push(0, 0);
      }
    }
    const index = geometry.index;
    const triCount = index ? index.count / 3 : count / 3;
    for (let k = 0; k < triCount; k++) {
      const a = index ? index.getX(k * 3) : k * 3;
      const b = index ? index.getX(k * 3 + 1) : k * 3 + 1;
      const d = index ? index.getX(k * 3 + 2) : k * 3 + 2;
      this.idx.push(base + a, base + b, base + d);
    }
    if (opts.doubleSided) {
      const back = this.pos.length / 3;
      for (let i = 0; i < count; i++) {
        const s = (base + i) * 3;
        this.pos.push(this.pos[s], this.pos[s + 1], this.pos[s + 2]);
        this.nor.push(-this.nor[s], -this.nor[s + 1], -this.nor[s + 2]);
        this.col.push(this.col[s], this.col[s + 1], this.col[s + 2]);
        if (this.withUv) this.uv.push(this.uv[base + i * 2], this.uv[base + i * 2 + 1]);
      }
      for (let k = 0; k < triCount; k++) {
        const a = index ? index.getX(k * 3) : k * 3;
        const b = index ? index.getX(k * 3 + 1) : k * 3 + 1;
        const d = index ? index.getX(k * 3 + 2) : k * 3 + 2;
        this.idx.push(back + a, back + d, back + b);
      }
    }
    return this;
  }

  /** 追加另一个拼装器的全部内容（索引自动偏移） */
  append(other) {
    const base = this.pos.length / 3;
    for (const v of other.pos) this.pos.push(v);
    for (const v of other.nor) this.nor.push(v);
    for (const v of other.col) this.col.push(v);
    for (const v of other.uv) this.uv.push(v);
    for (const i of other.idx) this.idx.push(base + i);
    return this;
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.withUv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    return g;
  }
}

/** 本地 XY 平面上的矩形面片，朝 +Z；UV = [u0, v0, u1, v1]（左下、右上） */
export function quadGeometry(w, h, uv) {
  const g = new THREE.BufferGeometry();
  const x = w / 2;
  const y = h / 2;
  g.setAttribute('position', new THREE.Float32BufferAttribute([-x, -y, 0, x, -y, 0, x, y, 0, -x, y, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  const [u0, v0, u1, v1] = uv || [0, 0, 1, 1];
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

/**
 * 由「右、上、法线」三个方向与中心点拼一个变换矩阵（面片 / 道具摆放都用它）。
 * right × up 必须等于 normal，否则绕序会反。
 */
export function basisMatrix(right, up, normal, position) {
  const m = new THREE.Matrix4();
  m.makeBasis(new THREE.Vector3(...right), new THREE.Vector3(...up), new THREE.Vector3(...normal));
  if (position) m.setPosition(position[0], position[1], position[2]);
  return m;
}

/** 按高度给几何体上渐变色（发光体的纸罩用它做出「中间亮、上下暗」） */
export function tintByHeight(geometry, y0, y1, c0, c1) {
  const g = geometry.clone();
  const p = g.attributes.position;
  const arr = new Float32Array(p.count * 3);
  const tmp = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(1, Math.max(0, (p.getY(i) - y0) / (y1 - y0 || 1)));
    tmp.copy(c0).lerp(c1, t);
    arr[i * 3] = tmp.r;
    arr[i * 3 + 1] = tmp.g;
    arr[i * 3 + 2] = tmp.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
