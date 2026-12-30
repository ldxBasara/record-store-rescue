// M5 验收 E：30 秒周期自动保存（期间什么都不做），以及暂停期间不自动保存。
// run_script 的函数体：page / assert / console 在作用域内。
// 前置：页面以 ?debug=1&auto=1 打开。
// 【已过期 · v0.8.0】这个脚本断言的是 v0.8.0 之前的产品决定，直接跑会失败或给出误导结论：
//   失效点：单键存档 rsr-save-v1（现在自动存档写进最近使用的槽位）。
//   v0.8.0 的对应验收见 tools/verify-v080-a.js（等级 / 提示双技能 / 去招牌）、-b.js（下蹲 / 幽灵）、
//   -c.js（暂停面板 / 三槽存档 / 密码门 / 演示镜头）、-d.js（视口）、-e.js（下蹲距离 / 升级 / 旧档兼容）、
//   -f.js 与 -g.js（幽灵实拍）。要恢复本脚本，按 docs/CHANGELOG.md 的 v0.8.0 段重写断言。
const out = { problems: [] };

await page.evaluate(() => {
  const R = window.__rsr;
  if (R.layoutIndex !== 0) R.swap();
  R.restart();
  R.save.clear();
});
await page.waitForTimeout(300);

const readSave = () =>
  page.evaluate(() => {
    const raw = localStorage.getItem('rsr-save-v1');
    if (!raw) return null;
    const d = JSON.parse(raw);
    return { savedAt: d.savedAt, elapsedMs: d.elapsedMs, layoutId: d.layoutId, layoutIndex: d.layoutIndex, bytes: raw.length };
  });
const waitForSave = async (prevSavedAt, maxMs) => {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const s = await readSave();
    if (s && s.savedAt !== prevSavedAt) return { ...s, waitedMs: Date.now() - t0 };
    await page.waitForTimeout(300);
  }
  return null;
};

const start = await page.evaluate(() => ({ elapsedMs: Math.round(window.__rsr.elapsedMs), wall: Date.now(), save: localStorage.getItem('rsr-save-v1') !== null }));
out.start = start;
if (start.save) out.problems.push('清档之后不该还有存档');

// ── 第一次：什么都不做，30 秒后应出现一份存档 ──
const first = await waitForSave(null, 34000);
out.first = first;
if (!first) out.problems.push('30 秒后没有自动保存');
else if (first.elapsedMs < 29500 || first.elapsedMs > 31200) out.problems.push(`第一次自动保存的用时不对：${first.elapsedMs} ms`);
else if (first.layoutIndex !== 0 || !/^q1-/.test(first.layoutId)) out.problems.push('第一次自动保存的布局不对');

// ── 暂停 3 秒：期间不该再存 ──
await page.keyboard.press('Tab');
await page.waitForTimeout(300);
const pausedA = await page.evaluate(() => ({ paused: window.__rsr.paused, elapsedMs: Math.round(window.__rsr.elapsedMs) }));
await page.waitForTimeout(3000);
const pausedB = await page.evaluate(() => ({ paused: window.__rsr.paused, elapsedMs: Math.round(window.__rsr.elapsedMs) }));
const duringPause = await readSave();
out.pause = { pausedA, pausedB, saveDuringPause: duringPause };
if (!pausedA.paused || !pausedB.paused) out.problems.push('Tab 没有暂停');
if (pausedA.elapsedMs !== pausedB.elapsedMs) out.problems.push('暂停时计时仍在走');
if (!duringPause || duringPause.savedAt !== first.savedAt) out.problems.push('暂停期间又存了一次');
await page.keyboard.press('Tab');
await page.waitForTimeout(300);
if (await page.evaluate(() => window.__rsr.paused)) out.problems.push('Tab 没有恢复');

// ── 第二次：再过 30 秒（游戏时间）应再存一次 ──
const second = await waitForSave(first.savedAt, 34000);
out.second = second;
if (!second) out.problems.push('第二次 30 秒自动保存没有出现');
else if (second.elapsedMs - first.elapsedMs < 29500 || second.elapsedMs - first.elapsedMs > 31200) out.problems.push(`两次自动保存的间隔不对：${second.elapsedMs - first.elapsedMs} ms`);

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
