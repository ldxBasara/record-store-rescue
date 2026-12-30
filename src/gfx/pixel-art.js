// 震后唱片店 · 像素封面生成（纯 JS，无 canvas / DOM 依赖，Node 与浏览器通用）。
//
// 一张封面 = 32×32 逻辑像素：
//   · y=0..12  顶部编号条（bar 底色 + 2 倍放大的 3 位专辑编号「123」+ y=11 留白 + y=12 的 c2 分隔线）
//   · y=13..31 母题画面（18 种母题 × 4 个构图变体 × 4 种抖动图案 × 3 种颜色轮换 × 左右镜像）
//   · 画面左下角：7×7 墨色圆角小底牌 + 5×5 小图标
//   · 画面右下角：墨色圆角小底牌 + 序号（如 3/10、3/5），3×5 字体 1 倍
//
// 同一专辑：调色板、母题、构图基参数完全相同；各张唱片只在序号、构图变体、抖动图案、
// 颜色角色轮换、镜像与小图标上不同 —— 风格相似但不完全一致。
// 所有随机都来自自写 PRNG（src/util/rng.js），同一 (album, k) 永远画出同一张图。

import { mulberry32, hash32, shuffle } from '../util/rng.js';

export const COVER_SIZE = 32;

const W = 32;   // 画面区宽
const H = 19;   // 画面区高（y=13..31）
const TOP = 13; // 顶部编号条 + 分隔线占的行数

// 主色板里的两个极端色，用于编号条与编号字
const INK = [43, 43, 43];       // #2B2B2B 墨黑
const CREAM = [243, 233, 216];  // #F3E9D8 米白

// ---------------------------------------------------------------------------
// 像素字体（唯一真源：封面编号、序号、drawPixelText 都读这一份）
// 每字 5 行，数字 / 斜杠 3 列、# 号 5 列；'#' 为笔画。
// ---------------------------------------------------------------------------
const FONT = {
  '0': ['###', '#.#', '#.#', '#.#', '###'],
  '1': ['.#.', '##.', '.#.', '.#.', '###'],
  '2': ['###', '..#', '###', '#..', '###'],
  '3': ['###', '..#', '###', '..#', '###'],
  '4': ['#.#', '#.#', '###', '..#', '..#'],
  '5': ['###', '#..', '###', '..#', '###'],
  '6': ['###', '#..', '###', '#.#', '###'],
  '7': ['###', '..#', '.#.', '.#.', '.#.'],
  '8': ['###', '#.#', '###', '#.#', '###'],
  '9': ['###', '#.#', '###', '..#', '###'],
  '#': ['.#.#.', '#####', '.#.#.', '#####', '.#.#.'], // 5 列宽：3 列宽的 # 在 3×5 网格里读起来像 H
  '/': ['..#', '..#', '.#.', '#..', '#..'],
  ' ': ['...', '...', '...', '...', '...'],
};
const BLANK_GLYPH = FONT[' '];

/**
 * 用同一套像素字体把 text 画到 2D canvas 上下文上（每个“像素”画成 scale×scale 的方块）。
 * 支持字符：0-9、#、/、空格；字间距固定为 1 个像素单位。数字 / 斜杠 3 列宽，# 号 5 列宽。
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} x 左上角 x
 * @param {number} y 左上角 y
 * @param {number} scale 每个像素的边长（整数，≥1）
 * @param {string} color CSS 颜色
 * @returns {number} 画完后的右边界 x（= x + (各字宽之和 + (字符数-1)×1) × scale）
 */
export function drawPixelText(ctx, text, x, y, scale, color) {
  const s = Math.max(1, Math.floor(scale) || 1);
  ctx.fillStyle = color;
  let cx = x;
  for (let i = 0; i < text.length; i++) {
    const g = FONT[text[i]] || BLANK_GLYPH;
    const gw = g[0].length;
    for (let row = 0; row < 5; row++) {
      const line = g[row];
      for (let col = 0; col < gw; col++) {
        if (line[col] === '#') ctx.fillRect(cx + col * s, y + row * s, s, s);
      }
    }
    cx += (gw + 1) * s; // 字宽 + 1 个像素的字间距
  }
  return text.length > 0 ? cx - s : x;
}

// ---------------------------------------------------------------------------
// 调色板：固定色相环（24 档 × 15°）+ 量化饱和度 / 明度档，每专辑 6 个角色色
// ---------------------------------------------------------------------------
const HUE_STEPS = 24;

function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0, g = 0, b = 0;
  if (hp < 1) { r = c; g = x; }
  else if (hp < 2) { r = x; g = c; }
  else if (hp < 3) { g = c; b = x; }
  else if (hp < 4) { g = x; b = c; }
  else if (hp < 5) { r = x; b = c; }
  else { r = c; b = x; }
  const m = l - c / 2;
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

// 配色方案：母题三色的色相偏移（单位：15° 一档）
const SCHEMES = [
  [0, 2, -2],   // 邻近色
  [0, 12, 1],   // 互补色
  [0, 8, 16],   // 三色组
  [0, 10, 14],  // 分裂互补
];

/**
 * 专辑级调色板：同一专辑的所有唱片完全相同。
 * 返回 {bg,c1,c2,c3,dk,lt,bar,text}，每个值是 [r,g,b]（0..255 整数）。
 */
export function albumPalette(album) {
  const seed = album.seed >>> 0;
  const r = mulberry32(hash32(seed, 0x70616c)); // "pal"
  const hi = Math.floor(r() * HUE_STEPS);
  const scheme = SCHEMES[Math.floor(r() * SCHEMES.length)];
  const darkBg = r() < 0.5;
  const bgHue = (hi + (Math.floor(r() * 3) - 1) * 2 + HUE_STEPS) % HUE_STEPS;
  const bgSat = [0.30, 0.44, 0.58][Math.floor(r() * 3)];
  const bgL = darkBg ? [0.16, 0.20, 0.24][Math.floor(r() * 3)] : [0.82, 0.86, 0.90][Math.floor(r() * 3)];
  const bg = hslToRgb(bgHue * 15, bgSat, bgL);

  const satBucket = darkBg ? [0.52, 0.66, 0.80, 0.92] : [0.60, 0.72, 0.84, 0.94];
  const s1 = satBucket[Math.floor(r() * 4)];
  const s2 = satBucket[Math.floor(r() * 4)];
  const s3 = satBucket[Math.floor(r() * 4)];
  // 明度档：深底取亮色、浅底取深色，保证母题与背景有足够明暗差（浅底不选过浅的色）
  const LIGHT = darkBg ? [0.46, 0.56, 0.66, 0.76, 0.86] : [0.24, 0.32, 0.40, 0.48];
  let li1, li2, li3;
  if (darkBg) {
    li1 = 2 + Math.floor(r() * 2); // 0.66 / 0.76
    li2 = Math.floor(r() * 3);     // 0.46 / 0.56 / 0.66
    li3 = 3 + Math.floor(r() * 2); // 0.76 / 0.86
  } else {
    li1 = 2 + Math.floor(r() * 2); // 0.40 / 0.48
    li2 = 1 + Math.floor(r() * 2); // 0.32 / 0.40
    li3 = Math.floor(r() * 2);     // 0.24 / 0.32
  }
  const hueOf = (k) => (((hi + k) % HUE_STEPS + HUE_STEPS) % HUE_STEPS) * 15;
  const c1 = hslToRgb(hueOf(scheme[0]), s1, LIGHT[li1]);
  const c2 = hslToRgb(hueOf(scheme[1]), s2, LIGHT[li2]);
  const c3 = hslToRgb(hueOf(scheme[2]), s3, LIGHT[li3]);

  // 深 / 浅中性色：带一点主色相的色调；亮度差足够大，序号底牌恒清晰
  const tint = (hi * 15 + 30) % 360;
  const dk = hslToRgb(tint, 0.28, 0.13);
  const lt = hslToRgb(tint, 0.25, 0.93);

  // 编号条：与背景明暗相反的「墨黑底 + 米白字」或「米白底 + 墨黑字」
  const bar = darkBg ? CREAM.slice() : INK.slice();
  const text = darkBg ? INK.slice() : CREAM.slice();
  return { bg, c1, c2, c3, dk, lt, bar, text };
}

// ---------------------------------------------------------------------------
// 有序抖动（4 种图案变体）与混色小工具
// ---------------------------------------------------------------------------
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]; // 行优先 4×4 Bayer

function ditherVal(dv, x, y) {
  switch (dv & 3) {
    case 0: return (BAYER4[((y & 3) << 2) | (x & 3)] + 0.5) / 16;
    case 1: return (BAYER4[(((y + 2) & 3) << 2) | ((x + 2) & 3)] + 0.5) / 16;
    case 2: return (BAYER4[((x & 3) << 2) | (y & 3)] + 0.5) / 16;
    default: return (BAYER4[(((x + y) & 3) << 2) | ((y - x) & 3)] + 0.5) / 16;
  }
}

// 在两色（调色板索引 a/b）之间按有序抖动取一色：t=0 全 a，t=1 全 b
function mix(a, b, t, dv, x, y) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  return t > ditherVal(dv, x, y) ? b : a;
}

