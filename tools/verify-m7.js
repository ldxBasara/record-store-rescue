// M7 验收 A：触屏出现条件、虚拟摇杆（半程 / 外圈 / 松手 / 与键盘合并）、拖动转视角、单击拾取、第二根手指被忽略。
// 触屏只能靠合成 Touch / TouchEvent 驱动（内置浏览器没有真触摸屏）。合成 touch 不会产生 pointer 事件，
// 所以「真手指 → pointerdown / pointerType='touch'」这一段浏览器行为不在本脚本覆盖范围内。
// 页面必须是刚加载的：第一次触屏之前摇杆与右上角暂停按钮都是隐藏的。
// run_script 的函数体：page / assert / console 在作用域内。
const out = {};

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
    R.layout.colliders.some((c) => x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ - pad);
  const inBounds = (x, z, pad) => {
    const b = R.layout.bounds;
    return x > b.minX + pad && x < b.maxX - pad && z > b.minZ + pad && z < b.maxZ - pad;
  };
  const canvas = document.getElementById('scene');
  const fire = (el, type, x, y, id = 1) => {
    const t = new Touch({ identifier: id, target: el, clientX: x, clientY: y });
    const active = type === 'touchend' || type === 'touchcancel' ? [] : [t];
    const ev = new TouchEvent(type, {
      touches: active,
      targetTouches: active,
      changedTouches: [t],
      bubbles: true,
      cancelable: true,
    });
    el.dispatchEvent(ev);
    return ev.defaultPrevented;
  };
  window.__t7 = {
    fire,
    /** 画面正中心（准星）的屏幕坐标 */
    center() {
      const r = canvas.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    },
    /** 找一条前后 6.5 m 都没有货架的直线，把玩家摆到线的一端（半程 + 外圈两段一共要走 5 m 多） */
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
  };
});

// —— 0）第一次触屏之前 ——
out.before = await page.evaluate(() => {
  const R = window.__rsr;
  return {
    stickHidden: document.getElementById('stick').hidden,
    pauseHidden: document.getElementById('pauseBtnTouch').hidden,
    bodyTouch: document.body.classList.contains('touch'),
    touchMode: R.touchMode,
    stateTouch: R.input.state.touch,
    quality: R.quality,
    handMetaHidden: document.getElementById('handMeta').hidden,
    hand: R.hand.size(),
  };
});

