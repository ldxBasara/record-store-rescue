// M5 验收 A：暂停与计时、存档往返（页内）、自动保存、重开、换一批、损坏存档、HUD 按钮。
// run_script 的函数体：page / assert / console 在作用域内。
// 前置：页面以 ?debug=1&auto=1 打开（视为已开始）。
// 【已过期 · v0.8.0】这个脚本断言的是 v0.8.0 之前的产品决定，直接跑会失败或给出误导结论：
//   失效点：暂停面板的技能行 id（hintLv / hintDesc / hintUp）、单键存档 rsr-save-v1、技能快照形状（s.hint / s.points / s.everCount）。
//   v0.8.0 的对应验收见 tools/verify-v080-a.js（等级 / 提示双技能 / 去招牌）、-b.js（下蹲 / 幽灵）、
//   -c.js（暂停面板 / 三槽存档 / 密码门 / 演示镜头）、-d.js（视口）、-e.js（下蹲距离 / 升级 / 旧档兼容）、
//   -f.js 与 -g.js（幽灵实拍）。要恢复本脚本，按 docs/CHANGELOG.md 的 v0.8.0 段重写断言。
const out = { problems: [] };
const KEY = 'rsr-save-v1';

await page.evaluate(() => {
  const R = window.__rsr;
  const tmp = new Float32Array(7);
  const n = R.state.length;

  /** 把当前世界拍成一份可比较的指纹 */
  function fp() {
    const poses = new Array(n * 7);
    const render = new Array(n * 7);
    const hidden = new Array(n);
    for (let r = 0; r < n; r++) {
      R.physics.poseOf(r, tmp);
      for (let i = 0; i < 7; i++) poses[r * 7 + i] = tmp[i];
      R.records.poseOf(r, tmp);
      for (let i = 0; i < 7; i++) render[r * 7 + i] = tmp[i];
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
    return {
      state: Array.from(R.state),
      slotOf: Array.from(R.shelf.slotOf),
      occupant: Array.from(R.shelf.occupant),
      poses,
      render,
      hidden,
      hand: R.hand.stack.slice(),
      stats: { ...R.shelf.stats },
      skills: R.skills.snapshot(),
      skillsRaw: R.skills.serialize(),
      player: { x: p.x, z: p.z, yaw: p.yaw, pitch: p.pitch },
      elapsedMs: R.elapsedMs,
      layoutIndex: R.layoutIndex,
      layoutId: R.stats.layoutId,
      colorHist,
      markScale,
      doneAlbums: Array.from(R.shelf.albumDone),
      progressText: document.getElementById('progressText').textContent,
      handCap: document.getElementById('handCap').textContent,
    };
  }

  /** 两份指纹的差异（只比有意义的部分：位姿只比地上与架上的；渲染位姿带 1e-4 的容差，飞行插值收尾有浮点尾巴） */
  function cmp(A, B) {
    const diffs = [];
    const eq = (name, a, b, mask, tol = 0) => {
      let cnt = 0;
      let first = -1;
      let max = 0;
      let maxAt = -1;
      const comps = {}; // 位姿数组按 7 个一组：统计是哪个分量超出容差
      for (let i = 0; i < a.length; i++) {
        if (mask && !mask(i)) continue;
        const d = Math.abs(a[i] - b[i]);
        if (d > max) {
          max = d;
          maxAt = i;
        }
        if (d > tol) {
          cnt++;
          if (first < 0) first = i;
          const c = i % 7;
          comps[c] = (comps[c] || 0) + 1;
        }
      }
      if (cnt) diffs.push({ name, n: cnt, first, a: a[first], b: b[first], max, maxAt, comps });
    };
    const onGround = (i) => A.state[i] === 0;
    const notHand = (i) => A.state[i] !== 1;
    eq('state', A.state, B.state);
    eq('slotOf', A.slotOf, B.slotOf);
    eq('occupant', A.occupant, B.occupant);
    // 位姿按 float32 精度比：Rapier 写回四元数时会归一化，读档 / 重开后的值可能差 1 ulp（约 1e-7）
    eq('poses(地面)', A.poses, B.poses, (i) => onGround(Math.floor(i / 7)), 1e-5);
    eq('render(地面)', A.render, B.render, (i) => onGround(Math.floor(i / 7)), 1e-5);
    eq('render(架上)', A.render, B.render, (i) => {
      const r = Math.floor(i / 7);
      return A.state[r] === 2 || A.state[r] === 3;
    }, 1e-4);
    eq('hidden(手牌)', A.hidden, B.hidden, (i) => !notHand(i));
    eq('hand', A.hand, B.hand);
    eq('doneAlbums', A.doneAlbums, B.doneAlbums);
    eq('markScale', A.markScale, B.markScale);
    for (const k of ['stats', 'skills', 'skillsRaw', 'player', 'colorHist', 'layoutIndex', 'layoutId', 'progressText', 'handCap']) {
      if (JSON.stringify(A[k]) !== JSON.stringify(B[k])) diffs.push({ name: k, a: A[k], b: B[k] });
    }
    if (Math.abs(A.elapsedMs - B.elapsedMs) > 1) diffs.push({ name: 'elapsedMs', a: A.elapsedMs, b: B.elapsedMs });
    return diffs;
  }

  const rectOf = (id) => {
    const r = document.getElementById(id).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  const toast = () => (document.getElementById('toast').hidden ? null : document.getElementById('toast').textContent);
  const saveRaw = () => localStorage.getItem('rsr-save-v1');
  const saveInfo = () => {
    const s = saveRaw();
    if (!s) return null;
    const d = JSON.parse(s);
    return { bytes: s.length, v: d.v, layoutIndex: d.layoutIndex, layoutId: d.layoutId, savedAt: d.savedAt, elapsedMs: d.elapsedMs, hand: d.hand, skills: { hint: d.skills.hint, summon: d.skills.summon, spent: d.skills.spent }, player: d.player };
  };
  /** 屏幕上（除暂停面板与调试信息外）有没有 mm:ss 形式的计时 */
  const timerLeaks = () => {
    const wasHidden = [];
    for (const id of ['pausePanel', 'debug', 'start']) {
      const el = document.getElementById(id);
      wasHidden.push([el, el.hidden]);
      el.hidden = true;
    }
    const text = document.body.innerText;
    for (const [el, h] of wasHidden) el.hidden = h;
    return text.match(/\b\d{1,2}:\d{2}\b/g) || [];
  };

  window.__t = { fp, cmp, rectOf, toast, saveRaw, saveInfo, timerLeaks };
});

// ── S0. 从干净的世界开始（上一轮可能停在第二批，先切回第一批）──
await page.evaluate(() => {
  const R = window.__rsr;
  if (R.layoutIndex !== 0) R.swap();
  R.restart();
});
await page.waitForTimeout(400);
out.S0 = await page.evaluate(() => {
  const R = window.__rsr;
  let nonZero = 0;
  for (let r = 0; r < R.state.length; r++) if (R.state[r] !== 0) nonZero++;
  return { nonZero, hand: R.hand.size(), stats: { ...R.shelf.stats }, save: window.__t.saveRaw() === null, started: R.started, layoutIndex: R.layoutIndex };
});

// ── S1. 走两步，让玩家位置偏离出生点 ──
await page.keyboard.down('KeyW');
await page.waitForTimeout(500);
await page.keyboard.up('KeyW');
await page.waitForTimeout(150);

// ── S2. 摆出一个不平凡的世界：整辑完成 5 个（1 技能点）、部分归位、错放 1 张、手牌 4 张 ──
const albums = await page.evaluate(() =>
  window.__rsr.catalog.albums.filter((a) => a.size === 5).slice(0, 7).map((a) => ({ index: a.index, first: a.first, size: a.size })),
);
const pick = async (r) => {
  await page.evaluate((rr) => window.__rsr.actions.pickGround(rr), r);
  await page.waitForTimeout(200);
};
const place = async (s) => {
  await page.evaluate((ss) => window.__rsr.actions.place(ss), s);
  await page.waitForTimeout(240);
};
// 整辑完成 5 个专辑 → 1 技能点
for (let i = 0; i < 5; i++) {
  for (let k = 0; k < albums[i].size; k++) {
    await pick(albums[i].first + k);
    await place(albums[i].first + k);
  }
}
// 第 6 个专辑归位 3 张
for (let k = 0; k < 3; k++) {
  await pick(albums[5].first + k);
  await place(albums[5].first + k);
}
// 第 7 个专辑的第一张错放到第 6 个专辑的第 4 个槽位
await pick(albums[6].first);
await place(albums[5].first + 3);
// 手牌 4 张，再轮换一次改变栈顺序
await pick(albums[5].first + 3);
await pick(albums[5].first + 4);
await pick(albums[6].first + 1);
await pick(albums[6].first + 2);
await page.keyboard.press('KeyE');
await page.waitForTimeout(200);
out.S2 = await page.evaluate(() => {
  const R = window.__rsr;
  return { hand: R.hand.stack.slice(), stats: { ...R.shelf.stats }, skills: R.skills.snapshot(), toast: window.__t.toast() };
});

// ── S3. 计时：只在暂停面板里显示 ──
{
  const t0 = await page.evaluate(() => ({ ms: window.__rsr.elapsedMs, leaks: window.__t.timerLeaks(), panelHidden: document.getElementById('pausePanel').hidden }));
  await page.waitForTimeout(1000);
  const t1 = await page.evaluate(() => ({ ms: window.__rsr.elapsedMs, leaks: window.__t.timerLeaks() }));
  out.S3 = { t0, t1, advancedMs: Math.round(t1.ms - t0.ms) };
  if (!(t1.ms - t0.ms > 700 && t1.ms - t0.ms < 1400)) out.problems.push('计时没有按真实时间走');
  if (t0.leaks.length || t1.leaks.length) out.problems.push('暂停面板之外出现了计时');
}

// ── S4. 暂停：Tab 打开 → 物理 / 计时 / 玩家都停 → 升级技能 → 继续（物理恢复）→ HUD 暂停按钮 → 面板内保存 ──
await page.keyboard.press('Tab');
await page.waitForTimeout(350);
{
  const before = await page.evaluate(() => {
    const R = window.__rsr;
    const r = R.hand.top();
    R.actions.drop(); // 暂停中丢一张：物理世界里有活跃刚体，但不应该被步进
    const p = new Float32Array(7);
    R.physics.poseOf(r, p);
    return {
      paused: R.paused,
      panelHidden: document.getElementById('pausePanel').hidden,
      elapsedText: document.getElementById('elapsed').textContent,
      points: document.getElementById('skillPoints').textContent,
      hintLv: document.getElementById('hintLv').textContent,
      summonLv: document.getElementById('summonLv').textContent,
      pLoadDisabled: document.getElementById('pLoad').disabled,
      dropped: r,
      pose: Array.from(p),
      active: R.physics.activeCount,
      elapsedMs: R.elapsedMs,
      player: { x: R.player.state.x, z: R.player.state.z },
    };
  });
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(600);
  await page.keyboard.up('KeyW');
  const after = await page.evaluate((arg) => {
    const R = window.__rsr;
    const p = new Float32Array(7);
    R.physics.poseOf(arg.dropped, p);
    return { pose: Array.from(p), active: R.physics.activeCount, elapsedMs: R.elapsedMs, player: { x: R.player.state.x, z: R.player.state.z } };
  }, before);
  out.S4_paused = { before, after };
  if (!before.paused || before.panelHidden) out.problems.push('Tab 没有打开暂停面板');
  if (before.active < 1) out.problems.push('暂停中丢唱片没有进入物理世界（测试前提不成立）');
  if (JSON.stringify(before.pose) !== JSON.stringify(after.pose)) out.problems.push('暂停时物理仍在步进');
  if (before.elapsedMs !== after.elapsedMs) out.problems.push('暂停时计时仍在走');
  if (before.player.x !== after.player.x || before.player.z !== after.player.z) out.problems.push('暂停时玩家还能走');
  if (!/^已用时长 \d\d:\d\d · 总进度 \d+ \/ 3200$/.test(before.elapsedText)) out.problems.push('暂停面板的用时文案不对：' + before.elapsedText);
}
await page.screenshot({ label: 'm5-pause-panel' });

// 升级「提示」（面板里的按钮，用鼠标坐标点）
{
  const up = await page.evaluate(() => window.__t.rectOf('hintUp'));
  await page.mouse.click(up.x, up.y);
  await page.waitForTimeout(250);
  out.S4_upgrade = await page.evaluate(() => ({
    hintLv: document.getElementById('hintLv').textContent,
    points: document.getElementById('skillPoints').textContent,
    hintUpDisabled: document.getElementById('hintUp').disabled,
    snap: window.__rsr.skills.snapshot(),
  }));
  if (out.S4_upgrade.snap.hint !== 2 || out.S4_upgrade.snap.points !== 0 || out.S4_upgrade.hintLv !== 'Lv 2 / 9' || !out.S4_upgrade.hintUpDisabled) {
    out.problems.push('技能升级没有生效');
  }
}
// 继续：物理恢复步进（被丢下的那张应该落下去）
{
  const b = await page.evaluate(() => window.__t.rectOf('resumeBtn'));
  await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(200);
  const resumed = await page.evaluate(() => ({ paused: window.__rsr.paused, panelHidden: document.getElementById('pausePanel').hidden }));
  let active = -1;
  for (let i = 0; i < 40; i++) {
    active = await page.evaluate(() => window.__rsr.physics.activeCount);
    if (active === 0) break;
    await page.waitForTimeout(150);
  }
  const poseAfter = await page.evaluate((r) => {
    const p = new Float32Array(7);
    window.__rsr.physics.poseOf(r, p);
    return Array.from(p);
  }, out.S4_paused.before.dropped);
  out.S4_resume = { ...resumed, activeAfter: active, poseAfter, movedMm: +(Math.hypot(poseAfter[0] - out.S4_paused.before.pose[0], poseAfter[1] - out.S4_paused.before.pose[1], poseAfter[2] - out.S4_paused.before.pose[2]) * 1000).toFixed(1) };
  if (resumed.paused || !resumed.panelHidden) out.problems.push('「继续」没有关掉暂停面板');
  if (active !== 0) out.problems.push('继续之后物理没有把唱片落定');
  if (!(out.S4_resume.movedMm > 1)) out.problems.push('继续之后被丢下的唱片没有落下去');
}
// HUD 的「暂停」按钮也能打开面板；面板里的「保存」把结果写在面板里（短提示被遮罩盖住）
{
  await page.evaluate(() => window.__rsr.save.clear()); // 先清掉自动保存出来的存档，才能验「还没有存档」的样子
  const pb = await page.evaluate(() => window.__t.rectOf('pauseBtn'));
  await page.mouse.click(pb.x, pb.y);
  await page.waitForTimeout(300);
  const opened = await page.evaluate(() => ({
    paused: window.__rsr.paused,
    panelHidden: document.getElementById('pausePanel').hidden,
    status: document.getElementById('saveStatus').textContent,
    pLoadDisabled: document.getElementById('pLoad').disabled,
  }));
  const b = await page.evaluate(() => window.__t.rectOf('pSave'));
  await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(300);
  const saved = await page.evaluate(() => ({
    status: document.getElementById('saveStatus').textContent,
    save: window.__t.saveInfo(),
    pLoadDisabled: document.getElementById('pLoad').disabled,
    toast: window.__t.toast(),
  }));
  out.S4_save = { opened, saved };
  if (!opened.paused || opened.panelHidden) out.problems.push('HUD 暂停按钮没有打开面板');
  if (opened.status !== '还没有存档' || !opened.pLoadDisabled) out.problems.push('没有存档时面板的状态不对');
  if (!/^上次保存 \d\d:\d\d:\d\d$/.test(saved.status) || !saved.save || saved.pLoadDisabled || saved.toast !== null) out.problems.push('面板里的保存按钮没存上');
}
// Tab 关闭
await page.keyboard.press('Tab');
await page.waitForTimeout(250);
const p1 = await page.evaluate(() => window.__rsr.paused);
out.S4_toggle = { afterTab: p1 };
if (p1) out.problems.push('Tab 没有关掉暂停面板');

// ── S5. 存档往返：指纹 A → 存 → 重开清空 → 读 → 指纹 B ──
{
  out.S5_A = await page.evaluate(() => {
    const R = window.__rsr;
    R.physics.settle();
    R.records.flush();
    const A = window.__t.fp();
    window.__fpA = A;
    const ok = R.requestSave(true);
    return {
      ok,
      save: window.__t.saveInfo(),
      summary: { state: A.state.reduce((m, v) => ((m[v] = (m[v] || 0) + 1), m), {}), hand: A.hand, stats: A.stats, player: A.player, elapsedMs: Math.round(A.elapsedMs), colorHist: A.colorHist, doneMarks: A.markScale.filter((v) => v > 0.5).length, skills: A.skills },
    };
  });
  if (!out.S5_A.ok || !out.S5_A.save) out.problems.push('手动存档没有写进 localStorage');
  const raw = await page.evaluate(() => window.__t.saveRaw());
  // 重开：世界清零、存档清掉
  await page.evaluate(() => window.__rsr.restart());
  await page.waitForTimeout(400);
  out.S5_restarted = await page.evaluate(() => {
    const R = window.__rsr;
    let nonZero = 0;
    for (let r = 0; r < R.state.length; r++) if (R.state[r] !== 0) nonZero++;
    return { nonZero, hand: R.hand.size(), stats: { ...R.shelf.stats }, save: window.__t.saveRaw() === null, elapsedMs: Math.round(R.elapsedMs), progress: document.getElementById('progressText').textContent };
  });
  if (out.S5_restarted.nonZero || out.S5_restarted.hand || !out.S5_restarted.save) out.problems.push('重开没有把世界与存档清干净');
  // 把存档放回去，用面板里的「读取存档」读
  await page.evaluate((s) => localStorage.setItem('rsr-save-v1', s), raw);
  await page.keyboard.press('Tab');
  await page.waitForTimeout(300);
  const b = await page.evaluate(() => window.__t.rectOf('pLoad'));
  await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(400);
  out.S5_B = await page.evaluate(() => {
    const B = window.__t.fp();
    window.__fpB = B;
    const A_poses_len = () => window.__fpA.poses.length;
    return {
      toast: window.__t.toast(),
      diffs: window.__t.cmp(window.__fpA, B),
      maxPoseDiff: (() => {
        let m = 0;
        for (let i = 0; i < A_poses_len(); i++) {
          if (window.__fpA.state[Math.floor(i / 7)] !== 0) continue;
          const d = Math.abs(window.__fpA.poses[i] - B.poses[i]);
          if (d > m) m = d;
        }
        return m;
      })(),
      summary: { state: B.state.reduce((m, v) => ((m[v] = (m[v] || 0) + 1), m), {}), hand: B.hand, stats: B.stats, player: B.player, elapsedMs: Math.round(B.elapsedMs), colorHist: B.colorHist, doneMarks: B.markScale.filter((v) => v > 0.5).length, skills: B.skills, hiddenCount: B.hidden.reduce((a, v) => a + v, 0) },
    };
  });
  if (out.S5_B.diffs.length) out.problems.push('读档后与存档不一致：' + JSON.stringify(out.S5_B.diffs));
  if (out.S5_B.summary.hiddenCount !== out.S5_B.summary.hand.length) out.problems.push('读档后隐藏的唱片数与手牌数不一致');
  await page.screenshot({ label: 'm5-after-load' });
  await page.keyboard.press('Tab');
  await page.waitForTimeout(700);
  // 读档后再跑一会儿：技能点不能重复计、计时接着走
  out.S5_after = await page.evaluate(() => ({ skills: window.__rsr.skills.snapshot(), elapsedMs: Math.round(window.__rsr.elapsedMs), paused: window.__rsr.paused }));
  if (out.S5_after.skills.points !== out.S5_B.summary.skills.points || out.S5_after.skills.everCount !== out.S5_B.summary.skills.everCount) out.problems.push('读档后技能点被重复计算');
  if (!(out.S5_after.elapsedMs > out.S5_B.summary.elapsedMs)) out.problems.push('读档后计时没有接着走');
}

// ── S6. 归位后 2 秒自动保存 ──
{
  const placed = albums[6].first + 3;
  await pick(placed);
  const t = await page.evaluate((s) => {
    const R = window.__rsr;
    R.actions.place(s);
    return { elapsedMs: R.elapsedMs, save: window.__t.saveInfo(), ok: R.shelf.stats.ok };
  }, placed);
  await page.waitForTimeout(2800);
  const afterSave = await page.evaluate((r) => {
    const d = JSON.parse(localStorage.getItem('rsr-save-v1'));
    const bin = atob(d.state);
    return { save: window.__t.saveInfo(), ok: window.__rsr.shelf.stats.ok, savedStateOfPlaced: bin.length === 3200 ? bin.charCodeAt(r) : -1, stateLen: bin.length };
  }, placed);
  out.S6 = { placed, elapsedAtPlace: Math.round(t.elapsedMs), savedElapsedBefore: t.save.elapsedMs, savedElapsedAfter: afterSave.save.elapsedMs, savedAtBefore: t.save.savedAt, savedAtAfter: afterSave.save.savedAt, ok: afterSave.ok, savedStateOfPlaced: afterSave.savedStateOfPlaced, stateLen: afterSave.stateLen };
  if (!(afterSave.save.savedAt > t.save.savedAt)) out.problems.push('归位后 2 秒没有自动保存');
  if (!(afterSave.save.elapsedMs >= t.elapsedMs + 1900)) out.problems.push('自动保存的用时早于归位后 2 秒');
  if (afterSave.savedStateOfPlaced !== 2) out.problems.push('自动保存里没有这次归位');
}

// ── S7. 还有唱片没落定时：自动保存推迟，物理落定后才写 ──
{
  await page.evaluate(() => {
    const R = window.__rsr;
    R.actions.drop();
  });
  const r = await page.evaluate(() => {
    const R = window.__rsr;
    return { active: R.physics.activeCount, before: window.__t.saveInfo().savedAt, ret: R.requestSave(false) };
  });
  await page.waitForTimeout(1800);
  const after = await page.evaluate(() => ({ active: window.__rsr.physics.activeCount, save: window.__t.saveInfo() }));
  out.S7 = { activeAtDrop: r.active, requestSaveReturned: r.ret, savedAtBefore: r.before, savedAtAfter: after.save.savedAt, activeAfter: after.active };
  if (r.active < 1) out.problems.push('丢弃后物理世界没有活跃刚体（测试前提不成立）');
  if (r.ret !== false) out.problems.push('还有活跃刚体时自动保存不该立刻写');
  if (!(after.save.savedAt > r.before)) out.problems.push('落定之后没有补写存档');
  if (after.active !== 0) out.problems.push('丢弃的唱片一直没有落定');
}

// ── S8. 页面隐藏 / 关闭时强制存档 ──
{
  const before = await page.evaluate(() => window.__t.saveInfo().savedAt);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await page.waitForTimeout(200);
  const after = await page.evaluate(() => window.__t.saveInfo().savedAt);
  out.S8 = { before, after };
  if (!(after > before)) out.problems.push('pagehide 没有触发存档');
}

// ── S9. HUD 常驻按钮：保存 / 重开（先上膛，3 秒后自动退膛，再点一次才执行）──
{
  const b = await page.evaluate(() => window.__t.rectOf('saveBtn'));
  const before = await page.evaluate(() => window.__t.saveInfo().savedAt);
  await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(250);
  out.S9_save = await page.evaluate(() => ({ toast: window.__t.toast(), savedAt: window.__t.saveInfo().savedAt }));
  if (out.S9_save.toast !== '已保存' || !(out.S9_save.savedAt > before)) out.problems.push('HUD 保存按钮没存上');

  const rb = await page.evaluate(() => window.__t.rectOf('restartBtn'));
  await page.mouse.click(rb.x, rb.y);
  await page.waitForTimeout(200);
  const armed = await page.evaluate(() => ({ cls: document.getElementById('restartBtn').className, text: document.getElementById('restartBtn').textContent, ok: window.__rsr.shelf.stats.ok, save: window.__t.saveRaw() !== null }));
  await page.waitForTimeout(3300);
  const disarmed = await page.evaluate(() => ({ cls: document.getElementById('restartBtn').className, text: document.getElementById('restartBtn').textContent, ok: window.__rsr.shelf.stats.ok }));
  await page.mouse.click(rb.x, rb.y);
  await page.waitForTimeout(150);
  await page.mouse.click(rb.x, rb.y);
  await page.waitForTimeout(400);
  const done = await page.evaluate(() => {
    const R = window.__rsr;
    let nonZero = 0;
    for (let r = 0; r < R.state.length; r++) if (R.state[r] !== 0) nonZero++;
    return { nonZero, hand: R.hand.size(), stats: { ...R.shelf.stats }, save: window.__t.saveRaw() === null, toast: window.__t.toast(), elapsedMs: Math.round(R.elapsedMs), cls: document.getElementById('restartBtn').className };
  });
  out.S9_restart = { armed, disarmed, done };
  if (!/armed/.test(armed.cls) || armed.text !== '再点一次确认' || armed.ok !== disarmed.ok) out.problems.push('重开按钮第一次点击没有只上膛');
  if (/armed/.test(disarmed.cls) || disarmed.text !== '重开') out.problems.push('重开按钮 3 秒后没有退膛');
  if (done.nonZero || done.hand || !done.save || done.stats.ok !== 0) out.problems.push('重开按钮确认后没有真正重开');
}

// ── S10. 换一批（面板里二次确认）──
{
  await page.keyboard.press('Tab');
  await page.waitForTimeout(300);
  const b = await page.evaluate(() => window.__t.rectOf('pSwap'));
  await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(150);
  const armed = await page.evaluate(() => ({ cls: document.getElementById('pSwap').className, layoutIndex: window.__rsr.layoutIndex }));
  await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(500);
  const swapped = await page.evaluate(() => {
    const R = window.__rsr;
    const p = new Float32Array(7);
    const L = R.LAYOUTS[R.layoutIndex].poses;
    let mismatch = 0;
    let maxDiff = 0;
    for (let r = 0; r < R.state.length; r++) {
      R.physics.poseOf(r, p);
      for (let i = 0; i < 7; i++) {
        const d = Math.abs(p[i] - L[r * 7 + i]);
        if (d > 1e-5) mismatch++;
        if (d > maxDiff) maxDiff = d;
      }
    }
    return { layoutIndex: R.layoutIndex, layoutId: R.stats.layoutId, name: R.LAYOUTS[R.layoutIndex].name, toast: window.__t.toast(), save: window.__t.saveRaw() === null, mismatch, maxDiff, elapsedMs: Math.round(R.elapsedMs), cls: document.getElementById('pSwap').className, paused: R.paused };
  });
  await page.screenshot({ label: 'm5-swapped' });
  await page.keyboard.press('Tab');
  await page.waitForTimeout(300);
  out.S10 = { armed, swapped, afterClose: await page.evaluate(() => window.__rsr.paused) };
  if (!/armed/.test(armed.cls) || armed.layoutIndex !== 0) out.problems.push('换一批第一次点击没有只上膛');
  if (swapped.layoutIndex !== 1 || !/^q2-/.test(swapped.layoutId) || swapped.mismatch || !swapped.save) out.problems.push('换一批没有切到第二套布局');
}

// ── S11. 读不了的存档：世界保持原样 ──
{
  // 先存一份好的，再在页内按字段改坏，逐个试读
  out.S11 = await page.evaluate(() => {
    const R = window.__rsr;
    const KEY = 'rsr-save-v1';
    R.requestSave(true);
    const good = R.save.read();
    const goodRaw = localStorage.getItem(KEY);
    const cases = [
      ['版本不对', (d) => { d.v = 99; }],
      ['布局对不上', (d) => { d.layoutId = 'q9-deadbeef'; }],
      ['数组长度不对', (d) => { d.poses = d.poses.slice(0, 100); }],
      ['手牌越界', (d) => { d.hand = [99999]; }],
      ['用时不是数字', (d) => { d.elapsedMs = 'abc'; }],
      ['玩家位置缺失', (d) => { d.player = { x: 0 }; }],
      ['不是 JSON', null],
    ];
    const res = [];
    for (const [name, mutate] of cases) {
      if (mutate) {
        const d = JSON.parse(goodRaw);
        mutate(d);
        localStorage.setItem(KEY, JSON.stringify(d));
      } else {
        localStorage.setItem(KEY, '{oops');
      }
      const before = window.__t.fp();
      const err = R.loadSave(true);
      const after = window.__t.fp();
      res.push({ name, err, toast: window.__t.toast(), changed: window.__t.cmp(before, after).length > 0 });
    }
    // 好的存档仍然能读回来
    localStorage.setItem(KEY, goodRaw);
    const err = R.loadSave(true);
    const diffs = window.__t.cmp(window.__t.fp(), (() => { R.requestSave(true); return window.__t.fp(); })());
    R.save.clear();
    return { res, goodErr: err, goodRoundTrip: diffs.length === 0, goodIsValid: !!good && good.v === 1 };
  });
  for (const c of out.S11.res) {
    if (c.changed) out.problems.push(`读不了的存档（${c.name}）改动了世界`);
    if (!c.err) out.problems.push(`读不了的存档（${c.name}）没有被拒绝`);
  }
  if (out.S11.goodErr || !out.S11.goodRoundTrip) out.problems.push('好的存档在损坏测试之后读不回来');
}

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
