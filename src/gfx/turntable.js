// 唱片机（v0.3.0）的模型，全部用卡通材质 + 顶点色，和货架同一套风格：
//   · 机身 + 唱盘 + 主轴 + 四个实体按键 + 唱臂支点 + 立牌背板 —— 静态，合成一个网格（1 次 draw call）
//   · 唱片（带标签与反光条）—— 旋转（1 次）
//   · 唱臂 —— 绕支点摆动（1 次）
//   · 「正在播放」的封面立牌 —— 换曲时换 UV（1 次）
// 机身与唱盘本身是均匀的圆柱，转不转看不出来，所以唱盘并进静态网格，只有唱片单独转。

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COLORS, COUNTER, TURNTABLE } from '../config.js';
import { toonMaterial } from './toon.js';

/** 给几何体整体刷一个顶点色（合并后共用一个顶点色材质） */
function colored(geo, hex) {
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

export function buildTurntable(gfx, coverAtlas) {
  const topY = COUNTER.h + COUNTER.top; // 台面
  const cx = TURNTABLE.x;
  const cz = TURNTABLE.z;
  const B = TURNTABLE.base;
  const P = TURNTABLE.platter;
  const D = TURNTABLE.disc;
  const S = TURNTABLE.sleeve;
  const deckY = topY + B.h; // 机身顶面
  const mat = toonMaterial(0xffffff, { vertexColors: true });

  // ───────── 静态部分 ─────────
  const parts = [
    colored(new THREE.BoxGeometry(B.w, B.h, B.d).translate(cx, topY + B.h / 2, cz), 0x3b3b3b), // 机身
    colored(new THREE.CylinderGeometry(P.r, P.r, P.h, 32).translate(cx, deckY + P.h / 2, cz), 0x555555), // 唱盘
    colored(new THREE.CylinderGeometry(0.012, 0.012, P.h + 0.012, 10).translate(cx, deckY + (P.h + 0.012) / 2, cz), 0x9a9a9a), // 主轴
  ];
  // 四个实体按键（朝 +Z 一侧）：上一曲 / 播放暂停 / 下一曲 / 放入取出
  [COLORS.indigo, COLORS.vermilion, COLORS.indigo, COLORS.ink].forEach((hex, i) => {
    parts.push(
      colored(
        new THREE.BoxGeometry(0.046, 0.014, 0.03).translate(cx - 0.12 + i * 0.08, deckY + 0.007, cz + B.d / 2 - 0.02),
        hex,
      ),
    );
  });
  parts.push(
    colored(
      new THREE.CylinderGeometry(0.02, 0.02, 0.05, 12).translate(cx + TURNTABLE.armPivot.x, deckY + 0.025, cz + TURNTABLE.armPivot.z),
      0x9a9a9a,
    ),
  ); // 唱臂支点
  // 立牌：一块和封面一样大的背板（从背面看到的是它）+ 底座
  const board = new THREE.BoxGeometry(S.w + 0.012, S.h + 0.012, 0.012);
  board.rotateX(-S.tilt);
  board.translate(S.x, topY + 0.02 + S.h / 2, S.z - 0.009);
  parts.push(colored(board, COLORS.woodDark));
  parts.push(colored(new THREE.BoxGeometry(S.w + 0.03, 0.02, 0.07).translate(S.x, topY + 0.01, S.z - 0.02), COLORS.woodDark));

  const base = new THREE.Mesh(mergeGeometries(parts), mat);
  base.name = 'turntable-base';
  base.receiveShadow = true;
  gfx.scene.add(base);

  // ───────── 唱片（旋转）─────────
  const discBody = colored(new THREE.CylinderGeometry(D.r, D.r, D.h, 32).translate(0, P.h + D.h / 2, 0), 0x1c1c1c);
  const labelGeo = colored(new THREE.CylinderGeometry(0.045, 0.045, 0.002, 20).translate(0, P.h + D.h + 0.001, 0), 0xd9c9a8);
  const labelStart = discBody.attributes.position.count;
  const labelCount = labelGeo.attributes.position.count;
  const discParts = [
    discBody,
    labelGeo,
    // 让旋转看得出来：唱片面上两道浅色反光条 + 标签上一个墨点
    colored(new THREE.BoxGeometry(0.05, 0.0012, 0.008).translate(0.085, P.h + D.h + 0.0008, 0), 0x5a5a5a),
    colored(new THREE.BoxGeometry(0.05, 0.0012, 0.008).translate(-0.085, P.h + D.h + 0.0008, 0), 0x5a5a5a),
    colored(new THREE.BoxGeometry(0.012, 0.0012, 0.012).translate(0.024, P.h + D.h + 0.0022, 0), COLORS.ink),
  ];
  const discGeo = mergeGeometries(discParts);
  const disc = new THREE.Mesh(discGeo, mat);
  disc.position.set(cx, deckY, cz);
  disc.name = 'turntable-disc';
  disc.visible = false;
  gfx.scene.add(disc);

  // ───────── 唱臂（绕支点摆动）─────────
  const armParts = [
    colored(new THREE.BoxGeometry(TURNTABLE.armLen, 0.012, 0.014).translate(TURNTABLE.armLen / 2, 0.05, 0), 0xb8b8b8),
    colored(new THREE.BoxGeometry(0.04, 0.022, 0.03).translate(TURNTABLE.armLen, 0.046, 0), 0x8a8a8a), // 唱头
    colored(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 12).translate(0, 0.06, 0), 0x9a9a9a),
  ];
  const arm = new THREE.Mesh(mergeGeometries(armParts), mat);
  arm.position.set(cx + TURNTABLE.armPivot.x, deckY, cz + TURNTABLE.armPivot.z);
  arm.name = 'turntable-arm';
  // 唱臂指向唱盘中心时的角度（绕竖轴）；播放时再摆开 armSwingPlay，停下时摆到 armSwingRest
  const armBase = Math.atan2(TURNTABLE.armPivot.z, -TURNTABLE.armPivot.x);
  let swing = TURNTABLE.armSwingRest;
  arm.rotation.y = armBase + swing;
  gfx.scene.add(arm);

  // ───────── 「正在播放」的封面立牌 ─────────
  const sleeveGeo = new THREE.PlaneGeometry(S.w, S.h);
  const sleeve = new THREE.Mesh(sleeveGeo, toonMaterial(0xffffff, { map: coverAtlas.texture }));
  sleeve.position.set(S.x, topY + 0.02 + S.h / 2, S.z);
  sleeve.rotation.x = -S.tilt; // 往后靠一点
  sleeve.name = 'turntable-sleeve';
  sleeve.visible = false;
  gfx.scene.add(sleeve);

  return {
    base,
    disc,
    arm,
    sleeve,
    /** 唱片标签换成专辑主色（rgb 数组，0..255） */
    setDiscLabel(rgb) {
      const col = discGeo.attributes.color;
      const c = new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
      for (let i = labelStart; i < labelStart + labelCount; i++) col.setXYZ(i, c.r, c.g, c.b);
      col.needsUpdate = true;
    },
    /** 立牌显示第 r 张唱片的封面；r < 0 收起 */
    setSleeve(r) {
      if (r < 0) {
        sleeve.visible = false;
        return;
      }
      const [u0, v0, u1, v1] = coverAtlas.uvRect(r);
      const uv = sleeveGeo.attributes.uv;
      // PlaneGeometry 的顶点顺序：左上、右上、左下、右下
      uv.setXY(0, u0, v1);
      uv.setXY(1, u1, v1);
      uv.setXY(2, u0, v0);
      uv.setXY(3, u1, v0);
      uv.needsUpdate = true;
      sleeve.visible = true;
    },
    /** 每帧：播放时唱片转、唱臂落到唱片上；停下时唱臂摆回去（到位后不再变化，静止画面保持不变） */
    update(dt, playing) {
      if (playing) disc.rotation.y += TURNTABLE.spin * dt;
      const target = playing ? TURNTABLE.armSwingPlay : TURNTABLE.armSwingRest;
      if (Math.abs(target - swing) > 1e-4) {
        swing += (target - swing) * Math.min(1, dt * 8);
        if (Math.abs(target - swing) <= 1e-4) swing = target;
        arm.rotation.y = armBase + swing;
      }
    },
  };
}
