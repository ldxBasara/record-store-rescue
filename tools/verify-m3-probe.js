// M3 验收 F：整辑完成后，用像素探针确认「已整理」标记真的画在屏幕上（而不是被标签条板埋住）。
// run_script 的函数体：page / assert / console 在作用域内。
const out = {};

await page.evaluate(() => {
  const R = window.__rsr;
  const EYE = 1.6;
  const inCollider = (x, z, pad) =>
    R.layout.colliders.some((c) => x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad);
  const inBounds = (x, z, pad) => {
    const b = R.layout.bounds;
    return x > b.minX + pad && x < b.maxX - pad && z > b.minZ + pad && z < b.maxZ - pad;
  };
  const center = () => {
    const r = document.getElementById('scene').getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };
  const fire = (type, target) => {
    const [x, y] = center();
    target.dispatchEvent(new MouseEvent(type, { button: 0, clientX: x, clientY: y, bubbles: true }));
  };
  window.__t = {
    aimSlot(s) {
      const p = R.layout.slotPoses;
      const px = p[s * 7];
      const py = p[s * 7 + 1];
      const pz = p[s * 7 + 2];
      const f = R.layout.faces[R.layout.slotFace[s]];
      for (const d of [1.2, 0.9, 0.7, 1.5, 1.8, 0.55]) {
        const ex = px + f.n[0] * d;
        const ez = pz + f.n[2] * d;
        if (!inBounds(ex, ez, 0.3) || inCollider(ex, ez, 0.3)) continue;
        const dx = px - ex;
        const dy = py - EYE;
        const dz = pz - ez;
        const L = Math.hypot(dx, dy, dz);
        const t = R.aim.resolve(ex, EYE, ez, dx / L, dy / L, dz / L, 3.0);
        if (t.kind === 'slot' && t.slot === s) {
          R.player.setPose(ex, ez, Math.atan2(-dx, -dz), Math.asin(dy / L));
          return { d };
        }
      }
      return null;
    },
    aimRecord(r) {
      const p = new Float32Array(7);
      R.physics.poseOf(r, p);
      const px = p[0];
      const py = p[1];
      const pz = p[2];
      for (const d of [0.8, 1.0, 1.2, 0.6, 1.4, 1.6]) {
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const ex = px + Math.cos(a) * d;
          const ez = pz + Math.sin(a) * d;
          if (!inBounds(ex, ez, 0.3) || inCollider(ex, ez, 0.3)) continue;
          const dx = px - ex;
          const dy = py - EYE;
          const dz = pz - ez;
          const L = Math.hypot(dx, dy, dz);
          if (L > 2.9) continue;
          const t = R.aim.resolve(ex, EYE, ez, dx / L, dy / L, dz / L, 3.0);
          if (t.kind === 'record' && t.index === r) {
            R.player.setPose(ex, ez, Math.atan2(-dx, -dz), Math.asin(dy / L));
            return { d, i };
          }
        }
      }
      return null;
    },
    down() {
      fire('mousedown', document.getElementById('scene'));
    },
    up() {
      fire('mouseup', window);
    },
    tap() {
      this.down();
      this.up();
    },
    lookAt(x, y, z, n, dist) {
      const ex = x + n[0] * dist;
      const ez = z + n[1] * dist;
      const dx = x - ex;
      const dy = y - 1.6;
      const dz = z - ez;
      const L = Math.hypot(dx, dy, dz);
      R.player.setPose(ex, ez, Math.atan2(-dx, -dz), Math.asin(dy / L));
    },
    /** 世界坐标 → 屏幕像素 + 该处一小块的像素直方图 */
    probe(x, y, z, half = 7) {
      const cam = R.gfx.camera;
      const e = cam.matrixWorldInverse.elements;
      const p = cam.projectionMatrix.elements;
      const vx = e[0] * x + e[4] * y + e[8] * z + e[12];
      const vy = e[1] * x + e[5] * y + e[9] * z + e[13];
      const vz = e[2] * x + e[6] * y + e[10] * z + e[14];
      const vw = e[3] * x + e[7] * y + e[11] * z + e[15];
      const cx = p[0] * vx + p[4] * vy + p[8] * vz + p[12] * vw;
      const cy = p[1] * vx + p[5] * vy + p[9] * vz + p[13] * vw;
      const cw = p[3] * vx + p[7] * vy + p[11] * vz + p[15] * vw;
      const nx = cx / cw / 2 + 0.5;
      const ny = 1 - (cy / cw / 2 + 0.5);
      const gl = R.gfx.renderer.getContext();
      const W = gl.drawingBufferWidth;
      const H = gl.drawingBufferHeight;
      const sx = Math.round(nx * W);
      const sy = Math.round(ny * H);
      const size = half * 2 + 1;
      const buf = new Uint8Array(size * size * 4);
      gl.readPixels(sx - half, H - 1 - sy - half, size, size, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      const hist = {};
      for (let i = 0; i < size * size; i++) {
        const key = [buf[i * 4], buf[i * 4 + 1], buf[i * 4 + 2]].map((v) => v.toString(16).padStart(2, '0')).join('');
        hist[key] = (hist[key] || 0) + 1;
      }
      const top = Object.entries(hist).sort((a, b) => b[1] - a[1]).slice(0, 6);
      return { ndc: [+nx.toFixed(4), +ny.toFixed(4)], px: [sx, sy], buffer: [W, H], top };
    },
  };
});