// 多段抖动渐变：stops 为调色板索引数组，t∈[0,1] 在 stops 间平滑抖动过渡
function ramp(stops, t, dv, x, y) {
  const tt = t < 0 ? 0 : t > 1 ? 1 : t;
  if (tt <= 0) return stops[0];
  if (tt >= 1) return stops[stops.length - 1];
  const f = tt * (stops.length - 1);
  const i = Math.floor(f);
  return mix(stops[i], stops[i + 1], f - i, dv, x, y);
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

// 阶梯渐变：n 段纯色 + 段界处按有序抖动过渡
function stepped(stops, t, dv, x, y) {
  const n = stops.length;
  const f = Math.min(n - 1e-6, clamp01(t) * n);
  const i = Math.min(n - 1, Math.floor(f));
  const frac = f - i;
  const seam = 0.3;
  if (frac > 1 - seam && i < n - 1) return mix(stops[i], stops[i + 1], (frac - (1 - seam)) / seam, dv, x, y);
  if (frac < seam && i > 0) return mix(stops[i - 1], stops[i], frac / seam, dv, x, y);
  return stops[i];
}

// 模 p 的最短有符号距离（用于点阵网格）
function nearMod(v, p) {
  const m = ((v % p) + p) % p;
  return m <= p / 2 ? m : m - p;
}

// ---------------------------------------------------------------------------
// 母题 1：太阳（旭日射线 / 大太阳 + 抖动光晕 / 半轮落日 / 锯齿光芒）
// ---------------------------------------------------------------------------
function motifSun(put, P) {
  const { seed, mv, dv, get } = P;
  const r = mulberry32(hash32(seed, 0x1001));
  const cx = 9 + Math.floor(r() * 14);       // 9..22
  const cy = 8 + Math.floor(r() * 3);        // 8..10（日核落在画面可见区，不被底牌遮住）
  const rays = [8, 12, 16][Math.floor(r() * 3)];
  const horizon = 11 + Math.floor(r() * 2);  // 11..12（海平面抬高，海面与倒影在底牌间隙可见）
  const rr = 3 + Math.floor(r() * 2);        // 3..4
  const tilt = (r() - 0.5) * 0.6;
  const starPts = [];
  for (let i = 0; i < 7; i++) starPts.push([Math.floor(r() * W), Math.floor(r() * H), r()]);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dxc = x + 0.5 - (cx + 0.5);
      const dyc = y + 0.5 - (cy + 0.5);
      if (mv === 0) {
        // 旭日：整版放射射线 + 海面 + 倒影
        if (y >= horizon) {
          const depth = y - horizon;
          let c = 3;
          if (Math.abs(dxc) < depth * 0.9 + 0.6 && ((x + y) & 1) === 0) c = 2;
          put(x, y, c);
          continue;
        }
        const ang = Math.atan2(cy - (y + 0.5), Math.abs(dxc));
        const sec = Math.floor((ang + Math.PI) / ((Math.PI * 2) / rays));
        let c = (sec & 1) ? 1 : 0;
        const d = Math.hypot(dxc, dyc);
        if (d < rr * 0.5) c = 5;
        else if (d < rr) c = 2;
        put(x, y, c);
      } else if (mv === 1) {
        // 大太阳 + 向外渐隐的抖动光晕
        const d = Math.hypot(dxc, dyc);
        let c;
        if (d < 3.5) c = 3;
        else if (d < 5.5) c = 2;
        else if (d < 11.8) c = mix(1, 0, (d - 5.5) / 8.0, dv, x, y);
        else c = 0;
        put(x, y, c);
      } else if (mv === 2) {
        // 半轮落日 + 抖动渐变天空 + 条纹海面
        if (y < horizon) {
          let c = ramp([0, 1], y / horizon, dv, x, y);
          const d = Math.hypot(dxc, y + 0.5 - horizon);
          if (d < rr + 1.8) c = d < rr * 0.62 ? 5 : 2;
          put(x, y, c);
        } else {
          const depth = y - horizon;
          let c = 3;
          if ((depth & 1) === 0 && ((x + depth * 3) & 3) < 2) c = 2;
          if (Math.abs(dxc) < depth * 0.85 + 0.6 && (x & 1) === 0) c = 5;
          put(x, y, c);
        }
      } else {
        // 锯齿日冕 + 星点
        const d = Math.hypot(dxc, dyc);
        const ang = Math.atan2(dyc, dxc);
        const spike = Math.cos(ang * rays + tilt) > 0.1;
        let c = 0;
        if (d < 3.6) c = 2;
        else if (d < 3.6 + (spike ? 3.4 : 0.5)) c = 1;
        put(x, y, c);
      }
    }
  }
  if (mv === 3) {
    for (const [sx, sy, sv] of starPts) {
      if (sx < 1 || sx > W - 2 || sy < 1 || sy > H - 2) continue;
      if (get(sx, sy) !== 0) continue;
      put(sx, sy, sv > 0.5 ? 5 : 3);
      if (sv > 0.78) { put(sx - 1, sy, 5); put(sx + 1, sy, 5); put(sx, sy - 1, 5); put(sx, sy + 1, 5); }
    }
  }
}

