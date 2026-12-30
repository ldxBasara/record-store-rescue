// M7 验收 B：触屏按住连续拾取、手牌满提示、按住丢弃按钮连续丢、点手牌栏轮换、右上角暂停、按住摆放只放一张。
// 丢弃按钮 / 手牌栏 / 暂停按钮走真实的鼠标按下与松开（合成 touch 不会产生 pointer 事件，
// 而这几个按钮听的是 pointerdown / pointerup / click；鼠标与手指走的是同一段代码）。
// run_script 的函数体：page / assert / console 在作用域内。
const out = {};

await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  const EYE = 1.6;
  const inCollider = (x, z, pad) =>
    R.layout.colliders.some((c) => x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ - pad);
  const inBounds = (x, z, pad) => {
    const b = R.layout.bounds;
    return x > b.minX + pad && x < b.maxX - pad && z > b.minZ + pad && z < b.maxZ - pad;
  };
  const canvas = document.getElementById('scene');
  const fire = (el, type, x, y, id = 1) => {
    const t = new Touch({ identifier: id, target: el, clientX: x, clientY: y });
    const active = type === 'touchend' || type === 'touchcancel' ? [] : [t];
    const ev = new TouchEvent(type, { touches: active, targetTouches: active, changedTouches: [t], bubbles: true, cancelable: true });
    el.dispatchEvent(ev);
    return ev.defaultPrevented;
  };
  const poseOfAll = () => {
    const n = R.catalog.recordCount;
    const p = new Float32Array(7);
    const xs = new Float32Array(n);
    const ys = new Float32Array(n);
    const zs = new Float32Array(n);
    for (let r = 0; r < n; r++) {
      R.physics.poseOf(r, p);
      xs[r] = p[0];
      ys[r] = p[1];
      zs[r] = p[2];
    }
    return { n, xs, ys, zs };
  };
  /** 在唱片 r 周围找一个站位，让准星正好落在 r 上（解析结果必须是 r 本身） */
  const standFor = (r, xs, ys, zs) => {
    for (const d of [0.6, 0.8, 1.0, 1.2, 0.5, 1.4, 1.6]) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const ex = xs[r] + Math.cos(a) * d;
        const ez = zs[r] + Math.sin(a) * d;
        if (!inBounds(ex, ez, 0.3) || inCollider(ex, ez, 0.3)) continue;
        const dx = xs[r] - ex;
        const dy = ys[r] - EYE;
        const dz = zs[r] - ez;
        const L = Math.hypot(dx, dy, dz);
        if (L > 2.9) continue;
        const t = R.aim.resolve(ex, EYE, ez, dx / L, dy / L, dz / L, 3.0);
        if (t.kind === 'record' && t.index === r) return { d, ex, ez, yaw: Math.atan2(-dx, -dz), pitch: Math.asin(dy / L) };
      }
    }
    return null;
  };
  window.__t7b = {
    fire,
    center() {
      const r = canvas.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    },
    /** 地上最高的一摞（y 最大的那张），连同它周围 0.15 m 内的唱片；把玩家摆到准星正对它 */
    tallestStack() {
      const { n, xs, ys, zs } = poseOfAll();
      let top = 0;
      for (let r = 1; r < n; r++) if (ys[r] > ys[top]) top = r;
      const near = [];
      for (let r = 0; r < n; r++) {
        const dx = xs[r] - xs[top];
        const dz = zs[r] - zs[top];
        if (dx * dx + dz * dz < 0.0225) near.push({ r, y: +ys[r].toFixed(3) });
      }
      near.sort((a, b) => b.y - a.y);
      const stand = standFor(top, xs, ys, zs);
      if (!stand) return null;
      R.player.setPose(stand.ex, stand.ez, stand.yaw, stand.pitch);
      return { top, topY: +ys[top].toFixed(3), near, stand: { d: stand.d, ex: +stand.ex.toFixed(2), ez: +stand.ez.toFixed(2) } };
    },
    /** 准星落在地上唱片 r 上 */
    aimRecord(r) {
      const { xs, ys, zs } = poseOfAll();
      const stand = standFor(r, xs, ys, zs);
      if (!stand) return null;
      R.player.setPose(stand.ex, stand.ez, stand.yaw, stand.pitch);
      return { r, d: stand.d, ex: +stand.ex.toFixed(2), ez: +stand.ez.toFixed(2) };
    },
    /** 找一张还在地上的唱片，把准星对上去 */
    aimAnyGround() {
      const { n, xs, ys, zs } = poseOfAll();
      for (let r = 0; r < n; r++) {
        if (R.state[r] !== 0) continue;
        const stand = standFor(r, xs, ys, zs);
        if (!stand) continue;
        R.player.setPose(stand.ex, stand.ez, stand.yaw, stand.pitch);
        return { r, d: stand.d, ex: +stand.ex.toFixed(2), ez: +stand.ez.toFixed(2) };
      }
      return null;
    },
    /**
     * 把玩家摆到「准星正落在一堆唱片上」的位置（堆里的唱片互相遮挡，只要求解析结果是某一张唱片）。
     * 用来观察单层散落处按住会怎样。
     */
    aimDense() {
      const { n, xs, ys, zs } = poseOfAll();
      const near = (r, rad) => {
        let c = 0;
        const r2 = rad * rad;
        for (let q = 0; q < n; q++) {
          const dx = xs[q] - xs[r];
          const dz = zs[q] - zs[r];
          if (dx * dx + dz * dz < r2) c++;
        }
        return c;
      };
      const cands = [];
      for (let r = 0; r < n; r += 5) cands.push([near(r, 0.3), r]);
      cands.sort((a, b) => b[0] - a[0]);
      let best = null;
      for (const [, r] of cands.slice(0, 40)) {
        for (const d of [0.6, 0.8, 1.0, 1.2, 1.4]) {
          for (let i = 0; i < 16; i++) {
            const a = (i / 16) * Math.PI * 2;
            const ex = xs[r] + Math.cos(a) * d;
            const ez = zs[r] + Math.sin(a) * d;
            if (!inBounds(ex, ez, 0.3) || inCollider(ex, ez, 0.3)) continue;
            const dx = xs[r] - ex;
            const dy = ys[r] - EYE;
            const dz = zs[r] - ez;
            const L = Math.hypot(dx, dy, dz);
            if (L > 2.9) continue;
            const t = R.aim.resolve(ex, EYE, ez, dx / L, dy / L, dz / L, 3.0);
            if (t.kind !== 'record') continue;
            const c = near(t.index, 0.35);
            if (!best || c > best.count) {
              best = { count: c, hit: t.index, d, ex, ez, yaw: Math.atan2(-dx, -dz), pitch: Math.asin(dy / L) };
            }
          }
        }
        if (best && best.count >= 14) break;
      }
      if (!best) return null;
      R.player.setPose(best.ex, best.ez, best.yaw, best.pitch);
      return { count: best.count, hit: best.hit, d: best.d, ex: +best.ex.toFixed(2), ez: +best.ez.toFixed(2) };
    },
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
  };
});

