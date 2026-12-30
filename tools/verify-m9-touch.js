// M9 验收 E：触屏可完成全部操作（PRD §12「触屏可完成全部操作」）——在最终产物上重跑一遍。
// 内置浏览器没有真触摸屏：全部用合成 Touch / TouchEvent 驱动画布与摇杆，HUD 按钮用合成 PointerEvent / click
// 驱动同一套监听（合成 touch 不产生 pointer 事件，所以按钮的 pointer 路径要单独派发）。
// 覆盖：出现条件、摇杆行走、拖动转视角、单击拾取、按住连续拾取、按住摆放、丢弃按钮（按住连续丢 / 单击丢一张）、
//       点手牌栏轮换。技能 / 暂停面板 / 存档 / 演示 / 画质在 verify-m9-touch-b.js。
// run_script 的函数体：page / assert / console 在作用域内。
const out = { problems: [] };

await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  try {
    localStorage.removeItem('rsr-quality');
  } catch {
    /* 存不了就算了 */
  }
  R.applyQuality('high', false);
  const EYE = 1.6;
  const inCollider = (x, z, pad) =>
    R.layout.colliders.some((c) => x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad);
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
  window.__t9 = {
    fire,
    center() {
      const r = canvas.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    },
    freePose() {
      const b = R.layout.bounds;
      for (let x = b.minX + 1; x < b.maxX - 1; x += 0.5) {
        for (let z = b.minZ + 1; z < b.maxZ - 1; z += 0.5) {
          if (inCollider(x, z, 0.4)) continue;
          for (let k = 0; k < 16; k++) {
            const yaw = (k / 16) * Math.PI * 2;
            const fx = -Math.sin(yaw);
            const fz = -Math.cos(yaw);
            let ok = true;
            for (let d = 0.25; d <= 6.5; d += 0.25) {
              if (!inBounds(x + fx * d, z + fz * d, 0.4) || inCollider(x + fx * d, z + fz * d, 0.4)) {
                ok = false;
                break;
              }
            }
            if (!ok) continue;
            R.player.setPose(x, z, yaw, 0);
            return { x: +x.toFixed(2), z: +z.toFixed(2), yaw: +yaw.toFixed(3) };
          }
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
    /** 叠得最高的一批唱片（按住能连捡的那几摞） */
    stacks(n) {
      const p = new Float32Array(7);
      const list = [];
      for (let r = 0; r < 3200; r++) {
        if (R.state[r] !== 0) continue;
        R.physics.poseOf(r, p);
        list.push([r, p[1]]);
      }
      list.sort((a, b) => b[1] - a[1]);
      return list.slice(0, n).map(([r, y]) => ({ r, y: +y.toFixed(3) }));
    },
  };
});
await page.waitForTimeout(1200);
await page.evaluate(async () => {
  const R = window.__rsr;
  const t0 = performance.now();
  while (R.physics.activeCount > 0 && performance.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 100));
});

// —— 0）第一次触屏之前：摇杆与右上角暂停都隐藏 ——
out.before = await page.evaluate(() => {
  const R = window.__rsr;
  return {
    stickHidden: document.getElementById('stick').hidden,
    pauseHidden: document.getElementById('pauseBtnTouch').hidden,
    bodyTouch: document.body.classList.contains('touch'),
    touchMode: R.touchMode,
    stateTouch: R.input.state.touch,
    quality: R.quality,
    hand: R.hand.size(),
  };
});
if (!(out.before.stickHidden && out.before.pauseHidden && !out.before.bodyTouch && !out.before.touchMode && !out.before.stateTouch)) {
  out.problems.push('第一次触屏之前摇杆 / 暂停按钮 / 触屏状态不是全隐藏');
}