// ---------------------------------------------------------------------------
// 母题 2：波浪（三层正弦浪 / 折线浪 / 青海波 / 巨浪）
// ---------------------------------------------------------------------------
function motifWaves(put, P) {
  const { seed, mv, get } = P;
  const r = mulberry32(hash32(seed, 0x1002));
  const freq = 0.30 + r() * 0.18;
  const phase = r() * Math.PI * 2;
  const amp = 1.6 + r() * 1.0;
  const base = 4 + Math.floor(r() * 2);   // 4..5：层高上移，浪形落在画面主要可见区
  const zigPer = 5 + Math.floor(r() * 3);
  const peakX = 11 + Math.floor(r() * 5);
  const topY = 4 + Math.floor(r() * 2);
  const spread = 10 + Math.floor(r() * 3);

  if (mv === 0) {
    // 三层正弦波浪：c1 远 / c2 中 / c3 近，浪尖点缀 lt
    for (let x = 0; x < W; x++) {
      const w0 = base + Math.sin(x * freq + phase) * amp;
      const w1 = w0 + 4 + Math.sin(x * freq * 1.3 + phase + 1.7) * (amp * 0.7);
      const w2 = w1 + 4 + Math.sin(x * freq * 0.8 + phase + 3.4) * (amp * 0.6);
      for (let y = 0; y < H; y++) {
        if (y >= w2) put(x, y, 3);
        else if (y >= w1) put(x, y, 2);
        else if (y >= w0) put(x, y, 1);
      }
      const top2 = Math.round(w2);
      if ((x + (seed & 3)) % 3 === 0 && top2 < H) put(x, top2, 5);
    }
  } else if (mv === 1) {
    // 折线浪：三角波叠层（峰谷落差约 amp*1.15）
    const tri = (x, off) => {
      const m = (x + off) % zigPer;
      return Math.abs(m - zigPer / 2) * (amp * 2.3 / zigPer);
    };
    for (let x = 0; x < W; x++) {
      const w0 = base - 1 + tri(x, 0);
      const w1 = w0 + 4 + tri(x, 3);
      const w2 = w1 + 4;
      for (let y = 0; y < H; y++) {
        if (y >= w2) put(x, y, 1);
        else if (y >= w1) put(x, y, 2);
        else if (y >= w0) put(x, y, 3);
      }
    }
  } else if (mv === 2) {
    // 青海波：叠瓦式同心半圆（从上往下画，下排压上排）
    const R = 5.8;
    for (let row = 0; row < 6; row++) {
      const cyy = 2 + row * 4;
      const off = (row & 1) ? 5 : 0;
      for (let j = -1; j < 4; j++) {
        const cxx = off + j * 10;
        const x0 = Math.max(0, cxx - 6), x1 = Math.min(W - 1, cxx + 6);
        const y0 = Math.max(0, cyy - 6), y1 = Math.min(H - 1, cyy + 6);
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const d = Math.hypot(x + 0.5 - cxx, y + 0.5 - cyy);
            if (d >= R) continue;
            let c;
            if (d < 1.2) c = 3;
            else if (d < 2.4) c = 2;
            else if (d < 3.5) c = 1;
            else if (d < 4.6) c = 2;
            else c = 1;
            put(x, y, c);
          }
        }
      }
    }
  } else {
    // 巨浪：后浪 c2 + 抛物线主浪 c1 + 卷心空腔 + 浪花 lt
    const curlX = peakX + 4.2, curlY = topY + 5.2;
    const mainTop = (x) => {
      const dn = (x - peakX) / spread;
      const hgt = Math.max(0, 1 - dn * dn) * (17 - topY);
      return hgt > 0 ? 18 - hgt : 99;
    };
    for (let x = 0; x < W; x++) {
      const yBack = 12 + Math.sin(x * 0.27 + phase) * 1.8;
      const yMain = mainTop(x);
      for (let y = 0; y < H; y++) {
        if (y >= yBack) put(x, y, 2);
        if (y >= yMain) {
          const cd = Math.hypot(x + 0.5 - curlX, y + 0.5 - curlY);
          if (cd > 3.3) put(x, y, 1);
        }
      }
    }
    // 浪花：主浪上缘的浅色描边 + 浪爪
    for (let x = 0; x < W; x++) {
      const yMain = mainTop(x);
      if (yMain >= 98) continue;
      const yEdge = Math.ceil(yMain);
      if (yEdge >= 0 && yEdge < H - 1 && ((x + peakX) % 2 === 0)) put(x, yEdge, 5);
      const hgt = 18 - yMain;
      if (hgt > 11.5) {
        const yClaw = yEdge + 2 + ((x * 3) % 2);
        if (yClaw < H - 1) put(x, yClaw, 5);
      }
    }
    // 卷心内缘一圈碎沫
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const cd = Math.hypot(x + 0.5 - curlX, y + 0.5 - curlY);
        if (cd > 3.3 && cd < 4.1 && get(x, y) === 0) put(x, y, 5);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 母题 3：同心圆（圆环靶 / 抖动放射 / 细环涟漪 / 菱形同心环）
// ---------------------------------------------------------------------------
function motifRings(put, P) {
  const { seed, mv, dv } = P;
  const r = mulberry32(hash32(seed, 0x1003));
  const cx = 12 + Math.floor(r() * 9); // 12..20
  const cy = 7 + Math.floor(r() * 5);  // 7..11
  const rw = 2 + Math.floor(r() * 2);  // 2..3
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      if (mv === 0) {
        const d = Math.hypot(dx, dy);
        const ring = Math.floor(d / rw);
        let c;
        if (ring === 0) c = 3;
        else {
          const m = ring & 3;
          c = m === 1 ? 1 : m === 2 ? 0 : m === 3 ? 2 : 0;
        }
        put(x, y, c);
      } else if (mv === 1) {
        const d = Math.hypot(dx, dy) / 15;
        put(x, y, ramp([3, 2, 1, 0], d, dv, x, y));
      } else if (mv === 2) {
        // 涟漪：环宽 2px，环间留背景空隙，由内到外交替 c2 / c1
        const d = Math.hypot(dx, dy);
        const ring = Math.floor(d / 2.0);
        let c = 0;
        if (ring < 11) {
          const m = ring % 3;
          c = m === 0 ? 1 : m === 1 ? 0 : 2;
        }
        if (d < 2.1) c = 3;
        put(x, y, c);
      } else {
        const d = Math.abs(dx) + Math.abs(dy);
        const ring = Math.floor(d / rw);
        let c;
        if (ring === 0) c = 3;
        else {
          const m = ring & 3;
          c = m === 1 ? 1 : m === 2 ? 0 : m === 3 ? 2 : 0;
        }
        put(x, y, c);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 母题 4：斜条纹（45° 单向 / 反向 / 三色宽条 / 人字纹）
// ---------------------------------------------------------------------------
function motifStripes(put, P) {
  const { seed, mv } = P;
  const r = mulberry32(hash32(seed, 0x1004));
  const sw = 2 + Math.floor(r() * 3); // 条带宽 2..4
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (mv === 0) {
        const s = Math.floor((x + y) / sw);
        put(x, y, (s & 1) ? 0 : 1);
      } else if (mv === 1) {
        const s = Math.floor((x - y + 64) / sw);
        put(x, y, (s & 1) ? 0 : 2);
      } else if (mv === 2) {
        const s = Math.floor((x + y) / sw) & 3;
        put(x, y, [1, 2, 0, 3][s]);
      } else {
        // 人字纹：按 4 行一条带翻转斜向，并逐带换色
        const band = Math.floor(y / 4);
        const v = (band & 1) ? (x - y + 64) : (x + y);
        const s = Math.floor(v / sw);
        put(x, y, (s & 1) ? 0 : (band & 1) ? 2 : 1);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 母题 5：棋盘（方格 / 菱形 / 三色拉丁方 / 格内抖动角）
// ---------------------------------------------------------------------------
function motifChecker(put, P) {
  const { seed, mv, dv } = P;
  const r = mulberry32(hash32(seed, 0x1005));
  const cell = 3 + Math.floor(r() * 2); // 3..4
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
      if (mv === 0) {
        put(x, y, ((cx + cy) & 1) ? 1 : 0);
      } else if (mv === 1) {
        const a = Math.floor((x + y) / cell);
        const b = Math.floor((x - y + 64) / cell);
        put(x, y, ((a + b) & 1) ? 2 : 0);
      } else if (mv === 2) {
        const k = (cx + cy * 2) & 3;
        put(x, y, [1, 2, 0, 3][k]);
      } else {
        if (((cx + cy) & 1) === 0) put(x, y, 0);
        else {
          const fx = (x % cell) / cell, fy = (y % cell) / cell;
          put(x, y, ramp([2, 1], (fx + fy) / 2, dv, x, y));
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 母题 6：网格（方格线 / 菱点网格 / 交替填色格 / 斜向菱格）
// ---------------------------------------------------------------------------
function motifGrid(put, P) {
  const { seed, mv } = P;
  const r = mulberry32(hash32(seed, 0x1006));
  const p = 4 + Math.floor(r() * 3); // 4..6
  const q = p + 2;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const mx = x % p, my = y % p;
      if (mv === 0) {
        if (mx === 0 && my === 0) put(x, y, 2);
        else if (mx === 0 || my === 0) put(x, y, 1);
      } else if (mv === 1) {
        // 菱点网格：每个节点画 3×3 菱形（节点居中，先平移 2px）
        const dx = nearMod(x - 2, p), dy = nearMod(y - 2, p);
        const d = Math.abs(dx) + Math.abs(dy);
        if (d === 0) put(x, y, 3);
        else if (d === 1) put(x, y, 1);
      } else if (mv === 2) {
        const cx = Math.floor(x / p), cy = Math.floor(y / p);
        if (mx === p - 1 && my === p - 1) put(x, y, 2);
        else if (mx === p - 1 || my === p - 1) put(x, y, 1);
        else if ((cx + cy) & 1) put(x, y, 3);
      } else {
        const a = ((x + 2 * y) % q + q) % q;
        const b = ((x - 2 * y) % q + q) % q;
        if (a === 0 && b === 0) put(x, y, 3);
        else if (a === 0 || b === 0) put(x, y, 1);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 母题 7：山形（双峰 / 三连峰加雾带 / 单座尖峰 / 锯齿山脉）
// ---------------------------------------------------------------------------
function peakTop(x, cx, baseY, halfW, h, curve) {
  const d = Math.abs(x + 0.5 - cx);
  if (d >= halfW) return baseY + 1;
  const t = 1 - d / halfW;
  return baseY + 1 - h * Math.pow(t, curve);
}

// snowTop：仅当该列峰顶 y ≤ snowTop 时才铺雪（雪冠集中在峰顶附近，不顺着山坡铺到底）
// 每列最顶上一格始终保留山体色，相当于给雪冠勾一道轮廓线 —— 浅底专辑上雪与天空同色也不会“隐形”。
function putPeak(put, x, cx, top, baseY, body, snow, snowDepth, shade, dv, snowTop = 1e9) {
  const ti = Math.round(top);
  const yEnd = Math.min(H - 1, baseY);
  for (let y = Math.max(0, ti); y <= yEnd; y++) {
    let c = body;
    if (snow >= 0 && ti <= snowTop && y > ti && y <= ti + snowDepth + (((x + 1) % 3 === 0) ? 1 : 0)) c = snow;
    else if (shade >= 0 && x + 0.5 > cx && y > ti) c = mix(body, shade, 0.42, dv, x, y);
    put(x, y, c);
  }
}

function motifMountains(put, P) {
  const { seed, mv, dv, get } = P;
  const r = mulberry32(hash32(seed, 0x1007));
  const baseY = 15 + Math.floor(r() * 2);  // 15..16
  const cxm = 13 + Math.floor(r() * 7);    // 13..19
  const h1 = 8 + Math.floor(r() * 3);      // 8..10
  const h2 = 6 + Math.floor(r() * 3);      // 6..8
  const sunX = 4 + Math.floor(r() * 6) + (r() < 0.5 ? 18 : 0);
  const sunY = 3 + Math.floor(r() * 3);
  const curve = 0.85 + r() * 0.2;
  const off1 = Math.floor(r() * 8);
  const off2 = Math.floor(r() * 11);

  const disc = (dx0, dy0, rad, c) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (Math.hypot(x + 0.5 - dx0, y + 0.5 - dy0) < rad) put(x, y, c);
    }
  };

  if (mv === 0) {
    // 双峰：太阳 + 低地 + 后峰 c1 / 前峰 c2
    disc(sunX, sunY, 2.3, 3);
    for (let y = baseY + 1; y < H; y++)
      for (let x = 0; x < W; x++) put(x, y, mix(3, 0, (y - baseY - 0.5) / 3, dv, x, y));
    const cxB = cxm - 5, baseB = baseY - 2;
    const snowB = baseB + 1 - h1 + 4;
    for (let x = 0; x < W; x++) {
      const tp = peakTop(x, cxB, baseB, 9, h1, curve);
      if (tp <= baseB) putPeak(put, x, cxB, tp, baseB, 1, 5, 2, 2, dv, snowB);
    }
    const cxF = cxm + 3, baseF = baseY + 1;
    const snowF = baseF + 1 - (h1 + 1) + 5;
    for (let x = 0; x < W; x++) {
      const tp = peakTop(x, cxF, baseF, 10, h1 + 1, curve);
      if (tp <= baseF) putPeak(put, x, cxF, tp, baseF, 2, 5, 3, 1, dv, snowF);
    }
  } else if (mv === 1) {
    // 三连峰 + 远峰山脚雾带 + 月亮（山峰画得高、雪帽薄，颜色山体落在可见区域）
    disc(sunX, sunY, 2.1, 3);
    const b1 = baseY - 1;
    const cxL = 5 + (cxm & 3), cxR = 27 - (cxm & 3);
    const snowL = b1 + 1 - (h2 + 3) + 4;
    const snowR = b1 + 1 - (h2 + 4) + 4;
    for (let x = 0; x < W; x++) {
      const tp = peakTop(x, cxL, b1, 7, h2 + 3, 1.0);
      if (tp <= b1) putPeak(put, x, cxL, tp, b1, 1, 5, 2, -1, dv, snowL);
    }
    for (let x = 0; x < W; x++) {
      const tp = peakTop(x, cxR, b1, 7, h2 + 4, 1.0);
      if (tp <= b1) putPeak(put, x, cxR, tp, b1, 1, 5, 2, -1, dv, snowR);
    }
    // 雾带只盖远峰山脚（在近峰之前画，近峰颜色保持完整）
    for (let y = baseY - 2; y <= baseY - 1; y++)
      for (let x = 0; x < W; x++) put(x, y, mix(0, 5, 0.3, dv, x, y));
    const b2 = baseY + 1;
    const snowN = b2 + 1 - (h1 + 3) + 5;
    for (let x = 0; x < W; x++) {
      const tp = peakTop(x, 16, b2, 9, h1 + 3, 1.0);
      if (tp <= b2) putPeak(put, x, 16, tp, b2, 2, 5, 2, 1, dv, snowN);
    }
  } else if (mv === 2) {
    // 单座大尖峰（左右两坡分色 + 峰顶集中的锯齿雪冠）
    disc(sunX, sunY, 2.6, 3);
    const b = Math.min(H - 1, baseY + 2);
    const snowTop = b + 1 - (h1 + 4) + 6;
    for (let x = 0; x < W; x++) {
      const tp = peakTop(x, 16, b, 15, h1 + 4, 1.0);
      if (tp > b) continue;
      const ti = Math.round(tp);
      for (let y = Math.max(0, ti); y <= b; y++) {
        let c;
        if (ti <= snowTop && y > ti && y <= ti + 4 + (((x + 1) % 3 === 0) ? 1 : 0)) c = 5;
        else c = x + 0.5 > 16.5 ? mix(1, 2, 0.5, dv, x, y) : 1;
        put(x, y, c);
      }
    }
  } else {
    // 锯齿山脉：两层三角波山脊 + 峰顶雪点
    const b = baseY;
    disc(sunX, sunY, 2.0, 3);
    for (let x = 0; x < W; x++) {
      const ph = Math.abs(((x + off1) % 8) - 4);
      const t1 = b - 4 - Math.round((3.6 * (4 - ph)) / 4);
      const ph2 = Math.abs(((x + off2) % 11) - 5);
      const t2 = b - Math.round((5.5 * (5 - ph2)) / 5);
      for (let y = 0; y < H; y++) {
        if (y >= t2) put(x, y, 2);
        else if (y >= t1) put(x, y, 1);
      }
      if (ph === 0 && get(x, t1) !== 3) { put(x, t1, 5); put(x, t1 + 1, 5); }
      if (ph2 === 0) { put(x, t2, 5); if (t2 > 0) put(x, t2 - 1, 5); }
    }
  }
}

// ---------------------------------------------------------------------------
// 母题 8：像素心（单颗大心 / 大小两颗 / 条纹心 / 心形脉冲光环）
// ---------------------------------------------------------------------------
function heartInside(px, py, cx, cy, s) {
  const u = (px - cx) / s;
  const v = (cy - py) / (s * 0.86);
  const a = u * u + v * v - 1;
  return a * a * a - u * u * v * v * v <= 0;
}

function motifHeart(put, P) {
  const { seed, mv, dv } = P;
  const r = mulberry32(hash32(seed, 0x1008));
  const tiltX = Math.floor(r() * 3); // 0..2 微调位置
  // 大心参数：填满 19 行画面
  const CX = 15 + tiltX * 0.5, CY = 8.3, S = 9.0;
  const hlX = CX - S * 0.52, hlY = CY + 1.2;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const px = x + 0.5, py = y + 0.5;
      if (mv === 0) {
        // 单颗大心：右下抖动阴影 + 左上 lt 高光点
        if (heartInside(px, py, CX, CY, S)) {
          const u = (px - CX) / S, v = (CY - py) / (S * 0.86);
          const t = u * 0.55 - v * 0.45 + 0.22;
          let c = t > 0.12 ? mix(1, 2, t, dv, x, y) : 1;
          if (Math.hypot(px - hlX, py - hlY) < 1.6) c = 5;
          put(x, y, c);
        }
      } else if (mv === 1) {
        // 一大一小两颗心
        if (heartInside(px, py, 12.6, 8.6, 7.7)) {
          let c = 1;
          if (Math.hypot(px - (12.6 - 3.8), py - (8.6 - 3.6)) < 1.4) c = 5;
          else if (px + py > 23) c = mix(2, 1, clamp01((px + py - 23) / 5), dv, x, y);
          put(x, y, c);
        } else if (heartInside(px, py, 24.6, 5.6, 4.2)) {
          let c = 3;
          if (Math.hypot(px - 23.1, py - 4.1) < 0.95) c = 5;
          put(x, y, c);
        }
      } else if (mv === 2) {
        // 条纹心
        if (heartInside(px, py, CX, CY, S)) {
          put(x, y, (((x + y) >> 1) & 1) ? 2 : 1);
        }
      } else {
        // 心形脉冲：主体 + 外圈两层抖动光环
        if (heartInside(px, py, CX, CY, S)) {
          let c = 1;
          const t = ((px - CX) * 0.55 + (CY - py) * 0.45) / S;
          if (t > 0.35) c = mix(1, 3, clamp01((t - 0.35) / 0.5), dv, x, y);
          if (Math.hypot(px - hlX, py - hlY) < 1.6) c = 5;
          put(x, y, c);
        } else if (heartInside(px, py, CX, CY, S * 1.14)) {
          put(x, y, mix(2, 0, 0.35, dv, x, y));
        } else if (heartInside(px, py, CX, CY, S * 1.3)) {
          put(x, y, mix(2, 0, 0.7, dv, x, y));
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 母题 9：像素星（五角星 + 高光 / 三颗星 / 四芒闪光 / 抖动渐变星加光环）
// ---------------------------------------------------------------------------
function starInside(px, py, cx, cy, R, r, rot) {
  const dx = px - cx, dy = py - cy;
  const d = Math.hypot(dx, dy);
  if (d > R) return false;
  const ang = Math.atan2(dy, dx) - rot;
  const sec = (Math.PI * 2) / 5;
  let a = ((ang % sec) + sec) % sec;
  a = Math.abs(a - sec / 2);
  const A = Math.PI / 5;
  const rho = (R * r * Math.sin(A)) / (r * Math.sin(A - a) + R * Math.sin(a));
  return d <= rho;
}

function sparkInside(px, py, cx, cy, R, p) {
  const dx = Math.abs(px - cx) / R, dy = Math.abs(py - cy) / R;
  return Math.pow(dx, p) + Math.pow(dy, p) <= 1;
}

function motifStar(put, P) {
  const { seed, mv, dv } = P;
  const r = mulberry32(hash32(seed, 0x1009));
  const tilt = (r() - 0.5) * 0.5;
  const rot = -Math.PI / 2 + tilt;
  const dots = [];
  for (let i = 0; i < 8; i++) dots.push([Math.floor(r() * W), Math.floor(r() * H)]);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const px = x + 0.5, py = y + 0.5;
      if (mv === 0) {
        // 大五角星：右下抖动压暗 + 中心小星高光
        if (starInside(px, py, 16, 9.5, 8.9, 3.9, rot)) {
          let c = 1;
          if (starInside(px, py, 16, 9.5, 8.9 * 0.42, 8.9 * 0.42 * 0.46, rot)) c = 5;
          else if ((px - 16) + (py - 9.5) > 2) c = mix(1, 2, clamp01(((px - 16) + (py - 9.5)) / 13), dv, x, y);
          put(x, y, c);
        }
      } else if (mv === 1) {
        if (starInside(px, py, 10.5, 10.0, 6.6, 2.95, rot)) {
          put(x, y, starInside(px, py, 10.5, 10.0, 6.6 * 0.42, 6.6 * 0.42 * 0.46, rot) ? 5 : 1);
        } else if (starInside(px, py, 22.5, 6.4, 4.5, 2.0, rot)) {
          put(x, y, 2);
        } else if (starInside(px, py, 24.0, 14.0, 3.0, 1.35, rot)) {
          put(x, y, 3);
        }
      } else if (mv === 2) {
        // 四芒闪光星（用三种角色色，不在浅底上用 lt 以免发虚）
        if (sparkInside(px, py, 10, 9.5, 8.2, 0.55)) put(x, y, 1);
        else if (sparkInside(px, py, 23.6, 5.4, 4.6, 0.6)) put(x, y, 2);
        else if (sparkInside(px, py, 24.2, 13.8, 3.2, 0.65)) put(x, y, 3);
        else if (sparkInside(px, py, 3.4, 15.2, 2.2, 0.65)) put(x, y, 2);
      } else {
        // 抖动渐变星 + 外圈稀疏光环：更胖、旋转一个小角度（与 v0 的正立瘦星区分开）
        const rot3 = rot + 0.62;
        if (starInside(px, py, 16, 9.5, 7.4, 4.3, rot3)) {
          put(x, y, ramp([1, 2, 3], clamp01((y + 2) / 21), dv, x, y));
        } else if (starInside(px, py, 16, 9.5, 8.9, 5.0, rot3)) {
          put(x, y, mix(1, 0, 0.7, dv, x, y));
        }
      }
    }
  }
  if (mv === 0) {
    for (let i = 0; i < 4; i++) {
      const [sx, sy] = dots[i];
      if (sx < 1 || sx > W - 2 || sy < 1 || sy > H - 2) continue;
      if (!starInside(sx + 0.5, sy + 0.5, 16, 9.5, 10.4, 4.6, rot)) { put(sx, sy, 5); }
    }
  }
}

// ---------------------------------------------------------------------------
// 母题 10：阶梯渐变（纵向 / 横向 / 斜向 / 反向斜向）
// ---------------------------------------------------------------------------
function motifSteps(put, P) {
  const { mv, dv } = P;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let c;
      if (mv === 0) c = stepped([5, 3, 2, 1], y / 18, dv, x, y);
      else if (mv === 1) c = stepped([1, 2, 3, 2, 1], x / 31, dv, x, y);
      else if (mv === 2) c = stepped([1, 2, 3, 5], (x + y) / 49, dv, x, y);
      else c = stepped([5, 3, 1, 2, 0], (x - y + 18) / 49, dv, x, y);
      put(x, y, c);
    }
  }
}

// ---------------------------------------------------------------------------
// 母题 11：有序抖动（斜向 / 径向 / 横向多色 / 等离子波纹）
// ---------------------------------------------------------------------------
function motifDither(put, P) {
  const { seed, mv, dv } = P;
  const r = mulberry32(hash32(seed, 0x100b));
  const ph = r() * Math.PI * 2;
  const fx = 0.26 + r() * 0.2;
  const fy = 0.30 + r() * 0.22;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let c;
      if (mv === 0) {
        c = mix(1, 2, clamp01((x + y) / 48), dv, x, y);
      } else if (mv === 1) {
        const d = Math.hypot(x + 0.5 - 16, (y + 0.5 - 9.5) * 1.1) / 17;
        c = ramp([3, 2, 1, 0], d, dv, x, y);
      } else if (mv === 2) {
        const t = x / 31;
        c = t < 0.5 ? mix(1, 2, t * 2, dv, x, y) : mix(2, 3, (t - 0.5) * 2, dv, x, y);
      } else {
        const t = 0.5 + 0.5 * Math.sin(x * fx + ph) * Math.cos(y * fy + ph * 0.5);
        c = ramp([0, 1, 2, 3], t, dv, x, y);
      }
      put(x, y, c);
    }
  }
}

// ---------------------------------------------------------------------------
// 母题 12：几何拼块（BSP 递归切分 + 圆 / 半圆 / 切角 / 抖动块装饰）
// ---------------------------------------------------------------------------
function motifBlocks(put, P) {
  const { seed, mv, dv } = P;
  const rng = mulberry32(hash32(seed, 0x626c6b, mv));
  const rects = [{ x: 0, y: 0, w: W, h: H }];
  const target = 5 + Math.floor(rng() * 3); // 5..7 块
  let guard = 0;
  while (rects.length < target && guard++ < 24) {
    rects.sort((a, b) => b.w * b.h - a.w * a.h);
    const idx = Math.floor(rng() * Math.min(3, rects.length));
    const rc = rects.splice(idx, 1)[0];
    const vert = rc.w >= rc.h ? rng() < 0.8 : rng() < 0.2;
    if (vert) {
      if (rc.w < 7) { rects.push(rc); continue; }
      const cut = clamp(Math.round(rc.w * (0.32 + rng() * 0.36)), 3, rc.w - 3);
      rects.push({ x: rc.x, y: rc.y, w: cut, h: rc.h }, { x: rc.x + cut, y: rc.y, w: rc.w - cut, h: rc.h });
    } else {
      if (rc.h < 7) { rects.push(rc); continue; }
      const cut = clamp(Math.round(rc.h * (0.32 + rng() * 0.36)), 3, rc.h - 3);
      rects.push({ x: rc.x, y: rc.y, w: rc.w, h: cut }, { x: rc.x, y: rc.y + cut, w: rc.w, h: rc.h - cut });
    }
  }
  const bag = shuffle(rng, [1, 2, 3, 0, 1, 2, 5, 0, 4, 1, 2, 3]);
  const altBag = shuffle(rng, [5, 3, 2, 1, 4, 0, 2, 3]);
  for (let i = 0; i < rects.length; i++) {
    const rc = rects[i];
    let base = bag[i % bag.length];
    if (i > 0 && base === bag[(i - 1) % bag.length]) base = bag[(i + 1) % bag.length];
    for (let y = rc.y; y < rc.y + rc.h; y++)
      for (let x = rc.x; x < rc.x + rc.w; x++) put(x, y, base);
    if (rc.w >= 8 && rc.h >= 8) {
      let deco = altBag[i % altBag.length];
      if (deco === base) deco = altBag[(i + 1) % altBag.length];
      const kind = Math.floor(rng() * 4);
      const ccx = rc.x + rc.w / 2, ccy = rc.y + rc.h / 2;
      if (kind === 0) {
        // 实心圆
        const rad = Math.min(rc.w, rc.h) * (0.30 + rng() * 0.16);
        for (let y = rc.y; y < rc.y + rc.h; y++)
          for (let x = rc.x; x < rc.x + rc.w; x++)
            if (Math.hypot(x + 0.5 - ccx, y + 0.5 - ccy) <= rad) put(x, y, deco);
      } else if (kind === 1) {
        // 贴边半圆
        const rad = Math.min(rc.w, rc.h) * (0.45 + rng() * 0.2);
        const side = Math.floor(rng() * 4);
        const ax = side === 0 ? rc.x : side === 1 ? rc.x + rc.w : ccx;
        const ay = side === 2 ? rc.y : side === 3 ? rc.y + rc.h : ccy;
        for (let y = rc.y; y < rc.y + rc.h; y++)
          for (let x = rc.x; x < rc.x + rc.w; x++)
            if (Math.hypot(x + 0.5 - ax, y + 0.5 - ay) <= rad) put(x, y, deco);
      } else if (kind === 2) {
        // 对角切角三角
        const corner = Math.floor(rng() * 4);
        for (let y = rc.y; y < rc.y + rc.h; y++) {
          for (let x = rc.x; x < rc.x + rc.w; x++) {
            const u = (x - rc.x + 0.5) / rc.w, v = (y - rc.y + 0.5) / rc.h;
            const su = (corner & 1) ? 1 - u : u;
            const sv = (corner & 2) ? 1 - v : v;
            if (su + sv < 0.9) put(x, y, deco);
          }
        }
      } else {
        // 整块 50% 抖动混色
        for (let y = rc.y; y < rc.y + rc.h; y++)
          for (let x = rc.x; x < rc.x + rc.w; x++) put(x, y, mix(base, deco, 0.5, dv, x, y));
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 母题 13：弯月（亮边月牙 / 残月加暗面残影 / 双月 / 云上弯月）
// ---------------------------------------------------------------------------
function motifMoon(put, P) {
  const { seed, mv, dv, get } = P;
  const r = mulberry32(hash32(seed, 0x100d));
  const cx = 12 + Math.floor(r() * 6);  // 12..17
  const cy = 8 + Math.floor(r() * 3);   // 8..10
  const R = 6.0 + r() * 1.4;            // 6..7.4
  const off = 2.9 + r() * 1.2;
  const cutR = R * (0.84 + r() * 0.05);
  const st = [];
  for (let i = 0; i < 9; i++) st.push([Math.floor(r() * W), Math.floor(r() * H), r()]);
  const ph = r() * Math.PI * 2;

  // 星点：colorA 为主，colorB 交替（两种角色色随颜色轮换变化）
  const putStars = (colorA, colorB) => {
    for (const [sx, sy, sv] of st) {
      if (sx < 1 || sx > W - 2 || sy < 1 || sy > H - 2) continue;
      if (get(sx, sy) !== 0) continue;
      const color = sv > 0.42 ? colorA : colorB;
      put(sx, sy, color);
      if (sv > 0.74) {
        if (get(sx - 1, sy) === 0) put(sx - 1, sy, color);
        if (get(sx + 1, sy) === 0) put(sx + 1, sy, color);
        if (get(sx, sy - 1) === 0) put(sx, sy - 1, color);
        if (get(sx, sy + 1) === 0) put(sx, sy + 1, color);
      }
    }
  };

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const px = x + 0.5, py = y + 0.5;
      if (mv === 0) {
        // 双色月牙（开口朝右上）：外缘 c1、月身 c2
        const d1 = Math.hypot(px - cx, py - cy);
        const d2 = Math.hypot(px - (cx + off), py - (cy - off * 0.55));
        if (d1 <= R && d2 > cutR) put(x, y, d1 > R - 1.3 ? 1 : 2);
      } else if (mv === 1) {
        // 残月加暗面残影（开口朝左），残影用抖动
        const d1 = Math.hypot(px - cx, py - cy);
        const d2 = Math.hypot(px - (cx - off), py - (cy - off * 0.4));
        if (d1 <= R) {
          if (d2 > cutR) put(x, y, 1);
          else put(x, y, mix(1, 0, 0.8, dv, x, y));
        }
      } else if (mv === 2) {
        // 双月：左大月牙 + 右小满月
        const d1 = Math.hypot(px - (cx - 3.5), py - (cy + 0.5));
        const d2 = Math.hypot(px - (cx - 3.5 + off), py - (cy + 0.5 - off * 0.55));
        if (d1 <= R * 0.82 && d2 > cutR * 0.82) put(x, y, d1 > R * 0.82 - 1.0 ? 5 : 1);
        else if (Math.hypot(px - 25.2, py - 5.6) <= 2.9) put(x, y, 2);
      } else {
        // 云上弯月
        const cloudY = 13 + Math.round(1.3 * Math.sin(x * 0.42 + ph) + 0.8 * Math.sin(x * 0.17));
        if (y >= cloudY) {
          put(x, y, y === cloudY || y === cloudY + 1 ? mix(5, 3, 0.5, dv, x, y) : 3);
          continue;
        }
        const d1 = Math.hypot(px - (cx - 1), py - (cy - 1));
        const d2 = Math.hypot(px - (cx - 1 + off), py - (cy - 1 - off * 0.55));
        if (d1 <= R + 0.5 && d2 > cutR + 0.4) put(x, y, d1 > R - 0.4 ? 5 : 2);
      }
    }
  }
  if (mv === 3) {
    // 云上弯月：星星只能落在云层之上
    for (const [sx, sy, sv] of st) {
      if (sx < 1 || sx > W - 2 || sy < 1 || sy > 9) continue;
      if (get(sx, sy) !== 0) continue;
      put(sx, sy, 5);
      if (sv > 0.74) put(sx + 1, sy, 5);
    }
  } else if (mv === 0) {
    putStars(5, 3);
  } else {
    putStars(mv === 1 ? 3 : 5, mv === 1 ? 2 : 5);
  }
}

// ---------------------------------------------------------------------------
// 母题 14：黑胶唱片
// ---------------------------------------------------------------------------
function drawVinyl(put, cx, cy, R, body, groove, label, hole, dv, sheen) {
  const labelR = Math.max(2.6, R * 0.38);
  const rSheen = labelR + (R - labelR) * 0.55;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const d = Math.hypot(dx, dy);
      if (d > R) continue;
      let c;
      if (d > R - 0.95) c = 4; // 外圈墨边
      else if (d <= labelR) {
        if (d <= 1.15) c = hole;
        else if (d <= labelR * 0.55) c = mix(label, groove, 0.4, dv, x, y); // 标签内圈淡抖动
        else c = label;
      } else {
        // 纹路：干净的 1–2px 同心细环，盘身色与墨色交替
        const gi = Math.floor((d - labelR) / 1.3);
        c = (gi & 1) ? groove : body;
      }
      if (sheen && d > labelR + 1.2 && d < R - 2.2) {
        const ang = Math.atan2(dy, dx);
        if (Math.abs(d - rSheen) < 0.62 && ang > -2.45 && ang < -1.8) c = 5;
        if (Math.abs(d - rSheen) < 0.55 && ang > 0.42 && ang < 0.78 && (x + y) % 2 === 0) c = 5;
      }
      put(x, y, c);
    }
  }
}

function motifVinyl(put, P) {
  const { seed, mv, dv } = P;
  const r = mulberry32(hash32(seed, 0x100e));
  const cx0 = 14.5 + r() * 3;   // 14.5..17.5
  const R0 = 8.0 + r() * 1.1;   // 8..9.1
  if (mv === 0) {
    // 居中大彩胶：c1 盘身 + 墨色纹路 + c2 标签 + 中心孔 + 高光弧
    drawVinyl(put, cx0, 9.5, R0, 1, 4, 2, 0, dv, true);
  } else if (mv === 1) {
    // 从右侧探出的大彩胶（裁切构图）
    const cy1 = 10.5 + r() * 2;
    drawVinyl(put, 27.5, cy1, 12.8, 1, 4, 3, 0, dv, true);
  } else if (mv === 2) {
    // 两张叠放：左后小彩胶 + 右前大彩胶
    drawVinyl(put, 8.2, 11.6, 6.1, 2, 4, 5, 0, dv, false);
    drawVinyl(put, 19.6, 8.2, 7.6, 1, 4, 3, 0, dv, true);
  } else {
    // 唱片封套里露出一张彩胶（封套斜纹 c1/c2，唱片 c3 盘身）
    for (let y = 0; y < H; y++) {
      for (let x = 16; x < W; x++) {
        const c = ((x - 16 + y) % 6 < 2) ? 2 : 1;
        put(x, y, c);
      }
      put(16, y, 4);
      put(17, y, 4);
    }
    drawVinyl(put, 11.4, 9.5, 8.6, 3, 4, 5, 0, dv, true);
  }
}

// ---------------------------------------------------------------------------
// 母题 15：音量柱（8 粗柱 / 10 细柱对称 / 6 宽柱 LED / 立体声镜像波形）
// ---------------------------------------------------------------------------
function motifBars(put, P) {
  const { seed, mv, dv } = P;
  const r = mulberry32(hash32(seed, 0x100f));
  const amp = 0.78 + r() * 0.42;
  const ph = r() * Math.PI * 2;
  const fr = 0.55 + r() * 0.4;
  const jit = [];
  for (let i = 0; i < 16; i++) jit.push(r() * 2 - 1);

  if (mv === 0) {
    // 8 根粗柱（宽 3，间距 1）：柱身 c1 + 顶部 c2 抖动 + lt 柱帽 + 未点亮残影
    const n = 8, bw = 3, gap = 1, x0 = 0;
    for (let i = 0; i < n; i++) {
      const raw = 4 + (0.5 + 0.5 * Math.sin(i * fr * 1.4 + ph)) * 11 * amp + jit[i] * 1.5;
      const hh = clamp(Math.round(raw), 3, 15);
      const bx = x0 + i * (bw + gap);
      for (let row = 0; row < 17; row++) {
        const y = H - 1 - row;
        for (let dx = 0; dx < bw; dx++) {
          const x = bx + dx;
          if (x >= W) continue;
          if (row < hh) {
            let c = 1;
            if (row === hh - 1) c = 5;
            else if (row >= hh - 4) c = mix(1, 2, 0.5, dv, x, y);
            put(x, y, c);
          } else if (row < hh + 3) {
            put(x, y, mix(0, 1, 0.45 - (row - hh) * 0.12, dv, x, y));
          }
        }
      }
    }
  } else if (mv === 1) {
    // 10 根细柱（宽 2，间距 1），左右对称波形 + 相邻柱交替两色 + 峰值标记
    const n = 10, bw = 2, gap = 1, x0 = 1;
    for (let i = 0; i < n; i++) {
      const m = Math.min(i, n - 1 - i); // 0..4
      const raw = 4 + (0.55 + 0.45 * Math.cos(m * 0.9 + ph * 0.4)) * 12 * amp + jit[i] * 1.4;
      const hh = clamp(Math.round(raw), 4, 16);
      const bx = x0 + i * (bw + gap);
      const bodyC = (i & 1) ? 1 : 2;
      for (let row = 0; row < 17; row++) {
        const y = H - 1 - row;
        for (let dx = 0; dx < bw; dx++) {
          const x = bx + dx;
          if (row < hh) {
            let c = bodyC;
            if (row === hh - 1) c = 3;
            else if (row === hh - 2) c = 5;
            put(x, y, c);
          } else if (row === hh + 1) {
            put(x, y, 5);
          }
        }
      }
    }
  } else if (mv === 2) {
    // 6 根宽柱（宽 4，间距 1），LED 分段（每 3 行留 1 行墨缝）
    const n = 6, bw = 4, gap = 1, x0 = 1;
    for (let i = 0; i < n; i++) {
      const raw = 5 + (0.35 + 0.65 * Math.sin(i * fr * 1.1 + ph + 1)) * 11 * amp + jit[i] * 1.2;
      const hh = clamp(Math.round(raw), 4, 16);
      const bx = x0 + i * (bw + gap);
      for (let row = 0; row < 18; row++) {
        const y = H - 1 - row;
        const seg = Math.floor(row / 3);
        const inSeg = row % 3 < 2;
        for (let dx = 0; dx < bw; dx++) {
          const x = bx + dx;
          if (!inSeg) { put(x, y, 4); continue; }
          if (row < hh) {
            let c = (seg & 1) ? 3 : 1;
            if (row >= hh - 1) c = 5;
            put(x, y, c);
          } else {
            put(x, y, mix(0, 4, 0.35, dv, x, y));
          }
        }
      }
    }
  } else {
    // 立体声波形：8 根柱以中线上下对称展开
    const n = 8, bw = 3, gap = 1, x0 = 0, mid = 9;
    for (let i = 0; i < n; i++) {
      const raw = 1 + (0.25 + 0.75 * Math.abs(Math.sin(i * fr * 1.2 + ph))) * 6.5 * amp + jit[i] * 0.6;
      const hh = clamp(Math.round(raw), 1, 7);
      const bx = x0 + i * (bw + gap);
      for (let dx = 0; dx < bw; dx++) {
        const x = bx + dx;
        if (x >= W) continue;
        for (let dy = 1; dy <= hh; dy++) {
          const c = dy === hh ? 5 : (dy === 1 ? 2 : 3);
          put(x, mid - dy, c);
          put(x, mid + dy, c);
        }
      }
    }
    for (let x = 0; x < W; x++) put(x, mid, 1);
  }
}

// ---------------------------------------------------------------------------
// 母题 16：富士山（白日 / 星夜 / 抖动渐变天空加云带 / 近景大富士）
// ---------------------------------------------------------------------------
function motifFuji(put, P) {
  const { seed, mv, dv } = P;
  const r = mulberry32(hash32(seed, 0x1010));
  let topY = 5 + Math.floor(r() * 2);        // 5..6
  const baseY = 15 + Math.floor(r() * 2);    // 15..16
  let halfW = 13 + Math.floor(r() * 3);      // 13..15
  let snowDepth = 3 + Math.floor(r() * 2);   // 3..4
  const sunX = 5 + Math.floor(r() * 22);
  const sunY = 4 + Math.floor(r() * 2);
  const sunR = 2.2 + r() * 1.1;
  const starPts = [];
  for (let i = 0; i < 8; i++) starPts.push([Math.floor(r() * W), Math.floor(r() * 8)]);
  if (mv === 3) { topY = 2; halfW = 19; snowDepth = 5; }

  const peak = (x) => {
    const d = Math.max(0, Math.abs(x + 0.5 - 16) - 1.5); // 山顶留一小段平台
    return Math.round(topY + (baseY - topY) * Math.pow(d / halfW, 1.42));
  };

  // —— 背景 ——
  if (mv === 0) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
      if (Math.hypot(x + 0.5 - sunX, y + 0.5 - sunY) < sunR) put(x, y, 3);
  } else if (mv === 1) {
    for (const [sx, sy] of starPts) put(sx, sy, 5);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
      if (Math.hypot(x + 0.5 - sunX, y + 0.5 - 4) < 2.3) put(x, y, 2);
  } else if (mv === 2) {
    // 垂直抖动渐变天空（bg → c2）+ 横向云带
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) put(x, y, ramp([0, 2], clamp01(y / (baseY - 2)), dv, x, y));
    for (let ci = 0; ci < 3; ci++) {
      const cyy = 3 + ci * 3 + (ci % 2);
      const x1 = (ci * 11 + 5) % 20, len = 7 + ((ci * 5) % 8);
      for (let x = x1; x < x1 + len && x < W; x++) {
        put(x, cyy, 5);
        if (x % 2 === 0) put(x, cyy + 1, mix(5, 2, 0.5, dv, x, cyy + 1));
      }
    }
  } else {
    // 近景大富士 + 大太阳
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
      if (Math.hypot(x + 0.5 - 24, y + 0.5 - 5.5) < 4.2) put(x, y, 3);
  }

  // —— 山体（只画到 baseY 之上，前景后来覆盖）——
  // 每列最顶上一格保留山体色（雪冠勾边），浅底专辑上雪与天空同色也能看清轮廓。
  for (let x = 0; x < W; x++) {
    const ti = peak(x);
    for (let y = Math.max(0, ti); y < baseY; y++) {
      let c;
      if (y > ti && y <= ti + snowDepth + (((x + 1) % 3 === 0) ? 1 : 0)) c = 5; // 锯齿雪冠
      else c = x >= 17 ? mix(1, 2, 0.5, dv, x, y) : 1;
      put(x, y, c);
    }
  }

  // —— 前景 ——
  for (let y = baseY; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let c;
      if (mv === 0) {
        c = (y > baseY && ((x + y * 5) % 7) < 2) ? 5 : 2; // 海面 + 浪花
      } else if (mv === 1) {
        c = ((y - baseY) & 1) ? 3 : 0;                     // 条纹海
      } else if (mv === 2) {
        c = mix(2, 0, (y - baseY + 0.5) / (H - baseY), dv, x, y);
      } else {
        c = (y > baseY + 1 && ((x + y * 3) % 6) < 2) ? 5 : 2;
      }
      put(x, y, c);
    }
  }
}

// ---------------------------------------------------------------------------
// 母题 17：樱花（单朵大花 / 三朵 / 枝条 / 双花 + 花瓣雨）
// ---------------------------------------------------------------------------
function drawBlossom(put, cx, cy, s, petal, inner, center) {
  const pr = s * 0.60;      // 花瓣圆半径（收窄，五瓣之间的谷更深、花瓣可辨）
  const notchR = s * 0.32;  // 花瓣尖端缺口的圆半径
  const R = s + pr;
  for (let y = Math.max(0, Math.floor(cy - R - 1)); y <= Math.min(H - 1, Math.ceil(cy + R)); y++) {
    for (let x = Math.max(0, Math.floor(cx - R - 1)); x <= Math.min(W - 1, Math.ceil(cx + R)); x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const d = Math.hypot(dx, dy);
      if (d <= s * 0.40) { put(x, y, center); continue; }
      let inside = false, notch = false;
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + i * ((Math.PI * 2) / 5);
        const ca = Math.cos(a), sa = Math.sin(a);
        if (Math.hypot(dx - ca * s, dy - sa * s) <= pr) inside = true;
        if (Math.hypot(dx - ca * (s + pr * 0.96), dy - sa * (s + pr * 0.96)) <= notchR) notch = true;
      }
      // 双色花瓣：靠花心的一半用 inner，外半用 petal
      if (inside && !notch) put(x, y, d < s * 0.9 ? inner : petal);
    }
  }
}

function motifSakura(put, P) {
  const { seed, mv, get } = P;
  const r = mulberry32(hash32(seed, 0x1011));
  const cx0 = 9 + Math.floor(r() * 8); // 9..16
  const sBig = 4.4 + r() * 0.6;        // 4.4..5.0
  const petals = [];
  for (let i = 0; i < 16; i++) petals.push([Math.floor(r() * (W - 2)), Math.floor(r() * (H - 2)), Math.floor(r() * 3)]);
  const scatter = (n, colors) => {
    for (let i = 0; i < n; i++) {
      const [px, py, ci] = petals[i];
      const c = colors[ci % colors.length];
      if (get(px, py) === 0 && get(px + 1, py) === 0) {
        put(px, py, c);
        put(px + 1, py, c);
        if ((i & 1) === 0 && get(px, py + 1) === 0) put(px, py + 1, colors[(ci + 1) % colors.length]);
      }
    }
  };

  if (mv === 0) {
    drawBlossom(put, cx0, 9.5, sBig, 1, 2, 5);
    scatter(9, [2, 3, 1]);
  } else if (mv === 1) {
    drawBlossom(put, 8.5, 10, 4.1, 1, 2, 5);
    drawBlossom(put, 23.5, 6.2, 3.0, 2, 3, 5);
    drawBlossom(put, 22.5, 14, 2.3, 3, 1, 5);
    scatter(5, [2, 3, 1]);
  } else if (mv === 2) {
    // 墨色枝条 + 侧枝，花沿枝开
    for (let x = 0; x < W; x++) {
      const yb = Math.round(17 - x * 0.4 + Math.sin(x * 0.42) * 1.5);
      put(x, yb, 4);
      if (x % 3 === 0) put(x, yb + 1, 4);
    }
    for (let i = 0; i < 7; i++) put(17 + i, 11 - Math.round(i * 0.55), 4);
    drawBlossom(put, 8, 13.2, 2.9, 1, 2, 5);
    drawBlossom(put, 16.5, 10.2, 3.3, 2, 1, 5);
    drawBlossom(put, 24.5, 6.3, 2.8, 1, 3, 5);
    drawBlossom(put, 28, 10.2, 2.0, 3, 2, 5);
    scatter(5, [2, 3, 1]);
  } else {
    drawBlossom(put, 10, 8.5, 4.0, 2, 1, 5);
    drawBlossom(put, 23.5, 12, 3.0, 1, 3, 5);
    scatter(15, [1, 2, 3]);
  }
}

// ---------------------------------------------------------------------------
// 母题 18：鸟居（正面标准鸟居 + 朝阳 / 渐变天空 / 近景大鸟居 / 光环鸟居）
// ---------------------------------------------------------------------------
function drawTorii(put, cx, tY, baseY, body, shade, hd) {
  const L = cx - hd - 4, R = cx + hd + 3;
  // 翘头
  put(L - 1, tY - 1, body); put(L, tY - 1, body);
  put(R, tY - 1, body); put(R + 1, tY - 1, body);
  // 笠木（顶部横梁）+ 下缘阴影
  for (let x = L; x <= R; x++) put(x, tY, body);
  for (let x = L + 2; x <= R - 2; x++) put(x, tY + 1, shade);
  // 额束（中间小柱）
  for (let y = tY + 1; y <= tY + 4; y++) { put(cx - 1, y, shade); put(cx, y, shade); }
  // 贯（第二道横梁）
  const nukiY = tY + 4;
  for (let x = cx - hd - 2; x <= cx + hd + 1; x++) { put(x, nukiY, body); put(x, nukiY + 1, shade); }
  // 立柱
  for (let y = tY + 2; y <= baseY; y++) {
    put(cx - hd - 1, y, body); put(cx - hd, y, shade);
    put(cx + hd, y, body); put(cx + hd + 1, y, shade);
  }
  // 台石
  if (baseY + 1 < H) {
    for (let x = cx - hd - 2; x <= cx - hd + 1; x++) put(x, baseY + 1, shade);
    for (let x = cx + hd - 1; x <= cx + hd + 2; x++) put(x, baseY + 1, shade);
  }
}

function motifTorii(put, P) {
  const { seed, mv, dv } = P;
  const r = mulberry32(hash32(seed, 0x1012));
  const sunX = 8 + Math.floor(r() * 16);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (mv === 0) {
        if (Math.hypot(x + 0.5 - 16, y + 0.5 - 9.5) < 5.6) put(x, y, 3); // 鸟居背后的红日
      } else if (mv === 1) {
        if (y < 17) put(x, y, ramp([0, 2], y / 17, dv, x, y));
        if (Math.hypot(x + 0.5 - sunX, y + 0.5 - 4) < 2.2) put(x, y, 3);
      } else if (mv === 2) {
        if (Math.hypot(x + 0.5 - 6, y + 0.5 - 4.5) < 2.1) put(x, y, 3);
      } else {
        // 同心光环背景
        const d = Math.hypot(x + 0.5 - 16, y + 0.5 - 9.0);
        let c;
        if (d < 4.2) c = 3;
        else if (d < 6.0) c = mix(3, 2, 0.5, dv, x, y);
        else if (d < 7.6) c = 2;
        else if (d < 9.4) c = mix(2, 1, 0.5, dv, x, y);
        else if (d < 11.0) c = 1;
        else c = mix(1, 0, 0.6, dv, x, y);
        put(x, y, c);
      }
    }
  }
  if (mv === 0) {
    drawTorii(put, 16, 3, 15, 1, 4, 5);
    for (let x = 0; x < W; x++) { put(x, 17, mix(2, 0, 0.25, dv, x, 17)); put(x, 18, 2); }
  } else if (mv === 1) {
    drawTorii(put, 16, 3, 15, 1, 4, 5);
    for (let x = 0; x < W; x++) { put(x, 17, mix(3, 0, 0.3, dv, x, 17)); put(x, 18, mix(3, 0, 0.55, dv, x, 18)); }
  } else if (mv === 2) {
    drawTorii(put, 16, 1, 18, 1, 4, 7);
    for (let x = 0; x < W; x++) if (x < 5 || x > 26) put(x, 18, mix(2, 0, 0.4, dv, x, 18));
  } else {
    drawTorii(put, 16, 3, 15, 1, 4, 5);
    for (let x = 0; x < W; x++) { put(x, 17, mix(2, 0, 0.3, dv, x, 17)); put(x, 18, mix(2, 0, 0.6, dv, x, 18)); }
  }
}

