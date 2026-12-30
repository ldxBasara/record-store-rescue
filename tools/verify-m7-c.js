// M7 验收 C：画质三档（像素比上限 / 阴影 / 描边）各自生效、能存住、不属于存档。
// 按钮在暂停面板里，所以先开暂停面板再点；面板开着时短提示被遮罩盖住，反馈靠按钮高亮。
// 像素比上限要顶到 devicePixelRatio = 2 才量得出高 / 中的差别（这一档浏览器的 dpr 可能是 1）；
// 帧率回到真实 dpr 再量，免得把 4 倍像素的代价算进「桌面 ≥ 55 fps」那条验收线。
// run_script 的函数体：page / assert / console 在作用域内。
const out = {};

const read = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const g = R.gfx;
    let outlines = 0;
    let visible = 0;
    g.scene.traverse((o) => {
      if (o.name && o.name.endsWith('-outline')) {
        outlines++;
        if (o.visible) visible++;
      }
    });
    let stored = null;
    let saveRaw = null;
    try {
      stored = localStorage.getItem('rsr-quality');
      saveRaw = localStorage.getItem('rsr-save-v1');
    } catch {
      /* 读不到就当没有 */
    }
    return {
      quality: R.quality,
      dpr: window.devicePixelRatio,
      pixelRatio: g.renderer.getPixelRatio(),
      bufferW: g.renderer.domElement.width,
      bufferH: g.renderer.domElement.height,
      cssW: window.innerWidth,
      cssH: window.innerHeight,
      castShadow: g.lights.sun.castShadow,
      outlines,
      outlinesVisible: visible,
      stored,
      on: [...document.querySelectorAll('#qualityRow button')].filter((b) => b.classList.contains('on')).map((b) => b.dataset.q),
      calls: R.stats.calls,
      triangles: R.stats.triangles,
      fps: +R.stats.fps.toFixed(1),
      saveHasQuality: saveRaw ? saveRaw.includes('quality') : null,
      locked: R.input.state.locked,
    };
  });

const clickQ = async (q) => {
  const box = await page.evaluate((qq) => {
    const b = document.querySelector(`#qualityRow button[data-q="${qq}"]`);
    const r = b.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  }, q);
  await page.mouse.click(box.x, box.y);
  await page.waitForTimeout(300);
};

// —— 0）干净起点：清掉记住的档位，回到默认「高」；把 dpr 顶到 2 ——
out.env = await page.evaluate(() => {
  const R = window.__rsr;
  const realDpr = window.devicePixelRatio;
  R.restart();
  try {
    localStorage.removeItem('rsr-quality');
  } catch {
    /* 存不了就算了 */
  }
  R.applyQuality('high', false);
  Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true });
  return { realDpr, w: window.innerWidth, h: window.innerHeight, levels: R.QUALITY.levels };
});
out.highDefault = await read();

// —— 1）开暂停面板，依次点「中」「低」「高」——
await page.evaluate(() => window.__rsr.setPause(true));
await page.waitForTimeout(200);
out.panelOpen = await page.evaluate(() => ({ paused: window.__rsr.paused, hidden: document.getElementById('pausePanel').hidden }));
await clickQ('mid');
out.mid = await read();
await clickQ('low');
out.low = await read();
await clickQ('high');
out.highAgain = await read();

// —— 2）回到真实 dpr，量三档的 draw call / 三角形 / 帧率 ——
out.perf = {};
for (const q of ['high', 'mid', 'low']) {
  await clickQ(q);
  await page.waitForTimeout(900);
  const s = await read();
  out.perf[q] = { calls: s.calls, triangles: s.triangles, fps: s.fps, pixelRatio: s.pixelRatio, bufferW: s.bufferW };
}

