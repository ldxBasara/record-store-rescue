// M4 验收 C：提示② 7–9 级的槽位编号面片真的画出来了，而且画的是 1..10 里对的那一个。
// 手段：把编号面片按 24×16 网格采样，逐点用 gl.readPixels 读像素（?debug=1 保留绘制缓冲），
// 米白（奶油色）像素记 '#'，输出点阵 —— 数字形状直接可读，不靠「实例矩阵 / UV 对不对」推断。
// run_script 的函数体：page / assert / console 在作用域内。
const out = { cases: [] };

await page.evaluate(() => {
  const R = window.__rsr;
  const cam = R.gfx.camera;
  const e = cam.matrixWorldInverse.elements;
  const p = cam.projectionMatrix.elements;
  const CREAM = (r, g, b) => r > 225 && g > 215 && b > 195;
  window.__t = {
    project(x, y, z) {
      const vx = e[0] * x + e[4] * y + e[8] * z + e[12];
      const vy = e[1] * x + e[5] * y + e[9] * z + e[13];
      const vz = e[2] * x + e[6] * y + e[10] * z + e[14];
      const vw = e[3] * x + e[7] * y + e[11] * z + e[15];
      const cx = p[0] * vx + p[4] * vy + p[8] * vz + p[12] * vw;
      const cy = p[1] * vx + p[5] * vy + p[9] * vz + p[13] * vw;
      const cw = p[3] * vx + p[7] * vy + p[11] * vz + p[15] * vw;
      return [cx / cw / 2 + 0.5, 1 - (cy / cw / 2 + 0.5)];
    },
    /** 读屏幕上一小块，返回米白像素数 */
    creamAt(sx, sy, half) {
      const gl = R.gfx.renderer.getContext();
      const W = gl.drawingBufferWidth;
      const H = gl.drawingBufferHeight;
      const size = half * 2 + 1;
      const buf = new Uint8Array(size * size * 4);
      gl.readPixels(sx - half, H - 1 - sy - half, size, size, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      let cream = 0;
      for (let i = 0; i < size * size; i++) if (CREAM(buf[i * 4], buf[i * 4 + 1], buf[i * 4 + 2])) cream++;
      return cream;
    },
    /** 把编号面片按 cols×rows 采样成点阵（'#' = 米白） */
    bitmapOfNum(cols = 24, rows = 16) {
      const gl = R.gfx.renderer.getContext();
      const W = gl.drawingBufferWidth;
      const H = gl.drawingBufferHeight;
      const m = R.highlight.num.matrixWorld.elements;
      const lines = [];
      let total = 0;
      for (let j = 0; j < rows; j++) {
        const v = 0.5 - (j + 0.5) / rows; // 上 → 下
        let line = '';
        for (let i = 0; i < cols; i++) {
          const u = (i + 0.5) / cols - 0.5;
          const x = m[12] + m[0] * u + m[4] * v;
          const y = m[13] + m[1] * u + m[5] * v;
          const z = m[14] + m[2] * u + m[6] * v;
          const [nx, ny] = this.project(x, y, z);
          const sx = Math.round(nx * W);
          const sy = Math.round(ny * H);
          if (sx < 3 || sy < 3 || sx > W - 4 || sy > H - 4) {
            line += '?';
            continue;
          }
          const c = this.creamAt(sx, sy, 1);
          if (c >= 2) {
            line += '#';
            total++;
          } else line += '.';
        }
        lines.push(line);
      }
      return { total, lines };
    },
    lookAtSlot(r, d = 0.7) {
      const sp = R.layout.slotPoses;
      const f = R.layout.faces[R.layout.slotFace[r]];
      const ex = sp[r * 7] + f.n[0] * d;
      const ez = sp[r * 7 + 2] + f.n[2] * d;
      const dx = sp[r * 7] - ex;
      const dy = sp[r * 7 + 1] - 1.6;
      const dz = sp[r * 7 + 2] - ez;
      const L = Math.hypot(dx, dy, dz);
      R.player.setPose(ex, ez, Math.atan2(-dx, -dz), Math.asin(dy / L));
    },
  };
});

// 挑一张 10 张专辑的唱片（k = 0..9 都能试）
const album = await page.evaluate(() => window.__rsr.catalog.albums.findIndex((a) => a.size === 10));
const first = await page.evaluate((a) => window.__rsr.catalog.albums[a].first, album);
out.album = { index: album, first };

for (let k = 0; k < 10; k++) {
  const r = first + k;
  const ok = await page.evaluate((rr) => {
    const R = window.__rsr;
    if (R.state[rr] !== 0) return false;
    return R.actions.pickGround(rr);
  }, r);
  await page.waitForTimeout(350);
  if (!ok) {
    out.cases.push({ k, r, skipped: '这张不在地上' });
    continue;
  }
  await page.evaluate((rr) => {
    window.__rsr.skills.level.hint = 9;
    window.__t.lookAtSlot(rr);
  }, r);
  await page.waitForTimeout(200);
  // 走真实的技能入口，等几帧让 setTarget 跑起来
  await page.evaluate(() => window.__rsr.skills.castHint2());
  await page.waitForTimeout(400);
  const res = await page.evaluate(() => {
    const R = window.__rsr;
    const nu = R.highlight.num.position;
    const [nx, ny] = window.__t.project(nu.x, nu.y, nu.z);
    const gl = R.gfx.renderer.getContext();
    return {
      numVisible: R.highlight.num.visible,
      planeScale: R.highlight.plane.scale.toArray().map((v) => +v.toFixed(3)),
      centerPx: [Math.round(nx * gl.drawingBufferWidth), Math.round(ny * gl.drawingBufferHeight)],
      buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      uv: Array.from(R.highlight.num.geometry.attributes.uv.array).map((v) => +v.toFixed(4)),
      bitmap: window.__t.bitmapOfNum(),
    };
  });
  out.cases.push({ k, r, expect: k + 1, ...res });
  if (k === 0 || k === 9) await page.screenshot({ label: `m4-hint2-num${k + 1}` });
  // 把手清空，并把冷却 / 显示时长推进完（测试手段，不改玩法）
  await page.evaluate(() => window.__rsr.actions.drop());
  await page.waitForTimeout(200);
  await page.evaluate(() => window.__rsr.skills.update(20));
  await page.waitForTimeout(120);
}

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
