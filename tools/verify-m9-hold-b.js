// M9 验收 D2：按住连续作业的补测（上一支脚本里「单按一次丢一张」按键按太久，丢了 2 张；这里改成同一帧按下即松开）。
//   A 单次按住不松手、只换准星位置：手牌 0 → 10（PRD「按住…持续捡起，直到手上 10 张」）；
//     满了以后准星下仍有唱片 → 手牌不再变、出现「手牌已满」提示（节流每秒最多一次）；松手即停、模式清掉。
//   B 丢弃键：单按一次丢栈顶一张（连做 3 次，逐次核对）；再按住连续丢完剩下的，核对节拍与顺序。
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

await page.evaluate(() => {
  const R = window.__rsr;
  const EYE = 1.6;
  const inCollider = (x, z, pad) =>
    R.layout.colliders.some((c) => x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad);
  const inBounds = (x, z, pad) => {
    const b = R.layout.bounds;
    return x > b.minX + pad && x < b.maxX - pad && z > b.minZ + pad && z < b.maxZ - pad;
  };
  const center = () => {
    const r = document.getElementById('scene').getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };
  const fire = (type, target) => {
    const [x, y] = center();
    target.dispatchEvent(new MouseEvent(type, { button: 0, clientX: x, clientY: y, bubbles: true }));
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
      fire('mousedown', document.getElementById('scene'));
    },
    up() {
      fire('mouseup', window);
    },
    /** 同一帧里按下再松开 = 一次「单按」 */
    tapKey(code) {
      window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
    },
    key(code, down) {
      window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }));
    },
  };
});

// ───────── A 单次按住：换准星位置一直捡到 10 张 ─────────
out.candidates = await page.evaluate(() => {
  const R = window.__rsr;
  const p = new Float32Array(7);
  const list = [];
  for (let r = 0; r < 3200; r++) {
    R.physics.poseOf(r, p);
    list.push([r, p[1]]);
  }
  list.sort((a, b) => b[1] - a[1]);
  return list.slice(0, 24).map(([r, y]) => ({ r, y: +y.toFixed(3) }));
});

const firstAim = await page.evaluate((r) => window.__t.aimRecord(r), out.candidates[0].r);
await page.waitForTimeout(150);
out.press = await page.evaluate(() => {
  const R = window.__rsr;
  const t = R.aim.target;
  window.__t.down();
  return { kind: t.kind, index: t.index, hand: R.hand.size() };
});

out.steps = [];
for (const c of out.candidates) {
  const st = await page.evaluate((r) => {
    const R = window.__rsr;
    if (R.hand.size() >= 10 || R.hand.has(r)) return { skipped: true, hand: R.hand.size() };
    const aim = window.__t.aimRecord(r);
    return { aim, hand: R.hand.size() };
  }, c.r);
  if (st.skipped) continue;
  await page.waitForTimeout(450);
  const after = await page.evaluate(() => {
    const R = window.__rsr;
    return { hand: R.hand.size(), mode: R.actions.mode, target: R.aim.target.kind };
  });
  out.steps.push({ r: c.r, aim: st.aim, handBefore: st.hand, ...after });
  if (after.hand >= 10) break;
}

out.atFull = await page.evaluate(() => {
  const R = window.__rsr;
  return { hand: R.hand.size(), stack: R.hand.stack.slice(), mode: R.actions.mode, inHandStates: Array.from(R.state).filter((v) => v === 1).length };
});
if (out.atFull.hand !== 10) out.problems.push(`单次按住只捡到 ${out.atFull.hand} 张`);
if (out.steps.some((s) => s.mode !== 'record')) out.problems.push('按住期间模式不是 record');

// 满了以后：把准星对到另一摞唱片上继续按住 1.5 s —— 不应再增长，应出现「手牌已满」提示（节流每秒最多一次）
out.fullTarget = await page.evaluate(() => {
  const R = window.__rsr;
  const p = new Float32Array(7);
  for (let r = 0; r < 3200; r++) {
    if (R.state[r] !== 0) continue;
    R.physics.poseOf(r, p);
    if (p[1] < 0.05) continue;
    const aim = window.__t.aimRecord(r);
    if (aim) return { r, aim, y: +p[1].toFixed(3) };
  }
  return null;
});
out.fullHold = await page.evaluate(async () => {
  const R = window.__rsr;
  const stack0 = R.hand.stack.slice();
  const toast = document.getElementById('toast');
  const seen = [];
  let lastText = toast.textContent;
  const t0 = performance.now();
  while (performance.now() - t0 < 1500) {
    await new Promise((r) => requestAnimationFrame(r));
    const txt = toast.textContent;
    if (txt !== lastText) {
      seen.push({ t: Math.round(performance.now() - t0), text: txt });
      lastText = txt;
    }
  }
  return {
    hand: R.hand.size(),
    sameStack: JSON.stringify(stack0) === JSON.stringify(R.hand.stack),
    inHandStates: Array.from(R.state).filter((v) => v === 1).length,
    target: R.aim.target.kind,
    mode: R.actions.mode,
    toasts: seen,
    toastNow: toast.textContent,
    toastHidden: toast.hidden,
  };
});
const fullToasts = out.fullHold.toasts.filter((x) => x.text.includes('手牌已满'));
if (out.fullHold.hand !== 10 || !out.fullHold.sameStack) out.problems.push('手牌满 10 张后继续按住仍在变化');
if (fullToasts.length < 1) out.problems.push('手牌满 10 张后继续按住没有出现「手牌已满」提示');
if (fullToasts.length > 2) out.problems.push(`「手牌已满」提示没有节流：1.5 秒内出现 ${fullToasts.length} 次`);

