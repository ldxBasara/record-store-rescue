// 最小 PNG 编码器：只依赖 node:zlib，输出 8 位 RGBA（color type 6）真彩 PNG。
// 用途：校验脚本把像素封面拼成 contact sheet 落盘预览，不引入任何第三方依赖。

import zlib from 'node:zlib';
import fs from 'node:fs';

// CRC-32（PNG 规范：多项式 0xEDB88320，反射实现）
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf, start = 0, end = buf.length) {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// 组装一个 PNG chunk：长度(4) + 类型(4) + 数据 + CRC(4)
function chunk(type, data) {
  const len = data.length;
  const out = Buffer.allocUnsafe(12 + len);
  out.writeUInt32BE(len, 0);
  out.write(type, 4, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out, 4, 8 + len), 8 + len);
  return out;
}

/**
 * 把 RGBA 像素缓冲编码为 PNG 文件字节。
 * @param {number} width
 * @param {number} height
 * @param {Uint8Array|Uint8ClampedArray} rgba 长度必须为 width*height*4，行优先，y=0 为最上面一行
 * @returns {Buffer} 完整 PNG 文件内容
 */
export function encodePng(width, height, rgba) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error(`encodePng: 尺寸非法 ${width}x${height}`);
  }
  if (rgba.length !== width * height * 4) {
    throw new Error(`encodePng: 缓冲长度 ${rgba.length} != ${width}x${height}x4`);
  }
  const stride = width * 4;
  // 每条扫描线前加 1 字节过滤器类型（0 = None）
  const raw = Buffer.allocUnsafe((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const dst = y * (stride + 1);
    raw[dst] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), dst + 1);
  }
  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // color type: RGBA
  ihdr[10] = 0; // compression: deflate
  ihdr[11] = 0; // filter: adaptive
  ihdr[12] = 0; // interlace: none
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

/**
 * 编码并写入 PNG 文件。
 * @returns {number} 写入的字节数
 */
export function writePng(filePath, width, height, rgba) {
  const png = encodePng(width, height, rgba);
  fs.writeFileSync(filePath, png);
  return png.length;
}
