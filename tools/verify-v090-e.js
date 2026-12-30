// v0.9.0 验收 E：触屏下的开场（摇杆 / 下蹲 / 右上角暂停都收起、提示换成触屏文案、点画面能跳过）。
// run_script 的函数体：page / assert / console 在作用域内。
const out = { steps: [] };
const sleep = (ms) => page.waitForTimeout(ms);

const probe = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const $ = (id) => document.getElementById(id);
    const shown = (id) => {
      const el = $(id);
      return !!el && !el.hidden && getComputedStyle(el).display !== 'none';
    };
    const hint = $('introHint');
    const r = hint.getBoundingClientRect();
    return {
      touchMode: R.touchMode,
      introRunning: R.intro.running,
      door: +R.doorSwing.angle.value.toFixed(4),
      hintHidden: hint.hidden,
      hintText: hint.textContent,
      hintRect: [r.left, r.top, r.right, r.bottom].map((v) => +v.toFixed(1)),
      viewport: [innerWidth, innerHeight],
      shown: {
        stick: shown('stick'),
        crouchBtn: shown('crouchBtn'),
        pauseBtnTouch: shown('pauseBtnTouch'),
        crosshair: shown('crosshair'),
        hudBtns: shown('hudBtns'),
        skills: shown('skills'),
        hand: shown('hand'),
      },
    };
  });

// 1) 第一次触摸 → 触屏模式；再开一局大风
await page.evaluate(() => {
  const R = window.__rsr;
  R.setPause(false);
  window.dispatchEvent(new Event('touchstart')); // 与真实触摸走同一个监听
  R.startNew('gale');
});
await sleep(700);
const during = await probe();
out.steps.push(['触屏 + 开场进行中', during]);

// 2) 真实触摸序列点一下画布中央 → 跳过（pointerdown → touchstart → touchend）
const p = await page.evaluate(() => {
  const c = document.getElementById('scene');
  const r = c.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  const touch = new Touch({ identifier: 11, target: c, clientX: x, clientY: y });
  c.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true, cancelable: true, clientX: x, clientY: y }));
  c.dispatchEvent(new TouchEvent('touchstart', { changedTouches: [touch], touches: [touch], bubbles: true, cancelable: true }));
  c.dispatchEvent(new TouchEvent('touchend', { changedTouches: [touch], touches: [], bubbles: true, cancelable: true }));
  return { x, y };
});
await sleep(300);
const after = await probe();
out.steps.push(['触摸点一下跳过', { tappedAt: p, after, hand: await page.evaluate(() => window.__rsr.hand.size()) }]);

// 3) 桌面提示文案回归：刷新掉触屏标记后应回到「点击画面或按空格跳过开场」
await page.evaluate(() => {
  const R = window.__rsr;
  R.hud.setTouch(false);
  R.intro.begin('quake', R.LAYOUTS[R.layoutIndex].poses); // 不带提示参数 = 默认桌面文案
});
await sleep(200);
const desktop = await probe();
out.steps.push(['桌面文案（直接调 begin 默认值）', { hintText: desktop.hintText, introRunning: desktop.introRunning }]);
await page.evaluate(() => window.__rsr.intro.skip());
await sleep(200);

return out;
