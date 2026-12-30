// v0.8.0 验收 C：暂停面板重排、存档三槽、演示模式密码门 + 镜头跟随。
// run_script 的函数体：page / assert / console 在作用域内。
const out = {};

const clickSel = async (sel, nth = 0) => {
  const box = await page.evaluate(
    (arg) => {
      const el = document.querySelectorAll(arg.sel)[arg.nth];
      if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, disabled: !!el.disabled };
    },
    { sel, nth },
  );
  if (!box) return { ok: false, err: 'not found' };
  if (box.disabled) return { ok: false, err: 'disabled' };
  await page.mouse.click(box.x, box.y);
  await page.waitForTimeout(200);
  return { ok: true };
};

const slots = () =>
  page.evaluate(() => ({
    list: window.__rsr.save.list(),
    last: window.__rsr.save.lastSlot(),
    rows: Array.from(document.querySelectorAll('#slotList .slot-row')).map((row) => ({
      info: row.querySelector('.slot-info').textContent,
      loadDisabled: row.querySelectorAll('button')[1].disabled,
      delDisabled: row.querySelectorAll('button')[2].disabled,
    })),
    status: document.getElementById('saveStatus').textContent,
  }));

await page.evaluate(() => {
  const R = window.__rsr;
  for (let s = 1; s <= 3; s++) R.save.clear(s);
  localStorage.removeItem('rsr-save-slot');
  R.restart();
});
await page.waitForTimeout(500);

// ── 0. 造一点进度：摆 5 张（同一专辑）──
const album = await page.evaluate(() => {
  const a = window.__rsr.catalog.albums.filter((x) => x.size === 5)[0];
  return { first: a.first, size: a.size };
});
for (let k = 0; k < album.size; k++) {
  await page.evaluate((rr) => window.__rsr.actions.pickGround(rr), album.first + k);
  await page.waitForTimeout(240);
  await page.evaluate((rr) => window.__rsr.actions.place(rr), album.first + k);
  await page.waitForTimeout(280);
}
out.progress5 = await page.evaluate(() => window.__rsr.shelf.stats.ok);

// ── 1. 暂停面板结构 ──
await page.keyboard.press('Tab');
await page.waitForTimeout(400);
out.panel = await page.evaluate(() => {
  const $ = (id) => document.getElementById(id);
  const vis = (el) => !el.hidden && getComputedStyle(el).display !== 'none';
  return {
    open: !$('pausePanel').hidden,
    paused: window.__rsr.paused,
    elapsed: $('elapsed').textContent,
    skillPoints: $('skillPoints').textContent,
    skillRows: ['hint1', 'hint2', 'summon', 'ghost'].map((k) => ({
      k,
      lv: $(`${k}Lv`).textContent,
      desc: $(`${k}Desc`).textContent,
      upDisabled: $(`${k}Up`).disabled,
    })),
    sections: Array.from(document.querySelectorAll('#pausePanel .sec')).map((e) => e.textContent),
    slotRows: document.querySelectorAll('#slotList .slot-row').length,
    demoEntry: $('demoEntryBtn').textContent,
    demoSpeed: $('demoSpeedLabel').textContent,
    keysDesktopVisible: vis($('keysHelp')),
    keysTouchVisible: vis($('keysHelpTouch')),
    keysDesktop: $('keysHelp').textContent,
    hasResume: !!$('resumeBtn'),
    legacyIds: ['pSave', 'pLoad', 'demoBtn', 'hintUp'].filter((id) => $(id)),
  };
});
await page.screenshot({ label: 'v080-c-panel' });

// ── 2. 存档三槽：存入 1 → 再造进度 → 存入 2 → 读 1 → 删 2 ──
out.s0 = await slots();
await clickSel('#slotList .slot-row:nth-child(1) button:nth-of-type(1)');
out.s1 = await slots();

