// 诊断 3：冷却中按 4 为什么没有提示；并用能进页面的 'Control' 键名重测下蹲。
const out = {};

await page.evaluate(() => window.__rsr.restart());
await page.waitForTimeout(500);

// 放一次幽灵（进入 90 秒冷却）
await page.keyboard.press('Digit4');
await page.waitForTimeout(400);
out.first = await page.evaluate(() => {
  const R = window.__rsr;
  const t = document.getElementById('toast');
  return { toast: t.hidden ? null : t.textContent, busy: R.skills.ghostBusy(), btn: document.getElementById('skillGhost').dataset.s };
});

// 等它忙完
let busy = true;
for (let i = 0; i < 40 && busy; i++) {
  await page.waitForTimeout(500);
  busy = await page.evaluate(() => window.__rsr.skills.ghostBusy());
}
await page.waitForTimeout(900);
out.idle = await page.evaluate(() => {
  const R = window.__rsr;
  const t = document.getElementById('toast');
  return {
    toast: t.hidden ? null : t.textContent,
    busy: R.skills.ghostBusy(),
    btn: document.getElementById('skillGhost').dataset.s,
    btnSub: document.querySelector('#skillGhost .skill-sub').textContent,
    panelHidden: document.getElementById('pausePanel').hidden,
    paused: R.paused,
  };
});

// 冷却中再按 4：逐帧盯 toast
await page.evaluate(() => {
  window.__toastLog = [];
  const t = document.getElementById('toast');
  const obs = new MutationObserver(() => {
    window.__toastLog.push({ hidden: t.hidden, text: t.textContent, at: Math.round(performance.now()) });
  });
  obs.observe(t, { attributes: true, childList: true, characterData: true, subtree: true });
  window.__keyLog = [];
  window.addEventListener('keydown', (e) => window.__keyLog.push({ code: e.code, repeat: e.repeat }), true);
  return true;
});
await page.keyboard.press('Digit4');
await page.waitForTimeout(60);
out.at60 = await page.evaluate(() => ({
  toast: document.getElementById('toast').hidden ? null : document.getElementById('toast').textContent,
  keys: window.__keyLog.slice(),
  toastLog: window.__toastLog.slice(),
}));
await page.waitForTimeout(400);
out.at460 = await page.evaluate(() => ({
  toast: document.getElementById('toast').hidden ? null : document.getElementById('toast').textContent,
  keys: window.__keyLog.slice(),
  toastLog: window.__toastLog.slice(),
  btn: document.getElementById('skillGhost').dataset.s,
}));

// 同一帧里直接调 castGhost，看返回值
out.direct = await page.evaluate(() => {
  const R = window.__rsr;
  const before = document.getElementById('toast').textContent;
  const ok = R.skills.castGhost();
  return { ok, before, after: document.getElementById('toast').textContent, hidden: document.getElementById('toast').hidden };
});

// ── 用 'Control'（能进页面）重测下蹲 ──
const eye = () =>
  page.evaluate(() => ({
    inputCrouch: window.__rsr.input.state.crouch,
    crouch: +window.__rsr.player.state.crouch.toFixed(3),
    camY: +window.__rsr.gfx.camera.position.y.toFixed(3),
  }));
out.crouch = { stand: await eye() };
await page.keyboard.down('Control');
await page.waitForTimeout(700);
out.crouch.held = await eye();
await page.keyboard.up('Control');
await page.waitForTimeout(700);
out.crouch.released = await eye();

return out;
