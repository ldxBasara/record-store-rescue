// M6 验收（B）：跑完自动停、演示不给技能点、演示期间唱片机照常可用、演示中途重开被取消。
// run_script 的函数体：page / assert / console 在作用域内。
// 拆成三步分别跑（b1 / b2 / b3）：整段一起跑时宿主会在中途收走页面。
const out = {};

// —— 8）演示中途重开：演示必须被取消，世界回到震后布局 ——
out.cancel = await page.evaluate(async () => {
  const R = window.__rsr;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  R.restart();
  R.startDemo();
  await sleep(1500);
  const mid = { running: R.demo.running, ok: R.shelf.stats.ok, flights: R.flights.count() };
  R.restart();
  await sleep(300);
  let nonGround = 0;
  for (let r = 0; r < R.catalog.recordCount; r++) if (R.state[r] !== 0) nonGround++;
  return { mid, running: R.demo.running, ok: R.shelf.stats.ok, flights: R.flights.count(), nonGround, left: R.demo.info().remaining };
});

return out;
