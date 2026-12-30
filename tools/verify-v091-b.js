// v0.9.1 实拍：演示模式镜头 + 幽灵打工镜头各一张。
// run_script 的函数体：page / assert / console 在作用域内。
const sleep = (ms) => page.waitForTimeout(ms);
const out = {};

await page.evaluate(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.startNew('quake');
  R.intro.skip();
  R.hud.setLockHint('');
  R.input.state.touch = true; // 不请求锁定
});
await sleep(600);
await page.evaluate(() => window.__rsr.startDemo());
await sleep(1300);
await page.screenshot({ label: 'v091-demo-cam' });
out.demo = await page.evaluate(() => {
  const R = window.__rsr;
  const c = R.gfx.camera;
  const v = R.demo.view();
  return {
    cam: [+c.position.x.toFixed(2), +c.position.y.toFixed(2), +c.position.z.toFixed(2)],
    view: v ? { py: +v.py.toFixed(2), ly: +v.ly.toFixed(2) } : null,
    running: R.demo.running,
  };
});
await page.evaluate(() => window.__rsr.stopDemo());
await sleep(500);

await page.evaluate(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.startNew('quake');
  R.intro.skip();
  R.input.state.touch = true;
});
await sleep(500);
await page.evaluate(() => window.__rsr.skills.castGhost());
await sleep(450);
await page.screenshot({ label: 'v091-ghost-cam' });
out.ghost = await page.evaluate(() => {
  const R = window.__rsr;
  const c = R.gfx.camera;
  const sp = R.spirit.position;
  return {
    cam: [+c.position.x.toFixed(2), +c.position.y.toFixed(2), +c.position.z.toFixed(2)],
    spirit: [+sp.x.toFixed(2), +sp.y.toFixed(2), +sp.z.toFixed(2)],
    dist: +Math.hypot(c.position.x - sp.x, c.position.y - sp.y, c.position.z - sp.z).toFixed(2),
    busy: R.skills.ghostBusy(),
  };
});
await sleep(1500);
out.after = await page.evaluate(() => {
  const R = window.__rsr;
  return { busy: R.skills.ghostBusy(), ok: R.shelf.stats.ok, paused: R.paused };
});
await page.evaluate(() => {
  const R = window.__rsr;
  R.input.state.touch = false;
  R.setPause(false);
});
return out;
