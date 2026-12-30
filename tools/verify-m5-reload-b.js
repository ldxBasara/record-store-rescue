// M5 验收 B-2（刷新后）：启动时静默读档 → 开始面板「继续整理」→ 点「继续」→ 与刷新前的指纹逐张比对。
// run_script 的函数体：page / assert / console 在作用域内。
// 前置：先跑 tools/verify-m5-reload.js，再把页面导航到不带 auto 的同一地址（重新启动）。
// 【已过期 · v0.8.0】这个脚本断言的是 v0.8.0 之前的产品决定，直接跑会失败或给出误导结论：
//   失效点：单键存档 rsr-save-v1、技能快照字段（skills.hint / points / everCount）。
//   v0.8.0 的对应验收见 tools/verify-v080-a.js（等级 / 提示双技能 / 去招牌）、-b.js（下蹲 / 幽灵）、
//   -c.js（暂停面板 / 三槽存档 / 密码门 / 演示镜头）、-d.js（视口）、-e.js（下蹲距离 / 升级 / 旧档兼容）、
//   -f.js 与 -g.js（幽灵实拍）。要恢复本脚本，按 docs/CHANGELOG.md 的 v0.8.0 段重写断言。
const out = { problems: [] };
const FP_KEY = 'rsr-verify-fp';

const readFp = () =>
  page.evaluate((FP_KEY) => {
    const s = localStorage.getItem(FP_KEY);
    return s ? JSON.parse(s) : null;
  }, FP_KEY);

const cmpNow = () =>
  page.evaluate((FP_KEY) => {
    const R = window.__rsr;
    const raw = localStorage.getItem(FP_KEY);
    if (!raw) return { error: '没有刷新前的指纹' };
    const A = JSON.parse(raw);
    const dec = (b64, T) => {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new T(bytes.buffer);
    };
    const n = R.state.length;
    const tmp = new Float32Array(7);
    const poses = new Float32Array(n * 7);
    const render = new Float32Array(n * 7);
    const hidden = new Uint8Array(n);
    for (let r = 0; r < n; r++) {
      R.physics.poseOf(r, tmp);
      poses.set(tmp, r * 7);
      R.records.poseOf(r, tmp);
      render.set(tmp, r * 7);
      hidden[r] = R.records.isHidden(r) ? 1 : 0;
    }
    const ring = R.slots.ring.instanceColor.array;
    const colorHist = {};
    for (let s = 0; s < n; s++) {
      const k = [ring[s * 3], ring[s * 3 + 1], ring[s * 3 + 2]].map((v) => v.toFixed(4)).join(',');
      colorHist[k] = (colorHist[k] || 0) + 1;
    }
    const marks = R.slots.marks.instanceMatrix.array;
    const markScale = [];
    for (let c = 0; c < R.layout.cells.length; c++) markScale.push(marks[c * 16]);
    const p = R.player.state;

    const diffs = [];
    const eq = (name, a, b, mask, tol = 0) => {
      let cnt = 0;
      let first = -1;
      let max = 0;
      for (let i = 0; i < a.length; i++) {
        if (mask && !mask(i)) continue;
        const d = Math.abs(a[i] - b[i]);
        if (d > max) max = d;
        if (d > tol) {
          cnt++;
          if (first < 0) first = i;
        }
      }
      if (cnt) diffs.push({ name, n: cnt, first, a: a[first], b: b[first], max });
    };
    const Astate = dec(A.state, Uint8Array);
    const Aslot = dec(A.slotOf, Int16Array);
    const Aposes = dec(A.poses, Float32Array);
    const Arender = dec(A.render, Float32Array);
    const Ahidden = dec(A.hidden, Uint8Array);
    eq('state', Astate, R.state);
    eq('slotOf', Aslot, R.shelf.slotOf);
    eq('poses(地面)', Aposes, poses, (i) => Astate[Math.floor(i / 7)] === 0, 1e-5);
    eq('render(地面)', Arender, render, (i) => Astate[Math.floor(i / 7)] === 0, 1e-5);
    eq('render(架上)', Arender, render, (i) => {
      const r = Math.floor(i / 7);
      return Astate[r] === 2 || Astate[r] === 3;
    }, 1e-5);
    eq('hidden', Ahidden, hidden);
    eq('hand', A.hand, R.hand.stack);
    eq('doneAlbums', A.doneAlbums, R.shelf.albumDone);
    eq('markScale', A.markScale, markScale);
    const now = {
      stats: { ...R.shelf.stats },
      skills: R.skills.snapshot(),
      skillsRaw: R.skills.serialize(),
      player: { x: p.x, z: p.z, yaw: p.yaw, pitch: p.pitch },
      colorHist,
      layoutIndex: R.layoutIndex,
      layoutId: R.stats.layoutId,
      progressText: document.getElementById('progressText').textContent,
      handCap: document.getElementById('handCap').textContent,
    };
    for (const k of Object.keys(now)) {
      if (JSON.stringify(A[k]) !== JSON.stringify(now[k])) diffs.push({ name: k, a: A[k], b: now[k] });
    }
    // 用时：读档后应等于「现在这份存档」里的用时（开始前不再走）。
    // 注意：导航离开时 pagehide 会再存一次，所以这份存档的用时比刷新前指纹里的略大，其余字段应完全一样
    const saveNow = JSON.parse(localStorage.getItem('rsr-save-v1'));
    if (Math.abs(R.elapsedMs - saveNow.elapsedMs) > 1) diffs.push({ name: 'elapsedMs', a: saveNow.elapsedMs, b: R.elapsedMs });
    if (saveNow.elapsedMs < A.elapsedMs) diffs.push({ name: 'elapsedMs(存档比刷新前还早)', a: A.elapsedMs, b: saveNow.elapsedMs });
    let maxPose = 0;
    for (let i = 0; i < Aposes.length; i++) {
      if (Astate[Math.floor(i / 7)] !== 0) continue;
      const d = Math.abs(Aposes[i] - poses[i]);
      if (d > maxPose) maxPose = d;
    }
    return { diffs, maxPoseDiff: maxPose, elapsed: { inFp: A.elapsedMs, inSave: saveNow.elapsedMs, now: Math.round(R.elapsedMs) }, now: { hand: R.hand.stack.slice(), stats: now.stats, player: now.player, elapsedMs: Math.round(R.elapsedMs), skills: { hint: now.skills.hint, summon: now.skills.summon, points: now.skills.points, everCount: now.skills.everCount }, hiddenCount: hidden.reduce((a, v) => a + v, 0) } };
  }, FP_KEY);

