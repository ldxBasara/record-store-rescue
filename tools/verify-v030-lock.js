// v0.3.0 验收：PC 端鼠标锁定（需求 2）的完整状态机。
// 页面必须是不带 ?auto=1 的地址（本脚本自己点「进入店铺 / 继续」）。
// run_script 的函数体：page / assert / console 在作用域内。
const out = { steps: [] };
const sleep = (ms) => page.waitForTimeout(ms);
const snap = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const hint = document.getElementById('lockHint');
    return {
      started: R.started,
      paused: R.paused,
      locked: R.input.state.locked,
      lockFailed: R.input.state.lockFailed,
      touch: R.input.state.touch,
      panelHidden: document.getElementById('pausePanel').hidden,
      hintHidden: hint.hidden,
      hintText: hint.textContent,
      yaw: +R.player.state.yaw.toFixed(4),
      pitch: +R.player.state.pitch.toFixed(4),
    };
  });
const clickEl = async (id) => {
  const box = await page.evaluate((i) => {
    const r = document.getElementById(i).getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  }, id);
  await page.mouse.click(box.x, box.y);
};

// ① 进入店铺 → 锁定
await clickEl('startBtn');
await sleep(1200);
out.steps.push({ step: '① 点「继续」进入店铺', ...(await snap()), 期望: 'locked=true，提示收起' });

// ② 锁定后移动鼠标 → 镜头跟着转
const before = await snap();
await page.mouse.move(600, 300);
await page.mouse.move(700, 340);
await page.mouse.move(820, 380);
await sleep(250);
const after = await snap();
out.steps.push({
  step: '② 锁定后移动鼠标',
  yaw变化: +(after.yaw - before.yaw).toFixed(4),
  pitch变化: +(after.pitch - before.pitch).toFixed(4),
  期望: '镜头跟着转（两个变化都非 0）',
});

// ③ 浏览器把鼠标收走（等同按 Esc）→ 暂停面板
await page.evaluate(() => document.exitPointerLock());
await sleep(800);
out.steps.push({ step: '③ 浏览器收走鼠标', ...(await snap()), 期望: 'locked=false，暂停面板打开' });

// ④ 点「继续」→ 重新锁上
await clickEl('resumeBtn');
await sleep(2200);
out.steps.push({ step: '④ 点「继续」', ...(await snap()), 期望: 'locked=true，面板关闭' });

// ⑤ 抖动：刚锁上就被收走 → 自动补锁，不弹面板
out.steps.push({
  step: '⑤ 刚锁上就被收走（抖动）',
  ...(await page.evaluate(async () => {
    const R = window.__rsr;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    R.setPause(true);
    await wait(300);
    R.setPause(false);
    for (let i = 0; i < 60 && !R.input.state.locked; i++) await wait(20);
    const wasLocked = R.input.state.locked;
    document.exitPointerLock();
    await wait(1300);
    return { wasLocked, locked: R.input.state.locked, paused: R.paused, panelHidden: document.getElementById('pausePanel').hidden };
  })),
  期望: '自动补锁成功，不弹暂停面板',
});

// ⑥ 快速「暂停 → 继续」（在放开鼠标的事件到达之前）→ 不能又弹回暂停
out.steps.push({
  step: '⑥ 快速暂停→继续',
  ...(await page.evaluate(async () => {
    const R = window.__rsr;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 60 && !R.input.state.locked; i++) await wait(20);
    R.setPause(true); // 主动放开鼠标（异步）
    R.setPause(false); // 立刻又要锁
    await wait(1500);
    return { locked: R.input.state.locked, paused: R.paused, panelHidden: document.getElementById('pausePanel').hidden };
  })),
  期望: 'locked=true，paused=false（不能又弹回暂停）',
});

// ⑦ 锁不上 → 常驻提示 → 点一下画面补锁
const fail = await page.evaluate(async () => {
  const R = window.__rsr;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const canvas = document.getElementById('scene');
  R.setPause(true);
  await wait(400);
  canvas.__orig = canvas.requestPointerLock;
  canvas.requestPointerLock = () => Promise.reject(new Error('模拟：浏览器拒绝锁定'));
  R.setPause(false);
  await wait(2600); // 0 / 180 / 600 / 1400 ms 四次都失败
  const hint = document.getElementById('lockHint');
  const r = canvas.getBoundingClientRect();
  return {
    locked: R.input.state.locked,
    lockFailed: R.input.state.lockFailed,
    paused: R.paused,
    panelHidden: document.getElementById('pausePanel').hidden,
    hintHidden: hint.hidden,
    hintText: hint.textContent,
    center: { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) },
  };
});
out.steps.push({ step: '⑦ 锁定请求全部失败', ...fail, 期望: 'lockFailed=true，提示常驻，不暂停' });
await page.evaluate(() => {
  const canvas = document.getElementById('scene');
  delete canvas.requestPointerLock; // 回到原型上的真实实现
});
await page.mouse.click(fail.center.x, fail.center.y);
await sleep(1500);
out.steps.push({ step: '⑧ 点一下画面补锁', ...(await snap()), 期望: 'locked=true，提示收起' });

return out;
