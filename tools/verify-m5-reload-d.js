// M5 验收 B-4（再刷新一次）：启动时发现读不了的存档 → 开始面板说明原因、开新局、旧档清掉；最后清理测试键。
// run_script 的函数体：page / assert / console 在作用域内。
// 前置：tools/verify-m5-reload-c.js 跑完（它写了一份损坏的存档），然后把页面重新导航到不带 auto 的地址。
// 【已过期 · v0.8.0】这个脚本断言的是 v0.8.0 之前的产品决定，直接跑会失败或给出误导结论：
//   失效点：单键存档 rsr-save-v1（现在按槽位存）。
//   v0.8.0 的对应验收见 tools/verify-v080-a.js（等级 / 提示双技能 / 去招牌）、-b.js（下蹲 / 幽灵）、
//   -c.js（暂停面板 / 三槽存档 / 密码门 / 演示镜头）、-d.js（视口）、-e.js（下蹲距离 / 升级 / 旧档兼容）、
//   -f.js 与 -g.js（幽灵实拍）。要恢复本脚本，按 docs/CHANGELOG.md 的 v0.8.0 段重写断言。
const out = { problems: [] };

out.boot = await page.evaluate(() => {
  const R = window.__rsr;
  let nonZero = 0;
  for (let r = 0; r < R.state.length; r++) if (R.state[r] !== 0) nonZero++;
  const note = document.getElementById('startNote');
  return {
    startHidden: document.getElementById('start').hidden,
    title: document.getElementById('startTitle').textContent,
    btn: document.getElementById('startBtn').textContent,
    lead: document.getElementById('startLead').textContent,
    noteHidden: note.hidden,
    note: note.textContent,
    restartHidden: document.getElementById('startRestart').hidden,
    save: localStorage.getItem('rsr-save-v1') !== null,
    ok: R.shelf.stats.ok,
    hand: R.hand.size(),
    nonZero,
    elapsedMs: Math.round(R.elapsedMs),
    started: R.started,
    paused: R.paused,
    layoutId: R.stats.layoutId,
  };
});
{
  const b = out.boot;
  if (b.noteHidden || !/读不了的存档/.test(b.note) || !/数组(长度不对|解不开)/.test(b.note) || !/已开新局/.test(b.note)) out.problems.push('启动时没有把读档失败的原因写进开始面板：' + b.note);
  if (b.title !== '震后唱片店' || b.btn !== '进入店铺' || !b.restartHidden) out.problems.push('读档失败后开始面板不是首次进入的样子');
  if (b.save) out.problems.push('读不了的旧档没有被清掉');
  if (b.ok || b.hand || b.nonZero || b.elapsedMs !== 0) out.problems.push('读档失败后世界不是全新的');
  if (b.started || b.paused || b.startHidden) out.problems.push('读档失败后不该已经进入游戏');
}
await page.screenshot({ label: 'm5-start-corrupt' });

// 清理测试键与存档
out.cleanup = await page.evaluate(() => {
  localStorage.removeItem('rsr-verify-fp');
  window.__rsr.save.clear();
  return { fp: localStorage.getItem('rsr-verify-fp'), save: localStorage.getItem('rsr-save-v1') };
});
return out;
