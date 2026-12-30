// 玩家等级与经验（v0.8.0）：纯函数，不碰任何运行状态。
// 经验 = 累计完成专辑数（everCount）；每升 1 级给 1 技能点。
// need(L) = round(needBase + (needTop − needBase) × (L − 1) / span)，封顶 needTop：
// 1 级升 2 级要 3 个专辑，34 级起固定 10 个（四个技能满级共需 35 点 ≈ 36 级、累计 224 个专辑）。

import { LEVEL } from '../config.js';

/** 从 level 级升到 level+1 级需要完成多少个专辑 */
export function needFor(level) {
  const k = Math.min(1, Math.max(0, (level - 1) / LEVEL.span));
  const raw = LEVEL.needBase + (LEVEL.needTop - LEVEL.needBase) * k;
  return Math.min(LEVEL.needTop, Math.max(LEVEL.needBase, Math.round(raw)));
}

/** 升到 level 级累计需要完成多少个专辑（1 级 = 0） */
export function albumsForLevel(level) {
  let sum = 0;
  for (let l = 1; l < level; l++) sum += needFor(l);
  return sum;
}

/** 累计完成 count 个专辑时是几级 */
export function levelOf(count) {
  let level = 1;
  let left = Math.max(0, count | 0);
  // needFor 至少 needBase（3），所以这个循环一定会结束
  while (left >= needFor(level)) {
    left -= needFor(level);
    level++;
  }
  return level;
}

/** 当前等级 + 距下一级的进度：{ level, need, done, left } */
export function levelProgress(count) {
  const level = levelOf(count);
  const need = needFor(level);
  const done = Math.max(0, count - albumsForLevel(level));
  return { level, need, done, left: Math.max(0, need - done) };
}
