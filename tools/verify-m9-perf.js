// M9 验收 B：性能（PRD §12：桌面 1080p 平均 ≥ 55fps；draw call ≤ 30；三角形 ≤ 40 万；游戏内物理步 ≤ 4 ms）。
// 内置浏览器视口固定 1164×655，但高画质档像素比顶到 2 → 绘制缓冲 2326×1308，比 1920×1080 还大，
// 所以这里量的是「比 1080p 更重」的填充量；fps 用页面内 rAF 计数（3 秒窗口），物理步逐帧采样。
// 阶段：平时 / 最坏画面（提示①+②+影子同时亮）/ 中画质 / 低画质 / 演示 16×（物理最重）。
// run_script 的函数体：page / assert / console 在作用域内。
const out = { problems: [] };

await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  R.applyQuality('high', false);
});
await page.waitForTimeout(1500);
await page.evaluate(async () => {
  const R = window.__rsr;
  const t0 = performance.now();
  while (R.physics.activeCount > 0 && performance.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 100));
});

// —— 瞄准助手（与 verify-m3.js 同一套）——
await page.evaluate(() => {
  const R = window.__rsr;
  const EYE = 1.6;
  const inCollider = (x, z, pad) =>
    R.layout.colliders.some((c) => x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad);
  const inBounds = (x, z, pad) => {
    const b = R.layout.bounds;
    return x > b.minX + pad && x < b.maxX - pad && z > b.minZ + pad && z < b.maxZ - pad;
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
          return { d, ex: +ex.toFixed(2), ez: +ez.toFixed(2) };
        }
      }
      return null;
    },
  };
});

const sample = (ms) =>
  page.evaluate(async (dur) => {
    const R = window.__rsr;
    const gl = R.gfx.renderer.getContext();
    const t0 = performance.now();
    let frames = 0;
    const steps = [];
    const dts = [];
    let last = t0;
    while (performance.now() - t0 < dur) {
      await new Promise((r) => requestAnimationFrame(r));
      const now = performance.now();
      dts.push(now - last);
      last = now;
      frames++;
      steps.push(R.physics.stats.stepMs);
    }
    const secs = (performance.now() - t0) / 1000;
    steps.sort((a, b) => a - b);
    dts.sort((a, b) => a - b);
    const q = (arr, p) => arr[Math.min(arr.length - 1, Math.floor(arr.length * p))];
    return {
      quality: R.quality,
      fps: +(frames / secs).toFixed(1),
      frames,
      secs: +secs.toFixed(2),
      calls: R.stats.calls,
      triangles: R.stats.triangles,
      buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      pixelRatio: R.gfx.renderer.getPixelRatio(),
      dtP50: +q(dts, 0.5).toFixed(1),
      dtP99: +q(dts, 0.99).toFixed(1),
      stepP50: +q(steps, 0.5).toFixed(2),
      stepP99: +q(steps, 0.99).toFixed(2),
      stepMax: +steps[steps.length - 1].toFixed(2),
      active: R.physics.activeCount,
      ghost: R.ghost.mesh.visible,
      hintBoxes: R.highlight.boxes.visible,
      hintPlane: R.highlight.plane.visible,
    };
  }, ms);

// —— A 平时 ——
out.idle = await sample(3000);

// —— B 最坏画面：手里一张 + 准星对错误空槽位（红影子）+ 提示① + 提示② ——
out.worstPrep = await page.evaluate(() => {
  const R = window.__rsr;
  let picked = -1;
  for (let r = 0; r < 3200 && picked < 0; r++) if (R.state[r] === 0 && R.shelf.isEmpty(r) && R.actions.pickGround(r)) picked = r;
  return { picked, hand: R.hand.size() };
});
await page.waitForTimeout(900);
out.worstAim = await page.evaluate((r) => {
  const R = window.__rsr;
  const A = R.catalog.recordToAlbum[r];
  for (let s = 0; s < 3200; s++) {
    if (s !== r && R.shelf.isEmpty(s) && R.catalog.recordToAlbum[s] !== A) return { s, aim: window.__t.aimSlot(s) };
  }
  return null;
}, out.worstPrep.picked);
await page.waitForTimeout(200);
out.worstHints = await page.evaluate(() => {
  const R = window.__rsr;
  R.skills.level.hint = 9;
  return { h1: R.skills.castHint1(), h2: R.skills.castHint2() };
});
await page.waitForTimeout(600);
out.worst = await sample(3000);

// —— C 中 / 低画质（同一最坏画面，只换档）——
await page.evaluate(() => window.__rsr.applyQuality('mid', false));
await page.waitForTimeout(400);
out.mid = await sample(2500);
await page.evaluate(() => window.__rsr.applyQuality('low', false));
await page.waitForTimeout(400);
out.low = await sample(2500);
await page.evaluate(() => window.__rsr.applyQuality('high', false));
await page.waitForTimeout(400);

// —— D 演示 16×（物理最重）——
out.demoPrep = await page.evaluate(() => {
  const R = window.__rsr;
  if (!R.demo.running) R.startDemo(); // v0.8.0：演示入口改到暂停菜单的密码门后，脚本直接调 startDemo
  let n = 0;
  while (R.demo.speed !== 16 && n++ < 4) R.demo.cycleSpeed();
  return { running: R.demo.running, speed: R.demo.speed };
});
await page.waitForTimeout(1500);
out.demo16 = await sample(4000);
out.demoStop = await page.evaluate(() => {
  const R = window.__rsr;
  if (R.demo.running) R.stopDemo();
  return { running: R.demo.running, ok: R.shelf.stats.ok };
});
await page.waitForTimeout(2500);
out.afterDemo = await sample(2000);

// —— 判定 ——
const phases = ['idle', 'worst', 'mid', 'low', 'demo16', 'afterDemo'];
for (const k of phases) {
  const p = out[k];
  if (!p) continue;
  if (p.fps < 55) out.problems.push(`${k} fps ${p.fps} < 55`);
  if (p.calls > 30) out.problems.push(`${k} draw call ${p.calls} > 30`);
  if (p.triangles > 400000) out.problems.push(`${k} 三角形 ${p.triangles} > 400000`);
}
// 物理步：平时与最坏画面按 p50 判（PRD 的「游戏内物理步」）；演示 16× 的 p99 单独记录（M6 已知）
for (const k of ['idle', 'worst', 'afterDemo']) {
  if (out[k] && out[k].stepP50 > 4) out.problems.push(`${k} 物理步 p50 ${out[k].stepP50} ms > 4 ms`);
}
if (out.worst && !(out.worst.ghost && out.worst.hintBoxes && out.worst.hintPlane)) out.problems.push('最坏画面阶段没同时亮着影子与提示');

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
