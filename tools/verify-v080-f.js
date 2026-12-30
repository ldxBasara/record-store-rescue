// v0.8.0 验收 F：蓝色小幽灵的实拍 + 飞行途中它在不在玩家画面里。
// run_script 的函数体：page / assert / console 在作用域内。
const out = {};

await page.evaluate(() => window.__rsr.restart());
await page.waitForTimeout(500);

// 手里放 3 张，站到出生点
const album = await page.evaluate(() => {
  const a = window.__rsr.catalog.albums.filter((x) => x.size === 5)[0];
  return { first: a.first, size: a.size };
});
for (let k = 0; k < 3; k++) {
  await page.evaluate((rr) => window.__rsr.actions.pickGround(rr), album.first + k);
  await page.waitForTimeout(260);
}

const probe = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const m = R.spirit.mesh;
    const cam = R.gfx.camera;
    const e = cam.matrixWorldInverse.elements;
    const p = cam.projectionMatrix.elements;
    const x = m.position.x;
    const y = m.position.y;
    const z = m.position.z;
    const vx = e[0] * x + e[4] * y + e[8] * z + e[12];
    const vy = e[1] * x + e[5] * y + e[9] * z + e[13];
    const vz = e[2] * x + e[6] * y + e[10] * z + e[14];
    const vw = e[3] * x + e[7] * y + e[11] * z + e[15];
    const cx = p[0] * vx + p[4] * vy + p[8] * vz + p[12] * vw;
    const cy = p[1] * vx + p[5] * vy + p[9] * vz + p[13] * vw;
    const cw = p[3] * vx + p[7] * vy + p[11] * vz + p[15] * vw;
    const nx = cw !== 0 ? cx / cw : 0;
    const ny = cw !== 0 ? cy / cw : 0;
    const dist = Math.hypot(x - cam.position.x, y - cam.position.y, z - cam.position.z);
    return {
      visible: m.visible,
      holding: R.spirit.holding,
      opacity: +m.material.opacity.toFixed(3),
      pos: [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)],
      dist: +dist.toFixed(2),
      ndc: [+nx.toFixed(3), +ny.toFixed(3)],
      onScreen: cw > 0 && Math.abs(nx) <= 1 && Math.abs(ny) <= 1,
      busy: R.skills.ghostBusy(),
    };
  });

await page.keyboard.press('Digit4');
out.samples = [];
for (let i = 0; i < 12; i++) {
  await page.waitForTimeout(120);
  out.samples.push(await probe());
}
await page.screenshot({ label: 'v080-f-ghost-in-flight' });

// 等幽灵忙完：它会在最后一张的目标处停 1.2 秒再淡出 —— 这时转身看它
let busy = true;
for (let i = 0; i < 60 && busy; i++) {
  await page.waitForTimeout(250);
  busy = await page.evaluate(() => window.__rsr.skills.ghostBusy());
}
out.idle = await probe();
await page.evaluate(() => {
  const R = window.__rsr;
  const m = R.spirit.mesh;
  const p = R.player.state;
  const dx = m.position.x - p.x;
  const dz = m.position.z - p.z;
  const L = Math.hypot(dx, dz);
  // 站到离它 1.6 m 的地方正对着看
  const ex = m.position.x - (dx / L) * 1.6;
  const ez = m.position.z - (dz / L) * 1.6;
  R.player.setPose(ex, ez, Math.atan2(-dx, -dz), Math.atan2(m.position.y - 1.6, L));
});
await page.waitForTimeout(220);
out.lookAt = await probe();
await page.screenshot({ label: 'v080-f-ghost-closeup' });

// 幽灵的蓝色：读它实际画到屏幕上的像素（证明真的是蓝色，而不是被灯光染成别的颜色）
out.pixel = await page.evaluate(() => {
  const R = window.__rsr;
  const cam = R.gfx.camera;
  const m = R.spirit.mesh;
  const gl = R.gfx.renderer.getContext();
  const W = gl.drawingBufferWidth;
  const H = gl.drawingBufferHeight;
  const e = cam.matrixWorldInverse.elements;
  const p = cam.projectionMatrix.elements;
  const x = m.position.x;
  const y = m.position.y;
  const z = m.position.z;
  const vx = e[0] * x + e[4] * y + e[8] * z + e[12];
  const vy = e[1] * x + e[5] * y + e[9] * z + e[13];
  const vz = e[2] * x + e[6] * y + e[10] * z + e[14];
  const vw = e[3] * x + e[7] * y + e[11] * z + e[15];
  const cx = p[0] * vx + p[4] * vy + p[8] * vz + p[12] * vw;
  const cy = p[1] * vx + p[5] * vy + p[9] * vz + p[13] * vw;
  const cw = p[3] * vx + p[7] * vy + p[11] * vz + p[15] * vw;
  const sx = Math.round(((cx / cw) * 0.5 + 0.5) * W);
  const sy = Math.round((1 - ((cy / cw) * 0.5 + 0.5)) * H);
  const half = 6;
  const size = half * 2 + 1;
  const buf = new Uint8Array(size * size * 4);
  gl.readPixels(sx - half, H - 1 - sy - half, size, size, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  let r = 0;
  let g = 0;
  let b = 0;
  const n = size * size;
  for (let i = 0; i < n; i++) {
    r += buf[i * 4];
    g += buf[i * 4 + 1];
    b += buf[i * 4 + 2];
  }
  return { px: [sx, sy], mean: [Math.round(r / n), Math.round(g / n), Math.round(b / n)] };
});

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
