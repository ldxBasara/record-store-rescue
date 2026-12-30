// v0.9.1 追评验收 A：幽灵打工（节奏 / 跟唱片 / 蓝框 / 优先级）+ 高亮唱片边框 + 升级光环 + 升级文字放大。
// run_script 的函数体：page / assert / console 在作用域内。
const sleep = (ms) => page.waitForTimeout(ms);
const out = {};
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

// ── 1) 幽灵优先级：手里 → 补齐玩家已摆一部分的专辑 → 随机 ──
out.priority = await ev(async () => {
  const R = window.__rsr;
  // 专辑 A（10 张）：玩家先摆对 1 张（第 0 张），手里拿 1 张（第 1 张）
  let a = -1;
  for (let i = 0; i < R.catalog.albums.length; i++) if (R.catalog.albums[i].size >= 10) { a = i; break; }
  const al = R.catalog.albums[a];
  R.shelf.place(al.first, al.first);
  R.actions.pickGround(al.first + 1);
  const st = { album: a, first: al.first, size: al.size, hand: R.hand.size(), okBefore: R.shelf.stats.ok };
  await new Promise((r) => setTimeout(r, 150));
  const ok = R.skills.castGhost();
  let guard = 0;
  while (R.skills.ghostBusy() && guard < 120) {
    await new Promise((r) => setTimeout(r, 150));
    guard++;
  }
  const states = [];
  for (let k = 0; k < al.size; k++) states.push(R.state[al.first + k]);
  let okOther = 0;
  for (let r = 0; r < R.catalog.recordCount; r++) {
    if (r >= al.first && r < al.first + al.size) continue;
    if (R.state[r] === 2) okOther++;
  }
  return { ...st, castOk: ok, statesAfter: states, okOtherAlbums: okOther, okAfter: R.shelf.stats.ok, uses: { ...R.skills.uses } };
});

// ── 2) 幽灵节奏 / 跟唱片 / 蓝框 ──
out.ghostAnim = await ev(async () => {
  const R = window.__rsr;
  R.startNew('quake');
  R.intro.skip();
  await new Promise((r) => setTimeout(r, 400));
  for (let i = 0; i < R.catalog.recordCount; i++) if (R.state[i] === 0) { R.actions.pickGround(i); break; }
  await new Promise((r) => setTimeout(r, 200));
  R.skills.level.ghost = 1; // 2 张
  const t0 = performance.now();
  R.skills.castGhost();
  const samples = [];
  let landed = 0;
  for (let i = 0; i < 80; i++) {
    const s = R.skills.ghostBusy();
    if (s) {
      const sp = R.spirit.position;
      const rec = R.highlight.ghostRec;
      samples.push({
        blue: rec.visible,
        bluePos: rec.visible ? [+rec.position.x.toFixed(2), +rec.position.y.toFixed(2), +rec.position.z.toFixed(2)] : null,
        spirit: [+sp.x.toFixed(2), +sp.y.toFixed(2), +sp.z.toFixed(2)],
        hold: R.spirit.holding,
        face: R.spirit.face,
      });
    }
    if (!R.skills.ghostBusy() && samples.length > 4) break;
    await new Promise((r) => setTimeout(r, 180));
  }
  const elapsed = Math.round(performance.now() - t0);
  // 等精灵收工
  await new Promise((r) => setTimeout(r, 900));
  // 蓝框和精灵位置有多近（只统计蓝框可见的样本）
  const withBlue = samples.filter((s) => s.blue);
  let maxD = 0;
  let sumD = 0;
  let nD = 0;
  for (const s of withBlue) {
    const d = Math.hypot(s.spirit[0] - s.bluePos[0], s.spirit[1] - s.bluePos[1], s.spirit[2] - s.bluePos[2]);
    // 取样时刻与飞行时刻不同步，给了约 0.5 m 的容差，看趋势即可
    if (d > maxD) maxD = d;
    if (samples.length > 2) { sumD += d; nD++; }
  }
  return {
    elapsedMs: elapsed,
    samples: samples.length,
    blueVisibleSamples: withBlue.length,
    blueAfter: R.highlight.ghostRec.visible,
    spiritHoldingAfter: R.spirit.holding,
    spiritFaces: [...new Set(samples.map((s) => s.face))],
    blueSpiritMaxDist: +maxD.toFixed(2),
    blueSpiritAvgDist: nD ? +(sumD / nD).toFixed(2) : null,
    first: samples[0] || null,
    brand: R.spirit.mesh.name,
    ok: R.shelf.stats.ok,
  };
});

// ── 3) 高亮唱片边框（boxes 顶点色 RGBA：盒体 0.5 / 边框 1）──
out.hintBorder = await ev(async () => {
  const R = window.__rsr;
  R.startNew('quake');
  R.intro.skip();
  await new Promise((r) => setTimeout(r, 400));
  for (let i = 0; i < R.catalog.recordCount; i++) if (R.state[i] === 0) { R.actions.pickGround(i); break; }
  await new Promise((r) => setTimeout(r, 200));
  R.skills.castHint1();
  await new Promise((r) => setTimeout(r, 300));
  const g = R.highlight.boxes.geometry;
  const col = g.attributes.color;
  const alphas = [];
  for (let i = 0; i < col.count; i++) alphas.push(+col.getW(i).toFixed(3));
  const boxA = [...new Set(alphas.slice(0, 24))];
  const barA = [...new Set(alphas.slice(24))];
  return {
    boxes: R.highlight.boxes.count,
    beams: R.highlight.beams.count,
    verts: col.count,
    itemSize: col.itemSize,
    boxAlphas: boxA,
    borderAlphas: barA,
    borderVerts: alphas.length - 24,
    matVertexColors: R.highlight.boxes.material.vertexColors,
    depthTest: R.highlight.boxes.material.depthTest,
  };
});

// ── 4) 升级光环 + 升级文字 24 px ──
out.level = await ev(async () => {
  const R = window.__rsr;
  R.startNew('quake');
  R.intro.skip();
  await new Promise((r) => setTimeout(r, 400));
  for (let a = 0; a < 3; a++) {
    const al = R.catalog.albums[a];
    for (let k = 0; k < al.size; k++) R.shelf.place(al.first + k, al.first + k);
  }
  await new Promise((r) => setTimeout(r, 250));
  const ring = R.levelFx.ring;
  const snaps = [];
  for (let i = 0; i < 7; i++) {
    snaps.push({ on: R.levelFx.active, vis: ring.visible, y: +ring.position.y.toFixed(2), s: +ring.scale.x.toFixed(2), op: +ring.material.opacity.toFixed(2) });
    await new Promise((r) => setTimeout(r, 160));
  }
  return {
    level: R.skills.snapshot().level,
    ringName: ring.name,
    snaps,
    textShown: !document.getElementById('levelUp').hidden,
    text: document.getElementById('levelUp').textContent,
    fontSize: getComputedStyle(document.getElementById('levelUp')).fontSize,
  };
});

return out;
