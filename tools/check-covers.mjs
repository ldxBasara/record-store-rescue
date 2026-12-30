#!/usr/bin/env node
// 像素封面校验脚本（node tools/check-covers.mjs）：
//   1) 构造 480 个专辑（与正式分配一致：id%3===1 为 10 张，其余 5 张；seed=hash32(id)）
//   2) 生成全部 3200 张 32×32 封面，逐张像素 hash 断言两两不同（hash 撞了再做逐字节比对）
//   3) 断言同专辑调色板相同、任意两张至少 40 个像素不同、无透明像素、编号条布局与对比度
//   4) 断言 drawPixelText 的返回宽度公式，并用 mock canvas 验证与封面编号像素一致
//   5) 断言 buildCoverAtlasData 的格子数、画面拷贝、边距复制、空白格墨色、UV 公式
//   6) 输出预览 contact sheet 到 tools/out/（6× 最近邻放大）并打印统计
// 任何一条不满足即 process.exit(1)。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COVER_SIZE, drawCover, albumPalette, drawPixelText, buildCoverAtlasData, MOTIF_NAMES } from '../src/gfx/pixel-art.js';
import { hash32, mulberry32 } from '../src/util/rng.js';
import { writePng } from './lib/png.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(__dirname, 'out');

const INK = [43, 43, 43];
const CREAM = [243, 233, 216];
const S = COVER_SIZE; // 32
const TOP = 13;

let checkCount = 0;
function assert(cond, msg) {
  checkCount++;
  if (!cond) {
    console.error(`✗ FAIL: ${msg}`);
    process.exit(1);
  }
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const eq3 = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

// —— 颜色对比度（WCAG 相对亮度）——
function srgbToLin(v) {
  const u = v / 255;
  return u <= 0.04045 ? u / 12.92 : Math.pow((u + 0.055) / 1.055, 2.4);
}
function relLum(rgb) {
  return 0.2126 * srgbToLin(rgb[0]) + 0.7152 * srgbToLin(rgb[1]) + 0.0722 * srgbToLin(rgb[2]);
}
function contrast(a, b) {
  const la = relLum(a), lb = relLum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// 封面像素读取（RGBA 缓冲 → [r,g,b]）
function px(buf, x, y) {
  const o = (y * S + x) * 4;
  return [buf[o], buf[o + 1], buf[o + 2]];
}

// 64 位级像素 hash（两个独立 32 位混合）
function hashBuf(buf, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < buf.length; i += 4) {
    const v = (buf[i] | (buf[i + 1] << 8) | (buf[i + 2] << 16) | (buf[i + 3] << 24)) >>> 0;
    h ^= v;
    h = Math.imul(h, 0x01000193);
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d);
    h ^= h >>> 12;
  }
  return h >>> 0;
}

function pixelDiff(a, b) {
  let d = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) d++;
  }
  return d;
}

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

// ===========================================================================
// 1. 构造 480 个专辑（与正式分配一致）
// ===========================================================================
const albums = [];
let first = 0;
for (let id = 1; id <= 480; id++) {
  const size = id % 3 === 1 ? 10 : 5;
  albums.push({ index: id - 1, id, size, seed: hash32(id), first });
  first += size;
}
const TOTAL = first;
assert(albums.length === 480, `专辑数应为 480，实际 ${albums.length}`);
assert(albums.filter((a) => a.size === 10).length === 160, '10 张专辑数应为 160');
assert(albums.filter((a) => a.size === 5).length === 320, '5 张专辑数应为 320');
assert(TOTAL === 3200, `唱片总数应为 3200，实际 ${TOTAL}`);

// ===========================================================================
// 2. 生成 3200 张封面 + 调色板 / 编号条 / 唯一性 / 确定性断言
// ===========================================================================
const covers = new Array(TOTAL);
const palList = new Array(albums.length);
const seen = new Map(); // key -> { r, label }
let minBarContrast = Infinity, minBadgeContrast = Infinity, minBgContrast = Infinity;

