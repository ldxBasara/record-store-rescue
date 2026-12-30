// 专辑标签图集：480 条 × 192×40 像素，排进一张 2048² 的 canvas 贴图。
// 编号用 3×5 像素字体放大 5 倍；专辑名 / 作者用系统中文字体（不引入任何外部字体文件）。
// 图集底部还空着一条（标签占 0..1919 行），玻璃门上的「营业中」挂牌就画在那条空里（v0.3.0）。

import * as THREE from 'three';
import { LABEL, COLORS } from '../config.js';
import { albumPalette, drawPixelText } from './pixel-art.js';

const FONT = '"PingFang SC","Hiragino Sans GB","Noto Sans CJK SC","Source Han Sans SC","Microsoft YaHei","WenQuanYi Micro Hei",sans-serif';

// 「营业中」挂牌在图集里的位置（像素）
const SIGN = { x: 0, y: 1930, w: 256, h: 110 };

const css = (rgb) => `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

function drawSign(g, x, y, w, h) {
  g.fillStyle = hex(COLORS.cream);
  g.fillRect(x, y, w, h);
  g.fillStyle = hex(COLORS.ink);
  g.fillRect(x, y, w, 4);
  g.fillRect(x, y + h - 4, w, 4);
  g.fillRect(x, y, 4, h);
  g.fillRect(x + w - 4, y, 4, h);
  g.fillStyle = hex(COLORS.vermilion);
  g.fillRect(x + 14, y + 14, 10, h - 28);
  g.fillStyle = hex(COLORS.ink);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold 56px ${FONT}`;
  g.fillText('营业中', x + w / 2 + 10, y + h / 2 + 3);
}

function drawLabel(g, x, y, album) {
  const pal = albumPalette(album);
  const ink = hex(COLORS.ink);
  g.fillStyle = hex(COLORS.cream);
  g.fillRect(x, y, LABEL.w, LABEL.h);
  // 墨线边框
  g.fillStyle = ink;
  g.fillRect(x, y, LABEL.w, 2);
  g.fillRect(x, y + LABEL.h - 2, LABEL.w, 2);
  g.fillRect(x, y, 2, LABEL.h);
  g.fillRect(x + LABEL.w - 2, y, 2, LABEL.h);
  // 左侧色条：取封面主色，一眼把标签和唱片对上
  g.fillStyle = css(pal.c1);
  g.fillRect(x + 6, y + 7, 6, LABEL.h - 14);
  // 编号（# 5 列 + 3 位数字，每像素 5 倍：共 17 个像素单位 = 85 宽，占 x+18..x+103）
  drawPixelText(g, album.label, x + 18, y + 8, 5, ink);
  // 专辑名 + 作者
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillStyle = ink;
  g.font = `bold 13px ${FONT}`;
  g.fillText(album.title, x + 108, y + 14, 78);
  g.fillStyle = '#6b4a32';
  g.font = `11px ${FONT}`;
  g.fillText(album.artistName, x + 108, y + 29, 78);
}

export function createLabelAtlas(catalog) {
  const c = document.createElement('canvas');
  c.width = c.height = LABEL.atlas;
  const g = c.getContext('2d');
  g.fillStyle = hex(COLORS.cream);
  g.fillRect(0, 0, LABEL.atlas, LABEL.atlas);
  for (const album of catalog.albums) {
    drawLabel(g, (album.index % LABEL.cols) * LABEL.w, Math.floor(album.index / LABEL.cols) * LABEL.h, album);
  }
  drawSign(g, SIGN.x, SIGN.y, SIGN.w, SIGN.h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter; // 名称是矢量字，放大用线性采样才不糊成马赛克
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  const du = LABEL.w / LABEL.atlas;
  const dv = LABEL.h / LABEL.atlas;
  return {
    texture: tex,
    canvas: c,
    /** 第 i 个专辑标签的 UV 矩形 [u0, v0, u1, v1]（左下、右上） */
    uvRect(i) {
      const u0 = (i % LABEL.cols) * du;
      const v0 = 1 - (Math.floor(i / LABEL.cols) + 1) * dv; // canvas 贴图 flipY，v 向上
      return [u0, v0, u0 + du, v0 + dv];
    },
    /** 玻璃门「营业中」挂牌的 UV 矩形 [u0, v0, u1, v1]（左下、右上） */
    signRect() {
      const a = LABEL.atlas;
      return [SIGN.x / a, 1 - (SIGN.y + SIGN.h) / a, (SIGN.x + SIGN.w) / a, 1 - SIGN.y / a];
    },
  };
}
