// v0.9.1 验收 A：四个技能改名 + 演示模式镜头（只看落点、固定高度、保持跟随）+ 幽灵打工镜头（切到幽灵附近、结束后回到玩家）。
// run_script 的函数体：page / assert / console 在作用域内。
const sleep = (ms) => page.waitForTimeout(ms);
const out = { steps: [] };

// ── 1) 技能名：按钮 / 暂停面板 / 操作说明 / 提示文案 ──
out.names = await page.evaluate(() => {
  const $ = (id) => document.getElementById(id);
  const names = [...document.querySelectorAll('#skills .skill-name')].map((e) => e.textContent.trim());
  const titles = [...document.querySelectorAll('#pausePanel .skill-title')].map((e) => e.firstChild.textContent.trim());
  const btnTitle = [...document.querySelectorAll('#skills .skill')].map((e) => e.getAttribute('title'));
  const keys = $('keysHelp').textContent;
  // 整页可见文本里还剩几个旧技能名
  const body = document.body.innerText;
  const old = ['提示①', '提示②'].filter((s) => body.includes(s)).concat(body.includes('召唤 ') ? ['召唤 '] : [], body.includes('幽灵 ') ? ['幽灵 '] : []);
  return {
    buttons: names,
    panelTitles: titles,
    btnTitleAttr: btnTitle,
    keysLine: keys.split('\n').find((l) => l.includes('技能')) || keys,
    stillOldNames: old,
  };
});

// ── 2) 演示模式镜头：位置高度恒定、只看目标槽位点、跟着槽位走 ──
await page.evaluate(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.startNew('quake');
  R.intro.skip();
});
await sleep(600);
await page.evaluate(() => {
  const R = window.__rsr;
  R.hud.setLockHint('');
  R.input.state.touch = true; // 不请求锁定
  R.startDemo();
});
const demoSamples = [];
for (let i = 0; i < 40; i++) {
  demoSamples.push(
    await page.evaluate(() => {
      const R = window.__rsr;
      const c = R.gfx.camera;
      const v = R.demo.view();
      const fwd = { x: -c.matrixWorld.elements[8], y: -c.matrixWorld.elements[9], z: -c.matrixWorld.elements[10] };
      let hitErr = null;
      if (v) {
        const dx = v.lx - c.position.x;
        const dy = v.ly - c.position.y;
        const dz = v.lz - c.position.z;
        const L = Math.hypot(dx, dy, dz) || 1;
        hitErr = Math.acos(Math.max(-1, Math.min(1, (dx * fwd.x + dy * fwd.y + dz * fwd.z) / L))) * (180 / Math.PI);
      }
      return {
        camY: +c.position.y.toFixed(4),
        camX: +c.position.x.toFixed(3),
        camZ: +c.position.z.toFixed(3),
        view: v ? { px: +v.px.toFixed(3), py: +v.py.toFixed(3), pz: +v.pz.toFixed(3), lx: +v.lx.toFixed(3), ly: +v.ly.toFixed(3), lz: +v.lz.toFixed(3) } : null,
        aimErrDeg: hitErr === null ? null : +hitErr.toFixed(3),
        running: R.demo.running,
        remaining: R.demo.info().remaining,
      };
    }),
  );
  await sleep(200);
}
await page.evaluate(() => window.__rsr.stopDemo());
await sleep(600);
const afterDemo = await page.evaluate(() => {
  const R = window.__rsr;
  const s = R.player.state;
  return {
    running: R.demo.running,
    cam: [+R.gfx.camera.position.x.toFixed(3), +R.gfx.camera.position.y.toFixed(3), +R.gfx.camera.position.z.toFixed(3)],
    player: [+s.x.toFixed(3), +s.z.toFixed(3)],
  };
});
const withView = demoSamples.filter((s) => s.view);
const ys = withView.map((s) => s.camY);
const aimErrs = withView.map((s) => s.aimErrDeg).filter((v) => v !== null);
const viewYs = [...new Set(withView.map((s) => s.view.py))];
const lMaxDist = [];
for (const s of withView) lMaxDist.push(Math.hypot(s.view.lx - s.camX, s.view.lz - s.camZ));
out.demoCam = {
  samples: demoSamples.length,
  withView: withView.length,
  camYRange: [+Math.min(...ys).toFixed(4), +Math.max(...ys).toFixed(4)],
  viewFixedY: viewYs,
  aimErrMaxDeg: aimErrs.length ? +Math.max(...aimErrs).toFixed(3) : null,
  movedXZ: +Math.max(...lMaxDist).toFixed(2),
  first5: demoSamples.slice(0, 5).map((s) => ({ y: s.camY, viewY: s.view && s.view.py, aim: s.aimErrDeg, rem: s.remaining })),
  afterDemo,
};

