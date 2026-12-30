// 程序化贴图：全部用 canvas 现画，不依赖任何外部素材。

import * as THREE from 'three';
import { mulberry32 } from '../util/rng.js';
import { ROOM } from '../config.js';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** 木地板：4 m 见方一块，横竖都能无缝拼接；板宽 0.25 m，板长 1~2 m */
export function makeFloorTexture() {
  const S = 1024;
  const ROWS = 16;
  const PW = S / ROWS;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const rng = mulberry32(0x5eed01);

  for (let r = 0; r < ROWS; r++) {
    const y = r * PW;
    // 这一行的接缝位置（首尾相接，横向无缝）
    const joints = [];
    let x = -Math.floor(rng() * 256);
    while (x < S) {
      joints.push(x);
      x += 256 + Math.floor(rng() * 256);
    }
    for (let j = 0; j < joints.length; j++) {
      const x0 = joints[j];
      const x1 = j + 1 < joints.length ? joints[j + 1] : joints[0] + S;
      const len = x1 - x0;
      const hue = 27 + rng() * 8;
      const sat = 36 + rng() * 10;
      const lig = 57 + rng() * 9;
      const grain = [];
      const n = 5 + Math.floor(rng() * 5);
      for (let i = 0; i < n; i++) grain.push([rng() * len, 3 + rng() * (PW - 6), len * (0.3 + rng() * 0.7), 0.04 + rng() * 0.07]);
      const knot = rng() < 0.22 ? [rng() * len, PW * (0.3 + rng() * 0.4)] : null;
      for (const ox of [-S, 0, S]) {
        // 每块板画三遍（左右各偏一个周期），保证接缝处横向无缝：首块板可能从画布左边界之外开始
        g.fillStyle = `hsl(${hue.toFixed(1)}, ${sat.toFixed(1)}%, ${lig.toFixed(1)}%)`;
        g.fillRect(x0 + ox, y, len, PW);
        for (const [gx, gy, gw, ga] of grain) {
          g.fillStyle = `rgba(70,40,15,${ga.toFixed(3)})`;
          g.fillRect(x0 + ox + gx, y + gy, gw, 1);
        }
        if (knot) {
          g.fillStyle = 'rgba(70,40,15,0.22)';
          g.beginPath();
          g.ellipse(x0 + ox + knot[0], y + knot[1], 7, 3.5, 0, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
    // 板缝
    g.fillStyle = 'rgba(62,38,20,0.6)';
    g.fillRect(0, y, S, 2);
    for (const jx of joints) g.fillRect(((jx % S) + S) % S, y, 2, PW);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(ROOM.x / 4, ROOM.z / 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** 木纹（接近白色的灰度图，乘在材质颜色上）：细长的横向纹理，每 0.6 m 重复一次 */
export function makeWoodTexture() {
  const S = 256;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const rng = mulberry32(0x5eed02);
  g.fillStyle = '#f6f6f6';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 70; i++) {
    const y = Math.floor(rng() * S);
    const h = 1 + Math.floor(rng() * 2);
    g.fillStyle = `rgba(70,40,15,${(0.03 + rng() * 0.07).toFixed(3)})`;
    g.fillRect(0, y, S, h);
  }
  for (let i = 0; i < 26; i++) {
    const x = rng() * S;
    const y = rng() * S;
    g.fillStyle = `rgba(70,40,15,${(0.05 + rng() * 0.08).toFixed(3)})`;
    g.fillRect(x, y, 20 + rng() * 60, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
