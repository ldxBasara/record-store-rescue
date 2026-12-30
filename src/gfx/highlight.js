// 技能高亮（M4）：提示①（高亮唱片）地上同专辑唱片的透视高亮 + 向上光柱（v0.9.1）、
// 提示②（高亮货架）栈顶那张原位指引的高亮面片 + 亮黄色边框（v0.9.1）。
// 都关掉 depthTest（穿透遮挡可见）并排在最后画，所以隔着中岛、墙架也能看到。

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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

  // ── 提示①：地上同专辑唱片的金色透视盒 + 唱片边框（v0.9.1 追评：高亮唱片时也高亮它的边框） ──
  // 盒体与 4 条边框并成一块几何（多一次 draw call 都不要）：顶点色带 alpha，盒体是半透明金（recordOpacity），
  // 边框是不透明的亮黄（recordBorderColor / recordBorderOpacity）。
  const bw = REC.w * HIGHLIGHT.recordScale;
  const bh = REC.h * HIGHLIGHT.recordScale;
  const bd = REC.t * 2.2;
  const btw = HIGHLIGHT.recordBorderW;
  const boxGeo = (() => {
    const parts = [new THREE.BoxGeometry(bw, bh, bd)];
    const addBar = (sx, sy, sz, x, y, z) => {
      const g = new THREE.BoxGeometry(sx, sy, sz);
      g.translate(x, y, z);
      parts.push(g);
    };
    const yEdge = bh / 2 + btw / 4;
    const xEdge = bw / 2 + btw / 4;
    const barD = bd + 0.008; // 比盒体略厚，正反两面都看得见边框
    addBar(bw + btw * 1.5, btw, barD, 0, yEdge, 0); // 上
    addBar(bw + btw * 1.5, btw, barD, 0, -yEdge, 0); // 下
    addBar(btw, bh + btw * 1.5, barD, xEdge, 0, 0); // 右
    addBar(btw, bh + btw * 1.5, barD, -xEdge, 0, 0); // 左
    const merged = mergeGeometries(parts);
    const n = merged.attributes.position.count;
    const col = new Float32Array(n * 4);
    const cBox = new THREE.Color(HIGHLIGHT.color);
    const cBar = new THREE.Color(HIGHLIGHT.recordBorderColor);
    for (let i = 0; i < n; i++) {
      const isBar = i >= 24; // BoxGeometry 每个 24 个顶点：第 0 个是盒体，其余是边框
      const c = isBar ? cBar : cBox;
      col[i * 4] = c.r;
      col[i * 4 + 1] = c.g;
      col[i * 4 + 2] = c.b;
      col[i * 4 + 3] = isBar ? HIGHLIGHT.recordBorderOpacity : HIGHLIGHT.recordOpacity;
    }
    merged.setAttribute('color', new THREE.BufferAttribute(col, 4));
    return merged;
  })();
  const boxMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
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

  // ── 提示① 的光柱（v0.9.1）：每张高亮唱片向上发一根淡黄色光柱，底部最浓、越往上越淡 ──
  const beamTex = (() => {
    const S = 64;
    const cv = document.createElement('canvas');
    cv.width = 1;
    cv.height = S;
    const g = cv.getContext('2d');
    // 画布 y 轴向下：y = S 是光柱底部，y = 0 是顶部（CanvasTexture 默认 flipY，画布顶 = 贴图 v=1 = 圆柱顶）
    const grad = g.createLinearGradient(0, S, 0, 0);
    const c = new THREE.Color(HIGHLIGHT.beamColor);
    const rgb = `${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}`;
    grad.addColorStop(0, `rgba(${rgb}, ${HIGHLIGHT.beamOpacity})`);
    grad.addColorStop(0.3, `rgba(${rgb}, ${HIGHLIGHT.beamOpacity * 0.62})`);
    grad.addColorStop(0.65, `rgba(${rgb}, ${HIGHLIGHT.beamOpacity * 0.26})`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 1, S);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    return t;
  })();
  const beamGeo = new THREE.CylinderGeometry(HIGHLIGHT.beamTop, HIGHLIGHT.beamBottom, HIGHLIGHT.beamHeight, 12, 1, true);
  beamGeo.translate(0, HIGHLIGHT.beamHeight / 2, 0); // 底在原点，向上长
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beams = new THREE.InstancedMesh(beamGeo, beamMat, MAX_RECORDS);
  beams.name = 'hint-record-beam';
  beams.count = 0;
  beams.visible = false;
  beams.frustumCulled = false;
  beams.renderOrder = 19; // 排在金边盒子（20）之下
  beams.castShadow = false;
  beams.receiveShadow = false;
  gfx.scene.add(beams);
  const upright = new THREE.Quaternion(); // 光柱竖直向上，不随唱片朝向转

  // ── 提示②：货架位置高亮面片 + 边框（v0.9.1 合进同一块几何，省 1 次 draw call）+ 槽位编号面片 ──
  // 一块 5 个四边形的几何：1 块填充 + 4 条细长边框。顶点色带 alpha：填充用 HIGHLIGHT.color（rowOpacity 等），
  // 边框用 HIGHLIGHT.frameColor / frameOpacity（亮黄、更明显）。尺寸直接写进顶点（米），不用 scale ——
  // 边框线宽是米制的，不会跟着高亮区域大小被拉伸。
  const planeGeo = new THREE.BufferGeometry();
  const planePos = new Float32Array(30 * 3); // 5 个四边形 × 2 个三角形 × 3 顶点
  const planeCol = new Float32Array(30 * 4);
  planeGeo.setAttribute('position', new THREE.BufferAttribute(planePos, 3));
  planeGeo.setAttribute('color', new THREE.BufferAttribute(planeCol, 4));
  const planeMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const plane = new THREE.Mesh(planeGeo, planeMat);
  plane.name = 'hint-target-highlight';
  plane.visible = false;
  plane.frustumCulled = false;
  plane.renderOrder = 22; // 在编号面片（21）之上
  plane.castShadow = false;
  plane.receiveShadow = false;
  gfx.scene.add(plane);
  const fillCol = new THREE.Color(HIGHLIGHT.color);
  const lineCol = new THREE.Color(HIGHLIGHT.frameColor);
  let planeKey = '';
  /** 按高亮区域宽高（米）与填充不透明度刷新几何：第 0 个四边形是填充，后 4 个是边框 */
  function shapePlane(w, h, fillAlpha) {
    const key = `${w.toFixed(4)}|${h.toFixed(4)}|${fillAlpha.toFixed(3)}`;
    if (key === planeKey) return;
    planeKey = key;
    const hw = w / 2;
    const hh = h / 2;
    const t = Math.min(HIGHLIGHT.frameMax, Math.max(HIGHLIGHT.frameMin, Math.min(w, h) * HIGHLIGHT.frameRatio));
    const quads = [
      [-hw, -hh, hw, hh, 0], // 填充
      [-hw, hh - t, hw, hh, 1], // 上边
      [-hw, -hh, hw, -hh + t, 1], // 下边
      [-hw, -hh + t, -hw + t, hh - t, 1], // 左边
      [hw - t, -hh + t, hw, hh - t, 1], // 右边
    ];
    let p = 0;
    let c = 0;
    for (const [x0, y0, x1, y1, isLine] of quads) {
      const col = isLine ? lineCol : fillCol;
      const a = isLine ? HIGHLIGHT.frameOpacity : fillAlpha;
      const pts = [x0, y0, x1, y0, x1, y1, x0, y0, x1, y1, x0, y1];
      for (let i = 0; i < 6; i++) {
        planePos[p++] = pts[i * 2];
        planePos[p++] = pts[i * 2 + 1];
        planePos[p++] = 0;
        planeCol[c++] = col.r;
        planeCol[c++] = col.g;
        planeCol[c++] = col.b;
        planeCol[c++] = a;
      }
    }
    planeGeo.attributes.position.needsUpdate = true;
    planeGeo.attributes.color.needsUpdate = true;
  }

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

  // ── 幽灵打工：套在「正在被归位」那张唱片上的蓝色边框（v0.9.1 追评） ──
  const gw = REC.w + 0.016;
  const gh = REC.h + 0.016;
  const gd = REC.t + 0.02;
  const gt = 0.011;
  const ghostGeo = (() => {
    const parts = [];
    const addBar = (sx, sy, sz, x, y, z) => {
      const g = new THREE.BoxGeometry(sx, sy, sz);
      g.translate(x, y, z);
      parts.push(g);
    };
    for (const sy of [-1, 1]) for (const sz of [-1, 1]) addBar(gw + gt, gt, gt, 0, (sy * gh) / 2, (sz * gd) / 2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBar(gt, gh + gt, gt, (sx * gw) / 2, 0, (sz * gd) / 2);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) addBar(gt, gt, gd + gt, (sx * gw) / 2, (sy * gh) / 2, 0);
    return mergeGeometries(parts);
  })();
  const ghostMat = new THREE.MeshBasicMaterial({
    color: HIGHLIGHT.ghostColor,
    transparent: true,
    opacity: 0.95,
    depthTest: false,
    depthWrite: false,
  });
  const ghostRec = new THREE.Mesh(ghostGeo, ghostMat);
  ghostRec.name = 'hint-ghost-record';
  ghostRec.visible = false;
  ghostRec.frustumCulled = false;
  ghostRec.renderOrder = 23;
  ghostRec.castShadow = false;
  ghostRec.receiveShadow = false;
  gfx.scene.add(ghostRec);

  return {
    boxes,
    beams,
    plane,
    num,
    ghostRec,
    /** 幽灵打工：把蓝框套到正在被归位的那张唱片上（pose = 7 个数：位置 + 四元数） */
    setGhostTarget(pose) {
      ghostRec.position.set(pose[0], pose[1], pose[2]);
      ghostRec.quaternion.set(pose[3], pose[4], pose[5], pose[6]);
      ghostRec.visible = true;
    },
    hideGhostTarget() {
      ghostRec.visible = false;
    },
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
      // 光柱：竖直向上，起点在唱片中心
      for (let i = 0; i < m; i++) {
        records.poseOf(list[i], pose);
        pos.set(pose[0], pose[1], pose[2]);
        mat4.compose(pos, upright, one);
        beams.setMatrixAt(i, mat4);
      }
      beams.count = m;
      beams.visible = m > 0;
      beams.instanceMatrix.needsUpdate = true;
    },
    hideRecords() {
      boxes.count = 0;
      boxes.visible = false;
      beams.count = 0;
      beams.visible = false;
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
      shapePlane(u1 - u0, v1 - v0, opacity); // 填充 + 边框一起刷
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
