// 启动流程与主循环（M5：计时、暂停面板、存档 / 读档 / 重开 / 换一批）。

import { buildCatalog } from './data/catalog.js';
import { buildLayout } from './data/layout.js';
import { QUAKE_LAYOUT_ID, QUAKE_POSES_B64 } from './data/quake-layout.js';
import { QUAKE_LAYOUT_ID as QUAKE_B_ID, QUAKE_POSES_B64 as QUAKE_B_B64 } from './data/quake-layout-b.js';
import { GALE_LAYOUT_ID, GALE_POSES_B64 } from './data/wind-layout-gale.js';
import { STORM_LAYOUT_ID, STORM_POSES_B64 } from './data/wind-layout-storm.js';
import { TORNADO_LAYOUT_ID, TORNADO_POSES_B64 } from './data/wind-layout-tornado.js';
import { decodeFloat32 } from './util/base64.js';
import { createGfx } from './gfx/renderer.js';
import { buildRoom } from './gfx/room.js';
import { createCoverAtlas } from './gfx/cover-atlas.js';
import { createBackAtlas } from './gfx/back-atlas.js';
import { createLabelAtlas } from './gfx/label-atlas.js';
import { createRecords } from './gfx/records.js';
import { buildTurntable } from './gfx/turntable.js';
import { buildDecor } from './gfx/decor.js';
import { createPlayer } from './game/player.js';
import { createHand } from './game/hand.js';
import { createFlights } from './game/flights.js';
import { createActions } from './game/actions.js';
import { createShelf } from './game/shelf.js';
import { createSkills } from './game/skills.js';
import { createSave } from './game/save.js';
import { createTurntable } from './game/turntable.js';
import { createDemo } from './game/demo.js';
import { createIntro } from './game/intro.js';
import { createFinale } from './game/finale.js';
import { createLevelFx } from './gfx/levelfx.js';
import { doorSwing } from './gfx/door-swing.js';
import { createMusic } from './audio/music.js';
import { createAim } from './physics/pick.js';
import { createSlots } from './gfx/slots.js';
import { createGhost } from './gfx/ghost.js';
import { createSpirit } from './gfx/spirit.js';
import { createHighlight } from './gfx/highlight.js';
import { createPhysics } from './physics/world.js';
import { createInput } from './input/pointer.js';
import { createStick } from './input/touch.js';
import { createHud, formatElapsed } from './ui/hud.js';
import { HAND, LOCK, PLAYER, SAVE, QUALITY, DIFFICULTY, INTRO } from './config.js';

const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug'); // ?debug=1：显示调试信息、保留绘制缓冲
const AUTO = params.has('auto'); // ?auto=1：不显示开始面板（自动化截图用）

function fatal(msg) {
  const el = document.getElementById('fatal');
  el.textContent = msg;
  el.hidden = false;
}

