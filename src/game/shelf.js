// 货架占用模型：3200 个槽位。槽位 s 的"正确唱片"就是唱片 s（专辑首张序号 + 槽位序号），
// 所以"放对"只需要比较两个整数。放错也允许：占位、标红、不计进度、可取回。

import { IN_HAND, SLOT_OK, SLOT_BAD } from './state.js';

export function createShelf(layout, state) {
  const n = state.length;
  const { catalog } = layout;
  const occupant = new Int16Array(n).fill(-1); // 槽位 s 上放的是哪张唱片（-1 = 空）
  const slotOf = new Int16Array(n).fill(-1); // 唱片 r 现在在哪个槽位（-1 = 不在架上）
  const albumDone = new Uint8Array(catalog.albums.length);
  const stats = { ok: 0, bad: 0, albums: 0, badPlaces: 0, wrongRecords: 0 }; // v0.9.1 追评：后两个给结算用
  const everWrong = new Uint8Array(n); // 这张唱片有没有放错过（至少一次）

  /** 重新判定一个专辑是否全部正确归位；返回标记是否变了 */
  function refreshAlbum(a) {
    const album = catalog.albums[a];
    let all = true;
    for (let k = 0; k < album.size; k++) {
      if (state[album.first + k] !== SLOT_OK) {
        all = false;
        break;
      }
    }
    const was = albumDone[a];
    albumDone[a] = all ? 1 : 0;
    if (all && !was) stats.albums++;
    else if (!all && was) stats.albums--;
    return albumDone[a] !== was;
  }

  return {
    occupant,
    slotOf,
    albumDone,
    stats,
    /** 槽位 s 是不是空的 */
    isEmpty: (s) => occupant[s] < 0,
    /** 专辑 a 是否已全部正确归位 */
    isDone: (a) => albumDone[a] === 1,

    /** 把唱片 r 放进空槽位 s（对错都允许）。返回 { ok, album } 或 null（槽位被占 / 唱片已在架上） */
    place(r, s) {
      if (occupant[s] >= 0 || slotOf[r] >= 0) return null;
      occupant[s] = r;
      slotOf[r] = s;
      const ok = s === r;
      state[r] = ok ? SLOT_OK : SLOT_BAD;
      if (ok) stats.ok++;
      else {
        stats.bad++;
        stats.badPlaces++;
        if (!everWrong[r]) {
          everWrong[r] = 1;
          stats.wrongRecords++;
        }
      }
      const a = catalog.recordToAlbum[r];
      const changed = refreshAlbum(a);
      return { ok, album: a, albumChanged: changed };
    },

    /** 把唱片 r 从架上取下（回到手牌）。返回 { slot, wasOk, album, albumChanged } 或 null */
    lift(r) {
      const s = slotOf[r];
      if (s < 0) return null;
      const wasOk = state[r] === SLOT_OK;
      occupant[s] = -1;
      slotOf[r] = -1;
      state[r] = IN_HAND;
      if (wasOk) stats.ok--;
      else stats.bad--;
      const a = catalog.recordToAlbum[r];
      const changed = refreshAlbum(a);
      return { slot: s, wasOk, album: a, albumChanged: changed };
    },

    /** 重开 / 换一批：清空全部占用与计数 */
    reset() {
      occupant.fill(-1);
      slotOf.fill(-1);
      albumDone.fill(0);
      stats.ok = 0;
      stats.bad = 0;
      stats.albums = 0;
      stats.badPlaces = 0;
      stats.wrongRecords = 0;
      everWrong.fill(0);
    },

    /**
     * 读档：按「唱片 → 槽位」表重建占用（state 字节由调用方先写好）。
     * 只认 state 为槽位正确 / 槽位错误的唱片，其余一律视为不在架上。
     */
    restore(slotOfSaved) {
      occupant.fill(-1);
      slotOf.fill(-1);
      albumDone.fill(0);
      stats.ok = 0;
      stats.bad = 0;
      stats.albums = 0;
      stats.badPlaces = 0;
      stats.wrongRecords = 0;
      everWrong.fill(0);
      for (let r = 0; r < n; r++) {
        const s = slotOfSaved[r];
        if (s < 0 || s >= n || occupant[s] >= 0) continue;
        if (state[r] !== SLOT_OK && state[r] !== SLOT_BAD) continue;
        occupant[s] = r;
        slotOf[r] = s;
        if (state[r] === SLOT_OK) stats.ok++;
        else stats.bad++;
      }
      for (let a = 0; a < albumDone.length; a++) refreshAlbum(a);
    },
  };
}
