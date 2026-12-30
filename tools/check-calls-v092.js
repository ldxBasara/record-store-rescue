// v0.9.1 追评：最坏 draw call 实测（高亮① + 高亮② + 幽灵打工同时在场，再叠升级光环）
// run_script 的函数体：page / assert / console 在作用域内。
const sleep = (ms) => page.waitForTimeout(ms);
const ev = (fn, arg) => page.evaluate(fn, arg);

await ev(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.hud.setTouch(false);
  R.input.state.touch = true;
  R.startNew('quake');
  R.intro.skip();
});
await sleep(500);

const out = await ev(async () => {
  const R = window.__rsr;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < R.catalog.recordCount; i++) if (R.state[i] === 0) { R.actions.pickGround(i); break; }
  await wait(600); // 等唱片到手牌（否则 needCard 拦技能）
  const r1 = R.skills.castHint1();
  const r2 = R.skills.castHint2();
  await wait(160);
  const before = { calls: R.stats.calls, plane: R.highlight.plane.visible, num: R.highlight.num.visible, boxes: R.highlight.boxes.visible, beams: R.highlight.beams.visible };
  R.skills.level.ghost = 2; // 4 张
  const r3 = R.skills.castGhost();
  let max = 0;
  const peaks = [];
  let peakHint = null;
  const t0 = performance.now();
  while (performance.now() - t0 < 9000) {
    const c = R.stats.calls;
    const s = { ms: Math.round(performance.now() - t0), calls: c, beams: R.highlight.beams.visible, boxes: R.highlight.boxes.visible, plane: R.highlight.plane.visible, num: R.highlight.num.visible, spirit: R.spirit.holding, blue: R.highlight.ghostRec.visible, ring: R.levelFx.active };
    if (!peakHint && c >= 30) peakHint = s;
    if (c > max) { max = c; peaks.length = 0; peaks.push(s); } else if (c === max && peaks.length < 4) peaks.push(s);
    if (!R.skills.ghostBusy() && performance.now() - t0 > 1500) break;
    await wait(60);
  }
  return { r1, r2, r3, before, max, peaks, first30: peakHint, endCalls: R.stats.calls };
});
return out;
