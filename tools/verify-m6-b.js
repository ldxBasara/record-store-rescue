// M6 验收（B）：跑完自动停、演示不给技能点、演示期间唱片机照常可用、演示中途重开被取消。
// run_script 的函数体：page / assert / console 在作用域内。
// 拆成三步分别跑（b1 / b2 / b3）：整段一起跑时宿主会在中途收走页面。
const out = {};

// —— 7）跑完自动停：先把 3180 张直接放进正确槽位，留 18 张在地上 + 2 处错放，16× 跑到完 ——
out.finish = await page.evaluate(async () => {
  const R = window.__rsr;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  R.restart();
  const n = R.catalog.recordCount;
  const sp = R.layout.slotPoses;
  const keep = new Set();
  for (let r = 0; r < 22; r++) keep.add(r); // 0..21 留在地上；其中 20、21 错放进槽位 18、19
  for (let r = 0; r < n; r++) {
    if (keep.has(r)) continue;
    R.physics.take(r, false);
    const res = R.shelf.place(r, r);
    if (res.albumChanged) R.slots.setDone(res.album, R.shelf.isDone(res.album));
  }
  // 两处错放：唱片 20 放进槽位 18、唱片 21 放进槽位 19
  for (const [x, s] of [[20, 18], [21, 19]]) {
    R.physics.take(x, false);
    R.shelf.place(x, s);
  }
  R.slots.sync(R.shelf);
  for (let r = 0; r < n; r++) {
    if (R.state[r] === 2 || R.state[r] === 3) {
      const s = R.shelf.slotOf[r];
      R.records.setPose(r, sp[s * 7], sp[s * 7 + 1], sp[s * 7 + 2], sp[s * 7 + 3], sp[s * 7 + 4], sp[s * 7 + 5], sp[s * 7 + 6]);
    }
  }
  R.hud.setProgress({ ok: R.shelf.stats.ok, bad: R.shelf.stats.bad, total: n });
  R.skills.update(0); // 让「演示之前就完成的专辑」照常计点
  const everBefore = R.skills.snapshot().everCount;
  const pointsBefore = R.skills.snapshot().points;
  let guard = 0;
  while (R.demo.speed !== 16 && guard++ < 5) R.demo.cycleSpeed(); // 显式切到 16×（档位可能继承上一段）
  const speedUsed = R.demo.speed;
  R.startDemo();
  const t0 = performance.now();
  let waited = 0;
  while (R.demo.running && waited < 60000) {
    await sleep(200);
    waited += 200;
  }
  const seconds = (performance.now() - t0) / 1000;
  const snap = R.skills.snapshot();
  return {
    speedUsed,
    seconds,
    running: R.demo.running,
    ok: R.shelf.stats.ok,
    bad: R.shelf.stats.bad,
    total: n,
    albums: R.shelf.stats.albums,
    left: R.demo.info().remaining,
    everBefore,
    everAfter: snap.everCount,
    pointsBefore,
    pointsAfter: snap.points,
    toast: document.getElementById('toast').textContent,
    state0: R.state[0],
    state18: R.state[18],
    state20: R.state[20],
    occ18: R.shelf.occupant[18],
  };
});

return out;
