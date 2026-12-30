// v0.9.1 追评验收 C：通关庆祝与结算（绕店一圈 → 小幽灵礼花/表情轮换 → 木板逐行刻字 → 收起木板恢复操作）。
// run_script 的函数体：page / assert / console 在作用域内。
// 触发方式：把 shelf.stats.ok 直接推到 3200（真摆 3200 张不现实），主循环的完成检测会走真实路径调 finale.start(settleRows())。
const sleep = (ms) => page.waitForTimeout(ms);
const out = {};
const ev = (fn, arg) => page.evaluate(fn, arg);

// ▶ 起一局
await ev(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.hud.setTouch(false);
  R.input.state.touch = true;
  R.startNew('quake');
  R.intro.skip();
});
await sleep(500);

// 0) 真实按住 W 走 0.7 秒：给结算「步数」一行造非零数据（v0.9.2）
await page.keyboard.down('KeyW');
await sleep(700);
await page.keyboard.up('KeyW');
await sleep(120);

// 1) 造真实统计（拾取 1 次 + 高亮唱片 1 次）+ 错放 7 张 / 9 次 → 进度推到满 → 主循环自动触发庆祝
out.trigger = await ev(async () => {
  const R = window.__rsr;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < R.catalog.recordCount; i++) if (R.state[i] === 0) { R.actions.pickGround(i); break; }
  await wait(200);
  const useOk = R.skills.castHint1();
  await wait(300);
  R.shelf.stats.wrongRecords = 7;
  R.shelf.stats.badPlaces = 9;
  R.shelf.stats.ok = R.catalog.recordCount;
  const t0 = performance.now();
  while (!R.finale.active && performance.now() - t0 < 3000) await wait(40);
  return {
    useOk,
    waitedMs: Math.round(performance.now() - t0),
    active: R.finale.active,
    done: R.finale.done,
    phase: R.finale.phase,
    bodyFinale: document.body.classList.contains('finale'),
    started: R.started,
    paused: R.paused,
    display: {
      progress: getComputedStyle(document.getElementById('progress')).display,
      skills: getComputedStyle(document.getElementById('skills')).display,
      hand: getComputedStyle(document.getElementById('hand')).display,
      pauseBtn: getComputedStyle(document.getElementById('pauseBtnTouch')).display,
    },
    uses: { ...R.skills.uses },
    counts: { ...R.actions.counts },
    walk: { dist: +R.walk.dist.toFixed(2), steps: R.walk.steps },
    total: R.catalog.recordCount,
    albums: R.catalog.albums.length,
  };
});

// 2) 绕店：半径 6.6 / 高 3.3 / 角度随时间推进；中途按 Esc 不暂停
const orbit = [];
let esc = null;
for (let i = 0; i < 8; i++) {
  await sleep(450);
  const s = await ev(() => {
    const R = window.__rsr;
    const c = R.gfx.camera.position;
    return {
      phase: R.finale.phase,
      r: +Math.hypot(c.x, c.z).toFixed(2),
      y: +c.y.toFixed(2),
      ang: +Math.atan2(c.x, c.z).toFixed(3),
      paused: R.paused,
      panelHidden: document.getElementById('pausePanel').hidden,
    };
  });
  orbit.push({ t: (i + 1) * 450, ...s });
  if (i === 1) {
    await page.keyboard.press('Escape');
    await sleep(150);
    esc = await ev(() => ({
      paused: window.__rsr.paused,
      panelHidden: document.getElementById('pausePanel').hidden,
      finaleActive: window.__rsr.finale.active,
      phase: window.__rsr.finale.phase,
    }));
  }
}
out.orbit = orbit;
out.escDuringOrbit = esc;

