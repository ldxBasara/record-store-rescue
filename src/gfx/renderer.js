// 渲染器 / 场景 / 相机 / 灯光。
// 注意：three r186 起 PCFSoftShadowMap 已移除（会退回 PCFShadowMap 并告警），这里直接用 PCFShadowMap。

import * as THREE from 'three';
import { PLAYER, OUTSIDE } from '../config.js';

/**
 * 灯光常量（gfx/decor.js 烘焙天花板道具的卡通光照时也读这一份，保证两处一致）。
 * 半球光打底 + 一盏带阴影的暖色主光；主光方向 = sunPos 指向原点。
 */
export const LIGHT = {
  sky: 0xfff6e6,
  ground: 0xd9b88f,
  hemi: 1.55,
  sun: 0xfff1dc,
  sunIntensity: 1.7,
  sunPos: [7, 12, 5],
};

export function createGfx(canvas, { debug = false } = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: debug, // 调试模式下保留缓冲，便于截图做像素对比
  });
  renderer.toneMapping = THREE.NoToneMapping; // 卡通风格要平涂颜色，不做色调映射
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // 场景静态，阴影只在需要时重算
  renderer.shadowMap.needsUpdate = true;

  const scene = new THREE.Scene();
  // 背景色 = 门外天空色：店里四面都围死了，只有透过玻璃门才看得到背景（v0.3.0）
  scene.background = new THREE.Color(OUTSIDE.sky);

  const camera = new THREE.PerspectiveCamera(PLAYER.fov, 1, PLAYER.near, PLAYER.far);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  // 半球光打底 + 一盏带阴影的暖色主光
  const hemi = new THREE.HemisphereLight(LIGHT.sky, LIGHT.ground, LIGHT.hemi);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(LIGHT.sun, LIGHT.sunIntensity);
  sun.position.set(LIGHT.sunPos[0], LIGHT.sunPos[1], LIGHT.sunPos[2]);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -14;
  sc.right = 14;
  sc.top = 10;
  sc.bottom = -10;
  sc.near = 1;
  sc.far = 30;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);

  let pixelRatioCap = 2;
  function resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioCap));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // 竖屏时把垂直视场角放宽一些，避免横向视野太窄；上限 75°
    const base = THREE.MathUtils.degToRad(PLAYER.fov);
    const portrait = Math.min(1, w / h);
    camera.fov = Math.min(75, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(base / 2) / Math.max(portrait, 0.6))));
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  return {
    renderer,
    scene,
    camera,
    lights: { hemi, sun },
    resize,
    setPixelRatioCap(v) {
      pixelRatioCap = v;
      resize();
    },
    /**
     * 画质档（M7）：{ pixelRatio, shadow, outline }。
     * 阴影用 sun.castShadow 开关（不重编译材质）；描边是挂在各网格下的 `*-outline` 子网格，整体隐藏 / 显示。
     */
    setQuality(q) {
      pixelRatioCap = q.pixelRatio;
      sun.castShadow = q.shadow;
      renderer.shadowMap.needsUpdate = true;
      resize();
      scene.traverse((o) => {
        if (o.name && o.name.endsWith('-outline')) o.visible = q.outline;
      });
    },
    render() {
      renderer.render(scene, camera);
    },
  };
}
