// 装饰用的贴图图集（M8）：像素海报 18 张 + 黑板 POP 3 块 + 暖帘 + 门垫 + 一块纯白。
// 全部用 canvas 现画，不引入任何外部素材；一张 1024² 的图集对应 1 次 draw call。
// 「纯白」那块是给发光体用的：提灯 / 纸灯笼 / 和纸吊灯的纸罩没有 UV，把它们的 UV 指到这块白色上，
// 颜色交给顶点色，这样发光体和海报共用同一个（无光照的）网格。
// v0.8.0：试听台与收银台的文字招牌按用户要求去掉（两块招牌的图集位留空）。

import * as THREE from 'three';
import { COLORS } from '../config.js';
import { drawCover, drawPixelText } from './pixel-art.js';

const S = 1024;
const FONT = '"PingFang SC","Hiragino Sans GB","Noto Sans CJK SC","Source Han Sans SC","Microsoft YaHei","WenQuanYi Micro Hei",sans-serif';
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const INK = hex(COLORS.ink);
const CREAM = hex(COLORS.cream);
const WOOD_DARK = hex(COLORS.woodDark);

/** 图集里的矩形（像素，左上角是原点） */
export const ART_RECT = {
  poster: (i) => ({ x: (i % 7) * 144, y: Math.floor(i / 7) * 192, w: 144, h: 192 }),
  board: (i) => ({ x: i * 192, y: 576, w: 192, h: 256 }), // 竖版：立式 A 字板与墙面黑板都是竖着的
  noren: { x: 0, y: 832, w: 384, h: 128 },
  mat: { x: 384, y: 832, w: 256, h: 128 },
  white: { x: 880, y: 880, w: 144, h: 144 },
};

/** 矩形 → UV [u0, v0, u1, v1]（左下、右上；canvas 贴图 flipY，v 向上） */
export function artUV(r) {
  return [r.x / S, 1 - (r.y + r.h) / S, (r.x + r.w) / S, 1 - r.y / S];
}

/** 暖帘的 3 幅之一 */
export function norenUV(panel, panels) {
  const r = ART_RECT.noren;
  const w = r.w / panels;
  return [r.x / S + (panel * w) / S, 1 - (r.y + r.h) / S, r.x / S + ((panel + 1) * w) / S, 1 - r.y / S];
}

export const BOARD_TEXT = [
  { title: '今日推荐', lines: ['新到货 12 张', '试听过再买'] },
  { title: '中古唱片', lines: ['一张一个位置', '放错了请取回'] },
  { title: '店铺须知', lines: ['轻拿轻放', '归位才算整理好'] },
];

function frame(g, r, color, t) {
  g.fillStyle = color;
  g.fillRect(r.x, r.y, r.w, t);
  g.fillRect(r.x, r.y + r.h - t, r.w, t);
  g.fillRect(r.x, r.y, t, r.h);
  g.fillRect(r.x + r.w - t, r.y, t, r.h);
}

/** 像素海报：把一张真正的专辑封面放大 4 倍（最近邻），下面写编号与专辑名 */
function drawPoster(g, r, album) {
  g.fillStyle = CREAM;
  g.fillRect(r.x, r.y, r.w, r.h);
  frame(g, r, INK, 4);
  const buf = new Uint8ClampedArray(32 * 32 * 4);
  drawCover(buf, album, 0);
  const tmp = document.createElement('canvas');
  tmp.width = tmp.height = 32;
  tmp.getContext('2d').putImageData(new ImageData(buf, 32, 32), 0, 0);
  g.imageSmoothingEnabled = false;
  g.drawImage(tmp, r.x + 8, r.y + 8, 128, 128);
  g.imageSmoothingEnabled = true;
  drawPixelText(g, album.label, r.x + 10, r.y + 146, 3, INK);
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillStyle = INK;
  g.font = `bold 13px ${FONT}`;
  g.fillText(album.title, r.x + 68, r.y + 154, 66);
  g.fillStyle = '#6b4a32';
  g.font = `11px ${FONT}`;
  g.fillText(album.artistName, r.x + 10, r.y + 177, 124);
}