const MOTIFS = [
  { name: 'sun', draw: motifSun },
  { name: 'waves', draw: motifWaves },
  { name: 'rings', draw: motifRings },
  { name: 'stripes', draw: motifStripes },
  { name: 'checker', draw: motifChecker },
  { name: 'grid', draw: motifGrid },
  { name: 'mountains', draw: motifMountains },
  { name: 'heart', draw: motifHeart },
  { name: 'star', draw: motifStar },
  { name: 'steps', draw: motifSteps },
  { name: 'dither', draw: motifDither },
  { name: 'blocks', draw: motifBlocks },
  { name: 'moon', draw: motifMoon },
  { name: 'vinyl', draw: motifVinyl },
  { name: 'bars', draw: motifBars },
  { name: 'fuji', draw: motifFuji },
  { name: 'sakura', draw: motifSakura },
  { name: 'torii', draw: motifTorii },
];

/** 母题名清单（按采样索引顺序；额外导出，供校验脚本统计/调试用） */
export const MOTIF_NAMES = MOTIFS.map((m) => m.name);

// ---------------------------------------------------------------------------
// 5×5 小图标（左下角；'#' = lt 亮色像素，'.' = 空）
// ---------------------------------------------------------------------------
const ICONS = [
  ['..##.', '..#.#', '..#..', '..#..', '.##..'], // 音符
  ['.#.#.', '#####', '#####', '.###.', '..#..'], // 爱心
  ['..#..', '.#.#.', '#####', '.###.', '.#.#.'], // 星星
  ['..#..', '.###.', '#####', '.###.', '..#..'], // 钻石
  ['.###.', '#...#', '#.#.#', '#...#', '.###.'], // 唱片
  ['#.#.#', '#.#.#', '#####', '#####', '.....'], // 皇冠
  ['.###.', '##...', '##...', '##...', '.###.'], // 月牙
  ['..#..', '..#..', '.###.', '#####', '.###.'], // 水滴
  ['..#..', '..#..', '##.##', '..#..', '..#..'], // 四芒星
  ['.#.#.', '#####', '.###.', '..#..', '..#..'], // 樱花
];