const tDraw0 = performance.now();
for (const album of albums) {
  const pal = albumPalette(album);

  // —— 调色板结构 ——
  for (const key of ['bg', 'c1', 'c2', 'c3', 'dk', 'lt', 'bar', 'text']) {
    const c = pal[key];
    assert(Array.isArray(c) && c.length === 3 && c.every((v) => Number.isInteger(v) && v >= 0 && v <= 255),
      `调色板 ${key} 非法 @album #${album.id}`);
  }
  const palAgain = albumPalette(album);
  assert(JSON.stringify(pal) === JSON.stringify(palAgain), `albumPalette 不确定 @album #${album.id}`);
  palList[album.index] = pal;

  // —— bar/text：只能是「墨黑底+米白字」或「米白底+墨黑字」，且与 bg 明暗相反 ——
  const lumBg = relLum(pal.bg), lumBar = relLum(pal.bar);
  const inkOnCream = eq3(pal.bar, INK) && eq3(pal.text, CREAM);
  const creamOnInk = eq3(pal.bar, CREAM) && eq3(pal.text, INK);
  assert(inkOnCream || creamOnInk, `bar/text 不是 墨黑×米白 组合 @album #${album.id}`);
  if (inkOnCream) {
    // 浅底（含偏蓝的浅色底，WCAG 亮度可低到约 0.47）→ 墨黑底 + 米白字
    assert(lumBg > 0.35 && lumBar < lumBg, `浅底专辑的编号条应为墨黑底+米白字 @album #${album.id}`);
  } else {
    // 深底（WCAG 亮度最高约 0.12）→ 米白底 + 墨黑字
    assert(lumBg < 0.25 && lumBar > lumBg, `深底专辑的编号条应为米白底+墨黑字 @album #${album.id}`);
  }
  const crBar = contrast(pal.bar, pal.text);
  assert(crBar >= 7, `编号条对比度不足 (${crBar.toFixed(2)}) @album #${album.id}`);
  minBarContrast = Math.min(minBarContrast, crBar);
  minBgContrast = Math.min(minBgContrast, contrast(pal.bar, pal.bg));

  // —— 序号底牌：dk 底 + lt 字，也必须高对比 ——
  const crBadge = contrast(pal.dk, pal.lt);
  assert(crBadge >= 7, `序号底牌对比度不足 (${crBadge.toFixed(2)}) @album #${album.id}`);
  minBadgeContrast = Math.min(minBadgeContrast, crBadge);
  // 序号底牌文字必须明显亮于底牌，且母题三色互不相同
  assert(relLum(pal.lt) > 0.6 && relLum(pal.dk) < 0.08, `dk/lt 明暗档越界 @album #${album.id}`);
  assert(!eq3(pal.c1, pal.c2) && !eq3(pal.c1, pal.c3) && !eq3(pal.c2, pal.c3), `c1/c2/c3 有重色 @album #${album.id}`);

  // —— 逐张绘制 ——
  for (let k = 0; k < album.size; k++) {
    const r = album.first + k;
    const buf = new Uint8ClampedArray(S * S * 4);
    drawCover(buf, album, k);
    assert(buf.length === S * S * 4, '封面缓冲长度应为 4096');

    // alpha 恒 255
    for (let i = 3; i < buf.length; i += 4) {
      if (buf[i] !== 255) { assert(false, `出现透明像素 (alpha=${buf[i]}) @album #${album.id} k=${k}`); }
    }
    checkCount++; // 每张记一次 alpha 检查通过

    // —— 编号条布局：y=0 与 y=11 全为 bar；y=12 全为 c2；y=1..10 仅 bar/text 且字形落在 3 个 6×10 格内 ——
    for (let x = 0; x < S; x++) {
      assert(eq3(px(buf, x, 0), pal.bar), `编号条第 0 行应为 bar @album #${album.id} k=${k}`);
      assert(eq3(px(buf, x, 11), pal.bar), `编号条第 11 行应留白(bar) @album #${album.id} k=${k}`);
      assert(eq3(px(buf, x, 12), pal.c2), `第 12 行应为 c2 分隔线 @album #${album.id} k=${k}`);
    }
    let textPx = 0;
    for (let y = 1; y <= 10; y++) {
      for (let x = 0; x < S; x++) {
        const c = px(buf, x, y);
        const isText = eq3(c, pal.text);
        assert(isText || eq3(c, pal.bar), `编号条出现第三种颜色 (${x},${y}) @album #${album.id} k=${k}`);
        let inCell = false;
        for (let i = 0; i < 3; i++) if (x >= 5 + i * 8 && x < 5 + i * 8 + 6) inCell = true;
        assert(inCell || !isText, `编号字超出 3 个 6×10 字形格 (${x},${y}) @album #${album.id} k=${k}`);
        if (isText) textPx++;
      }
    }
    // 最少的字形是「777」：每字 7 个像素 × 4（2 倍）= 28，三字 84
    assert(textPx >= 80, `编号字像素过少 (${textPx}) @album #${album.id} k=${k}`);

    // —— 左下角图标底牌（x=1..7, y=24..30，切四角）与右下角序号底牌 ——
    let iconLt = 0;
    for (let y = 24; y <= 30; y++) {
      for (let x = 1; x <= 7; x++) {
        const corner = (x === 1 || x === 7) && (y === 24 || y === 30);
        if (corner) continue;
        const c = px(buf, x, y);
        assert(eq3(c, pal.dk) || eq3(c, pal.lt), `图标底牌出现杂色 (${x},${y}) @album #${album.id} k=${k}`);
        if (eq3(c, pal.lt)) iconLt++;
      }
    }
    assert(iconLt > 0, `小图标为空 @album #${album.id} k=${k}`);
    const serial = `${k + 1}/${album.size}`;
    const sw = serial.length * 3 + (serial.length - 1);
    const bx = 31 - (sw + 2);
    let serialLt = 0;
    for (let y = 24; y <= 30; y++) {
      for (let x = bx; x <= 30; x++) {
        const corner = (x === bx || x === 30) && (y === 24 || y === 30);
        if (corner) continue;
        const c = px(buf, x, y);
        assert(eq3(c, pal.dk) || eq3(c, pal.lt), `序号底牌出现杂色 (${x},${y}) @album #${album.id} k=${k}`);
        if (eq3(c, pal.lt)) serialLt++;
      }
    }
    assert(serialLt > 10, `序号文字像素过少 (${serialLt}) @album #${album.id} k=${k}`);
    assert(bx >= 9, `序号底牌与图标底牌重叠 @album #${album.id} k=${k}`);

    // —— 像素 hash 唯一性（两两不同）——
    const key = hashBuf(buf, 0x811c9dc5).toString(16) + ':' + hashBuf(buf, 0x9e3779b9).toString(16);
    if (seen.has(key)) {
      const prev = seen.get(key);
      assert(!sameBytes(buf, covers[prev.r]), `封面像素完全相同: album #${album.id} k=${k} 与 ${prev.label}`);
    } else {
      seen.set(key, { r, label: `album #${album.id} k=${k}` });
    }
    covers[r] = buf;
  }
}
const drawMs = performance.now() - tDraw0;
assert(seen.size === TOTAL, `hash 表应覆盖 3200 张（实际 ${seen.size} 个不同的 hash key）`);

