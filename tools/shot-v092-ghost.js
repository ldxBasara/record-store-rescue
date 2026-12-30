// v0.9.1 追评：幽灵新造型近景截图（正面 / 3/4 / 带蓝框唱片 / 三种表情）→ tools/out/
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
return { frozen, shots };
