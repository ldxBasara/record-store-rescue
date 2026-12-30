#!/usr/bin/env node
// 旋律合成校验脚本（node tools/check-music.mjs，v0.3.0）：
//   1) 把 3200 张唱片（480 专辑 × 5 / 10）的曲子全部谱一遍，逐首断言结构与乐理约束
//   2) 断言确定性（谱两遍逐字节一致）与曲目之间互不相同
//   3) 断言「听起来是旋律而不是噪音」：强拍落在和弦音上、末音回主音、级进为主、没有减三和弦
// 任何一条不满足即 process.exit(1)。
// 音色与发声（振荡器 + 包络）只能在浏览器里验，见 docs/CHANGELOG.md 的 v0.3.0 段（离线渲染 + 频谱分析）。

import { buildCatalog } from '../src/data/catalog.js';
import { composeTrack } from '../src/audio/music.js';
import { MUSIC } from '../src/config.js';

let checkCount = 0;
function assert(cond, msg) {
  checkCount++;
  if (!cond) {
    console.error(`✗ FAIL: ${msg}`);
    process.exit(1);
  }
}

const MODES = {
  大调: [0, 2, 4, 5, 7, 9, 11],
  自然小调: [0, 2, 3, 5, 7, 8, 10],
  多利亚: [0, 2, 3, 5, 7, 9, 10],
  混合利底亚: [0, 2, 4, 5, 7, 9, 10],
};
const wrap7 = (d) => ((d % 7) + 7) % 7;
const VOICES = ['lead', 'bass', 'pad', 'arp'];

const catalog = buildCatalog();
const t0 = performance.now();

let tracks = 0;
let notesTotal = 0;
let stepCount = 0;
let stepSmall = 0; // 相邻两个旋律音相差 ≤ 4 个半音（级进 / 小跳）
let maxStep = 0;
let strongBeats = 0;
let strongOnChord = 0;
let lastIsTonic = 0;
const signatures = new Set();
const modes = {};
let bpmMin = Infinity;
let bpmMax = -Infinity;
let notesMin = Infinity;
let notesMax = -Infinity;