// —— 确定性：抽取约 1/7 唱片重画并逐字节比对 ——
let redrawn = 0;
for (let r = 0; r < TOTAL; r += 7) {
  // 找所属专辑
  let lo = 0, hi = albums.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (albums[mid].first <= r) lo = mid; else hi = mid - 1; }
  const album = albums[lo];
  const k = r - album.first;
  const again = new Uint8ClampedArray(S * S * 4);
  drawCover(again, album, k);
  assert(sameBytes(again, covers[r]), `同一 (album, k) 两次绘制不一致 @album #${album.id} k=${k}`);
  redrawn++;
}

// ===========================================================================
// 3. 同专辑内两两像素差 ≥ 40
// ===========================================================================
let minPairDiff = Infinity, minPairWhere = '';
let pairCount = 0;
for (const album of albums) {
  for (let a = 0; a < album.size; a++) {
    for (let b = a + 1; b < album.size; b++) {
      const d = pixelDiff(covers[album.first + a], covers[album.first + b]);
      pairCount++;
      if (d < minPairDiff) {
        minPairDiff = d;
        minPairWhere = `album #${album.id} (${album.size} 张) k=${a} vs k=${b}`;
      }
      assert(d >= 40, `同专辑两张差异不足 40 像素 (${d}) @album #${album.id} k=${a} vs ${b}`);
    }
  }
}

