// v0.9.1 追评：通关庆祝舞台截图（新幽灵拿礼花筒 + 礼花 + 木板出现之后）→ tools/out/v092-finale-stage.jpg
// run_script 的函数体：page / assert / console 在作用域内。
const sleep = (ms) => page.waitForTimeout(ms);
const ev = (fn, arg) => page.evaluate(fn, arg);

await ev(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.hud.setTouch(false);
  R.input.state.touch = true;
  R.startNew('quake');
  R.intro.skip();
});
await sleep(400);
await ev(() => {
  const R = window.__rsr;
  R.shelf.stats.ok = R.catalog.recordCount; // 直接推到满 → 主循环自动进庆祝
});
await sleep(5800); // 绕店 6.5 s 的后半段

const stage = await ev(async () => {
  const R = window.__rsr;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const t0 = performance.now();
  while (R.finale.phase !== 'stage' && performance.now() - t0 < 6000) await wait(60);
  while (!R.hud.settleShown && performance.now() - t0 < 9000) await wait(60);
  await wait(2200); // 刻字刻完 + 礼花铺开
  const src = R.gfx.renderer.domElement;
  const c = document.createElement('canvas');
  const k = 1100 / src.width;
  c.width = 1100;
  c.height = Math.round(src.height * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.9));
  const r = await fetch('/__dump?name=v092-finale-stage.jpg', { method: 'POST', body: blob });
  return {
    ok: r.ok,
    bytes: blob.size,
    phase: R.finale.phase,
    settleShown: R.hud.settleShown,
    face: R.spirit.face,
    popperOn: R.spirit.popperOn,
    alive: R.finale.particles.reduce((n, p) => n + (p.life > 0 ? 1 : 0), 0),
    carved: document.querySelectorAll('#carveList li.on').length,
  };
});
return stage;
