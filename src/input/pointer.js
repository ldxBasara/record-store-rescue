// 输入：键盘移动 + 鼠标转视角 + 左键作业 + G 丢弃 + 滚轮 / Q / E 轮换手牌 + 唱片机按键（F / P / Z / X）。
// 鼠标锁定（v0.3.0 状态机）：
//   · 想要锁定（wantLock）→ 发请求；失败按 LOCK.retryMs 逐次重试（浏览器在用户按 Esc 退出后有冷却，冷却内会被拒）。
//   · 重试用完仍锁不上 → 记下 lockFailed，之后玩家在画面上每点一下都再试一轮；这一下只用来补锁，不算作业
//     （否则会误捡 / 误摆）；已经确认锁不上的环境（lockFailed）点一下照常作业，同时顺手再试一次。
//   · 刚锁上不到 LOCK.glitchMs 就被收走 → 当成抖动，自动补一次，不通知外部（外部据此弹暂停面板）。
//   · 触屏（pointerType === 'touch'）不请求锁定，沿用「按住拖动转视角」。
// 未锁定时（鼠标）：按下先当作业，移动超过 ACTIONS.dragPx 就转为转视角并停止作业。
// 触屏：按下**不作业**——拖动只转视角；按住不动满 TOUCH.longPressMs 才进入连续作业；在此之前松手 = 轻点一次。
// 每帧：poll() 汇总 → 外部读 state → endFrame() 清掉这一帧的增量与边沿。

