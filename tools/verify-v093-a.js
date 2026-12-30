// v0.9.2 验收 A：幽灵打工不抢镜头 / 直接开工 / 当场清空手牌 / 玩家可继续行动 / 干活时面朝货架；步数统计；flushGhost 兜底。
// run_script 的函数体：page / assert / console 在作用域内。
const sleep = (ms) => page.waitForTimeout(ms);
const out = {};
const ev = (fn, arg) => page.evaluate(fn, arg);
const angDiff = (a, b) => {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
};

// ── 1) 步数：按住 W 走 1 秒，累计距离 = 实际水平位移；步数 = floor(dist / stepLen)；重开清零 ──
await ev(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.hud.setTouch(false);
  R.input.state.touch = true;
  R.startNew('quake');
  R.intro.skip();
});
await sleep(500);
out.walk0 = await ev(() => ({ ...window.__rsr.walk }));
const p0 = await ev(() => {
  const s = window.__rsr.player.state;
  return [+s.x.toFixed(3), +s.z.toFixed(3)];
});
await page.keyboard.down('KeyW');
await sleep(1000);
await page.keyboard.up('KeyW');
await sleep(120);
out.walk1 = await ev((p0v) => {
  const R = window.__rsr;
  const s = R.player.state;
  const moved = Math.hypot(s.x - p0v[0], s.z - p0v[1]);
  return {
    dist: +R.walk.dist.toFixed(3),
    steps: R.walk.steps,
    moved: +moved.toFixed(3),
    distMinusMoved: +(R.walk.dist - moved).toFixed(3),
    pos: [+s.x.toFixed(3), +s.z.toFixed(3)],
  };
}, p0);
await ev(() => {
  const R = window.__rsr;
  R.startNew('quake');
  R.intro.skip();
  return null;
});
await sleep(400);
out.walkAfterRestart = await ev(() => ({ ...window.__rsr.walk }));

// ── 2) 幽灵打工：手牌当场清空 + 不抢镜头 + 玩家能走/能捡 + 面朝货架 + 两张手牌都归位 ──
const setup = await ev(async () => {
  const R = window.__rsr;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  R.hud.setLockHint('');
  // 捡两张到手牌
  const picks = [];
  for (let i = 0; i < R.catalog.recordCount && picks.length < 2; i++) {
    if (R.state[i] === 0) {
      R.actions.pickGround(i);
      picks.push(i);
      await wait(380);
    }
  }
  await wait(300);
  const hand = R.hand.size();
  // 把玩家朝向拧到与「第一家要去的货架朝向」明显不同的方向（后面验幽灵面朝货架、不是朝镜头）
  const r0 = R.hand.top();
  const f0 = R.layout.faces[R.layout.slotFace[r0]];
  const shelfYaw0 = Math.atan2(-f0.n[0], -f0.n[2]);
  const s = R.player.state;
  s.yaw = shelfYaw0 + 1.35; // 约 77° 偏差
  s.pitch = 0;
  R.player.apply();
  // 再找一个地上的记录（给「干活期间玩家继续捡」用）
  let groundPick = -1;
  for (let i = 0; i < R.catalog.recordCount; i++) {
    if (R.state[i] === 0 && !picks.includes(i)) { groundPick = i; break; }
  }
  return { picks, hand, r0, shelfYaw0: +shelfYaw0.toFixed(3), camYawBefore: +R.gfx.camera.rotation.y.toFixed(3), groundPick, okBefore: R.shelf.stats.ok };
});
await sleep(120);
out.cast = await ev((picks) => {
  const R = window.__rsr;
  const ok = R.skills.castGhost();
  const s = R.player.state;
  const c = R.gfx.camera;
  return {
    ok,
    busy: R.skills.ghostBusy(),
    handAfterCast: R.hand.size(),
    handHudText: (document.getElementById('hand') ? document.getElementById('hand').textContent : '').replace(/\s+/g, ' ').trim().slice(0, 48),
    hasGhostViewApi: 'ghostView' in R.skills,
    spiritHolding: R.spirit.holding,
    spiritVisible: R.spirit.mesh.visible,
    camOffPlayer: +Math.hypot(c.position.x - s.x, c.position.z - s.z).toFixed(3),
    camY: +c.position.y.toFixed(3),
    transit: picks.map((r) => R.skills.isTransit(r)),
  };
}, setup.picks);

