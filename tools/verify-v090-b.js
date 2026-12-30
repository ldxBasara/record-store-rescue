// 【v0.9.1 部分过期】「重新开始」已改为回到「没选难度」的主菜单（不再原地重开 + 播开场），
//   下面第 6 步点完「重新开始」后的期待（introRunning 等）不再成立；重开流程改看 tools/verify-v091-d.js。
// v0.9.0 验收 B：地震镜头抖动 / 狂风门大开（带门的截图）+ 存档记难度 + 老档兼容 + 换一批只在地震 + 重新开始 / 读档。
// run_script 的函数体：page / assert / console 在作用域内。
const out = { steps: [] };
const sleep = (ms) => page.waitForTimeout(ms);

async function clickSel(sel, text) {
  const p = await page.evaluate(
    ([s, t]) => {
      const host = document.querySelector(s);
      if (!host) return null;
      // 目标既可能是容器里的一个按钮，也可能本身就是按钮（比如 #pSwap）
      const cands = host.tagName === 'BUTTON' ? [host] : [...host.querySelectorAll('button')];
      const el = t ? cands.find((e) => e.textContent.trim() === t) : cands[0];
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    },
    [sel, text || ''],
  );
  if (!p || p.w < 1 || p.h < 1) throw new Error(`点不到 ${sel} ${text || ''}`);
  await page.mouse.click(p.x, p.y);
  return p;
}

const state = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const $ = (id) => document.getElementById(id);
    const vis = (el) => !!el && !el.hidden && getComputedStyle(el).display !== 'none';
    return {
      difficulty: R.difficulty,
      layoutIndex: R.layoutIndex,
      layoutId: R.LAYOUTS[R.layoutIndex].id,
      paused: R.paused,
      introRunning: R.intro.running,
      door: +R.doorSwing.angle.value.toFixed(4),
      elapsedMs: Math.round(R.elapsedMs),
      panelDifficulty: $('panelDifficulty') ? $('panelDifficulty').textContent : null,
      pSwapVisible: vis($('pSwap')),
      pRestartVisible: vis($('pRestart')),
      toast: $('toast') ? $('toast').textContent : '',
      activeCount: R.physics.activeCount,
    };
  });

// ── 1) 地震开场：镜头抖动（相机位置 / 翻滚角随时间变化），门只是被震得晃几下 ──
await page.evaluate(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.startNew('quake');
});
const camSamples = [];
for (let i = 0; i < 12; i++) {
  camSamples.push(
    await page.evaluate(() => {
      const R = window.__rsr;
      const c = R.gfx.camera;
      return {
        x: +c.position.x.toFixed(4),
        y: +c.position.y.toFixed(4),
        z: +c.position.z.toFixed(4),
        roll: +c.rotation.z.toFixed(5),
        door: +R.doorSwing.angle.value.toFixed(4),
        running: R.intro.running,
        progress: +R.intro.progress.toFixed(3),
      };
    }),
  );
  await sleep(120);
}
const range = (k) => {
  const v = camSamples.map((s) => s[k]);
  return +(Math.max(...v) - Math.min(...v)).toFixed(4);
};
out.steps.push([
  '地震开场镜头抖动',
  {
    seconds: await page.evaluate(() => +window.__rsr.intro.seconds.toFixed(2)),
    camRange: { x: range('x'), y: range('y'), z: range('z'), roll: range('roll') },
    doorRange: range('door'),
    samples: camSamples.slice(0, 6),
  },
]);
await page.evaluate(() => window.__rsr.intro.skip());

// ── 2) 狂风开场：门大开；站到门口正对门的位置截一张，确认门扇 / 挂牌 / 描边一起转、没有破面 ──
await page.evaluate(() => {
  const R = window.__rsr;
  R.startNew('storm');
  R.player.setPose(7.5, 4.6, Math.PI, -0.05); // 面朝门（+z）
});
await sleep(700);
await page.screenshot({ label: 'v090-b-storm-door-open' });
const stormMid = await state();
await sleep(400);
await page.screenshot({ label: 'v090-b-storm-door-open-2' });
// 等它自己播完，门必须关回 0
for (let i = 0; i < 60; i++) {
  const s = await state();
  if (!s.introRunning) break;
  await sleep(400);
}
const stormEnd = await state();
await page.screenshot({ label: 'v090-b-storm-door-closed' });
out.steps.push(['狂风开场（门）', { mid: stormMid, end: stormEnd }]);

// ── 3) 存档记难度：手动存进槽位 1，读回来核对 ──
const saved = await page.evaluate(() => {
  const R = window.__rsr;
  const ok = R.requestSave(true, 1);
  const d = R.save.read(1);
  return {
    ok,
    difficulty: d ? d.difficulty : null,
    metaDifficulty: d && d.meta ? d.meta.difficulty : null,
    layoutIndex: d ? d.layoutIndex : null,
    layoutId: d ? d.layoutId : null,
    list: R.save.list().map((s) => ({ slot: s.slot, exists: s.exists, difficulty: s.difficulty, layoutName: s.layoutName, ok: s.ok })),
  };
});
out.steps.push(['存档记难度（狂风 → 槽位 1）', saved]);

