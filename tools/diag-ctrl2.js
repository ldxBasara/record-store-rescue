// 诊断 2：修饰键是否只有「单按 Ctrl」被吞；Ctrl+字母 能否进页面。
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
  return true;
});
const log = () => page.evaluate(() => window.__kd.splice(0, window.__kd.length));

// 1) Control（不带 Left）
await page.keyboard.down('Control');
await page.waitForTimeout(250);
out.control = await log();
await page.keyboard.up('Control');
await page.waitForTimeout(150);
out.controlUp = await log();

// 2) ControlLeft + KeyA：字母键带不带 ctrlKey
await page.keyboard.down('ControlLeft');
await page.waitForTimeout(150);
out.ctrlLeft = await log();
await page.keyboard.down('KeyA');
await page.waitForTimeout(150);
out.ctrlPlusA = await log();
await page.keyboard.up('KeyA');
await page.waitForTimeout(100);
out.ctrlPlusAUp = await log();
await page.keyboard.up('ControlLeft');
await page.waitForTimeout(150);
out.ctrlLeftUp = await log();

// 3) 单按 ControlRight
await page.keyboard.down('ControlRight');
await page.waitForTimeout(250);
out.controlRight = await log();
await page.keyboard.up('ControlRight');
await page.waitForTimeout(150);
out.controlRightUp = await log();

// 4) 页面自己派发一个 Ctrl 键事件，确认游戏代码这条路径本身是通的
out.synthetic = await page.evaluate(() => {
  const R = window.__rsr;
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ControlLeft', key: 'Control', ctrlKey: true, bubbles: true }));
  R.input.update ? R.input.update() : null;
  return { inputCrouch: R.input.state.crouch };
});
await page.waitForTimeout(400);
out.syntheticAfter = await page.evaluate(() => ({
  inputCrouch: window.__rsr.input.state.crouch,
  playerCrouch: +window.__rsr.player.state.crouch.toFixed(3),
  camY: +window.__rsr.gfx.camera.position.y.toFixed(3),
}));
await page.evaluate(() => {
  window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ControlLeft', key: 'Control', bubbles: true }));
});
await page.waitForTimeout(400);
out.syntheticReleased = await page.evaluate(() => ({
  inputCrouch: window.__rsr.input.state.crouch,
  playerCrouch: +window.__rsr.player.state.crouch.toFixed(3),
  camY: +window.__rsr.gfx.camera.position.y.toFixed(3),
}));

return out;
