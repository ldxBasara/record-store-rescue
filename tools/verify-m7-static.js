// M7 验收 E：画质切换前后静止画面连续 120 帧像素差（PLAN §8 的硬线：静止时连续 120 帧像素差 0）。
// 手段同 tools/verify-static.js / verify-m6-static.js：?debug=1 保留绘制缓冲，每帧 gl.readPixels 整幅缓冲算哈希。
// 三个阶段：默认「高」→ 切「低」（关阴影 + 关描边 + 像素比 1）→ 切回「高」。
// 每次切换都会重编译材质（阴影灯数量变了），所以切换后先等几帧再量。
// run_script 的函数体：page / assert / console 在作用域内。
const out = {};

await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  R.player.setPose(4.6, 6.3, -0.337, -0.3); // 站在收银台前，画面里有柜台与货架
});
await page.waitForTimeout(1500);

const measure = (frames) =>
  page.evaluate(async (n) => {
    const R = window.__rsr;
    const gl = R.gfx.renderer.getContext();
    const W = gl.drawingBufferWidth;
    const H = gl.drawingBufferHeight;
    const buf = new Uint8Array(W * H * 4);
    const hash = () => {
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      let h = 2166136261;
      for (let i = 0; i < buf.length; i++) {
        h ^= buf[i];
        h = Math.imul(h, 16777619);
      }
      return h >>> 0;
    };
    const hashes = [];
    for (let i = 0; i < n; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      hashes.push(hash());
    }
    let diff = 0;
    for (let i = 1; i < hashes.length; i++) if (hashes[i] !== hashes[i - 1]) diff++;
    return { W, H, frames: hashes.length, diffFrames: diff, distinct: new Set(hashes).size, quality: R.quality, calls: R.stats.calls, triangles: R.stats.triangles };
  }, frames);

const settle = () =>
  page.evaluate(async () => {
    const R = window.__rsr;
    const t0 = performance.now();
    while (R.physics.activeCount > 0 && performance.now() - t0 < 20000) await new Promise((r) => setTimeout(r, 100));
    return { active: R.physics.activeCount, waitedMs: Math.round(performance.now() - t0) };
  });

out.settled0 = await settle();
await page.waitForTimeout(400);
out.high = await measure(120);

// —— 切「低」——
out.toLow = await page.evaluate(() => {
  const R = window.__rsr;
  R.applyQuality('low', false);
  return { quality: R.quality, castShadow: R.gfx.lights.sun.castShadow, pixelRatio: R.gfx.renderer.getPixelRatio() };
});
await page.waitForTimeout(600);
out.settled1 = await settle();
await page.waitForTimeout(400);
out.low = await measure(120);

// —— 切回「高」——
out.toHigh = await page.evaluate(() => {
  const R = window.__rsr;
  R.applyQuality('high', false);
  return { quality: R.quality, castShadow: R.gfx.lights.sun.castShadow, pixelRatio: R.gfx.renderer.getPixelRatio() };
});
await page.waitForTimeout(600);
out.settled2 = await settle();
await page.waitForTimeout(400);
out.highAgain = await measure(120);

// 两档画面的像素确实不一样（否则「切换生效」就是假的）
out.differs = await page.evaluate(async () => {
  const R = window.__rsr;
  const gl = R.gfx.renderer.getContext();
  const grab = async () => {
    await new Promise((r) => requestAnimationFrame(r));
    const W = gl.drawingBufferWidth;
    const H = gl.drawingBufferHeight;
    const buf = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let h = 2166136261;
    for (let i = 0; i < buf.length; i++) {
      h ^= buf[i];
      h = Math.imul(h, 16777619);
    }
    return { hash: h >>> 0, W, H };
  };
  R.applyQuality('high', false);
  await new Promise((r) => requestAnimationFrame(r));
  await new Promise((r) => requestAnimationFrame(r));
  const a = await grab();
  R.applyQuality('low', false);
  await new Promise((r) => requestAnimationFrame(r));
  await new Promise((r) => requestAnimationFrame(r));
  const b = await grab();
  R.applyQuality('high', false);
  await new Promise((r) => requestAnimationFrame(r));
  await new Promise((r) => requestAnimationFrame(r));
  const c = await grab();
  return { high: a, low: b, highAgain: c, lowDiffers: a.hash !== b.hash, backToSame: a.hash === c.hash };
});

out.assert = {
  '默认「高」档静止 120 帧差为 0': out.high.diffFrames === 0,
  '「低」档静止 120 帧差为 0': out.low.diffFrames === 0 && out.low.quality === 'low',
  '切回「高」档静止 120 帧差为 0': out.highAgain.diffFrames === 0 && out.highAgain.quality === 'high',
  '「低」档画面确实与「高」档不同': out.differs.lowDiffers === true,
  '切回「高」档画面与原来逐像素相同': out.differs.backToSame === true,
};

return out;
