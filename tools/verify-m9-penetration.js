// M9 验收 C：运行期穿插（PRD §12「抽查视觉穿插 > 5mm 的唱片 ≤ 1%」；PLAN §8「全量 3200 张统计」）。
// 两套震后布局各导两次：① 干净开局；② 捡满 10 张再全部丢下、落定之后（最坏扰动）。
// 导出走 tools/serve.mjs 的 POST /__dump（Float32 小端，N × 7），再用 node tools/check-poses.mjs --strict 复核。
// run_script 的函数体：page / assert / console 在作用域内。
const out = { layouts: [], problems: [] };

const settle = (maxMs) =>
  page.evaluate(async (max) => {
    const R = window.__rsr;
    const t0 = performance.now();
    while (R.physics.activeCount > 0 && performance.now() - t0 < max) await new Promise((r) => setTimeout(r, 150));
    return { waitedMs: Math.round(performance.now() - t0), active: R.physics.activeCount };
  }, maxMs);

const dump = (name) =>
  page.evaluate(async (n) => {
    const R = window.__rsr;
    const N = R.catalog.recordCount;
    const buf = new Float32Array(N * 7);
    const tmp = new Float32Array(7);
    let notOnGround = 0;
    for (let r = 0; r < N; r++) {
      if (R.state[r] !== 0) {
        notOnGround++;
        continue;
      }
      R.physics.poseOf(r, tmp);
      buf.set(tmp, r * 7);
    }
    const res = await fetch('/__dump?name=' + encodeURIComponent(n), { method: 'POST', body: buf.buffer });
    return { name: n, status: res.status, bytes: buf.byteLength, records: N, notOnGround, layoutId: R.stats.layoutId, ok: R.shelf.stats.ok, bad: R.shelf.stats.bad, hand: R.hand.size() };
  }, name);

for (const want of [0, 1]) {
  const info = await page.evaluate((w) => {
    const R = window.__rsr;
    if (R.layoutIndex !== w) R.swap();
    else R.restart();
    return { layoutIndex: R.layoutIndex, layoutId: R.stats.layoutId };
  }, want);
  await page.waitForTimeout(800);
  const s0 = await settle(20000);
  const clean = await dump(`m9-layout${want}-clean.bin`);

  // —— 扰动：捡满 10 张（每张间隔 220 ms，等飞行动画）——
  const picked = await page.evaluate(async () => {
    const R = window.__rsr;
    let n = 0;
    for (let r = 0; r < 3200 && n < 10; r++) {
      if (R.state[r] !== 0) continue;
      if (R.actions.pickGround(r)) {
        n++;
        await new Promise((res) => setTimeout(res, 220));
      }
    }
    return { n, hand: R.hand.size() };
  });
  await page.waitForTimeout(800);

  // —— 全部丢下（每张间隔 180 ms）——
  const dropped = await page.evaluate(async () => {
    const R = window.__rsr;
    let n = 0;
    while (R.hand.size() > 0 && n < 20) {
      R.actions.drop();
      n++;
      await new Promise((res) => setTimeout(res, 180));
    }
    return { n, hand: R.hand.size() };
  });
  const s1 = await settle(30000);
  await page.waitForTimeout(500);
  const after = await dump(`m9-layout${want}-after.bin`);

  out.layouts.push({ want, info, settleClean: s0, clean, picked, dropped, settleAfter: s1, after });
  if (clean.notOnGround !== 0) out.problems.push(`布局 ${want} 干净导出时有 ${clean.notOnGround} 张不在地上`);
  if (after.notOnGround !== 0) out.problems.push(`布局 ${want} 扰动导出时有 ${after.notOnGround} 张不在地上`);
  if (picked.n !== 10) out.problems.push(`布局 ${want} 只捡到 ${picked.n} 张`);
  if (dropped.hand !== 0) out.problems.push(`布局 ${want} 丢完还剩 ${dropped.hand} 张手牌`);
  if (s1.active !== 0) out.problems.push(`布局 ${want} 扰动后 30 秒还没落定（活跃 ${s1.active}）`);
}

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
