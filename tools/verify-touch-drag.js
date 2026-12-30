// 触屏「调整镜头不误拿 / 误放」验收（2026-12-29 修复）。
// 修复前：touchstart 就置 primary / primaryPressed，手指一落下就执行一次拾取或摆放，拖动只能取消「连续」部分。
// 修复后：按下不作业——拖动（> TOUCH.dragPx）这次触摸只转视角；按住不动满 TOUCH.longPressMs 才进入连续作业；
//         在那之前松手算轻点，松手那一帧执行一次。
// 内置浏览器没有真触摸屏：全部用合成 Touch / TouchEvent 驱动画布。
// **每个断言都等帧之后再读状态**：旧脚本在同一帧内读手牌数（动作还没执行），断言会假通过——这个缺陷就是这样溜过去的。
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
  window.__td = {
    fire,
    center() {
      const r = canvas.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    },
    /** 等物理落定 */
    async settle() {
      const t0 = performance.now();
      while (R.physics.activeCount > 0 && performance.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 100));
    },
    /** 把玩家摆到准星正好落在地上唱片 r 上的位置 */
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
    /** 把玩家摆到准星正对槽位 s 的位置 */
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
    /** 叠得最高的一批唱片（长按能连捡的那几摞） */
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
    /** 一次完整的「按下 → 拖动 → 松手」：第一下移动跨过阈值（不计入视角），第二下才转视角 */
    drag(dx, dy) {
      const [cx, cy] = window.__td.center();
      fire(canvas, 'touchstart', cx, cy, 1);
      fire(canvas, 'touchmove', cx + 10, cy, 1);
      fire(canvas, 'touchmove', cx + dx, cy + dy, 1);
      fire(canvas, 'touchend', cx + dx, cy + dy, 1);
    },
    /** 轻点：按下后不动、立刻松手 */
    tap() {
      const [cx, cy] = window.__td.center();
      fire(canvas, 'touchstart', cx, cy, 1);
      fire(canvas, 'touchend', cx, cy, 1);
    },
    /** 只按下（长按由外部等待） */
    down() {
      const [cx, cy] = window.__td.center();
      fire(canvas, 'touchstart', cx, cy, 1);
    },
    up() {
      const [cx, cy] = window.__td.center();
      fire(canvas, 'touchend', cx, cy, 1);
    },
    /** 长按中拖动（取消连续作业） */
    moveWhileHeld(dx, dy) {
      const [cx, cy] = window.__td.center();
      fire(canvas, 'touchmove', cx + 10, cy, 1);
      fire(canvas, 'touchmove', cx + dx, cy + dy, 1);
    },
  };
});
await page.waitForTimeout(1200);
await page.evaluate(() => window.__td.settle());

const snap = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    return {
      hand: R.hand.size(),
      top: R.hand.top(),
      mode: R.actions.mode,
      primary: R.input.state.primary,
      ok: R.shelf.stats.ok,
      bad: R.shelf.stats.bad,
      yaw: R.player.state.yaw,
      pitch: R.player.state.pitch,
    };
  });
const target = () =>
  page.evaluate(() => {
    const t = window.__rsr.aim.target;
    return { kind: t.kind, index: t.index, slot: t.slot };
  });

// —— A）准星对着地上的唱片时拖动：不误捡，视角照转 ——
out.A = {};
out.A.setup = await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  const pose = window.__td.aimRecord(0);
  return { pose, hand: R.hand.size(), yaw: R.player.state.yaw, pitch: R.player.state.pitch };
});
await page.evaluate(() => window.__td.settle());
await page.waitForTimeout(300);
out.A.target = await target();
await page.evaluate(() => window.__td.drag(60, 20));
await page.waitForTimeout(700);
out.A.after = await page.evaluate((arg) => {
  const R = window.__rsr;
  return {
    hand: R.hand.size(),
    state0: R.state[arg.index],
    mode: R.actions.mode,
    primary: R.input.state.primary,
    dYaw: +(R.player.state.yaw - arg.yaw).toFixed(4),
    dPitch: +(R.player.state.pitch - arg.pitch).toFixed(4),
  };
}, { index: out.A.target.index, yaw: out.A.setup.yaw, pitch: out.A.setup.pitch });
if (out.A.target.kind !== 'record') out.problems.push(`A：拖动时准星没对着唱片（${out.A.target.kind}），这条用例没意义`);
if (!(out.A.after.hand === 0 && out.A.after.state0 === 0)) out.problems.push(`A：拖动转视角时误捡了唱片（手牌 ${out.A.after.hand}，唱片状态 ${out.A.after.state0}）`);
if (out.A.after.mode !== null || out.A.after.primary !== false) out.problems.push('A：拖动后作业状态没有清干净');
if (Math.abs(out.A.after.dYaw + 50 * 0.0022) > 0.002 || Math.abs(out.A.after.dPitch + 20 * 0.0022) > 0.002) {
  out.problems.push(`A：视角没有按拖动量转动（dYaw ${out.A.after.dYaw} dPitch ${out.A.after.dPitch}）`);
}

