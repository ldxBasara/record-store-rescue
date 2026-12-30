// 唱片机（v0.3.0）：放入 / 取出、播放 / 暂停、上一曲 / 下一曲。
//
// 一张唱片进了唱片机就离开世界（新状态 IN_TURNTABLE：不在物理世界、不在架上、不在手牌里），
// 直到被取出来为止。不取出来就一直循环播放同一张专辑的曲目。
// 「上一曲 / 下一曲」只换曲目，不动任何一张唱片的状态（唱片还是那一张）。
// 四个动作都要求玩家站在唱片机旁边（距离 ≤ TURNTABLE.reach）。

import { COUNTER, HAND, TURNTABLE } from '../config.js';
import { IN_HAND, IN_TURNTABLE } from './state.js';
import { composeTrack } from '../audio/music.js';
import { albumPalette } from '../gfx/pixel-art.js';

export function createTurntable({ catalog, state, hand, records, flights, hud, view, music, player, handAnchor }) {
  let record = -1; // 唱片机里那张唱片（-1 = 空）
  let seq = 0; // 正在播的曲目（专辑内序号，0 起）
  let playing = false;
  let busy = false; // 唱片正在飞进 / 飞出唱片机：这一小段时间不接受播放类按键
  let near = false;

  const from = new Float32Array(7);
  // 唱片落在唱盘上的位姿：平躺、封面朝上（绕 X 轴转 -90°）
  const platter = new Float32Array([
    TURNTABLE.x,
    COUNTER.h + COUNTER.top + TURNTABLE.base.h + TURNTABLE.platter.h + 0.006,
    TURNTABLE.z,
    -Math.SQRT1_2,
    0,
    0,
    Math.SQRT1_2,
  ]);

  const albumOf = (r) => catalog.albums[catalog.recordToAlbum[r]];
  const label = () => `${albumOf(record).label}-${seq + 1}`;

  function showDisc() {
    view.setDiscLabel(albumPalette(albumOf(record)).c1);
    view.setSleeve(record);
    view.disc.visible = true;
  }

  function startTrack() {
    music.play(composeTrack(albumOf(record).seed, seq));
  }

  /** 放进一张：手牌栈顶那张离开世界，飞到唱盘上，落到位就开始播 */
  function insert() {
    if (!near) {
      hud.toast('走近柜台上的唱片机再用');
      return false;
    }
    if (record >= 0) return eject();
    const r = hand.pop();
    if (r < 0) {
      hud.toast('手上没有唱片，先捡一张再来');
      return false;
    }
    const start = records.isHidden(r) ? handAnchor() : records.poseOf(r, from);
    flights.cancel(r);
    state[r] = IN_TURNTABLE;
    record = r;
    seq = catalog.recordToSeq[r];
    playing = true; // 落到位就开始播
    busy = true;
    flights.start(r, start, () => platter, TURNTABLE.insertFly, () => {
      busy = false;
      if (record !== r) return; // 飞行途中被取走了
      records.hide(r);
      showDisc();
      startTrack();
    });
    hud.setHand(hand);
    return true;
  }

  /** 取出来：唱片回到手牌栈顶，音乐会停 */
  function eject() {
    if (record < 0) return false;
    if (hand.size() >= HAND.max) {
      hud.toast(`手牌已满 ${HAND.max} 张，先摆上货架或按 G 丢弃`);
      return false;
    }
    const r = record;
    music.stop();
    playing = false;
    record = -1;
    view.setSleeve(-1);
    view.disc.visible = false;
    const start = records.isHidden(r) ? platter : records.poseOf(r, from);
    flights.cancel(r);
    state[r] = IN_HAND;
    hand.push(r);
    busy = true;
    flights.start(r, start, handAnchor, TURNTABLE.insertFly, () => {
      busy = false;
      records.hide(r);
    });
    hud.setHand(hand);
    return true;
  }

  /** 播放 / 暂停（暂停时唱片停转、唱臂抬起；接着播时从这一首的开头再来） */
  function toggle() {
    if (!near) {
      hud.toast('走近柜台上的唱片机再用');
      return false;
    }
    if (record < 0) {
      hud.toast('唱片机是空的，先放一张唱片进去');
      return false;
    }
    if (busy) return false;
    playing = !playing;
    if (playing) startTrack();
    else music.pause();
    return true;
  }

  /** 上一曲 / 下一曲：在同一张专辑里循环切换；播 / 停状态保持不变 */
  function step(d) {
    if (!near || record < 0 || busy) return false;
    const size = albumOf(record).size;
    seq = (seq + d + size) % size;
    if (playing) startTrack();
    return true;
  }

  return {
    get record() {
      return record;
    },
    get seq() {
      return seq;
    },
    get playing() {
      return playing;
    },
    get near() {
      return near;
    },
    get busy() {
      return busy;
    },
    /** 键盘 / HUD 按钮入口：'insert' | 'play' | 'prev' | 'next' */
    command(a) {
      if (a === 'insert') return insert();
      if (a === 'play') return toggle();
      if (a === 'prev') return step(-1);
      if (a === 'next') return step(1);
      return false;
    },
    /** 每帧：更新「在不在旁边」；dt 只用来让唱片转起来（暂停时外面不调用） */
    update(dt, inp) {
      const p = player.state;
      near = Math.hypot(p.x - TURNTABLE.x, p.z - TURNTABLE.z) <= TURNTABLE.reach;
      if (inp && inp.player) this.command(inp.player);
      view.update(dt, playing && record >= 0 && !busy);
    },
    /** HUD 控制条要显示什么（按钮不禁用：点了没反应时用短提示说明原因） */
    hudInfo() {
      const has = record >= 0;
      return {
        visible: near,
        hasRecord: has,
        playing,
        insertLabel: has ? '取出' : '放入',
        playLabel: playing ? '暂停' : '播放',
        now: has ? `${playing ? '正在播放' : '已暂停'} ${label()} · ${albumOf(record).title}` : '唱片机是空的',
      };
    },
    /** 存档：唱片机里没有唱片时返回 null */
    serialize() {
      return record < 0 ? null : { r: record, seq, playing };
    },
    /** 读档：校验过的 { r, seq, playing } 或 null */
    restore(tt) {
      if (!tt) {
        this.reset();
        return;
      }
      record = tt.r;
      seq = tt.seq;
      playing = !!tt.playing;
      busy = false;
      records.hide(record);
      showDisc();
      if (playing) startTrack();
      else music.stop();
    },
    /** 重开 / 换一批：唱片机清空（那张唱片已经由调用方放回地面） */
    reset() {
      record = -1;
      seq = 0;
      playing = false;
      busy = false;
      music.stop();
      view.setSleeve(-1);
      view.disc.visible = false;
    },
  };
}
