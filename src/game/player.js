// 第一人称行走 + 解析碰撞。
// 玩家是幽灵：只和墙、货架、道具这些静态 AABB 碰撞，不进物理世界，走路不会惊动任何一张唱片。

import { PLAYER, CROUCH } from '../config.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function createPlayer(camera, layout) {
  const s = {
    x: PLAYER.start.x,
    z: PLAYER.start.z,
    yaw: Math.atan2(PLAYER.start.x, PLAYER.start.z), // 面朝店中心
    pitch: 0,
    crouch: 0, // 0 = 站立，1 = 完全蹲下（v0.8.0；按住下蹲、松手站起）
  };

  /** 把玩家圆（半径 r）从所有碰撞体里推出来，并夹在店内 */
  function resolve() {
    const r = PLAYER.radius;
    const b = layout.bounds;
    s.x = clamp(s.x, b.minX + r, b.maxX - r);
    s.z = clamp(s.z, b.minZ + r, b.maxZ - r);
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const c of layout.colliders) {
        const cx = clamp(s.x, c.minX, c.maxX);
        const cz = clamp(s.z, c.minZ, c.maxZ);
        const dx = s.x - cx;
        const dz = s.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-10) {
          const d = Math.sqrt(d2);
          s.x = cx + (dx / d) * r;
          s.z = cz + (dz / d) * r;
        } else {
          // 圆心已经在碰撞体里：沿最近的面推出去
          const l = s.x - c.minX;
          const rr = c.maxX - s.x;
          const t = s.z - c.minZ;
          const bb = c.maxZ - s.z;
          const m = Math.min(l, rr, t, bb);
          if (m === l) s.x = c.minX - r;
          else if (m === rr) s.x = c.maxX + r;
          else if (m === t) s.z = c.minZ - r;
          else s.z = c.maxZ + r;
        }
        moved = true;
      }
      if (!moved) break;
    }
  }

  function update(dt, input) {
    s.yaw -= input.lookDX * PLAYER.lookSens;
    s.pitch = clamp(s.pitch - input.lookDY * PLAYER.lookSens, -PLAYER.pitchMax, PLAYER.pitchMax);

    // 下蹲（v0.8.0）：按住下蹲、松手站起；眼高在站立与下蹲之间插值
    const want = input.crouch ? 1 : 0;
    if (s.crouch !== want) {
      const step = CROUCH.rate * dt;
      s.crouch = want > s.crouch ? Math.min(1, s.crouch + step) : Math.max(0, s.crouch - step);
    }

    let f = input.moveZ; // 前 +1 / 后 -1
    let r = input.moveX; // 右 +1 / 左 -1
    const len = Math.hypot(f, r);
    if (len < 1e-6) return;
    if (len > 1) {
      f /= len;
      r /= len;
    }
    const dist = (input.sprint ? PLAYER.sprint : PLAYER.walk) * dt;
    const sin = Math.sin(s.yaw);
    const cos = Math.cos(s.yaw);
    const mx = (-sin * f + cos * r) * dist;
    const mz = (-cos * f - sin * r) * dist;
    // 分小步走，避免一步跨过薄碰撞体
    const steps = Math.max(1, Math.ceil(Math.hypot(mx, mz) / 0.08));
    for (let i = 0; i < steps; i++) {
      s.x += mx / steps;
      s.z += mz / steps;
      resolve();
    }
  }

  function apply() {
    // 眼高：站立 PLAYER.eye → 下蹲 CROUCH.eye
    camera.position.set(s.x, PLAYER.eye + (CROUCH.eye - PLAYER.eye) * s.crouch, s.z);
    camera.rotation.set(s.pitch, s.yaw, 0);
  }

  return {
    state: s,
    update,
    apply,
    resolve,
    /** 直接摆到某个位置（调试 / 读档用） */
    setPose(x, z, yaw = s.yaw, pitch = s.pitch) {
      s.x = x;
      s.z = z;
      s.yaw = yaw;
      s.pitch = pitch;
      resolve();
      apply();
    },
  };
}
