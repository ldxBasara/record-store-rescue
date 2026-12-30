// 旋律合成（v0.3.0）：每张唱片一首曲子，由（专辑种子, 序号）确定性生成，WebAudio 实时调度。
//
// 作曲规则（都是为了「听起来是音乐，而不是噪音」）：
//   · 调式取大调 / 自然小调 / 多利亚 / 混合利底亚；和弦按调内三度叠出来，自动得到大 / 小三和弦，
//     出现减三和弦的进行会被换掉
//   · 8 小节 = 两个 4 小节乐句，循环播放；第二乐句是第一乐句的模进（整体抬高或压低一级）
//   · 旋律是动机式的：先生成一小节节奏型 + 级进轮廓，后面的小节重复 / 变化
//   · 强拍（1、3 拍）落在当前和弦的和弦音上，弱拍走级进经过音；末小节收在主音上
//   · 低音走根音 / 五音；长音铺底；分解和弦只在第二乐句出现（把情绪推上去）
// 全部是振荡器 + 包络，没有噪声源，也没有外部音频文件。

import { mulberry32, hash32 } from '../util/rng.js';
import { MUSIC } from '../config.js';

const MODES = [
  { name: '大调', steps: [0, 2, 4, 5, 7, 9, 11] },
  { name: '自然小调', steps: [0, 2, 3, 5, 7, 8, 10] },
  { name: '多利亚', steps: [0, 2, 3, 5, 7, 9, 10] },
  { name: '混合利底亚', steps: [0, 2, 4, 5, 7, 9, 10] },
];

// 4 小节和弦进行（调内级数，0 = 主和弦）
const PROGRESSIONS = [
  [0, 5, 3, 4],
  [0, 3, 4, 0],
  [0, 4, 5, 3],
  [0, 5, 1, 4],
  [0, 2, 3, 4],
  [0, 3, 0, 4],
  [5, 3, 0, 4],
  [0, 4, 0, 5],
  [0, 3, 5, 4],
  [0, 2, 5, 4],
];

// 一小节 4 拍里的节奏型：[起始拍, 时值]
const RHYTHMS = [
  [[0, 1], [1, 1], [2, 1], [3, 1]],
  [[0, 1], [1, 0.5], [1.5, 0.5], [2, 1], [3, 1]],
  [[0, 1.5], [1.5, 0.5], [2, 1], [3, 1]],
  [[0, 0.5], [0.5, 0.5], [1, 1], [2, 1], [3, 1]],
  [[0, 1], [1, 1], [2, 0.5], [2.5, 0.5], [3, 1]],
  [[0, 2], [2, 1], [3, 1]],
  [[0, 1], [1, 1], [2, 2]],
  [[0, 0.5], [0.5, 0.5], [1, 0.5], [1.5, 0.5], [2, 1], [3, 1]],
  [[0, 1.5], [1.5, 1.5], [3, 1]],
];

const wrap7 = (d) => ((d % 7) + 7) % 7;
const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** 这个级数上的三和弦是不是减三和弦（根音到三音 3 个半音、到五音 6 个半音） */
function isDiminished(mode, deg) {
  const third = (mode.steps[wrap7(deg + 2)] - mode.steps[wrap7(deg)] + 12) % 12;
  const fifth = (mode.steps[wrap7(deg + 4)] - mode.steps[wrap7(deg)] + 12) % 12;
  return third === 3 && fifth === 6;
}

/**
 * 谱一首曲子。
 * @param {number} albumSeed 专辑种子（catalog.albums[a].seed）
 * @param {number} seq 专辑内序号（0 起）
 * @returns {{bpm:number,beat:number,bars:number,beatsPerBar:number,duration:number,mode:string,tonicPc:number,
 *            chords:number[],notes:Array<{t:number,dur:number,midi:number,vel:number,voice:string}>}}
 */