// ===========================================================================
// 4. drawPixelText：返回宽度公式 + 与封面编号像素一致（mock canvas）
// ===========================================================================
function makeMockCtx() {
  return {
    fillStyle: '',
    rects: [],
    fillRect(x, y, w, h) { this.rects.push([x, y, w, h, this.fillStyle]); },
  };
}
{
  const cases = [
    ['#001', 1, 1, 2], ['#480', 1, 1, 2], ['3/10', 10, 20, 1], ['10/10', 0, 0, 1],
    ['1/5', 4, 4, 3], ['#123', 7, 9, 5], [' ', 2, 2, 2], ['0', 0, 0, 1], ['9/9', 5, 6, 4],
  ];
  // 字宽：数字 / 斜杠 / 空格 3 列，# 号 5 列；字间距 1 列
  const gw = (ch) => (ch === '#' ? 5 : 3);
  for (const [text, x, y, scale] of cases) {
    const ctx = makeMockCtx();
    const ret = drawPixelText(ctx, text, x, y, scale, '#abcdef');
    let units = text.length - 1;
    for (const ch of text) units += gw(ch);
    const expectW = units * scale;
    assert(ret === x + expectW, `drawPixelText('${text}', scale=${scale}) 返回 ${ret}，期望 ${x + expectW}`);
    assert(ctx.fillStyle === '#abcdef', 'drawPixelText 应把 fillStyle 设为 color');
    assert(ctx.rects.length > 0 || text === ' ', `drawPixelText('${text}') 应画出像素`);
    for (const [rx, ry, rw, rh] of ctx.rects) {
      assert(rw === scale && rh === scale, `drawPixelText 每像素应为 scale×scale 方块 (${rw}×${rh})`);
      assert(rx >= x && rx + rw <= x + expectW, `drawPixelText 像素超出宽度范围 (${rx})`);
      assert(ry >= y && ry + rh <= y + 5 * scale, `drawPixelText 像素超出高度范围 (${ry})`);
      assert(rx % scale === 0 || (rx - x) % scale === 0, '像素 x 应对齐 scale 网格');
    }
  }
  assert(drawPixelText(makeMockCtx(), '', 10, 10, 2, '#000') === 10, "drawPixelText('') 应返回 x");

  // 与封面编号逐像素比对：把 '123' 用 mock ctx 画出来，应精确复现专辑 #123 封面顶部编号条的文字像素
  const album = albums[122];
  assert(album.id === 123, 'albums[122].id 应为 123');
  const pal = palList[album.index];
  const ctx = makeMockCtx();
  const ret = drawPixelText(ctx, '123', 5, 1, 2, pal.text);
  assert(ret === 27, `'123' 在 scale=2、x=5 下右边界应为 27（实际 ${ret}）`);
  const drawn = new Set();
  for (const [rx, ry, rw, rh] of ctx.rects) {
    for (let yy = ry; yy < ry + rh; yy++) for (let xx = rx; xx < rx + rw; xx++) drawn.add(yy * S + xx);
  }
  const buf = covers[album.first];
  for (let y = 0; y < TOP; y++) {
    for (let x = 0; x < S; x++) {
      const isText = eq3(px(buf, x, y), pal.text);
      assert(isText === drawn.has(y * S + x), `drawPixelText 与封面编号字形不一致 (${x},${y}) @album #123`);
    }
  }
}

// ===========================================================================
// 5. 图集：buildCoverAtlasData
// ===========================================================================
const AS = 2048, PITCH = 34, COLS = 60, ROWS = 60; // floor(2048/34)=60 列，60×60=3600 格
const tAtlas0 = performance.now();
const atlas = buildCoverAtlasData(albums);
const atlasMs = performance.now() - tAtlas0;
const { data, uvOf } = atlas;

assert(data instanceof Uint8Array, 'atlas.data 应为 Uint8Array');
assert(data.length === AS * AS * 4, `atlas 数据长度应为 ${AS * AS * 4}，实际 ${data.length}`);
assert(typeof uvOf === 'function', 'atlas.uvOf 应为函数');
assert(COLS * ROWS >= TOTAL, `图集格数 ${COLS * ROWS} 应 ≥ 3200`);

// —— UV 公式（全部 3200 张）——
for (let r = 0; r < TOTAL; r++) {
  const cx = r % COLS, cy = Math.floor(r / COLS);
  const expU = (cx * PITCH + 1) / AS;
  const expV = 1 - (cy * PITCH + 33) / AS;
  const [u, v] = uvOf(r);
  assert(Math.abs(u - expU) < 1e-12 && Math.abs(v - expV) < 1e-12,
    `uvOf(${r}) = [${u}, ${v}]，期望 [${expU}, ${expV}]`);
}
const uv0 = uvOf(0), uv59 = uvOf(59), uv60 = uvOf(60), uvLast = uvOf(3199);