// —— 1）第一次 touchstart：默认行为被阻止，摇杆与右上角暂停出现；按下**不**作业，松手才算轻点 ——
out.firstTouchAim = await page.evaluate(() => window.__t7.aimRecord(0));
await page.waitForTimeout(200);
out.firstTouch = await page.evaluate(() => {
  const R = window.__rsr;
  const el = document.getElementById('scene');
  const [cx, cy] = window.__t7.center();
  const prevented = window.__t7.fire(el, 'touchstart', cx, cy, 1);
  const res = {
    prevented,
    touchMode: R.touchMode,
    stickHidden: document.getElementById('stick').hidden,
    pauseHidden: document.getElementById('pauseBtnTouch').hidden,
    bodyTouch: document.body.classList.contains('touch'),
    stateTouch: R.input.state.touch,
    primary: R.input.state.primary,
    primaryPressed: R.input.state.primaryPressed,
  };
  const preventedEnd = window.__t7.fire(el, 'touchend', cx, cy, 1);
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

// —— 2）摇杆：半程 → 慢走；外圈 → 加速；松手 → 停 ——
out.freePose = await page.evaluate(() => window.__t7.freePose());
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

// 半程（13 px / 26 px = 0.5）
out.half = await page.evaluate((g) => {
  const el = document.getElementById('stick');
  window.__t7.fire(el, 'touchstart', g.cx, g.cy, 5);
  window.__t7.fire(el, 'touchmove', g.cx, g.cy - g.travel * 0.5, 5);
  return { knob: document.getElementById('stickKnob').style.transform };
}, stickGeom);
await page.waitForTimeout(120);
const h0 = await measure();
await page.waitForTimeout(700);
const h1 = await measure();
out.halfSpeed = { from: h0, to: h1, mps: speed(h0, h1), expected: 1.5 };

// 外圈（26 px = 1.0）→ 加速
out.full = await page.evaluate((g) => {
  const el = document.getElementById('stick');
  window.__t7.fire(el, 'touchmove', g.cx, g.cy - g.travel, 5);
  return { knob: document.getElementById('stickKnob').style.transform };
}, stickGeom);
await page.waitForTimeout(120);
const f0 = await measure();
await page.waitForTimeout(600);
const f1 = await measure();
out.fullSpeed = { from: f0, to: f1, mps: speed(f0, f1), expected: 5.5 };

// 松手 → 归零并停住
out.released = await page.evaluate((g) => {
  const el = document.getElementById('stick');
  window.__t7.fire(el, 'touchend', g.cx, g.cy - g.travel, 5);
  return { knob: document.getElementById('stickKnob').style.transform };
}, stickGeom);
await page.waitForTimeout(120);
const r0 = await measure();
await page.waitForTimeout(400);
const r1 = await measure();
out.stopped = { from: r0, to: r1, mps: speed(r0, r1), expected: 0, moveZ: r1.moveZ, sprint: r1.sprint };

// 与键盘合并：按住 W 再把摇杆推到最右 → moveX = 1、moveZ = 1（各自夹到 [-1, 1]）
await page.keyboard.down('KeyW');
await page.waitForTimeout(80);
out.merge = await page.evaluate((g) => {
  const el = document.getElementById('stick');
  window.__t7.fire(el, 'touchstart', g.cx, g.cy, 6);
  window.__t7.fire(el, 'touchmove', g.cx + g.travel, g.cy, 6);
  return null;
}, stickGeom);
await page.waitForTimeout(120);
out.mergeState = await page.evaluate(() => {
  const s = window.__rsr.input.state;
  return { moveX: s.moveX, moveZ: s.moveZ, sprint: s.sprint };
});
await page.evaluate((g) => {
  window.__t7.fire(document.getElementById('stick'), 'touchend', g.cx + g.travel, g.cy, 6);
}, stickGeom);
await page.keyboard.up('KeyW');
await page.waitForTimeout(80);
out.afterMerge = await page.evaluate(() => {
  const s = window.__rsr.input.state;
  return { moveX: s.moveX, moveZ: s.moveZ };
});

// —— 3）拖动转视角：按下后移动超过 6 px → 这次触摸只转视角，从头到尾不作业 ——
out.dragSetup = await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  const pose = window.__t7.aimRecord(0);
  return { pose, hand: R.hand.size(), yaw: R.player.state.yaw };
});
await page.waitForTimeout(300);
out.dragTarget = await page.evaluate(() => {
  const t = window.__rsr.aim.target;
  return { kind: t.kind, index: t.index };
});
out.drag = await page.evaluate(() => {
  const R = window.__rsr;
  const el = document.getElementById('scene');
  const [cx, cy] = window.__t7.center();
  const yaw0 = R.player.state.yaw;
  const pitch0 = R.player.state.pitch;
  window.__t7.fire(el, 'touchstart', cx, cy, 1);
  const afterDown = { primary: R.input.state.primary, pressed: R.input.state.primaryPressed };
  window.__t7.fire(el, 'touchmove', cx + 10, cy, 1); // 超过 6 px：取消作业，这一帧不转视角
  const afterCross = {
    primary: R.input.state.primary,
    cancelled: R.input.state.primaryCancelled,
    lookDX: R.input.state.lookDX,
  };
  window.__t7.fire(el, 'touchmove', cx + 60, cy + 20, 1); // 之后再移动才转视角
  const afterMove = { lookDX: R.input.state.lookDX, lookDY: R.input.state.lookDY };
  window.__t7.fire(el, 'touchend', cx + 60, cy + 20, 1);
  return { afterDown, afterCross, afterMove, yaw0, pitch0, handDuring: R.hand.size(), mode: R.actions.mode };
});
await page.waitForTimeout(120);
out.dragAfter = await page.evaluate((arg) => {
  const R = window.__rsr;
  return {
    yaw: R.player.state.yaw,
    pitch: R.player.state.pitch,
    dYaw: +(R.player.state.yaw - arg.yaw0).toFixed(4),
    dPitch: +(R.player.state.pitch - arg.pitch0).toFixed(4),
    hand: R.hand.size(),
    state0: R.state[arg.index],
  };
}, { yaw0: out.drag.yaw0, pitch0: out.drag.pitch0, index: out.dragTarget.index });

// —— 4）单击拾取：按下即捡 ——
out.tapSetup = await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  const pose = window.__t7.aimRecord(0);
  return { pose, hand: R.hand.size() };
});
await page.waitForTimeout(160);
out.tapTarget = await page.evaluate(() => {
  const t = window.__rsr.aim.target;
  return { kind: t.kind, index: t.index };
});
out.tap = await page.evaluate(() => {
  const R = window.__rsr;
  const el = document.getElementById('scene');
  const [cx, cy] = window.__t7.center();
  window.__t7.fire(el, 'touchstart', cx, cy, 1);
  window.__t7.fire(el, 'touchend', cx, cy, 1);
  return { handRightAfter: R.hand.size() };
});
await page.waitForTimeout(450);
out.tapAfter = await page.evaluate(() => {
  const R = window.__rsr;
  const meta = document.getElementById('handMeta');
  return {
    hand: R.hand.size(),
    top: R.hand.top(),
    state0: R.state[0],
    handMetaHidden: meta.hidden,
    handMetaText: meta.textContent,
    handCap: document.getElementById('handCap').textContent,
  };
});

