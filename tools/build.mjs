// 打包：src/main.js（含 three / Rapier）+ style.css + index.html 模板 → dist/record-store-rescue.html
// 用法：node tools/build.mjs [--dev]
//   --dev  不压缩，便于调试；默认压缩。
// 产物自检：体积 ≤ 6 MB、没有任何外链资源（脚本 / 样式 / 图片 / 字体 / iframe）。

import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dev = process.argv.includes('--dev');
const out = path.join(root, 'dist', 'record-store-rescue.html');

const result = await build({
  entryPoints: [path.join(root, 'src', 'main.js')],
  bundle: true,
  format: 'iife',
  write: false,
  target: ['es2020'],
  minify: !dev,
  legalComments: 'none',
  logLevel: 'warning',
});

// 内联脚本里不能出现字面量 </script
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = await readFile(path.join(root, 'src', 'ui', 'style.css'), 'utf8');
const tpl = await readFile(path.join(root, 'src', 'index.html'), 'utf8');
for (const mark of ['/*__CSS__*/', '/*__JS__*/']) {
  if (!tpl.includes(mark)) throw new Error(`index.html 缺少占位符 ${mark}`);
}
// 用函数形式替换，避免脚本里的 $& 之类被当成替换模式
const html = tpl.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);

await mkdir(path.dirname(out), { recursive: true });
await writeFile(out, html);

// ── 自检 ──
const problems = [];
const size = Buffer.byteLength(html);
const mb = size / 1048576;
if (size > 6 * 1048576) problems.push(`体积 ${mb.toFixed(2)} MB 超过 6 MB 上限`);
const banned = [
  [/<script[^>]+\bsrc\s*=/i, '外链脚本'],
  [/<link\b[^>]*\bhref\s*=/i, '外链样式 / 预加载'],
  [/<img\b[^>]*\bsrc\s*=\s*["']?(?:https?:)?\/\//i, '外链图片'],
  [/@import\s/i, 'CSS @import'],
  [/url\(\s*["']?(?:https?:)?\/\//i, 'CSS 外链 url()'],
  [/@font-face/i, '外部字体'],
  [/<iframe\b/i, 'iframe'],
  [/\bimportScripts\s*\(/, 'importScripts'],
];
for (const [re, what] of banned) {
  if (re.test(html)) problems.push(`发现${what}`);
}

console.log(`产物 ${path.relative(root, out)}`);
console.log(`  体积 ${mb.toFixed(2)} MB（脚本 ${(Buffer.byteLength(js) / 1048576).toFixed(2)} MB，样式 ${(Buffer.byteLength(css) / 1024).toFixed(1)} KB）`);
console.log(`  模式 ${dev ? '开发（未压缩）' : '发布（已压缩）'}`);
if (problems.length) {
  for (const p of problems) console.error('  ✗ ' + p);
  process.exit(1);
}
console.log('  ✓ 自检通过：体积达标、无外链');
