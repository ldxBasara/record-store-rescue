// M9 验收 G：手牌满 10 张后继续按住，提示要节流（PLAN §7 风险 21：提示节流为每秒最多一次）。
// 手段：把 hud.toast 包一层记时间戳（同一个提示文字重复出现时 textContent 不会变，只看文字看不出来），
// 然后对准一摞唱片按住 3.2 秒，数「手牌已满」提示出现了几次、间隔多久。
// run_script 的函数体：page / assert / console 在作用域内。
const out = { problems: [] };

await page.evaluate(() => {
  window.__rsr.restart();
});
await page.waitForTimeout(1200);
await page.evaluate(async () => {
  const R = window.__rsr;
  const t0 = performance.now();
  while (R.physics.activeCount > 0 && performance.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 100));
});

out.fill = await page.evaluate(async () => {
  const R = window.__rsr;
  let n = 0;
  for (let r = 0; r < 3200 && R.hand.size() < 10; r++) {
    if (R.state[r] !== 0) continue;
    if (R.actions.pickGround(r)) {
      n++;
      await new Promise((res) => setTimeout(res, 200));
    }
  }
  return { picked: n, hand: R.hand.size() };
});
if (out.fill.hand !== 10) out.problems.push(`手牌只补到 ${out.fill.hand} 张`);

await page.evaluate(() => {
  const R = window.__rsr;
  const EYE = 1.6;
  const inCollider = (x, z, pad) =>
    R.layout.colliders.some((c) => x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad);
  const inBounds = (x, z, pad) => {
    const b = R.layout.bounds;
    return x > b.minX + pad && x < b.maxX - pad && z > b.minZ + pad && z < b.maxZ - pad;
  };
  window.__t = {
    aimRecord(r) {
      const p = new Float32Array(7);
      R.physics.poseOf(r, p);
      const px = p[0];
      const py = p[1];
      const pz = p[2];
      for (const d of [0.8, 1.0, 1.2, 0.6, 1.4, 1.6]) {
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const ex = px + Math.cos(a) * d;
          const ez = pz + Math.sin(a) * d;
          if (!inBounds(ex, ez, 0.3) || inCollider(ex, ez, 0.3)) continue;
          const dx = px - ex;
          const dy = py - EYE;
          const dz = pz - ez;
          const L = Math.hypot(dx, dy, dz);
          if (L > 2.9) continue;
          const t = R.aim.resolve(ex, EYE, ez, dx / L, dy / L, dz / L, 3.0);
          if (t.kind === 'record' && t.index === r) {
            R.player.setPose(ex, ez, Math.atan2(-dx, -dz), Math.asin(dy / L));
            return { d, i, ex: +ex.toFixed(2), ez: +ez.toFixed(2) };
          }
        }
      }
      return null;
    },
    down() {
      const c = document.getElementById('scene');
      const r = c.getBoundingClientRect();
      c.dispatchEvent(new MouseEvent('mousedown', { button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true }));
    },
    up() {
      window.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true }));
    },
  };
  // 包一层 toast 记时间戳
  const orig = R.hud.toast;
  window.__origToast = orig;
  window.__toasts = [];
  R.hud.toast = function (text) {
    window.__toasts.push({ t: Math.round(performance.now()), text });
    return orig.call(R.hud, text);
  };
});

// 找一摞唱片（叠起来的），对准它按住
out.aim = await page.evaluate(() => {
  const R = window.__rsr;
  const p = new Float32Array(7);
  let best = -1;
  let bestY = -1;
  for (let r = 0; r < 3200; r++) {
    if (R.state[r] !== 0) continue;
    R.physics.poseOf(r, p);
    if (p[1] > bestY) {
      bestY = p[1];
      best = r;
    }
  }
  return { r: best, y: +bestY.toFixed(3), aim: window.__t.aimRecord(best) };
});
await page.waitForTimeout(200);

out.hold = await page.evaluate(async () => {
  const R = window.__rsr;
  const stack0 = R.hand.stack.slice();
  window.__t.down();
  const t0 = performance.now();
  let targetKinds = new Set();
  while (performance.now() - t0 < 3200) {
    await new Promise((r) => requestAnimationFrame(r));
    targetKinds.add(R.aim.target.kind);
  }
  window.__t.up();
  await new Promise((r) => setTimeout(r, 300));
  return {
    hand: R.hand.size(),
    sameStack: JSON.stringify(stack0) === JSON.stringify(R.hand.stack),
    mode: R.actions.mode,
    targetKinds: Array.from(targetKinds),
    toasts: window.__toasts.slice(),
  };
});

// 还原 toast
await page.evaluate(() => {
  const R = window.__rsr;
  if (window.__origToast) R.hud.toast = window.__origToast;
});

const full = out.hold.toasts.filter((x) => x.text.includes('手牌已满'));
out.fullToasts = full;
out.gaps = [];
for (let i = 1; i < full.length; i++) out.gaps.push(full[i].t - full[i - 1].t);
out.toastNow = await page.evaluate(() => {
  const el = document.getElementById('toast');
  return { text: el.textContent, hidden: el.hidden };
});

if (out.hold.hand !== 10 || !out.hold.sameStack) out.problems.push('手牌满 10 张后继续按住，手牌变了');
if (!out.hold.targetKinds.includes('record')) out.problems.push('按住期间准星下没有唱片（测不到节流）');
if (full.length < 2) out.problems.push(`3.2 秒内「手牌已满」提示只出现 ${full.length} 次（应至少 2 次）`);
if (full.length > 5) out.problems.push(`3.2 秒内「手牌已满」提示出现 ${full.length} 次（没有节流）`);
if (out.gaps.length && Math.min(...out.gaps) < 950) out.problems.push(`「手牌已满」提示间隔最短 ${Math.min(...out.gaps)} ms（应 ≥ 1000 ms）`);

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
