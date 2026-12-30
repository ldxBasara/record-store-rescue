// M9 验收 D：按住连续作业（鼠标）——PRD §12 三条硬线 + PLAN §8 的脚本化验收：
//   A 按住连续拾取：手牌 0 → 10，满了继续按住不再增长；松手即停；节拍 0.12 s；
//   B 按住连续摆放：按下瞬间锁定 slot 模式，横扫 4 个相邻空槽位依次摆入；回头扫过已占用槽位不捡回来；
//   C 丢弃键：每按一次丢栈顶一张（从上往下），按住连续丢；落地顺序 = 栈顶优先。
// 鼠标用合成 MouseEvent 驱动同一套监听（内置浏览器页面没有系统焦点，真鼠标按住会被 blur 清掉），
// 键盘用合成 KeyboardEvent（keydown / keyup，code 走 e.code）。
// run_script 的函数体：page / assert / console 在作用域内。
const out = { problems: [], holds: [] };

await page.evaluate(() => {
  window.__rsr.restart();
});
await page.waitForTimeout(1200);
await page.evaluate(async () => {
  const R = window.__rsr;
  const t0 = performance.now();
  while (R.physics.activeCount > 0 && performance.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 100));
});

// —— 助手 ——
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
    aimSlot(s) {
      const p = R.layout.slotPoses;
      const px = p[s * 7];
      const py = p[s * 7 + 1];
      const pz = p[s * 7 + 2];
      const f = R.layout.faces[R.layout.slotFace[s]];
      for (const d of [1.2, 0.9, 0.7, 1.5, 1.8, 0.55]) {
        const ex = px + f.n[0] * d;
        const ez = pz + f.n[2] * d;
        if (!inBounds(ex, ez, 0.3) || inCollider(ex, ez, 0.3)) continue;
        const dx = px - ex;
        const dy = py - EYE;
        const dz = pz - ez;
        const L = Math.hypot(dx, dy, dz);
        const t = R.aim.resolve(ex, EYE, ez, dx / L, dy / L, dz / L, 3.0);
        if (t.kind === 'slot' && t.slot === s) {
          R.player.setPose(ex, ez, Math.atan2(-dx, -dz), Math.asin(dy / L));
          return { d, ex: +ex.toFixed(2), ez: +ez.toFixed(2) };
        }
      }
      return null;
    },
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
    key(code, down) {
      window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }));
    },
  };
});

// ───────── A 按住连续拾取 ─────────
out.candidates = await page.evaluate(() => {
  const R = window.__rsr;
  const p = new Float32Array(7);
  const list = [];
  for (let r = 0; r < 3200; r++) {
    R.physics.poseOf(r, p);
    list.push([r, p[1]]);
  }
  list.sort((a, b) => b[1] - a[1]);
  return list.slice(0, 12).map(([r, y]) => ({ r, y: +y.toFixed(3) }));
});

for (const c of out.candidates) {
  const handNow = await page.evaluate(() => window.__rsr.hand.size());
  if (handNow >= 10) break;
  const aim = await page.evaluate((r) => window.__t.aimRecord(r), c.r);
  if (!aim) continue;
  await page.waitForTimeout(140);
  const res = await page.evaluate(async () => {
    const R = window.__rsr;
    window.__t.down();
    const t0 = performance.now();
    const marks = [{ t: 0, size: R.hand.size() }];
    let last = R.hand.size();
    let stalled = false;
    while (performance.now() - t0 < 3500) {
      await new Promise((r) => requestAnimationFrame(r));
      const now = performance.now() - t0;
      const s = R.hand.size();
      if (s !== last) {
        marks.push({ t: Math.round(now), size: s });
        last = s;
      }
      if (s >= 10) break;
      const lastT = marks[marks.length - 1].t;
      if (now - lastT > 450) {
        stalled = true; // 这一摞捡完了 / 准星下没唱片了
        break;
      }
    }
    return { marks, stalled, mode: R.actions.mode, hand: R.hand.size(), target: R.aim.target.kind };
  });
  const hold = { r: c.r, aim, ...res };
  if (res.hand >= 10) {
    // 满了继续按住 1.2 s：不应再增长，且给出「手牌已满」提示（每秒最多一次）
    hold.full = await page.evaluate(async () => {
      const R = window.__rsr;
      const before = R.hand.stack.slice();
      const toast0 = document.getElementById('toast').textContent;
      const t0 = performance.now();
      let toastSeen = 0;
      while (performance.now() - t0 < 1200) {
        await new Promise((r) => requestAnimationFrame(r));
        if (document.getElementById('toast').textContent.includes('手牌已满')) toastSeen++;
      }
      return {
        hand: R.hand.size(),
        sameStack: JSON.stringify(before) === JSON.stringify(R.hand.stack),
        inHandStates: Array.from(R.state).filter((v) => v === 1).length,
        toast: document.getElementById('toast').textContent,
        toast0,
        toastFrames: toastSeen,
        mode: R.actions.mode,
      };
    });
  }
  await page.evaluate(() => window.__t.up());
  await page.waitForTimeout(300);
  hold.afterUp = await page.evaluate(() => {
    const R = window.__rsr;
    return { hand: R.hand.size(), mode: R.actions.mode };
  });
  out.holds.push(hold);
}