export function composeTrack(albumSeed, seq) {
  const rnd = mulberry32(hash32(albumSeed >>> 0, 0x6d7573 + (seq | 0))); // "mus"
  const mode = MODES[Math.floor(rnd() * MODES.length)];
  const tonicPc = Math.floor(rnd() * 12);
  const bpm = 76 + Math.floor(rnd() * 53); // 76..128
  const beat = 60 / bpm;
  const leadTonic = 60 + tonicPc; // 主音在 C4..B4
  const bassTonic = 36 + tonicPc; // 低八度

  // 和弦进行：挑一个不含减三和弦的
  let prog = PROGRESSIONS[0];
  for (let tries = 0; tries < 24; tries++) {
    const p = PROGRESSIONS[Math.floor(rnd() * PROGRESSIONS.length)];
    if (p.every((d) => !isDiminished(mode, d))) {
      prog = p;
      break;
    }
  }
  const chords = [];
  for (let b = 0; b < MUSIC.bars; b++) chords.push(b === MUSIC.bars - 1 ? 0 : prog[b % prog.length]); // 末小节回主和弦

  const degToMidi = (deg) => leadTonic + 12 * Math.floor(deg / 7) + mode.steps[wrap7(deg)];
  const chordDegrees = (deg) => [wrap7(deg), wrap7(deg + 2), wrap7(deg + 4)];

  // 旋律的音域与最大跳进：级数 0..9（约一个八度加三度），相邻两个音最多隔 MAX_LEAP 级（约一个六度）。
  // 没有这个限制时，第二乐句的模进会把旋律整段拉回开头，出现两个八度的大跳——听起来就不像旋律了。
  const MIN_DEG = 0;
  const MAX_DEG = 9;
  const MAX_LEAP = 4;

  /** 把级数夹进音域，并且离上一个音不超过 MAX_LEAP 级（prev 为 null 时只夹音域） */
  const limit = (deg, prev) => {
    let d = Math.min(MAX_DEG, Math.max(MIN_DEG, deg));
    if (prev !== null) d = Math.min(prev + MAX_LEAP, Math.max(prev - MAX_LEAP, d));
    return d;
  };
  /**
   * 强拍要落在和弦音上，同时又不能跳得太远：
   * 在「离 prev 不超过 MAX_LEAP 级、且在音域内」的窗口里，找离 deg 最近的和弦音。
   * 窗口有 9 个连续级数，而一个三和弦在 7 个级数里占 3 个，所以窗口里一定找得到。
   */
  const chordNear = (deg, prev, cd) => {
    const lo = Math.max(MIN_DEG, prev - MAX_LEAP);
    const hi = Math.min(MAX_DEG, prev + MAX_LEAP);
    let best = deg;
    let bestCost = Infinity;
    for (let d = lo; d <= hi; d++) {
      if (!cd.includes(wrap7(d))) continue;
      const cost = Math.abs(d - deg);
      if (cost < bestCost) {
        bestCost = cost;
        best = d;
      }
    }
    return best;
  };

  // 节奏型：两个乐句用同一套 4 小节节奏（第二乐句是模进），末小节收束
  const rA = RHYTHMS[Math.floor(rnd() * RHYTHMS.length)];
  const rB = RHYTHMS[Math.floor(rnd() * RHYTHMS.length)];
  const rC = rA.slice(0, Math.max(2, rA.length - 1)); // 变化：去掉最后一个音
  const rD = RHYTHMS[Math.floor(rnd() * RHYTHMS.length)];
  const rhythms = [rA, rB, rC, rD, rA, rB, rC, rD];
  // 每个节奏型配一条级进轮廓（-2..+2 级）
  const contours = rhythms.map((rhythm) => {
    const out = [0];
    for (let i = 1; i < rhythm.length; i++) {
      const r = rnd();
      out.push(r < 0.4 ? 1 : r < 0.7 ? -1 : r < 0.85 ? 2 : r < 0.95 ? -2 : 0);
    }
    return out;
  });

  const notes = [];
  const barStart = []; // 每小节第一个音的级数（第二乐句按它做模进）
  let deg = 3 + Math.floor(rnd() * 3);
  let prev = null; // 上一个旋律音的级数
  const shift = rnd() < 0.5 ? 1 : -1; // 第二乐句的模进方向
  for (let b = 0; b < MUSIC.bars; b++) {
    const rhythm = rhythms[b];
    const contour = contours[b];
    const cd = chordDegrees(chords[b]);
    const first = b >= 4 ? barStart[b - 4] + shift : deg; // 第二乐句：第一乐句整体抬 / 压一级
    for (let i = 0; i < rhythm.length; i++) {
      const [startBeat, durBeats] = rhythm[i];
      const last = b === MUSIC.bars - 1 && i === rhythm.length - 1;
      if (i === 0) deg = first;
      else deg += contour[i];
      deg = limit(deg, prev);
      if (startBeat === 0 || startBeat === 2) deg = chordNear(deg, prev === null ? deg : prev, cd); // 强拍落在和弦音上
      if (last) {
        // 末音回到主音：取离上一个音最近的那个主音（级数 0 或 7），保证收束又不跳远
        const tonic = [0, 7].filter((d) => Math.abs(d - prev) <= MAX_LEAP);
        deg = tonic.reduce((a, c) => (Math.abs(c - prev) < Math.abs(a - prev) ? c : a));
      }
      if (i === 0) barStart[b] = deg;
      prev = deg;
      const dur = last ? (MUSIC.beatsPerBar - startBeat) * beat * 0.95 : durBeats * beat * 0.92;
      notes.push({
        t: (b * MUSIC.beatsPerBar + startBeat) * beat,
        dur,
        midi: degToMidi(deg),
        vel: 0.5 + rnd() * 0.08,
        voice: 'lead',
      });
    }
  }

  // 低音、长音铺底、分解和弦
  for (let b = 0; b < MUSIC.bars; b++) {
    const d = chords[b];
    const t0 = b * MUSIC.beatsPerBar * beat;
    let root = bassTonic + mode.steps[wrap7(d)];
    if (root > 52) root -= 12;
    const fifth = root + ((mode.steps[wrap7(d + 4)] - mode.steps[wrap7(d)] + 12) % 12);
    notes.push({ t: t0, dur: 1.5 * beat, midi: root, vel: 0.5, voice: 'bass' });
    notes.push({ t: t0 + 2 * beat, dur: 1.0 * beat, midi: fifth, vel: 0.42, voice: 'bass' });
    if (rnd() < 0.5) notes.push({ t: t0 + 3.5 * beat, dur: 0.5 * beat, midi: root + (rnd() < 0.5 ? 12 : 0), vel: 0.32, voice: 'bass' });
    for (const k of [0, 2, 4]) {
      notes.push({ t: t0, dur: MUSIC.beatsPerBar * beat * 0.97, midi: degToMidi(d + k) - 12, vel: 0.085, voice: 'pad' });
    }
    if (b >= 4) {
      const tones = [0, 2, 4].map((k) => degToMidi(d + k));
      for (let e = 0; e < 8; e++) {
        notes.push({
          t: t0 + e * 0.5 * beat,
          dur: 0.5 * beat * 0.9,
          midi: tones[[0, 1, 2, 1][e % 4]],
          vel: 0.13,
          voice: 'arp',
        });
      }
    }
  }
  notes.sort((p, q) => p.t - q.t);
  return {
    bpm,
    beat,
    bars: MUSIC.bars,
    beatsPerBar: MUSIC.beatsPerBar,
    duration: MUSIC.bars * MUSIC.beatsPerBar * beat,
    mode: mode.name,
    tonicPc,
    chords,
    notes,
  };
}

