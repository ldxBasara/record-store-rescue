// 准星所指空槽位的半透明唱片影子：绿 = 手上最上面一张的正确位置，红 = 错误。
// 场景里唯一的半透明物体：depthWrite 关掉、renderOrder 排最后、不参与阴影。

import * as THREE from 'three';
import { REC, GHOST, COLORS } from '../config.js';

export function createGhost(gfx) {
  const geo = new THREE.BoxGeometry(REC.w, REC.h, REC.t);
  const mat = new THREE.MeshBasicMaterial({ color: GHOST.ok, transparent: true, opacity: GHOST.opacity, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'slot-ghost';
  mesh.renderOrder = 10;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.visible = false;
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: COLORS.ink }));
  edges.name = 'slot-ghost-edges';
  mesh.add(edges);
  gfx.scene.add(mesh);

  return {
    mesh,
    /** 在位姿 pose（长度 7）处显示影子 */
    show(pose, ok) {
      mesh.position.set(pose[0], pose[1], pose[2]);
      mesh.quaternion.set(pose[3], pose[4], pose[5], pose[6]);
      mat.color.setHex(ok ? GHOST.ok : GHOST.bad);
      mesh.visible = true;
    },
    hide() {
      mesh.visible = false;
    },
  };
}
