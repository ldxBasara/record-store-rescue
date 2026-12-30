// v0.9.1 验收 D：高亮唱片的光柱 + 高亮货架的边框（带像素探针）+ 重新开始回到「没选难度」的主菜单。
// run_script 的函数体：page / assert / console 在作用域内。
const sleep = (ms) => page.waitForTimeout(ms);
const out = {};

async function clickSel(sel, text, nth = 0) {
  const p = await page.evaluate(
    ([s, t, n]) => {
      const els = [...document.querySelectorAll(s)].filter((e) => !t || e.textContent.trim() === t);
      const el = els[n];
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    },
    [sel, text || '', nth],
  );
  if (!p || p.w < 1 || p.h < 1) throw new Error(`点不到 ${sel} ${text || ''}`);
  await page.mouse.click(p.x, p.y);
  return p;
}

// ── 1) 高亮唱片的光柱 + 高亮货架的边框为你 ──
await page.evaluate(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.startNew('quake');
  R.intro.skip();
  R.hud.setLockHint('');
  R.input.state.touch = true;
});
await sleep(500);
const setup = await page.evaluate(() => {
  const R = window.__rsr;
  // 捡一张到手牌（正常拾取路径）
  let picked = -1;
  for (let r = 0; r < R.catalog.recordCount; r++) {
    if (R.state[r] === 0) {
      R.actions.pickGround(r);
      picked = r;
      break;
    }
  }
  return { picked, hand: R.hand.size() };
});
await sleep(600);
await page.evaluate(() => {
  const R = window.__rsr;
  R.skills.castHint1();
  R.skills.castHint2();
});
await sleep(500);
const on = await page.evaluate(() => {
  const R = window.__rsr;
  const h = R.highlight;
  const g = h.plane.geometry;
  const posAttr = g.attributes.position;
  const colAttr = g.attributes.color;
  let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9, nz = 0;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i), y = posAttr.getY(i);
    if (x < minx) minx = x; if (x > maxx) maxx = x;
    if (y < miny) miny = y; if (y > maxy) maxy = y;
    if (Math.abs(posAttr.getZ(i)) > 1e-6) nz++;
  }
  // 顶点色 alpha：前 6 个顶点 = 填充，其余 24 = 边框
  const alphas = [];
  for (let i = 0; i < colAttr.count; i++) alphas.push(+colAttr.getW(i).toFixed(3));
  const fillAlphas = [...new Set(alphas.slice(0, 6))];
  const lineAlphas = [...new Set(alphas.slice(6))];
  const bm = h.beams;
  const m0 = [];
  if (bm.count > 0) {
    const mat = bm.instanceMatrix.array.slice(0, 16);
    m0.push(+mat[12].toFixed(3), +mat[13].toFixed(3), +mat[14].toFixed(3));
  }
  return {
    boxes: { visible: h.boxes.visible, count: h.boxes.count },
    beams: {
      visible: bm.visible,
      count: bm.count,
      hasMap: !!bm.material.map,
      transparent: bm.material.transparent,
      depthTest: bm.material.depthTest,
      renderOrder: bm.renderOrder,
      firstPos: m0,
    },
    plane: {
      visible: h.plane.visible,
      verts: posAttr.count,
      hasColorAlpha: colAttr && colAttr.itemSize === 4,
      bbox: { w: +(maxx - minx).toFixed(4), h: +(maxy - miny).toFixed(4) },
      fillAlphas, lineAlphas,
      flat: nz === 0,
      depthTest: h.plane.material.depthTest,
      vertexColors: h.plane.material.vertexColors,
      renderOrder: h.plane.renderOrder,
      center: [+h.plane.position.x.toFixed(3), +h.plane.position.y.toFixed(3), +h.plane.position.z.toFixed(3)],
    },
    calls: R.stats.calls,
    tris: R.stats.triangles,
  };
});
out.highlight = { setup, on };