// 各声部的音色参数：起音 / 衰减 / 保持比例 / 收尾（秒）
const VOICE = {
  lead: { atk: 0.012, dec: 0.09, sus: 0.7, rel: 0.09, type: 'triangle', bright: 0.22, vib: true },
  bass: { atk: 0.015, dec: 0.1, sus: 0.8, rel: 0.12, type: 'sine', bright: 0.3, vib: false },
  arp: { atk: 0.008, dec: 0.08, sus: 0.5, rel: 0.08, type: 'triangle', bright: 0, vib: false },
  pad: { atk: 0.18, dec: 0.01, sus: 1, rel: 0.25, type: 'triangle', bright: 0, vib: false },
};

/** 在 when 时刻排一个音（振荡器 + 包络），登记到 live 里方便整体停掉 */
function scheduleNote(ctx, dest, note, when, live) {
  const v = VOICE[note.voice] || VOICE.lead;
  const dur = Math.max(v.atk + 0.03, note.dur);
  const t0 = when;
  const t1 = when + dur;
  const tSus = Math.max(t0 + v.atk + 0.001, Math.min(t1, t0 + v.atk + v.dec));
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(note.vel, t0 + v.atk);
  g.gain.linearRampToValueAtTime(note.vel * v.sus, tSus);
  g.gain.setValueAtTime(note.vel * v.sus, t1);
  g.gain.linearRampToValueAtTime(0, t1 + v.rel);
  g.connect(dest);
  const hz = midiHz(note.midi);
  const end = t1 + v.rel + 0.02;
  const oscs = [];
  const o1 = ctx.createOscillator();
  o1.type = v.type;
  o1.frequency.value = hz;
  o1.connect(g);
  oscs.push(o1);
  if (v.bright > 0) {
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = hz * 2;
    const g2 = ctx.createGain();
    g2.gain.value = v.bright;
    o2.connect(g2);
    g2.connect(g);
    oscs.push(o2);
  }
  if (v.vib && dur > 0.28) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.5;
    const lg = ctx.createGain();
    lg.gain.value = hz * 0.004;
    lfo.connect(lg);
    for (const o of oscs) lg.connect(o.frequency);
    oscs.push(lfo);
  }
  let left = oscs.length;
  for (const o of oscs) {
    o.start(t0);
    o.stop(end);
    live.add(o);
    o.onended = () => {
      live.delete(o);
      if (--left === 0) g.disconnect(); // 这个音的振荡器都结束了，断开它的增益
    };
  }
}