// —— 5）第二根手指被忽略（抬头看天花板：准星下没有唱片，不会误捡）——
out.second = await page.evaluate(() => {
  const R = window.__rsr;
  R.player.setPose(R.player.state.x, R.player.state.z, R.player.state.yaw, 1.2);
  const el = document.getElementById('scene');
  const [cx, cy] = window.__t7.center();
  const hand0 = R.hand.size();
  const yaw0 = R.player.state.yaw;
  window.__t7.fire(el, 'touchstart', cx, cy, 1);
  window.__t7.fire(el, 'touchstart', cx - 200, cy - 100, 2); // 第二根手指
  const afterSecond = { primary: R.input.state.primary };
  window.__t7.fire(el, 'touchmove', cx - 100, cy - 40, 2); // 第二根手指移动：不该转视角
  const lookAfterSecond = R.input.state.lookDX;
  window.__t7.fire(el, 'touchend', cx - 100, cy - 40, 2); // 第二根手指松开：第一根还在
  const afterSecondEnd = { primary: R.input.state.primary };
  window.__t7.fire(el, 'touchend', cx, cy, 1);
  const afterFirstEnd = { primary: R.input.state.primary, released: R.input.state.primaryReleased };
  return { hand0, hand: R.hand.size(), yaw0, afterSecond, lookAfterSecond, afterSecondEnd, afterFirstEnd };
});

// —— 6）收尾：把 input.state.touch 复位（合成 touch 不产生 pointerdown，不复位的话后面的鼠标验收会被当成触屏）——
out.reset = await page.evaluate(() => {
  const R = window.__rsr;
  const el = document.getElementById('scene');
  el.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', bubbles: true }));
  return { stateTouch: R.input.state.touch, touchMode: R.touchMode };
});

out.assert = {
  '第一次触屏前摇杆与右上角暂停都隐藏': out.before.stickHidden && out.before.pauseHidden && !out.before.bodyTouch && !out.before.touchMode,
  '第一次触屏后摇杆与右上角暂停出现': out.firstTouch.touchMode && !out.firstTouch.stickHidden && !out.firstTouch.pauseHidden && out.firstTouch.bodyTouch,
  '触屏按下阻止默认行为（不滚动、不补发 mouse）': out.firstTouch.prevented && out.firstTouch.preventedEnd,
  '触屏按下不作业、松手算轻点（等帧后只执行一次）': !out.firstTouch.primary && !out.firstTouch.primaryPressed && !out.firstTouch.primaryAfterEnd && out.firstTouchAfter.hand === 1 && out.firstTouchAfter.top === 0 && out.firstTouchAfter.mode === null,
  '摇杆半程 ≈ 1.5 m/s': Math.abs(out.halfSpeed.mps - 1.5) < 0.2,
  '摇杆外圈 ≈ 5.5 m/s 且 sprint': Math.abs(out.fullSpeed.mps - 5.5) < 0.6 && out.fullSpeed.to.sprint === true,
  '松手后停住': out.stopped.mps === 0 && out.stopped.moveZ === 0 && !out.stopped.sprint,
  '键盘 + 摇杆各自夹到 [-1, 1]': Math.abs(out.mergeState.moveX - 1) < 1e-6 && out.mergeState.moveZ === 1 && out.afterMerge.moveX === 0 && out.afterMerge.moveZ === 0,
  '拖动转视角时不作业（按下不作业、等帧后也没捡）': out.dragTarget.kind === 'record' && !out.drag.afterDown.primary && !out.drag.afterDown.pressed && !out.drag.afterCross.primary && out.dragAfter.hand === 0 && out.dragAfter.state0 === 0,
  '拖动后视角转动量 = 位移 × 灵敏度': Math.abs(out.dragAfter.dYaw + 50 * 0.0022) < 0.002 && Math.abs(out.dragAfter.dPitch + 20 * 0.0022) < 0.002,
  '单击拾取成功': out.tapAfter.hand === 1 && out.tapAfter.top === 0 && out.tapAfter.state0 === 1,
  '手牌详情行显示专辑名 · 作者 · 类型': !out.tapAfter.handMetaHidden && out.tapAfter.handMetaText.split(' · ').length === 3,
  '第二根手指不打断也不转视角': !out.second.afterSecond.primary && out.second.lookAfterSecond === 0 && !out.second.afterSecondEnd.primary && !out.second.afterFirstEnd.primary && out.second.hand === out.second.hand0,
  '收尾把 state.touch 复位': out.reset.stateTouch === false,
};

return out;
