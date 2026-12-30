// v0.8.0 验收 G：拍到蓝色小幽灵（飞行中一张 + 近景一张），并量它在屏幕上的像素大小与实际颜色。
// run_script 的函数体：page / assert / console 在作用域内。
const out = {};

await page.evaluate(() => window.__rsr.restart());
await page.waitForTimeout(500);

const album = await page.evaluate(() => {
  const a = window.__rsr.catalog.albums.filter((x) => x.size === 5)[0];
  return { first: a.first, size: a.size };
});
for (let k = 0; k < 3; k++) {
  await page.evaluate((rr) => window.__rsr.actions.pickGround(rr), album.first + k);
  await page.waitForTimeout(260);
}

// 屏幕上的幽灵有多大、是什么颜色（读它自己那块像素）
const measure = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const cam = R.gfx.camera;
    const m = R.spirit.mesh;
    const gl = R.gfx.renderer.getContext();
    const W = gl.drawingBufferWidth;
    const H = gl.drawingBufferHeight;
    const e = cam.matrixWorldInverse.elements;
    const p = cam.projectionMatrix.elements;
    const proj = (x, y, z) => {
      const vx = e[0] * x + e[4] * y + e[8] * z + e[12];
      const vy = e[1] * x + e[5] * y + e[9] * z + e[13];
      const vz = e[2] * x + e[6] * y + e[10] * z + e[14];
      const vw = e[3] * x + e[7] * y + e[11] * z + e[15];
      const cx = p[0] * vx + p[4] * vy + p[8] * vz + p[12] * vw;
      const cy = p[1] * vx + p[5] * vy + p[9] * vz + p[13] * vw;
      const cw = p[3] * vx + p[7] * vy + p[11] * vz + p[15] * vw;
      return { sx: ((cx / cw) * 0.5 + 0.5) * W, sy: (1 - ((cy / cw) * 0.5 + 0.5)) * H, cw };
    };
    const c = proj(m.position.x, m.position.y, m.position.z);
    const dist = Math.hypot(m.position.x - cam.position.x, m.position.y - cam.position.y, m.position.z - cam.position.z);
    // 身体半径 0.15 m 在屏幕上的像素半径
    const edge = proj(m.position.x + 0.15, m.position.y, m.position.z);
    const pxRadius = Math.abs(edge.sx - c.sx);
    const half = Math.max(2, Math.round(pxRadius * 0.6));
    const size = half * 2 + 1;
    const buf = new Uint8Array(size * size * 4);
    gl.readPixels(Math.round(c.sx) - half, H - 1 - Math.round(c.sy) - half, size, size, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    // 只统计偏蓝的像素（幽灵本体），避免把背景算进来
    let n = 0;
    let r = 0;
    let g = 0;
    let b = 0;
    for (let i = 0; i < size * size; i++) {
      const pr = buf[i * 4];
      const pg = buf[i * 4 + 1];
      const pb = buf[i * 4 + 2];
      if (pb > pr + 20 && pb > 120) {
        n++;
        r += pr;
        g += pg;
        b += pb;
      }
    }
    return {
      visible: m.visible,
      opacity: +m.material.opacity.toFixed(3),
      dist: +dist.toFixed(2),
      pxRadius: +pxRadius.toFixed(1),
      bluePixels: n,
      blueMean: n ? [Math.round(r / n), Math.round(g / n), Math.round(b / n)] : null,
      drawCalls: R.gfx.renderer.info.render.calls,
    };
  });

// ── 飞行中 ──
await page.keyboard.press('Digit4');
await page.waitForTimeout(260);
out.inFlight = await measure();
await page.screenshot({ label: 'v080-g-ghost-in-flight' });

// ── 近景：等幽灵收工后，把它摆在镜头正前方 1.1 m 处看个清楚 ──
let busy = true;
for (let i = 0; i < 60 && busy; i++) {
  await page.waitForTimeout(250);
  busy = await page.evaluate(() => window.__rsr.skills.ghostBusy());
}
await page.waitForTimeout(2200); // 让它自己淡完
await page.evaluate(() => {
  const R = window.__rsr;
  const cam = R.gfx.camera;
  const dir = new cam.position.constructor(); // THREE.Vector3
  cam.getWorldDirection(dir);
  R.spirit.appear(cam.position.x + dir.x * 1.1, cam.position.y + dir.y * 1.1 - 0.05, cam.position.z + dir.z * 1.1);
});
await page.waitForTimeout(480);
out.closeup = await measure();
await page.screenshot({ label: 'v080-g-ghost-closeup' });
await page.evaluate(() => window.__rsr.spirit.hide());

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
