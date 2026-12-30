// 升级光环（v0.9.1 追评）：升级时角色周围升起一圈金色光环（地面 → 头顶，放大并淡出）。
// 1 次 draw call（平时不可见）。位置由 main 传玩家脚下坐标，不给玩家 / 技能模块引依赖。

import * as THREE from 'three';
import { LEVELFX } from '../config.js';

export function createLevelFx(gfx) {
  const geo = new THREE.TorusGeometry(0.45, 0.03, 8, 40);
  geo.rotateX(Math.PI / 2); // 平放的水平圆环
  const mat = new THREE.MeshBasicMaterial({
    color: LEVELFX.color,
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(geo, mat);
  ring.name = 'level-ring';
  ring.visible = false;
  ring.frustumCulled = false;
  ring.renderOrder = 30;
  ring.castShadow = false;
  ring.receiveShadow = false;
  gfx.scene.add(ring);

  let t = -1;
  let px = 0;
  let pz = 0;
  return {
    ring,
    get active() {
      return t >= 0;
    },
    /** 在 (x, z) 脚下升起一圈 */
    play(x, z) {
      px = x;
      pz = z;
      t = 0;
      ring.visible = true;
    },
    update(dt) {
      if (t < 0) return;
      t += dt;
      const k = t / LEVELFX.dur;
      if (k >= 1) {
        t = -1;
        ring.visible = false;
        return;
      }
      const e = 1 - (1 - k) * (1 - k); // 先快后慢
      const s = 0.65 + e * 1.6; // 半径逐渐放大
      ring.scale.set(s, 1, s);
      ring.position.set(px, 0.22 + e * 1.95, pz); // 从脚边升到头顶
      mat.opacity = (1 - k) * 0.9;
    },
  };
}
