// HUD：准星、开始面板、等级与进度、手牌栏、短提示、技能按钮、暂停面板（技能升级 + 存档槽位 + 设置 + 操作说明）、
// 演示模式的密码门（v0.8.0）、调试信息。

import { drawCover, COVER_SIZE } from '../gfx/pixel-art.js';
import { SAVE, DEMO } from '../config.js';

const SKILL_KEYS = ['hint1', 'hint2', 'summon', 'ghost'];
const SKILL_SUB = { hint1: '同专辑', hint2: '原位' };

/** 毫秒 → mm:ss（或 h:mm:ss） */
export function formatElapsed(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const p = (v) => String(v).padStart(2, '0');
  return h > 0 ? `${h}:${p(m)}:${p(ss)}` : `${p(m)}:${p(ss)}`;
}

/** 存档时间 → 「12-29 17:05」 */
function formatSavedAt(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  const t = new Date(ms);
  const p = (v) => String(v).padStart(2, '0');
  return `${p(t.getMonth() + 1)}-${p(t.getDate())} ${p(t.getHours())}:${p(t.getMinutes())}`;
}

export function createHud({
  debug = false,
  catalog,
  onDrop,
  onRotateSlot,
  onSkill,
  onPlayer,
  onCrouch,
  onPause,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onRestart,
  onSkills,
  onSettleClose,
  onSwap,
  onSkillUpgrade,
  onQuality,
  onDemoStart,
  onDemoStop,
  onDemoSpeed,
}) {
  const $ = (id) => document.getElementById(id);
  const start = $('start');
  const settlePanel = $('settlePanel');
  const carveList = $('carveList');
  const settleClose = $('settleClose');
  const startBtn = $('startBtn');
  const startTitle = $('startTitle');
  const startLead = $('startLead');
  const startNote = $('startNote');
  const startRestart = $('startRestart');
  const startDiffRow = $('diffRow');
  const startDiffBlurb = $('diffBlurb');
  const introHintEl = $('introHint');
  const dbg = $('debug');
  const toastEl = $('toast');
  const handEl = $('hand');
  const handNow = $('handNow');
  const handCap = $('handCap');
  const handMeta = $('handMeta');
  const handStack = $('handStack');
  const progText = $('progressText');
  const progFill = $('progressBarFill');
  const progBad = $('progressBad');
  const panel = $('pausePanel');
  const lockHintEl = $('lockHint');
  const playerEl = $('player');
  const levelText = $('levelText');
  const levelCells = $('levelCells');
  const levelUpEl = $('levelUp');
  const plNow = $('plNow');
  const plBtn = { insert: $('plInsert'), play: $('plPlay'), prev: $('plPrev'), next: $('plNext') };
  const plSpan = {};
  for (const k of Object.keys(plBtn)) plSpan[k] = plBtn[k].querySelector('span');
  if (onPlayer) for (const k of Object.keys(plBtn)) plBtn[k].addEventListener('click', () => onPlayer(k));
  const skillBtn = { hint1: $('skillHint1'), hint2: $('skillHint2'), summon: $('skillSummon'), ghost: $('skillGhost') };
  const skillSub = {};
  for (const k of SKILL_KEYS) skillSub[k] = skillBtn[k].querySelector('.skill-sub');
  const demoEntry = $('demoEntryBtn');
  const demoSpeedLabel = $('demoSpeedLabel');
  const demoInfo = $('demoInfo');
  if (onDemoStart || onDemoStop) {
    demoEntry.addEventListener('click', () => {
      if (demoEntry.classList.contains('on')) {
        if (onDemoStop) onDemoStop();
      } else {
        openGate();
      }
    });
  }
  if (onDemoSpeed) $('demoSpeedBtn').addEventListener('click', onDemoSpeed);
  if (debug) dbg.hidden = false;

  // 手牌栈的 10 个小格（顺序 = 栈底 → 栈顶）；点一下把那张换到栈顶
  const slots = [];
  for (let i = 0; i < 10; i++) {
    const c = document.createElement('canvas');
    c.width = c.height = COVER_SIZE;
    c.title = '点击把这张换到最上面';
    if (onRotateSlot) c.addEventListener('click', () => onRotateSlot(i));
    handStack.appendChild(c);
    slots.push(c);
  }
  // 丢弃按钮（M7）：按下立刻丢栈顶一张，按住连续丢（PRD §6.2；触屏没有 G 键）。
  // 指针按下已经丢过第一张，松手后浏览器补发的那次 click 不能再丢一张；
  // 键盘回车 / 脚本 click() 没有指针事件，照常丢一张。
  // 用「上膛」标记区分这两种 click，而不是按时间窗口：时间窗口会把 600 ms 内的下一次独立点击也吞掉。
  if (onDrop) {
    const b = $('dropBtn');
    let pressed = false;
    let armed = false; // 这一次按压已经丢过一张，等它自己的 click 来收尾
    let armedTimer = 0;
    b.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pressed = true;
      armed = true;
      clearTimeout(armedTimer);
      onDrop(true);
    });
    const release = (e) => {
      if (!pressed) return;
      pressed = false;
      onDrop(false);
      if (e && e.target instanceof Node && b.contains(e.target)) {
        // 松手还在按钮上：浏览器马上会补发 click，由它把 armed 收掉；
        // 万一这次 click 没来（长按菜单等），700 ms 后自己收掉，免得吞掉下一次键盘 / 脚本点击。
        armedTimer = setTimeout(() => {
          armed = false;
        }, 700);
      } else {
        armed = false; // 松手在按钮外：不会有 click
      }
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    b.addEventListener('click', () => {
      if (armed) {
        armed = false;
        clearTimeout(armedTimer);
        return;
      }
      onDrop(true);
      onDrop(false);
    });
    b.addEventListener('contextmenu', (e) => e.preventDefault()); // 长按别弹菜单
  }
  // 下蹲按钮（v0.8.0，触屏）：按住下蹲、松手站起
  if (onCrouch) {
    const b = $('crouchBtn');
    const down = (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      b.classList.add('held');
      onCrouch(true);
    };
    const up = () => {
      if (!b.classList.contains('held')) return;
      b.classList.remove('held');
      onCrouch(false);
    };
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('pointerleave', up);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  if (onSkill) for (const k of SKILL_KEYS) skillBtn[k].addEventListener('click', () => onSkill(k));
  if (onPause) {
    $('pauseBtn').addEventListener('click', () => onPause(true));
    $('resumeBtn').addEventListener('click', () => onPause(false));
    $('pauseBtnTouch').addEventListener('click', () => onPause(true)); // 触屏：右上角暂停（M7）
  }
  // 画质三档（M7）：暂停面板里的一行小按钮
  const qBtn = {};
  for (const b of $('qualityRow').querySelectorAll('button')) {
    qBtn[b.dataset.q] = b;
    b.addEventListener('click', () => onQuality && onQuality(b.dataset.q));
  }
  if (onSaveSlot) $('saveBtn').addEventListener('click', () => onSaveSlot(0)); // 0 = 最近使用的槽位
  if (onSkillUpgrade) {
    for (const k of SKILL_KEYS) $(`${k}Up`).addEventListener('click', () => onSkillUpgrade(k));
  }

  // ── 暂停面板的 tab（v0.9.1 追评：技能 / 存档 / 设置 / 操作说明）──
  const ptabs = $('ptabs');
  const tabBtns = ptabs ? [...ptabs.querySelectorAll('button[data-tab]')] : [];
  const tabEls = [...document.querySelectorAll('#tabBody .tab')];
  let pauseTab = 'skills';
  let settleRows = [];
  const settleTimers = [];
  function applyTab() {
    for (const b of tabBtns) b.classList.toggle('on', b.dataset.tab === pauseTab);
    for (const el of tabEls) el.hidden = el.dataset.tab !== pauseTab;
  }
  for (const b of tabBtns) {
    b.addEventListener('click', () => {
      pauseTab = b.dataset.tab;
      applyTab();
    });
  }
  applyTab();

  // 破坏性操作（重新开始 / 换一批 / 删除存档）：第一次点只是「上膛」，3 秒内再点一次才执行
  const disarms = [];
  function armConfirm(btn, label, armedLabel, cb) {
    let timer = 0;
    const disarm = () => {
      clearTimeout(timer);
      timer = 0;
      btn.classList.remove('armed');
      btn.textContent = label;
    };
    btn.addEventListener('click', () => {
      if (btn.classList.contains('armed')) {
        disarm();
        cb();
        return;
      }
      for (const d of disarms) d(); // 一次只上膛一个
      btn.classList.add('armed');
      btn.textContent = armedLabel;
      timer = setTimeout(disarm, 3000);
    });
    disarms.push(disarm);
  }
  if (onRestart) {
    armConfirm($('restartBtn'), '重开', '再点一次确认', () => onRestart());
    armConfirm($('pRestart'), '重新开始', '再点一次确认', () => onRestart());
  }
  if (onSkills) $('hudSkillBtn').addEventListener('click', () => onSkills());
  if (onSettleClose) settleClose.addEventListener('click', () => onSettleClose());
  if (onSwap) armConfirm($('pSwap'), '换一批', '再点一次确认', () => onSwap());

  // ── 开始面板的难度选择（v0.9.0；v0.9.1 起允许「没选难度」）──
  // 两个按钮的语义跟着「选中的难度」和「存档的难度」走：
  //   没存档                    → 主按钮「进入店铺」= 用所选难度开新局（没选难度时点了只提示先选）
  //   有存档且选中的就是存档难度 → 主按钮「继续」+ 次按钮「重新开始」
  //   有存档但选了别的难度      → 主按钮「按「X」开新局」+ 次按钮「继续存档（Y）」
  //   有存档、没选难度（v0.9.1） → 主按钮「继续」+ 次按钮「重新开始」（选难度同理）
  const startState = { loaded: false, elapsedMs: 0, ok: 0, total: 0, note: '', saveDifficulty: null };
  let diffLevels = [];
  let pickedId = null;
  let startCb = null;
  let pickCb = null;
  const diffBtn = {};
  const levelOf = (id) => diffLevels.find((l) => l.id === id) || null;
  const labelOf = (id) => (levelOf(id) ? levelOf(id).label : id || '—');
  const primaryMode = () =>
    startState.loaded && (pickedId === null || pickedId === startState.saveDifficulty) ? 'continue' : 'new';
  const secondaryMode = () => (primaryMode() === 'continue' ? 'new' : 'continue');
  function buildDiffButtons() {
    startDiffRow.textContent = '';
    for (const k of Object.keys(diffBtn)) delete diffBtn[k];
    for (const l of diffLevels) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = l.label;
      b.dataset.d = l.id;
      b.addEventListener('click', () => pickCb && pickCb(l.id));
      startDiffRow.appendChild(b);
      diffBtn[l.id] = b;
    }
  }
  function renderStart() {
    const s = startState;
    for (const k of Object.keys(diffBtn)) diffBtn[k].classList.toggle('on', k === pickedId);
    const lv = levelOf(pickedId);
    startDiffBlurb.textContent = lv ? `${lv.label}：${lv.blurb}` : '先选一个难度（选好后再点下面的按钮开新局）';
    if (s.loaded) {
      startTitle.textContent = '继续整理';
      startLead.textContent =
        `上次的进度已经恢复：已用时长 ${formatElapsed(s.elapsedMs)}，总进度 ${s.ok} / ${s.total}（难度「${labelOf(s.saveDifficulty)}」）。`;
      if (primaryMode() === 'continue') {
        startBtn.textContent = '继续';
        startRestart.textContent = '重新开始';
      } else {
        startBtn.textContent = `按「${labelOf(pickedId)}」开新局`;
        startRestart.textContent = `继续存档（${labelOf(s.saveDifficulty)}）`;
      }
      startRestart.hidden = false;
    } else {
      startTitle.textContent = '震后唱片店';
      startLead.textContent = '把 3200 张唱片放回货架上原来的位置。';
      startBtn.textContent = '进入店铺';
      startRestart.hidden = true;
    }
    startNote.textContent = s.note;
    startNote.hidden = !s.note;
  }

  // 存档槽位（v0.8.0）：每个槽位一行「信息 + 存入 / 读取 / 删除」
  const slotRows = [];
  {
    const host = $('slotList');
    for (let i = 1; i <= SAVE.slots; i++) {
      const row = document.createElement('div');
      row.className = 'slot-row';
      const info = document.createElement('span');
      info.className = 'slot-info';
      const save = document.createElement('button');
      save.type = 'button';
      save.textContent = '存入';
      const load = document.createElement('button');
      load.type = 'button';
      load.textContent = '读取';
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = '删除';
      save.addEventListener('click', () => onSaveSlot && onSaveSlot(i));
      load.addEventListener('click', () => onLoadSlot && onLoadSlot(i));
      armConfirm(del, '删除', '再点一次', () => onDeleteSlot && onDeleteSlot(i));
      row.append(info, save, load, del);
      host.appendChild(row);
      slotRows.push({ info, save, load, del });
    }
  }
  function updateSlotRow(d, lastSlot) {
    const row = slotRows[d.slot - 1];
    if (!row) return;
    if (!d.exists) {
      row.info.textContent = `槽位 ${d.slot}　空${d.slot === lastSlot ? '（最近使用）' : ''}`;
    } else {
      const prog = d.ok >= 0 ? `总进度 ${d.ok} / ${d.total}` : '进度未知';
      const lv = d.level > 0 ? ` · Lv ${d.level}` : '';
      const dz = d.difficulty ? ` · ${d.difficulty}` : ''; // v0.9.0：这一档是什么难度
      row.info.textContent = `槽位 ${d.slot}　${formatSavedAt(d.savedAt)} · ${prog}${lv}${dz}${d.slot === lastSlot ? '（最近使用）' : ''}`;
    }
    row.load.disabled = !d.exists;
    row.del.disabled = !d.exists;
  }

  // ── 演示模式的密码门（v0.8.0）：4 个输入框 + 0～9 小键盘；不用 <input>，不呼起手机键盘 ──
  const gate = $('demoGate');
  const gateBoxes = Array.from($('gateBoxes').children);
  const gateMsg = $('gateMsg');
  let gateDigits = '';
  function renderGate() {
    for (let i = 0; i < gateBoxes.length; i++) {
      gateBoxes[i].textContent = gateDigits[i] || '';
      gateBoxes[i].classList.toggle('on', i === gateDigits.length);
    }
  }
  function openGate() {
    gateDigits = '';
    gateMsg.textContent = ' ';
    gateMsg.classList.remove('bad');
    gate.hidden = false;
    renderGate();
  }
  function closeGate() {
    gate.hidden = true;
    gateDigits = '';
  }
  function gateKey(k) {
    if (k === 'cancel') {
      closeGate();
      return;
    }
    if (k === 'back') {
      gateDigits = gateDigits.slice(0, -1);
      gateMsg.textContent = ' ';
      gateMsg.classList.remove('bad');
      renderGate();
      return;
    }
    if (gateDigits.length >= 4) return;
    gateDigits += k;
    renderGate();
    if (gateDigits.length < 4) return;
    if (gateDigits === DEMO.password) {
      closeGate();
      if (onDemoStart) onDemoStart();
      return;
    }
    gateMsg.textContent = '密码不对';
    gateMsg.classList.add('bad');
    gateDigits = '';
    renderGate();
  }
  for (const b of $('gatePad').querySelectorAll('button')) {
    b.addEventListener('click', () => gateKey(b.dataset.k));
  }
  // 实体键盘也能输（桌面调试方便）；密码门开着时数字键 / 退格 / Esc 都归它。
  // 用捕获阶段 + stopImmediatePropagation：Esc 关掉密码门后，这一次按键不能再被游戏的按键监听
  // 记成「切换暂停」（否则密码门一关，暂停面板也跟着关了）。
  window.addEventListener(
    'keydown',
    (e) => {
      if (gate.hidden) return;
      const digit = /^Digit[0-9]$/.test(e.code) ? e.code.slice(5) : /^Numpad[0-9]$/.test(e.code) ? e.code.slice(6) : null;
      if (digit !== null) {
        e.preventDefault();
        e.stopImmediatePropagation();
        gateKey(digit);
      } else if (e.code === 'Backspace') {
        e.preventDefault();
        e.stopImmediatePropagation();
        gateKey('back');
      } else if (e.code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        gateKey('cancel');
      } else if (e.code === 'Tab') {
        e.preventDefault();
        e.stopImmediatePropagation(); // 密码门开着时 Tab 也不该切暂停
      }
    },
    { capture: true },
  );

  const buf = new Uint8ClampedArray(COVER_SIZE * COVER_SIZE * 4);
  function drawInto(canvas, r) {
    drawCover(buf, catalog.albums[catalog.recordToAlbum[r]], catalog.recordToSeq[r]);
    canvas.getContext('2d').putImageData(new ImageData(buf, COVER_SIZE, COVER_SIZE), 0, 0);
  }
  const describe = (r) => `${catalog.albums[catalog.recordToAlbum[r]].label}-${catalog.recordToSeq[r] + 1}`;

  let toastTimer = 0;
  let plKey = '';
  let lockKey = '';
  let demoKey = '';
  let levelKey = '';
  let levelUpTimer = 0;

  function renderPanel(snap) {
    // 分两行：这一行在 13 px 字号下刚好 315 px 时（360 宽屏的框宽 309 px），行尾的全角「）」会被浏览器
    // 挂在行尾外面 6 px 不换行——配 #skillPoints 的 white-space: pre-line，文案再长也只是多折一行。
    $('skillPoints').textContent =
      `可用技能点 ${snap.points}\n等级 ${snap.level} · 已完成专辑 ${snap.everCount} 个（再有 ${snap.left} 个升到 ${snap.level + 1} 级）`;
    const s = snap.skills;
    for (const k of SKILL_KEYS) {
      $(`${k}Lv`).textContent = `Lv ${s[k].lv} / ${s[k].max}`;
      $(`${k}Up`).disabled = snap.points <= 0 || s[k].lv >= s[k].max;
    }
    $('hint1Desc').textContent = `透视地上同专辑的唱片。显示 ${s.hint1.dur.toFixed(2)} 秒，冷却 ${s.hint1.cd.toFixed(2)} 秒。`;
    $('hint2Desc').textContent =
      `高亮手上最上面那张原本该去的货架位置（当前精确到「${s.hint2.granLabel}」）。` +
      `显示 ${s.hint2.dur.toFixed(2)} 秒，冷却 ${s.hint2.cd.toFixed(2)} 秒。`;
    $('summonDesc').textContent =
      `把地上同专辑的 ${s.summon.count} 张唱片召到手上（架上的召不到，受 10 张手牌上限约束）。冷却 ${s.summon.cd} 秒。`;
    $('ghostDesc').textContent =
      `把手里的唱片归位到货架，再从地上随机找 ${s.ghost.count} 张归位（手里没有唱片也能用）。冷却 ${s.ghost.cd} 秒。`;
  }

  return {
    /** 开始面板：主 / 次按钮。cb(mode)，mode = 'continue'（继续存档）| 'new'（用所选难度开新局） */
    onStart(cb) {
      startCb = cb;
      startBtn.addEventListener('click', () => startCb && startCb(primaryMode()));
      startRestart.addEventListener('click', () => startCb && startCb(secondaryMode()));
    },
    /** 难度按钮点了一下（v0.9.0） */
    onPickDifficulty(cb) {
      pickCb = cb;
    },
    /**
     * 开始面板的难度选择（v0.9.0）：levels = [{ id, label, blurb }]；picked = 选中的难度 id；
     * saveDifficulty = 读到的存档是什么难度（没有存档就传 null）。
     */
    setStartDifficulty({ levels, picked, saveDifficulty = null }) {
      if (levels && levels !== diffLevels) {
        diffLevels = levels;
        buildDiffButtons();
      }
      pickedId = picked;
      startState.saveDifficulty = saveDifficulty;
      renderStart();
    },
    hideStart() {
      start.hidden = true;
    },
    /** 重新显示开始面板（v0.9.1：重新开始 → 回到主菜单） */
    showStart() {
      start.hidden = false;
    },
    /** 密码门是不是开着（开着时主循环不要响应暂停键） */
    isGateOpen: () => !gate.hidden,
    openGate,
    closeGate,
    /**
     * 开始面板的两种样子：读到存档 → 「继续整理」；没有 / 读不了 → 首次进入的样子。
     * note 是要额外告诉玩家的一句话（读档失败的原因等），空串则不显示。
     */
    setStartMode({ loaded, elapsedMs = 0, ok = 0, total = 0, note = '' }) {
      Object.assign(startState, { loaded, elapsedMs, ok, total, note });
      renderStart();
    },
    /** 开场动画（v0.9.0）：播放期间收起准星与 HUD 按钮，显示跳过提示 */
    setIntro(on, text = '') {
      document.body.classList.toggle('intro', on);
      introHintEl.hidden = !on;
      if (on) introHintEl.textContent = text;
    },
    /** 重画手牌栏：当前卡特写 + 10 格栈 + 计数 */
    setHand(hand) {
      const n = hand.size();
      const top = hand.top();
      handEl.hidden = false;
      handNow.hidden = top < 0;
      if (top >= 0) drawInto(handNow, top);
      for (let i = 0; i < slots.length; i++) {
        const r = hand.stack[i];
        slots[i].classList.toggle('top', i === n - 1);
        if (r !== undefined) drawInto(slots[i], r);
        else slots[i].getContext('2d').clearRect(0, 0, COVER_SIZE, COVER_SIZE); // 丢出去后清空这一格
      }
      handCap.textContent = top < 0 ? `手牌 0 / ${hand.max}` : `手牌 ${n} / ${hand.max} · 当前 ${describe(top)}`;
      // 栈顶那张的专辑名 / 作者 / 类型（PRD §10）；窄屏由 CSS 隐藏这一行
      if (top < 0) {
        handMeta.hidden = true;
      } else {
        const album = catalog.albums[catalog.recordToAlbum[top]];
        handMeta.hidden = false;
        handMeta.textContent = `${album.title} · ${album.artistName} · ${album.genreName}`;
      }
    },
    /** 进度：正确归位 / 总数 + 进度条；错放单独标红（v0.8.0：文案改为「总进度」） */
    setProgress({ ok, bad, total }) {
      progText.textContent = `总进度 ${ok} / ${total}`;
      progFill.style.width = `${(ok / total) * 100}%`;
      progBad.textContent = `错放 ${bad}`;
      progBad.hidden = bad === 0;
    },
    /** 左上角：当前等级 + 距下一级的小格子（v0.8.0） */
    setLevel({ level, need, done }) {
      const key = `${level}|${need}|${done}`;
      if (key === levelKey) return;
      levelKey = key;
      levelText.textContent = `Lv ${level}`;
      while (levelCells.childElementCount < need) levelCells.appendChild(document.createElement('i'));
      while (levelCells.childElementCount > need) levelCells.lastElementChild.remove();
      for (let i = 0; i < need; i++) levelCells.children[i].className = i < done ? 'on' : '';
    },
    /** 准星下方的白色升级提示（v0.8.0） */
    levelUp() {
      levelUpEl.hidden = false;
      levelUpEl.classList.remove('show');
      void levelUpEl.offsetWidth; // 重启动画
      levelUpEl.classList.add('show');
      clearTimeout(levelUpTimer);
      levelUpTimer = setTimeout(() => {
        levelUpEl.hidden = true;
      }, 2600);
    },
    /** 技能按钮：等级、冷却圈（--ready 0..1）、剩余秒数、生效中 / 不可用（v0.8.0：四个技能） */
    setSkills(s) {
      for (const k of SKILL_KEYS) {
        const b = skillBtn[k];
        const remain = s.remain[k];
        const cooling = remain > 0.02;
        const can = k === 'ghost' ? s.ghostCanCast : s.canCast;
        const cls = !can ? 'off' : s.active[k] ? 'on' : cooling ? 'cool' : '';
        if (b.dataset.s !== cls) {
          b.dataset.s = cls;
          b.className = cls ? `skill ${cls}` : 'skill';
        }
        const sub = cooling
          ? `${remain.toFixed(1)} 秒`
          : k === 'summon'
            ? `${s.summon} 张`
            : k === 'ghost'
              ? `${s.ghostCount} 张`
              : SKILL_SUB[k];
        if (skillSub[k].textContent !== sub) skillSub[k].textContent = sub;
        const ready = s.ready[k].toFixed(3);
        if (b.dataset.r !== ready) {
          b.dataset.r = ready;
          b.style.setProperty('--ready', ready);
        }
      }
    },
    /**
     * 通关结算（v0.9.1 追评）：先备好数据行（[{k, v}]），showSettle 时一行行「刻」出来。
     * 木板是纯 DOM，3D 里的礼花照常在后面放。
     */
    setSettleRows(rows) {
      settleRows = rows || [];
    },
    showSettle() {
      for (const t of settleTimers) clearTimeout(t);
      settleTimers.length = 0;
      carveList.textContent = '';
      settleRows.forEach((row, i) => {
        const li = document.createElement('li');
        const k = document.createElement('span');
        k.className = 'ck';
        k.textContent = row.k;
        const v = document.createElement('span');
        v.className = 'cv';
        v.textContent = row.v;
        li.append(k, v);
        carveList.appendChild(li);
        settleTimers.push(setTimeout(() => li.classList.add('on'), 120 + i * 200));
      });
      settlePanel.hidden = false;
    },
    hideSettle() {
      for (const t of settleTimers) clearTimeout(t);
      settleTimers.length = 0;
      settlePanel.hidden = true;
      carveList.textContent = '';
    },
    /** 结算木板是否显示着 */
    get settleShown() {
      return !settlePanel.hidden;
    },
    /** 暂停面板切到某个 tab：'skills' | 'saves' | 'settings' | 'help'（v0.9.1 追评） */
    setPauseTab(name) {
      if (tabBtns.some((b) => b.dataset.tab === name)) pauseTab = name;
      applyTab();
    },
    /** 暂停面板当前 tab */
    get pauseTab() {
      return pauseTab;
    },
    /** 暂停面板：打开时顺便渲染技能、等级、存档槽位与演示状态；关闭时把「上膛」的按钮复位 */
    setPausePanel(open, info) {
      panel.hidden = !open;
      if (open) applyTab();
      if (!open) {
        for (const d of disarms) d();
        closeGate();
        return;
      }
      toastEl.hidden = true; // 面板开着时短提示被遮罩盖住，存档结果改写在面板里
      if (info) {
        $('elapsed').textContent = `已用时长 ${formatElapsed(info.elapsedMs)} · 总进度 ${info.ok} / ${info.total}`;
        if (info.difficulty) $('panelDifficulty').textContent = `难度「${info.difficulty}」`;
        $('pSwap').hidden = !info.canSwap; // v0.9.0：只有一套布局的难度没有「换一批」
        if (info.snap) renderPanel(info.snap);
        $('saveStatus').textContent = info.saveText || '';
        if (info.slots) for (const d of info.slots) updateSlotRow(d, info.lastSlot);
        if (info.demo) this.setDemo(info.demo);
      }
    },
    renderSkillPanel: renderPanel,
    /** 唱片机控制条（v0.3.0）：走近柜台时出现；只有内容变了才动 DOM */
    setPlayerBar(info) {
      const key = info && info.visible ? `${info.now}|${info.insertLabel}|${info.playLabel}` : '';
      if (key === plKey) return;
      plKey = key;
      playerEl.hidden = key === '';
      if (key === '') return;
      plNow.textContent = info.now;
      plSpan.insert.textContent = info.insertLabel;
      plSpan.play.textContent = info.playLabel;
    },
    /** 未锁定鼠标时的常驻提示（v0.3.0）；传空串收起 */
    setLockHint(text) {
      const t = text || '';
      if (t === lockKey) return;
      lockKey = t;
      lockHintEl.hidden = t === '';
      if (t) lockHintEl.textContent = t;
    },
    /** 演示模式（v0.8.0 起入口在暂停面板里）：按钮文字、速度档、还剩多少张；只有内容变了才动 DOM */
    setDemo(info) {
      const running = !!(info && info.running);
      const key = `${running}|${info ? info.speed : 1}|${running ? info.remaining : 0}`;
      if (key === demoKey) return;
      demoKey = key;
      demoEntry.classList.toggle('on', running);
      demoEntry.textContent = running ? '停止演示' : '演示模式';
      demoSpeedLabel.textContent = `速度 ${info ? info.speed : 1}×`;
      demoInfo.hidden = !running;
      if (running) demoInfo.textContent = `还剩 ${info.remaining} 张`;
    },
    /** 画质档高亮（M7）：'high' | 'mid' | 'low' */
    setQuality(id) {
      for (const k of Object.keys(qBtn)) qBtn[k].classList.toggle('on', k === id);
    },
    /** 第一次触屏时调用：显示虚拟摇杆、右上角暂停按钮与右下下蹲按钮，并给 body 加 touch 类（M7 / v0.8.0） */
    setTouch(on) {
      $('stick').hidden = !on;
      $('crouchBtn').hidden = !on;
      document.body.classList.toggle('touch', on); // 右上角暂停按钮（#pauseBtnTouch）PC 与触屏都常显（v0.9.1 追评）
    },
    /** 屏幕中下方的短提示（同一时刻只显示一条；暂停面板开着时不弹，免得被遮罩盖住） */
    toast(text) {
      if (!panel.hidden) return;
      toastEl.textContent = text;
      toastEl.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastEl.hidden = true;
      }, 1600);
    },
    setDebug(text) {
      dbg.textContent = text;
    },
  };
}
