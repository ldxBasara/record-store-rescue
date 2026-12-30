// 临时诊断：开场期间点画面为什么没跳过（落点是谁 / pointerdown 的 target 是谁）。
const sleep = (ms) => page.waitForTimeout(ms);
const out = {};

await page.evaluate(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.startNew('gale');
  window.__log = [];
  window.addEventListener(
    'pointerdown',
    (e) => {
      window.__log.push({
        target: e.target ? `${e.target.tagName}#${e.target.id}.${e.target.className}` : null,
        isCanvas: e.target === document.getElementById('scene'),
        lock: document.pointerLockElement ? document.pointerLockElement.id : null,
        t: +R.intro.progress.toFixed(3),
        running: R.intro.running,
      });
    },
    true,
  );
});
await sleep(800);

out.probe = await page.evaluate(() => {
  const c = document.getElementById('scene');
  const r = c.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const top = document.elementFromPoint(cx, cy);
  const stack = document.elementsFromPoint(cx, cy).slice(0, 6).map((e) => `${e.tagName}#${e.id}.${e.className}`);
  return {
    canvasRect: [r.left, r.top, r.right, r.bottom].map((v) => +v.toFixed(1)),
    canvasStyle: { pointerEvents: getComputedStyle(c).pointerEvents, display: getComputedStyle(c).display, zIndex: getComputedStyle(c).zIndex },
    topAtCenter: top ? `${top.tagName}#${top.id}.${top.className}` : null,
    stack,
    pointerLock: document.pointerLockElement ? document.pointerLockElement.id : null,
    introRunning: window.__rsr.intro.running,
  };
});

await page.mouse.click(out.probe.canvasRect[0] + (out.probe.canvasRect[2] - out.probe.canvasRect[0]) / 2, out.probe.canvasRect[1] + (out.probe.canvasRect[3] - out.probe.canvasRect[1]) / 2);
await sleep(300);

out.after = await page.evaluate(() => ({ log: window.__log, introRunning: window.__rsr.intro.running, door: +window.__rsr.doorSwing.angle.value.toFixed(4) }));
await page.evaluate(() => window.__rsr.intro.skip());
return out;
