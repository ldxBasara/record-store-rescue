// 诊断：按住左 Ctrl 时页面到底收到什么事件、input.state.crouch 是多少。
const out = {};
await page.evaluate(() => {
  window.__kd = [];
  window.addEventListener(
    'keydown',
    (e) => window.__kd.push({ t: 'down', code: e.code, key: e.key, ctrl: e.ctrlKey, repeat: e.repeat }),
    true,
  );
  window.addEventListener(
    'keyup',
    (e) => window.__kd.push({ t: 'up', code: e.code, key: e.key, ctrl: e.ctrlKey }),
    true,
  );
  window.addEventListener('blur', () => window.__kd.push({ t: 'blur' }), true);
  window.addEventListener('focus', () => window.__kd.push({ t: 'focus' }), true);
  return true;
});
const read = () =>
  page.evaluate(() => ({
    log: window.__kd.slice(),
    inputCrouch: window.__rsr.input.state.crouch,
    playerCrouch: +window.__rsr.player.state.crouch.toFixed(3),
    camY: +window.__rsr.gfx.camera.position.y.toFixed(3),
    focused: document.hasFocus(),
    active: document.activeElement ? document.activeElement.tagName : null,
  }));

out.before = await read();
await page.keyboard.down('ControlLeft');
await page.waitForTimeout(120);
out.at120 = await read();
await page.waitForTimeout(500);
out.at620 = await read();
await page.keyboard.up('ControlLeft');
await page.waitForTimeout(200);
out.after = await read();

// 对照：C 键
await page.evaluate(() => (window.__kd.length = 0));
await page.keyboard.down('KeyC');
await page.waitForTimeout(300);
out.cHeld = await read();
await page.keyboard.up('KeyC');
await page.waitForTimeout(200);
out.cReleased = await read();

return out;