// 幽灵干活期间：每 110 ms 采一次（直到不忙且幽灵离场）
const samples = [];
let pickedDuring = null;
for (let i = 0; i < 45; i++) {
  if (i === 3 && setup.groundPick >= 0) {
    pickedDuring = await ev((r) => {
      const R = window.__rsr;
      const ok = R.actions.pickGround(r);
      return { r, ok, hand: R.hand.size() };
    }, setup.groundPick);
  }
  const s = await ev((shelfYaw0) => {
    const R = window.__rsr;
    const c = R.gfx.camera;
    const pl = R.player.state;
    const sm = R.spirit.mesh;
    const slot = R.skills.ghostTarget;
    let expYaw = null;
    if (slot >= 0) {
      const f = R.layout.faces[R.layout.slotFace[slot]];
      expYaw = Math.atan2(-f.n[0], -f.n[2]);
    }
    return {
      busy: R.skills.ghostBusy(),
      holding: R.spirit.holding,
      vis: sm.visible,
      slot,
      yaw: +sm.rotation.y.toFixed(4),
      expYaw: expYaw === null ? null : +expYaw.toFixed(4),
      camYaw: +c.rotation.y.toFixed(4),
      camOff: +Math.hypot(c.position.x - pl.x, c.position.z - pl.z).toFixed(3),
      camY: +c.position.y.toFixed(3),
      plx: +pl.x.toFixed(3),
      plz: +pl.z.toFixed(3),
      hand: R.hand.size(),
      ok: R.shelf.stats.ok,
    };
  });
  samples.push(s);
  if (!s.busy && !s.holding && i > 3) break;
  await sleep(110);
}
// 干活期间按住 W 再走 0.6 秒：玩家能走动
const beforeMove = await ev(() => {
  const s = window.__rsr.player.state;
  return [+s.x.toFixed(3), +s.z.toFixed(3)];
});
await page.keyboard.down('KeyW');
await sleep(600);
await page.keyboard.up('KeyW');
await sleep(80);
out.movedDuringWork = await ev((b) => {
  const s = window.__rsr.player.state;
  return {
    delta: +Math.hypot(s.x - b[0], s.z - b[1]).toFixed(3),
    busy: window.__rsr.skills.ghostBusy(),
    hand: window.__rsr.hand.size(),
  };
}, beforeMove);

// 等幽灵收工（忙碌结束 + 淡出）
for (let i = 0; i < 40; i++) {
  const st = await ev(() => ({ busy: window.__rsr.skills.ghostBusy(), hold: window.__rsr.spirit.holding }));
  if (!st.busy && !st.hold) break;
  await sleep(200);
}
await sleep(200);
out.afterWork = await ev((picks) => {
  const R = window.__rsr;
  return {
    busy: R.skills.ghostBusy(),
    holding: R.spirit.holding,
    spiritVisible: R.spirit.mesh.visible,
    ok: R.shelf.stats.ok,
    states: picks.map((r) => R.state[r]),
    transit: picks.map((r) => R.skills.isTransit(r)),
    hand: R.hand.size(),
  };
}, setup.picks);

const active = samples.filter((s) => s.holding && s.expYaw !== null);
const yawErrs = active.map((s) => angDiff(s.yaw, s.expYaw));
const yawVsCam = active.map((s) => angDiff(s.yaw, s.camYaw));
out.ghostWork = {
  setup,
  pickedDuring,
  samples: samples.length,
  activeSamples: active.length,
  slotsSeen: [...new Set(active.map((s) => s.slot))],
  yawErrMaxDeg: active.length ? +((Math.max(...yawErrs) * 180) / Math.PI).toFixed(2) : null,
  yawErrMedianDeg: active.length ? +(((yawErrs.slice().sort((a, b) => a - b)[Math.floor(yawErrs.length / 2)]) * 180) / Math.PI).toFixed(2) : null,
  yawVsCamMinDeg: active.length ? +((Math.min(...yawVsCam) * 180) / Math.PI).toFixed(1) : null,
  camOffPlayerMax: +Math.max(...samples.map((s) => s.camOff)).toFixed(3),
  camYRan: [+Math.min(...samples.map((s) => s.camY)).toFixed(3), +Math.max(...samples.map((s) => s.camY)).toFixed(3)],
  handSamples: [...new Set(samples.map((s) => s.hand))],
  okTrace: samples.map((s) => s.ok),
  trace: samples.map((s) => `${s.holding ? 'G' : '-'} slot${s.slot} yaw${s.yaw} exp${s.expYaw} cam${s.camYaw} off${s.camOff} hand${s.hand} ok${s.ok}`).slice(0, 30),
};

// ── 3) flushGhost 兜底：手里 2 张 + 放技能 0.4 s 后强制存档 → 半空中的落位、队列里的直接放回原位，手牌仍空 ──
out.flush = await ev(async () => {
  const R = window.__rsr;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  R.setPause(false);
  R.startNew('quake');
  R.intro.skip();
  await wait(400);
  const picks = [];
  for (let i = 0; i < R.catalog.recordCount && picks.length < 2; i++) {
    if (R.state[i] === 0) { R.actions.pickGround(i); picks.push(i); await wait(380); }
  }
  await wait(200);
  const handBefore = R.hand.size();
  const okBefore = R.shelf.stats.ok;
  const castOk = R.skills.castGhost();
  const handAfterCast = R.hand.size();
  await wait(400); // 第一张在飞、第二张还在队列里
  const busyAtSave = R.skills.ghostBusy();
  const saved = R.requestSave(true);
  await wait(150);
  return {
    picks,
    handBefore,
    castOk,
    handAfterCast,
    busyAtSave,
    saved,
    busyAfter: R.skills.ghostBusy(),
    holdingAfter: R.spirit.holding,
    okBefore,
    okAfter: R.shelf.stats.ok,
    okDelta: R.shelf.stats.ok - okBefore,
    states: picks.map((r) => R.state[r]),
    handAfter: R.hand.size(),
    transit: picks.map((r) => R.skills.isTransit(r)),
  };
});

return out;