// 3) 等进入舞台机位，连续采样 4 秒：表情轮换 / 礼花不断 / 木板逐行刻出
out.stage = await ev(async () => {
  const R = window.__rsr;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const t0 = performance.now();
  while (R.finale.phase !== 'stage' && performance.now() - t0 < 14000) await wait(50);
  const waited = Math.round(performance.now() - t0);
  const c = R.gfx.camera.position;
  R.gfx.camera.updateMatrixWorld();
  const m = R.gfx.camera.matrixWorld.elements;
  const alive = () => R.finale.particles.reduce((n, p) => n + (p.life > 0 ? 1 : 0), 0);
  const samples = [];
  for (let i = 0; i < 16; i++) {
    await wait(250);
    samples.push({
      ms: Math.round(performance.now() - t0),
      face: R.spirit.face,
      popperOn: R.spirit.popperOn,
      holding: R.spirit.holding,
      confettiVis: R.finale.confetti.visible,
      alive: alive(),
      settleShown: R.hud.settleShown,
      rows: document.querySelectorAll('#carveList li').length,
      carved: document.querySelectorAll('#carveList li.on').length,
      paused: R.paused,
    });
  }
  return {
    waitedMs: waited,
    phase: R.finale.phase,
    cam: [c.x, c.y, c.z].map((v) => +v.toFixed(2)),
    lookDir: [-m[8], -m[9], -m[10]].map((v) => +v.toFixed(3)),
    spiritPos: [R.spirit.position.x, R.spirit.position.y, R.spirit.position.z].map((v) => +v.toFixed(2)),
    faceAtStage: samples[0] ? samples[0].face : null,
    samples,
  };
});

// 4) 木板内容（刻完之后的文字）
out.board = await ev(() => {
  const $ = (id) => document.getElementById(id);
  const q = (sel) => document.querySelector(sel);
  const lis = [...document.querySelectorAll('#carveList li')];
  return {
    settleShown: window.__rsr.hud.settleShown,
    kicker: q('#settlePanel .board-kicker').textContent.trim(),
    title: q('#settlePanel .board-title').textContent.trim(),
    foot: q('#settlePanel .board-foot').textContent.trim(),
    rows: lis.map((li) => `${li.querySelector('.ck').textContent} = ${li.querySelector('.cv').textContent}`),
    allOn: lis.length > 0 && lis.every((li) => li.classList.contains('on')),
    closeText: $('settleClose').textContent.trim(),
  };
});

// 5) 木板出来后：礼花不停 + 表情继续变
out.afterBoard = await ev(async () => {
  const R = window.__rsr;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const alive = [];
  const faces = [];
  for (let i = 0; i < 10; i++) {
    await wait(320);
    alive.push(R.finale.particles.reduce((n, p) => n + (p.life > 0 ? 1 : 0), 0));
    faces.push(R.spirit.face);
  }
  return {
    alive,
    minAlive: Math.min(...alive),
    faces,
    turns: faces.filter((f, i) => i > 0 && f !== faces[i - 1]).length,
  };
});

// 6) 真实点击「收起木板，继续逛店」→ 庆祝收尾、回到玩家视角、HUD 恢复
const btn = await ev(() => {
  const el = document.getElementById('settleClose');
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
});
await page.mouse.click(btn.x, btn.y);
await sleep(700);
out.closed = await ev(() => {
  const R = window.__rsr;
  const c = R.gfx.camera.position;
  return {
    active: R.finale.active,
    done: R.finale.done,
    phase: R.finale.phase,
    bodyFinale: document.body.classList.contains('finale'),
    settleShown: R.hud.settleShown,
    popperOn: R.spirit.popperOn,
    spiritHolding: R.spirit.holding,
    face: R.spirit.face,
    confettiVis: R.finale.confetti.visible,
    alive: R.finale.particles.reduce((n, p) => n + (p.life > 0 ? 1 : 0), 0),
    progressDisp: getComputedStyle(document.getElementById('progress')).display,
    pauseBtnDisp: getComputedStyle(document.getElementById('pauseBtnTouch')).display,
    cam: [c.x, c.y, c.z].map((v) => +v.toFixed(2)),
    paused: R.paused,
    started: R.started,
  };
});

// 7) 收尾之后操作照常：还能拾取一张唱片；完成检测不会再次触发庆祝
out.resume = await ev(async () => {
  const R = window.__rsr;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const handBefore = R.hand.size();
  let picked = null;
  for (let i = 0; i < R.catalog.recordCount; i++) if (R.state[i] === 0) { picked = i; break; }
  const ok = picked != null ? R.actions.pickGround(picked) : false;
  await wait(400);
  return {
    picked,
    pickOk: ok,
    handBefore,
    handAfter: R.hand.size(),
    finaleActive: R.finale.active,
    finaleDone: R.finale.done,
    paused: R.paused,
  };
});

return out;
