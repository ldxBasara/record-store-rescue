#!/usr/bin/env node
// 唱片背面校验脚本（node tools/check-backs.mjs，v0.3.0）：
//   1) 用正式目录（buildCatalog）生成 480 张 32×32 背面，逐张像素 hash 断言两两不同
//   2) 断言每张背面：不透明、不是纯色、和同一专辑的封面不是同一张图、确定性重画逐字节一致
//   3) 断言 buildBackAtlasData 的格子数、画面拷贝、1px 边距复制、未用格子墨色、UV 公式
//   4) 输出预览 contact sheet 到 tools/out/back-sheet.png（5× 最近邻放大）
// 任何一条不满足即 process.exit(1)。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCatalog } from '../src/data/catalog.js';
import { BACK_SIZE, drawBack, buildBackAtlasData } from '../src/gfx/back-art.js';
import { COVER_SIZE, drawCover } from '../src/gfx/pixel-art.js';
import { writePng } from './lib/png.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(__dirname, 'out');

const S = BACK_SIZE; // 32
const PITCH = 34; // 32 + 四周各 1px 边距
const AS = 1024; // 图集边长
const COLS = Math.floor(AS / PITCH); // 30
const ROWS = COLS;
const INK = [43, 43, 43];

let checkCount = 0;
function assert(cond, msg) {
  checkCount++;
  if (!cond) {
    console.error(`✗ FAIL: ${msg}`);
    process.exit(1);
  }
}