/** 黑板 POP：木框 + 墨绿板面 + 粉笔字（竖版 192×256） */
function drawBoard(g, r, text) {
  g.fillStyle = WOOD_DARK;
  g.fillRect(r.x, r.y, r.w, r.h);
  g.fillStyle = '#2e3b36';
  g.fillRect(r.x + 8, r.y + 8, r.w - 16, r.h - 16);
  g.fillStyle = '#f3ead8';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold 34px ${FONT}`;
  g.fillText(text.title, r.x + r.w / 2, r.y + 52);
  g.fillRect(r.x + 36, r.y + 82, r.w - 72, 3);
  g.font = `22px ${FONT}`;
  text.lines.forEach((t, i) => g.fillText(t, r.x + r.w / 2, r.y + 124 + i * 44));
}

/** 暖帘：靛蓝布 + 米白圆纹与音符 + 下摆的米白条（3 幅） */
function drawNoren(g, r, panels) {
  g.fillStyle = hex(COLORS.indigo);
  g.fillRect(r.x, r.y, r.w, r.h);
  const pw = r.w / panels;
  for (let i = 0; i < panels; i++) {
    const cx = r.x + i * pw + pw / 2;
    g.fillStyle = CREAM;
    g.beginPath();
    g.arc(cx, r.y + 52, 34, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = hex(COLORS.indigo);
    g.beginPath();
    g.arc(cx - 7, r.y + 66, 9, 0, Math.PI * 2); // 音符头
    g.fill();
    g.fillRect(cx + 0, r.y + 28, 4, 40); // 符干
    g.beginPath(); // 符尾
    g.moveTo(cx + 4, r.y + 28);
    g.quadraticCurveTo(cx + 24, r.y + 32, cx + 19, r.y + 52);
    g.lineTo(cx + 4, r.y + 42);
    g.fill();
    g.fillStyle = CREAM;
    g.fillRect(r.x + i * pw + 8, r.y + 108, pw - 16, 6);
  }
}

/** 门垫：朱红底 + 米白芯 + 「欢迎光临」 */
function drawMat(g, r) {
  g.fillStyle = hex(COLORS.vermilion);
  g.fillRect(r.x, r.y, r.w, r.h);
  g.fillStyle = CREAM;
  g.fillRect(r.x + 12, r.y + 12, r.w - 24, r.h - 24);
  frame(g, { x: r.x + 18, y: r.y + 18, w: r.w - 36, h: r.h - 36 }, INK, 3);
  g.fillStyle = INK;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold 44px ${FONT}`;
  g.fillText('欢迎光临', r.x + r.w / 2, r.y + r.h / 2 + 2);
}

/**
 * @param {{albums: Array}} catalog
 * @param {number} posterCount 海报张数（与 data/decor.js 的 POSTERS 一致）
 */
export function createDecorAtlas(catalog, posterCount) {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = CREAM;
  g.fillRect(0, 0, S, S);

  // 海报：每 26 张专辑取一张（480 张里均匀铺开），保证 18 张互不相同
  const step = Math.floor(catalog.albums.length / posterCount);
  for (let i = 0; i < posterCount; i++) {
    drawPoster(g, ART_RECT.poster(i), catalog.albums[(i * step + 3) % catalog.albums.length]);
  }
  BOARD_TEXT.forEach((t, i) => drawBoard(g, ART_RECT.board(i), t));
  drawNoren(g, ART_RECT.noren, 3);
  drawMat(g, ART_RECT.mat);
  g.fillStyle = '#ffffff';
  g.fillRect(ART_RECT.white.x, ART_RECT.white.y, ART_RECT.white.w, ART_RECT.white.h);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter; // 上面有矢量中文字，放大用线性采样才不糊成马赛克
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  return {
    texture: tex,
    canvas: c,
    // 发光体的 UV 统一指到纯白块的正中
    whiteUV: [(ART_RECT.white.x + ART_RECT.white.w / 2) / S, 1 - (ART_RECT.white.y + ART_RECT.white.h / 2) / S],
    uv: artUV,
  };
}
