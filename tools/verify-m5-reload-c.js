// M5 验收 B-3（再刷新一次）：开始面板上的「重新开始」→ 回到首次进入的样子、世界清零、存档清掉；随后写一份损坏的存档留给 B-4。
// run_script 的函数体：page / assert / console 在作用域内。
// 前置：tools/verify-m5-reload-b.js 跑完（它最后又存了一次档），然后把页面重新导航到不带 auto 的地址。
const out = { problems: [] };

const panel = () =>
  page.evaluate(() => {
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
      save: localStorage.getItem('rsr-save-v1-slot1') !== null, // v0.8.0：旧单键启动时迁到槽位 1
      ok: R.shelf.stats.ok,
      bad: R.shelf.stats.bad,
      albums: R.shelf.stats.albums,
      hand: R.hand.size(),
      nonZero,
      elapsedMs: Math.round(R.elapsedMs),
      started: R.started,
      paused: R.paused,
      progressText: document.getElementById('progressText').textContent,
      handCap: document.getElementById('handCap').textContent,
      layoutId: R.stats.layoutId,
    };
  });

out.before = await panel();
if (out.before.title !== '继续整理' || out.before.restartHidden || !out.before.save) out.problems.push('前置不成立：应该带着存档停在「继续整理」');

{
  const b = await page.evaluate(() => {
    const r = document.getElementById('startRestart').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(500);
}
out.after = await panel();
{
  const a = out.after;
  if (a.title !== '震后唱片店' || a.btn !== '进入店铺' || !a.restartHidden) out.problems.push('重新开始后开始面板没有回到首次进入的样子');
  if (!a.save) out.problems.push('重新开始后存档不该被清掉（v0.8.0：存档归玩家，槽位里单独删）');
  if (a.ok || a.bad || a.albums || a.hand || a.nonZero) out.problems.push('重新开始后世界没有清零');
  if (a.elapsedMs !== 0) out.problems.push('重新开始后用时没有清零');
  if (a.started || a.paused || a.startHidden) out.problems.push('重新开始后不该已经进入游戏');
  if (a.progressText !== '总进度 0 / 3200' || a.handCap !== '手牌 0 / 10') out.problems.push('重新开始后 HUD 没有清零');
}
await page.screenshot({ label: 'm5-start-restarted' });

// 写一份「读不了」的存档（外层合法、数组被截断），留给 B-4 验启动时的处理
out.corrupt = await page.evaluate(() => {
  const R = window.__rsr;
  const bad = {
    v: 1,
    layoutIndex: 0,
    layoutId: R.LAYOUTS[0].id,
    savedAt: Date.now(),
    state: 'AAAA',
    slotOf: 'AAAA',
    poses: 'AAAA',
    hand: [],
    elapsedMs: 0,
    skills: {},
    player: { x: 0, z: 0, yaw: 0, pitch: 0 },
  };
  localStorage.setItem('rsr-save-v1-slot1', JSON.stringify(bad));
  return { bytes: localStorage.getItem('rsr-save-v1-slot1').length };
});
return out;