// ── 3) 幽灵打工镜头：放幽灵后镜头离开玩家、靠近小幽灵；期间玩家不能走；结束后回到玩家 ──
await page.evaluate(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.startNew('quake');
  R.intro.skip();
});
await sleep(500);
const beforeGhost = await page.evaluate(() => {
  const R = window.__rsr;
  const s = R.player.state;
  const sp = R.spirit.position;
  return {
    cam: [+R.gfx.camera.position.x.toFixed(3), +R.gfx.camera.position.y.toFixed(3), +R.gfx.camera.position.z.toFixed(3)],
    player: [+s.x.toFixed(3), +s.z.toFixed(3)],
    spiritHolding: R.spirit.holding,
    spiritPos: [+sp.x.toFixed(3), +sp.y.toFixed(3), +sp.z.toFixed(3)],
  };
});
// 先按住 W（真实键盘），随后放幽灵：期间玩家不能走动
await page.keyboard.down('KeyW');
const castRes = await page.evaluate(() => {
  const R = window.__rsr;
  const ok = R.skills.castGhost();
  return { ok, busy: R.skills.ghostBusy(), view: R.skills.ghostView() };
});
const ghostSamples = [];
for (let i = 0; i < 14; i++) {
  ghostSamples.push(
    await page.evaluate(() => {
      const R = window.__rsr;
      const c = R.gfx.camera;
      const s = R.player.state;
      const sp = R.spirit.position;
      const v = R.skills.ghostView();
      const fwd = { x: -c.matrixWorld.elements[8], y: -c.matrixWorld.elements[9], z: -c.matrixWorld.elements[10] };
      let aimErr = null;
      if (v) {
        const dx = v.lx - c.position.x;
        const dy = v.ly - c.position.y;
        const dz = v.lz - c.position.z;
        const L = Math.hypot(dx, dy, dz) || 1;
        aimErr = Math.acos(Math.max(-1, Math.min(1, (dx * fwd.x + dy * fwd.y + dz * fwd.z) / L))) * (180 / Math.PI);
      }
      return {
        busy: R.skills.ghostBusy(),
        holding: R.spirit.holding,
        hasView: !!v,
        cam: [+c.position.x.toFixed(3), +c.position.y.toFixed(3), +c.position.z.toFixed(3)],
        spirit: [+sp.x.toFixed(3), +sp.y.toFixed(3), +sp.z.toFixed(3)],
        distToSpirit: +Math.hypot(c.position.x - sp.x, c.position.y - sp.y, c.position.z - sp.z).toFixed(3),
        distToView: v ? +Math.hypot(c.position.x - v.px, c.position.y - v.py, c.position.z - v.pz).toFixed(3) : null,
        player: [+s.x.toFixed(3), +s.z.toFixed(3)],
        aimErr: aimErr === null ? null : +aimErr.toFixed(2),
        ok: R.shelf.stats.ok,
      };
    }),
  );
  await sleep(150);
}
await page.keyboard.up('KeyW');
for (let i = 0; i < 20; i++) {
  const busy = await page.evaluate(() => window.__rsr.skills.ghostBusy() || window.__rsr.spirit.holding);
  if (!busy) break;
  await sleep(200);
}
await sleep(700);
const afterGhost = await page.evaluate(() => {
  const R = window.__rsr;
  const c = R.gfx.camera;
  const s = R.player.state;
  return {
    busy: R.skills.ghostBusy(),
    holding: R.spirit.holding,
    hasView: !!R.skills.ghostView(),
    cam: [+c.position.x.toFixed(3), +c.position.y.toFixed(3), +c.position.z.toFixed(3)],
    player: [+s.x.toFixed(3), +s.z.toFixed(3)],
    ok: R.shelf.stats.ok,
  };
});
const inGhost = ghostSamples.filter((s) => s.hasView);
out.ghostCam = {
  before: beforeGhost,
  cast: { ok: castRes.ok, busy: castRes.busy },
  activeSamples: inGhost.length,
  maxAimErr: inGhost.map((s) => s.aimErr).filter((v) => v !== null).length ? Math.max(...inGhost.map((s) => s.aimErr || 0)) : null,
  distToSpiritRange: inGhost.length ? [+Math.min(...inGhost.map((s) => s.distToSpirit)).toFixed(2), +Math.max(...inGhost.map((s) => s.distToSpirit)).toFixed(2)] : null,
  distToViewRange: inGhost.length ? [+Math.min(...inGhost.map((s) => s.distToView)).toFixed(2), +Math.max(...inGhost.map((s) => s.distToView)).toFixed(2)] : null,
  playerMovedDuringView: inGhost.length
    ? +Math.max(...inGhost.map((s) => Math.hypot(s.player[0] - beforeGhost.player[0], s.player[1] - beforeGhost.player[1]))).toFixed(3)
    : null,
  playerMovedAll: +Math.max(...ghostSamples.map((s) => Math.hypot(s.player[0] - beforeGhost.player[0], s.player[1] - beforeGhost.player[1]))).toFixed(3),
  camMovedFromPlayer: +Math.max(...ghostSamples.map((s) => Math.hypot(s.cam[0] - s.player[0], s.cam[2] - s.player[1]))).toFixed(2),
  samples: ghostSamples.map((s) => ({ busy: s.busy, hasView: s.hasView, cam: s.cam, dist: s.distToSpirit, dv: s.distToView, spirit: s.spirit, aim: s.aimErr, ok: s.ok, pl: s.player })),
  after: afterGhost,
};

// 复位
await page.evaluate(() => {
  const R = window.__rsr;
  R.input.state.touch = false;
  R.setPause(false);
});
return out;