// —— 画面拷贝 + 四周 1px 边距复制（全部 3200 格、整格 34×34 逐像素比对）——
for (let r = 0; r < TOTAL; r++) {
  const cx = r % COLS, cy = Math.floor(r / COLS);
  const ox = cx * PITCH, oy = cy * PITCH;
  const cv = covers[r];
  for (let j = 0; j < PITCH; j++) {
    const sy = clamp(j - 1, 0, S - 1);
    const dy = oy + j;
    for (let i = 0; i < PITCH; i++) {
      const sx = clamp(i - 1, 0, S - 1);
      const dx = ox + i;
      const so = (sy * S + sx) * 4;
      const ao = (dy * AS + dx) * 4;
      if (data[ao] !== cv[so] || data[ao + 1] !== cv[so + 1] || data[ao + 2] !== cv[so + 2] || data[ao + 3] !== 255) {
        assert(false, `atlas 第 ${r} 格像素 (${i},${j}) 与封面不一致（画面或边距复制错误）`);
      }
    }
  }
  checkCount++;
}
// 额外显式断言：边距确实等于最外圈像素（四边 + 四角）
for (const r of [0, 59, 60, 1234, 3199]) {
  const cx = r % COLS, cy = Math.floor(r / COLS);
  const ox = cx * PITCH, oy = cy * PITCH;
  const at = (x, y) => { const o = (y * AS + x) * 4; return [data[o], data[o + 1], data[o + 2], data[o + 3]]; };
  const cv = covers[r];
  const cp = (x, y) => { const o = (y * S + x) * 4; return [cv[o], cv[o + 1], cv[o + 2], cv[o + 3]]; };
  for (let t = 0; t < S; t++) {
    assert(at(ox, oy + 1 + t).every((v, i) => v === cp(0, t)[i]), `左边距复制错误 r=${r}`);
    assert(at(ox + 33, oy + 1 + t).every((v, i) => v === cp(31, t)[i]), `右边距复制错误 r=${r}`);
    assert(at(ox + 1 + t, oy).every((v, i) => v === cp(t, 0)[i]), `上边距复制错误 r=${r}`);
    assert(at(ox + 1 + t, oy + 33).every((v, i) => v === cp(t, 31)[i]), `下边距复制错误 r=${r}`);
  }
  assert(at(ox, oy).every((v, i) => v === cp(0, 0)[i]), `左上角边距复制错误 r=${r}`);
  assert(at(ox + 33, oy).every((v, i) => v === cp(31, 0)[i]), `右上角边距复制错误 r=${r}`);
  assert(at(ox, oy + 33).every((v, i) => v === cp(0, 31)[i]), `左下角边距复制错误 r=${r}`);
  assert(at(ox + 33, oy + 33).every((v, i) => v === cp(31, 31)[i]), `右下角边距复制错误 r=${r}`);
}

