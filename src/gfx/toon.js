// 卡通着色与描边工具。
// 着色：MeshToonMaterial + 3~4 阶色阶贴图（最近邻采样，色阶边界是硬边）。
// 描边：反向壳——把几何体沿"位置焊接后的平均法线"外扩一圈，只画背面。

import * as THREE from 'three';

let gradientMap = null;

/** 色阶档位（N·L 从 -1 到 1 均分四档）。gfx/decor.js 烘焙光照时也读这一份。 */
export const GRADIENT_STEPS = [0.5, 0.5, 0.78, 1.0];

/** 色阶贴图：横轴是 N·L 从 -1 到 1，四档——背光 / 背光 / 侧光 / 正光 */
export function getGradientMap() {
  if (!gradientMap) {
    const data = new Uint8Array(GRADIENT_STEPS.map((v) => Math.round(v * 255)));
    gradientMap = new THREE.DataTexture(data, GRADIENT_STEPS.length, 1, THREE.RedFormat);
    gradientMap.minFilter = THREE.NearestFilter;
    gradientMap.magFilter = THREE.NearestFilter;
    gradientMap.generateMipmaps = false;
    gradientMap.needsUpdate = true;
  }
  return gradientMap;
}

export function toonMaterial(color, opts = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: getGradientMap(), ...opts });
}

/**
 * 轴对齐长方体，UV 按真实尺寸铺（每 uvScale 米重复一次贴图），木纹永远顺着长边走。
 * 顶点顺序与 BoxGeometry 一致：+X -X +Y -Y +Z -Z 各 4 个。
 */
export function boxGeometry(w, h, d, x, y, z, uvScale = 1, uvOffX = 0, uvOffY = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    const [a, b] = dims[f];
    const swap = b > a; // 竖直的面：让 U 沿高度方向，木纹顺长边
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      let u = uv.getX(k) * a * uvScale;
      let v = uv.getY(k) * b * uvScale;
      if (swap) [u, v] = [v, u];
      uv.setXY(k, u + uvOffX, v + uvOffY);
    }
  }
  g.translate(x, y, z);
  return g;
}

/**
 * 反向壳几何：位置相同的顶点共享一个平均法线，沿它外扩 thickness。
 * carry：需要原样带到描边几何上的属性名（比如门扇标记 aLeaf，v0.9.0；描边要跟着门扇一起转）
 */
export function outlineGeometry(geometry, thickness, carry = []) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const pos = g.attributes.position;
  const count = pos.count;
  const sums = new Map();
  const keys = new Array(count);
  for (let i = 0; i < count; i++) {
    const k = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
    keys[i] = k;
    if (!sums.has(k)) sums.set(k, [0, 0, 0]);
  }
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    b.sub(a);
    c.sub(a);
    b.cross(c); // 不归一化 = 按面积加权
    for (let j = 0; j < 3; j++) {
      const s = sums.get(keys[i + j]);
      s[0] += b.x;
      s[1] += b.y;
      s[2] += b.z;
    }
  }
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const s = sums.get(keys[i]);
    const len = Math.hypot(s[0], s[1], s[2]) || 1;
    out[i * 3] = pos.getX(i) + (s[0] / len) * thickness;
    out[i * 3 + 1] = pos.getY(i) + (s[1] / len) * thickness;
    out[i * 3 + 2] = pos.getZ(i) + (s[2] / len) * thickness;
  }
  const og = new THREE.BufferGeometry();
  og.setAttribute('position', new THREE.BufferAttribute(out, 3));
  for (const name of carry) {
    const a = g.attributes[name];
    if (a) og.setAttribute(name, a.clone());
  }
  return og;
}
