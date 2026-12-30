// 确定性伪随机：同一个种子永远给出同一串数。游戏里所有"随机"都走这里，
// 这样重开、读档、离线校验脚本得到的布局与封面完全一致。

/** mulberry32：32 位状态的小型 PRNG，返回 [0,1) 的函数 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 把若干整数混成一个 32 位种子（FNV-1a 变体 + 两轮雪崩） */
export function hash32(...ints) {
  let h = 0x811c9dc5;
  for (const v of ints) {
    h ^= v >>> 0;
    h = Math.imul(h, 0x01000193);
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    h ^= h >>> 15;
  }
  return h >>> 0;
}

/** 从数组里按 rng 挑一个 */
export const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];

/** [a,b] 闭区间整数 */
export const randInt = (rng, a, b) => a + Math.floor(rng() * (b - a + 1));

/** 洗牌（原地，Fisher–Yates） */
export function shuffle(rng, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = arr[i];
    arr[i] = arr[j];
    arr[j] = t;
  }
  return arr;
}