// ---------------------------------------------------------------------------
// 像素写入小工具（RGBA 缓冲，alpha 恒 255）
// ---------------------------------------------------------------------------
function setPx(buf, x, y, rgb) {
  if (x < 0 || x >= W || y < 0 || y >= COVER_SIZE) return;
  const o = (y * W + x) * 4;
  buf[o] = rgb[0]; buf[o + 1] = rgb[1]; buf[o + 2] = rgb[2]; buf[o + 3] = 255;
}

// 圆角小底牌：w×h 方块切掉四个角
function roundBadge(buf, x0, y0, w, h, rgb) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const cornerX = x === x0 || x === x0 + w - 1;
      const cornerY = y === y0 || y === y0 + h - 1;
      if (cornerX && cornerY) continue;
      setPx(buf, x, y, rgb);
    }
  }
}

// 3×5 字体 1 倍小字（字间距 1px；只用于序号 / 背面编号，字符都是 3 列宽，不要传 #）
export function drawSmallText(buf, text, x0, y0, rgb) {
  for (let i = 0; i < text.length; i++) {
    const g = FONT[text[i]] || BLANK_GLYPH;
    const gx = x0 + i * 4;
    for (let row = 0; row < 5; row++) {
      const line = g[row];
      for (let col = 0; col < 3; col++) {
        if (line[col] === '#') setPx(buf, gx + col, y0 + row, rgb);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 对外主函数
// ---------------------------------------------------------------------------

/**
 * 把一张封面画进 buf。
 * @param {Uint8ClampedArray} buf 长度 32*32*4，RGBA，行优先，y=0 是最上面一行；写满全部 1024 个像素，alpha 恒为 255
 * @param {{index:number,id:number,size:number,seed:number}} album
 * @param {number} k 0 起始的序号（0..size-1），封面上显示 k+1
 */
export function drawCover(buf, album, k) {
  const pal = albumPalette(album);
  const seed = album.seed >>> 0;

  // —— 1. 顶部编号条（y=0..12）——
  const bar = pal.bar, txt = pal.text, c2 = pal.c2;
  for (let y = 0; y < TOP; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      buf[o] = bar[0]; buf[o + 1] = bar[1]; buf[o + 2] = bar[2]; buf[o + 3] = 255;
    }
  }
  // 专辑编号 3 位数字：3×5 字体 2 倍放大（每字 6×10，字间 2px，共 22px），x=5..26 / y=1..10
  // 条里不放 # 号：5 列宽的 # 在 2 倍下要 10px，32px 的条放不下「#123」（34px）；
  // 3 列宽的 # 在 3×5 网格里读起来像 H。# 号只出现在专辑标签上。
  const label = String(album.id).padStart(3, '0');
  for (let i = 0; i < 3; i++) {
    const g = FONT[label[i]] || BLANK_GLYPH;
    const gx = 5 + i * 8;
    for (let row = 0; row < 5; row++) {
      const line = g[row];
      for (let col = 0; col < 3; col++) {
        if (line[col] !== '#') continue;
        for (let sy = 0; sy < 2; sy++) {
          for (let sx = 0; sx < 2; sx++) {
            const o = ((1 + row * 2 + sy) * W + (gx + col * 2 + sx)) * 4;
            buf[o] = txt[0]; buf[o + 1] = txt[1]; buf[o + 2] = txt[2]; buf[o + 3] = 255;
          }
        }
      }
    }
  }
  // y=11 留白（已是 bar）；y=12 用 c2 画 1px 分隔线
  for (let x = 0; x < W; x++) {
    const o = (12 * W + x) * 4;
    buf[o] = c2[0]; buf[o + 1] = c2[1]; buf[o + 2] = c2[2]; buf[o + 3] = 255;
  }

  // —— 2. 每张唱片的变体轴（专辑级偏移由 seed 决定，保证同专辑有不同顺序）——
  const vr = mulberry32(hash32(seed, 0x766172)); // "var"
  const varOff = Math.floor(vr() * 4);
  const dithOff = Math.floor(vr() * 4);
  const iconOff = Math.floor(vr() * ICONS.length);
  const colOff = Math.floor(vr() * 3);
  const flipOff = Math.floor(vr() * 3);
  const mv = (k + varOff) & 3;               // 构图变体（周期 4）
  const dv = (k + dithOff) & 3;              // 抖动图案（周期 4）
  const cm = (k + colOff) % 3;               // c1/c2/c3 角色轮换（周期 3）
  // 母题水平镜像（周期 3）：与构图变体错开周期 —— 相差 4 或 8 的两张构图相同，
  // 但镜像与颜色轮换一定不同，保证同专辑任意两张差异足够大。
  const flip = ((k + flipOff) % 3) === 0;
  const iconIdx = (k + iconOff) % ICONS.length;

  // 角色色：同一专辑调色板不变，只是 c1/c2/c3 在母题里的分工轮换
  const baseC = [pal.c1, pal.c2, pal.c3];
  const cols = [pal.bg, baseC[cm], baseC[(cm + 1) % 3], baseC[(cm + 2) % 3], pal.dk, pal.lt];

  // —— 3. 母题（画进 32×19 的局部索引缓冲）——
  const motifIdx = hash32(seed, 0x6d6f74) % MOTIFS.length; // "mot"
  const local = new Uint8Array(W * H);
  const put = (x, y, c) => {
    if (x >= 0 && x < W && y >= 0 && y < H) local[y * W + x] = c;
  };
  const get = (x, y) => (x >= 0 && x < W && y >= 0 && y < H ? local[y * W + x] : 0);
  MOTIFS[motifIdx].draw(put, { seed, k, mv, dv, get });

  // 写入画面区（flip 时水平镜像；图标与序号在之后叠加、不受镜像影响）
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const c = cols[local[row + (flip ? W - 1 - x : x)]];
      const o = ((TOP + y) * W + x) * 4;
      buf[o] = c[0]; buf[o + 1] = c[1]; buf[o + 2] = c[2]; buf[o + 3] = 255;
    }
  }

  // —— 4. 左下角 5×5 小图标（7×7 墨色圆角小底牌）——
  const ipx = 1, ipy = 24;
  roundBadge(buf, ipx, ipy, 7, 7, pal.dk);
  const mask = ICONS[iconIdx];
  for (let my = 0; my < 5; my++) {
    for (let mx = 0; mx < 5; mx++) {
      if (mask[my][mx] === '#') setPx(buf, ipx + 1 + mx, ipy + 1 + my, pal.lt);
    }
  }

  // —— 5. 右下角序号小底牌（k+1/size，3×5 字体 1 倍）——
  const serial = `${k + 1}/${album.size}`;
  const sw = serial.length * 3 + (serial.length - 1);
  const bw = sw + 2;
  const bx = 31 - bw; // 右缘 x=30 → 左缘 = 30 - bw + 1
  const by = 24;
  roundBadge(buf, bx, by, bw, 7, pal.dk);
  drawSmallText(buf, serial, bx + 1, by + 1, pal.lt);
}

/**
 * 生成封面图集缓冲。
 * @param {Array} albums 长度 480，元素含 {index,id,size,seed,first}，first = 该专辑第一张唱片的全局序号（0 起）
 * @param {number} [atlasSize=2048]
 * @param {number} [pitch=34] 32 + 四周各 1px 边距
 * @returns {{data: Uint8Array, uvOf: (recordIndex:number)=>[number,number]}}
 */
export function buildCoverAtlasData(albums, atlasSize = 2048, pitch = 34) {
  const data = new Uint8Array(atlasSize * atlasSize * 4);
  // 整张图集先填不透明墨色 #2B2B2B（未用格子与尾部留边自然都是墨色）
  for (let i = 0; i < data.length; i += 4) {
    data[i] = INK[0]; data[i + 1] = INK[1]; data[i + 2] = INK[2]; data[i + 3] = 255;
  }
  const cols = Math.max(1, Math.floor(atlasSize / pitch)); // 默认 2048/34 → 60 列
  const cover = new Uint8ClampedArray(COVER_SIZE * COVER_SIZE * 4);
  for (let ai = 0; ai < albums.length; ai++) {
    const album = albums[ai];
    const first = album.first | 0;
    const size = album.size | 0;
    for (let k = 0; k < size; k++) {
      const r = first + k;
      const cx = r % cols;
      const cy = Math.floor(r / cols);
      const ox = cx * pitch, oy = cy * pitch;
      drawCover(cover, album, k);
      // 写入 pitch×pitch 格子：画面在 [ox+1, ox+33)，四周 1px 边距复制画面最外圈像素
      for (let j = 0; j < pitch; j++) {
        const dy = oy + j;
        if (dy >= atlasSize) break;
        const sy = clamp(j - 1, 0, COVER_SIZE - 1);
        for (let i = 0; i < pitch; i++) {
          const dx = ox + i;
          if (dx >= atlasSize) break;
          const sx = clamp(i - 1, 0, COVER_SIZE - 1);
          const so = (sy * COVER_SIZE + sx) * 4;
          const dofs = (dy * atlasSize + dx) * 4;
          data[dofs] = cover[so];
          data[dofs + 1] = cover[so + 1];
          data[dofs + 2] = cover[so + 2];
          data[dofs + 3] = cover[so + 3];
        }
      }
    }
  }
  const uvOf = (recordIndex) => {
    const cx = recordIndex % cols;
    const cy = Math.floor(recordIndex / cols);
    return [(cx * pitch + 1) / atlasSize, 1 - (cy * pitch + 1 + COVER_SIZE) / atlasSize];
  };
  return { data, uvOf };
}