// —— 3）存档不带画质：存一份 → 切到「低」→ 读档 → 画质仍是「低」——
out.saveIndependence = await page.evaluate(() => {
  const R = window.__rsr;
  const saved = R.requestSave(true);
  R.applyQuality('low', true);
  const before = R.quality;
  const err = R.loadSave(true);
  const raw = localStorage.getItem('rsr-save-v1');
  return { saved, err, before, after: R.quality, saveHasQuality: raw ? raw.includes('quality') : null, saveBytes: raw ? raw.length : 0 };
});

// —— 4）认不出的档位名 → 回到默认档 ——
out.fallback = await page.evaluate(() => {
  const R = window.__rsr;
  const q = R.applyQuality('ultra', false);
  return { quality: R.quality, label: q.label, pixelRatio: R.gfx.renderer.getPixelRatio(), castShadow: R.gfx.lights.sun.castShadow };
});

// —— 5）收尾：停在「低」档并写进 localStorage（刷新后验「能存住」）；关面板时不要去请求锁鼠标 ——
out.end = await page.evaluate(() => {
  const R = window.__rsr;
  R.applyQuality('low', true);
  // 关面板会调 input.requestLock()；先让输入层认为最近一次是触屏，它就直接忽略（真机触屏本来就不锁鼠标）
  document.getElementById('scene').dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }));
  R.setPause(false);
  if (document.pointerLockElement) document.exitPointerLock();
  return {
    dpr: window.devicePixelRatio,
    quality: R.quality,
    stored: localStorage.getItem('rsr-quality'),
    paused: R.paused,
    locked: R.input.state.locked,
    lockElement: document.pointerLockElement ? document.pointerLockElement.id : null,
  };
});

const near = (a, b, tol) => Math.abs(a - b) <= tol;
out.assert = {
  '默认档是「高」': out.highDefault.quality === 'high' && out.highDefault.on.join() === 'high' && out.highDefault.stored === null,
  '高：像素比上限 2、阴影开、描边全开': near(out.highDefault.pixelRatio, 2, 1e-6) && out.highDefault.castShadow && out.highDefault.outlinesVisible === out.highDefault.outlines && out.highDefault.outlines > 0,
  '中：像素比上限 1.5、阴影开、描边全开': out.mid.quality === 'mid' && near(out.mid.pixelRatio, 1.5, 1e-6) && out.mid.castShadow && out.mid.outlinesVisible === out.mid.outlines && out.mid.on.join() === 'mid' && out.mid.stored === 'mid',
  '低：像素比上限 1、阴影关、描边全关': out.low.quality === 'low' && near(out.low.pixelRatio, 1, 1e-6) && !out.low.castShadow && out.low.outlinesVisible === 0 && out.low.on.join() === 'low' && out.low.stored === 'low',
  '像素比真的改到了绘制缓冲尺寸': out.highDefault.bufferW === Math.floor(out.highDefault.cssW * 2) && out.mid.bufferW === Math.floor(out.mid.cssW * 1.5) && out.low.bufferW === out.low.cssW,
  '点回「高」恢复原样': out.highAgain.quality === 'high' && near(out.highAgain.pixelRatio, 2, 1e-6) && out.highAgain.castShadow && out.highAgain.outlinesVisible === out.highAgain.outlines && out.highAgain.stored === 'high',
  '关描边后 draw call 与三角形变少': out.perf.low.calls < out.perf.high.calls && out.perf.low.triangles < out.perf.high.triangles,
  '三档都还在 55 fps 以上': out.perf.high.fps >= 55 && out.perf.mid.fps >= 55 && out.perf.low.fps >= 55,
  '画质不属于存档（读档不改画质、存档里没有画质字段）': out.saveIndependence.saved === true && out.saveIndependence.err === null && out.saveIndependence.after === 'low' && out.saveIndependence.saveHasQuality === false,
  '认不出的档位名回到默认档': out.fallback.quality === 'high' && out.fallback.label === '高',
  '收尾停在「低」并写进 localStorage，且没有锁住鼠标': out.end.quality === 'low' && out.end.stored === 'low' && out.end.paused === false && out.end.locked === false && out.end.lockElement === null,
};

return out;
