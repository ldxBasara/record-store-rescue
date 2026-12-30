// v0.9.0 验收 H2：给自动化入口准备一个「没存档」的起点。
// 清空三个槽位，并让这一页之后写不进存档（否则导航时的 pagehide 会把存档再写回去）。
// run_script 的函数体：page / assert / console 在作用域内。
return page.evaluate(() => {
  const R = window.__rsr;
  const before = R.save.list().map((s) => ({ slot: s.slot, exists: s.exists }));
  for (let i = 1; i <= 3; i++) R.save.clear(i);
  try {
    localStorage.removeItem('rsr-difficulty');
  } catch {
    /* 读不到就算了 */
  }
  if (!Storage.prototype.__origSetItem) {
    Storage.prototype.__origSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function () {
      /* 这一页之后不再写存档 */
    };
  }
  const after = R.save.list().map((s) => ({ slot: s.slot, exists: s.exists }));
  let writeBlocked = false;
  try {
    localStorage.setItem('rsr-probe', '1');
    writeBlocked = localStorage.getItem('rsr-probe') === null;
  } catch {
    writeBlocked = true;
  }
  return { before, after, writeBlocked };
});
