// M4 验收 E：静止画面连续帧像素差（PLAN §8 的硬线：静止时连续 120 帧像素差 0）。
// 手段：?debug=1 保留绘制缓冲，每帧 gl.readPixels 整幅缓冲算哈希，数相邻帧不一致的次数。
// 两个阶段：① 空手、物理沉降后 120 帧；② 提示① + 提示② 高亮显示期间 60 帧（防高亮每帧抖动 / UV 逐帧漂移）。
// run_script 的函数体：page / assert / console 在作用域内。
const out = {};

await page.waitForTimeout(3000); // 等物理沉降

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
    return { W, H, frames: hashes.length, diffFrames: diff, distinct: new Set(hashes).size };
  }, frames);

out.idle = await measure(120);
out.idleDebug = await page.evaluate(() => document.getElementById('debug').textContent);

// 阶段②：手里放一张，9 级提示，① ② 都点亮
out.prep = await page.evaluate(() => {
  const R = window.__rsr;
  R.skills.level.hint = 9;
  let picked = -1;
  for (let r = 0; r < 3200 && picked < 0; r++) if (R.state[r] === 0 && R.actions.pickGround(r)) picked = r;
  return { picked, h1: R.skills.castHint1(), h2: R.skills.castHint2() };
});
await page.waitForTimeout(700); // 等拾取飞行结束、手牌就位
out.withHighlight = await measure(60);
out.highlightState = await page.evaluate(() => {
  const R = window.__rsr;
  return {
    boxes: R.highlight.boxes.count,
    boxesVisible: R.highlight.boxes.visible,
    planeVisible: R.highlight.plane.visible,
    numVisible: R.highlight.num.visible,
    hand: R.hand.size(),
  };
});
out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
