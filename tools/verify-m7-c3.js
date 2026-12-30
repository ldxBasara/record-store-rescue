// M7 验收 C3（再刷新一次后跑）：localStorage 里是认不出的档位名「ultra」，启动应当回默认档「高」，而且不能把渲染留在低档。
// 末尾把「高」写回 localStorage，后面的视口 / 静止帧验收都在默认档下跑。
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
    dpr: window.devicePixelRatio,
    castShadow: g.lights.sun.castShadow,
    outlines,
    outlinesVisible: visible,
    on: [...document.querySelectorAll('#qualityRow button')].filter((b) => b.classList.contains('on')).map((b) => b.dataset.q),
  };
});

out.end = await page.evaluate(() => {
  const R = window.__rsr;
  R.applyQuality('high', true);
  return { quality: R.quality, stored: localStorage.getItem('rsr-quality') };
});

out.assert = {
  '认不出的档位名启动时回默认档「高」': out.boot.quality === 'high' && out.boot.stored === 'ultra' && out.boot.on.join() === 'high',
  '默认档的像素比 / 阴影 / 描边都在': out.boot.pixelRatio === Math.min(out.boot.dpr, 2) && out.boot.bufferW === Math.floor(out.boot.cssW * out.boot.pixelRatio) && out.boot.castShadow === true && out.boot.outlinesVisible === out.boot.outlines,
  '末尾把「高」写回 localStorage': out.end.quality === 'high' && out.end.stored === 'high',
};

return out;
