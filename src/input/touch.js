// 虚拟摇杆（M7）：左下角的 DOM 圆盘，触屏专用。
// 输出 x / y ∈ [-1, 1]（y 向上为正 = 前进）与 sprint（推到外圈）。
// 摇杆自己处理 touch 事件（passive: false），落在它上面的手指不会传到画布。

import { TOUCH } from '../config.js';

export function createStick(root, knob) {
  const st = { x: 0, y: 0, sprint: false, active: false };
  let id = null; // 正在推摇杆的那根手指
  let cx = 0;
  let cy = 0;
  let travel = 1; // 摇杆头中心能离底座中心多远（px）

  const place = (dx, dy) => {
    knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
  };

  function move(t) {
    let dx = t.clientX - cx;
    let dy = t.clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > travel) {
      dx = (dx / len) * travel;
      dy = (dy / len) * travel;
    }
    place(dx, dy);
    st.x = dx / travel;
    st.y = -dy / travel; // 屏幕上向上推 = 前进
    st.sprint = Math.hypot(st.x, st.y) >= TOUCH.sprintAt;
  }

  function begin(t) {
    const r = root.getBoundingClientRect();
    cx = r.left + r.width / 2;
    cy = r.top + r.height / 2;
    travel = Math.max(1, r.width / 2 - TOUCH.stickKnob / 2 - TOUCH.knobPad);
    id = t.identifier;
    st.active = true;
    move(t);
  }

  function end() {
    id = null;
    st.active = false;
    st.x = 0;
    st.y = 0;
    st.sprint = false;
    place(0, 0);
  }

  root.addEventListener(
    'touchstart',
    (e) => {
      e.preventDefault();
      if (id === null) begin(e.changedTouches[0]);
    },
    { passive: false },
  );
  root.addEventListener(
    'touchmove',
    (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) if (t.identifier === id) move(t);
    },
    { passive: false },
  );
  const onEnd = (e) => {
    e.preventDefault(); // 别让浏览器在松手后补发兼容 mouse 事件（那会打断画布上另一根手指的按住作业）
    for (const t of e.changedTouches) if (t.identifier === id) end();
  };
  root.addEventListener('touchend', onEnd, { passive: false });
  root.addEventListener('touchcancel', onEnd, { passive: false });

  return st;
}