out.pickSummary = await page.evaluate(() => {
  const R = window.__rsr;
  return { hand: R.hand.size(), stack: R.hand.stack.slice(), inHandStates: Array.from(R.state).filter((v) => v === 1).length };
});
// 节拍：取「一次按住里连捡 ≥ 3 张」的那几段，算相邻两次的间隔
const intervals = [];
for (const h of out.holds) {
  for (let i = 2; i < h.marks.length; i++) intervals.push(h.marks[i].t - h.marks[i - 1].t);
}
out.pickIntervals = intervals.length
  ? { n: intervals.length, min: Math.min(...intervals), max: Math.max(...intervals), avg: +(intervals.reduce((a, b) => a + b, 0) / intervals.length).toFixed(1) }
  : null;
if (out.pickSummary.hand !== 10) out.problems.push(`按住拾取后手牌 ${out.pickSummary.hand} ≠ 10`);
if (out.pickSummary.inHandStates !== out.pickSummary.hand) out.problems.push('手牌数与「状态 = 手牌」的唱片数不一致');
const fullHold = out.holds.find((h) => h.full);
if (!fullHold) out.problems.push('没有一次按住能捡到 10 张');
else {
  if (fullHold.full.hand !== 10 || !fullHold.full.sameStack) out.problems.push('手牌满 10 张后继续按住仍在变化');
  if (fullHold.afterUp.mode !== null) out.problems.push('松手后模式没有清掉');
}
if (out.pickIntervals && (out.pickIntervals.min < 100 || out.pickIntervals.max > 160)) out.problems.push(`拾取节拍偏离 0.12 s：${JSON.stringify(out.pickIntervals)}`);

// ───────── B 按住连续摆放 + 横扫不误捡 ─────────
out.row = await page.evaluate(() => {
  const R = window.__rsr;
  const P = R.layout.slotPoses;
  const byFace = new Map();
  for (let s = 0; s < 3200; s++) {
    const f = R.layout.slotFace[s];
    if (!byFace.has(f)) byFace.set(f, []);
    byFace.get(f).push(s);
  }
  for (const [f, list] of byFace) {
    const n = R.layout.faces[f].n;
    const tx = -n[2];
    const tz = n[0];
    const rows = new Map();
    for (const s of list) {
      const y = Math.round(P[s * 7 + 1] * 1000);
      if (!rows.has(y)) rows.set(y, []);
      rows.get(y).push({ s, u: P[s * 7] * tx + P[s * 7 + 2] * tz });
    }
    for (const [y, arr] of rows) {
      arr.sort((a, b) => a.u - b.u);
      for (let i = 0; i + 3 < arr.length; i++) {
        const d1 = arr[i + 1].u - arr[i].u;
        const d2 = arr[i + 2].u - arr[i + 1].u;
        const d3 = arr[i + 3].u - arr[i + 2].u;
        if (Math.abs(d1 - d2) < 0.002 && Math.abs(d2 - d3) < 0.002 && d1 > 0.05 && d1 < 0.4) {
          const slots = [arr[i].s, arr[i + 1].s, arr[i + 2].s, arr[i + 3].s];
          if (slots.every((s) => R.shelf.isEmpty(s))) return { face: f, y, pitch: +d1.toFixed(3), slots };
        }
      }
    }
  }
  return null;
});

