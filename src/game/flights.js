// 唱片飞行：纯渲染插值，不进物理世界（拾起飞入手牌、摆放飞入槽位等）。
// 目标可以每帧求值（比如"手牌位置"跟着相机走）。

import * as THREE from 'three';

export function createFlights(records) {
  const list = [];
  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const q0 = new THREE.Quaternion();
  const q1 = new THREE.Quaternion();

  return {
    count: () => list.length,
    has: (r) => list.some((f) => f.r === r),
    /**
     * @param {number} r 唱片
     * @param {ArrayLike<number>} from 起始位姿 [x,y,z,qx,qy,qz,qw]
     * @param {() => number[]} to 目标位姿（每帧调用）
     * @param {number} dur 飞行时间（秒）
     * @param {() => void} [done] 到位回调
     * @param {number} [arc] 弧高（米）：中途额外抬高多少，用来越过货架（召唤用）
     */
    start(r, from, to, dur, done, arc = 0) {
      list.push({ r, from: Float32Array.from(from), to, t: 0, dur, done, arc });
    },
    /**
     * 折线路径飞行（M6 演示用）：从 from 出发依次经过 pts 里每个点。
     * @param {number} r 唱片
     * @param {ArrayLike<number>} from 起始位姿
     * @param {ArrayLike<number>[]} pts 途经点 / 终点（位姿数组，最后一个是终点）
     * @param {number[]} fracs 走到第 i 个点的路程比例（递增，最后一个是 1；长度 = pts.length）
     * @param {number} dur 飞行时间（秒）
     * @param {() => void} [done] 到位回调
     * @param {number} [rotEnd] 姿态在路程走到多少时转到位（默认 1 = 全程转）
     */
    startPath(r, from, pts, fracs, dur, done, rotEnd = 1) {
      list.push({
        r,
        from: Float32Array.from(from),
        pts: pts.map((p) => Float32Array.from(p)),
        fracs: fracs.slice(),
        rotEnd,
        t: 0,
        dur,
        done,
        path: true,
      });
    },
    /** 取消一张的飞行（不触发 done） */
    cancel(r) {
      const i = list.findIndex((f) => f.r === r);
      if (i >= 0) list.splice(i, 1);
    },
    /** 取消全部飞行（不触发 done）。读档 / 重开时用：之后调用方会把每张唱片摆到它该在的位置 */
    clear() {
      list.length = 0;
    },
    update(dt) {
      for (let i = list.length - 1; i >= 0; i--) {
        const f = list[i];
        f.t += dt;
        const k = Math.min(1, f.t / f.dur);
        const e = k * k * (3 - 2 * k); // 缓入缓出
        if (f.path) {
          // 折线：找到当前落在哪一段，整体一个缓动，途经点不停顿
          let seg = 0;
          while (seg < f.fracs.length - 1 && e > f.fracs[seg]) seg++;
          const f0 = seg === 0 ? 0 : f.fracs[seg - 1];
          const w = Math.min(1, Math.max(0, (e - f0) / (f.fracs[seg] - f0)));
          const a = seg === 0 ? f.from : f.pts[seg - 1];
          const b = f.pts[seg];
          p0.set(a[0], a[1], a[2]);
          p1.set(b[0], b[1], b[2]);
          p0.lerp(p1, w);
          const last = f.pts[f.pts.length - 1];
          const rk = f.rotEnd > 0 ? Math.min(1, e / f.rotEnd) : 1;
          q0.set(f.from[3], f.from[4], f.from[5], f.from[6]);
          q1.set(last[3], last[4], last[5], last[6]);
          q0.slerp(q1, rk);
          records.setPose(f.r, p0.x, p0.y, p0.z, q0.x, q0.y, q0.z, q0.w);
          if (k >= 1) {
            list.splice(i, 1);
            if (f.done) f.done();
          }
          continue;
        }
        const to = f.to();
        p0.set(f.from[0], f.from[1], f.from[2]);
        p1.set(to[0], to[1], to[2]);
        p0.lerp(p1, e);
        if (f.arc) p0.y += f.arc * Math.sin(Math.PI * e); // 弧线：中途抬高，两端不动
        q0.set(f.from[3], f.from[4], f.from[5], f.from[6]);
        q1.set(to[3], to[4], to[5], to[6]);
        q0.slerp(q1, e);
        records.setPose(f.r, p0.x, p0.y, p0.z, q0.x, q0.y, q0.z, q0.w);
        if (k >= 1) {
          list.splice(i, 1);
          if (f.done) f.done();
        }
      }
    },
  };
}
