// 门外街景与玻璃门的贴图（v0.3.0）：全部用 canvas 现画，不依赖任何外部素材。
// 街景贴图是一张 1024² 的图集：上半是「对面街景」（天空 + 楼 + 电线杆 + 路灯 + 行道树 + 自动贩卖机），
// 下半是「地面」（远端人行道 / 马路 / 近端人行道）。门外盒子（地面 + 后墙 + 左右墙）共用这一张贴图，
// 所以整个门外只占 1 次 draw call。

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { OUTSIDE, ROOM, DOOR } from '../config.js';
import { mulberry32 } from '../util/rng.js';
import { patchDoorSwing, tagLeaf } from './door-swing.js';

const S = 1024;
const PANO_H = 704; // 街景占 canvas 的 0..703
const GROUND_Y = 768; // 地面占 768..1023
const GROUND_H = S - GROUND_Y;

const hex = (n) => '#' + n.toString(16).padStart(6, '0');

function makeOutsideTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const rnd = mulberry32(0x0d00a);

  // ───────── 街景 ─────────
  const sky = g.createLinearGradient(0, 0, 0, PANO_H);
  sky.addColorStop(0, hex(OUTSIDE.sky)); // 顶端与场景背景同色，往上看到头也不会有边
  sky.addColorStop(1, '#eef7fb');
  g.fillStyle = sky;
  g.fillRect(0, 0, S, PANO_H);

  // 对面的楼：一栋挨一栋，底层是店面
  const walls = ['#d8cfc2', '#c9b8a4', '#b9c4c9', '#d6c2b0', '#c4b7c9', '#cfd6c8', '#e0d3c0', '#c7d2d6'];
  let x = -24;
  while (x < S) {
    const w = 84 + Math.floor(rnd() * 96);
    const h = 250 + Math.floor(rnd() * 270);
    const top = PANO_H - h;
    g.fillStyle = walls[Math.floor(rnd() * walls.length)];
    g.fillRect(x, top, w, h);
    g.fillStyle = '#6b5a4a';
    g.fillRect(x - 3, top - 7, w + 6, 9); // 屋檐
    const cols = Math.max(2, Math.floor((w - 16) / 30));
    const rows = Math.max(1, Math.floor((h - 190) / 46));
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < cols; k++) {
        const wx = x + 12 + k * ((w - 24) / cols);
        const wy = top + 20 + r * 46;
        g.fillStyle = rnd() < 0.25 ? '#f6e3a1' : '#7f95a8';
        g.fillRect(wx, wy, 16, 22);
      }
    }
    // 底层店面：木色门脸 + 浅色橱窗
    g.fillStyle = '#8a6f58';
    g.fillRect(x + 4, PANO_H - 150, w - 8, 150);
    g.fillStyle = '#cfe3ea';
    g.fillRect(x + 12, PANO_H - 130, w - 24, 96);
    g.fillStyle = '#5c4636';
    g.fillRect(x + 12, PANO_H - 34, w - 24, 6);
    x += w + 3;
  }

  // 电线杆 + 三根下垂的电线
  const poleX = 300;
  g.fillStyle = '#4a4038';
  g.fillRect(poleX, PANO_H - 470, 9, 470);
  g.fillRect(poleX - 34, PANO_H - 452, 77, 7);
  g.fillRect(poleX - 26, PANO_H - 410, 61, 6);
  g.strokeStyle = 'rgba(60,52,46,0.75)';
  g.lineWidth = 2;
  for (const [dy, sag] of [
    [0, 26],
    [14, 32],
    [44, 22],
  ]) {
    g.beginPath();
    g.moveTo(0, PANO_H - 452 + dy);
    g.quadraticCurveTo(poleX, PANO_H - 452 + dy + sag, poleX * 2, PANO_H - 452 + dy);
    g.quadraticCurveTo(poleX * 3, PANO_H - 452 + dy + sag, S, PANO_H - 452 + dy);
    g.stroke();
  }

  // 路灯
  g.fillStyle = '#3f3a36';
  g.fillRect(758, PANO_H - 330, 7, 330);
  g.fillRect(758, PANO_H - 334, 46, 7);
  g.fillStyle = '#f4e7b8';
  g.fillRect(790, PANO_H - 326, 22, 12);

  // 行道树
  for (const [tx, tr] of [
    [150, 44],
    [470, 52],
    [900, 46],
  ]) {
    g.fillStyle = '#6b4f3a';
    g.fillRect(tx - 6, PANO_H - 120, 12, 120);
    g.fillStyle = '#6f9a5c';
    g.beginPath();
    g.arc(tx, PANO_H - 150, tr, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#86b070';
    g.beginPath();
    g.arc(tx - tr * 0.3, PANO_H - 168, tr * 0.55, 0, Math.PI * 2);
    g.fill();
  }

  // 自动贩卖机
  g.fillStyle = '#c94a40';
  g.fillRect(600, PANO_H - 118, 54, 118);
  g.fillStyle = '#f2efe6';
  g.fillRect(606, PANO_H - 110, 42, 54);
  for (let i = 0; i < 6; i++) {
    g.fillStyle = ['#4f9d4a', '#e0b040', '#3b5b8c', '#d9534a', '#7a9b6a', '#c89b6d'][i];
    g.fillRect(610 + (i % 3) * 13, PANO_H - 104 + Math.floor(i / 3) * 24, 9, 16);
  }
  g.fillStyle = '#2b2b2b';
  g.fillRect(612, PANO_H - 40, 30, 10);

  // ───────── 地面 ─────────
  g.fillStyle = '#b9b2a6'; // 远端人行道
  g.fillRect(0, GROUND_Y, S, 64);
  g.fillStyle = '#4d4f55'; // 马路
  g.fillRect(0, GROUND_Y + 64, S, 128);
  g.fillStyle = '#c7c0b3'; // 近端人行道
  g.fillRect(0, GROUND_Y + 192, S, GROUND_H - 192);
  g.fillStyle = '#8f897e'; // 路缘石
  g.fillRect(0, GROUND_Y + 60, S, 6);
  g.fillRect(0, GROUND_Y + 188, S, 6);
  g.fillStyle = 'rgba(90,84,74,0.35)'; // 人行道砖缝
  for (let i = 0; i < S; i += 32) {
    g.fillRect(i, GROUND_Y, 2, 60);
    g.fillRect(i + 16, GROUND_Y + 194, 2, GROUND_H - 194);
  }
  g.fillStyle = '#e8e2d0'; // 马路中线
  for (let i = 0; i < S; i += 96) g.fillRect(i + 16, GROUND_Y + 124, 48, 6);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false; // 图集里两块贴图挨着，mipmap 会互相渗色
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/** 玻璃门的贴图：淡淡的玻璃色 + 两道斜向反光 */
export function makeGlassTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(214,236,246,0.16)';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(255,255,255,0.34)';
  for (const [a, b, w] of [
    [40, 120, 40],
    [110, 190, 15],
  ]) {
    g.beginPath();
    g.moveTo(a, 256);
    g.lineTo(b, 0);
    g.lineTo(b + w, 0);
    g.lineTo(a + w, 256);
    g.closePath();
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

/**
 * 门外盒子：地面 + 后墙 + 左右墙。四块面片合成一个网格（1 次 draw call），
 * 把所有斜着穿过门洞的视线都接住——不会从盒子边上漏出背景色。
 * 贴图不随时间变化（不做动画），所以静止画面的像素差仍然是 0。
 */
export function buildOutside(gfx) {
  const tex = makeOutsideTexture();
  const hz = ROOM.z / 2;
  const { x0, x1, z1, h } = OUTSIDE;
  const vPanoBottom = 1 - PANO_H / S;
  const vGroundTop = 1 - GROUND_Y / S;
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  /** 四个角按「看的人眼里」的左下、右下、右上、左上给；这样绕序正好朝外 */
  const quad = (p0, p1, p2, p3, n, u0, u1, v0, v1) => {
    const base = pos.length / 3;
    const corners = [
      [p0, u0, v0],
      [p1, u1, v0],
      [p2, u1, v1],
      [p3, u0, v1],
    ];
    for (const [p, u, v] of corners) {
      pos.push(p[0], p[1], p[2]);
      nor.push(n[0], n[1], n[2]);
      uv.push(u, v);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  // 地面：近端（门口）贴图在下、远端在上
  quad([x1, 0, hz], [x0, 0, hz], [x0, 0, z1], [x1, 0, z1], [0, 1, 0], 0, 1, 0, vGroundTop);
  // 后墙：看的人眼里左边是 +X
  quad([x1, 0, z1], [x0, 0, z1], [x0, h, z1], [x1, h, z1], [0, 0, -1], 0, 1, vPanoBottom, 1);
  // 左墙（x = x0）：只贴街景的一小条
  quad([x0, 0, z1], [x0, 0, hz], [x0, h, hz], [x0, h, z1], [1, 0, 0], 0, 0.12, vPanoBottom, 1);
  // 右墙（x = x1）
  quad([x1, 0, hz], [x1, 0, z1], [x1, h, z1], [x1, h, hz], [-1, 0, 0], 0.88, 1, vPanoBottom, 1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
  mesh.name = 'outside';
  mesh.frustumCulled = false;
  gfx.scene.add(mesh);
  return mesh;
}

/** 两扇玻璃门的玻璃（1 次 draw call，半透明、不写深度）；门扇开合时跟着各自的门轴转（v0.9.0） */
export function buildDoorGlass(gfx) {
  const hz = ROOM.z / 2;
  const dz = hz + DOOR.z;
  const leafW = (ROOM.door.w - DOOR.leafGap) / 2;
  const panes = [];
  for (const side of [-1, 1]) {
    const cx = ROOM.door.cx + side * (leafW / 2 + DOOR.leafGap / 2);
    const pane = new THREE.PlaneGeometry(leafW - 2 * DOOR.frame, ROOM.door.h - 2 * DOOR.frame);
    pane.rotateY(Math.PI); // 朝 -Z（朝店里）
    pane.translate(cx, ROOM.door.h / 2, dz);
    panes.push(tagLeaf(pane, side));
  }
  const mesh = new THREE.Mesh(
    mergeGeometries(panes),
    patchDoorSwing(new THREE.MeshBasicMaterial({ map: makeGlassTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide })),
  );
  mesh.name = 'door-glass';
  mesh.renderOrder = 2;
  gfx.scene.add(mesh);
  return mesh;
}
