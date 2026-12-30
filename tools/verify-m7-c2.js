// M7 验收 C2（刷新后跑）：上一轮脚本把画质写成「低」并关掉了页面，这里验启动时真的读回来了。
// 末尾把一个认不出的档位名写进 localStorage，留给下一次刷新验「回默认档」。
// run_script 的函数体：page / assert / console 在作用域内。
const out = {};

out.boot = await page.evaluate(() => {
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
  return {
    quality: R.quality,
    stored: localStorage.getItem('rsr-quality'),
    pixelRatio: g.renderer.getPixelRatio(),
    bufferW: g.renderer.domElement.width,
    cssW: window.innerWidth,
    castShadow: g.lights.sun.castShadow,
    outlines,
    outlinesVisible: visible,
    on: [...document.querySelectorAll('#qualityRow button')].filter((b) => b.classList.contains('on')).map((b) => b.dataset.q),
    started: R.started,
    ok: R.shelf.stats.ok,
  };
});

// 恢复「高」给后面的视口 / 静止帧验收用，再写一个认不出的档位名给下一次刷新
out.restore = await page.evaluate(() => {
  const R = window.__rsr;
  R.applyQuality('high', true);
  const afterRestore = { quality: R.quality, stored: localStorage.getItem('rsr-quality'), castShadow: R.gfx.lights.sun.castShadow };
  localStorage.setItem('rsr-quality', 'ultra');
  return { afterRestore, storedNow: localStorage.getItem('rsr-quality') };
});

out.assert = {
  '刷新后启动读回「低」档': out.boot.quality === 'low' && out.boot.stored === 'low' && out.boot.on.join() === 'low',
  '低档的像素比 / 阴影 / 描边在启动时就生效': out.boot.pixelRatio === 1 && out.boot.bufferW === out.boot.cssW && out.boot.castShadow === false && out.boot.outlinesVisible === 0 && out.boot.outlines > 0,
  '恢复「高」档并写回 localStorage': out.restore.afterRestore.quality === 'high' && out.restore.afterRestore.stored === 'high' && out.restore.afterRestore.castShadow === true,
  '已写入认不出的档位名（留给下一次刷新）': out.restore.storedNow === 'ultra',
};

return out;