/** 一条总线：总音量 → 低通（把三角波的棱角磨圆一点）→ 输出 */
function makeBus(ctx) {
  const master = ctx.createGain();
  master.gain.value = MUSIC.master;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 5200;
  lp.Q.value = 0.5;
  master.connect(lp);
  lp.connect(ctx.destination);
  return master;
}

export function createMusic() {
  let ctx = null;
  let bus = null;
  let session = null; // 本次播放的临时总线（停止时淡出再断开）
  let timer = 0;
  let spec = null;
  let loopStart = 0; // 这一轮循环第 0 拍在 ctx 时间轴上的位置
  let nextIdx = 0; // 下一个要排的音符（按 t 升序）
  let loops = 0; // 已经循环了几轮
  let paused = false;
  const live = new Set();

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      bus = makeBus(ctx);
    }
    return ctx;
  }

  /** 停掉调度并把已经排出去的音都静音；不碰 spec（stop 再把它清掉，pause 保留） */
  function halt() {
    clearInterval(timer);
    timer = 0;
    if (session && ctx) {
      const s = session;
      session = null;
      try {
        s.gain.setValueAtTime(s.gain.value, ctx.currentTime);
        s.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.04);
      } catch {
        /* 上下文已关闭：直接断开 */
      }
      setTimeout(() => s.disconnect(), 250);
    }
    for (const o of live) {
      try {
        o.stop();
      } catch {
        /* 已经停了 */
      }
    }
    live.clear();
  }

  function tick() {
    if (!ctx || !spec || ctx.state !== 'running') return;
    // 上下文被挂起过久（比如浏览器拦了自动播放）：重新对齐，别把一整轮音符一口气全排出去
    if (loopStart + spec.duration < ctx.currentTime) {
      loopStart = ctx.currentTime + 0.05;
      nextIdx = 0;
    }
    const horizon = ctx.currentTime + MUSIC.lookahead;
    for (;;) {
      if (nextIdx >= spec.notes.length) {
        loopStart += spec.duration;
        nextIdx = 0;
        loops++;
      }
      const n = spec.notes[nextIdx];
      const when = loopStart + n.t;
      if (when > horizon) break;
      scheduleNote(ctx, session || bus, n, Math.max(when, ctx.currentTime), live);
      nextIdx++;
    }
  }

  return {
    /** 唱片机里有没有唱片（不管此刻有没有在出声） */
    get playing() {
      return !!spec;
    },
    /** 这一刻是否真的在出声（唱片机暂停时为 false） */
    get sounding() {
      return !!spec && timer !== 0;
    },
    get state() {
      return ctx ? ctx.state : 'none';
    },
    get loops() {
      return loops;
    },
    get spec() {
      return spec;
    },
    /** 换一首曲子从头播（同一首重复调用会从头再来） */
    play(next) {
      const c = ensure();
      if (!c) {
        spec = next; // 没有 WebAudio 也记下「在播」，界面状态照常
        return false;
      }
      halt();
      spec = next;
      nextIdx = 0;
      loops = 0;
      session = c.createGain();
      session.connect(bus);
      loopStart = c.currentTime + 0.06;
      if (c.state === 'suspended' && !paused) c.resume();
      timer = setInterval(tick, MUSIC.tickMs);
      tick();
      return true;
    },
    /** 停下并静音（取出唱片 / 重开 / 换一批时） */
    stop() {
      halt();
      spec = null;
    },
    /** 唱片机暂停：静音但保留曲目（接着播时从这一首的开头再来） */
    pause() {
      halt();
    },
    /** 唱片机恢复播放：从头播当前这一首 */
    resume() {
      if (spec) this.play(spec);
    },
    /** 游戏暂停 / 继续：把音频上下文一起挂起 / 恢复（暂停期间不出声，继续后接着播） */
    setPaused(p) {
      paused = p;
      if (!ctx) return;
      if (p) ctx.suspend();
      else ctx.resume();
    },
    /** 离线渲染一段（验收用）：把曲子按循环铺满 seconds 秒，返回 AudioBuffer */
    async renderOffline(next, seconds = 8, sampleRate = 22050) {
      const oc = new OfflineAudioContext(1, Math.ceil(sampleRate * seconds), sampleRate);
      const out = makeBus(oc);
      const set = new Set();
      const rounds = Math.ceil(seconds / next.duration) + 1;
      for (let k = 0; k < rounds; k++) {
        for (const n of next.notes) {
          const when = k * next.duration + n.t;
          if (when >= seconds) continue;
          scheduleNote(oc, out, n, when, set);
        }
      }
      return oc.startRendering();
    },
  };
}
