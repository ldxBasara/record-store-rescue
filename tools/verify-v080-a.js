// v0.8.0 验收 A：等级 / 经验、提示① ② 双技能与时长、总进度文案、去招牌。
// run_script 的函数体：page / assert / console 在作用域内。
const out = {};

// ── 0. 启动状态 ──
out.boot = await page.evaluate(() => {
  const R = window.__rsr;
  const $ = (id) => document.getElementById(id);
  const rect = (el) => {
    const r = el.getBoundingClientRect();
    return { l: +r.left.toFixed(1), t: +r.top.toFixed(1), r: +r.right.toFixed(1), b: +r.bottom.toFixed(1) };
  };
  return {
    started: R.started,
    paused: R.paused,
    levelText: $('levelText').textContent,
    cells: $('levelCells').childElementCount,
    cellsOn: $('levelCells').querySelectorAll('i.on').length,
    levelBox: rect($('levelBox')),
    progressText: $('progressText').textContent,
    oldWordVisible: document.body.innerText.includes('已归位'),
    oldWordInSource: document.body.textContent.includes('已归位'),
    skillBtns: ['skillHint1', 'skillHint2', 'skillSummon', 'skillGhost'].map((id) => {
      const b = $(id);
      return { id, text: b.innerText.replace(/\s+/g, ' ').trim(), hidden: b.hidden };
    }),
    inputCount: document.querySelectorAll('input,textarea').length,
    snap: R.skills.snapshot(),
  };
});

// ── 1. 提示① / 提示②：1 级 10 s / 20 s → 10 级 30 s / 10 s，两个技能各用各的等级 ──
out.hint = await page.evaluate(() => {
  const R = window.__rsr;
  const L = R.skills.level;
  const keep = { h1: L.hint1, h2: L.hint2 };
  const read = () => {
    const s = R.skills.snapshot().skills;
    return {
      h1: [+s.hint1.dur.toFixed(3), +s.hint1.cd.toFixed(3)],
      h2: [+s.hint2.dur.toFixed(3), +s.hint2.cd.toFixed(3)],
      gran: s.hint2.granLabel,
    };
  };
  const rows = [];
  for (const lv of [1, 2, 5, 9, 10]) {
    L.hint1 = lv;
    L.hint2 = lv;
    rows.push({ lv, ...read() });
  }
  L.hint1 = 10;
  L.hint2 = 1;
  const mixed = read(); // 提示① 满级、提示② 1 级：各算各的
  L.hint1 = keep.h1;
  L.hint2 = keep.h2;
  const s = R.skills.snapshot().skills;
  return { rows, mixed, max: { h1: s.hint1.max, h2: s.hint2.max, summon: s.summon.max, ghost: s.ghost.max } };
});

// ── 2. 经验：完成 3 个专辑 → 2 级、技能点 +1、准星下方「升级，技能点+1」 ──
const albums = await page.evaluate(() =>
  window.__rsr.catalog.albums
    .filter((a) => a.size === 5)
    .slice(0, 3)
    .map((a) => ({ index: a.index, first: a.first, size: a.size })),
);
out.albums = albums;
for (const al of albums) {
  for (let k = 0; k < al.size; k++) {
    const r = al.first + k;
    await page.evaluate((rr) => window.__rsr.actions.pickGround(rr), r);
    await page.waitForTimeout(240);
    await page.evaluate((rr) => window.__rsr.actions.place(rr), r);
    await page.waitForTimeout(300);
  }
}
await page.waitForTimeout(200);
out.afterAlbums = await page.evaluate(() => {
  const R = window.__rsr;
  const $ = (id) => document.getElementById(id);
  const lu = $('levelUp');
  const cr = $('crosshair').getBoundingClientRect();
  const lr = lu.getBoundingClientRect();
  return {
    snap: R.skills.snapshot(),
    levelText: $('levelText').textContent,
    cells: $('levelCells').childElementCount,
    cellsOn: $('levelCells').querySelectorAll('i.on').length,
    levelUpHidden: lu.hidden,
    levelUpText: lu.textContent,
    levelUpColor: getComputedStyle(lu).color,
    levelUpBelowCrosshair: lr.top >= cr.bottom - 0.5,
    progressText: $('progressText').textContent,
    ok: R.shelf.stats.ok,
  };
});
await page.screenshot({ label: 'v080-a-levelup' });

// ── 3. 升级提示会自己消失（2.6 s 后） ──
await page.waitForTimeout(2900);
out.levelUpGone = await page.evaluate(() => document.getElementById('levelUp').hidden);

// ── 4. 升级曲线：need(L) 从 3 涨到 10；36 级全满 ──
out.curve = await page.evaluate(() => {
  const R = window.__rsr;
  const s = R.skills.snapshot();
  return { now: { level: s.level, need: s.need, done: s.done, left: s.left }, points: s.points };
});

// ── 5. 去招牌：站到柜台（试听台 + 收银台都在这一块）正前方实拍 ──
await page.evaluate(() => {
  const R = window.__rsr;
  R.player.setPose(4.6, 6.6, -0.337, -0.25);
});
await page.waitForTimeout(500);
await page.screenshot({ label: 'v080-a-counter-nosign' });
out.signs = await page.evaluate(() => {
  const R = window.__rsr;
  return { artTris: R.decor.stats.artTris, drawCalls: R.gfx.renderer.info.render.calls };
});

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