// —— B）准星对着空槽位、手里有牌时拖动：不误放 ——
out.B = {};
out.B.setup = await page.evaluate(async () => {
  const R = window.__rsr;
  R.restart();
  const got = [];
  for (let r = 0; r < 3200 && got.length < 2; r++) {
    if (R.state[r] !== 0) continue;
    if (R.actions.pickGround(r)) {
      got.push(r);
      await new Promise((res) => setTimeout(res, 260));
    }
  }
  const slot = R.hand.top(); // 布局里槽位索引 = 唱片索引：这张唱片自己的正确槽位
  const aim = window.__td.aimSlot(slot);
  return { got, hand: R.hand.size(), top: R.hand.top(), slot, aim, empty: R.shelf.isEmpty(slot), ok: R.shelf.stats.ok };
});
await page.waitForTimeout(400);
out.B.target = await target();
await page.evaluate(() => window.__td.drag(60, 20));
await page.waitForTimeout(700);
out.B.after = await page.evaluate((slot) => {
  const R = window.__rsr;
  return { hand: R.hand.size(), empty: R.shelf.isEmpty(slot), occupant: R.shelf.occupant[slot], ok: R.shelf.stats.ok, bad: R.shelf.stats.bad };
}, out.B.setup.slot);
if (out.B.target.kind !== 'slot' || out.B.target.slot !== out.B.setup.slot) out.problems.push(`B：拖动时准星没对着那个空槽位（${JSON.stringify(out.B.target)}）`);
if (!out.B.setup.empty) out.problems.push('B：这条用例的槽位本来就不是空的');
if (!(out.B.after.empty && out.B.after.hand === out.B.setup.hand && out.B.after.ok === out.B.setup.ok)) {
  out.problems.push(`B：拖动转视角时误放了唱片（槽位空 ${out.B.after.empty}，手牌 ${out.B.setup.hand} → ${out.B.after.hand}）`);
}

// —— C）轻点摆放放 1 张；再对同一个（已占用的）槽位拖动：不误取回 ——
out.C = {};
await page.evaluate((slot) => window.__td.aimSlot(slot), out.B.setup.slot);
await page.waitForTimeout(300);
out.C.tap = await page.evaluate(() => {
  window.__td.tap();
  return null;
});
await page.waitForTimeout(700);
out.C.afterTap = await page.evaluate((slot) => {
  const R = window.__rsr;
  return { hand: R.hand.size(), occupant: R.shelf.occupant[slot], state: R.state[R.shelf.occupant[slot]] };
}, out.B.setup.slot);
if (!(out.C.afterTap.occupant === out.B.setup.top && out.C.afterTap.hand === out.B.setup.hand - 1)) {
  out.problems.push(`C：轻点没有把栈顶那张摆进空槽位（槽位里是 ${out.C.afterTap.occupant}，手牌 ${out.B.setup.hand} → ${out.C.afterTap.hand}）`);
}
out.C.dragTarget = await target();
await page.evaluate(() => window.__td.drag(60, 20));
await page.waitForTimeout(700);
out.C.afterDrag = await page.evaluate((slot) => {
  const R = window.__rsr;
  return { hand: R.hand.size(), occupant: R.shelf.occupant[slot], state: R.state[R.shelf.occupant[slot]], ok: R.shelf.stats.ok };
}, out.B.setup.slot);
if (out.C.dragTarget.kind !== 'slot' || out.C.dragTarget.slot !== out.B.setup.slot) out.problems.push('C：拖动时准星没对着那个已占用的槽位');
if (!(out.C.afterDrag.occupant === out.B.setup.top && out.C.afterDrag.hand === out.C.afterTap.hand)) {
  out.problems.push(`C：拖动时把架上的唱片误取回了（槽位里是 ${out.C.afterDrag.occupant}，手牌 ${out.C.afterTap.hand} → ${out.C.afterDrag.hand}）`);
}

