// v0.8.0 验收 E：下蹲后镜头离唱片更近（量化）、幽灵外观、升级生效、旧档兼容、幽灵不弹飞别人的唱片。
// run_script 的函数体：page / assert / console 在作用域内。
const out = {};

const clickSel = async (sel, nth = 0) => {
  const box = await page.evaluate(
    (arg) => {
      const el = document.querySelectorAll(arg.sel)[arg.nth];
      if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, disabled: !!el.disabled };
    },
    { sel, nth },
  );
  if (!box) return { ok: false, err: 'not found' };
  if (box.disabled) return { ok: false, err: 'disabled' };
  await page.mouse.click(box.x, box.y);
  await page.waitForTimeout(200);
  return { ok: true };
};

// ── 1. 下蹲后镜头离唱片更近 ──
out.crouchTarget = await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  const pose = new Float32Array(7);
  const p = R.player.state;
  let best = -1;
  let bd = 1e9;
  for (let r = 0; r < R.catalog.recordCount; r++) {
    if (R.state[r] !== 0) continue;
    R.physics.poseOf(r, pose);
    const d = Math.hypot(pose[0] - p.x, pose[2] - p.z);
    if (d > 1.0 && d < bd) {
      bd = d;
      best = r;
    }
  }
  R.physics.poseOf(best, pose);
  const dx = pose[0] - p.x;
  const dz = pose[2] - p.z;
  const L = Math.hypot(dx, dz);
  R.player.setPose(p.x, p.z, Math.atan2(-dx, -dz), Math.atan2(pose[1] - 1.6, L));
  window.__t = { r: best, x: pose[0], y: pose[1], z: pose[2] };
  return { r: best, horiz: +L.toFixed(3), recordY: +pose[1].toFixed(3) };
});
await page.waitForTimeout(500);
const dist = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const c = R.gfx.camera.position;
    const t = window.__t;
    return { camY: +c.y.toFixed(3), d: +Math.hypot(c.x - t.x, c.y - t.y, c.z - t.z).toFixed(3) };
  });
out.crouch = { stand: await dist() };
await page.keyboard.down('Control');
await page.waitForTimeout(700);
out.crouch.held = await dist();
await page.screenshot({ label: 'v080-e-crouch-near' });
await page.keyboard.up('Control');
await page.waitForTimeout(700);
out.crouch.released = await dist();
out.crouch.closerBy = +(out.crouch.stand.d - out.crouch.held.d).toFixed(3);

// ── 2. 幽灵外观：蓝色小幽灵（手里有牌时出现在手边）──
const album = await page.evaluate(() => {
  const a = window.__rsr.catalog.albums.filter((x) => x.size === 5)[0];
  return { first: a.first, size: a.size };
});
for (let k = 0; k < 3; k++) {
  await page.evaluate((rr) => window.__rsr.actions.pickGround(rr), album.first + k);
  await page.waitForTimeout(260);
}
await page.keyboard.press('Digit4');
await page.waitForTimeout(450);
out.ghostLook = await page.evaluate(() => {
  const R = window.__rsr;
  const m = R.spirit.mesh;
  return {
    visible: m.visible,
    holding: R.spirit.holding,
    pos: m.position.toArray().map((v) => +v.toFixed(2)),
    opacity: +m.material.opacity.toFixed(3),
    transparent: m.material.transparent,
    color: m.material.vertexColors,
    drawCalls: R.gfx.renderer.info.render.calls,
  };
});
await page.screenshot({ label: 'v080-e-ghost' });