const album2 = await page.evaluate(() => {
  const a = window.__rsr.catalog.albums.filter((x) => x.size === 5)[1];
  return { first: a.first, size: a.size };
});
await page.keyboard.press('Tab'); // 关面板才能继续摆
await page.waitForTimeout(300);
for (let k = 0; k < album2.size; k++) {
  await page.evaluate((rr) => window.__rsr.actions.pickGround(rr), album2.first + k);
  await page.waitForTimeout(240);
  await page.evaluate((rr) => window.__rsr.actions.place(rr), album2.first + k);
  await page.waitForTimeout(280);
}
out.progress10 = await page.evaluate(() => window.__rsr.shelf.stats.ok);
await page.keyboard.press('Tab');
await page.waitForTimeout(400);

await clickSel('#slotList .slot-row:nth-child(2) button:nth-of-type(1)');
out.s2 = await slots();
await page.screenshot({ label: 'v080-c-slots' });

// 读槽位 1：进度应回到 5
await clickSel('#slotList .slot-row:nth-child(1) button:nth-of-type(2)');
await page.waitForTimeout(400);
out.afterLoad1 = await page.evaluate(() => ({
  ok: window.__rsr.shelf.stats.ok,
  last: window.__rsr.save.lastSlot(),
  status: document.getElementById('saveStatus').textContent,
  progressText: document.getElementById('progressText').textContent,
}));

// 删槽位 2（要点两次：第一次上膛）
await clickSel('#slotList .slot-row:nth-child(2) button:nth-of-type(3)');
out.armed = await page.evaluate(() => document.querySelectorAll('#slotList .slot-row')[1].querySelectorAll('button')[2].textContent);
await clickSel('#slotList .slot-row:nth-child(2) button:nth-of-type(3)');
out.afterDelete2 = await slots();

// HUD「保存」按钮 → 写进最近使用的槽位（面板开着时 HUD 按钮被遮罩盖住，所以先关面板）
await page.keyboard.press('Tab');
await page.waitForTimeout(300);
await clickSel('#saveBtn');
out.afterHudSave = await page.evaluate(() => ({
  last: window.__rsr.save.lastSlot(),
  toast: document.getElementById('toast').hidden ? null : document.getElementById('toast').textContent,
  slot1: window.__rsr.save.list()[0],
}));
await page.keyboard.press('Tab');
await page.waitForTimeout(300);

// ── 3. 旧单键存档迁移：槽位 1 空 + 旧键有档 → 搬到槽位 1 ──
out.migrate = await page.evaluate(() => {
  const R = window.__rsr;
  const k1 = 'rsr-save-v1-slot1';
  const legacy = 'rsr-save-v1';
  const raw = localStorage.getItem(k1);
  if (!raw) return { err: '槽位 1 没有存档，没法造旧档' };
  localStorage.setItem(legacy, raw);
  R.save.clear(1);
  const before = { slot1: !!localStorage.getItem(k1), legacy: !!localStorage.getItem(legacy) };
  const moved = R.save.migrate();
  const after = { slot1: !!localStorage.getItem(k1), legacy: !!localStorage.getItem(legacy), last: R.save.lastSlot() };
  // 槽位 1 已有存档时再迁移一次：不动
  localStorage.setItem(legacy, raw);
  const again = R.save.migrate();
  const still = { slot1: !!localStorage.getItem(k1), legacy: !!localStorage.getItem(legacy) };
  localStorage.removeItem(legacy);
  return { before, moved, after, again, still };
});

// ── 4. 密码门 ──
await page.evaluate(() => window.__rsr.setPause(true));
await page.waitForTimeout(300);
await clickSel('#demoEntryBtn');
out.gate = await page.evaluate(() => {
  const $ = (id) => document.getElementById(id);
  return {
    open: !$('demoGate').hidden,
    boxes: $('gateBoxes').children.length,
    padButtons: Array.from($('gatePad').querySelectorAll('button')).map((b) => b.dataset.k),
    inputElements: document.querySelectorAll('input,textarea,select').length,
    boxTag: $('gateBoxes').children[0].tagName,
    onIndex: Array.from($('gateBoxes').children).findIndex((e) => e.classList.contains('on')),
  };
});
await page.screenshot({ label: 'v080-c-gate' });

