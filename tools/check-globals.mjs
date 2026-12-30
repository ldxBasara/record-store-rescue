// 检查源码里有没有「裸引用一个 window 上的原生方法」。
//
// 坑（M6 演示模式）：update() 里写了 stop('done')，但 stop 只是返回对象的属性、作用域里没有这个函数，
// 于是解析到了 window.stop()——一个不报错的无害原生函数，演示永远停不下来。
// 浏览器原生方法（stop / start / open / close / print / find / focus / blur / scroll / alert …）在作用域里
// 没有同名声明时不会抛 ReferenceError，而是静默调用 window 上的那个，bug 极难发现。
//
// 做法：用 esbuild 的 define 把这些名字替换成不存在的哨兵标识符（只替换未被局部声明遮蔽的裸引用，
// 不影响 a.stop() 这种属性调用），再在产物里找哨兵。btoa / atob 是项目有意使用的全局，在白名单里。
//
// 用法：node tools/check-globals.mjs   （退出码 0 = 干净）

import { build } from 'esbuild';

const NAMES = [
  'stop', 'start', 'open', 'close', 'print', 'find', 'focus', 'blur', 'scroll',
  'alert', 'confirm', 'prompt', 'scrollTo', 'scrollBy', 'moveTo', 'moveBy', 'resizeTo', 'resizeBy',
  'matchMedia', 'getSelection', 'postMessage', 'queueMicrotask', 'reportError', 'structuredClone',
  'captureEvents', 'releaseEvents',
];
const ALLOWED = new Set(['btoa', 'atob']); // src/util/base64.js 有意使用

const define = {};
for (const n of [...NAMES, ...ALLOWED]) define[n] = `__NO_GLOBAL_${n}__`;

const result = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  write: false,
  format: 'esm',
  define,
  external: ['three', '@dimforge/rapier3d-compat'],
  logLevel: 'error',
});

const code = result.outputFiles[0].text;
const hits = new Map();
for (const m of code.matchAll(/__NO_GLOBAL_(\w+)__/g)) {
  if (!hits.has(m[1])) hits.set(m[1], m.index);
}

const bad = [...hits.keys()].filter((n) => !ALLOWED.has(n));
const allowed = [...hits.keys()].filter((n) => ALLOWED.has(n));
for (const n of allowed) console.log(`  有意使用：${n}`);
if (bad.length === 0) {
  console.log(`✓ 干净：${NAMES.length} 个危险全局名都没有被裸引用`);
  process.exit(0);
}
for (const n of bad) {
  const i = hits.get(n);
  console.log(`✗ 裸引用了 window.${n}()：` + JSON.stringify(code.slice(Math.max(0, i - 80), i + 40)));
}
console.log('  作用域里没有同名函数时，这些调用会静默走到浏览器原生方法上。');
process.exit(1);