// —— 像素探针：光柱 / 边框真的画在屏幕上吗 ——
out.pixels = await page.evaluate(async () => {
  const R = window.__rsr;
  const V3 = R.gfx.camera.position.constructor;
  const gl = R.gfx.renderer.getContext();
  const readAt = (x, y) => {
    const s = 11;
    const buf = new Uint8Array(s * s * 4);
    gl.readPixels(Math.round(x) - 5, Math.round(y) - 5, s, s, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < buf.length; i += 4) { r += buf[i]; g += buf[i + 1]; b += buf[i + 2]; }
    const n = s * s;
    return { r: +(r / n).toFixed(1), g: +(g / n).toFixed(1), b: +(b / n).toFixed(1) };
  };
  const draw = () => R.gfx.render();

  // 1) 光柱：拿第一张高亮唱片，站到 2 m 外看它上方 0.6 m（光柱中段）
  const boxes = R.highlight.boxes;
  // 从 boxes 的实例矩阵读第 0 个高亮唱片的中心
  const m = boxes.instanceMatrix.array;
  const bx = m[12], by = m[13], bz = m[14];
  // 站 2 m 外朝它看（镜头对准光柱中段 y + 0.6）
  const tx = bx, ty = by + 0.6, tz = bz;
  const ang = Math.atan2(tx, tz);
  const sx = tx + Math.sin(ang) * 2.2;
  const sz = tz + Math.cos(ang) * 2.2;
  R.player.setPose(sx, sz, 0, 0);
  const s = R.player.state;
  s.yaw = Math.atan2(-(tx - s.x), -(tz - s.z));
  s.pitch = Math.atan2(ty - 1.6, Math.hypot(tx - s.x, tz - s.z));
  R.player.apply();
  draw();
  const v = new V3(tx, ty, tz).project(R.gfx.camera);
  const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
  const px = (v.x * 0.5 + 0.5) * W, py = (v.y * 0.5 + 0.5) * H;
  const onScreen = Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95 && v.z < 1;
  const withBeam = readAt(px, py);
  R.highlight.hideRecords();
  draw();
  const withoutBeam = readAt(px, py);
  return {
    beam: { rec: [bx, by, bz].map((n) => +n.toFixed(2)), ndc: [+v.x.toFixed(3), +v.y.toFixed(3)], px: [Math.round(px), Math.round(py)], onScreen, withBeam, withoutBeam },
  };
});

// 2) 边框像素探针：把 hint2 的目标槽位放大到可见，站到它正前方看「高亮区域上边缘中点」
out.pixels2 = await page.evaluate(() => {
  const R = window.__rsr;
  const V3 = R.gfx.camera.position.constructor;
  const gl = R.gfx.renderer.getContext();
  const readAt = (x, y) => {
    const s = 9;
    const buf = new Uint8Array(s * s * 4);
    gl.readPixels(Math.round(x) - 4, Math.round(y) - 4, s, s, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < buf.length; i += 4) { r += buf[i]; g += buf[i + 1]; b += buf[i + 2]; }
    const n = s * s;
    return { r: +(r / n).toFixed(1), g: +(g / n).toFixed(1), b: +(b / n).toFixed(1) };
  };
  const draw = () => R.gfx.render();
  // 站到高亮面片正前方 1.0 m，看面片上边缘中点
  const pl = R.highlight.plane;
  const q = pl.quaternion;
  // 面片半高从几何顶点算（v0.9.1 起尺寸写在顶点里，不再用 scale）
  const pa = pl.geometry.attributes.position;
  let hmax = -1e9;
  for (let i = 0; i < pa.count; i++) if (pa.getY(i) > hmax) hmax = pa.getY(i);
  // 上边缘中点（世界）：plane 位置 + 旋转后 (0, 半高, 0)
  const hv = new V3(0, hmax, 0).applyQuaternion(q);
  const ex = pl.position.x + hv.x, ey = pl.position.y + hv.y, ez = pl.position.z + hv.z;
  // 视线：从面片沿法线往店里退 1.0 m（法线 = 面片局部 +z 旋转后）
  const nv = new V3(0, 0, 1).applyQuaternion(q);
  const stx = pl.position.x + nv.x * 1.0, stz = pl.position.z + nv.z * 1.0;
  R.player.setPose(stx, stz, 0, 0);
  const s = R.player.state;
  s.yaw = Math.atan2(-(ex - s.x), -(ez - s.z));
  s.pitch = Math.atan2(ey - 1.6, Math.hypot(ex - s.x, ez - s.z));
  R.player.apply();
  draw();
  const v = new V3(ex, ey, ez).project(R.gfx.camera);
  const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
  const px = (v.x * 0.5 + 0.5) * W, py = (v.y * 0.5 + 0.5) * H;
  const onScreen = Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95 && v.z < 1;
  const withFrame = readAt(px, py);
  R.highlight.plane.visible = false;
  draw();
  const withoutFrame = readAt(px, py);
  R.highlight.plane.visible = true;
  draw();
  return {
    edge: [ex, ey, ez].map((n) => +n.toFixed(2)),
    ndc: [+v.x.toFixed(3), +v.y.toFixed(3)],
    px: [Math.round(px), Math.round(py)],
    onScreen,
    withFrame,
    withoutFrame,
    planeVisible: R.highlight.plane.visible,
  };
});