// 输错：1234
for (const d of ['1', '2', '3', '4']) await clickSel(`#gatePad button[data-k="${d}"]`);
out.gateWrong = await page.evaluate(() => ({
  msg: document.getElementById('gateMsg').textContent,
  bad: document.getElementById('gateMsg').classList.contains('bad'),
  digits: Array.from(document.getElementById('gateBoxes').children).map((e) => e.textContent).join(''),
  stillOpen: !document.getElementById('demoGate').hidden,
  demoRunning: window.__rsr.demo.running,
}));

// Esc：只关密码门，暂停面板保持打开
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
out.gateEsc = await page.evaluate(() => ({
  gateOpen: !document.getElementById('demoGate').hidden,
  panelOpen: !document.getElementById('pausePanel').hidden,
  paused: window.__rsr.paused,
}));

// 实体键盘输 8888
await clickSel('#demoEntryBtn');
for (const d of ['8', '8', '8', '8']) {
  await page.keyboard.press(`Digit${d}`);
  await page.waitForTimeout(120);
}
await page.waitForTimeout(500);
out.gateOk = await page.evaluate(() => ({
  gateOpen: !document.getElementById('demoGate').hidden,
  panelOpen: !document.getElementById('pausePanel').hidden,
  paused: window.__rsr.paused,
  demoRunning: window.__rsr.demo.running,
  demoInfo: window.__rsr.demo.info(),
}));

// ── 5. 演示镜头跟随 ──
const cam = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const c = R.gfx.camera.position;
    const v = R.demo.view();
    return {
      cam: [+c.x.toFixed(2), +c.y.toFixed(2), +c.z.toFixed(2)],
      view: v ? [+v.px.toFixed(2), +v.py.toFixed(2), +v.pz.toFixed(2)] : null,
      look: v ? [+v.lx.toFixed(2), +v.ly.toFixed(2), +v.lz.toFixed(2)] : null,
      player: [+R.player.state.x.toFixed(2), +R.player.state.z.toFixed(2)],
      ok: R.shelf.stats.ok,
      remaining: R.demo.info().remaining,
    };
  });
out.demoCam = [];
for (let i = 0; i < 8; i++) {
  out.demoCam.push(await cam());
  await page.waitForTimeout(700);
}
await page.screenshot({ label: 'v080-c-demo-follow' });

// 演示期间按 W：玩家不该动
await page.keyboard.down('KeyW');
await page.waitForTimeout(600);
await page.keyboard.up('KeyW');
out.demoNoMove = await page.evaluate(() => ({
  player: [+window.__rsr.player.state.x.toFixed(3), +window.__rsr.player.state.z.toFixed(3)],
  skillsOff: document.getElementById('skillGhost').dataset.s,
}));

// 停止演示（面板里点「停止演示」，不需要密码）
await page.evaluate(() => window.__rsr.setPause(true));
await page.waitForTimeout(300);
out.stopBtn = await page.evaluate(() => document.getElementById('demoEntryBtn').textContent);
await clickSel('#demoEntryBtn');
await page.waitForTimeout(400);
out.afterStop = await page.evaluate(() => {
  const R = window.__rsr;
  const c = R.gfx.camera.position;
  return {
    demoRunning: R.demo.running,
    cam: [+c.x.toFixed(2), +c.y.toFixed(2), +c.z.toFixed(2)],
    player: [+R.player.state.x.toFixed(2), +R.player.state.z.toFixed(2)],
    eye: 1.6,
    entryText: document.getElementById('demoEntryBtn').textContent,
    ok: R.shelf.stats.ok,
  };
});
await page.keyboard.press('Tab');
await page.waitForTimeout(300);

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