// —— 1）第一次 touchstart：阻止默认行为、摇杆与暂停出现；按下**不**作业，松手才算轻点 ——
out.firstTouchAim = await page.evaluate(() => window.__t9.aimRecord(0));
await page.waitForTimeout(200);
out.firstTouch = await page.evaluate(() => {
  const R = window.__rsr;
  const el = document.getElementById('scene');
  const [cx, cy] = window.__t9.center();
  const prevented = window.__t9.fire(el, 'touchstart', cx, cy, 1);
  const res = {
    prevented,
    touchMode: R.touchMode,
    stickHidden: document.getElementById('stick').hidden,
    pauseHidden: document.getElementById('pauseBtnTouch').hidden,
    bodyTouch: document.body.classList.contains('touch'),
    stateTouch: R.input.state.touch,
    primary: R.input.state.primary,
    primaryPressed: R.input.state.primaryPressed,
    handDuring: R.hand.size(),
  };
  const preventedEnd = window.__t9.fire(el, 'touchend', cx, cy, 1);
  res.preventedEnd = preventedEnd;
  res.primaryAfterEnd = R.input.state.primary;
  res.released = R.input.state.primaryReleased;
  return res;
});
await page.waitForTimeout(500);
out.firstTouchAfter = await page.evaluate(() => {
  const R = window.__rsr;
  return { hand: R.hand.size(), top: R.hand.top(), state0: R.state[0], mode: R.actions.mode };
});
if (!(out.firstTouch.prevented && out.firstTouch.preventedEnd)) out.problems.push('触屏按下没有阻止默认行为');
if (!(out.firstTouch.touchMode && !out.firstTouch.stickHidden && !out.firstTouch.pauseHidden && out.firstTouch.bodyTouch)) out.problems.push('第一次触屏后摇杆 / 暂停按钮没有出现');
if (out.firstTouch.primary || out.firstTouch.primaryPressed) out.problems.push('触屏按下不应该立刻进入作业（按下先不作业）');
if (!(out.firstTouchAfter.hand === 1 && out.firstTouchAfter.top === 0 && out.firstTouchAfter.mode === null)) out.problems.push('触屏轻点（松手）没有执行一次作业');

// —— 2）摇杆：半程慢走、外圈加速、松手停住 ——
out.freePose = await page.evaluate(() => window.__t9.freePose());
const stickGeom = await page.evaluate(() => {
  const r = document.getElementById('stick').getBoundingClientRect();
  return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height, travel: r.width / 2 - 54 / 2 - 6 };
});
out.stickGeom = stickGeom;
const measure = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const s = R.player.state;
    return { x: s.x, z: s.z, t: performance.now(), moveX: R.input.state.moveX, moveZ: R.input.state.moveZ, sprint: R.input.state.sprint };
  });
const speed = (a, b) => +((Math.hypot(b.x - a.x, b.z - a.z) / (b.t - a.t)) * 1000).toFixed(2);

await page.evaluate((g) => {
  const el = document.getElementById('stick');
  window.__t9.fire(el, 'touchstart', g.cx, g.cy, 5);
  window.__t9.fire(el, 'touchmove', g.cx, g.cy - g.travel * 0.5, 5);
}, stickGeom);
await page.waitForTimeout(120);
const h0 = await measure();
await page.waitForTimeout(700);
const h1 = await measure();
out.halfSpeed = { mps: speed(h0, h1), expected: 1.5 };
await page.evaluate((g) => {
  window.__t9.fire(document.getElementById('stick'), 'touchmove', g.cx, g.cy - g.travel, 5);
}, stickGeom);
await page.waitForTimeout(120);
const f0 = await measure();
await page.waitForTimeout(600);
const f1 = await measure();
out.fullSpeed = { mps: speed(f0, f1), expected: 5.5, sprint: f1.sprint };
await page.evaluate((g) => {
  window.__t9.fire(document.getElementById('stick'), 'touchend', g.cx, g.cy - g.travel, 5);
}, stickGeom);
await page.waitForTimeout(120);
const r0 = await measure();
await page.waitForTimeout(400);
const r1 = await measure();
out.stopped = { mps: speed(r0, r1), moveZ: r1.moveZ, sprint: r1.sprint };
if (Math.abs(out.halfSpeed.mps - 1.5) > 0.2) out.problems.push(`摇杆半程速度 ${out.halfSpeed.mps} ≠ 1.5 m/s`);
if (Math.abs(out.fullSpeed.mps - 5.5) > 0.6 || out.fullSpeed.sprint !== true) out.problems.push(`摇杆外圈 ${out.fullSpeed.mps} m/s / sprint ${out.fullSpeed.sprint}`);
if (out.stopped.mps !== 0 || out.stopped.moveZ !== 0 || out.stopped.sprint) out.problems.push('摇杆松手后没有停住');