const snap = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const t = R.aim.target;
    return {
      hand: R.hand.size(),
      stack: R.hand.stack.slice(),
      top: R.hand.top(),
      mode: R.actions.mode,
      kind: t.kind,
      index: t.index,
      ok: R.shelf.stats.ok,
      bad: R.shelf.stats.bad,
      paused: R.paused,
      toast: document.getElementById('toast').hidden ? '' : document.getElementById('toast').textContent,
      primary: R.input.state.primary,
      drop: R.input.state.drop,
    };
  });

const holdStart = () =>
  page.evaluate(() => {
    const el = document.getElementById('scene');
    const [cx, cy] = window.__t7b.center();
    window.__t7b.fire(el, 'touchstart', cx, cy, 1);
  });
const holdEnd = () =>
  page.evaluate(() => {
    const el = document.getElementById('scene');
    const [cx, cy] = window.__t7b.center();
    window.__t7b.fire(el, 'touchend', cx, cy, 1);
  });

// —— 1）按住连续拾取：准星对着最高的一摞，按住 1.4 秒 ——
out.stack = await page.evaluate(() => window.__t7b.tallestStack());
await page.waitForTimeout(160);
out.stackTarget = await page.evaluate(() => {
  const t = window.__rsr.aim.target;
  return { kind: t.kind, index: t.index };
});
await holdStart();
await page.waitForTimeout(150);
out.stackEarly = await snap();
await page.waitForTimeout(1250);
out.stackLate = await snap();
await holdEnd();
await page.waitForTimeout(200);
out.stackAfter = await snap();