out.stackBeforePlace = await page.evaluate(() => window.__rsr.hand.stack.slice());
out.sweep = [];
out.backSweep = [];
if (out.row) {
  await page.evaluate((s) => window.__t.aimSlot(s), out.row.slots[0]);
  await page.waitForTimeout(160);
  out.pressTarget = await page.evaluate(() => {
    const R = window.__rsr;
    const t = R.aim.target;
    return { kind: t.kind, slot: t.slot, empty: t.kind === 'slot' ? R.shelf.isEmpty(t.slot) : null, handTop: R.hand.top() };
  });
  await page.evaluate(() => window.__t.down());
  for (const s of out.row.slots) {
    const aim = await page.evaluate((x) => window.__t.aimSlot(x), s);
    await page.waitForTimeout(450);
    out.sweep.push(
      await page.evaluate(
        (arg) => {
          const R = window.__rsr;
          const t = R.aim.target;
          return { slot: arg.s, aim: arg.aim, targetSlot: t.slot, occupant: R.shelf.occupant[arg.s], hand: R.hand.size(), top: R.hand.top(), mode: R.actions.mode };
        },
        { s, aim },
      ),
    );
  }
  for (const s of out.row.slots.slice().reverse()) {
    await page.evaluate((x) => window.__t.aimSlot(x), s);
    await page.waitForTimeout(380);
    out.backSweep.push(
      await page.evaluate((x) => {
        const R = window.__rsr;
        const t = R.aim.target;
        const occ = R.shelf.occupant[x];
        return { slot: x, targetSlot: t.slot, occupant: occ, stillOnShelf: occ >= 0 && R.state[occ] >= 2, inHand: occ >= 0 ? R.hand.has(occ) : false, hand: R.hand.size(), mode: R.actions.mode };
      }, s),
    );
  }
  await page.evaluate(() => window.__t.up());
  await page.waitForTimeout(250);
  out.afterSweep = await page.evaluate((slots) => {
    const R = window.__rsr;
    return { hand: R.hand.size(), stack: R.hand.stack.slice(), mode: R.actions.mode, occupants: slots.map((s) => R.shelf.occupant[s]), ok: R.shelf.stats.ok, bad: R.shelf.stats.bad };
  }, out.row.slots);

  const top4 = out.stackBeforePlace.slice(-4).reverse(); // 栈顶优先
  out.sweepExpect = top4;
  const got = out.sweep.map((x) => x.occupant);
  if (JSON.stringify(got) !== JSON.stringify(top4)) out.problems.push(`横扫摆入顺序不对：期望 ${top4} 实际 ${got}`);
  if (out.sweep.some((x) => x.mode !== 'slot')) out.problems.push('横扫期间模式不是 slot');
  if (out.backSweep.some((x) => x.mode !== 'slot')) out.problems.push('回头扫过已占用槽位时模式变了');
  if (out.backSweep.some((x) => x.inHand || !x.stillOnShelf)) out.problems.push('回头扫过已占用槽位时把唱片捡回来了');
  if (out.afterSweep.hand !== out.stackBeforePlace.length - 4) out.problems.push(`摆完 4 张后手牌 ${out.afterSweep.hand}，应为 ${out.stackBeforePlace.length - 4}`);
} else {
  out.problems.push('没找到同一面同一层相邻的 4 个空槽位');
}

// ───────── C 丢弃顺序 ─────────
out.dropSingles = [];
for (let i = 0; i < 3; i++) {
  const before = await page.evaluate(() => ({ top: window.__rsr.hand.top(), size: window.__rsr.hand.size() }));
  await page.evaluate(() => window.__t.key('KeyG', true));
  await page.waitForTimeout(60);
  await page.evaluate(() => window.__t.key('KeyG', false));
  await page.waitForTimeout(450);
  const after = await page.evaluate((r) => {
    const R = window.__rsr;
    return { size: R.hand.size(), top: R.hand.top(), inHand: R.hand.has(r), state: R.state[r], active: R.physics.activeCount };
  }, before.top);
  out.dropSingles.push({ expected: before.top, beforeSize: before.size, after });
  if (after.inHand || after.state !== 0) out.problems.push(`第 ${i + 1} 次按 G 丢的不是栈顶 #${before.top}`);
  if (after.size !== before.size - 1) out.problems.push(`第 ${i + 1} 次按 G 手牌没有减 1`);
}

out.dropHold = await page.evaluate(async () => {
  const R = window.__rsr;
  const stack = R.hand.stack.slice();
  window.__t.key('KeyG', true);
  const t0 = performance.now();
  const marks = [{ t: 0, size: R.hand.size() }];
  let last = R.hand.size();
  while (performance.now() - t0 < 2000 && R.hand.size() > 0) {
    await new Promise((r) => requestAnimationFrame(r));
    if (R.hand.size() !== last) {
      marks.push({ t: Math.round(performance.now() - t0), size: R.hand.size() });
      last = R.hand.size();
    }
  }
  window.__t.key('KeyG', false);
  await new Promise((r) => setTimeout(r, 300));
  return { stack, marks, hand: R.hand.size(), mode: R.actions.mode };
});
out.dropHoldIntervals = [];
for (let i = 2; i < out.dropHold.marks.length; i++) out.dropHoldIntervals.push(out.dropHold.marks[i].t - out.dropHold.marks[i - 1].t);
if (out.dropHold.hand !== 0) out.problems.push(`按住 G 之后手牌还剩 ${out.dropHold.hand}`);
if (out.dropHoldIntervals.length && (Math.min(...out.dropHoldIntervals) < 100 || Math.max(...out.dropHoldIntervals) > 160)) {
  out.problems.push(`连续丢弃节拍偏离 0.12 s：${JSON.stringify(out.dropHoldIntervals)}`);
}
out.dropOrder = {
  singles: out.dropSingles.map((x) => x.expected),
  held: out.dropHold.stack.slice().reverse(),
  expected: [...out.dropSingles.map((x) => x.expected), ...out.dropHold.stack.slice().reverse()],
};
out.droppedStates = await page.evaluate((list) => {
  const R = window.__rsr;
  return list.map((r) => ({ r, state: R.state[r], inHand: R.hand.has(r) }));
}, out.dropOrder.expected);
if (out.droppedStates.some((x) => x.state !== 0 || x.inHand)) out.problems.push('丢出去的唱片状态不是「地面」');

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