// —— 3）拖动转视角：超过 6 px 这次触摸只转视角，从头到尾不作业 ——
out.dragSetup = await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  const pose = window.__t9.aimRecord(0);
  return { pose, hand: R.hand.size(), yaw: R.player.state.yaw, pitch: R.player.state.pitch };
});
await page.waitForTimeout(300);
out.dragTarget = await page.evaluate(() => {
  const t = window.__rsr.aim.target;
  return { kind: t.kind, index: t.index };
});
out.drag = await page.evaluate(() => {
  const R = window.__rsr;
  const el = document.getElementById('scene');
  const [cx, cy] = window.__t9.center();
  window.__t9.fire(el, 'touchstart', cx, cy, 1);
  const afterDown = { primary: R.input.state.primary, pressed: R.input.state.primaryPressed };
  window.__t9.fire(el, 'touchmove', cx + 10, cy, 1);
  const afterCross = { primary: R.input.state.primary, cancelled: R.input.state.primaryCancelled, lookDX: R.input.state.lookDX };
  window.__t9.fire(el, 'touchmove', cx + 60, cy + 20, 1);
  const afterMove = { lookDX: R.input.state.lookDX, lookDY: R.input.state.lookDY };
  window.__t9.fire(el, 'touchend', cx + 60, cy + 20, 1);
  return { afterDown, afterCross, afterMove, handDuring: R.hand.size(), mode: R.actions.mode };
});
await page.waitForTimeout(500);
out.dragAfter = await page.evaluate((arg) => {
  const R = window.__rsr;
  return {
    dYaw: +(R.player.state.yaw - arg.yaw).toFixed(4),
    dPitch: +(R.player.state.pitch - arg.pitch).toFixed(4),
    hand: R.hand.size(),
    state0: R.state[arg.index],
  };
}, { yaw: out.dragSetup.yaw, pitch: out.dragSetup.pitch, index: out.dragTarget.index });
if (out.dragTarget.kind !== 'record') out.problems.push('拖动用例：准星没对着唱片，这条用例没意义');
if (out.drag.afterDown.primary || out.drag.afterDown.pressed) out.problems.push('拖动用例：按下就进入了作业');
if (!(out.dragAfter.hand === 0 && out.dragAfter.state0 === 0)) {
  out.problems.push(`拖动转视角时误捡了唱片（手牌 ${out.dragAfter.hand}，唱片状态 ${out.dragAfter.state0}）`);
}
if (Math.abs(out.dragAfter.dYaw + 50 * 0.0022) > 0.002 || Math.abs(out.dragAfter.dPitch + 20 * 0.0022) > 0.002) {
  out.problems.push(`拖动后的视角变化不对：dYaw ${out.dragAfter.dYaw} dPitch ${out.dragAfter.dPitch}`);
}

// —— 4）单击拾取 ——
out.tap = await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  const pose = window.__t9.aimRecord(0);
  return { pose, hand: R.hand.size() };
});
await page.waitForTimeout(180);
out.tapFire = await page.evaluate(() => {
  const R = window.__rsr;
  const el = document.getElementById('scene');
  const [cx, cy] = window.__t9.center();
  const t = R.aim.target;
  window.__t9.fire(el, 'touchstart', cx, cy, 1);
  window.__t9.fire(el, 'touchend', cx, cy, 1);
  return { kind: t.kind, index: t.index, handRightAfter: R.hand.size() };
});
await page.waitForTimeout(500);
out.tapAfter = await page.evaluate(() => {
  const R = window.__rsr;
  const meta = document.getElementById('handMeta');
  return { hand: R.hand.size(), top: R.hand.top(), state0: R.state[0], handMetaHidden: meta.hidden, handMetaText: meta.textContent };
});
if (!(out.tapAfter.hand === 1 && out.tapAfter.top === 0 && out.tapAfter.state0 === 1)) out.problems.push('触屏单击没有捡起唱片');
if (out.tapAfter.handMetaHidden || out.tapAfter.handMetaText.split(' · ').length !== 3) out.problems.push('手牌详情行没有显示「专辑 · 作者 · 类型」');

