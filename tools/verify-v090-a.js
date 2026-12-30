// v0.9.0 验收 A：难度选择（开始面板三态）+ 开场动画（播放 / 守卫 / 跳过 / 自然播完）+ 门扇开合 + 结束后对齐。
// run_script 的函数体：page / assert / console 在作用域内。
const out = { steps: [], samples: [] };
const sleep = (ms) => page.waitForTimeout(ms);

const read = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const $ = (id) => document.getElementById(id);
    return {
      started: R.started,
      paused: R.paused,
      difficulty: R.difficulty,
      picked: R.picked,
      layoutIndex: R.layoutIndex,
      layoutId: R.LAYOUTS[R.layoutIndex].id,
      introRunning: R.intro.running,
      introProgress: +R.intro.progress.toFixed(3),
      introSeconds: +R.intro.seconds.toFixed(2),
      door: +R.doorSwing.angle.value.toFixed(4),
      bodyIntro: document.body.classList.contains('intro'),
      hintHidden: $('introHint').hidden,
      hintText: $('introHint').textContent,
      startHidden: $('start').hidden,
      title: $('startTitle').textContent,
      lead: $('startLead').textContent,
      blurb: $('diffBlurb').textContent,
      primary: $('startBtn').textContent,
      secondary: $('startRestart').textContent,
      secondaryHidden: $('startRestart').hidden,
      labels: [...document.querySelectorAll('#diffRow button')].map((b) => b.textContent.trim()),
      on: [...document.querySelectorAll('#diffRow button')].filter((b) => b.classList.contains('on')).map((b) => b.textContent.trim()),
      crosshairHidden: getComputedStyle($('crosshair')).display === 'none' || getComputedStyle($('crosshair')).visibility === 'hidden' || $('crosshair').hidden,
      activeCount: R.physics.activeCount,
      calls: R.stats.calls,
      tris: R.stats.triangles,
      fps: +R.stats.fps.toFixed(1),
    };
  });

async function clickSel(sel, text) {
  const p = await page.evaluate(
    ([s, t]) => {
      const els = [...document.querySelectorAll(s)];
      const el = t ? els.find((e) => e.textContent.trim() === t) : els[0];
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    },
    [sel, text || ''],
  );
  if (!p || p.w < 1 || p.h < 1) throw new Error(`点不到 ${sel} ${text || ''}`);
  await page.mouse.click(p.x, p.y);
  return p;
}

// 渲染位姿 vs 布局位姿 / 物理位姿 的最大偏差（米），以及还停在槽位上的张数
const measure = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const n = R.catalog.recordCount;
    const sp = R.layout.slotPoses;
    const P = R.LAYOUTS[R.layoutIndex].poses;
    const a = new Float32Array(7);
    const b = new Float32Array(7);
    let maxRender = 0;
    let maxPhys = 0;
    let stuck = 0;
    let moved = 0;
    for (let r = 0; r < n; r++) {
      R.records.poseOf(r, a);
      R.physics.poseOf(r, b);
      const k = r * 7;
      for (let i = 0; i < 3; i++) {
        maxRender = Math.max(maxRender, Math.abs(a[i] - P[k + i]));
        maxPhys = Math.max(maxPhys, Math.abs(b[i] - P[k + i]));
      }
      if (Math.hypot(a[0] - sp[k], a[1] - sp[k + 1], a[2] - sp[k + 2]) > 0.01) moved++;
      else stuck++;
    }
    return {
      n,
      maxRenderToLayout: +maxRender.toFixed(5),
      maxPhysToLayout: +maxPhys.toFixed(5),
      stuckAtSlot: stuck,
      movedFromSlot: moved,
      door: +R.doorSwing.angle.value.toFixed(4),
      running: R.intro.running,
      progress: +R.intro.progress.toFixed(3),
    };
  });

// ── 1) 初始状态（有存档 → 继续整理；难度选中 = 存档难度）──
out.steps.push(['初始', await read()]);

// ── 2) 四档难度逐个点：选中态 / 说明文字 / 主次按钮文案 ──
const pick = [];
for (const label of ['地震', '大风', '狂风', '龙卷风']) {
  await clickSel('#diffRow button', label);
  const s = await read();
  pick.push({ label, on: s.on, blurb: s.blurb, primary: s.primary, secondary: s.secondary, picked: s.picked });
}
out.steps.push(['四档难度', pick]);