await page.evaluate(() => window.__t.up());
await page.waitForTimeout(400);
out.afterUp = await page.evaluate(() => {
  const R = window.__rsr;
  return { hand: R.hand.size(), mode: R.actions.mode, sameStack: R.hand.size() === 10 };
});
if (out.afterUp.mode !== null) out.problems.push('松手后模式没有清掉');
if (out.afterUp.hand !== 10) out.problems.push('松手后手牌变了');

// ───────── B 丢弃：单按 3 次 + 按住连续丢完 ─────────
out.stackAtDrop = await page.evaluate(() => window.__rsr.hand.stack.slice());
out.singles = [];
for (let i = 0; i < 3; i++) {
  const before = await page.evaluate(() => ({ top: window.__rsr.hand.top(), size: window.__rsr.hand.size(), stack: window.__rsr.hand.stack.slice() }));
  await page.evaluate(() => window.__t.tapKey('KeyG'));
  await page.waitForTimeout(500);
  const after = await page.evaluate((r) => {
    const R = window.__rsr;
    return { size: R.hand.size(), top: R.hand.top(), inHand: R.hand.has(r), state: R.state[r], active: R.physics.activeCount };
  }, before.top);
  out.singles.push({ expected: before.top, beforeSize: before.size, after });
  if (after.inHand || after.state !== 0) out.problems.push(`第 ${i + 1} 次单按丢的不是栈顶 #${before.top}`);
  if (after.size !== before.size - 1) out.problems.push(`第 ${i + 1} 次单按手牌 ${before.size} → ${after.size}（应减 1）`);
}

out.hold = await page.evaluate(async () => {
  const R = window.__rsr;
  const stack = R.hand.stack.slice();
  window.__t.key('KeyG', true);
  const t0 = performance.now();
  const marks = [{ t: 0, size: R.hand.size() }];
  let last = R.hand.size();
  while (performance.now() - t0 < 2500 && R.hand.size() > 0) {
    await new Promise((r) => requestAnimationFrame(r));
    if (R.hand.size() !== last) {
      marks.push({ t: Math.round(performance.now() - t0), size: R.hand.size() });
      last = R.hand.size();
    }
  }
  window.__t.key('KeyG', false);
  await new Promise((r) => setTimeout(r, 400));
  return { stack, marks, hand: R.hand.size() };
});
out.holdIntervals = [];
for (let i = 2; i < out.hold.marks.length; i++) out.holdIntervals.push(out.hold.marks[i].t - out.hold.marks[i - 1].t);
if (out.hold.hand !== 0) out.problems.push(`按住 G 之后手牌还剩 ${out.hold.hand}`);
if (!out.holdIntervals.length) out.problems.push('按住 G 没有连续丢出第 2 张以后');
if (out.holdIntervals.length && (Math.min(...out.holdIntervals) < 100 || Math.max(...out.holdIntervals) > 160)) {
  out.problems.push(`连续丢弃节拍偏离 0.12 s：${JSON.stringify(out.holdIntervals)}`);
}
out.dropOrder = [...out.singles.map((x) => x.expected), ...out.hold.stack.slice().reverse()];
out.dropOrderExpect = out.stackAtDrop.slice().reverse();
if (JSON.stringify(out.dropOrder) !== JSON.stringify(out.dropOrderExpect)) {
  out.problems.push(`丢弃顺序不是栈顶优先：期望 ${out.dropOrderExpect} 实际 ${out.dropOrder}`);
}
out.dropped = await page.evaluate((list) => {
  const R = window.__rsr;
  return list.map((r) => ({ r, state: R.state[r], inHand: R.hand.has(r) }));
}, out.dropOrder);
if (out.dropped.some((x) => x.state !== 0 || x.inHand)) out.problems.push('丢出去的唱片状态不是「地面」');

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
