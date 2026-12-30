// 【已拆分】本脚本把幽灵近景和通关舞台放在一次 run_script 里，单次 evaluate 太久会 CDP 超时。
// 实际用的是 tools/shot-v092-ghost.js（幽灵近景/表情）与 tools/shot-v092-stage.js（通关舞台），本文件留档参考。
// v0.9.1 追评：出「监工审核」用的截图（写到 tools/out/，走本地服务 /__dump）
//   · 幽灵新造型：正面近景 / 3/4 侧 / 带蓝框唱片整体 / 三种表情半身
//   · 通关庆祝舞台（礼花 + 木板前）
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

// 1) 起幽灵打工（手里那栈顶先归位）→ 飞到一半冻结
const frozen = await ev(async () => {
  const R = window.__rsr;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let first = -1;
  for (let i = 0; i < R.catalog.recordCount; i++) if (R.state[i] === 0) { first = i; break; }
  R.actions.pickGround(first);
  await wait(250);
  R.skills.level.ghost = 1;
  const okCast = R.skills.castGhost();
  const t0 = performance.now();
  while (performance.now() - t0 < 4000) {
    if (R.skills.ghostBusy() && R.spirit.holding && R.highlight.ghostRec.visible) break;
    await wait(40);
  }
  await wait(560); // 淡入完成 + 飞一段
  const flying = R.skills.ghostBusy();
  R.setPause(true); // 冻结：skills.update / flights.update 都停
  document.getElementById('pausePanel').hidden = true;
  document.body.classList.add('finale'); // 借 body.finale 隐藏 HUD
  const d = document.getElementById('debug');
  if (d) d.style.display = 'none';
  const sm = R.spirit.mesh;
  return {
    first,
    okCast,
    flying,
    paused: R.paused,
    spiritPos: [sm.position.x, sm.position.y, sm.position.z].map((v) => +v.toFixed(2)),
    blue: R.highlight.ghostRec.visible,
  };
});

// 2) 设机位 → 渲染 → 画布导出（缩到 ~960px JPEG 后 POST 到 /__dump）
const shots = await ev(async () => {
  const R = window.__rsr;
  const cam = R.gfx.camera;
  const sm = R.spirit.mesh;
  const src = R.gfx.renderer.domElement;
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
  const studio = (dist, up, sideDeg, lookY, face) => {
    if (face) R.spirit.setFace(face);
    const p = sm.position;
    const yaw = sm.rotation.y;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const sr = (sideDeg * Math.PI) / 180;
    cam.position.set(
      p.x + fx * dist * Math.cos(sr) + rx * dist * Math.sin(sr),
      p.y + up,
      p.z + fz * dist * Math.cos(sr) + rz * dist * Math.sin(sr),
    );
    cam.lookAt(p.x, p.y + lookY, p.z);
    cam.updateMatrixWorld();
    sm.rotation.y = cam.rotation.y; // 脸朝镜头
    sm.updateMatrixWorld(true);
  };
  const out = [{ src: [src.width, src.height] }];
  studio(0.72, 0.03, 0, -0.07, 'idle');
  out.push(await snap('v092-ghost-front.jpg', 960, 0.9));
  studio(0.78, 0.10, 24, -0.07, 'idle');
  out.push(await snap('v092-ghost-quarter.jpg', 960, 0.9));
  studio(1.12, 0.06, 10, -0.17, 'idle');
  out.push(await snap('v092-ghost-record.jpg', 960, 0.9));
  for (const f of ['happy', 'wow', 'wink']) {
    studio(0.56, 0.07, 0, 0.015, f);
    out.push(await snap(`v092-ghost-face-${f}.jpg`, 720, 0.9));
  }
  R.spirit.setFace('idle');
  // 取消冻结，恢复主循环
  document.body.classList.remove('finale');
  const d = document.getElementById('debug');
  if (d) d.style.display = '';
  R.setPause(false);
  return out;
});

// 3) 等幽灵这张归位完
const afterGhost = await ev(async () => {
  const R = window.__rsr;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const t0 = performance.now();
  while (R.skills.ghostBusy() && performance.now() - t0 < 9000) await wait(100);
  await wait(600);
  return { busy: R.skills.ghostBusy(), ok: R.shelf.stats.ok };
});

// 4) 通关庆祝 → 舞台机位 + 木板出现后再截一张（画布部分；木板是 DOM，另用页面截图看）
const stage = await ev(async () => {
  const R = window.__rsr;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  R.shelf.stats.ok = R.catalog.recordCount;
  const t0 = performance.now();
  while (!R.finale.active && performance.now() - t0 < 3000) await wait(30);
  while (R.finale.phase !== 'stage' && performance.now() - t0 < 14000) await wait(60);
  while (!R.hud.settleShown && performance.now() - t0 < 16000) await wait(60);
  await wait(2600);
  const src = R.gfx.renderer.domElement;
  const c = document.createElement('canvas');
  const k = 1100 / src.width;
  c.width = 1100;
  c.height = Math.round(src.height * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.9));
  const r = await fetch('/__dump?name=v092-finale-stage.jpg', { method: 'POST', body: blob });
  return {
    ok: r.ok,
    bytes: blob.size,
    phase: R.finale.phase,
    settleShown: R.hud.settleShown,
    face: R.spirit.face,
    alive: R.finale.particles.reduce((n, p) => n + (p.life > 0 ? 1 : 0), 0),
    carved: document.querySelectorAll('#carveList li.on').length,
  };
});

return { frozen, shots, afterGhost, stage };
