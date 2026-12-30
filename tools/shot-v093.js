// v0.9.2：幽灵干活面朝货架的实拍（镜头从幽灵背后 / 侧面看）→ tools/out/v093-ghost-facing-shelf.jpg / v093-ghost-side.jpg
// run_script 的函数体：page / assert / console 在作用域内。
const sleep = (ms) => page.waitForTimeout(ms);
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

const frozen = await ev(async () => {
  const R = window.__rsr;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let first = -1;
  for (let i = 0; i < R.catalog.recordCount; i++) if (R.state[i] === 0) { first = i; break; }
  R.actions.pickGround(first);
  await wait(300);
  R.skills.level.ghost = 1;
  const okCast = R.skills.castGhost();
  const t0 = performance.now();
  while (performance.now() - t0 < 4000) {
    if (R.skills.ghostBusy() && R.spirit.holding && R.highlight.ghostRec.visible) break;
    await wait(40);
  }
  await wait(480);
  R.setPause(true);
  document.getElementById('pausePanel').hidden = true;
  document.body.classList.add('finale');
  const d = document.getElementById('debug');
  if (d) d.style.display = 'none';
  return { okCast, busy: R.skills.ghostBusy(), holding: R.spirit.holding, slot: R.skills.ghostTarget };
});

const shots = await ev(async () => {
  const R = window.__rsr;
  const cam = R.gfx.camera;
  const sm = R.spirit.mesh;
  const src = R.gfx.renderer.domElement;
  const slot = R.skills.ghostTarget;
  const f = R.layout.faces[R.layout.slotFace[slot]];
  const nx = f.n[0];
  const nz = f.n[2];
  const p = sm.position;
  const snap = async (name, w, q) => {
    R.gfx.render();
    const c = document.createElement('canvas');
    const k = w / src.width;
    c.width = w;
    c.height = Math.round(src.height * k);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', q));
    const r = await fetch('/__dump?name=' + name, { method: 'POST', body: blob });
    return { name, ok: r.ok, bytes: blob.size, w: c.width, h: c.height };
  };
  const out = { slot, n: [+nx.toFixed(2), +nz.toFixed(2)], spiritPos: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)], spiritYaw: +sm.rotation.y.toFixed(3), shots: [] };
  // 1) 从过道看向货架（幽灵背对镜头、面朝货架）
  cam.position.set(p.x + nx * 1.25, p.y + 0.22, p.z + nz * 1.25);
  cam.lookAt(p.x - nx * 0.75, p.y - 0.05, p.z - nz * 0.75);
  cam.updateMatrixWorld();
  out.shots.push(await snap('v093-ghost-facing-shelf.jpg', 960, 0.9));
  // 2) 侧前方 45°（看清它在货架前、头朝哪边）
  const tx = -nz;
  const tz = nx;
  cam.position.set(p.x + nx * 0.9 + tx * 0.95, p.y + 0.2, p.z + nz * 0.9 + tz * 0.95);
  cam.lookAt(p.x - nx * 0.2, p.y - 0.02, p.z - nz * 0.2);
  cam.updateMatrixWorld();
  out.shots.push(await snap('v093-ghost-side.jpg', 960, 0.9));
  // 解冻
  document.body.classList.remove('finale');
  const d = document.getElementById('debug');
  if (d) d.style.display = '';
  R.setPause(false);
  return out;
});

return { frozen, shots };
