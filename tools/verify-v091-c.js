// v0.9.1 验收 C（v0.9.2 更新）：逐帧采样相机——演示模式（换张瞬间不许闪回玩家、高度恒定、视线稳）与幽灵打工（v0.9.2 起不抢镜头：镜头一直在玩家身上）。
// run_script 的函数体：page / assert / console 在作用域内。
const sleep = (ms) => page.waitForTimeout(ms);
const out = {};

const samplePose = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const c = R.gfx.camera;
    const s = R.player.state;
    const v = R.demo.running ? R.demo.view() : null; // v0.9.2：幽灵打工不再有镜头接管
    const e = c.matrixWorld.elements;
    let aim = null;
    if (v) {
      const dx = v.lx - c.position.x;
      const dy = v.ly - c.position.y;
      const dz = v.lz - c.position.z;
      const L = Math.hypot(dx, dy, dz) || 1;
      aim = (Math.acos(Math.max(-1, Math.min(1, (dx * -e[8] + dy * -e[9] + dz * -e[10]) / L))) * 180) / Math.PI;
    }
    return {
      x: +c.position.x.toFixed(3),
      y: +c.position.y.toFixed(3),
      z: +c.position.z.toFixed(3),
      px: +s.x.toFixed(3),
      pz: +s.z.toFixed(3),
      demo: R.demo.running,
      busy: R.skills.ghostBusy(),
      holding: R.spirit.holding,
      hasView: !!v,
      aim: aim === null ? null : +aim.toFixed(2),
    };
  });

// ── 1) 演示模式 1×：连续采 40 个样（约 4–5 张唱片，跨过换张的空隙）──
await page.evaluate(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.startNew('quake');
  R.intro.skip();
  R.hud.setLockHint('');
  R.input.state.touch = true;
});
await sleep(500);
await page.evaluate(() => window.__rsr.startDemo());
const demoS = [];
for (let i = 0; i < 40; i++) {
  demoS.push(await samplePose());
  await sleep(90);
}
await page.evaluate(() => window.__rsr.stopDemo());
await sleep(500);
const demoAfter = await samplePose();

const demoRunning = demoS.filter((s) => s.demo);
const farFromPlayer = demoRunning.filter((s) => Math.hypot(s.x - s.px, s.z - s.pz) > 0.3);
const backToPlayer = demoRunning.filter((s) => Math.hypot(s.x - s.px, s.z - s.pz) <= 0.3);
out.demo = {
  samples: demoS.length,
  runningSamples: demoRunning.length,
  withoutView: demoRunning.filter((s) => !s.hasView).length,
  camYSet: [...new Set(demoRunning.map((s) => s.y))],
  snappedBackToPlayer: backToPlayer.length,
  snappedBackAt: backToPlayer.map((s) => [s.x, s.z]),
  farFromPlayer: farFromPlayer.length,
  aimMax: Math.max(...demoRunning.map((s) => s.aim ?? 0)),
  after: { demo: demoAfter.demo, cam: [demoAfter.x, demoAfter.y, demoAfter.z], player: [demoAfter.px, demoAfter.pz] },
  trace: demoS.map((s) => `${s.demo ? 'D' : '-'}${s.hasView ? 'v' : ' '} y${s.y} (${s.x},${s.z}) aim${s.aim ?? '-'}`).slice(0, 24),
};

// ── 2) 幽灵打工：逐帧采样（放技能 → 精灵在场 → 结束）──
await page.evaluate(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.startNew('quake');
  R.intro.skip();
  R.hud.setLockHint('');
  R.input.state.touch = true;
});
await sleep(500);
const gBefore = await samplePose();
await page.evaluate(() => window.__rsr.skills.castGhost());
const gS = [];
for (let i = 0; i < 36; i++) {
  gS.push(await samplePose());
  await sleep(80);
}
const gAfter = await samplePose();
const gActive = gS.filter((s) => s.holding);
out.ghost = {
  before: { cam: [gBefore.x, gBefore.y, gBefore.z], player: [gBefore.px, gBefore.pz] },
  activeSamples: gActive.length,
  inView: gActive.filter((s) => s.hasView).length, // v0.9.2 应为 0（没有幽灵镜头了）
  firstActiveCam: gActive.length ? [gActive[0].x, gActive[0].y, gActive[0].z] : null,
  camOffPlayerXZ: gActive.length ? +Math.max(...gActive.map((s) => Math.hypot(s.x - s.px, s.z - s.pz))).toFixed(3) : null,
  camYSet: [...new Set(gActive.map((s) => s.y))],
  after: { holding: gAfter.holding, busy: gAfter.busy, cam: [gAfter.x, gAfter.y, gAfter.z], player: [gAfter.px, gAfter.pz] },
  trace: gS.map((s) => `${s.holding ? 'G' : '-'}${s.hasView ? 'v' : ' '} (${s.x},${s.y},${s.z})`).slice(0, 26),
};

await page.evaluate(() => {
  const R = window.__rsr;
  R.input.state.touch = false;
  R.setPause(false);
});
return out;
