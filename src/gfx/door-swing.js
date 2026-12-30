// 门扇开合（v0.9.0）：给合并网格里的门顶点打一个 aLeaf 标记（-1 = 靠小 x 那扇，+1 = 靠大 x 那扇，0 = 不动），
// 用一个共享 uniform 让这些顶点绕各自的门轴转 —— 门扇不用从合并网格里拆出来，
// 所以 draw call 不变、描边与「营业中」挂牌也跟着一起转。
//
// 约定：uDoorAngle 为正 = 朝店里开（风从门外吹进来）。
//   靠小 x 的门扇（aLeaf = -1）：铰链在 x 更小的一侧，自由边在 +x 方向；
//   绕 Y 轴转 θ 后 (dx, dz) → (dx·cosθ + dz·sinθ, −dx·sinθ + dz·cosθ)，dx > 0 时 θ > 0 才会往 −z（店里）走。
//   靠大 x 的门扇（aLeaf = +1）自由边在 −x 方向，所以取 θ = −uDoorAngle。两扇正好镜像。

import * as THREE from 'three';
import { ROOM, DOOR } from '../config.js';

const leafW = (ROOM.door.w - DOOR.leafGap) / 2;

/** 全局共享的门扇状态：angle 是开合角（弧度），hinge = (门中心 x, 门中心到铰链的距离, 门所在 z) */
export const doorSwing = {
  angle: { value: 0 },
  hinge: { value: new THREE.Vector3(ROOM.door.cx, DOOR.leafGap / 2 + leafW, ROOM.z / 2 + DOOR.z) },
};

const PARS = /* glsl */ `
attribute float aLeaf;
uniform float uDoorAngle;
uniform vec3 uDoorHinge;
`;
const ROTATE_NORMAL = /* glsl */ `
if (aLeaf != 0.0) {
	float a = -uDoorAngle * aLeaf;
	float c = cos(a);
	float s = sin(a);
	vec2 n2 = objectNormal.xz;
	objectNormal.xz = vec2(c * n2.x + s * n2.y, -s * n2.x + c * n2.y);
}
`;
const ROTATE_POS = /* glsl */ `
if (aLeaf != 0.0) {
	float a = -uDoorAngle * aLeaf;
	float c = cos(a);
	float s = sin(a);
	vec2 h = vec2(uDoorHinge.x + aLeaf * uDoorHinge.y, uDoorHinge.z);
	vec2 d = transformed.xz - h;
	transformed.xz = h + vec2(c * d.x + s * d.y, -s * d.x + c * d.y);
}
`;

/** 给一个材质加上「门顶点绕门轴转」的顶点着色器补丁（只影响 aLeaf ≠ 0 的顶点） */
export function patchDoorSwing(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDoorAngle = doorSwing.angle;
    shader.uniforms.uDoorHinge = doorSwing.hinge;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${ROTATE_NORMAL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${ROTATE_POS}`);
  };
  material.customProgramCacheKey = () => 'rsr-door-swing';
  return material;
}

/** 给一块几何体打上门扇标记（leaf = -1 / +1；不给就用 0 = 不动） */
export function tagLeaf(geometry, leaf = 0) {
  const count = geometry.attributes.position.count;
  geometry.setAttribute('aLeaf', new THREE.BufferAttribute(new Float32Array(count).fill(leaf), 1));
  return geometry;
}

/** 合并前保证一组几何体都带 aLeaf（缺省补 0），否则 mergeGeometries 会因为属性不一致失败 */
export function ensureLeaf(list) {
  for (const g of list) if (!g.attributes.aLeaf) tagLeaf(g, 0);
  return list;
}
