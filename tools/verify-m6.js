// M6 验收：演示模式（PRD §8）。
// run_script 的函数体：page / assert / console 在作用域内；page 只有 evaluate / mouse / keyboard / waitForTimeout / screenshot。
// 【已过期 · v0.8.0】这个脚本断言的是 v0.8.0 之前的产品决定，直接跑会失败或给出误导结论：
//   失效点：演示模式的 V / B 键（现在入口在暂停菜单的 4 位密码门后）、save.read() 要传槽位号。
//   v0.8.0 的对应验收见 tools/verify-v080-a.js（等级 / 提示双技能 / 去招牌）、-b.js（下蹲 / 幽灵）、
//   -c.js（暂停面板 / 三槽存档 / 密码门 / 演示镜头）、-d.js（视口）、-e.js（下蹲距离 / 升级 / 旧档兼容）、
//   -f.js 与 -g.js（幽灵实拍）。要恢复本脚本，按 docs/CHANGELOG.md 的 v0.8.0 段重写断言。
const out = {};

// —— 0）干净开局 + HUD 初始样子 ——
out.boot = await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  return {
    ok: R.shelf.stats.ok,
    bad: R.shelf.stats.bad,
    running: R.demo.running,
    speed: R.demo.speed,
    btn: document.getElementById('demoBtnLabel').textContent,
    speedBtn: document.getElementById('demoSpeedLabel').textContent,
    infoHidden: document.getElementById('demoInfo').hidden,
    left: R.demo.info().remaining,
  };
});

// —— 1）先捡两张到手牌（100、101），演示不应动它们；再把唱片 5 错放进槽位 0（槽位 0 的正确唱片是 0）——
out.ejectSetup = await page.evaluate(() => {
  const R = window.__rsr;
  let guard = 0;
  while (R.demo.speed !== 1 && guard++ < 5) R.demo.cycleSpeed(); // 显式回到 1×（速度档跨脚本保留）
  const picked = [];
  for (const r of [100, 101]) if (R.actions.pickGround(r)) picked.push(r);
  R.physics.take(5, false);
  const res = R.shelf.place(5, 0);
  R.slots.setSlot(0, res.ok ? 'ok' : 'bad');
  const sp = R.layout.slotPoses;
  R.records.setPose(5, sp[0], sp[1], sp[2], sp[3], sp[4], sp[5], sp[6]);
  R.hud.setProgress({ ok: R.shelf.stats.ok, bad: R.shelf.stats.bad, total: R.catalog.recordCount });
  return { picked, hand: R.hand.stack.slice(), placedOk: res.ok, bad: R.shelf.stats.bad, occ0: R.shelf.occupant[0] };
});

// —— 2）开演示（键盘 V），1× 下等 2.2 秒：槽位 0 应该先弹开 5、再放进 0 ——
await page.keyboard.press('KeyV');
await page.waitForTimeout(2200);
out.afterStart = await page.evaluate(() => {
  const R = window.__rsr;
  return {
    running: R.demo.running,
    speed: R.demo.speed,
    occ0: R.shelf.occupant[0],
    state0: R.state[0],
    state5: R.state[5],
    ok: R.shelf.stats.ok,
    bad: R.shelf.stats.bad,
    infoText: document.getElementById('demoInfo').textContent,
    infoHidden: document.getElementById('demoInfo').hidden,
    btn: document.getElementById('demoBtnLabel').textContent,
    skillBtnClass: document.getElementById('skillHint1').className,
    demoBtnOn: document.getElementById('demoBtn').classList.contains('on'),
    hand: R.hand.stack.slice(),
    state100: R.state[100],
    state101: R.state[101],
  };
});

// —— 3）演示期间：不计时、不能拾取 / 丢弃 / 轮换、技能不可用、玩家能走动 ——
out.during = await page.evaluate(async () => {
  const R = window.__rsr;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(400);
  const picked = R.hand.stack.slice();
  const handBefore = R.hand.stack.slice();
  const t0 = R.elapsedMs;
  const p0 = { x: R.player.state.x, z: R.player.state.z };
  const cast1 = R.skills.castHint1();
  const cast3 = R.skills.castSummon();
  // 合成鼠标按住（走真实的输入监听）+ 键盘 G / Q
  const canvas = document.getElementById('scene');
  canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0, clientX: 300, clientY: 300, bubbles: true }));
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyG', bubbles: true }));
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', bubbles: true }));
  await sleep(600);
  window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyG', bubbles: true }));
  window.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true }));
  const handAfter = R.hand.stack.slice();
  const t1 = R.elapsedMs;
  return {
    picked,
    handBefore,
    handAfter,
    handSame: JSON.stringify(handBefore) === JSON.stringify(handAfter),
    mode: R.actions.mode,
    cast1,
    cast3,
    elapsedDelta: t1 - t0,
    playerBefore: p0,
    playerAfter: { x: R.player.state.x, z: R.player.state.z },
    toast: document.getElementById('toast').textContent,
  };
});
// 玩家能走动：按住 W 0.6 秒
out.walk = await page.evaluate(async () => {
  const R = window.__rsr;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const p0 = { x: R.player.state.x, z: R.player.state.z };
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', bubbles: true }));
  await sleep(600);
  window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', bubbles: true }));
  const p1 = { x: R.player.state.x, z: R.player.state.z };
  return { moved: Math.hypot(p1.x - p0.x, p1.z - p0.z), running: R.demo.running };
});

