// 像素封面图集：把 3200 张 32×32 封面排进一张 2048² 的贴图。
// 像素画本身在 pixel-art.js（纯数据、不依赖 DOM，Node 里也能跑校验）。

import * as THREE from 'three';
import { COVER } from '../config.js';
import { buildCoverAtlasData } from './pixel-art.js';

/** 把 RGBA 数据的行上下翻转（原地）。背面图集用同一份。 */
export function flipRows(data, size) {
  const row = size * 4;
  const tmp = new Uint8Array(row);
  for (let y = 0, n = size >> 1; y < n; y++) {
    const a = y * row;
    const b = (size - 1 - y) * row;
    tmp.set(data.subarray(a, a + row));
    data.copyWithin(a, b, b + row);
    data.set(tmp, b);
  }
}

export function createCoverAtlas(catalog) {
  const { data, uvOf } = buildCoverAtlasData(catalog.albums, COVER.atlas, COVER.pitch);
  // pixel-art 的数据是「画面在上」（第 0 行 = 画面最上一行），而 DataTexture 不翻转（flipY=false）：
  // 数据第 0 行落在 v = 0，也就是面片的最下面。所以先把行上下翻转一次，让 v 向上 = 画面向上，
  // 这样 pixel-art.js 的 uvOf（按 v=0 是数据最后一行推出来的）给出的才是封面左下角。
  flipRows(data, COVER.atlas);
  const tex = new THREE.DataTexture(data, COVER.atlas, COVER.atlas, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter; // 放大保持像素颗粒
  tex.minFilter = THREE.LinearMipmapLinearFilter; // 缩小走 mipmap，远处不闪
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  const cell = COVER.size / COVER.atlas;
  return {
    texture: tex,
    /**
     * 第 r 张唱片封面在图集里的 UV 矩形 [u0, v0, u1, v1]（左下、右上）。
     * 数据已翻行，v 向上 = 画面向上；uvOf 给的是封面左下角。
     */
    uvRect(r) {
      const [u0, v0] = uvOf(r);
      return [u0, v0, u0 + cell, v0 + cell];
    },
  };
}