// —— D）轻点拾取：只捡 1 张，不会变成连续 ——
out.D = {};
out.D.setup = await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  const pose = window.__td.aimRecord(0);
  return { pose, hand: R.hand.size() };
});
await page.evaluate(() => window.__td.settle());
await page.waitForTimeout(300);
out.D.target = await target();
await page.evaluate(() => window.__td.tap());
await page.waitForTimeout(700);
out.D.after = await page.evaluate((index) => {
  const R = window.__rsr;
  return { hand: R.hand.size(), top: R.hand.top(), state: R.state[index], mode: R.actions.mode };
}, out.D.target.index);
await page.waitForTimeout(700);
out.D.later = await snap();
if (!(out.D.after.hand === 1 && out.D.after.top === out.D.target.index && out.D.after.state === 1)) {
  out.problems.push(`D：轻点没有捡起准星下那张（手牌 ${out.D.after.hand}，栈顶 ${out.D.after.top}，状态 ${out.D.after.state}）`);
}
if (out.D.later.hand !== 1 || out.D.later.mode !== null) out.problems.push(`D：轻点之后还在继续作业（手牌 ${out.D.later.hand}，模式 ${out.D.later.mode}）`);

// —— E）长按：对准一摞按住不动 → 判定前不作业，满 350 ms 后开始连续拾取 ——
out.E = {};
out.E.setup = await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  const st = window.__td.stacks(6);
  const aim = window.__td.aimRecord(st[0].r);
  return { stack: st[0], aim, hand: R.hand.size() };
});
await page.evaluate(() => window.__td.settle());
await page.waitForTimeout(300);
out.E.target = await target();
await page.evaluate(() => window.__td.down());
await page.waitForTimeout(200);
out.E.early = await snap(); // 200 ms：还在长按判定前
await page.waitForTimeout(1300);
// 松手与「松手那一刻的手牌 / 模式」必须放在同一次 evaluate 里读：分两次的话，两次往返之间还会再落一拍
out.E.release = await page.evaluate(() => {
  const R = window.__rsr;
  const snap0 = { hand: R.hand.size(), mode: R.actions.mode, primary: R.input.state.primary };
  window.__td.up();
  return snap0;
});
await page.waitForTimeout(400);
out.E.after = await snap();
if (out.E.early.hand !== 0) out.problems.push(`E：长按判定前（200 ms）就作业了（手牌 ${out.E.early.hand}）`);
if (out.E.release.hand < 2) out.problems.push(`E：长按 1.5 秒只捡到 ${out.E.release.hand} 张（应 ≥ 2）`);
if (out.E.release.mode !== 'record') out.problems.push(`E：长按期间模式不是 record（${out.E.release.mode}）`);
if (out.E.after.mode !== null || out.E.after.primary !== false || out.E.after.hand !== out.E.release.hand) {
  out.problems.push('E：松手后没有停住');
}

// —— F）长按开始后拖动 → 取消连续作业，之后不再作业 ——
out.F = {};
out.F.setup = await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  const st = window.__td.stacks(6);
  const aim = window.__td.aimRecord(st[0].r);
  return { stack: st[0], aim };
});
await page.evaluate(() => window.__td.settle());
await page.waitForTimeout(300);
await page.evaluate(() => window.__td.down());
await page.waitForTimeout(600);
out.F.held = await snap();
// 取消标记是「这一帧」的边沿（endFrame 会清掉），必须和派发放在同一次 evaluate 里读；
// 「取消那一刻的手牌」也要在这里读——分两次 evaluate 的话，两次往返之间还会再落一拍（0.12 s 节拍）
out.F.afterMove = await page.evaluate(() => {
  const R = window.__rsr;
  const handBefore = R.hand.size();
  window.__td.moveWhileHeld(60, 20);
  return { handBefore, primary: R.input.state.primary, cancelled: R.input.state.primaryCancelled };
});
await page.waitForTimeout(500);
out.F.later = await snap();
await page.evaluate(() => window.__td.up());
await page.waitForTimeout(300);
out.F.after = await snap();
if (out.F.held.hand < 1) out.problems.push(`F：长按 600 ms 一张都没捡（${out.F.held.hand}），这条用例没意义`);
if (out.F.afterMove.primary !== false || out.F.afterMove.cancelled !== true) out.problems.push('F：长按中拖动没有取消连续作业');
if (out.F.later.hand !== out.F.afterMove.handBefore) {
  out.problems.push(`F：取消之后还在继续作业（手牌 ${out.F.afterMove.handBefore} → ${out.F.later.hand}）`);
}
if (out.F.later.mode !== null) out.problems.push(`F：取消之后模式没有清掉（${out.F.later.mode}）`);
if (out.F.after.hand !== out.F.later.hand) out.problems.push('F：松手后手牌又变了');

// —— G）收尾：把 input.state.touch 复位（否则后面的鼠标验收会走触屏分支）——
out.G = await page.evaluate(() => {
  const R = window.__rsr;
  document.getElementById('scene').dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', bubbles: true }));
  return { stateTouch: R.input.state.touch };
});
if (out.G.stateTouch !== false) out.problems.push('G：收尾没有把 state.touch 复位');

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
