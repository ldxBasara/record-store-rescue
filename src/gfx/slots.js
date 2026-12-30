// 槽位显示：3200 个槽位框（实例颜色 = 空 / 正确 / 错误）、槽位编号小面片、480 个「已整理」标记。
// 槽位框画在封面平面外 1.5 mm：唱片放进去后，框线正好压在唱片封面的最外沿，一眼能看出哪格放错。

import * as THREE from 'three';
import { SLOT, SLOTVIEW, COLORS } from '../config.js';
import { slotUV, facePoint } from '../data/layout.js';
import { drawPixelText } from './pixel-art.js';

/** 中心在原点、朝 +Z 的矩形框（4 条细边合成一个几何体） */
function frameGeometry(w, h, t) {
  const pos = [];
  const nor = [];
  const idx = [];
  const rect = (x0, y0, x1, y1) => {
    const b = pos.length / 3;
    pos.push(x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y1, 0);
    nor.push(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const hw = w / 2;
  const hh = h / 2;
  rect(-hw, hh - t, hw, hh);
  rect(-hw, -hh, hw, -hh + t);
  rect(-hw, -hh + t, -hw + t, hh - t);
  rect(hw - t, -hh + t, hw, hh - t);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** 槽位编号图集：1..10 十格，3×5 像素字体放大 4 倍，透明底 */
function makeNumberAtlas() {
  const { w, h } = SLOTVIEW.numCell;
  const c = document.createElement('canvas');
  c.width = w * 10;
  c.height = h;
  const g = c.getContext('2d');
  const cream = '#' + COLORS.cream.toString(16).padStart(6, '0');
  for (let i = 0; i < 10; i++) {
    const text = String(i + 1);
    const tw = (text.length * 3 + (text.length - 1)) * 4; // 3 列宽数字 + 1 列字距
    drawPixelText(g, text, i * w + Math.round((w - tw) / 2), Math.round((h - 20) / 2), 4, cream);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

/** 「已整理」标记：抹茶绿圆角方块 + 米白对勾 */
function makeMarkTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d');
  g.fillStyle = '#' + COLORS.matcha.toString(16).padStart(6, '0');
  g.fillRect(1, 1, 14, 14);
  g.fillStyle = '#' + COLORS.ink.toString(16).padStart(6, '0');
  g.fillRect(1, 1, 14, 1);
  g.fillRect(1, 14, 14, 1);
  g.fillRect(1, 1, 1, 14);
  g.fillRect(14, 1, 1, 14);
  g.fillStyle = '#' + COLORS.cream.toString(16).padStart(6, '0');
  for (const [x, y] of [[3, 8], [4, 9], [5, 10], [6, 9], [7, 8], [8, 7], [9, 6], [10, 5], [11, 4]]) g.fillRect(x, y, 2, 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

export function createSlots(gfx, layout) {
  const { catalog } = layout;
  const n = catalog.recordCount;
  const mat4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const zero = new THREE.Vector3(0, 0, 0);

  // ── 槽位框 ──
  const ringGeo = frameGeometry(SLOT.pitchU - SLOTVIEW.ringGap, SLOT.pitchV - SLOTVIEW.ringGap, SLOTVIEW.ringT);
  const ring = new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), n);
  ring.name = 'slot-frames';
  const C = {
    empty: new THREE.Color(COLORS.wood),
    ok: new THREE.Color(0x4f9d4a),
    bad: new THREE.Color(COLORS.vermilion),
  };
  for (let s = 0; s < n; s++) {
    const face = layout.faces[layout.slotFace[s]];
    const cell = layout.cells[layout.slotCell[s]];
    const { u, v } = slotUV(face, cell.col, cell.row, layout.slotK[s]);
    const p = facePoint(face, u, v, SLOTVIEW.ringD);
    quat.set(face.q[0], face.q[1], face.q[2], face.q[3]);
    mat4.compose(pos.set(p[0], p[1], p[2]), quat, one);
    ring.setMatrixAt(s, mat4);
    ring.setColorAt(s, C.empty);
  }
  ring.instanceColor.needsUpdate = true;

  // ── 槽位编号 ──
  const numTex = makeNumberAtlas();
  const numGeo = new THREE.PlaneGeometry(SLOTVIEW.numW, SLOTVIEW.numH);
  const cellUV = SLOTVIEW.numCell.w / (SLOTVIEW.numCell.w * 10);
  const uvs = new Float32Array(n * 2);
  for (let s = 0; s < n; s++) {
    uvs[s * 2] = layout.slotK[s] * cellUV;
    uvs[s * 2 + 1] = 0;
  }
  numGeo.setAttribute('aUvOff', new THREE.InstancedBufferAttribute(uvs, 2));
  const numMat = new THREE.MeshBasicMaterial({ map: numTex, alphaTest: 0.5 });
  numMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aUvOff;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n#ifdef USE_MAP\n\tvMapUv = vMapUv * vec2(${cellUV.toFixed(8)}, 1.0) + aUvOff;\n#endif`);
  };
  const numbers = new THREE.InstancedMesh(numGeo, numMat, n);
  numbers.name = 'slot-numbers';
  for (let s = 0; s < n; s++) {
    const face = layout.faces[layout.slotFace[s]];
    const cell = layout.cells[layout.slotCell[s]];
    const { u, v } = slotUV(face, cell.col, cell.row, layout.slotK[s]);
    const p = facePoint(face, u - SLOT.pitchU / 2 + SLOTVIEW.numW / 2 + 0.006, v - SLOT.pitchV / 2 + SLOTVIEW.numH / 2 + 0.005, SLOTVIEW.numD);
    quat.set(face.q[0], face.q[1], face.q[2], face.q[3]);
    mat4.compose(pos.set(p[0], p[1], p[2]), quat, one);
    numbers.setMatrixAt(s, mat4);
  }

  // ── 「已整理」标记（每个专辑格一个，贴在标签条右端） ──
  const marks = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(SLOTVIEW.markSize, SLOTVIEW.markSize),
    new THREE.MeshBasicMaterial({ map: makeMarkTexture(), alphaTest: 0.5 }),
    layout.cells.length,
  );
  marks.name = 'album-done-marks';
  const markPos = [];
  for (const cell of layout.cells) {
    const face = layout.faces[cell.face];
    const p = facePoint(face, cell.col * SLOT.cellW + SLOT.cellW - 0.05, cell.row * SLOT.cellH + SLOT.slotH + SLOT.labelH / 2, SLOTVIEW.markD);
    markPos.push(p);
    quat.set(face.q[0], face.q[1], face.q[2], face.q[3]);
    mat4.compose(pos.set(p[0], p[1], p[2]), quat, zero);
    marks.setMatrixAt(cell.index, mat4);
  }

  for (const m of [ring, numbers, marks]) {
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = false;
    gfx.scene.add(m);
  }

  return {
    ring,
    numbers,
    marks,
    numTex, // 编号图集，提示② 的 7–9 级复用同一张
    /** 槽位框状态：'empty' | 'ok' | 'bad' */
    setSlot(s, kind) {
      ring.setColorAt(s, C[kind] || C.empty);
      ring.instanceColor.needsUpdate = true;
    },
    /** 专辑格的「已整理」标记 */
    setDone(cellIndex, done) {
      const cell = layout.cells[cellIndex];
      const face = layout.faces[cell.face];
      const p = markPos[cellIndex];
      quat.set(face.q[0], face.q[1], face.q[2], face.q[3]);
      mat4.compose(pos.set(p[0], p[1], p[2]), quat, done ? one : zero);
      marks.setMatrixAt(cellIndex, mat4);
      marks.instanceMatrix.needsUpdate = true;
    },
    /** 读档 / 重开 / 换一批：按货架占用一次性重画全部槽位框与「已整理」标记 */
    sync(shelf) {
      for (let s = 0; s < n; s++) {
        const r = shelf.occupant[s];
        ring.setColorAt(s, r < 0 ? C.empty : r === s ? C.ok : C.bad); // 槽位 s 的正确唱片就是唱片 s
      }
      ring.instanceColor.needsUpdate = true;
      for (const cell of layout.cells) {
        const p = markPos[cell.index];
        const face = layout.faces[cell.face];
        quat.set(face.q[0], face.q[1], face.q[2], face.q[3]);
        mat4.compose(pos.set(p[0], p[1], p[2]), quat, shelf.albumDone[cell.album] ? one : zero);
        marks.setMatrixAt(cell.index, mat4);
      }
      marks.instanceMatrix.needsUpdate = true;
    },
  };
}