// ── 3. 幽灵不弹飞别人的唱片：先把一张唱片错放到某个槽位，再放幽灵 ──
out.occupied = {};
await page.evaluate(() => {
  window.__rsr.restart();
  return true;
});
await page.waitForTimeout(400);
out.occupied.before = await page.evaluate(() => {
  const R = window.__rsr;
  // 捡一张 r=0，错放到槽位 5（不是它自己的槽位）
  const picked = R.actions.pickGround(0);
  const placed = R.actions.place(5);
  return {
    picked,
    placed,
    occupant5: R.shelf.occupant[5],
    bad: R.shelf.stats.bad,
    occupied: Array.from(R.shelf.occupant)
      .map((v, s) => (v >= 0 ? [s, v] : null))
      .filter(Boolean),
  };
});
await page.waitForTimeout(500);
// 幽灵拉满 20 张
await page.evaluate(() => {
  window.__rsr.skills.level.ghost = 10;
});
await page.keyboard.press('Digit4');
await page.waitForTimeout(400);
let busy = true;
for (let i = 0; i < 80 && busy; i++) {
  await page.waitForTimeout(500);
  busy = await page.evaluate(() => window.__rsr.skills.ghostBusy());
}
await page.waitForTimeout(800);
out.occupied.after = await page.evaluate(() => {
  const R = window.__rsr;
  const occupied = Array.from(R.shelf.occupant)
    .map((v, s) => (v >= 0 ? [s, v] : null))
    .filter(Boolean);
  return {
    occupied,
    bad: R.shelf.stats.bad,
    ok: R.shelf.stats.ok,
    state5: R.state[5], // 槽位 5 才是唱片 5 的正确位置：它被 0 号占着，幽灵应该跳过它
    state0: R.state[0],
    hand: R.hand.size(),
  };
});
const before = new Map(out.occupied.before.occupied);
const after = new Map(out.occupied.after.occupied);
out.occupied.kept = [...before].every(([s, v]) => after.get(s) === v);
out.occupied.noBadAdded = out.occupied.after.bad === out.occupied.before.bad;
out.occupied.skippedOccupiedTarget = out.occupied.after.state5 === 0; // 0 = GROUND

// ── 4. 升级生效：完成 3 个专辑 → 1 点 → 面板里给提示① 升级 → 时长变成 1 级与 2 级之间 ──
await page.evaluate(() => window.__rsr.restart());
await page.waitForTimeout(400);
const three = await page.evaluate(() =>
  window.__rsr.catalog.albums
    .filter((a) => a.size === 5)
    .slice(0, 3)
    .map((a) => ({ first: a.first, size: a.size })),
);
for (const al of three) {
  for (let k = 0; k < al.size; k++) {
    await page.evaluate((rr) => window.__rsr.actions.pickGround(rr), al.first + k);
    await page.waitForTimeout(230);
    await page.evaluate((rr) => window.__rsr.actions.place(rr), al.first + k);
    await page.waitForTimeout(270);
  }
}
await page.waitForTimeout(300);
out.levelBefore = await page.evaluate(() => window.__rsr.skills.snapshot());
await page.keyboard.press('Tab');
await page.waitForTimeout(400);
out.upgradeClick = await clickSel('#hint1Up');
out.levelAfter = await page.evaluate(() => {
  const R = window.__rsr;
  const s = R.skills.snapshot();
  return {
    points: s.points,
    hint1: s.skills.hint1,
    panelLv: document.getElementById('hint1Lv').textContent,
    panelDesc: document.getElementById('hint1Desc').textContent,
    hint1UpDisabled: document.getElementById('hint1Up').disabled,
  };
});
await page.keyboard.press('Tab');
await page.waitForTimeout(300);

// ── 5. 旧档兼容：把存档里的 skills 换成 v0.7.1 的老形状（hint 共用一个等级）再读档 ──
out.legacy = await page.evaluate(() => {
  const R = window.__rsr;
  const d = R.save.read(1);
  if (!d) return { err: '槽位 1 没有存档' };
  const old = { hint: 6, summon: 3, spent: 2, everDone: d.skills.everDone };
  d.skills = old;
  const err = R.save.apply(d);
  const s = R.skills.snapshot();
  return {
    err,
    hint1: s.skills.hint1.lv,
    hint2: s.skills.hint2.lv,
    summon: s.skills.summon.lv,
    ghost: s.skills.ghost.lv,
    points: s.points,
    level: s.level,
    everCount: s.everCount,
  };
});

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
