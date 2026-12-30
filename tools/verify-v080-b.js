// v0.8.0 验收 B：下蹲（按住下蹲 / 松手站起 / 镜头离唱片更近）、幽灵技能、试听台无文字招牌。
// run_script 的函数体：page / assert / console 在作用域内。
const out = {};

await page.evaluate(() => window.__rsr.restart());
await page.waitForTimeout(600);

const eye = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    return {
      crouch: +R.player.state.crouch.toFixed(3),
      camY: +R.gfx.camera.position.y.toFixed(3),
      crouchBtnHidden: document.getElementById('crouchBtn').hidden,
    };
  });

// ── 1. 下蹲：按住左 Ctrl → 眼高降到 0.9；松手 → 回到 1.6 ──
out.crouch = { stand: await eye() };
await page.keyboard.down('ControlLeft');
await page.waitForTimeout(700);
out.crouch.held = await eye();
await page.keyboard.up('ControlLeft');
await page.waitForTimeout(700);
out.crouch.released = await eye();

// C 键同样能下蹲（Ctrl+W 会关标签页，所以留一个备用键）
await page.keyboard.down('KeyC');
await page.waitForTimeout(700);
out.crouch.heldC = await eye();
await page.keyboard.up('KeyC');
await page.waitForTimeout(700);
out.crouch.releasedC = await eye();

// 下蹲后对准地上的一张唱片：镜头离它更近（同一站位、同一朝向，量唱片到相机的距离）
out.near = await page.evaluate(() => {
  const R = window.__rsr;
  // 找一张离玩家最近的地上唱片，站到它跟前 1.6 m 处看着它
  const p = R.player.state;
  let best = -1;
  let bd = 1e9;
  const pose = new Float32Array(7);
  for (let r = 0; r < R.catalog.recordCount; r++) {
    if (R.state[r] !== 0) continue;
    R.physics.poseOf(r, pose);
    const d = Math.hypot(pose[0] - p.x, pose[2] - p.z);
    if (d < bd && d > 1.2) {
      bd = d;
      best = r;
    }
  }
  if (best < 0) return { err: 'no ground record' };
  window.__nearR = best;
  R.physics.poseOf(best, pose);
  const dx = pose[0] - p.x;
  const dz = pose[2] - p.z;
  const L = Math.hypot(dx, dz);
  const yaw = Math.atan2(-dx, -dz);
  const pitch = Math.atan2(pose[1] - 1.6, L);
  R.player.setPose(p.x, p.z, yaw, pitch);
  return { r: best, dist: +L.toFixed(3), recordY: +pose[1].toFixed(3) };
});
await page.waitForTimeout(400);
out.near.stand = await page.evaluate(() => {
  const R = window.__rsr;
  const c = R.gfx.camera.position;
  const pose = new Float32Array(7);
  R.physics.poseOf(window.__nearR, pose);
  return { camY: +c.y.toFixed(3) };
});
await page.keyboard.down('ControlLeft');
await page.waitForTimeout(700);
out.near.crouch = await page.evaluate(() => {
  const R = window.__rsr;
  const c = R.gfx.camera.position;
  const pose = new Float32Array(7);
  R.physics.poseOf(window.__nearR, pose);
  return { camY: +c.y.toFixed(3), d: +Math.hypot(c.x - pose[0], c.y - pose[1], c.z - pose[2]).toFixed(3) };
});
await page.screenshot({ label: 'v080-b-crouch' });
await page.keyboard.up('ControlLeft');
await page.waitForTimeout(600);
out.near.standD = await page.evaluate(() => {
  const R = window.__rsr;
  const c = R.gfx.camera.position;
  const pose = new Float32Array(7);
  R.physics.poseOf(window.__nearR, pose);
  return { camY: +c.y.toFixed(3), d: +Math.hypot(c.x - pose[0], c.y - pose[1], c.z - pose[2]).toFixed(3) };
});