for (const album of catalog.albums) {
  for (let seq = 0; seq < album.size; seq++) {
    const spec = composeTrack(album.seed, seq);
    tracks++;
    const where = `专辑 ${album.id} 第 ${seq + 1} 首`;

    // —— 基本结构 ——
    assert(MODES[spec.mode], `${where}：调式不认识（${spec.mode}）`);
    assert(spec.bpm >= 76 && spec.bpm <= 128, `${where}：bpm ${spec.bpm} 越界`);
    assert(spec.bars === MUSIC.bars && spec.beatsPerBar === MUSIC.beatsPerBar, `${where}：小节数不对`);
    assert(Math.abs(spec.duration - MUSIC.bars * MUSIC.beatsPerBar * (60 / spec.bpm)) < 1e-9, `${where}：时长算错`);
    assert(spec.chords.length === spec.bars, `${where}：和弦数不对`);
    assert(spec.chords[spec.bars - 1] === 0, `${where}：末小节没有回到主和弦`);
    assert(spec.notes.length > 0, `${where}：没有音符`);
    bpmMin = Math.min(bpmMin, spec.bpm);
    bpmMax = Math.max(bpmMax, spec.bpm);
    notesMin = Math.min(notesMin, spec.notes.length);
    notesMax = Math.max(notesMax, spec.notes.length);
    modes[spec.mode] = (modes[spec.mode] || 0) + 1;

    // —— 音符本身 ——
    const steps = MODES[spec.mode];
    const pcOf = (deg) => (spec.tonicPc + steps[wrap7(deg)]) % 12;
    let prevT = -1;
    for (const n of spec.notes) {
      assert(n.t >= prevT, `${where}：音符没有按时间排序`);
      prevT = n.t;
      assert(n.t >= 0 && n.t < spec.duration + 1e-9, `${where}：音符时间 ${n.t} 越出一轮`);
      assert(Number.isInteger(n.midi) && n.midi >= 24 && n.midi <= 108, `${where}：音高 ${n.midi} 越界`);
      assert(n.dur > 0 && n.dur <= spec.duration, `${where}：时值 ${n.dur} 不对`);
      assert(n.vel > 0 && n.vel <= 1, `${where}：力度 ${n.vel} 不对`);
      assert(VOICES.includes(n.voice), `${where}：声部 ${n.voice} 不认识`);
    }
    notesTotal += spec.notes.length;

    // —— 四个声部都在 ——
    for (const v of VOICES) assert(spec.notes.some((n) => n.voice === v), `${where}：缺 ${v} 声部`);

    // —— 和弦进行里没有减三和弦 ——
    for (let b = 0; b < spec.bars; b++) {
      const d = spec.chords[b];
      const third = (steps[wrap7(d + 2)] - steps[wrap7(d)] + 12) % 12;
      const fifth = (steps[wrap7(d + 4)] - steps[wrap7(d)] + 12) % 12;
      assert(!(third === 3 && fifth === 6), `${where}：第 ${b + 1} 小节是减三和弦`);
    }

    // —— 旋律：强拍落在和弦音上、末音回主音、以级进为主 ——
    const lead = spec.notes.filter((n) => n.voice === 'lead');
    const beat = 60 / spec.bpm;
    for (let i = 0; i < lead.length; i++) {
      const n = lead[i];
      const bar = Math.min(spec.bars - 1, Math.floor(n.t / (spec.beatsPerBar * beat) + 1e-9));
      const beatInBar = (n.t - bar * spec.beatsPerBar * beat) / beat;
      const chordPcs = [0, 2, 4].map((k) => pcOf(spec.chords[bar] + k));
      if (Math.abs(beatInBar) < 1e-6 || Math.abs(beatInBar - 2) < 1e-6) {
        strongBeats++;
        if (chordPcs.includes(n.midi % 12)) strongOnChord++;
        else assert(false, `${where}：第 ${bar + 1} 小节强拍的音 ${n.midi} 不是和弦音`);
      }
      if (i > 0) {
        const step = Math.abs(n.midi - lead[i - 1].midi);
        stepCount++;
        if (step <= 4) stepSmall++;
        maxStep = Math.max(maxStep, step);
      }
    }
    const lastNote = lead[lead.length - 1];
    assert(lastNote.midi % 12 === spec.tonicPc, `${where}：末音没有回到主音`);
    lastIsTonic++;

    // —— 分解和弦只出现在第二乐句（把情绪推上去）——
    for (const n of spec.notes) {
      if (n.voice !== 'arp') continue;
      const bar = Math.floor(n.t / (spec.beatsPerBar * beat) + 1e-9);
      assert(bar >= 4, `${where}：分解和弦出现在第一乐句（第 ${bar + 1} 小节）`);
    }

    // —— 互不相同 ——
    const sig = `${spec.mode}|${spec.tonicPc}|${spec.bpm}|${spec.notes.map((n) => `${n.t.toFixed(4)}:${n.midi}:${n.voice}`).join(',')}`;
    signatures.add(sig);

    // —— 确定性：再谱一遍逐项一致 ——
    const again = composeTrack(album.seed, seq);
    assert(again.notes.length === spec.notes.length, `${where}：重谱的音符数不一样`);
    for (let i = 0; i < spec.notes.length; i++) {
      const a = spec.notes[i];
      const b = again.notes[i];
      if (a.t !== b.t || a.midi !== b.midi || a.dur !== b.dur || a.vel !== b.vel || a.voice !== b.voice) {
        assert(false, `${where}：重谱的第 ${i} 个音符不一样`);
      }
    }
  }
}
const ms = performance.now() - t0;

assert(tracks === catalog.recordCount, `曲目数应为 ${catalog.recordCount}，实际 ${tracks}`);
assert(signatures.size === tracks, `3200 首曲子应互不相同（实际 ${signatures.size} 个不同的谱面）`);
assert(strongOnChord === strongBeats, `强拍应全部落在和弦音上（${strongOnChord}/${strongBeats}）`);
const stepRatio = stepSmall / stepCount;
assert(stepRatio >= 0.6, `相邻旋律音应有六成以上是级进 / 小跳（实际 ${(stepRatio * 100).toFixed(1)}%）`);
assert(maxStep <= 12, `相邻旋律音最大跳进 ${maxStep} 个半音，超过一个八度`);
assert(ms < 3000, `3200 首曲子谱一遍耗时 ${ms.toFixed(0)} ms，超过 3000 ms`);

console.log('✓ 全部断言通过');
console.log(`曲目 ${tracks} 首（${catalog.albums.length} 个专辑 × 5 / 10），共 ${notesTotal} 个音符`);
console.log(`互不相同：${signatures.size}/${tracks}`);
console.log(`调式分布：${Object.entries(modes).map(([k, v]) => `${k} ${v}`).join('，')}`);
console.log(`速度 ${bpmMin}–${bpmMax} BPM；每首 ${notesMin}–${notesMax} 个音符`);
console.log(`强拍落在和弦音上：${strongOnChord}/${strongBeats}`);
console.log(`末音回到主音：${lastIsTonic}/${tracks}`);
console.log(`相邻旋律音 ≤ 4 个半音（级进 / 小跳）占 ${(stepRatio * 100).toFixed(1)}%，最大跳进 ${maxStep} 个半音`);
console.log(`耗时 ${ms.toFixed(0)} ms（< 3000 ms）`);
console.log(`断言次数：${checkCount}`);
