// 把 tools/sculta/*.glb 转成内联几何模块 src/gfx/decor-geometry.js（生成物，请勿手改）。
// 用法：node tools/sculta-to-geometry.mjs
//
// 为什么不让浏览器直接加载 GLB：交付物是单个 HTML、零外部请求，引入 GLTFLoader 既费体积又多一层异步。
// sculta 导出的 GLB 已经是 Y 向上、米制、每个部件一个 mesh（位置 + 法线 + 索引），
// 这里只做「解析 → base64 内联」，运行时用 decodeFloat32 / decodeUint8 还原成 BufferGeometry。
// 只导出 PARTS 里点名的部件（neko.glb 里还留着并集前的中间件，不需要）。

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, 'tools', 'sculta');
const out = path.join(root, 'src', 'gfx', 'decor-geometry.js');

/** 文件 → 要导出的部件名 */
const PARTS = {
  'pot-large.glb': ['pot', 'saucer'],
  'pot-small.glb': ['pot'],
  'basket.glb': ['basket'],
  'lantern.glb': ['foot', 'paper', 'cap'],
  'pendant.glb': ['shade'],
  'chochin.glb': ['paper', 'cap_top', 'cap_bottom'],
  'neko.glb': ['cat', 'collar', 'coin'],
};

function readGlb(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('不是 GLB');
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  const bin = buf.subarray(binStart);
  return { json, bin };
}

function accessor(json, bin, index) {
  const a = json.accessors[index];
  const bv = json.bufferViews[a.bufferView];
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const type = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array }[a.componentType];
  if (!comps || !type) throw new Error(`不支持的 accessor：${a.type} / ${a.componentType}`);
  const bytes = new Uint8Array(bin.buffer, bin.byteOffset + (bv.byteOffset || 0), bv.byteLength);
  // 复制一份，保证字节对齐（GLB 的 bufferView 起点按 4 字节对齐，这里再保险一次）
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return { data: new type(copy.buffer, 0, a.count * comps), count: a.count, comps };
}

/**
 * 节点变换（平移 / 旋转 / 缩放）就地烘进顶点。
 * sculta 会把几何相同的部件合并成一个 mesh、只在节点上挂变换（chochin 的上下盖、neko 的双耳都是这样），
 * 所以不能只读 accessor、必须把节点变换算进去，否则部件会跑到原点。
 */
function bakeNodeTransform(node, pos, nor) {
  const t = node.translation || [0, 0, 0];
  const q = node.rotation || [0, 0, 0, 1];
  const s = node.scale || [1, 1, 1];
  const [qx, qy, qz, qw] = q;
  // 旋转矩阵
  const r00 = 1 - 2 * (qy * qy + qz * qz);
  const r01 = 2 * (qx * qy - qz * qw);
  const r02 = 2 * (qx * qz + qy * qw);
  const r10 = 2 * (qx * qy + qz * qw);
  const r11 = 1 - 2 * (qx * qx + qz * qz);
  const r12 = 2 * (qy * qz - qx * qw);
  const r20 = 2 * (qx * qz - qy * qw);
  const r21 = 2 * (qy * qz + qx * qw);
  const r22 = 1 - 2 * (qx * qx + qy * qy);
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i] * s[0];
    const y = pos[i + 1] * s[1];
    const z = pos[i + 2] * s[2];
    pos[i] = r00 * x + r01 * y + r02 * z + t[0];
    pos[i + 1] = r10 * x + r11 * y + r12 * z + t[1];
    pos[i + 2] = r20 * x + r21 * y + r22 * z + t[2];
    // 法线：先按 1/s 缩放（逆转置），再旋转、归一化
    const nx = nor[i] / s[0];
    const ny = nor[i + 1] / s[1];
    const nz = nor[i + 2] / s[2];
    let ax = r00 * nx + r01 * ny + r02 * nz;
    let ay = r10 * nx + r11 * ny + r12 * nz;
    let az = r20 * nx + r21 * ny + r22 * nz;
    const len = Math.hypot(ax, ay, az) || 1;
    ax /= len;
    ay /= len;
    az /= len;
    nor[i] = ax;
    nor[i + 1] = ay;
    nor[i + 2] = az;
  }
}

const b64 = (ta) => {
  const bytes = new Uint8Array(ta.buffer, ta.byteOffset, ta.byteLength);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return Buffer.from(s, 'binary').toString('base64');
};

