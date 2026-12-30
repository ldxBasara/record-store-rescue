// 唱片背面图集：把 480 张 32×32 背面排进一张 1024² 的贴图（v0.3.0）。
// 像素画本身在 back-art.js（纯数据、不依赖 DOM，Node 里也能跑校验）。
// 约定与封面图集一致：数据先翻行（v 向上 = 画面向上），uvOf 给的是背面左下角。

import * as THREE from 'three';
import { BACK } from '../config.js';
import { buildBackAtlasData } from './back-art.js';
import { flipRows } from './cover-atlas.js';

export function createBackAtlas(catalog) {
  const { data, uvOf } = buildBackAtlasData(catalog.albums, BACK.atlas, BACK.pitch);
  flipRows(data, BACK.atlas);
  const tex = new THREE.DataTexture(data, BACK.atlas, BACK.atlas, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter; // 放大保持像素颗粒
  tex.minFilter = THREE.LinearMipmapLinearFilter; // 缩小走 mipmap，远处不闪
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  const cell = BACK.size / BACK.atlas;
  return {
    texture: tex,
    /** 第 a 个专辑的背面在图集里的 UV 矩形 [u0, v0, u1, v1]（左下、右上） */
    uvRect(a) {
      const [u0, v0] = uvOf(a);
      return [u0, v0, u0 + cell, v0 + cell];
    },
  };
}
