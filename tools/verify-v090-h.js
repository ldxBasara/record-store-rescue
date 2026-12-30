// v0.9.0 验收 H：清空存档（给 ?auto=1 / ?difficulty= 的自动化入口一个「没存档」的起点）。
// run_script 的函数体：page / assert / console 在作用域内。
return page.evaluate(() => {
  const R = window.__rsr;
  const before = R.save.list().map((s) => ({ slot: s.slot, exists: s.exists, difficulty: s.difficulty }));
  for (let i = 1; i <= 3; i++) R.save.clear(i);
  try {
    localStorage.removeItem('rsr-difficulty');
  } catch {
    /* 读不到就算了 */
  }
  return { before, after: R.save.list().map((s) => ({ slot: s.slot, exists: s.exists })), lastSlot: R.save.lastSlot() };
});