// 64 位级像素 hash（两个独立 32 位混合）
function hashBuf(buf, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < buf.length; i += 4) {
    const v = (buf[i] | (buf[i + 1] << 8) | (buf[i + 2] << 16) | (buf[i + 3] << 24)) >>> 0;
    h = Math.imul(h ^ v, 0x01000193) >>> 0;
    h ^= h >>> 15;
  }
  return h >>> 0;
}
const keyOf = (buf) => hashBuf(buf, 0x811c9dc5).toString(16) + ':' + hashBuf(buf, 0x9e3779b9).toString(16);
function sameBytes(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
function diffPixels(a, b) {
  let n = 0;
  for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++;
  return n;
}

// ===========================================================================
// 1. 生成 480 张背面
// ===========================================================================
const catalog = buildCatalog();
const albums = catalog.albums;
const TOTAL = albums.length;
assert(TOTAL === 480, `专辑数应为 480，实际 ${TOTAL}`);

const buf = new Uint8ClampedArray(S * S * 4);
const coverBuf = new Uint8ClampedArray(COVER_SIZE * COVER_SIZE * 4);
const backs = []; // 每张背面一份拷贝（后面要比对）
const seen = new Map(); // hash key → 专辑 index
let minPairDiff = Infinity;
let minPairWhere = '';

const t0 = performance.now();
for (const album of albums) {
  buf.fill(0);
  drawBack(buf, album);

  // 不透明
  for (let i = 3; i < buf.length; i += 4) assert(buf[i] === 255, `专辑 ${album.id} 的背面有透明像素`);

  // 不是纯色（至少 3 种颜色）
  const colors = new Set();
  for (let i = 0; i < buf.length; i += 4) colors.add((buf[i] << 16) | (buf[i + 1] << 8) | buf[i + 2]);
  assert(colors.size >= 3, `专辑 ${album.id} 的背面只有 ${colors.size} 种颜色`);

  // 和同一专辑的第 1 张封面不是同一张图（正反面必须看得出区别）
  drawCover(coverBuf, album, 0);
  const d = diffPixels(buf, coverBuf);
  assert(d >= 200, `专辑 ${album.id} 的背面和封面太像（只差 ${d} 个像素）`);

  // 唯一性
  const key = keyOf(buf);
  const prev = seen.get(key);
  if (prev !== undefined) {
    assert(!sameBytes(buf, backs[prev]), `专辑 ${album.id} 与专辑 ${albums[prev].id} 的背面完全相同`);
  } else {
    seen.set(key, album.index);
  }
  // 两两差异下限：和前 24 张比一遍（480 张全比 = 11 万次 × 1024 像素，太慢；这里取样足够暴露「几乎一样」）
  for (let k = Math.max(0, album.index - 24); k < album.index; k++) {
    const dd = diffPixels(buf, backs[k]);
    if (dd < minPairDiff) {
      minPairDiff = dd;
      minPairWhere = `#${albums[k].id} vs #${album.id}`;
    }
  }
  backs.push(Uint8ClampedArray.from(buf));
}
const drawMs = performance.now() - t0;
assert(seen.size === TOTAL, `480 张背面应两两不同（实际 ${seen.size} 个不同的 hash key）`);
assert(minPairDiff >= 20, `最接近的两张背面只差 ${minPairDiff} 个像素（${minPairWhere}）`);

// ===========================================================================
// 2. 确定性：重画一遍逐字节一致
// ===========================================================================
let redrawn = 0;
for (const album of albums) {
  buf.fill(0);
  drawBack(buf, album);
  assert(sameBytes(buf, backs[album.index]), `专辑 ${album.id} 的背面重画结果不一致`);
  redrawn++;
}

// ===========================================================================
// 3. 图集
// ===========================================================================
const t1 = performance.now();
const { data, uvOf } = buildBackAtlasData(albums, AS, PITCH);
const atlasMs = performance.now() - t1;

assert(data.length === AS * AS * 4, `图集缓冲长度不对：${data.length}`);
assert(COLS * ROWS >= TOTAL, `图集格子不够：${COLS}×${ROWS} = ${COLS * ROWS} < ${TOTAL}`);

const isInk = (o) => data[o] === INK[0] && data[o + 1] === INK[1] && data[o + 2] === INK[2] && data[o + 3] === 255;

// 每个已用格子：画面在 [ox+1, ox+33)，四周 1px 边距复制画面最外圈像素
for (const album of albums) {
  const cx = album.index % COLS;
  const cy = Math.floor(album.index / COLS);
  const ox = cx * PITCH;
  const oy = cy * PITCH;
  const src = backs[album.index];
  for (let j = 0; j < PITCH; j++) {
    for (let i = 0; i < PITCH; i++) {
      const sy = Math.min(S - 1, Math.max(0, j - 1));
      const sx = Math.min(S - 1, Math.max(0, i - 1));
      const so = (sy * S + sx) * 4;
      const dofs = ((oy + j) * AS + (ox + i)) * 4;
      if (
        data[dofs] !== src[so] ||
        data[dofs + 1] !== src[so + 1] ||
        data[dofs + 2] !== src[so + 2] ||
        data[dofs + 3] !== 255
      ) {
        assert(false, `专辑 ${album.id} 的图集格子 (${i},${j}) 与画面不一致`);
      }
    }
  }
  // UV：左下角 = (ox+1, oy+1+32) 换算成 v 向上
  const [u0, v0] = uvOf(album.index);
  assert(Math.abs(u0 - (ox + 1) / AS) < 1e-9, `专辑 ${album.id} 的 u0 不对`);
  assert(Math.abs(v0 - (1 - (oy + 1 + S) / AS)) < 1e-9, `专辑 ${album.id} 的 v0 不对`);
}

// 未用格子与尾部留边都是不透明墨色
let unusedCells = 0;
for (let r = TOTAL; r < COLS * ROWS; r++) {
  const cx = r % COLS;
  const cy = Math.floor(r / COLS);
  for (let j = 0; j < PITCH; j++) {
    for (let i = 0; i < PITCH; i++) {
      if (!isInk(((cy * PITCH + j) * AS + (cx * PITCH + i)) * 4)) assert(false, `未用格子 ${r} 未填不透明墨色 (${i},${j})`);
    }
  }
  unusedCells++;
}
for (let y = 0; y < AS; y++) {
  for (let x = COLS * PITCH; x < AS; x++) {
    if (!isInk((y * AS + x) * 4)) assert(false, `右侧尾部留边 (${x},${y}) 未填墨色`);
  }
}
for (let y = ROWS * PITCH; y < AS; y++) {
  for (let x = 0; x < AS; x++) {
    if (!isInk((y * AS + x) * 4)) assert(false, `底部尾部留边 (${x},${y}) 未填墨色`);
  }
}
assert(unusedCells === COLS * ROWS - TOTAL, `未用格子数应为 ${COLS * ROWS - TOTAL}，实际 ${unusedCells}`);

// 性能：480 张 + 图集 < 500 ms
assert(drawMs + atlasMs < 500, `背面生成耗时 ${(drawMs + atlasMs).toFixed(1)} ms，超过 500 ms`);

// ===========================================================================
// 4. 预览 contact sheet（12 列 × 4 行 = 48 张，5× 最近邻）
// ===========================================================================
fs.mkdirSync(OUT_DIR, { recursive: true });
const SCALE = 5;
const SHEET_COLS = 12;
const SHEET_ROWS = 4;
const SHEET_N = SHEET_COLS * SHEET_ROWS;
const GAP = 4;
const cell = S * SCALE + GAP;
const W = SHEET_COLS * cell + GAP;
const H = SHEET_ROWS * cell + GAP;
const img = new Uint8Array(W * H * 4);
for (let i = 0; i < img.length; i += 4) {
  img[i] = 74; img[i + 1] = 66; img[i + 2] = 58; img[i + 3] = 255;
}
// 均匀取样 48 张（每 10 张取 1 张），覆盖 5 张 / 10 张两种专辑
for (let k = 0; k < SHEET_N; k++) {
  const album = albums[Math.floor((k * TOTAL) / SHEET_N)];
  const src = backs[album.index];
  const ox = GAP + (k % SHEET_COLS) * cell;
  const oy = GAP + Math.floor(k / SHEET_COLS) * cell;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const o = (y * S + x) * 4;
      for (let dy = 0; dy < SCALE; dy++) {
        let p = ((oy + y * SCALE + dy) * W + (ox + x * SCALE)) * 4;
        for (let dx = 0; dx < SCALE; dx++) {
          img[p] = src[o]; img[p + 1] = src[o + 1]; img[p + 2] = src[o + 2]; img[p + 3] = 255;
          p += 4;
        }
      }
    }
  }
}
const sheetPath = path.join(OUT_DIR, 'back-sheet.png');
writePng(sheetPath, W, H, img);

console.log('✓ 全部断言通过');
console.log(`专辑 ${TOTAL}，背面 ${TOTAL} 张（32×32）`);
console.log(`逐张像素 hash 唯一：${seen.size}/${TOTAL} 张两两不同`);
console.log(`最接近的两张背面相差 ${minPairDiff} 个像素（${minPairWhere}）`);
console.log(`确定性重画比对：${redrawn} 张逐字节一致`);
console.log(`耗时：绘制 ${drawMs.toFixed(1)} ms，构建图集 ${atlasMs.toFixed(1)} ms（< 500 ms）`);
console.log(`图集：${AS}×${AS}，${COLS}×${ROWS} = ${COLS * ROWS} 格，已用 ${TOTAL}，未用墨色 ${unusedCells} 格`);
console.log(`断言次数：${checkCount}`);
console.log(`预览图：${path.relative(process.cwd(), sheetPath)}（${W}×${H}）`);