// —— 2）单层散落处的观察：准星下只有一张时，按住只捡 1 张（触屏拖动 = 转视角，不能边按边扫）——
out.singleLayer = await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  const pose = window.__t7b.aimDense();
  return { pose, hand: R.hand.size() };
});
await page.waitForTimeout(160);
await holdStart();
await page.waitForTimeout(900);
out.singleLayerHeld = await snap();
await holdEnd();
await page.waitForTimeout(150);

// —— 3）手牌满 10 张时继续按住 → 不再拾取，提示「手牌已满」——
out.fill = await page.evaluate(async () => {
  const R = window.__rsr;
  const got = [];
  for (let r = 100; R.hand.size() < 10 && r < 400; r++) {
    if (R.actions.pickGround(r)) got.push(r);
    await new Promise((res) => setTimeout(res, 260)); // 同时在飞的最多 3 张，等一拍再捡下一张
  }
  return { got, hand: R.hand.size() };
});
out.fullAim = await page.evaluate(() => window.__t7b.aimAnyGround());
await page.waitForTimeout(160);
out.fullTarget = await page.evaluate(() => {
  const t = window.__rsr.aim.target;
  return { kind: t.kind, index: t.index };
});
await holdStart();
await page.waitForTimeout(700);
out.fullHeld = await snap();
await holdEnd();
await page.waitForTimeout(150);

// —— 4）按住丢弃按钮连续丢 ——
// 用合成 pointer 事件：真手指 / 真鼠标按下都会产生 pointerdown / pointerup，按钮听的就是这两个事件。
// 不用真鼠标按住的唯一原因是这个内置浏览器页面没有系统焦点（document.hasFocus() === false），
// 真鼠标一按下按钮，25 ms 后窗口就会收到一次 blur，而 blur 里会（正确地）清掉「按住」状态。
const dropBox = await page.evaluate(() => {
  const r = document.getElementById('dropBtn').getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
});
await page.evaluate(() => {
  const b = document.getElementById('dropBtn');
  b.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', button: 0, bubbles: true, cancelable: true, isPrimary: true }));
});
await page.waitForTimeout(120);
out.dropStart = await snap();
await page.waitForTimeout(900);
out.dropBeforeUp = await snap();
await page.evaluate(() => {
  const b = document.getElementById('dropBtn');
  b.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', button: 0, bubbles: true, cancelable: true, isPrimary: true }));
  b.click(); // 浏览器在松手后补发的 click：已经被「上膛」标记收掉，不应再丢一张
});
await page.waitForTimeout(100);
out.dropHeld = await snap(); // 松手后 100 ms
await page.waitForTimeout(400);
out.dropReleased = await snap(); // 再等 400 ms：不应该再丢

// 再补 6 张，验「点一下只丢一张」（真鼠标点一次、脚本 click() 一次）
out.refill = await page.evaluate(async () => {
  const R = window.__rsr;
  const got = [];
  for (const r of [200, 201, 202, 203, 204, 205]) {
    if (R.actions.pickGround(r)) got.push(r);
    await new Promise((res) => setTimeout(res, 260));
  }
  return { got, hand: R.hand.size() };
});
await page.waitForTimeout(400);
const beforeClick = await snap();
await page.mouse.click(dropBox.x, dropBox.y);
await page.waitForTimeout(300);
const afterClick = await snap();
await page.evaluate(() => document.getElementById('dropBtn').click());
await page.waitForTimeout(300);
const afterScriptClick = await snap();
out.singleDrop = {
  before: beforeClick.hand,
  afterMouseClick: afterClick.hand,
  afterScriptClick: afterScriptClick.hand,
  stackAfter: afterScriptClick.stack,
};

