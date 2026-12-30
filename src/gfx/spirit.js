// 幽灵技能的小幽灵（v0.8.0）：一个蓝色的小幽灵实体，1 次 draw call。
// 出现 → 朝目标槽位飞 → 悬停 → 淡出。永远正面朝向镜头（只跟镜头的水平朝向），不投影、不描边。
// 几何全部程序化：球形身体 + 开口向下的圆台裙摆 + 两只眼睛 + 一片浅色肚皮。

import * as THREE from 'three';
import { SPIRIT } from '../config.js';
import { MeshBuilder } from './mesh-builder.js';

export function createSpirit(gfx) {
  const R = SPIRIT.size;
  const body = new THREE.Color(SPIRIT.color);
  const belly = new THREE.Color(SPIRIT.belly);
  const eye = new THREE.Color(SPIRIT.eye);
  const m = new THREE.Matrix4();
  const b = new MeshBuilder();
  // 身体：球
  b.add(new THREE.SphereGeometry(R, 18, 12), m.makeTranslation(0, 0, 0), body);
  // 裙摆：开口向下的圆台，上沿接在球心高度，下沿略收（双面，否则从下面看是空的）
  b.add(new THREE.CylinderGeometry(R * 0.98, R * 0.7, R * 1.25, 18, 1, true), m.makeTranslation(0, -R * 0.62, 0), body, {
    doubleSided: true,
  });
  // 裙摆下沿的三片小尾巴（让下沿不是一条死板的直线）
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.add(
      new THREE.ConeGeometry(R * 0.3, R * 0.42, 6),
      m.makeTranslation(Math.sin(a) * R * 0.62, -R * 1.4, Math.cos(a) * R * 0.62),
      body,
    );
  }
  // 肚皮：一片压扁的球，贴在身体前下方
  b.add(new THREE.SphereGeometry(R * 0.62, 12, 8), m.makeScale(1, 1.05, 0.5).setPosition(0, -R * 0.42, R * 0.62), belly);
  // 眼睛：两颗小球，压在球面前方
  b.add(new THREE.SphereGeometry(R * 0.17, 8, 6), m.makeTranslation(-R * 0.34, R * 0.16, R * 0.86), eye);
  b.add(new THREE.SphereGeometry(R * 0.17, 8, 6), m.makeTranslation(R * 0.34, R * 0.16, R * 0.86), eye);

  const geo = b.build();
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'spirit';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.visible = false;
  mesh.renderOrder = 12;
  gfx.scene.add(mesh);

  const pos = new THREE.Vector3();
  const target = new THREE.Vector3();
  let state = 'off'; // 'off' | 'active' | 'leaving'
  let alpha = 0;
  let holdLeft = 0;
  let t = 0;

  return {
    mesh,
    /** 幽灵正在场（还没被叫走） */
    get holding() {
      return state === 'active';
    },
    /** 在 (x, y, z) 出现并淡入 */
    appear(x, y, z) {
      pos.set(x, y, z);
      target.set(x, y, z);
      alpha = 0;
      holdLeft = 0;
      state = 'active';
      mesh.visible = true;
    },
    /** 下一个要去的位置（每起飞一张就更新一次） */
    setTarget(x, y, z) {
      target.set(x, y, z);
    },
    /** 全部落地：原地停一会儿再淡出 */
    release() {
      if (state !== 'active') return;
      state = 'leaving';
      holdLeft = SPIRIT.holdSec;
    },
    /** 立刻消失（重开 / 读档 / 演示开始） */
    hide() {
      state = 'off';
      alpha = 0;
      holdLeft = 0;
      mesh.visible = false;
      mat.opacity = 0;
    },
    update(dt) {
      if (state === 'off') return;
      t += dt;
      pos.lerp(target, 1 - Math.exp(-SPIRIT.moveRate * dt));
      if (state === 'active') {
        alpha = Math.min(1, alpha + dt / SPIRIT.fadeSec);
      } else {
        holdLeft -= dt;
        if (holdLeft <= 0) {
          alpha -= dt / SPIRIT.fadeSec;
          if (alpha <= 0) {
            this.hide();
            return;
          }
        }
      }
      mesh.position.set(pos.x, pos.y + Math.sin(t * SPIRIT.bobRate) * SPIRIT.bob, pos.z);
      // 只跟镜头的水平朝向：让眼睛那面（本地 +Z）始终对着玩家
      mesh.rotation.y = gfx.camera.rotation.y;
      mat.opacity = SPIRIT.opacity * alpha;
    },
  };
}