const entries = [];
for (const [file, names] of Object.entries(PARTS)) {
  const { json, bin } = readGlb(await readFile(path.join(srcDir, file)));
  const byName = new Map(json.nodes.filter((n) => n.mesh !== undefined).map((n) => [n.name, n]));
  for (const name of names) {
    const node = byName.get(name);
    if (!node) throw new Error(`${file} 里没有部件 ${name}（有：${[...byName.keys()].join(', ')}）`);
    const prim = json.meshes[node.mesh].primitives[0];
    const pos = accessor(json, bin, prim.attributes.POSITION);
    const nor = accessor(json, bin, prim.attributes.NORMAL);
    const idx = accessor(json, bin, prim.indices);
    if (pos.count !== nor.count) throw new Error(`${file}/${name} 位置与法线顶点数不一致`);
    bakeNodeTransform(node, pos.data, nor.data);
    // 包围盒：运行时用它做碰撞体与摆放高度的换算
    let minY = Infinity;
    let maxY = -Infinity;
    let maxR = 0;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.data[i * 3 + 1];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      const r = Math.hypot(pos.data[i * 3], pos.data[i * 3 + 2]);
      if (r > maxR) maxR = r;
    }
    entries.push({
      key: `${file.replace('.glb', '').replace(/-/g, '_')}_${name}`,
      file,
      name,
      verts: pos.count,
      tris: idx.count / 3,
      minY,
      maxY,
      maxR,
      pos: b64(pos.data),
      nor: b64(nor.data),
      idx: b64(idx.data),
    });
  }
}

const lines = [];
lines.push('// 由 tools/sculta-to-geometry.mjs 生成，请勿手改。重新生成：node tools/sculta-to-geometry.mjs');
lines.push('// 源文件：tools/sculta/*.sculta（sculta 严格校验通过后导出 GLB，再转成内联几何）。');
lines.push('// 单位：米；Y 向上；每个部件 = { verts, tris, minY, maxY, maxR, pos, nor, idx }（pos / nor / idx 是 base64）。');
lines.push('import * as THREE from \'three\';');
lines.push('import { decodeFloat32, decodeUint8 } from \'../util/base64.js\';');
lines.push('');
lines.push('const RAW = {');
for (const e of entries) {
  lines.push(`  ${e.key}: {`);
  lines.push(`    verts: ${e.verts}, tris: ${e.tris}, minY: ${e.minY.toFixed(4)}, maxY: ${e.maxY.toFixed(4)}, maxR: ${e.maxR.toFixed(4)},`);
  lines.push(`    pos: '${e.pos}',`);
  lines.push(`    nor: '${e.nor}',`);
  lines.push(`    idx: '${e.idx}',`);
  lines.push('  },');
}
lines.push('};');
lines.push('');
lines.push('/** 部件名 → { geometry（带索引的 BufferGeometry，位置 + 法线）, minY, maxY, maxR } */');
lines.push('export const DECOR_PARTS = {};');
lines.push('for (const [key, r] of Object.entries(RAW)) {');
lines.push('  const g = new THREE.BufferGeometry();');
lines.push('  g.setAttribute(\'position\', new THREE.BufferAttribute(decodeFloat32(r.pos), 3));');
lines.push('  g.setAttribute(\'normal\', new THREE.BufferAttribute(decodeFloat32(r.nor), 3));');
lines.push('  const idx = decodeUint8(r.idx);');
lines.push('  g.setIndex(new THREE.BufferAttribute(new Uint16Array(idx.buffer, idx.byteOffset, idx.byteLength / 2), 1));');
lines.push('  DECOR_PARTS[key] = { geometry: g, minY: r.minY, maxY: r.maxY, maxR: r.maxR };');
lines.push('}');
lines.push('');

const text = lines.join('\n');
await writeFile(out, text);
console.log(`写入 ${path.relative(root, out)}（${(text.length / 1024).toFixed(1)} KB，${entries.length} 个部件）`);
for (const e of entries) {
  console.log(`  ${e.key.padEnd(26)} V=${String(e.verts).padStart(4)} F=${String(e.tris).padStart(4)}  y ${e.minY.toFixed(3)}..${e.maxY.toFixed(3)}  r ${e.maxR.toFixed(3)}`);
}