// ── 3) 选大风 → 真实点击「会开新局的那个按钮」开新局 ──
//    有存档且存档难度正好也是大风时，主按钮是「继续」（不播开场），次按钮「重新开始」才是开新局。
await clickSel('#diffRow button', '大风');
const before = await read();
const startsNew = before.primary.includes('开新局') || before.primary === '进入店铺';
await clickSel(startsNew ? '#startBtn' : '#startRestart');
const s1 = await read();
const m1 = await measure();
out.steps.push([
  '开新局（大风）',
  { clicked: startsNew ? '主按钮' : '次按钮（重新开始）', before: { primary: before.primary, secondary: before.secondary }, after: s1, rightAfterStart: m1 },
]);

// ── 4) 开场期间的守卫：技能 / 演示都放不出去 ──
const guard = await page.evaluate(() => {
  const R = window.__rsr;
  const g0 = R.skills.ghostBusy();
  R.castSkill('ghost');
  const g1 = R.skills.ghostBusy();
  R.startDemo();
  return { introRunning: R.intro.running, ghostBefore: g0, ghostAfterCast: g1, demoRunning: R.demo.running };
});
out.steps.push(['开场期间守卫', guard]);

// ── 5) 采样：门角 / 进度 / 离开槽位的张数；中间截一张图 ──
await sleep(1000);
await page.screenshot({ label: 'v090-a-gale-intro' });
let shots = 0;
for (let i = 0; i < 80; i++) {
  const s = await measure();
  out.samples.push({ t: +(i * 0.4).toFixed(1), running: s.running, progress: s.progress, door: s.door, moved: s.movedFromSlot, stuck: s.stuckAtSlot });
  if (!s.running) break;
  if (i === 6 && shots === 0) {
    shots++;
    await page.screenshot({ label: 'v090-a-gale-intro-late' });
  }
  await sleep(400);
}

// ── 6) 自然播完：门关回 0、HUD 恢复、唱片与布局位姿逐位对齐 ──
const s2 = await read();
const m2 = await measure();
out.steps.push(['自然播完（大风）', { state: s2, measure: m2 }]);

// ── 7) 跳过守卫 + 跳过：换成龙卷风，同一帧里点画布（t = 0 < 0.4 s）不该跳；之后按空格才跳 ──
const guardSkip = await page.evaluate(() => {
  const R = window.__rsr;
  R.startNew('tornado');
  const canvas = document.getElementById('scene');
  const r0 = R.intro.running;
  canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  return { runningAfterBegin: r0, runningAfterEarlyClick: R.intro.running, difficulty: R.difficulty, layoutIndex: R.layoutIndex };
});
await sleep(900);
const mid = await measure();
await page.screenshot({ label: 'v090-a-tornado-intro' });
await page.keyboard.press('Space');
await sleep(200);
const s3 = await read();
const m3 = await measure();
out.steps.push(['跳过（龙卷风）', { guardSkip, mid, after: s3, measure: m3 }]);

// ── 8) 五套布局的散落范围（地震 = 附近；龙卷风 = 满屋）+ 1 号唱片离原槽位多远 ──
out.steps.push([
  '散落范围',
  await page.evaluate(() => {
    const R = window.__rsr;
    const sp = R.layout.slotPoses;
    const n = R.catalog.recordCount;
    return R.LAYOUTS.map((l, i) => {
      const cells = new Set();
      let sum = 0;
      let max = 0;
      for (let r = 0; r < n; r++) {
        const o = r * 7;
        cells.add(`${Math.floor(l.poses[o])},${Math.floor(l.poses[o + 2])}`);
        const d = Math.hypot(l.poses[o] - sp[o], l.poses[o + 1] - sp[o + 1], l.poses[o + 2] - sp[o + 2]);
        sum += d;
        if (d > max) max = d;
      }
      return {
        i,
        id: l.id,
        difficulty: l.difficulty,
        cells1m: cells.size,
        avgFromSlot: +(sum / n).toFixed(2),
        maxFromSlot: +max.toFixed(2),
        record0FromSlot: +Math.hypot(l.poses[0] - sp[0], l.poses[1] - sp[1], l.poses[2] - sp[2]).toFixed(2),
      };
    });
  }),
]);

return out;