const info = await page.evaluate(() => {
  const R = window.__rsr;
  const A = R.catalog.albums.findIndex((a) => a.size === 5);
  return { A, first: R.catalog.albums[A].first, size: R.catalog.albums[A].size };
});
out.album = info;

const placed = [];
for (let k = 0; k < info.size; k++) {
  const r = info.first + k;
  const a = await page.evaluate((rr) => window.__t.aimRecord(rr), r);
  await page.waitForTimeout(140);
  await page.evaluate(() => window.__t.tap());
  await page.waitForTimeout(420);
  const b = await page.evaluate((rr) => window.__t.aimSlot(rr), r);
  await page.waitForTimeout(140);
  await page.evaluate(() => window.__t.tap());
  await page.waitForTimeout(480);
  const st = await page.evaluate((rr) => {
    const R = window.__rsr;
    return { state: R.state[rr], ok: R.shelf.stats.ok, albums: R.shelf.stats.albums };
  }, r);
  placed.push({ r, aimRec: !!a, aimSlot: !!b, ...st });
}
out.placed = placed;

// 站到标记正前方 0.9 m（水平），抬头看它
const geom = await page.evaluate((A) => {
  const R = window.__rsr;
  const arr = R.slots.marks.instanceMatrix.array;
  const cell = R.layout.cells[A];
  const face = R.layout.faces[cell.face];
  const A2 = R.layout.cells.findIndex((c) => c.album === 0); // 隔壁没整理完的格子，作对照
  return {
    faceN: [face.n[0], face.n[2]],
    mark: [arr[A * 16 + 12], arr[A * 16 + 13], arr[A * 16 + 14]],
    ctrl: [arr[A2 * 16 + 12], arr[A2 * 16 + 13], arr[A2 * 16 + 14]],
    ctrlCell: A2,
    ctrlScale: arr[A2 * 16],
    markScale: arr[A * 16],
  };
}, info.A);
out.geom = geom;

await page.evaluate((g) => window.__t.lookAt(g.mark[0], g.mark[1], g.mark[2], g.faceN, 0.9), geom);
await page.waitForTimeout(350);
out.probeMark = await page.evaluate((g) => window.__t.probe(g.mark[0], g.mark[1], g.mark[2]), geom);
out.probeCtrl = await page.evaluate((g) => window.__t.probe(g.ctrl[0], g.ctrl[1], g.ctrl[2]), geom);
await page.screenshot({ label: 'm3-mark-fixed' });

// 再拍一张整格中景
await page.evaluate((g) => window.__t.lookAt(g.mark[0] - 0.36, g.mark[1] - 0.2, g.mark[2], g.faceN, 1.3), geom);
await page.waitForTimeout(350);
await page.screenshot({ label: 'm3-cell-fixed' });

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
