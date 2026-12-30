// M6 验收：演示模式相关的静止画面连续帧像素差（PLAN §8 的硬线：静止时连续 120 帧像素差 0）。
// 手段同 tools/verify-static.js / verify-v030-static.js：?debug=1 保留绘制缓冲，每帧 gl.readPixels 整幅缓冲算哈希。
// 三个阶段：
//   ① 演示跑一阵后被玩家停止、物理落定后 120 帧 → 必须 0 帧不同（演示不能留下常驻动画）
//   ② 演示跑到自然结束、物理落定后 120 帧 → 必须 0 帧不同
//   ③ 演示进行中 60 帧 → 唱片在飞，帧本来就该不同（只报告，不做断言）
// run_script 的函数体：page / assert / console 在作用域内。
// 【已过期 · v0.8.0】这个脚本断言「演示模式下画面静止」，v0.8.0 按用户要求改成「演示时镜头移动并跟随
//   正在归位的那张唱片」，所以演示期间画面本来就在动，静止帧数这条断言不再成立（v0.8.0 实测：脚本
//   会在等物理落定时超时）。演示镜头跟随的验收见 tools/verify-v080-c.js 的「演示镜头跟随」段。
const out = {};

await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  R.player.setPose(4.6, 6.3, -0.337, -0.3); // 站在收银台前，画面里有柜台与货架
});
await page.waitForTimeout(1500);

const measure = (frames) =>
  page.evaluate(async (n) => {
    const R = window.__rsr;
    const gl = R.gfx.renderer.getContext();
    const W = gl.drawingBufferWidth;
    const H = gl.drawingBufferHeight;
    const buf = new Uint8Array(W * H * 4);
    const hash = () => {
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      let h = 2166136261;
      for (let i = 0; i < buf.length; i++) {
        h ^= buf[i];
        h = Math.imul(h, 16777619);
      }
      return h >>> 0;
    };
    const hashes = [];
    for (let i = 0; i < n; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      hashes.push(hash());
    }
    let diff = 0;
    for (let i = 1; i < hashes.length; i++) if (hashes[i] !== hashes[i - 1]) diff++;
    return { W, H, frames: hashes.length, diffFrames: diff, distinct: new Set(hashes).size };
  }, frames);

/** 等物理落定（演示弹开的唱片还在地上滚） */
const settle = () =>
  page.evaluate(async () => {
    const R = window.__rsr;
    const t0 = performance.now();
    while (R.physics.activeCount > 0 && performance.now() - t0 < 20000) await new Promise((r) => setTimeout(r, 100));
    return { active: R.physics.activeCount, waitedMs: Math.round(performance.now() - t0) };
  });

// —— 阶段③（先做，后面两个阶段要等落定）——
// 演示从最小编号接手（后墙最左列）。从门口看过去视线会被中岛 B 挡住（中岛处视线高度 1.81 m < 中岛顶 1.94 m），
// 所以把相机挪进中岛与后墙之间的过道，离后墙 5 m 左右再对准那一列。朝向向量 = (-sin yaw, -cos yaw)。
out.started = await page.evaluate(() => {
  const R = window.__rsr;
  const sp = R.layout.slotPoses;
  const px = -3;
  const pz = -3;
  const dx = sp[0] - px;
  const dz = sp[2] - pz;
  R.player.setPose(px, pz, Math.atan2(-dx, -dz), 0.15);
  let g = 0;
  while (R.demo.speed !== 4 && g++ < 5) R.demo.cycleSpeed();
  R.startDemo();
  return { running: R.demo.running, speed: R.demo.speed, yaw: +Math.atan2(-dx, -dz).toFixed(3), dist: +Math.hypot(dx, dz).toFixed(2) };
});
await page.waitForTimeout(600);
out.during = await measure(60);
out.duringState = await page.evaluate(() => {
  const R = window.__rsr;
  return { running: R.demo.running, ok: R.shelf.stats.ok, flights: R.flights.count() };
});

// —— 阶段①：玩家中途停止 → 落定 → 120 帧 ——
out.stoppedState = await page.evaluate(() => {
  const R = window.__rsr;
  R.startDemo();
  return { running: R.demo.running, ok: R.shelf.stats.ok, flights: R.flights.count() };
});
out.settled1 = await settle();
await page.waitForTimeout(400);
out.afterStop = await measure(120);

// —— 阶段②：再开一次让它自然跑完（先把 3180 张直接放进正确槽位，只留 20 张在地上）——
out.finishSetup = await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  const n = R.catalog.recordCount;
  const sp = R.layout.slotPoses;
  const keep = new Set();
  for (let r = 0; r < 20; r++) keep.add(r);
  for (let r = 0; r < n; r++) {
    if (keep.has(r)) continue;
    R.physics.take(r, false);
    const res = R.shelf.place(r, r);
    if (res.albumChanged) R.slots.setDone(res.album, R.shelf.isDone(res.album));
  }
  R.slots.sync(R.shelf);
  for (let r = 0; r < n; r++) {
    if (R.state[r] === 2) {
      const s = R.shelf.slotOf[r];
      R.records.setPose(r, sp[s * 7], sp[s * 7 + 1], sp[s * 7 + 2], sp[s * 7 + 3], sp[s * 7 + 4], sp[s * 7 + 5], sp[s * 7 + 6]);
    }
  }
  R.hud.setProgress({ ok: R.shelf.stats.ok, bad: R.shelf.stats.bad, total: n });
  let g = 0;
  while (R.demo.speed !== 16 && g++ < 5) R.demo.cycleSpeed();
  R.stopDemo();
  return { running: R.demo.running, speed: R.demo.speed, ok: R.shelf.stats.ok };
});
await page.waitForTimeout(1500);
out.finishedState = await page.evaluate(() => {
  const R = window.__rsr;
  return { running: R.demo.running, ok: R.shelf.stats.ok, left: R.demo.info().remaining };
});
out.settled2 = await settle();
await page.waitForTimeout(400);
out.afterFinish = await measure(120);

out.assert = {
  '演示中画面确实在动': out.during.distinct > 1,
  '玩家停止并落定后 120 帧差为 0': out.afterStop.diffFrames === 0,
  '自然跑完并落定后 120 帧差为 0': out.afterFinish.diffFrames === 0,
  '演示确实跑完了': out.finishedState.running === false && out.finishedState.ok === 3200,
};
return out;