// —— 5）按住连续拾取：对准一摞，按住 1.5 s ——
out.holdPick = await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  const st = window.__t9.stacks(6);
  return { stacks: st, hand: R.hand.size() };
});
await page.waitForTimeout(300);
out.holdPickAim = await page.evaluate((r) => window.__t9.aimRecord(r), out.holdPick.stacks[0].r);
await page.waitForTimeout(180);
out.holdPickRun = await page.evaluate(async () => {
  const R = window.__rsr;
  const el = document.getElementById('scene');
  const [cx, cy] = window.__t9.center();
  const marks = [{ t: 0, size: R.hand.size() }];
  window.__t9.fire(el, 'touchstart', cx, cy, 1);
  const t0 = performance.now();
  let last = R.hand.size();
  let modeDuring = R.actions.mode;
  while (performance.now() - t0 < 1500) {
    await new Promise((r) => requestAnimationFrame(r));
    const s = R.hand.size();
    if (s !== last) {
      marks.push({ t: Math.round(performance.now() - t0), size: s });
      last = s;
    }
    if (R.actions.mode) modeDuring = R.actions.mode;
  }
  window.__t9.fire(el, 'touchend', cx, cy, 1);
  await new Promise((r) => setTimeout(r, 350));
  return { marks, modeDuring, modeAfter: R.actions.mode, hand: R.hand.size(), handAfterWait: R.hand.size() };
});
if (out.holdPickRun.hand < 2) out.problems.push(`按住一摞 1.5 秒只捡到 ${out.holdPickRun.hand} 张（应 ≥ 2）`);
if (out.holdPickRun.modeDuring !== 'record') out.problems.push('按住拾取期间模式不是 record');
if (out.holdPickRun.modeAfter !== null) out.problems.push('松手后模式没有清掉');

// —— 6）按住摆放：对准空槽位按住只放 1 张；再单击一次放下一张 ——
out.placeSlot = await page.evaluate(() => {
  const R = window.__rsr;
  const top = R.hand.top();
  return { top, hand: R.hand.size(), empty: R.shelf.isEmpty(top), aim: window.__t9.aimSlot(top) };
});
await page.waitForTimeout(180);
out.placeHold = await page.evaluate(async (slot) => {
  const R = window.__rsr;
  const el = document.getElementById('scene');
  const [cx, cy] = window.__t9.center();
  const hand0 = R.hand.size();
  const top0 = R.hand.top();
  window.__t9.fire(el, 'touchstart', cx, cy, 1);
  const t0 = performance.now();
  let mode = R.actions.mode;
  while (performance.now() - t0 < 900) {
    await new Promise((r) => requestAnimationFrame(r));
    if (R.actions.mode) mode = R.actions.mode;
  }
  window.__t9.fire(el, 'touchend', cx, cy, 1);
  await new Promise((r) => setTimeout(r, 400));
  return { slot, hand0, top0, hand: R.hand.size(), occupant: R.shelf.occupant[slot], mode, ghost: R.ghost.mesh.visible };
}, out.placeSlot.top);
if (!(out.placeHold.occupant === out.placeHold.top0 && out.placeHold.hand === out.placeHold.hand0 - 1)) {
  out.problems.push(`按住摆放应只放 1 张：手牌 ${out.placeHold.hand0} → ${out.placeHold.hand}，槽位里是 ${out.placeHold.occupant}`);
}
if (out.placeHold.mode !== 'slot') out.problems.push('按住摆放期间模式不是 slot');

// 再单击一次：放下一张到同一个槽位的邻居（换一个空槽位）
out.placeTap = await page.evaluate(async (prev) => {
  const R = window.__rsr;
  // 找一个空的、和上一张不同专辑的槽位
  let s = -1;
  for (let i = 0; i < 3200; i++) {
    if (i !== prev && R.shelf.isEmpty(i) && R.catalog.recordToAlbum[i] !== R.catalog.recordToAlbum[prev]) {
      s = i;
      break;
    }
  }
  const aim = window.__t9.aimSlot(s);
  await new Promise((r) => setTimeout(r, 180));
  const el = document.getElementById('scene');
  const [cx, cy] = window.__t9.center();
  const hand0 = R.hand.size();
  const top0 = R.hand.top();
  window.__t9.fire(el, 'touchstart', cx, cy, 1);
  window.__t9.fire(el, 'touchend', cx, cy, 1);
  await new Promise((r) => setTimeout(r, 500));
  return { s, aim, hand0, top0, hand: R.hand.size(), occupant: R.shelf.occupant[s], bad: R.shelf.stats.bad, ok: R.shelf.stats.ok };
}, out.placeHold.slot);
if (!(out.placeTap.occupant === out.placeTap.top0 && out.placeTap.hand === out.placeTap.hand0 - 1)) out.problems.push('触屏单击摆放没有放进去');