// ── 1. 启动：开始面板是「继续整理」，计时没开始走 ──
out.start = await page.evaluate(() => ({
  startHidden: document.getElementById('start').hidden,
  title: document.getElementById('startTitle').textContent,
  btn: document.getElementById('startBtn').textContent,
  lead: document.getElementById('startLead').textContent,
  noteHidden: document.getElementById('startNote').hidden,
  restartHidden: document.getElementById('startRestart').hidden,
  started: window.__rsr.started,
  paused: window.__rsr.paused,
  elapsedMs: Math.round(window.__rsr.elapsedMs),
}));
await page.waitForTimeout(700);
out.beforeStart = await page.evaluate(() => ({ started: window.__rsr.started, elapsedMs: Math.round(window.__rsr.elapsedMs) }));
if (out.start.startHidden || out.start.started) out.problems.push('启动后应该停在开始面板');
if (out.start.title !== '继续整理' || out.start.btn !== '继续' || out.start.restartHidden) out.problems.push('读到存档时开始面板不是「继续整理」');
if (out.start.noteHidden !== true) out.problems.push('读到好存档时不该有提示');
if (!/已用时长 \d\d:\d\d，总进度 \d+ \/ 3200/.test(out.start.lead)) out.problems.push('开始面板没有显示上次的用时与进度：' + out.start.lead);
if (out.beforeStart.elapsedMs !== out.start.elapsedMs) out.problems.push('点「继续」之前计时就在走');
if (out.start.paused) out.problems.push('启动时不该是暂停状态');

// ── 2. 启动读档后的世界：与刷新前逐张一致 ──
out.bootCmp = await cmpNow();
if (out.bootCmp.error) out.problems.push(out.bootCmp.error);
else if (out.bootCmp.diffs.length) out.problems.push('启动读档后与刷新前不一致：' + JSON.stringify(out.bootCmp.diffs));
await page.screenshot({ label: 'm5-start-continue' });

// ── 3. 点「继续」：开始跑、面板收起、计时接着走、技能点不重复 ──
{
  const b = await page.evaluate(() => {
    const r = document.getElementById('startBtn').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(400);
  const snap = () =>
    page.evaluate(() => ({
      started: window.__rsr.started,
      startHidden: document.getElementById('start').hidden,
      paused: window.__rsr.paused,
      locked: window.__rsr.input.state.locked,
      elapsedMs: Math.round(window.__rsr.elapsedMs),
      skills: window.__rsr.skills.snapshot(),
    }));
  const afterClick = await snap();
  // 内置浏览器在真实 mousedown 之后约 27 ms 会收走窗口焦点 → 刚锁上的鼠标被解除 → 按设计进入暂停。
  // 这是验收环境的限制（拿不到稳定的指针锁定），不是玩法问题；这里按 Tab 继续，再看计时是否接着走。
  let lockLostPaused = false;
  if (afterClick.started && afterClick.paused) {
    lockLostPaused = true;
    await page.keyboard.press('Tab');
    await page.waitForTimeout(700);
  }
  const afterResume = await snap();
  out.afterStart = { afterClick, afterResume, lockLostPaused };
  if (!afterClick.started || !afterClick.startHidden) out.problems.push('点「继续」之后没有进入游戏');
  if (afterResume.paused) out.problems.push('继续之后仍然停在暂停面板');
  if (!(afterResume.elapsedMs > out.start.elapsedMs + 400)) out.problems.push('点「继续」之后计时没有接着走');
  if (afterResume.skills.points !== out.bootCmp.now.skills.points || afterResume.skills.everCount !== out.bootCmp.now.skills.everCount) out.problems.push('刷新后技能点被重复计算');
}
out.afterStartCmp = await cmpNow();
{
  const real = out.afterStartCmp.diffs.filter((d) => !/^elapsedMs/.test(d.name));
  if (real.length) out.problems.push('开始后世界变了：' + JSON.stringify(real));
  if (out.afterStartCmp.elapsed.now <= out.afterStartCmp.elapsed.inSave) out.problems.push('开始后计时没有走');
}

// ── 4. 再存一次档（留给下一轮验开始面板上的「重新开始」）──
out.resaved = await page.evaluate(() => window.__rsr.requestSave(true));
if (!out.resaved) out.problems.push('刷新后存不上档');
return out;
