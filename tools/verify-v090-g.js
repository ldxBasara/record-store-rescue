// v0.9.0 验收 G：「点一下画面跳过开场」那一下，会不会同时被当成一次作业（捡起准星下的唱片）。
// 做法：先把准星对准一张落地的唱片，确认开场正在播，再跳过开场，看开场结束后的第一帧有没有收到 primaryPressed / tap、手牌有没有多一张。
// run_script 的函数体：page / assert / console 在作用域内。
const sleep = (ms) => page.waitForTimeout(ms);
const out = { steps: [] };

// 记录器：每次 actions.update 收到的输入边沿 + 这一帧之后的手牌 / 目标（每帧一条）
await page.evaluate(() => {
  const R = window.__rsr;
  const orig = R.actions.update;
  window.__leak = [];
  R.actions.update = (dt, inp) => {
    const before = { intro: R.intro.running, pressed: !!inp.primaryPressed, tap: !!inp.tap, primary: !!inp.primary, ms: Math.round(performance.now()) };
    const res = orig(dt, inp);
    window.__leak.push({ ...before, hand: R.hand.size(), mode: R.actions.mode || '—', target: R.actions.target ? R.actions.target.kind : null });
    return res;
  };
});

// 干净的起点：先放掉鼠标锁（会弹暂停面板），再关面板；确认没暂停、没开场
const reset = async () => {
  await page.evaluate(() => {
    const R = window.__rsr;
    R.intro.skip();
    if (document.pointerLockElement) document.exitPointerLock();
  });
  await sleep(250);
  await page.evaluate(() => {
    const R = window.__rsr;
    R.setPause(false);
    R.input.state.touch = true; // requestLock() 直接 return：不锁鼠标，模拟「锁不上」的环境
    R.input.state.lockFailed = true;
  });
  await sleep(150);
  const s = await page.evaluate(() => ({ paused: window.__rsr.paused, lock: document.pointerLockElement ? document.pointerLockElement.id : null, intro: window.__rsr.intro.running }));
  if (s.paused || s.lock || s.intro) throw new Error(`起点不干净：${JSON.stringify(s)}`);
};

// 把准星对准一张落地的唱片（布局位姿），返回瞄准的那张
const aimAtRecord = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const P = R.LAYOUTS[R.layoutIndex].poses;
    const n = R.catalog.recordCount;
    const eye = 1.6;
    const tries = [];
    for (let r = 0; r < n; r++) {
      const o = r * 7;
      if (P[o + 1] > 0.08) continue; // 只看落在地上的
      tries.push({ r, d: Math.hypot(P[o] - 7.5, P[o + 2] - 6.9) });
    }
    tries.sort((a, b) => a.d - b.d);
    for (const { r } of tries.slice(0, 400)) {
      const o = r * 7;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const px = P[o] + Math.cos(a) * 1.2;
        const pz = P[o + 2] + Math.sin(a) * 1.2;
        if (Math.abs(px) > 11 || Math.abs(pz) > 7) continue;
        R.player.setPose(px, pz, 0, 0);
        const s = R.player.state;
        if (Math.hypot(s.x - px, s.z - pz) > 0.05) continue; // 被碰撞体推开了，换个方向
        const dx = P[o] - s.x;
        const dz = P[o + 2] - s.z;
        const dy = P[o + 1] - eye;
        s.yaw = Math.atan2(-dx, -dz);
        s.pitch = Math.atan2(dy, Math.hypot(dx, dz));
        R.player.apply();
        return { r, pos: [+s.x.toFixed(2), +s.z.toFixed(2)], yaw: +s.yaw.toFixed(3), pitch: +s.pitch.toFixed(3) };
      }
    }
    return null;
  });

const pre = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const s = { running: R.intro.running, progress: +R.intro.progress.toFixed(3), hand: R.hand.size(), paused: R.paused };
    window.__leak.length = 0;
    return s;
  });

const post = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    return {
      frames: window.__leak.length,
      firstFrames: window.__leak.slice(0, 3),
      introRunning: R.intro.running,
      hand: R.hand.size(),
      mode: R.actions.mode || '—',
      target: R.actions.target ? R.actions.target.kind : null,
      lock: document.pointerLockElement ? document.pointerLockElement.id : null,
      paused: R.paused,
    };
  });

const center = () =>
  page.evaluate(() => {
    const r = document.getElementById('scene').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });

// ── 1) 鼠标：不锁鼠标的环境里点画面跳过 ──
await reset();
await page.evaluate(() => window.__rsr.startNew('gale'));
const aim1 = await aimAtRecord();
await sleep(700);
const pre1 = await pre();
await page.mouse.click((await center()).x, (await center()).y);
await sleep(400);
out.steps.push(['鼠标点画面跳过', { aimed: aim1, before: pre1, after: await post() }]);

// ── 2) 触屏：pointerdown(touch) → touchstart → touchend（真实触摸的事件顺序）──
await reset();
await page.evaluate(() => window.__rsr.startNew('gale'));
const aim2 = await aimAtRecord();
await sleep(700);
const pre2 = await pre();
await page.evaluate(() => {
  const c = document.getElementById('scene');
  const r = c.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  const touch = new Touch({ identifier: 7, target: c, clientX: x, clientY: y });
  c.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true, cancelable: true, clientX: x, clientY: y }));
  c.dispatchEvent(new TouchEvent('touchstart', { changedTouches: [touch], touches: [touch], bubbles: true, cancelable: true }));
  c.dispatchEvent(new TouchEvent('touchend', { changedTouches: [touch], touches: [], bubbles: true, cancelable: true }));
});
await sleep(400);
out.steps.push(['触屏点一下跳过', { aimed: aim2, before: pre2, after: await post() }]);

// ── 3) 键盘空格跳过（对照：不应该有作业边沿）──
await reset();
await page.evaluate(() => window.__rsr.startNew('gale'));
const aim3 = await aimAtRecord();
await sleep(700);
const pre3 = await pre();
await page.keyboard.press('Space');
await sleep(400);
out.steps.push(['空格跳过（对照）', { aimed: aim3, before: pre3, after: await post() }]);

// ── 4) 对照：开场播完之后再点一下画面，应该正常捡起（证明准星确实对着唱片）──
await reset();
await page.evaluate(() => window.__rsr.startNew('gale'));
const aim4 = await aimAtRecord();
await page.evaluate(() => window.__rsr.intro.skip());
await sleep(300);
const pre4 = await pre();
await page.mouse.click((await center()).x, (await center()).y);
await sleep(400);
out.steps.push(['播完后点一下（对照：应该捡起）', { aimed: aim4, before: pre4, after: await post() }]);

await page.evaluate(() => {
  const R = window.__rsr;
  R.input.state.touch = false;
  R.input.state.lockFailed = false;
});
return out;
