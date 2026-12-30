// 准星目标解析：地上的唱片（Rapier 射线）与货架槽位（射线 × 封面平面解析）取最近。
// 货架整体（地柜 / 顶板 / 端板 / 标签条 / 展示牌）会挡住后面的东西，但只有槽位才是可操作的目标。

import { rayShelf, resolveSlot, recordAtCellSlot } from '../data/layout.js';
import { PLAYER } from '../config.js';

export function createAim(layout, physics) {
  // kind: 'none' | 'record'（地上的唱片）| 'slot'（架上的槽位：空 = 可摆放，占用 = 可取回）
  // area: 命中货架的哪一块——'slot' / 'label' / 'display' / 'body'（地柜、顶板、端板）/ ''（没打到货架）
  const target = { kind: 'none', index: -1, slot: -1, dist: 0, face: -1, area: '' };

  return {
    target,
    /** 解析一条射线指向的目标（屏幕中心准星每帧调用一次） */
    resolve(ox, oy, oz, dx, dy, dz, reach = PLAYER.reach) {
      target.kind = 'none';
      target.index = -1;
      target.slot = -1;
      target.dist = 0;
      target.face = -1;
      target.area = '';

      // 最近的货架面（任何区域都算挡住）
      let hit = null;
      let face = null;
      for (const f of layout.faces) {
        const h = rayShelf(f, ox, oy, oz, dx, dy, dz, reach);
        if (h && (!hit || h.t < hit.t)) {
          hit = h;
          face = f;
        }
      }
      // 地上的唱片：只找货架之前的那一段
      const rec = physics.castRay(ox, oy, oz, dx, dy, dz, hit ? Math.min(reach, hit.t) : reach);
      if (rec) {
        target.kind = 'record';
        target.index = rec.index;
        target.dist = rec.dist;
        return target;
      }
      if (!hit) return target;
      target.dist = hit.t;
      target.face = face.index;
      if (!hit.inside) {
        target.area = 'body';
        return target;
      }
      const rs = resolveSlot(layout, face, hit.u, hit.v);
      target.area = rs.area;
      if (rs.area === 'slot') {
        target.kind = 'slot';
        target.slot = recordAtCellSlot(layout, rs.cell, rs.k);
      }
      return target;
    },
  };
}
