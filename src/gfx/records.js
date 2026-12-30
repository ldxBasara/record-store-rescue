// 3200 张唱片 = 三个 InstancedMesh：盒体（四个侧面）+ 封面面片 + 背面面片，各 1 次 draw call，共用同一份实例矩阵。
// 封面与背面都是贴图集的面片：每个实例带一个 UV 偏移（aUvOff），在顶点着色器里把 0..1 的 UV 映射到图集格子里。

import * as THREE from 'three';
import { REC, COLORS, COVER, BACK } from '../config.js';
import { toonMaterial } from './toon.js';

/**
 * @param gfx 渲染器（要 scene）
 * @param catalog 目录（recordToAlbum：唱片 → 专辑）
 * @param coverAtlas 封面图集（按唱片取 UV）
 * @param backAtlas 背面图集（按专辑取 UV，v0.3.0）
 */
export function createRecords(gfx, catalog, coverAtlas, backAtlas) {
  const n = catalog.recordCount;

  // 盒体：只留四个侧面（+X -X +Y -Y，索引 0..23）。正面由封面面片盖上、背面由背面面片盖上，
  // 两个面片都正好贴在盒体的 ±Z 面上，不会和盒体共面闪烁。
  const bodyGeo = new THREE.BoxGeometry(REC.w, REC.h, REC.t);
  bodyGeo.setIndex(Array.from(bodyGeo.index.array).filter((_, i) => i < 24));
  // 顶点色：四个侧面墨色（顶点顺序 +X -X +Y -Y +Z -Z 各 4 个；±Z 两面不画，颜色留着不用）
  const colors = new Float32Array(24 * 3);
  const side = new THREE.Color(COLORS.ink);
  for (let i = 0; i < 24; i++) {
    colors[i * 3] = side.r;
    colors[i * 3 + 1] = side.g;
    colors[i * 3 + 2] = side.b;
  }
  bodyGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const body = new THREE.InstancedMesh(bodyGeo, toonMaterial(0xffffff, { vertexColors: true }), n);
  body.name = 'record-bodies';

  /**
   * 贴图集的面片材质。两个图集的格子大小不一样，而 three.js 默认按 onBeforeCompile 的源码文本做程序缓存键，
   * 源码一样就会共用同一个编译好的程序（格子大小就错了）——所以这里显式给一个带格子大小的缓存键。
   */
  const atlasMaterial = (texture, cellSize) => {
    const m = toonMaterial(0xffffff, { map: texture });
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aUvOff;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>\n#ifdef USE_MAP\n\tvMapUv = vMapUv * ${cellSize} + aUvOff;\n#endif`);
    };
    m.customProgramCacheKey = () => `rsr-atlas-${cellSize}`;
    return m;
  };

  // 封面面片：贴在盒体正面
  const coverGeo = new THREE.PlaneGeometry(REC.w, REC.h).translate(0, 0, REC.t / 2);
  const uvs = new Float32Array(n * 2);
  for (let r = 0; r < n; r++) {
    const [u0, v0] = coverAtlas.uvRect(r);
    uvs[r * 2] = u0;
    uvs[r * 2 + 1] = v0;
  }
  coverGeo.setAttribute('aUvOff', new THREE.InstancedBufferAttribute(uvs, 2));
  const cover = new THREE.InstancedMesh(
    coverGeo,
    atlasMaterial(coverAtlas.texture, (COVER.size / COVER.atlas).toFixed(8)),
    n,
  );
  cover.name = 'record-covers';
  cover.instanceMatrix = body.instanceMatrix; // 同一份矩阵，改一张唱片只写一次

  // 背面面片：贴在盒体背面。绕 Y 转半圈后 u 朝 -X，从背后看文字是正的（不镜像）
  const backGeo = new THREE.PlaneGeometry(REC.w, REC.h).rotateY(Math.PI).translate(0, 0, -REC.t / 2);
  const backUvs = new Float32Array(n * 2);
  for (let r = 0; r < n; r++) {
    const [u0, v0] = backAtlas.uvRect(catalog.recordToAlbum[r]);
    backUvs[r * 2] = u0;
    backUvs[r * 2 + 1] = v0;
  }
  backGeo.setAttribute('aUvOff', new THREE.InstancedBufferAttribute(backUvs, 2));
  const back = new THREE.InstancedMesh(
    backGeo,
    atlasMaterial(backAtlas.texture, (BACK.size / BACK.atlas).toFixed(8)),
    n,
  );
  back.name = 'record-backs';
  back.instanceMatrix = body.instanceMatrix;

  for (const m of [body, cover, back]) {
    m.frustumCulled = false; // 实例遍布全店，包围球没有意义
    m.receiveShadow = true;
    m.castShadow = false;
    gfx.scene.add(m);
  }

  const mat4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  let dirty = false;
  // 记住每张唱片最后一次写进实例矩阵的位姿（摆放时要从"当前渲染位置"起飞）
  const poses = new Float32Array(n * 7);
  const hidden = new Uint8Array(n);

  return {
    body,
    cover,
    back,
    count: n,
    /** 写第 r 张唱片的位姿 */
    setPose(r, x, y, z, qx, qy, qz, qw) {
      pos.set(x, y, z);
      quat.set(qx, qy, qz, qw);
      mat4.compose(pos, quat, one);
      body.setMatrixAt(r, mat4);
      const o = r * 7;
      poses[o] = x; poses[o + 1] = y; poses[o + 2] = z;
      poses[o + 3] = qx; poses[o + 4] = qy; poses[o + 5] = qz; poses[o + 6] = qw;
      hidden[r] = 0;
      dirty = true;
    },
    /** 隐藏一张（在手牌里 / 唱片机里时） */
    hide(r) {
      mat4.makeScale(0, 0, 0);
      body.setMatrixAt(r, mat4);
      hidden[r] = 1;
      dirty = true;
    },
    /** 是否处于隐藏状态（已飞到手牌里 / 已放进唱片机） */
    isHidden: (r) => hidden[r] === 1,
    /** 读第 r 张唱片当前的渲染位姿到 out（长度 7） */
    poseOf(r, out) {
      const o = r * 7;
      for (let i = 0; i < 7; i++) out[i] = poses[o + i];
      return out;
    },
    /** 把这一帧的位姿改动提交给 GPU */
    flush() {
      if (dirty) {
        body.instanceMatrix.needsUpdate = true;
        dirty = false;
      }
    },
  };
}
