// M6 验收（B）：跑完自动停、演示不给技能点、演示期间唱片机照常可用、演示中途重开被取消。
// run_script 的函数体：page / assert / console 在作用域内。
// 拆成三步分别跑（b1 / b2 / b3）：整段一起跑时宿主会在中途收走页面。
const out = {};

// —— 7b）演示期间唱片机照常可用，唱片机里的那张不被演示动 ——
out.turntable = await page.evaluate(async () => {
  const R = window.__rsr;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  R.restart();
  R.player.setPose(4.6, 6.3, -0.337, -0.3); // 走到柜台前（唱片机 2.4 m 内），否则按设计会拒绝
  await sleep(200);
  const picked = R.actions.pickGround(500);
  await sleep(400);
  const inserted = R.turntable.command('insert');
  await sleep(600);
  const before = { inserted, near: R.turntable.near, record: R.turntable.record, state500: R.state[500], playing: R.turntable.playing, music: R.music.state, hand: R.hand.stack.slice() };
  let guard = 0;
  while (R.demo.speed !== 16 && guard++ < 5) R.demo.cycleSpeed();
  R.startDemo();
  await sleep(2500);
  const mid = { running: R.demo.running, ok: R.shelf.stats.ok, record: R.turntable.record, state500: R.state[500], playing: R.turntable.playing, music: R.music.state };
  R.stopDemo(); // 停止
  await sleep(200);
  return {
    picked,
    before,
    mid,
    after: { record: R.turntable.record, state500: R.state[500], hand: R.hand.stack.slice(), running: R.demo.running, playing: R.turntable.playing, music: R.music.state },
  };
});

return out;
