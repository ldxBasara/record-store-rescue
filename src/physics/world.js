// 运行时物理：载入预计算的震后布局 → 3200 个刚体全部冻结；只有拿起 / 丢下时才局部解冻。
// 没有活跃刚体时完全不步进，所以玩家走路不触发任何物理（幽灵形态）。

import RAPIER from '@dimforge/rapier3d-compat';
import { REC, PHYS } from '../config.js';
import { staticBoxes } from './statics.js';

// 碰撞分组：高 16 位 = 自己属于哪些组，低 16 位 = 能和哪些组碰撞
const G_RECORD = 0x0001ffff;
const G_STATIC = 0x0002ffff;
const Q_RECORDS = 0xffff0001; // 射线查询：只命中唱片

let ready = null;
const initRapier = () => (ready ??= RAPIER.init());

/**
 * @param layout 货架布局（静态碰撞体用）
 * @param {Float32Array} poses 震后位姿，3200 × 7
 * @param {(r:number,x:number,y:number,z:number,qx:number,qy:number,qz:number,qw:number)=>void} onPose 位姿变化时写回渲染实例
 */
export async function createPhysics(layout, poses, onPose) {
  await initRapier();
  const n = poses.length / 7;
  const world = new RAPIER.World({ x: 0, y: PHYS.gravity, z: 0 });
  world.timestep = PHYS.dt;
  world.lengthUnit = PHYS.lengthUnit;
  world.numSolverIterations = PHYS.solverIters;

  for (const b of staticBoxes(layout)) {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid((b.max[0] - b.min[0]) / 2, (b.max[1] - b.min[1]) / 2, (b.max[2] - b.min[2]) / 2)
        .setTranslation((b.max[0] + b.min[0]) / 2, (b.max[1] + b.min[1]) / 2, (b.max[2] + b.min[2]) / 2)
        .setFriction(PHYS.friction)
        .setCollisionGroups(G_STATIC),
    );
  }

  const HX = REC.w / 2;
  const HY = REC.h / 2;
  const HZ = PHYS.colT / 2;
  const bodies = new Array(n);
  const byHandle = new Map();
  for (let r = 0; r < n; r++) {
    const o = r * 7;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(poses[o], poses[o + 1], poses[o + 2])
        .setRotation({ x: poses[o + 3], y: poses[o + 4], z: poses[o + 5], w: poses[o + 6] })
        .setLinearDamping(PHYS.linearDamping)
        .setAngularDamping(PHYS.angularDamping),
    );
    const col = world.createCollider(
      RAPIER.ColliderDesc.cuboid(HX, HY, HZ)
        .setDensity(1)
        .setFriction(PHYS.friction)
        .setRestitution(0)
        .setContactSkin(PHYS.contactSkin)
        .setCollisionGroups(G_RECORD),
      body,
    );
    bodies[r] = body;
    byHandle.set(col.handle, r);
  }
  world.step(); // 初始化宽阶段与射线查询结构（之后不再需要，除非有刚体活跃）

  const active = new Set(); // 当前解冻的唱片
  const calm = new Uint16Array(n);
  const age = new Uint16Array(n);
  const inWorld = new Uint8Array(n).fill(1);
  const stats = { stepMs: 0, active: 0, steps: 0, frozen: 0 };
  const zero = { x: 0, y: 0, z: 0 };
  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });

  function writePose(r) {
    const b = bodies[r];
    const t = b.translation();
    const q = b.rotation();
    onPose(r, t.x, t.y, t.z, q.x, q.y, q.z, q.w);
  }

  /** 把 (x, y, z) 周围柱体内的冻结唱片解冻 */
  function thawAround(x, y, z, radius = PHYS.thawRadius) {
    let count = 0;
    const r2 = radius * radius;
    for (let i = 0; i < n; i++) {
      if (!inWorld[i] || active.has(i)) continue;
      const t = bodies[i].translation();
      const dx = t.x - x;
      const dz = t.z - z;
      if (dx * dx + dz * dz > r2) continue;
      if (t.y < y - PHYS.thawDown || t.y > y + PHYS.thawUp) continue;
      bodies[i].setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      calm[i] = 0;
      age[i] = 0;
      active.add(i);
      count++;
    }
    return count;
  }

  return {
    world,
    stats,
    get activeCount() {
      return active.size;
    },

    /** 每帧调用一次：没有活跃刚体就直接返回 false */
    step() {
      if (active.size === 0) return false;
      const t0 = performance.now();
      world.step();
      stats.steps++;
      for (const r of active) {
        const b = bodies[r];
        age[r]++;
        let still;
        if (b.isSleeping()) still = true;
        else {
          const v = b.linvel();
          const w = b.angvel();
          still = Math.hypot(v.x, v.y, v.z) < PHYS.settleLinvel && Math.hypot(w.x, w.y, w.z) < PHYS.settleAngvel;
        }
        calm[r] = still ? calm[r] + 1 : 0;
        writePose(r);
        if (calm[r] >= PHYS.settleFrames || age[r] >= PHYS.maxActiveSteps) {
          // 落定：清速度、重新冻结
          b.setLinvel(zero, false);
          b.setAngvel(zero, false);
          b.setBodyType(RAPIER.RigidBodyType.Fixed, false);
          active.delete(r);
          stats.frozen++;
        }
      }
      stats.stepMs = performance.now() - t0;
      stats.active = active.size;
      return true;
    },

    /** 屏幕中心准星射线：返回最近命中的唱片 */
    castRay(ox, oy, oz, dx, dy, dz, maxDist) {
      ray.origin.x = ox; ray.origin.y = oy; ray.origin.z = oz;
      ray.dir.x = dx; ray.dir.y = dy; ray.dir.z = dz;
      const hit = world.castRay(ray, maxDist, true, undefined, Q_RECORDS);
      if (!hit) return null;
      const r = byHandle.get(hit.collider.handle);
      if (r === undefined) return null;
      return { index: r, dist: hit.timeOfImpact };
    },

    /** 读一张唱片当前位姿到 out（长度 7） */
    poseOf(r, out) {
      const t = bodies[r].translation();
      const q = bodies[r].rotation();
      out[0] = t.x; out[1] = t.y; out[2] = t.z;
      out[3] = q.x; out[4] = q.y; out[5] = q.z; out[6] = q.w;
      return out;
    },

    /**
     * 拿走一张（离开物理世界），并解冻它周围的唱片 → 局部塌落。
     * thaw = false 时只拿走不解冻（M6 演示在 16× 下用：同时活跃的刚体太多时不让它继续塌）
     */
    take(r, thaw = true) {
      if (!inWorld[r]) return 0;
      const t = bodies[r].translation();
      bodies[r].setEnabled(false);
      inWorld[r] = 0;
      active.delete(r);
      return thaw ? thawAround(t.x, t.y, t.z) : 0;
    },

    /** 丢下一张：以给定位姿与速度重新进入物理世界，并解冻落点周围的唱片 */
    drop(r, pose, vx, vy, vz) {
      const b = bodies[r];
      b.setEnabled(true);
      inWorld[r] = 1;
      b.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      b.setTranslation({ x: pose[0], y: pose[1], z: pose[2] }, true);
      b.setRotation({ x: pose[3], y: pose[4], z: pose[5], w: pose[6] }, true);
      b.setLinvel({ x: vx, y: vy, z: vz }, true);
      b.setAngvel(zero, true);
      calm[r] = 0;
      age[r] = 0;
      active.add(r);
      writePose(r);
      // 落点大致在前方 0.35 s 的位置
      const k = 0.35;
      return thawAround(pose[0] + vx * k, 0.15, pose[2] + vz * k, PHYS.thawRadius + 0.1);
    },

    /**
     * 重开 / 换一批 / 读档：按给定位姿与状态重置全部刚体。
     * 地面上的（state = 0）启用并冻结在 poses 给的位姿；其余（手牌 / 架上）离开物理世界。
     * 结束后步进一次刷新宽阶段与射线查询结构（全部 Fixed，不会动）。
     */
    reset(poses, state) {
      active.clear();
      for (let r = 0; r < n; r++) {
        const b = bodies[r];
        const o = r * 7;
        calm[r] = 0;
        age[r] = 0;
        if (state[r] === 0) {
          b.setEnabled(true);
          inWorld[r] = 1;
          b.setBodyType(RAPIER.RigidBodyType.Fixed, false);
          b.setTranslation({ x: poses[o], y: poses[o + 1], z: poses[o + 2] }, false);
          b.setRotation({ x: poses[o + 3], y: poses[o + 4], z: poses[o + 5], w: poses[o + 6] }, false);
          b.setLinvel(zero, false);
          b.setAngvel(zero, false);
          writePose(r);
        } else {
          b.setEnabled(false);
          inWorld[r] = 0;
        }
      }
      world.step();
      stats.active = 0;
    },

    /** 把还没落定的唱片推进到全部落定（存档前调用，免得存下悬在半空的唱片）；返回步数 */
    settle(maxSteps = 600) {
      let steps = 0;
      while (active.size > 0 && steps < maxSteps) {
        this.step();
        steps++;
      }
      return steps;
    },
  };
}
