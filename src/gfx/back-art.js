// 唱片背面的像素画（v0.3.0，纯 JS，无 canvas / DOM 依赖，Node 与浏览器通用）。
// 背面按专辑出图：480 张两两不同，同一专辑的唱片共用一张背面（和真实唱片一样）。
//
// 一张背面 = 32×32 逻辑像素，行 0 在最上面：
//   y=0        顶部色线（c2）
//   y=2..6     左侧专辑编号（3×5 字体）、右侧主色色块（c1）
//   y=8        分隔线（dk）
//   y=10..18   曲目列表：5 首一列、10 首两列；每行一个 c2 小方点 + 一段长短不一的「文字」
//   y=21       分隔线（dk）
//   y=22..29   左：厂牌圆标（c3）；中：两行小字；右：条码（宽窄不一的竖条）
//   y=31       底部色线（c2）
// 颜色全部取自该专辑的调色板（与封面同一套），所以同一专辑的正反面看起来是一套的。

import { mulberry32, hash32 } from '../util/rng.js';
import { albumPalette, drawSmallText } from './pixel-art.js';

export const BACK_SIZE = 32;
const W = 32;
const INK = [43, 43, 43];

function setPx(buf, x, y, rgb) {
  if (x < 0 || x >= W || y < 0 || y >= BACK_SIZE) return;
  const o = (y * W + x) * 4;
  buf[o] = rgb[0];
  buf[o + 1] = rgb[1];
  buf[o + 2] = rgb[2];
  buf[o + 3] = 255;
}

function rect(buf, x0, y0, w, h, rgb) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) setPx(buf, x, y, rgb);
}

/** 一行「文字」：2~4 段、每段 2~6 px，段间空 1 px；不会越过 maxX */
function textRun(buf, x, y, maxX, rnd, rgb) {
  const words = 2 + Math.floor(rnd() * 3);
  for (let w = 0; w < words && x < maxX; w++) {
    const len = Math.min(maxX - x, 2 + Math.floor(rnd() * 5));
    for (let k = 0; k < len; k++) setPx(buf, x + k, y, rgb);
    x += len + 1;
  }
}

/**
 * 把一张背面画进 buf。
 * @param {Uint8ClampedArray} buf 长度 32*32*4，RGBA，行优先，y=0 是最上面一行；写满全部像素，alpha 恒 255
 * @param {{index:number,id:number,size:number,seed:number}} album
 */
export function drawBack(buf, album) {
  const pal = albumPalette(album);
  const rnd = mulberry32(hash32(album.seed >>> 0, 0x6261636b)); // "back"

  rect(buf, 0, 0, W, BACK_SIZE, pal.lt); // 纸面
  for (let x = 0; x < W; x++) {
    setPx(buf, x, 0, pal.c2);
    setPx(buf, x, 31, pal.c2);
  }

  // 头部：专辑编号 + 主色色块
  drawSmallText(buf, String(album.id).padStart(3, '0'), 2, 2, pal.dk);
  rect(buf, 23, 2, 7, 5, pal.c1);
  for (let x = 1; x <= 30; x++) {
    setPx(buf, x, 8, pal.dk);
    setPx(buf, x, 21, pal.dk);
  }

  // 曲目列表
  const cols = album.size > 5 ? [2, 17] : [2];
  const perCol = Math.ceil(album.size / cols.length);
  for (let i = 0; i < album.size; i++) {
    const cx = cols[Math.floor(i / perCol)];
    const y = 10 + (i % perCol) * 2;
    setPx(buf, cx, y, pal.c2);
    textRun(buf, cx + 2, y, cx + 12, rnd, pal.dk);
  }

  // 底部：厂牌圆标 + 两行小字 + 条码
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      if (dx * dx + dy * dy <= 10) setPx(buf, 5 + dx, 25 + dy, pal.c3);
    }
  }
  setPx(buf, 5, 25, pal.dk);
  textRun(buf, 10, 23, 17, rnd, pal.dk);
  textRun(buf, 10, 26, 17, rnd, pal.dk);
  let bx = 18;
  let bar = true; // 第一条一定是黑条，条码不会空着
  while (bx < 30) {
    const bw = 1 + (rnd() < 0.35 ? 1 : 0);
    if (bar) rect(buf, bx, 22, Math.min(bw, 30 - bx), 8, pal.dk);
    bx += bw;
    bar = rnd() < 0.55;
  }
}

/**
 * 生成背面图集缓冲。
 * @param {Array} albums 长度 480，元素含 {index,id,size,seed}
 * @param {number} [atlasSize=1024]
 * @param {number} [pitch=34] 32 + 四周各 1px 边距
 * @returns {{data: Uint8Array, uvOf: (albumIndex:number)=>[number,number]}}
 */
export function buildBackAtlasData(albums, atlasSize = 1024, pitch = 34) {
  const data = new Uint8Array(atlasSize * atlasSize * 4);
  // 整张图集先填不透明墨色 #2B2B2B（未用格子与尾部留边自然都是墨色）
  for (let i = 0; i < data.length; i += 4) {
    data[i] = INK[0];
    data[i + 1] = INK[1];
    data[i + 2] = INK[2];
    data[i + 3] = 255;
  }
  const cols = Math.max(1, Math.floor(atlasSize / pitch)); // 1024/34 → 30 列
  const back = new Uint8ClampedArray(BACK_SIZE * BACK_SIZE * 4);
  for (const album of albums) {
    const cx = album.index % cols;
    const cy = Math.floor(album.index / cols);
    const ox = cx * pitch;
    const oy = cy * pitch;
    drawBack(back, album);
    // 写入 pitch×pitch 格子：画面在 [ox+1, ox+33)，四周 1px 边距复制画面最外圈像素
    for (let j = 0; j < pitch; j++) {
      const dy = oy + j;
      if (dy >= atlasSize) break;
      const sy = Math.min(BACK_SIZE - 1, Math.max(0, j - 1));
      for (let i = 0; i < pitch; i++) {
        const dx = ox + i;
        if (dx >= atlasSize) break;
        const sx = Math.min(BACK_SIZE - 1, Math.max(0, i - 1));
        const so = (sy * BACK_SIZE + sx) * 4;
        const dofs = (dy * atlasSize + dx) * 4;
        data[dofs] = back[so];
        data[dofs + 1] = back[so + 1];
        data[dofs + 2] = back[so + 2];
        data[dofs + 3] = back[so + 3];
      }
    }
  }
  const uvOf = (albumIndex) => {
    const cx = albumIndex % cols;
    const cy = Math.floor(albumIndex / cols);
    return [(cx * pitch + 1) / atlasSize, 1 - (cy * pitch + 1 + BACK_SIZE) / atlasSize];
  };
  return { data, uvOf };
}