async function boot() {
  const canvas = document.getElementById('scene');
  let gfx;
  try {
    gfx = createGfx(canvas, { debug: DEBUG });
  } catch (e) {
    fatal('这台设备无法启用 WebGL，游戏跑不起来。' + (e && e.message ? `（${e.message}）` : ''));
    return;
  }

  const t0 = performance.now();
  const catalog = buildCatalog();
  const layout = buildLayout(catalog);
  const coverAtlas = createCoverAtlas(catalog);
  const backAtlas = createBackAtlas(catalog); // v0.3.0：唱片背面
  const labelAtlas = createLabelAtlas(catalog);
  buildRoom(gfx, layout, { coverAtlas, labelAtlas });
  const records = createRecords(gfx, catalog, coverAtlas, backAtlas);
  const turntableView = buildTurntable(gfx, coverAtlas); // v0.3.0：柜台上的唱片机
  const decor = buildDecor(gfx, catalog); // M8：绿植与装饰（必须在 applyQuality 之前建好，描边网格要跟着画质档开关）
  const music = createMusic(); // v0.3.0：旋律合成

  // 预置的灾后排布（v0.9.0：按难度分组）：位姿已离线算好，运行时只载入 + 冻结。
  // 顺序不能改：老存档用 layoutIndex 指布局，前两套（地震）必须留在 0 / 1。
  const LAYOUTS = [
    { id: QUAKE_LAYOUT_ID, name: '第一批', difficulty: 'quake', poses: decodeFloat32(QUAKE_POSES_B64) },
    { id: QUAKE_B_ID, name: '第二批', difficulty: 'quake', poses: decodeFloat32(QUAKE_B_B64) },
    { id: GALE_LAYOUT_ID, name: '大风', difficulty: 'gale', poses: decodeFloat32(GALE_POSES_B64) },
    { id: STORM_LAYOUT_ID, name: '狂风', difficulty: 'storm', poses: decodeFloat32(STORM_POSES_B64) },
    { id: TORNADO_LAYOUT_ID, name: '龙卷风', difficulty: 'tornado', poses: decodeFloat32(TORNADO_POSES_B64) },
  ];
  let layoutIndex = 0;
  let difficultyId = DIFFICULTY.default; // 当前这一局用的难度（由布局决定，useLayout 里跟着布局一起改）

  let physics;
  try {
    physics = await createPhysics(layout, LAYOUTS[0].poses, (r, x, y, z, qx, qy, qz, qw) =>
      records.setPose(r, x, y, z, qx, qy, qz, qw),
    );
  } catch (e) {
    fatal('物理引擎初始化失败，游戏跑不起来。' + (e && e.message ? `（${e.message}）` : ''));
    return;
  }
  {
    const poses = LAYOUTS[0].poses;
    for (let r = 0, n = catalog.recordCount; r < n; r++) {
      const o = r * 7;
      records.setPose(r, poses[o], poses[o + 1], poses[o + 2], poses[o + 3], poses[o + 4], poses[o + 5], poses[o + 6]);
    }
    records.flush();
  }

  const player = createPlayer(gfx.camera, layout);
  player.apply();
  const input = createInput(canvas);
  // 触屏（M7）：左下虚拟摇杆；第一次 touch 时把摇杆与右上角暂停按钮显示出来
  input.setStick(createStick(document.getElementById('stick'), document.getElementById('stickKnob')));
  let touchShown = false;
  window.addEventListener(
    'touchstart',
    () => {
      if (touchShown) return;
      touchShown = true;
      hud.setTouch(true);
    },
    { passive: true },
  );

  /** 画质档（M7）：读 / 写 localStorage；切换后立刻生效（像素比上限、阴影、描边） */
  function applyQuality(id, write) {
    const q = QUALITY.levels.find((l) => l.id === id) || QUALITY.levels.find((l) => l.id === QUALITY.default) || QUALITY.levels[0];
    qualityId = q.id;
    gfx.setQuality(q);
    hud.setQuality(q.id);
    if (write) {
      try {
        localStorage.setItem(QUALITY.key, q.id);
      } catch {
        /* 存不下就不存，不打断游戏 */
      }
      hud.toast(`画质：${q.label}`);
    }
    return q;
  }
  let qualityId = QUALITY.default;
  try {
    const saved = localStorage.getItem(QUALITY.key);
    if (QUALITY.levels.some((l) => l.id === saved)) qualityId = saved;
  } catch {
    /* 读不到就用默认档 */
  }
  const state = new Uint8Array(catalog.recordCount); // 0 地面 / 1 手牌 / 2 槽位正确 / 3 槽位错误
  const hand = createHand(HAND.max);
  const flights = createFlights(records);
  const shelf = createShelf(layout, state);
  const aim = createAim(layout, physics);
  const slots = createSlots(gfx, layout);
  const ghost = createGhost(gfx);
  const spirit = createSpirit(gfx); // v0.8.0：幽灵技能的小幽灵
  const levelFx = createLevelFx(gfx); // v0.9.1 追评：升级光环
  const highlight = createHighlight(gfx, layout, records, slots.numTex);

  const stats = { fps: 0, frameMs: 0, calls: 0, triangles: 0, buildMs: 0, layoutId: LAYOUTS[0].id };
  let started = false; // 点过「进入店铺 / 继续」才开始跑（开始面板期间不计时、不更新）
  let paused = false; // 暂停面板开着：玩家 / 动作 / 飞行 / 物理 / 技能 / 计时全停，只渲染
  let elapsedMs = 0; // 已用时长（只在暂停面板里显示）
  let sinceSave = 0; // 距离上次保存过了多久（秒）
  let placeDirtyAt = -1; // 上次归位 / 取回 / 摆放变化的时刻（elapsedMs），-1 = 没有待存的改动
  let lastShelfKey = 0;
  let retryIn = 0; // 自动保存因为还有唱片没落定而推迟时，隔这么久再试
  let actions = null;
  let skills = null;
  let turntable = null;
  let demo = null;
  let panelNote = ''; // 暂停面板里「存档」区的一句话结果（面板开着时短提示被遮罩盖住）
  const demoCam = { x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, init: false }; // 演示模式镜头跟随的平滑状态（v0.8.0）
  let finale = null; // 通关庆祝与结算（v0.9.1 追评）
  // 步数（v0.9.2）：按玩家的水平走位累计，每 PLAYER.stepLen 米算 1 步（只在正常游玩时累计；演示 / 暂停 / 开场不算）
  let walkDist = 0;
  let lastWalkX = 0;
  let lastWalkZ = 0;
  const steps = () => Math.floor(walkDist / PLAYER.stepLen);
  function resetWalk() {
    walkDist = 0;
    lastWalkX = player.state.x;
    lastWalkZ = player.state.z;
  }

  /** 某档难度下有哪几套布局（全局下标）；只有地震有 2 套，所以只有它能「换一批」 */
  const layoutsOf = (id) => LAYOUTS.map((l, i) => (l.difficulty === id ? i : -1)).filter((i) => i >= 0);
  const levelOf = (id) => DIFFICULTY.levels.find((l) => l.id === id) || DIFFICULTY.levels[0];
  const difficultyLabel = () => levelOf(difficultyId).label;

  function useLayout(i) {
    layoutIndex = i;
    stats.layoutId = LAYOUTS[i].id;
    difficultyId = LAYOUTS[i].difficulty;
  }

  // 开始面板上选中的难度（v0.9.0）：记住上次选的；?difficulty=xxx 可以直接指定
  let pickedId = DIFFICULTY.default;
  try {
    const saved = localStorage.getItem(DIFFICULTY.key);
    if (DIFFICULTY.levels.some((l) => l.id === saved)) pickedId = saved;
  } catch {
    /* 读不到就用默认档 */
  }
  if (DIFFICULTY.levels.some((l) => l.id === params.get('difficulty'))) pickedId = params.get('difficulty');

  /** 放一个技能（键盘 1 2 3 4 与 HUD 按钮共用） */
  function castSkill(k) {
    if (!started || paused || !skills || intro.running) return;
    if (k === 'hint1') skills.castHint1();
    else if (k === 'hint2') skills.castHint2();
    else if (k === 'summon') skills.castSummon();
    else if (k === 'ghost') skills.castGhost();
  }

  const hud = createHud({
    debug: DEBUG,
    catalog,
    onDrop: (held) => input.holdDrop(held), // HUD 丢弃按钮：按下丢一张，按住连续丢（M7）
    onRotateSlot: (i) => actions && actions.rotateToIndex(i),
    onSkill: (k) => castSkill(k),
    onPlayer: (k) => {
      if (!started || paused || !turntable) return;
      turntable.command(k);
    },
    onCrouch: (held) => input.holdCrouch(held), // 触屏「下蹲」按住按钮（v0.8.0）
    onPause: (open) => setPause(open),
    onSaveSlot: (slot) => saveToSlot(slot),
    onLoadSlot: (slot) => loadSave(true, slot),
    onDeleteSlot: (slot) => deleteSlot(slot),
    onRestart: () => restart(),
    onSwap: () => swap(),
    onSkills: () => openSkillsPanel(), // 侧边「技能」按钮：直接切到技能 tab
    onSettleClose: () => {
      finale.close();
      input.requestLock(); // 收起木板后接着玩
    },
    onSkillUpgrade: (which) => {
      if (skills && skills.upgrade(which)) hud.renderSkillPanel(skills.snapshot());
    },
    onQuality: (id) => applyQuality(id, true),
    onDemoStart: () => startDemo(),
    onDemoStop: () => stopDemo(),
    onDemoSpeed: () => {
      if (!started) return;
      const v = demo.cycleSpeed();
      panelNote = `演示速度 ${v}×`;
      refreshPanel();
    },
  });
  finale = createFinale({ gfx, spirit, hud, getRows: settleRows }); // 通关庆祝与结算（v0.9.1 追评）
  applyQuality(qualityId, false); // 启动时应用记住的画质档（房间与描边网格此时都已建好）
  actions = createActions({ camera: gfx.camera, layout, physics, hand, state, records, flights, hud, catalog, shelf, aim, ghost, slots });
  skills = createSkills({
    catalog, state, hand, physics, records, flights, shelf, player, actions, hud, highlight, layout, slots, spirit,
    onLevelUp: () => levelFx.play(player.state.x, player.state.z), // v0.9.1 追评：升级光环
  });
  turntable = createTurntable({
    catalog,
    state,
    hand,
    records,
    flights,
    hud,
    view: turntableView,
    music,
    player,
    handAnchor: () => actions.handAnchor(),
  });
  demo = createDemo({ catalog, layout, state, physics, records, flights, shelf, slots, hud, skills });
  const save = createSave({
    catalog,
    layout,
    state,
    hand,
    shelf,
    physics,
    skills,
    player,
    slots,
    records,
    flights,
    hud,
    layouts: LAYOUTS,
    useLayout,
    turntable,
  });

  const intro = createIntro({
    layout,
    records,
    camera: gfx.camera,
    canvas,
    hud,
    onSkipPress: () => input.swallowNextPress(), // 点画面跳过的那一下别再算成一次作业（v0.9.0）
    onDone: () => {
      // 演出结束：把物理世界摆到布局位姿（刚体本来就停在那儿，这一步顺带把渲染实例对齐）
      physics.reset(LAYOUTS[layoutIndex].poses, state);
      records.flush();
    },
  });

  /** 播这一局的开场动画（v0.9.0：开新局 / 重新开始 / 换一批都播；读档不播） */
  function startIntro() {
    if (!started) return;
    demo.cancel();
    intro.begin(difficultyId, LAYOUTS[layoutIndex].poses, touchShown ? INTRO.hintTouch : INTRO.hint);
  }

  function panelInfo() {
    return {
      elapsedMs,
      ok: shelf.stats.ok,
      total: catalog.recordCount,
      snap: skills.snapshot(),
      slots: save.list(),
      lastSlot: save.lastSlot(),
      saveText: panelNote,
      demo: demo.info(),
      difficulty: difficultyLabel(),
      canSwap: layoutsOf(difficultyId).length > 1,
    };
  }

  function refreshPanel() {
    if (paused) hud.setPausePanel(true, panelInfo());
  }

  /** 开 / 关暂停面板。打开即暂停（物理与计时都停），并把鼠标放出来点按钮 */
  function setPause(open) {
    if (!started || paused === open) return;
    paused = open;
    if (open) panelNote = '';
    hud.setPausePanel(open, open ? panelInfo() : null);
    music.setPaused(open); // 唱片机的音乐跟着一起挂起 / 恢复
    if (open) input.exitLock();
    else input.requestLock();
  }

  /**
   * 存一份档（v0.8.0：写进指定槽位；slot 省略或 0 = 最近使用的槽位）。
   * 还有唱片没落定时：自动保存先推迟，强制保存（手动 / 页面隐藏）先把物理推进到落定；
   * 幽灵正在归位时也一样（强制保存会先让正在飞的那几张立刻落位）。
   */
  function requestSave(force, slot) {
    if (!started) return false;
    if (skills.ghostBusy()) {
      if (!force) {
        retryIn = SAVE.retrySec;
        return false;
      }
      skills.flushGhost(); // 免得存下悬在半空的唱片
    }
    if (physics.activeCount > 0) {
      if (!force) {
        retryIn = SAVE.retrySec;
        return false;
      }
      physics.settle(SAVE.maxSettleSteps); // 免得存下悬在半空的唱片
      records.flush();
    }
    retryIn = 0;
    sinceSave = 0;
    placeDirtyAt = -1;
    lastShelfKey = shelf.stats.ok + shelf.stats.bad;
    const target = slot > 0 ? slot : save.lastSlot();
    const ok = save.write(
      save.snapshot({
        layoutIndex,
        layoutId: LAYOUTS[layoutIndex].id,
        elapsedMs,
        difficultyId,
        difficultyLabel: difficultyLabel(),
      }),
      target,
    );
    if (ok && slot > 0) save.setLastSlot(slot); // 手动存进哪个槽，哪个槽就是「最近使用」
    return ok;
  }

  /** 手动存入某个槽位（0 = 最近使用的槽位） */
  function saveToSlot(slot) {
    if (!started) {
      hud.toast('还没开始玩，不用存');
      return;
    }
    const target = slot > 0 ? slot : save.lastSlot();
    const ok = requestSave(true, slot);
    panelNote = ok ? `已存入槽位 ${target}` : `槽位 ${target} 存不了：浏览器不让写存档`;
    if (!paused) hud.toast(ok ? `已存入槽位 ${target}` : '保存失败：浏览器不让写存档');
    refreshPanel();
  }

  /** 删除某个槽位的存档（面板里二次确认后才调用） */
  function deleteSlot(slot) {
    save.clear(slot);
    panelNote = `已删除槽位 ${slot} 的存档`;
    refreshPanel();
  }

  /** 演示开始（v0.8.0：暂停菜单里输完 4 位密码才走到这里）：先关掉暂停面板，再开始 */
  function startDemo() {
    if (!started) return;
    if (intro.running) {
      panelNote = '开场动画还没播完，等它播完再开演示';
      refreshPanel();
      return;
    }
    if (skills.ghostBusy()) {
      panelNote = '幽灵打工正在归位，等它忙完再开演示';
      refreshPanel();
      return;
    }
    setPause(false);
    demo.start(); // 地上没有可归位的唱片时它自己会给提示
  }

  /** 演示停止（暂停菜单里点「停止演示」，不需要密码） */
  function stopDemo() {
    if (!demo.running) return;
    demo.stop();
    requestSave(true); // 演示代劳的进度也存一份
    panelNote = '演示已停止';
    refreshPanel();
  }

  /** 读档。boot 时静默读（失败只把原因写到开始面板），手动读档给提示；slot 省略 = 最近使用的槽位 */
  function loadSave(manual, slot) {
    demo.cancel(); // 演示中途读档：先放弃演示（飞行由 save.apply 的 flights.clear() 清掉）
    intro.cancel(); // 开场动画中途读档：直接放弃演出（读档不播）
    if (finale) finale.reset();
    if (actions) actions.resetCounts();
    const target = slot > 0 ? slot : save.lastSlot();
    const d = save.read(target);
    if (!d) {
      if (manual) {
        panelNote = `槽位 ${target} 还没有存档`;
        hud.toast('还没有存档');
        refreshPanel();
      }
      return '还没有存档';
    }
    const err = save.apply(d);
    if (err) {
      if (manual) {
        panelNote = `槽位 ${target} 读不了：${err}`;
        hud.toast(`读不了存档：${err}`);
        refreshPanel();
      }
      return err;
    }
    save.setLastSlot(target); // 读了哪个槽，哪个槽就是「最近使用」
    elapsedMs = d.elapsedMs;
    resetWalk();
    sinceSave = 0;
    placeDirtyAt = -1;
    lastShelfKey = shelf.stats.ok + shelf.stats.bad;
    skills.update(0); // 刷新技能按钮与等级条
    if (manual) {
      panelNote = `已读取槽位 ${target}`;
      hud.toast('已读取存档');
      refreshPanel();
    }
    return null;
  }

  /** 回到当前这批唱片的震后布局，一切清零 */
  function resetWorld() {
    demo.cancel(); // 演示中途重开 / 换一批：先放弃演示
    if (finale) finale.reset();
    if (actions) actions.resetCounts();
    state.fill(0);
    hand.clear();
    flights.clear();
    turntable.reset(); // 唱片机里的那张回到地面，音乐停
    shelf.reset();
    skills.reset();
    physics.reset(LAYOUTS[layoutIndex].poses, state);
    records.flush();
    slots.sync(shelf);
    ghost.hide();
    skills.update(0);
    elapsedMs = 0;
    sinceSave = 0;
    placeDirtyAt = -1;
    lastShelfKey = 0;
    retryIn = 0;
    player.setPose(PLAYER.start.x, PLAYER.start.z, Math.atan2(PLAYER.start.x, PLAYER.start.z), 0);
    resetWalk(); // 出生点的瞬移不算步数（要在 setPose 之后清零）
    hud.setHand(hand);
    hud.setProgress({ ok: 0, bad: 0, total: catalog.recordCount });
  }

  /** 侧边「技能」按钮（v0.9.1 追评）：打开暂停面板并直接切到技能 tab */
  function openSkillsPanel() {
    if (!started || finale.active) return;
    hud.setPauseTab('skills');
    setPause(true);
  }

  /** 通关结算的数据行（v0.9.1 追评）：木板上一条条刻出来 */
  function settleRows() {
    const snap = skills.snapshot();
    const u = skills.uses;
    const c = actions.counts;
    const total = catalog.recordCount;
    const uses = u.hint1 + u.hint2 + u.summon + u.ghost;
    const firstTry = total - shelf.stats.wrongRecords;
    return [
      { k: '用时', v: formatElapsed(elapsedMs) },
      { k: '难度', v: difficultyLabel() },
      { k: '完成', v: `${shelf.stats.ok} / ${total} 张 · ${catalog.albums.length} 个专辑` },
      { k: '步数', v: `${steps()} 步（走了 ${Math.round(walkDist)} 米）` },
      { k: '等级', v: `Lv ${snap.level}` },
      { k: '技能使用', v: `共 ${uses} 次` },
      { k: '· 高亮唱片', v: `${u.hint1} 次` },
      { k: '· 高亮货架', v: `${u.hint2} 次` },
      { k: '· 召唤到手', v: `${u.summon} 次` },
      { k: '· 幽灵打工', v: `${u.ghost} 次` },
      { k: '一次摆对', v: `${firstTry} 张` },
      { k: '摆错过', v: `${shelf.stats.wrongRecords} 张（共 ${shelf.stats.badPlaces} 次）` },
      { k: '拾取 / 丢弃', v: `${c.pick} 次 / ${c.drop} 次` },
    ];
  }

  /**
   * 重新开始（v0.9.1 改）：不再原地重置 + 播开场，而是退出这一局、回到**没选难度**的主菜单（开始面板）。
   * 玩家在主菜单重新选难度 → 点「进入店铺」才开始新局（走 startNew，照旧播开场动画）。
   * 存档槽位里的存档不动（存档是玩家的东西，只在槽位行上单独删）。
   */
  function restart() {
    if (!started) {
      // 已经在主菜单（开始面板里的次按钮「重新开始」）：清掉已选难度，回到「没选难度」的样子
      pickedId = null;
      showStart();
      return;
    }
    intro.cancel(); // 开场动画中途点重开：放弃演出
    if (paused) {
      // 暂停面板里点的：只关面板，不请求鼠标锁定（马上要回主菜单点按钮）
      paused = false;
      hud.setPausePanel(false, null);
    }
    resetWorld(); // 放弃这一局：世界回到布局初始（手牌清空、进度归零、玩家回出生点）
    started = false; // 先置未开始：下面放开鼠标触发的锁变化不会再弹暂停面板
    input.exitLock(); // 放开鼠标，主菜单才能点
    music.setPaused(true);
    actions.setEnabled(false); // 收起准星影子与作业模式
    highlight.hideRecords();
    highlight.hideTarget();
    hud.setLockHint('');
    hud.setPlayerBar(null);
    panelNote = '';
    // 主菜单：没选难度（四个难度按钮都不高亮，说明行提示先选一个难度）
    pickedId = null;
    menuSaveDifficulty = null;
    hud.setStartMode({ loaded: false });
    showStart();
    hud.showStart();
  }

  function swap() {
    const list = layoutsOf(difficultyId);
    if (list.length < 2) {
      hud.toast('这个难度只有一套布局');
      return;
    }
    if (paused) setPause(false);
    useLayout(list[(list.indexOf(layoutIndex) + 1) % list.length]);
    resetWorld();
    startIntro(); // v0.9.0：换一批同样重播开场动画
    hud.toast(`已换一批：${LAYOUTS[layoutIndex].name}`);
    panelNote = `已换一批：${LAYOUTS[layoutIndex].name}（存档保留）`;
    refreshPanel();
  }

  /** 用某个难度开新局（v0.9.0）：切到该难度的第一套布局 → 清零 → 播开场动画 */
  function startNew(id) {
    const list = layoutsOf(id);
    if (!list.length) return;
    intro.cancel();
    useLayout(list[0]);
    resetWorld();
    started = true;
    hud.hideStart();
    music.setPaused(false); // 这一下是用户手势：把被浏览器拦住的音频上下文放出来
    input.requestLock();
    startIntro();
  }

  /** 继续当前这一局（读到的存档 / 已经开好的局）：不播开场动画 */
  function continuePlay() {
    started = true;
    hud.hideStart();
    music.setPaused(false);
    input.requestLock();
  }

  // ── 启动：旧单键存档先迁移到槽位 1，再看最近使用的槽位里有没有能读的档 ──
  save.migrate();
  const bootErr = loadSave(false);
  let menuSaveDifficulty = bootErr ? null : difficultyId; // 开始面板上显示的「存档难度」（没有就是 null；v0.9.1 起可变）
  if (!bootErr) pickedId = difficultyId; // 有存档：开始面板默认选中存档的难度，主按钮就是「继续」
  const showStart = () =>
    hud.setStartDifficulty({ levels: DIFFICULTY.levels, picked: pickedId, saveDifficulty: menuSaveDifficulty });
  showStart();
  hud.setStartMode({
    loaded: !bootErr,
    elapsedMs,
    ok: shelf.stats.ok,
    total: catalog.recordCount,
    note: bootErr && bootErr !== '还没有存档' ? `发现一份读不了的存档（${bootErr}），已开新局。` : '',
  });
  hud.setHand(hand);
  hud.setProgress({ ok: shelf.stats.ok, bad: shelf.stats.bad, total: catalog.recordCount });
  hud.setDemo(demo.info());
  skills.update(0);
  const buildMs = performance.now() - t0;
  stats.buildMs = Math.round(buildMs);

  hud.onPickDifficulty((id) => {
    pickedId = id;
    try {
      localStorage.setItem(DIFFICULTY.key, id);
    } catch {
      /* 存不下就不存，不打断游戏 */
    }
    showStart();
  });
  hud.onStart((mode) => {
    if (mode !== 'new') {
      continuePlay();
      return;
    }
    if (!pickedId) {
      hud.toast('先选一个难度'); // 主菜单没选难度时点主按钮：只给提示，不开始
      return;
    }
    startNew(pickedId);
  });
  input.onLockChange((locked, failed) => {
    if (AUTO || !started || finale.active) return;
    // 锁不上（failed）时不弹面板：画面上常驻一条提示，玩家点一下画面就会再试一轮
    if (failed) return;
    if (!locked) setPause(true); // Esc 收走了鼠标 = 暂停
  });
  if (AUTO) {
    // 自动化截图：不显示开始面板；?difficulty=xxx 指定难度（没读到存档时才会换布局），?intro=1 播开场动画
    if (bootErr && params.has('difficulty')) {
      useLayout(layoutsOf(pickedId)[0]);
      resetWorld();
    }
    started = true;
    hud.hideStart();
    if (params.has('intro')) startIntro();
  }

  // 页面隐藏 / 关闭时存一份（强制：没落定的先落定）
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') requestSave(true);
  });
  window.addEventListener('pagehide', () => requestSave(true));

  // 调试 / 自动化入口
  window.__rsr = {
    gfx, layout, catalog, records, player, input, stats, hud, physics, hand, flights, actions, state, shelf, aim, slots, ghost, spirit,
    skills, highlight, save, LAYOUTS, setPause, requestSave, loadSave, restart, swap,
    backAtlas, turntable, turntableView, music, demo, startDemo, stopDemo, saveToSlot, deleteSlot, castSkill,
    applyQuality, QUALITY, decor,
    intro, startNew, continuePlay, DIFFICULTY, layoutsOf, doorSwing, // v0.9.0
    levelFx, finale, // v0.9.1 追评：升级光环 / 通关庆祝
    get quality() {
      return qualityId;
    },
    get touchMode() {
      return touchShown;
    },
    get elapsedMs() {
      return elapsedMs;
    },
    get walk() {
      return { dist: walkDist, steps: steps() };
    },
    get started() {
      return started;
    },
    get paused() {
      return paused;
    },
    get layoutIndex() {
      return layoutIndex;
    },
    get difficulty() {
      return difficultyId;
    },
    get picked() {
      return pickedId;
    },
  };

  const inp = input.state;
  let last = performance.now();
  let accT = 0;
  let accN = 0;
  let demoWas = false; // 上一帧演示是否在跑（用于「停下来就存一份」）

  /**
   * 镜头接管（v0.8.0 演示模式；v0.9.1 抽成通用，演示与幽灵打工共用）：把相机平滑到 view() 给的位姿。
   * view 返回 { px, py, pz, lx, ly, lz, posRate, lookRate, cut? }；cam 是这份平滑的状态。
   * 默认首次从当前镜头起步（不瞬移）；view.cut 为真时第一帧直接切过去（幽灵打工：镜头切到幽灵附近）。
   * 没有 view（没人接管）时由主循环把 cam.init 复位，下一次重新起步。
   */
  function applyCineView(dt, v, cam) {
    if (!v) return;
    if (!cam.init) {
      if (v.cut) {
        // 直接切过去
        cam.x = v.px;
        cam.y = v.py;
        cam.z = v.pz;
        cam.lx = v.lx;
        cam.ly = v.ly;
        cam.lz = v.lz;
        cam.init = true;
      } else {
        // 从当前的镜头位姿起步（不瞬移）：位置取相机位置，视线目标取相机正前方 1 m
        const m = gfx.camera.matrixWorld.elements;
        const c = gfx.camera.position;
        cam.x = c.x;
        cam.y = c.y;
        cam.z = c.z;
        cam.lx = c.x - m[8];
        cam.ly = c.y - m[9];
        cam.lz = c.z - m[10];
        cam.init = true;
      }
    }
    const kp = 1 - Math.exp(-v.posRate * dt);
    const kl = 1 - Math.exp(-v.lookRate * dt);
    cam.x += (v.px - cam.x) * kp;
    cam.y += (v.py - cam.y) * kp;
    cam.z += (v.pz - cam.z) * kp;
    cam.lx += (v.lx - cam.lx) * kl;
    cam.ly += (v.ly - cam.ly) * kl;
    cam.lz += (v.lz - cam.lz) * kl;
    gfx.camera.position.set(cam.x, cam.y, cam.z);
    gfx.camera.lookAt(cam.lx, cam.ly, cam.lz);
    gfx.camera.updateMatrixWorld();
  }

  gfx.renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;

    input.poll();
    if (inp.pause && !hud.isGateOpen() && !finale.active) setPause(!paused); // 密码门 / 通关庆祝时 Esc 不切暂停
    if (started && !paused) {
      if (intro.running) {
        // 开场动画（v0.9.0）：视角停在玩家位姿，只推进演出（唱片 / 门 / 镜头抖动）；不走动、不计时、不存档
        player.apply();
        intro.update(dt);
      } else if (finale.active) {
        // 通关庆祝（v0.9.1 追评）：镜头绕店 → 小幽灵礼花 → 木板结算；玩家 / 动作 / 技能 / 计时全停
        finale.update(dt);
      } else {
        // 镜头接管（v0.9.1 演示模式；v0.9.2 起幽灵打工不再抢镜头：镜头一直是玩家视角）
        const demoOn = demo.running;
        const demoV = demoOn ? demo.view() : null;
        if (demoV) {
          applyCineView(dt, demoV, demoCam);
        } else if (demoOn) {
          // 演示进行中、但这一帧没有正在处理的那张（两张之间的 50 ms 空隙）：镜头停在原地，
          // 不能落进「回到玩家视角」那一支，否则每张唱片之间都会闪回玩家画面一帧
        } else {
          demoCam.init = false;
          player.update(dt, inp);
          player.apply();
          gfx.camera.updateMatrixWorld();
        }
        demo.update(dt); // M6：演示自己推进（一张落地后再起飞下一张）
        if (demoWas && !demo.running) requestSave(false); // 演示停下来（或跑完）就把进度存一份
        demoWas = demo.running;
        actions.setEnabled(!demo.running); // 只有演示期间不能拾取 / 摆放 / 取回 / 丢弃 / 轮换（幽灵打工不冻结玩家，v0.9.2）
        actions.update(dt, inp);
        if (inp.skill === 1) skills.castHint1(); // 演示期间技能自己会拒绝并给提示
        else if (inp.skill === 2) skills.castHint2();
        else if (inp.skill === 3) skills.castSummon();
        else if (inp.skill === 4) skills.castGhost(); // v0.8.0
        flights.update(dt);
        physics.step();
        skills.update(dt);
        spirit.update(dt); // v0.8.0：小幽灵的移动 / 浮动 / 淡入淡出
        turntable.update(dt, inp); // v0.3.0：唱片机按键 + 唱片转动

        if (!demo.running) {
          // 计时（只在暂停面板里显示）与自动保存；演示期间不计时、不自动存
          elapsedMs += dt * 1000;
          // 步数（v0.9.2）：按玩家的水平位移累计（被墙挡住 / 站桩不动都不算）
          {
            const mx = player.state.x - lastWalkX;
            const mz = player.state.z - lastWalkZ;
            if (mx !== 0 || mz !== 0) {
              walkDist += Math.hypot(mx, mz);
              lastWalkX = player.state.x;
              lastWalkZ = player.state.z;
            }
          }
          sinceSave += dt;
          const key = shelf.stats.ok + shelf.stats.bad;
          if (key !== lastShelfKey) {
            lastShelfKey = key;
            placeDirtyAt = elapsedMs;
          }
          if (sinceSave >= SAVE.autoSec) requestSave(false);
          else if (placeDirtyAt >= 0 && elapsedMs - placeDirtyAt >= SAVE.afterPlaceSec * 1000) requestSave(false);
          if (retryIn > 0) {
            retryIn -= dt;
            if (retryIn <= 0) requestSave(false);
          }
        }
        // 通关检测（v0.9.1 追评）：3200 张全部归位、没有唱片还在飞 → 进入庆祝
        if (!finale.done && !demo.running && shelf.stats.ok >= catalog.recordCount && flights.count() === 0) {
          finale.start(settleRows());
          actions.setEnabled(false);
          input.exitLock();
          hud.setLockHint('');
        }
      }
    }
    if (started && !paused) levelFx.update(dt);
    records.flush();
    hud.setPlayerBar(started && !paused ? turntable.hudInfo() : null);
    hud.setLockHint(started && !paused && !AUTO && !inp.locked && !inp.touch && !demo.running && !finale.active ? LOCK.hint : '');
    hud.setDemo(demo.info());
    gfx.render();
    input.endFrame();

    const info = gfx.renderer.info.render;
    stats.calls = info.calls;
    stats.triangles = info.triangles;
    accT += dt;
    accN++;
    if (accT >= 0.5) {
      stats.fps = accN / accT;
      stats.frameMs = (accT / accN) * 1000;
      accT = 0;
      accN = 0;
      if (DEBUG) {
        const p = player.state;
        const deg = (r) => ((r * 180) / Math.PI).toFixed(0);
        const t = actions.target;
        let aimText = '—';
        if (t.kind === 'record') aimText = `地上 ${actions.describe(t.index)} ${t.dist.toFixed(2)} m`;
        else if (t.kind === 'slot') {
          const occ = shelf.occupant[t.slot];
          aimText = `槽位 ${actions.describe(t.slot)} ${occ >= 0 ? `已放 ${actions.describe(occ)}` : '空'} ${t.dist.toFixed(2)} m`;
        } else if (t.area) aimText = `—（${t.area}）`;
        const sk = skills.snapshot();
        hud.setDebug(
          `fps ${stats.fps.toFixed(1)}（${stats.frameMs.toFixed(1)} ms）  draw call ${stats.calls}  三角形 ${stats.triangles}\n` +
            `位置 (${p.x.toFixed(2)}, ${p.z.toFixed(2)})  朝向 ${deg(p.yaw)}°  俯仰 ${deg(p.pitch)}°  启动 ${stats.buildMs} ms\n` +
            `物理 ${physics.stats.stepMs.toFixed(2)} ms  活跃刚体 ${physics.activeCount}  ` +
            `准星 ${aimText}  手牌 ${hand.size()}/${HAND.max}\n` +
            `归位 ${shelf.stats.ok}/${catalog.recordCount}  错放 ${shelf.stats.bad}  整辑专辑 ${shelf.stats.albums}/${catalog.albums.length}  模式 ${actions.mode || '—'}\n` +
            `技能 高亮唱片 Lv${sk.skills.hint1.lv}  高亮货架 Lv${sk.skills.hint2.lv}（${sk.skills.hint2.granLabel}）  召唤到手 Lv${sk.skills.summon.lv}  幽灵打工 Lv${sk.skills.ghost.lv}\n` +
            `等级 ${sk.level}（${sk.done}/${sk.need}）  技能点 ${sk.points}  累计 ${sk.everCount} 辑\n` +
            `唱片机 ${turntable.record >= 0 ? `${actions.describe(turntable.record)} 第 ${turntable.seq + 1} 首` : '空'}` +
            `  ${turntable.playing ? '播放中' : '停止'}${turntable.near ? '  在旁边' : ''}  音频 ${music.state}  已循环 ${music.loops} 轮\n` +
            `用时 ${formatElapsed(elapsedMs)}  难度 ${difficultyLabel()}  布局 ${LAYOUTS[layoutIndex].name}（${stats.layoutId}）  ` +
            `${!started ? '未开始' : paused ? '已暂停' : intro.running ? '开场动画' : '进行中'}  上次保存 ${sinceSave.toFixed(0)} 秒前\n` +
            `演示 ${demo.running ? `${demo.speed}×  还剩 ${demo.info().remaining} 张` : '关'}` +
            `  开场 ${intro.running ? `${(intro.progress * 100).toFixed(0)}%（共 ${intro.seconds.toFixed(1)} 秒）` : '—'}`,
        );
      }
    }
  });
}

boot();
