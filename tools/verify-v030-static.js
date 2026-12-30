// v0.3.0 验收：静止画面连续帧像素差（PLAN §8 的硬线：静止时连续 120 帧像素差 0）。
// 手段同 tools/verify-static.js：?debug=1 保留绘制缓冲，每帧 gl.readPixels 整幅缓冲算哈希。
// 三个阶段：
//   ① 空手、唱片机空、物理沉降后 120 帧 → 必须 0 帧不同
//   ② 唱片机里有唱片但暂停（唱臂抬着、唱片不转）120 帧 → 必须 0 帧不同
//   ③ 唱片机播放中 60 帧 → 唱片在转，帧本来就该不同（只报告，不做断言）
// run_script 的函数体：page / assert / console 在作用域内。
const out = {};

await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  R.player.setPose(4.6, 6.3, -0.337, -0.3); // 站在收银台前，唱片机在画面里
});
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

// 阶段②：放一张唱片进唱片机，然后暂停
out.prep = await page.evaluate(() => {
  const R = window.__rsr;
  let picked = -1;
  for (let r = 0; r < R.catalog.recordCount && picked < 0; r++) if (R.state[r] === 0 && R.actions.pickGround(r)) picked = r;
  return { picked };
});
await page.waitForTimeout(500);
await page.keyboard.press('KeyF'); // 放入
await page.waitForTimeout(900); // 等飞到位、唱臂摆好
await page.keyboard.press('KeyP'); // 暂停
await page.waitForTimeout(1500); // 等唱臂摆回静止位
out.pausedState = await page.evaluate(() => {
  const R = window.__rsr;
  return { record: R.turntable.record, playing: R.turntable.playing, disc: R.turntableView.disc.visible, sounding: R.music.sounding };
});
out.paused = await measure(120);

// 阶段③：恢复播放，唱片应该转起来
await page.keyboard.press('KeyP');
await page.waitForTimeout(1200);
out.playingState = await page.evaluate(() => {
  const R = window.__rsr;
  return { playing: R.turntable.playing, sounding: R.music.sounding };
});
out.playing = await measure(60);

out.assert = {
  '静止帧差为 0': out.idle.diffFrames === 0,
  '唱片机暂停时帧差为 0': out.paused.diffFrames === 0,
  '播放时唱片确实在转': out.playing.distinct > 1,
};
return out;
