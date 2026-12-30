// 技能高亮（M4）：提示① 地上同专辑唱片的透视高亮、提示② 栈顶那张原位指引的高亮面片。
// 两者都关掉 depthTest（穿透遮挡可见）并排在最后画，所以隔着中岛、墙架也能看到。

import * as THREE from 'three';
import { REC, SLOT, HIGHLIGHT } from '../config.js';
import { facePoint, slotUV } from '../data/layout.js';

/** 提示② 的三档粒度：1–3 级到「层」，4–6 级到「专辑格」，7–9 级到「槽位」并显示编号 */
export function targetGranularity(level) {
  return level >= 7 ? 'slot' : level >= 4 ? 'cell' : 'row';
}

const MAX_RECORDS = 10; // 一张专辑最多 10 张
const NUM_CELLS = 10; // 编号图集 1..10 共 10 格，横排

export function createHighlight(gfx, layout, records, numTex) {
  const quat = new THREE.Quaternion();
  const mat4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const pose = new Float32Array(7);

  // ── 提示①：地上同专辑唱片的金色透视盒 ──
  const boxGeo = new THREE.BoxGeometry(REC.w * HIGHLIGHT.recordScale, REC.h * HIGHLIGHT.recordScale, REC.t * 2.2);
  const boxMat = new THREE.MeshBasicMaterial({
    color: HIGHLIGHT.color,
    transparent: true,
    opacity: HIGHLIGHT.recordOpacity,
    depthTest: false,
    depthWrite: false,
  });
  const boxes = new THREE.InstancedMesh(boxGeo, boxMat, MAX_RECORDS);
  boxes.name = 'hint-record-highlight';
  boxes.count = 0;
  boxes.visible = false;
  boxes.frustumCulled = false;
  boxes.renderOrder = 20;
  boxes.castShadow = false;
  boxes.receiveShadow = false;
  gfx.scene.add(boxes);

  // ── 提示②：货架位置高亮面片 + 槽位编号面片 ──
  const planeMat = new THREE.MeshBasicMaterial({
    color: HIGHLIGHT.color,
    transparent: true,
    opacity: HIGHLIGHT.rowOpacity,
    depthTest: false,
    depthWrite: false,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), planeMat);
  plane.name = 'hint-target-highlight';
  plane.visible = false;
  plane.renderOrder = 20;
  plane.castShadow = false;
  plane.receiveShadow = false;
  gfx.scene.add(plane);

  const numGeo = new THREE.PlaneGeometry(1, 1);
  const baseUv = Float32Array.from(numGeo.attributes.uv.array); // 原始 UV（0..1），每次改写都以它为基准
  let numK = -1;
  // 注意：必须是 transparent（哪怕只用 alphaTest）。不透明材质会排在透明通道之前画，
  // 编号会被后面的金色高亮面片（renderOrder 20）和槽位影子盖住——数据对、屏幕上却没有。
  const numMat = new THREE.MeshBasicMaterial({ map: numTex, alphaTest: 0.5, transparent: true, depthTest: false, depthWrite: false });
  const num = new THREE.Mesh(numGeo, numMat);
  num.name = 'hint-target-number';
  num.visible = false;
  num.renderOrder = 21;
  num.castShadow = false;
  num.receiveShadow = false;
  gfx.scene.add(num);

  return {
    boxes,
    plane,
    num,
    /** 提示①：把 list（唱片编号）画成金色透视盒；空数组 = 隐藏 */
    setRecords(list) {
      const m = Math.min(MAX_RECORDS, list.length);
      for (let i = 0; i < m; i++) {
        records.poseOf(list[i], pose);
        pos.set(pose[0], pose[1], pose[2]);
        quat.set(pose[3], pose[4], pose[5], pose[6]);
        mat4.compose(pos, quat, one);
        boxes.setMatrixAt(i, mat4);
      }
      boxes.count = m;
      boxes.visible = m > 0;
      boxes.instanceMatrix.needsUpdate = true;
    },
    hideRecords() {
      boxes.count = 0;
      boxes.visible = false;
    },
    /** 提示②：高亮唱片 r 的原位；granularity 由 targetGranularity(level) 给出 */
    setTarget(r, granularity) {
      const face = layout.faces[layout.slotFace[r]];
      const cell = layout.cells[layout.slotCell[r]];
      const k = layout.slotK[r];
      let u0;
      let u1;
      let v0 = cell.row * SLOT.cellH;
      let v1 = v0 + SLOT.cellH;
      let opacity = HIGHLIGHT.rowOpacity;
      if (granularity === 'slot') {
        const c = slotUV(face, cell.col, cell.row, k);
        u0 = c.u - SLOT.pitchU / 2;
        u1 = c.u + SLOT.pitchU / 2;
        v0 = c.v - SLOT.pitchV / 2;
        v1 = c.v + SLOT.pitchV / 2;
        opacity = HIGHLIGHT.slotOpacity;
      } else if (granularity === 'cell') {
        u0 = cell.col * SLOT.cellW;
        u1 = u0 + SLOT.cellW;
        opacity = HIGHLIGHT.cellOpacity;
      } else {
        u0 = 0;
        u1 = face.width;
      }
      const uc = (u0 + u1) / 2;
      const vc = (v0 + v1) / 2;
      const p = facePoint(face, uc, vc, HIGHLIGHT.planeD);
      quat.set(face.q[0], face.q[1], face.q[2], face.q[3]);
      plane.position.set(p[0], p[1], p[2]);
      plane.quaternion.copy(quat);
      plane.scale.set(u1 - u0, v1 - v0, 1);
      planeMat.opacity = opacity;
      plane.visible = true;

      if (granularity === 'slot') {
        // 编号面片：放在空槽位正中（k = 0..9 → 图集第 k 格，显示 k+1）
        const np = facePoint(face, uc, vc, HIGHLIGHT.planeD + 0.001);
        num.position.set(np[0], np[1], np[2]);
        num.quaternion.copy(quat);
        num.scale.set(HIGHLIGHT.numW, HIGHLIGHT.numH, 1);
        // UV 必须从原始值算：setTarget 每帧都会被调用，在改过的 UV 上再除一次会让它逐帧漂走
        if (k !== numK) {
          numK = k;
          const uv = numGeo.attributes.uv;
          for (let i = 0; i < uv.count; i++) uv.setX(i, (k + baseUv[i * 2]) / NUM_CELLS);
          uv.needsUpdate = true;
        }
        num.visible = true;
      } else {
        num.visible = false;
      }
    },
    hideTarget() {
      plane.visible = false;
      num.visible = false;
    },
  };
}