// 3) 关掉高亮：光柱 / 边框都消失
out.hidden = await page.evaluate(() => {
  const R = window.__rsr;
  R.highlight.hideRecords();
  R.highlight.hideTarget();
  R.gfx.render();
  return {
    boxes: R.highlight.boxes.visible,
    beams: R.highlight.beams.visible,
    beamsCount: R.highlight.beams.count,
    plane: R.highlight.plane.visible,
    num: R.highlight.num.visible,
    calls: R.stats.calls,
  };
});

// ── 2) 重新开始 → 回到「没选难度」的主菜单 ──
const menu = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const $ = (id) => document.getElementById(id);
    const on = [...document.querySelectorAll('#diffRow button')].filter((b) => b.classList.contains('on')).map((b) => b.textContent.trim());
    const vis = (el) => !!el && !el.hidden && getComputedStyle(el).display !== 'none';
    return {
      started: R.started,
      paused: R.paused,
      elapsedMs: Math.round(R.elapsedMs),
      lock: document.pointerLockElement ? document.pointerLockElement.id : null,
      startShown: vis($('start')),
      title: $('startTitle').textContent,
      lead: $('startLead').textContent,
      blurb: $('diffBlurb').textContent,
      picked: R.picked,
      on,
      primary: $('startBtn').textContent,
      secondaryHidden: $('startRestart').hidden,
      secondary: $('startRestart').textContent,
      toast: $('toast') ? $('toast').textContent : '',
      ok: R.shelf.stats.ok,
      hand: R.hand.size(),
      spawn: [+R.player.state.x.toFixed(2), +R.player.state.z.toFixed(2)],
      saveSlots: R.save.list().map((s) => s.exists),
      layoutIndex: R.layoutIndex,
    };
  });

// 3a) 开一局 → 暂停 → 切到「存档」tab（v0.9.1 追评暂停面板 tab 化后「重新开始」在这里）→ 真实点「重新开始」两次
await page.evaluate(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.startNew('quake');
  R.intro.skip();
  R.setPause(true);
});
await sleep(300);
await clickSel('#ptabs button', '存档');
await sleep(200);
await clickSel('#pRestart');
await sleep(200);
await clickSel('#pRestart');
await sleep(400);
out.afterRestart = await menu();

// 3b) 没选难度点主按钮 → 只提示、不开始
await clickSel('#startBtn');
await sleep(300);
out.clickWithoutPick = await menu();

// 3c) 选「大风」→ 再点主按钮 → 开新局 + 播开场
await clickSel('#diffRow button', '大风');
await sleep(250);
out.afterPick = await menu();
await clickSel('#startBtn');
await sleep(500);
out.afterNew = await page.evaluate(() => {
  const R = window.__rsr;
  return {
    started: R.started,
    difficulty: R.difficulty,
    layoutIndex: R.layoutIndex,
    layoutId: R.LAYOUTS[R.layoutIndex].id,
    introRunning: R.intro.running,
    introSeconds: +R.intro.seconds.toFixed(2),
    startHidden: document.getElementById('start').hidden,
  };
});
await page.evaluate(() => window.__rsr.intro.skip());
await sleep(200);

// 3d) 用 HUD 左侧「重开」按钮（两次点击）也回到主菜单
//     v0.9.1 追评后 PC 端隐藏左侧菜单（#hudBtns），这里切到触屏 UI 才能看到「重开」按钮
await page.evaluate(() => {
  window.__rsr.input.state.touch = true;
  window.__rsr.hud.setTouch(true);
  document.getElementById('lockHint').hidden = true;
});
await sleep(200);
// HUD 重开按钮：真实点击两次（需先退出 pointer lock 才能移鼠标）
await page.evaluate(() => {
  const R = window.__rsr;
  if (document.pointerLockElement) document.exitPointerLock();
  R.setPause(false);
});
await sleep(300);
const hudRestart = await page.evaluate(() => {
  const b = document.getElementById('restartBtn');
  const r = b.getBoundingClientRect();
  return { vis: getComputedStyle(b).display !== 'none', x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
await page.mouse.click(hudRestart.x, hudRestart.y);
await sleep(200);
await page.mouse.click(hudRestart.x, hudRestart.y);
await sleep(400);
out.afterHudRestart = await menu();

// 3e) 主菜单里按住 W 不动、不累计时间
await page.keyboard.down('KeyW');
await sleep(600);
await page.keyboard.up('KeyW');
out.menuFrozen = await page.evaluate(() => {
  const R = window.__rsr;
  return { elapsedMs: Math.round(R.elapsedMs), spawn: [+R.player.state.x.toFixed(2), +R.player.state.z.toFixed(2)], started: R.started };
});

await page.evaluate(() => {
  const R = window.__rsr;
  R.input.state.touch = false;
  R.hud.setTouch(false);
  R.hud.setPauseTab('skills');
});
return out;