// —— 7）丢弃按钮：按住连续丢 + 单击丢一张（先把手牌补到 8 张）——
out.dropPrep = await page.evaluate(async () => {
  const R = window.__rsr;
  let n = 0;
  for (let r = 0; r < 3200 && R.hand.size() < 8; r++) {
    if (R.state[r] !== 0 || R.hand.has(r)) continue;
    if (R.actions.pickGround(r)) {
      n++;
      await new Promise((res) => setTimeout(res, 220));
    }
  }
  return { hand: R.hand.size(), picked: n };
});
await page.waitForTimeout(600);
out.dropBtnHold = await page.evaluate(async () => {
  const R = window.__rsr;
  const b = document.getElementById('dropBtn');
  const hand0 = R.hand.size();
  const stack0 = R.hand.stack.slice();
  const r = b.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  b.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
  const marks = [{ t: 0, size: R.hand.size() }];
  const t0 = performance.now();
  let last = R.hand.size();
  while (performance.now() - t0 < 400) {
    await new Promise((res) => requestAnimationFrame(res));
    if (R.hand.size() !== last) {
      marks.push({ t: Math.round(performance.now() - t0), size: R.hand.size() });
      last = R.hand.size();
    }
  }
  b.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
  const handAtRelease = R.hand.size();
  await new Promise((res) => setTimeout(res, 400));
  return { hand0, stack0, marks, handAtRelease, handAfter: R.hand.size(), dropHeld: R.input.state.drop };
});
if (!(out.dropBtnHold.handAtRelease < out.dropBtnHold.hand0)) out.problems.push('按住丢弃按钮没有丢出唱片');
if (out.dropBtnHold.handAfter !== out.dropBtnHold.handAtRelease) out.problems.push('松开丢弃按钮后还在继续丢');
if (out.dropBtnHold.dropHeld !== false) out.problems.push('松开后 input.state.drop 没有复位');

// 单击（按下 → 松开 → click）：只丢 1 张
out.dropBtnTap = await page.evaluate(async () => {
  const R = window.__rsr;
  const b = document.getElementById('dropBtn');
  const r = b.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  const hand0 = R.hand.size();
  const top0 = R.hand.top();
  b.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
  b.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
  b.click(); // 浏览器在松手后补发的 click：armed 已经收掉，不应再丢一张
  await new Promise((res) => setTimeout(res, 500));
  return { hand0, top0, hand: R.hand.size(), inHand: R.hand.has(top0), state: R.state[top0] };
});
if (!(out.dropBtnTap.hand === out.dropBtnTap.hand0 - 1 && !out.dropBtnTap.inHand && out.dropBtnTap.state === 0)) {
  out.problems.push(`丢弃按钮单击应只丢 1 张：手牌 ${out.dropBtnTap.hand0} → ${out.dropBtnTap.hand}`);
}

// —— 8）点手牌栏轮换（先把手里补到 ≥ 2 张）——
out.rotatePrep = await page.evaluate(async () => {
  const R = window.__rsr;
  let n = 0;
  for (let r = 0; r < 3200 && R.hand.size() < 3; r++) {
    if (R.state[r] !== 0 || R.hand.has(r)) continue;
    if (R.actions.pickGround(r)) {
      n++;
      await new Promise((res) => setTimeout(res, 220));
    }
  }
  return { hand: R.hand.size(), stack: R.hand.stack.slice(), picked: n };
});
await page.waitForTimeout(500);
out.rotate = await page.evaluate(async () => {
  const R = window.__rsr;
  const slots = document.querySelectorAll('#handStack canvas');
  const stack0 = R.hand.stack.slice();
  const target = stack0[0];
  if (slots[0]) slots[0].click();
  await new Promise((res) => setTimeout(res, 200));
  return { canvases: slots.length, stack0, target, stack: R.hand.stack.slice(), top: R.hand.top() };
});
if (out.rotatePrep.hand >= 2) {
  if (out.rotate.top !== out.rotate.target) out.problems.push(`点手牌栏第 1 格没有把它换到栈顶（栈顶 ${out.rotate.top}，期望 ${out.rotate.target}）`);
} else {
  out.problems.push(`轮换前手牌只有 ${out.rotatePrep.hand} 张`);
}

// —— 9）收尾：把 input.state.touch 复位（否则后面的鼠标验收会走触屏分支）——
out.reset = await page.evaluate(() => {
  const R = window.__rsr;
  document.getElementById('scene').dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', bubbles: true }));
  return { stateTouch: R.input.state.touch, touchMode: R.touchMode };
});
if (out.reset.stateTouch !== false) out.problems.push('收尾没有把 state.touch 复位');

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