// ── 4) 老档兼容：造一份没有 difficulty 字段的地震存档，读档后难度按布局算成「地震」 ──
const legacy = await page.evaluate(() => {
  const R = window.__rsr;
  R.startNew('quake');
  R.intro.skip();
  R.requestSave(true, 2);
  const d = R.save.read(2);
  delete d.difficulty;
  delete d.meta.difficulty;
  R.save.write(d, 3);
  const before = R.save.describe(3, R.save.read(3));
  const ok = R.loadSave(true, 3);
  return {
    ok,
    describe: { exists: before.exists, difficulty: before.difficulty, layoutName: before.layoutName },
    afterLoad: { difficulty: R.difficulty, layoutIndex: R.layoutIndex, introRunning: R.intro.running, ok: R.shelf.stats.ok },
  };
});
out.steps.push(['老档兼容（无 difficulty 字段）', legacy]);

// ── 5) 换一批：只有地震能换；面板里 pSwap 的显隐跟着难度走 ──
const swapChecks = [];
for (const id of ['gale', 'storm', 'tornado', 'quake']) {
  await page.evaluate((d) => {
    const R = window.__rsr;
    R.startNew(d);
    R.intro.skip();
    R.setPause(true);
  }, id);
  await sleep(250);
  const before = await state();
  const beforeIdx = before.layoutIndex;
  await page.evaluate(() => window.__rsr.swap());
  await sleep(250);
  const after = await state();
  swapChecks.push({
    id,
    panelDifficulty: before.panelDifficulty,
    pSwapVisible: before.pSwapVisible,
    toastAfterSwap: after.toast,
    layoutChanged: after.layoutIndex !== beforeIdx,
    introAfterSwap: after.introRunning,
    layoutIndex: `${beforeIdx} → ${after.layoutIndex}`,
  });
  if (after.introRunning) await page.evaluate(() => window.__rsr.intro.skip());
  await page.evaluate(() => window.__rsr.setPause(false));
}
out.steps.push(['换一批（各难度）', swapChecks]);

// ── 6) 暂停面板里真实点「换一批」和「重新开始」：破坏性操作要点两次（上膛 + 确认），确认后都要播开场动画 ──
await page.evaluate(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.startNew('quake');
  R.intro.skip();
  R.setPause(true);
});
await sleep(300);
const p0 = await state();
await clickSel('#pSwap'); // 第 1 次：上膛
await sleep(250);
const p0b = await state();
await clickSel('#pSwap'); // 第 2 次：确认
await sleep(300);
const p1 = await state();
await page.evaluate(() => {
  const R = window.__rsr;
  R.intro.skip();
  R.setPause(true);
});
await sleep(250);
await clickSel('#pRestart'); // 第 1 次：上膛
await sleep(250);
await clickSel('#pRestart'); // 第 2 次：确认
await sleep(300);
const p2 = await state();
await page.screenshot({ label: 'v090-b-restart-intro' });
out.steps.push(['面板按钮（真实点击两次）', { before: p0, afterSwapArmed: p0b, afterSwap: p1, afterRestart: p2 }]);

// ── 7) 读档不播开场：开场动画播到一半时点槽位的「读取」 ──
await page.evaluate(() => {
  const R = window.__rsr;
  R.setPause(true);
});
await sleep(250);
await clickSel('#slotList .slot-row:nth-child(1)', '读取');
await sleep(600);
const p3 = await state();
await page.evaluate(() => window.__rsr.setPause(false)); // 关掉面板：确认之后也不会冒出开场动画
await sleep(1500);
const p4 = await state();
out.steps.push(['读档不播开场', { rightAfterLoad: p3, afterUnpause: p4 }]);

// ── 8) 收尾：关面板，等一切静止，量性能 + 静止两帧像素差 ──
await page.evaluate(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.hud.setLockHint('');
  const d = document.getElementById('debug');
  if (d) d.style.display = 'none';
});
await sleep(3500);
const perf0 = await page.evaluate(() => {
  const R = window.__rsr;
  return {
    activeCount: R.physics.activeCount,
    calls: R.stats.calls,
    tris: R.stats.triangles,
    fps: +R.stats.fps.toFixed(1),
    frame: R.gfx.renderer.info.render.frame,
    paused: R.paused,
    introRunning: R.intro.running,
  };
});
const shotA = await page.screenshot({ label: 'v090-b-static-1' });
await sleep(2000);
const shotB = await page.screenshot({ label: 'v090-b-static-2' });
const perf1 = await page.evaluate(() => {
  const R = window.__rsr;
  return { frame: R.gfx.renderer.info.render.frame, fps: +R.stats.fps.toFixed(1) };
});
let same = null;
try {
  same = Buffer.compare(shotA, shotB) === 0;
} catch (e) {
  same = `比不了：${e.message}`;
}
out.steps.push([
  '性能与静止像素差',
  {
    perf: perf0,
    framesBetween: perf1.frame - perf0.frame,
    fpsAfter: perf1.fps,
    screenshotsIdentical: same,
    bytes: [shotA.length, shotB.length],
  },
]);

return out;
