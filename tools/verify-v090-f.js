// v0.9.0 验收 F：开场动画的三条真实交互路径
//   1) 鼠标没锁上时点画面 → 跳过（并且这一下只用来补锁，不算作业）
//   2) 鼠标锁着时点画面 → 跳过（真实浏览器里点击不会丢锁；这台内置浏览器的合成输入会丢锁并弹面板，这里只核对「跳过」本身）
//   3) 开场中按 Esc → 暂停面板；点「继续」→ 演出接着播，不重播
// run_script 的函数体：page / assert / console 在作用域内。
const sleep = (ms) => page.waitForTimeout(ms);
const out = { steps: [] };

const snap = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const $ = (id) => document.getElementById(id);
    const c = $('scene').getBoundingClientRect();
    const top = document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2);
    return {
      paused: R.paused,
      introRunning: R.intro.running,
      progress: +R.intro.progress.toFixed(3),
      door: +R.doorSwing.angle.value.toFixed(4),
      lock: document.pointerLockElement ? document.pointerLockElement.id : null,
      panelHidden: $('pausePanel').hidden,
      topAtCenter: top ? `${top.tagName}#${top.id}.${top.className}` : null,
      hand: R.hand.size(),
      mode: R.actions.mode || '—',
    };
  });

const clickCenter = async () => {
  const p = await page.evaluate(() => {
    const r = document.getElementById('scene').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.click(p.x, p.y);
};

// ── 1) 未锁定：把输入标成触屏（requestLock 直接忽略）→ 开一局大风 → 点画面 ──
await page.evaluate(() => {
  const R = window.__rsr;
  R.input.state.touch = true; // 之后 requestLock() 直接 return，模拟「锁不上」的环境
  if (document.pointerLockElement) document.exitPointerLock();
});
await sleep(400);
await page.evaluate(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.startNew('gale');
});
await sleep(800);
const u0 = await snap();
await clickCenter();
await sleep(400);
const u1 = await snap();
out.steps.push(['未锁定点画面', { before: u0, after: u1 }]);

// ── 2) 锁定时点画面 ──
await page.evaluate(() => {
  const R = window.__rsr;
  R.input.state.touch = false;
  R.setPause(false);
  R.startNew('storm');
});
await sleep(800);
const l0 = await snap();
await clickCenter();
await sleep(400);
const l1 = await snap();
out.steps.push(['锁定时点画面', { before: l0, after: l1 }]);
// 这台浏览器里合成点击会丢锁并弹面板；把它关掉，别影响下一步
await page.evaluate(() => {
  const R = window.__rsr;
  R.input.state.touch = true;
  if (document.pointerLockElement) document.exitPointerLock();
});
await sleep(400);
await page.evaluate(() => window.__rsr.setPause(false));

// ── 3) 开场中按 Esc → 面板；点「继续」→ 接着播 ──
await page.evaluate(() => {
  const R = window.__rsr;
  R.input.state.touch = false;
  R.setPause(false);
  R.startNew('tornado');
});
await sleep(900);
const e0 = await snap();
await page.keyboard.press('Escape');
await sleep(500);
const e1 = await snap();
await sleep(700);
const e2 = await snap(); // 暂停期间进度不该动
const p = await page.evaluate(() => {
  const el = document.getElementById('resumeBtn');
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
await page.mouse.click(p.x, p.y);
await sleep(600);
const e3 = await snap();
out.steps.push(['开场中 Esc → 继续', { before: e0, afterEsc: e1, stillPaused: e2, afterResume: e3 }]);

// 收尾
await page.evaluate(() => {
  const R = window.__rsr;
  R.input.state.touch = false;
  R.intro.skip();
  R.setPause(false);
});
await sleep(200);
out.steps.push(['收尾', await snap()]);

return out;