// —— 4）速度三档：键盘 B 切 4× 再切 16×，量 2 秒内归位张数 ——
await page.keyboard.press('KeyB');
await page.waitForTimeout(150);
const speed4 = await page.evaluate(() => ({ speed: window.__rsr.demo.speed, label: document.getElementById('demoSpeedLabel').textContent }));
await page.keyboard.press('KeyB');
await page.waitForTimeout(150);
const speed16 = await page.evaluate(() => ({ speed: window.__rsr.demo.speed, label: document.getElementById('demoSpeedLabel').textContent }));
out.speed = { speed4, speed16 };
out.rate16 = await page.evaluate(async () => {
  const R = window.__rsr;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const t0 = performance.now();
  const ok0 = R.shelf.stats.ok;
  await sleep(2000);
  const dt = (performance.now() - t0) / 1000;
  const ok1 = R.shelf.stats.ok;
  return { placed: ok1 - ok0, seconds: dt, perSec: (ok1 - ok0) / dt, fps: R.stats.fps, physMs: R.physics.stats.stepMs, active: R.physics.activeCount };
});

// —— 5）停止（键盘 V）：立刻停下，状态必须自洽 ——
await page.keyboard.press('KeyV');
await page.waitForTimeout(200);
out.stopped = await page.evaluate(() => {
  const R = window.__rsr;
  const n = R.catalog.recordCount;
  const a = new Float32Array(7);
  const b = new Float32Array(7);
  const problems = [];
  let ground = 0;
  let hand = 0;
  let ok = 0;
  let bad = 0;
  let tt = 0;
  for (let r = 0; r < n; r++) {
    const s = R.state[r];
    if (s === 0) {
      ground++;
      R.physics.poseOf(r, a);
      R.records.poseOf(r, b);
      let d = 0;
      for (let i = 0; i < 7; i++) d = Math.max(d, Math.abs(a[i] - b[i]));
      if (d > 1e-4) problems.push(`地面唱片 ${r} 渲染位姿与物理差 ${d}`);
      if (R.records.isHidden(r)) problems.push(`地面唱片 ${r} 被隐藏`);
    } else if (s === 1) {
      hand++;
      if (!R.hand.stack.includes(r)) problems.push(`手牌状态 ${r} 不在栈里`);
    } else if (s === 2) {
      ok++;
      if (R.shelf.slotOf[r] !== r || R.shelf.occupant[r] !== r) problems.push(`归位唱片 ${r} 槽位不对`);
    } else if (s === 3) {
      bad++;
      const sl = R.shelf.slotOf[r];
      if (sl < 0 || R.shelf.occupant[sl] !== r) problems.push(`错放唱片 ${r} 占用不对`);
    } else if (s === 4) {
      tt++;
    } else {
      problems.push(`未知状态 ${r}=${s}`);
    }
  }
  if (R.flights.count() !== 0) problems.push(`还有 ${R.flights.count()} 张在飞`);
  if (hand !== R.hand.size()) problems.push(`手牌计数 ${hand} ≠ 栈长 ${R.hand.size()}`);
  return {
    handStack: R.hand.stack.slice(),
    running: R.demo.running,
    infoHidden: document.getElementById('demoInfo').hidden,
    btn: document.getElementById('demoBtnLabel').textContent,
    ground,
    hand,
    ok,
    bad,
    tt,
    stats: { ok: R.shelf.stats.ok, bad: R.shelf.stats.bad, albums: R.shelf.stats.albums },
    flights: R.flights.count(),
    problemCount: problems.length,
    problems: problems.slice(0, 8),
  };
});

// —— 6）停止后存了一份档，读回来世界不变 ——
await page.waitForTimeout(900);
out.save = await page.evaluate(() => {
  const R = window.__rsr;
  const d = R.save.read();
  if (!d) return { hasSave: false };
  const before = { ok: R.shelf.stats.ok, bad: R.shelf.stats.bad, hand: R.hand.stack.slice() };
  const err = R.loadSave(true);
  return {
    hasSave: true,
    err,
    before,
    after: { ok: R.shelf.stats.ok, bad: R.shelf.stats.bad, hand: R.hand.stack.slice() },
    same: before.ok === R.shelf.stats.ok && before.bad === R.shelf.stats.bad && JSON.stringify(before.hand) === JSON.stringify(R.hand.stack.slice()),
  };
});

return out;
