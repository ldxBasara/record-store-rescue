// 临时诊断 2：指针锁定时的点击会丢锁并弹暂停面板（这台内置浏览器里），验证「未锁定时点画布跳过」这条真实路径。
const sleep = (ms) => page.waitForTimeout(ms);
const out = {};
const snap = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    return {
      paused: R.paused,
      introRunning: R.intro.running,
      progress: +R.intro.progress.toFixed(3),
      lock: document.pointerLockElement ? document.pointerLockElement.id : null,
      panelHidden: document.getElementById('pausePanel').hidden,
      topAtCenter: (() => {
        const c = document.getElementById('scene').getBoundingClientRect();
        const el = document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2);
        return el ? `${el.tagName}#${el.id}.${el.className}` : null;
      })(),
    };
  });
const clickCenter = async () => {
  const p = await page.evaluate(() => {
    const r = document.getElementById('scene').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.click(p.x, p.y);
};

// A) 锁定状态下点画面：记录会发生什么
await page.evaluate(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.startNew('gale');
});
await sleep(800);
out.A_before = await snap();
await clickCenter();
await sleep(400);
out.A_after = await snap();

// B) 关掉面板（继续）→ 演出应该接着播，不重播
await page.evaluate(() => window.__rsr.setPause(false));
await sleep(500);
out.B_resumed = await snap();

// C) 未锁定时点画面：应该跳过
await page.evaluate(() => {
  if (document.pointerLockElement) document.exitPointerLock();
});
await sleep(300);
await page.evaluate(() => window.__rsr.setPause(false)); // 丢锁会弹面板，这里手动关掉
await sleep(200);
out.C_before = await snap();
await clickCenter();
await sleep(400);
out.C_after = await snap();

// D) 键盘空格跳过（对照）
await page.evaluate(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.startNew('tornado');
});
await sleep(800);
out.D_before = await snap();
await page.keyboard.press('Space');
await sleep(300);
out.D_after = await snap();

return out;
