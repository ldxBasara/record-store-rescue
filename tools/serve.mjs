// 本地静态服务：只提供 dist/ 目录，给内置浏览器实开验收用。
// 用法：node tools/serve.mjs   （端口默认 8791，可用 PORT 环境变量改）

import http from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const outDir = path.resolve(root, '..', 'tools', 'out');
const port = Number(process.env.PORT || 8791);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
};

http
  .createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      // 验收用：把运行期位姿（Float32，N × 7）存到 tools/out/，给 tools/check-poses.mjs 复核
      if (req.method === 'POST' && url.pathname === '/__dump') {
        const name = path.basename(url.searchParams.get('name') || 'poses.bin');
        if (!/^[A-Za-z0-9._-]+$/.test(name)) {
          res.writeHead(400).end('bad name');
          return;
        }
        const chunks = [];
        for await (const c of req) chunks.push(c);
        await mkdir(outDir, { recursive: true });
        await writeFile(path.join(outDir, name), Buffer.concat(chunks));
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }).end('ok');
        return;
      }
      let p = decodeURIComponent(url.pathname);
      if (p === '/') p = '/record-store-rescue.html';
      const file = path.join(root, path.normalize(p));
      if (!file.startsWith(root + path.sep)) {
        res.writeHead(403).end();
        return;
      }
      const data = await readFile(file);
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('404');
    }
  })
  .listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