// ── 2. 试听台（2 台，x = 11.65，z = ±5.9）：文字招牌应已去掉 ──
await page.evaluate(() => {
  const R = window.__rsr;
  R.player.setPose(9.6, 5.9, -Math.PI / 2, -0.2);
});
await page.waitForTimeout(500);
await page.screenshot({ label: 'v080-b-station-nosign' });
await page.evaluate(() => {
  const R = window.__rsr;
  R.player.setPose(9.6, -5.9, -Math.PI / 2, -0.2);
});
await page.waitForTimeout(500);
await page.screenshot({ label: 'v080-b-station2-nosign' });

// ── 3. 幽灵：手里 5 张（同一专辑）+ 地上随机 2 张 ──
const album = await page.evaluate(() => {
  const R = window.__rsr;
  const a = R.catalog.albums.filter((x) => x.size === 5)[0];
  return { index: a.index, first: a.first, size: a.size };
});
out.album = album;
for (let k = 0; k < album.size; k++) {
  await page.evaluate((rr) => window.__rsr.actions.pickGround(rr), album.first + k);
  await page.waitForTimeout(260);
}
out.before = await page.evaluate(() => {
  const R = window.__rsr;
  return {
    hand: R.hand.size(),
    ok: R.shelf.stats.ok,
    everCount: R.skills.snapshot().everCount,
    ghostBusy: R.skills.ghostBusy(),
    ghostCanCast: document.getElementById('skillGhost').dataset.s,
  };
});

// 用真实按键 4 放幽灵
await page.keyboard.press('Digit4');
await page.waitForTimeout(350);
out.cast = await page.evaluate(() => {
  const R = window.__rsr;
  const t = document.getElementById('toast');
  return {
    toast: t.hidden ? null : t.textContent,
    ghostBusy: R.skills.ghostBusy(),
    spiritHolding: R.spirit.holding,
    spiritVisible: R.spirit.mesh ? R.spirit.mesh.visible : null,
    hand: R.hand.size(),
    snap: R.skills.snapshot().skills.ghost,
  };
});
await page.screenshot({ label: 'v080-b-ghost-flying' });

// 等幽灵忙完
let busy = true;
for (let i = 0; i < 60 && busy; i++) {
  await page.waitForTimeout(500);
  busy = await page.evaluate(() => window.__rsr.skills.ghostBusy());
}
await page.waitForTimeout(1200);
out.after = await page.evaluate((albumIndex) => {
  const R = window.__rsr;
  const s = R.skills.snapshot();
  return {
    ghostBusy: R.skills.ghostBusy(),
    hand: R.hand.size(),
    ok: R.shelf.stats.ok,
    bad: R.shelf.stats.bad,
    everCount: s.everCount,
    level: s.level,
    points: s.points,
    albumDone: R.shelf.isDone(albumIndex),
    spiritHolding: R.spirit.holding,
    progressText: document.getElementById('progressText').textContent,
  };
}, album.index);

// ── 4. 手里没有唱片时：随机归位（只做地面那 2 张）──
await page.evaluate(() => window.__rsr.restart());
await page.waitForTimeout(600);
await page.keyboard.press('Digit4');
await page.waitForTimeout(350);
out.emptyHandCast = await page.evaluate(() => {
  const R = window.__rsr;
  const t = document.getElementById('toast');
  return { hand: R.hand.size(), toast: t.hidden ? null : t.textContent, busy: R.skills.ghostBusy() };
});
busy = true;
for (let i = 0; i < 40 && busy; i++) {
  await page.waitForTimeout(500);
  busy = await page.evaluate(() => window.__rsr.skills.ghostBusy());
}
await page.waitForTimeout(800);
out.emptyHandAfter = await page.evaluate(() => {
  const R = window.__rsr;
  return { ok: R.shelf.stats.ok, bad: R.shelf.stats.bad, hand: R.hand.size(), remain: R.skills.snapshot().skills.ghost.cd };
});

// ── 5. 冷却中再按一次：应被拒绝 ──
await page.keyboard.press('Digit4');
await page.waitForTimeout(300);
out.cooldown = await page.evaluate(() => {
  const t = document.getElementById('toast');
  return { toast: t.hidden ? null : t.textContent };
});

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