// —— 5）点手牌栏轮换：点最左边那格（栈底），它变成栈顶 ——
out.rotate = await page.evaluate(() => {
  const R = window.__rsr;
  const cells = document.querySelectorAll('#handStack canvas');
  const before = R.hand.stack.slice();
  const r = cells[0].getBoundingClientRect();
  return { before, top0: R.hand.top(), x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
});
await page.mouse.click(out.rotate.x, out.rotate.y);
await page.waitForTimeout(200);
out.rotateAfter = await page.evaluate(() => {
  const R = window.__rsr;
  return { stack: R.hand.stack.slice(), top: R.hand.top() };
});

// —— 6）按住摆放：准星对着空槽位、手上有牌 → 按住 1 秒只放 1 张，不会把刚放进去的取回来 ——
out.placeSetup = await page.evaluate(() => {
  const R = window.__rsr;
  const pose = window.__t7b.aimSlot(0);
  return { pose, hand: R.hand.size(), top: R.hand.top(), empty: R.shelf.isEmpty(0) };
});
await page.waitForTimeout(160);
out.placeTarget = await page.evaluate(() => {
  const t = window.__rsr.aim.target;
  return { kind: t.kind, slot: t.slot, ghost: window.__rsr.ghost.mesh.visible };
});
await holdStart();
await page.waitForTimeout(1000);
out.placeHeld = await snap();
out.placeSlot = await page.evaluate(() => {
  const R = window.__rsr;
  return { occupant: R.shelf.occupant[0], state: R.state[R.shelf.occupant[0]] };
});
await holdEnd();
await page.waitForTimeout(200);

// —— 7）右上角暂停按钮：点一下开暂停面板，点「继续」关掉 ——
const pauseBox = await page.evaluate(() => {
  const r = document.getElementById('pauseBtnTouch').getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), hidden: document.getElementById('pauseBtnTouch').hidden };
});
await page.mouse.click(pauseBox.x, pauseBox.y);
await page.waitForTimeout(300);
out.paused = await page.evaluate(() => {
  const R = window.__rsr;
  const p = document.getElementById('pausePanel');
  return { paused: R.paused, panelHidden: p.hidden, qualityRow: !!document.getElementById('qualityRow'), elapsed: document.getElementById('elapsed').textContent };
});
const resumeBox = await page.evaluate(() => {
  const r = document.getElementById('resumeBtn').getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
});
await page.mouse.click(resumeBox.x, resumeBox.y);
await page.waitForTimeout(300);
out.resumed = await page.evaluate(() => {
  const R = window.__rsr;
  return { paused: R.paused, panelHidden: document.getElementById('pausePanel').hidden, locked: R.input.state.locked };
});

// —— 8）收尾：把 state.touch 复位，页面回到干净开局 ——
out.reset = await page.evaluate(() => {
  const R = window.__rsr;
  document.getElementById('scene').dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', bubbles: true }));
  R.restart();
  return { stateTouch: R.input.state.touch, hand: R.hand.size(), ok: R.shelf.stats.ok, bad: R.shelf.stats.bad };
});

out.assert = {
  '按住连续拾取：一次按住把一摞捡光（≥ 3 张）': out.stackLate.hand >= 3 && out.stackEarly.hand < out.stackLate.hand,
  '按住期间模式锁定为拾取、准星下没唱片就停': out.stackLate.mode === 'record' && out.stackLate.kind === 'none' && out.stackAfter.hand === out.stackLate.hand,
  '单层散落处按住捡完准星下的就停（不会一路捡到 10 张）': out.singleLayerHeld.hand < 10 && out.singleLayerHeld.kind === 'none',
  '手牌满 10 张后按住不再拾取并提示': out.fullHeld.hand === 10 && out.fullHeld.toast.includes('手牌已满') && out.fullTarget.kind === 'record',
  '按住丢弃按钮连续丢（1 秒把 10 张丢到 5 张以下）': out.dropStart.hand < 10 && out.dropStart.drop === true && out.dropBeforeUp.hand <= 5 && out.dropBeforeUp.drop === true,
  '松开后停止连丢，松手补发的 click 不再丢一张': out.dropHeld.hand === out.dropBeforeUp.hand && out.dropHeld.drop === false && out.dropReleased.hand === out.dropHeld.hand,
  '点一下只丢一张（真鼠标点一次 + 脚本 click 一次）': out.singleDrop.before - out.singleDrop.afterMouseClick === 1 && out.singleDrop.afterMouseClick - out.singleDrop.afterScriptClick === 1,
  '点手牌栏把那一格换到栈顶': out.rotateAfter.top === out.rotate.before[0] && out.rotateAfter.stack.length === out.rotate.before.length,
  '按住摆放只放 1 张且不取回': out.placeHeld.hand === out.placeSetup.hand - 1 && out.placeSlot.occupant === out.placeSetup.top,
  '右上角暂停按钮能开面板、继续能关': out.paused.paused === true && out.paused.panelHidden === false && out.resumed.paused === false && out.resumed.panelHidden === true,
  '触屏不会锁鼠标': out.resumed.locked === false,
  '收尾复位': out.reset.stateTouch === false && out.reset.hand === 0 && out.reset.ok === 0,
};

return out;