import { ACTIONS, LOCK, TOUCH } from '../config.js';

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    moveX: 0, // 右 +1 / 左 -1
    moveZ: 0, // 前 +1 / 后 -1
    sprint: false,
    lookDX: 0, // 本帧视角增量（像素）
    lookDY: 0,
    primary: false, // 左键是否按住（作业）
    primaryPressed: false, // 本帧是否刚按下
    primaryReleased: false, // 本帧是否刚松开
    primaryCancelled: false, // 本帧是否因为拖动而取消了作业
    tap: false, // 本帧是否是一次「轻点」（触屏：按下后没拖动、在长按判定前松手 → 执行一次作业）
    drop: false, // 丢弃键是否按住
    dropPressed: false, // 本帧是否刚按下丢弃
    rotate: 0, // 本帧的手牌轮换方向：+1 下一张成为栈顶 / -1 上一张成为栈顶
    skill: 0, // 本帧按下的技能键：1 提示① / 2 提示② / 3 召唤 / 4 幽灵（v0.8.0）
    player: null, // 本帧按下的唱片机键：'insert' | 'play' | 'prev' | 'next'（v0.3.0）
    crouch: false, // 是否按住下蹲（左 Ctrl / C / HUD 按钮；v0.8.0）
    pause: false, // 本帧是否按下了暂停键（Tab / 未锁定时的 Esc）
    locked: false, // 鼠标是否锁定在画面上
    touch: false, // 最近一次按下是不是触屏（触屏不锁鼠标）
    lockFailed: false, // 这一轮重试全部失败：确认这个环境锁不上
  };
  const lockListeners = [];
  let press = null; // 未锁定时的一次按下：{ x, y, cancelled }
  // 「这一下按下不算作业」（v0.9.0）：开场动画的「点一下画面跳过」用。
  // pointerdown 早于 mousedown / touchstart，所以跳过时先立个牌子，紧跟的那一下按下就不算作业（否则会顺手捡起准星下的唱片）；
  // 松手（mouseup / touchend）或超时后恢复。
  let swallowPress = false;
  let swallowTimer = 0;
  function endSwallow() {
    swallowPress = false;
    clearTimeout(swallowTimer);
    swallowTimer = 0;
  }
  let dropEdge = false;
  let rotateEdge = 0;
  let skillEdge = 0;
  let playerEdge = null;
  let pauseEdge = false;
  let dropHeld = false; // HUD 丢弃按钮被按住（鼠标 / 触屏都能按住连续丢，PRD §6.2）
  let crouchHeld = false; // HUD 下蹲按钮被按住（触屏；v0.8.0）
  // 下蹲用左 Ctrl（用户 2026-12-29 选定）。按住 Ctrl 时按 W 前进 = Ctrl+W，浏览器不允许网页拦截，会直接关标签页；
  // 所以按住 Ctrl 期间挂一个 beforeunload：关页面时先弹「离开此网站？」，正常关闭不受影响。
  let guardOn = false;
  function onBeforeUnload(e) {
    e.preventDefault();
    e.returnValue = '';
    return '';
  }
  function setGuard(on) {
    if (guardOn === on) return;
    guardOn = on;
    if (on) window.addEventListener('beforeunload', onBeforeUnload);
    else window.removeEventListener('beforeunload', onBeforeUnload);
  }
  // 按住 Ctrl 时把「能拦下来的」浏览器快捷键拦掉（存页面 / 书签 / 全选 / 打印 / 查找…）。
  // Ctrl+W / T / N 拦不了，只能靠上面那个离开确认兜底。
  const CTRL_SWALLOW = new Set([
    'KeyS', 'KeyD', 'KeyA', 'KeyG', 'KeyP', 'KeyF', 'KeyE', 'KeyQ', 'KeyX', 'KeyC', 'KeyZ', 'KeyV', 'KeyB',
    'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Space',
  ]);
  // 触屏一次触摸的状态（见下面「触屏作业」）：'pending' 按下未判定 / 'hold' 长按成立、连续作业中 / 'drag' 只转视角
  let touchId = null; // 落在画布上、正在作业 / 转视角的那根手指
  let touchX = 0;
  let touchY = 0;
  let touchPhase = 'idle';
  let holdTimer = 0;
  let tapEdge = false;

  function clearHold() {
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = 0;
    }
  }

  // —— 锁定状态机 ——
  let wantLock = false;
  let lockTry = 0; // 这一轮已经试了几次
  let lockTimer = 0;
  let lockedAt = 0; // 上次锁上的时刻（performance.now()）
  let glitchLeft = 1; // 抖动补锁还剩几次
  let pending = false; // 这一次请求还没出结果（promise 与 pointerlockerror 只认先到的那个）
  // 我们自己主动放开鼠标（打开暂停面板）到 pointerlockchange 到达之间的标记。
  // 浏览器放开鼠标是异步的：这段时间里玩家可能已经点了「继续」，那次放开不能当成「玩家按了 Esc」再弹一次暂停。
  let exitUntil = 0;

  function notify(locked, failed) {
    for (const cb of lockListeners) cb(locked, failed);
  }

  function attempt() {
    if (!wantLock || state.touch) return;
    if (document.pointerLockElement === canvas) return;
    clearTimeout(lockTimer);
    lockTimer = 0;
    pending = true;
    try {
      const p = canvas.requestPointerLock();
      if (p && typeof p.then === 'function') {
        p.then(
          () => {
            pending = false;
          },
          () => {
            if (pending) {
              pending = false;
              onFail();
            }
          },
        );
      }
    } catch {
      pending = false;
      onFail();
    }
  }

  function onFail() {
    if (!wantLock) return;
    lockTry++;
    if (lockTry < LOCK.retryMs.length) {
      lockTimer = setTimeout(attempt, LOCK.retryMs[lockTry]);
      return;
    }
    state.lockFailed = true;
    notify(false, true); // 第二个参数 = 锁定失败
  }

  const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
  window.addEventListener('keydown', (e) => {
    if (MOVE_KEYS.has(e.code)) e.preventDefault(); // 别让方向键滚动页面
    if (e.code === 'Tab') e.preventDefault(); // Tab 开关暂停面板，别把焦点挪走
    if (e.ctrlKey && !e.metaKey && CTRL_SWALLOW.has(e.code)) e.preventDefault(); // 下蹲用的是 Ctrl：别触发浏览器的存页面 / 书签 / 全选
    if (!e.repeat) {
      keys.add(e.code);
      if (e.code === 'KeyG') dropEdge = true;
      if (e.code === 'KeyQ') rotateEdge -= 1;
      if (e.code === 'KeyE') rotateEdge += 1;
      if (e.code === 'Digit1') skillEdge = 1;
      if (e.code === 'Digit2') skillEdge = 2;
      if (e.code === 'Digit3') skillEdge = 3;
      if (e.code === 'Digit4') skillEdge = 4; // 幽灵（v0.8.0）
      if (e.code === 'KeyF') playerEdge = 'insert';
      if (e.code === 'KeyP') playerEdge = 'play';
      if (e.code === 'KeyZ') playerEdge = 'prev';
      if (e.code === 'KeyX') playerEdge = 'next';
      if (e.code === 'ControlLeft' || e.code === 'ControlRight') setGuard(true); // 按住 Ctrl 期间关页面先问一句
      if (e.code === 'Tab') pauseEdge = true;
      // Esc：锁定时浏览器会自己收走鼠标并触发 pointerlockchange（那边负责开面板），这里只管未锁定时
      if (e.code === 'Escape' && !state.locked) pauseEdge = true;
    }
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code === 'ControlLeft' || e.code === 'ControlRight') {
      if (!keys.has('ControlLeft') && !keys.has('ControlRight')) setGuard(false);
    }
  });
  window.addEventListener('blur', () => {
    keys.clear();
    state.primary = false;
    press = null;
    dropHeld = false; // 窗口失焦时收不到 pointerup，别让丢弃一直连发
    crouchHeld = false;
    setGuard(false);
    clearHold();
    touchPhase = 'idle';
    touchId = null;
  });
  // 滚轮挂在 window 上：鼠标停在手牌栏 / 进度条这些 HUD 元素上时也能轮换
  window.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (e.deltaY !== 0) rotateEdge += e.deltaY > 0 ? 1 : -1;
    },
    { passive: false },
  );

  // 触屏 / 鼠标：记下最近一次按下的来源（pointer 事件先于兼容的 mouse 事件）
  canvas.addEventListener('pointerdown', (e) => {
    state.touch = e.pointerType === 'touch';
  });

  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (swallowPress) return; // 这一下只用来跳过开场动画，不算作业（也不补锁）
    if (wantLock && !state.locked && !state.touch) {
      // 补锁：这一下只用来锁鼠标，不算作业（否则会误捡 / 误摆）。
      // 已经确认锁不上的环境（lockFailed）不吞这一下：照常作业，同时顺手再试一轮。
      const fresh = !state.lockFailed;
      lockTry = 0;
      attempt();
      if (fresh) return;
    }
    state.primary = true;
    state.primaryPressed = true;
    press = state.locked ? null : { x: e.clientX, y: e.clientY, cancelled: false };
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button !== 0) return;
    endSwallow();
    if (state.primary) {
      state.primary = false;
      state.primaryReleased = true;
    }
    press = null;
  });
  document.addEventListener('mousemove', (e) => {
    if (state.locked) {
      state.lookDX += e.movementX;
      state.lookDY += e.movementY;
      return;
    }
    if (!press) return;
    if (press.cancelled) {
      state.lookDX += e.movementX;
      state.lookDY += e.movementY;
    } else if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > ACTIONS.dragPx) {
      // 按下后拖动：转为转视角，停止连续作业（这一下的位移不计入视角）
      press.cancelled = true;
      state.primary = false;
      state.primaryCancelled = true;
    }
  });
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === canvas;
    const was = state.locked;
    state.locked = locked;
    if (locked) {
      lockedAt = performance.now();
      lockTry = 0;
      pending = false;
      exitUntil = 0;
      state.lockFailed = false;
      clearTimeout(lockTimer);
      lockTimer = 0;
      if (!was) notify(true, false);
      return;
    }
    state.primary = false;
    press = null;
    if (was && performance.now() < exitUntil) {
      // 我们自己放开的鼠标：外部（setPause）已经知道，不再通知；
      // 如果玩家在这期间又要锁（快速「暂停 → 继续」），现在补发一次请求
      exitUntil = 0;
      if (wantLock) attempt();
      return;
    }
    if (was && wantLock && glitchLeft > 0 && performance.now() - lockedAt < LOCK.glitchMs) {
      // 刚锁上就被收走：当成抖动补一次，不告诉外部（外部会当成「玩家按了 Esc」而弹暂停面板）
      glitchLeft--;
      attempt();
      return;
    }
    if (was) notify(false, false);
  });
  document.addEventListener('pointerlockerror', () => {
    if (!pending) return;
    pending = false;
    onFail();
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // —— 触屏作业（M7；2026-12-29 修：按下不再立刻作业）——
  // 浏览器的兼容 mousedown 要等松手才派发，「按住连续作业」在触屏上必须听 touch。
  // 触屏的「按下」既可能是轻点、也可能是长按或拖动转视角，所以按下时**不作业**：
  //   · 移动超过 TOUCH.dragPx → 这次触摸只转视角，从头到尾不拿不放（修掉「调整镜头时误拿 / 误放」）；
  //   · 按住不动满 TOUCH.longPressMs → 进入连续作业（第一下立刻执行，之后每 0.12 s 一次）；
  //   · 在那之前松手 → 轻点：松手这一帧执行一次作业。
  canvas.addEventListener(
    'touchstart',
    (e) => {
      e.preventDefault(); // 阻止兼容 mouse 事件与页面滚动
      state.touch = true;
      if (swallowPress) return; // 这一下只用来跳过开场动画，不算作业（也不进入长按 / 轻点判定）
      if (touchId !== null) return; // 只认第一根落在画布上的手指（第二根忽略）
      const t = e.changedTouches[0];
      touchId = t.identifier;
      touchX = t.clientX;
      touchY = t.clientY;
      touchPhase = 'pending'; // 按下先不作业：等判定是轻点、长按还是拖动
      press = { x: t.clientX, y: t.clientY, cancelled: false };
      clearHold();
      holdTimer = setTimeout(() => {
        holdTimer = 0;
        if (touchPhase !== 'pending' || touchId === null) return;
        touchPhase = 'hold'; // 长按成立：进入连续作业（第一下立刻执行）
        state.primary = true;
        state.primaryPressed = true;
      }, TOUCH.longPressMs);
    },
    { passive: false },
  );
  canvas.addEventListener(
    'touchmove',
    (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier !== touchId) continue;
        if (touchPhase === 'drag') {
          state.lookDX += t.clientX - touchX;
          state.lookDY += t.clientY - touchY;
        } else if (press && Math.hypot(t.clientX - press.x, t.clientY - press.y) > TOUCH.dragPx) {
          // 拖动：这次触摸只转视角，从头到尾不作业（这一下的位移不计入视角）
          if (touchPhase === 'hold' && state.primary) {
            state.primary = false;
            state.primaryCancelled = true;
          }
          touchPhase = 'drag';
          clearHold();
          press.cancelled = true;
        }
        touchX = t.clientX;
        touchY = t.clientY;
      }
    },
    { passive: false },
  );
  const endTouch = (e, allowTap) => {
    e.preventDefault();
    endSwallow(); // 跳过开场的那一下触摸到此结束（没被立牌的那次触摸不受影响：touchId 对不上，下面直接 continue）
    for (const t of e.changedTouches) {
      if (t.identifier !== touchId) continue;
      touchId = null;
      clearHold();
      if (touchPhase === 'pending') {
        if (allowTap) tapEdge = true; // 轻点：松手这一帧执行一次作业
      } else if (touchPhase === 'hold' && state.primary) {
        state.primary = false;
        state.primaryReleased = true;
      }
      touchPhase = 'idle';
      press = null;
    }
  };
  canvas.addEventListener('touchend', (e) => endTouch(e, true), { passive: false });
  canvas.addEventListener('touchcancel', (e) => endTouch(e, false), { passive: false });

  let stick = null; // 虚拟摇杆（src/input/touch.js），由外部注入

  return {
    state,
    poll() {
      let x = 0;
      let z = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) z += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) z -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
      if (stick && stick.active) {
        // 摇杆与键盘相加后夹到 [-1, 1]
        x = Math.max(-1, Math.min(1, x + stick.x));
        z = Math.max(-1, Math.min(1, z + stick.y));
      }
      state.moveX = x;
      state.moveZ = z;
      state.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || !!(stick && stick.sprint);
      state.drop = keys.has('KeyG') || dropHeld;
      state.dropPressed = dropEdge;
      state.tap = tapEdge;
      tapEdge = false;
      state.rotate = Math.sign(rotateEdge);
      state.skill = skillEdge;
      state.player = playerEdge;
      // 下蹲（v0.8.0）：左 Ctrl（用户选定）+ C（别名，规避 Ctrl+W）+ 触屏按钮
      state.crouch = crouchHeld || keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyC');
      state.pause = pauseEdge;
      rotateEdge = 0;
      skillEdge = 0;
      playerEdge = null;
      pauseEdge = false;
    },
    endFrame() {
      state.lookDX = 0;
      state.lookDY = 0;
      state.primaryPressed = false;
      state.primaryReleased = false;
      state.primaryCancelled = false;
      state.dropPressed = false;
      state.tap = false;
      dropEdge = false;
    },
    /** HUD 上的丢弃按钮：点一下 = 丢一张（键盘回车 / 脚本 click 用） */
    tapDrop() {
      dropEdge = true;
    },
    /**
     * HUD 上的丢弃按钮被按住 / 松开（M7）：按下立刻丢栈顶一张并进入按住连续丢，松开结束。
     * 触屏上没有 G 键，PRD §6.2 要求「HUD 丢弃按钮；按住连续丢」，所以按钮必须能按住。
     */
    holdDrop(on) {
      dropHeld = !!on;
      if (on) dropEdge = true;
    },
    /** HUD 上的下蹲按钮被按住 / 松开（v0.8.0，触屏用）：按住下蹲、松手站起 */
    holdCrouch(on) {
      crouchHeld = !!on;
    },
    /** 注入虚拟摇杆（M7）：{ x, y, sprint, active } */
    setStick(s) {
      stick = s;
    },
    /**
     * 接下来这一下按下不算作业（v0.9.0：开场动画的「点一下画面跳过」）。
     * 必须在 pointerdown 阶段调用（它早于 mousedown / touchstart）；松手或 700 ms 后自动恢复。
     */
    swallowNextPress() {
      swallowPress = true;
      clearTimeout(swallowTimer);
      swallowTimer = setTimeout(endSwallow, 700);
    },
    /** 想要锁定鼠标（进入店铺 / 关闭暂停面板时调用）；触屏直接忽略 */
    requestLock() {
      if (state.touch) return;
      wantLock = true;
      lockTry = 0;
      glitchLeft = 1;
      state.lockFailed = false;
      attempt();
    },
    /** 放开鼠标（打开暂停面板时调用）：之后不再自动重试 */
    exitLock() {
      wantLock = false;
      clearTimeout(lockTimer);
      lockTimer = 0;
      pending = false;
      if (document.pointerLockElement === canvas) {
        exitUntil = performance.now() + 1000; // 等 pointerlockchange 到达这段时间里，别把这次放开当成玩家按 Esc
        document.exitPointerLock();
      }
    },
    onLockChange(cb) {
      lockListeners.push(cb);
    },
  };
}