// —— 未用格子（3200..3599）+ 尾部 8px 留边全部为不透明墨色 #2B2B2B ——
const isInk = (o) => data[o] === INK[0] && data[o + 1] === INK[1] && data[o + 2] === INK[2] && data[o + 3] === 255;
let unusedCells = 0;
for (let r = TOTAL; r < COLS * ROWS; r++) {
  const cx = r % COLS, cy = Math.floor(r / COLS);
  for (let j = 0; j < PITCH; j++) {
    for (let i = 0; i < PITCH; i++) {
      const o = ((cy * PITCH + j) * AS + (cx * PITCH + i)) * 4;
      if (!isInk(o)) assert(false, `未用格子 ${r} 未填不透明墨色 (${i},${j})`);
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

// —— 性能断言：3200 张绘制 + 图集 < 1.5 秒 ——
const genMs = drawMs + atlasMs;
assert(genMs < 1500, `3200 张封面 + 图集生成耗时 ${genMs.toFixed(1)}ms，超过 1500ms`);

// ===========================================================================
// 6. 统计
// ===========================================================================
const motifAlbums = new Array(MOTIF_NAMES.length).fill(0);
const motifCovers = new Array(MOTIF_NAMES.length).fill(0);
const firstOfMotif = new Array(MOTIF_NAMES.length).fill(-1);
for (const album of albums) {
  const m = hash32(album.seed, 0x6d6f74) % MOTIF_NAMES.length;
  motifAlbums[m]++;
  motifCovers[m] += album.size;
  if (firstOfMotif[m] === -1) firstOfMotif[m] = album.index;
}
const palSigs = new Set(palList.map((p) => JSON.stringify(p)));
const darkBgAlbums = palList.filter((p) => eq3(p.bar, CREAM)).length;

console.log('✓ 全部断言通过');
console.log(`专辑 480（160×10 + 320×5），唱片 ${TOTAL} 张`);
console.log(`逐张像素 hash 唯一：${seen.size}/${TOTAL} 张两两不同`);
console.log(`同专辑两两比较 ${pairCount} 对，最少差异像素 = ${minPairDiff}（${minPairWhere}）`);
console.log(`确定性重画比对：${redrawn} 张逐字节一致`);
console.log(`调色板：${palSigs.size}/480 个互不相同；深底 ${darkBgAlbums} / 浅底 ${480 - darkBgAlbums}`);
console.log(`对比度最小值：编号条 bar/text = ${minBarContrast.toFixed(2)}，序号底牌 dk/lt = ${minBadgeContrast.toFixed(2)}，bar 对 bg = ${minBgContrast.toFixed(2)}`);
console.log(`耗时：绘制 3200 张 ${drawMs.toFixed(1)} ms，构建图集 ${atlasMs.toFixed(1)} ms，合计 ${genMs.toFixed(1)} ms（< 1500 ms）`);
console.log(`图集：${AS}×${AS} = ${data.length} 字节 (${(data.length / 1048576).toFixed(2)} MiB)，${COLS}×${ROWS} = ${COLS * ROWS} 格，已用 ${TOTAL}，未用墨色 ${unusedCells} 格`);
console.log(`uvOf(0) = [${uv0.join(', ')}]  uvOf(59) = [${uv59.join(', ')}]`);
console.log(`uvOf(60) = [${uv60.join(', ')}]  uvOf(3199) = [${uvLast.join(', ')}]`);
console.log('母题分布（专辑数 / 唱片数）：');
for (let m = 0; m < MOTIF_NAMES.length; m++) {
  console.log(`  ${String(m + 1).padStart(2)}. ${MOTIF_NAMES[m].padEnd(10)} ${String(motifAlbums[m]).padStart(3)} 专辑 / ${String(motifCovers[m]).padStart(4)} 张`);
}

// ===========================================================================
// 7. 预览 contact sheet（32×32 放大 6 倍，最近邻）到 tools/out/
// ===========================================================================
fs.mkdirSync(OUT_DIR, { recursive: true });
const SHEET_BG = [74, 66, 58]; // 中性暖灰底，深浅封面都能看清边界

function newSheet(w, h, bg) {
  const img = new Uint8Array(w * h * 4);
  for (let i = 0; i < img.length; i += 4) {
    img[i] = bg[0]; img[i + 1] = bg[1]; img[i + 2] = bg[2]; img[i + 3] = 255;
  }
  return img;
}
// 最近邻放大 blit：把 32×32 封面按 scale 放大贴到 (ox, oy)
function blit(img, imgW, buf, ox, oy, scale) {
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const o = (y * S + x) * 4;
      const r = buf[o], g = buf[o + 1], b = buf[o + 2];
      for (let dy = 0; dy < scale; dy++) {
        let p = ((oy + y * scale + dy) * imgW + (ox + x * scale)) * 4;
        for (let dx = 0; dx < scale; dx++) {
          img[p] = r; img[p + 1] = g; img[p + 2] = b; img[p + 3] = 255;
          p += 4;
        }
      }
    }
  }
}
const outFiles = [];
function saveSheet(name, w, h, img) {
  const p = path.join(OUT_DIR, name);
  const bytes = writePng(p, w, h, img);
  outFiles.push(`${name} (${w}×${h}, ${(bytes / 1024).toFixed(0)} KB)`);
}

// —— A. 24 个专辑各 5 张（前 24 个专辑，各取 k=0..4；每行 2 个专辑）——
{
  const scale = 6, cell = S * scale, inner = 8, groupGap = 36, rowGap = 22, pad = 24;
  const perRow = 2, rowCount = 12, groups = 24;
  const groupW = 5 * cell + 4 * inner;
  const width = pad * 2 + perRow * groupW + (perRow - 1) * groupGap;
  const height = pad * 2 + rowCount * cell + (rowCount - 1) * rowGap;
  const img = newSheet(width, height, SHEET_BG);
  for (let gi = 0; gi < groups; gi++) {
    const album = albums[gi];
    const gx = pad + (gi % perRow) * (groupW + groupGap);
    const gy = pad + Math.floor(gi / perRow) * (cell + rowGap);
    for (let k = 0; k < 5; k++) blit(img, width, covers[album.first + k], gx + k * (cell + inner), gy, scale);
  }
  saveSheet('contact-sheet-24albums.png', width, height, img);
}

// —— B. 随机 200 张（确定性抽样，16 列 × 13 行）——
{
  const scale = 6, cell = S * scale, gap = 6, pad = 16, colsN = 16, rowsN = 13;
  const width = pad * 2 + colsN * cell + (colsN - 1) * gap;
  const height = pad * 2 + rowsN * cell + (rowsN - 1) * gap;
  const img = newSheet(width, height, SHEET_BG);
  const rng = mulberry32(20261228);
  const pool = Array.from({ length: TOTAL }, (_, i) => i);
  for (let i = 0; i < 200; i++) {
    const j = i + Math.floor(rng() * (TOTAL - i));
    const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
  }
  for (let i = 0; i < 200; i++) {
    const c = i % colsN, r = Math.floor(i / colsN);
    blit(img, width, covers[pool[i]], pad + c * (cell + gap), pad + r * (cell + gap), scale);
  }
  saveSheet('contact-sheet-random200.png', width, height, img);
}

// —— C. 10 张专辑全 10 张（检查 n/10 序号与同专辑变化）——
{
  const tens = albums.filter((a) => a.size === 10).slice(0, 8);
  const scale = 6, cell = S * scale, gap = 8, pad = 18, colsN = 10;
  const width = pad * 2 + colsN * cell + (colsN - 1) * gap;
  const height = pad * 2 + tens.length * cell + (tens.length - 1) * gap;
  const img = newSheet(width, height, SHEET_BG);
  tens.forEach((album, row) => {
    for (let k = 0; k < 10; k++) {
      blit(img, width, covers[album.first + k], pad + k * (cell + gap), pad + row * (cell + gap), scale);
    }
  });
  saveSheet('contact-sheet-10pack.png', width, height, img);
}

// —— D. 18 个母题各 5 张（每个母题取首个出现的专辑，k=0..4；每行 2 个母题）——
{
  const scale = 6, cell = S * scale, inner = 6, groupGap = 30, rowGap = 14, pad = 18;
  const perRow = 2;
  const rowCount = Math.ceil(MOTIF_NAMES.length / perRow);
  const groupW = 5 * cell + 4 * inner;
  const width = pad * 2 + perRow * groupW + (perRow - 1) * groupGap;
  const height = pad * 2 + rowCount * cell + (rowCount - 1) * rowGap;
  const img = newSheet(width, height, SHEET_BG);
  for (let m = 0; m < MOTIF_NAMES.length; m++) {
    const album = albums[firstOfMotif[m]];
    const gx = pad + (m % perRow) * (groupW + groupGap);
    const gy = pad + Math.floor(m / perRow) * (cell + rowGap);
    for (let k = 0; k < 5; k++) blit(img, width, covers[album.first + k], gx + k * (cell + inner), gy, scale);
  }
  saveSheet('contact-sheet-motifs.png', width, height, img);
}

// —— E. 特写：18 个母题各 1 张，10 倍放大（看编号、序号、图标与母题细节）——
{
  const colsN = 4, rowsN = Math.ceil(MOTIF_NAMES.length / colsN);
  const scale = 10, cell = S * scale, gap = 14, pad = 16;
  const width = pad * 2 + colsN * cell + (colsN - 1) * gap;
  const height = pad * 2 + rowsN * cell + (rowsN - 1) * gap;
  const img = newSheet(width, height, SHEET_BG);
  const picks = [];
  for (let m = 0; m < MOTIF_NAMES.length; m++) {
    const album = albums[firstOfMotif[m]];
    picks.push({ album, k: Math.min(1, album.size - 1) });
  }
  picks.forEach(({ album, k }, i) => {
    const c = i % colsN, r = Math.floor(i / colsN);
    blit(img, width, covers[album.first + k], pad + c * (cell + gap), pad + r * (cell + gap), scale);
  });
  saveSheet('contact-sheet-zoom.png', width, height, img);
  console.log('特写样张（10×，按母题顺序）：' + picks.map(({ album, k }) => `#${album.id}[${k + 1}/${album.size}]`).join(' '));
}

console.log('预览图（tools/out/）：');
for (const f of outFiles) console.log('  - ' + f);
console.log(`断言次数：${checkCount}`);
