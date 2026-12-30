// M7 验收 D：触屏 HUD（虚拟摇杆、右上角暂停、手牌栈顶详情行、唱片机控制条）+ 暂停面板里的画质行，在多档视口下不越界、不截断、不互相压住。
// 在 tools/verify-m5-viewports.js 的全部检查之上加 M7 的几项；视口模拟的做法完全一样
// （把页面样式表里的 @media 按目标尺寸重新解算，再用注入 CSS 把 html/body 收成目标尺寸、fixed 元素改 absolute，不要手抄等价 @media）。
// run_script 的函数体：page / assert / console 在作用域内。
// 【已过期 · v0.8.0】这个脚本断言的是 v0.8.0 之前的产品决定，直接跑会失败或给出误导结论：
//   失效点：暂停面板的 hintUp（现在是四行技能）。
//   v0.8.0 的对应验收见 tools/verify-v080-a.js（等级 / 提示双技能 / 去招牌）、-b.js（下蹲 / 幽灵）、
//   -c.js（暂停面板 / 三槽存档 / 密码门 / 演示镜头）、-d.js（视口）、-e.js（下蹲距离 / 升级 / 旧档兼容）、
//   -f.js 与 -g.js（幽灵实拍）。要恢复本脚本，按 docs/CHANGELOG.md 的 v0.8.0 段重写断言。
const out = { viewports: [] };

// —— 准备最挤的状态：技能 9 级（按钮副标题最长）+ 三个技能都在冷却 + 手牌装满 10 张 + 触屏模式 ——
out.prep = await page.evaluate(() => {
  const R = window.__rsr;
  R.skills.level.hint1 = 9;
  R.skills.level.hint2 = 9;
  R.skills.level.summon = 9;
  let picked = 0;
  for (let r = 0; r < 3200 && R.hand.size() < 1; r++) if (R.state[r] === 0 && R.actions.pickGround(r)) picked++;
  const cast = [R.skills.castHint1(), R.skills.castHint2(), R.skills.castSummon()];
  for (let r = 0; r < 3200 && R.hand.size() < 10; r++) if (R.state[r] === 0 && R.actions.pickGround(r)) picked++;
  // 第一次触屏：摇杆与右上角暂停按钮出现
  const el = document.getElementById('scene');
  const r = el.getBoundingClientRect();
  const t = new Touch({ identifier: 1, target: el, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
  el.dispatchEvent(new TouchEvent('touchstart', { touches: [t], targetTouches: [t], changedTouches: [t], bubbles: true, cancelable: true }));
  el.dispatchEvent(new TouchEvent('touchend', { touches: [], targetTouches: [], changedTouches: [t], bubbles: true, cancelable: true }));
  return { picked, cast, hand: R.hand.size(), touchMode: R.touchMode, stickHidden: document.getElementById('stick').hidden };
});
await page.waitForTimeout(500);

const SIZES = [
  [1920, 1080],
  [1164, 655],
  [1024, 768],
  [860, 640],
  [640, 480],
  [560, 800],
  [393, 852],
  [360, 640],
];

// 页面里装「按目标尺寸解算样式表」「填最坏文案」「手牌栏放最长的专辑名」三个函数（测量与截图共用）
await page.evaluate(() => {
  const styleEl = document.querySelector('head style:not(#__vp)');
  window.__vpOrig = styleEl.textContent;

  window.__vpApply = ({ W, H }) => {
    const parse = (cond) => {
      const re = /(min|max)-(width|height)\s*:\s*(\d+)px/g;
      let m;
      let known = false;
      let ok = true;
      while ((m = re.exec(cond))) {
        known = true;
        const v = +m[3];
        const cur = m[2] === 'width' ? W : H;
        if (m[1] === 'max' ? cur > v : cur < v) ok = false;
      }
      return { known, ok };
    };
    const css = [];
    const walk = (rules) => {
      for (const rule of rules) {
        if (rule.type === CSSRule.MEDIA_RULE) {
          const m = parse(rule.conditionText);
          if (!m.known) css.push(rule.cssText); // 不是宽高条件（prefers-* 之类）原样保留
          else if (m.ok) walk(rule.cssRules); // 命中：拆开
          // 不命中：丢掉
        } else {
          css.push(rule.cssText);
        }
      }
    };
    // 每次都从原始样式文本重新解析：上一档解算后样式表里已经没有 @media 了，直接再走一遍会继承上一档的布局
    const src = new CSSStyleSheet();
    src.replaceSync(window.__vpOrig);
    walk(src.cssRules);
    styleEl.textContent = css.join('\n');

    let st = document.getElementById('__vp');
    if (!st) {
      st = document.createElement('style');
      st.id = '__vp';
      document.head.appendChild(st);
    }
    st.textContent =
      `html,body{width:${W}px!important;height:${H}px!important;position:relative!important;overflow:hidden!important}` +
      `#scene,#crosshair,#start,#debug,#fatal,#hand,#toast,#progress,#skills,#hudBtns,#pausePanel,#player,#lockHint,#stick,#pauseBtnTouch{position:absolute!important}` +
      `#debug{display:none!important}`;
  };

  window.__vpRestore = () => {
    document.querySelector('head style:not(#__vp)').textContent = window.__vpOrig;
    const st = document.getElementById('__vp');
    if (st) st.remove();
  };

  // 面板里放最长的文案（测量与截图共用）：
  // 技能点 96（480 个专辑全完成且一点没花）、累计 480 个专辑、再 5 个得 1 点；用时 100 小时；总进度 3200 / 3200
  window.__vpLongest = () => {
    const R = window.__rsr;
    R.setPause(true);
    R.hud.renderSkillPanel({ ...R.skills.snapshot(), points: 96, everCount: 480, left: 5 });
    document.getElementById('elapsed').textContent = '已用时长 100:00:00 · 总进度 3200 / 3200';
    document.getElementById('saveStatus').textContent = '上次保存 23:59:59';
  };

  // 手牌栏：10 张，栈顶是「专辑名 · 作者 · 类型」最长的那一张（M7 的详情行取最坏文案）
  window.__vpHand = () => {
    const R = window.__rsr;
    let best = 0;
    let bestLen = -1;
    for (let r = 0; r < R.catalog.recordCount; r++) {
      const a = R.catalog.albums[R.catalog.recordToAlbum[r]];
      const len = (a.title + a.artistName + a.genreName).length;
      if (len > bestLen) {
        bestLen = len;
        best = r;
      }
    }
    const stack = [best];
    for (let r = 0; r < 10 && stack.length < 10; r++) if (r !== best) stack.push(r);
    R.hud.setHand({ size: () => stack.length, top: () => stack[stack.length - 1], stack, max: 10 });
    const meta = document.getElementById('handMeta');
    return { record: best, len: bestLen, metaText: meta.textContent, metaHidden: meta.hidden };
  };
});

// —— 先自检视口模拟本身：窄 / 宽两档必须解算出不同的布局，而且同一尺寸解算两次结果一样 ——
out.harness = await page.evaluate(() => {
  const R = window.__rsr;
  const card = () => document.querySelector('#pausePanel .card');
  R.setPause(true);
  window.__vpApply({ W: 360, H: 640 });
  const narrow = getComputedStyle(card()).display;
  const keysNarrow = getComputedStyle(document.getElementById('keysHelp')).display;
  window.__vpApply({ W: 1164, H: 655 });
  const wide = getComputedStyle(card()).display;
  const keysWide = getComputedStyle(document.getElementById('keysHelp')).display;
  window.__vpApply({ W: 360, H: 640 });
  const narrowAgain = getComputedStyle(card()).display;
  window.__vpRestore();
  R.setPause(false);
  return {
    narrow,
    wide,
    narrowAgain,
    keysNarrow,
    keysWide,
    ok: narrow === 'block' && wide === 'grid' && narrowAgain === 'block' && keysNarrow === 'none' && keysWide !== 'none',
  };
});
out.problems = out.harness.ok ? [] : ['视口模拟失效：窄档 / 宽档解算结果没区分开，或同一尺寸两次解算不一致'];

for (const [W, H] of SIZES) {
  const res = await page.evaluate(
    (arg) => {
      const R = window.__rsr;
      const { W, H } = arg;
      window.__vpApply(arg);

      // 最挤的文案：进度与错放都取最大位数，提示取最长的一条，唱片机控制条出现，演示开着（「还剩 N 张」挤进按钮行）
      R.hud.setProgress({ ok: 3200, bad: 3200, total: 3200 });
      R.hud.toast('手牌已满 10 张，先摆上货架或按 G 丢弃');
      R.hud.setPlayerBar({ visible: true, now: '正在播放：霓虹来信 · 近藤遥', insertLabel: '放入', playLabel: '暂停' });
      R.hud.setDemo({ running: true, speed: 16, remaining: 3200, total: 3200, stage: 'fly' });
      const handInfo = window.__vpHand();

      const rect = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { l: +r.left.toFixed(1), t: +r.top.toFixed(1), r: +r.right.toFixed(1), b: +r.bottom.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
      };
      const inside = (r, box) => r && r.l >= box.l - 0.5 && r.r <= box.r + 0.5 && r.t >= box.t - 0.5 && r.b <= box.b + 0.5;
      const hit = (a, b) => a && b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
      const grow = (r, d) => (r ? { l: r.l - d, t: r.t - d, r: r.r + d, b: r.b + d, w: r.w + 2 * d, h: r.h + 2 * d } : null);
      // 只用于「不换行 + 省略号」的元素（进度文字 / 手牌文字 / 技能按钮 / 常驻按钮 / 详情行）：溢出一律算截断
      const clipped = (el) => !!el && el.scrollWidth > el.clientWidth + 1;
      const textUnion = (el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const rects = [...range.getClientRects()];
        if (!rects.length) return null;
        const u = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
        for (const q of rects) {
          u.l = Math.min(u.l, q.left);
          u.t = Math.min(u.t, q.top);
          u.r = Math.max(u.r, q.right);
          u.b = Math.max(u.b, q.bottom);
        }
        return u;
      };
      const vp = { l: 0, t: 0, r: W, b: H };
      const $ = (id) => document.getElementById(id);

      const prog = rect($('progress'));
      const progText = $('progressText');
      const progBar = rect($('progressBar'));
      const hand = rect($('hand'));
      const handCap = $('handCap');
      const toast = rect($('toast'));
      const cross = rect($('crosshair'));
      const stack = [...$('handStack').children].map(rect);
      const drop = rect($('dropBtn'));
      const skills = rect($('skills'));
      const btn = { h1: rect($('skillHint1')), h2: rect($('skillHint2')), sum: rect($('skillSummon')) };
      const ring = { h1: grow(btn.h1, 9), h2: grow(btn.h2, 9), sum: grow(btn.sum, 9) }; // 冷却圈比按钮大 9px
      const subs = ['skillHint1', 'skillHint2', 'skillSummon'].map((id) => $(id).querySelector('.skill-sub').textContent);
      const hud = rect($('hudBtns'));
      const hudBtn = { pause: rect($('pauseBtn')), save: rect($('saveBtn')), restart: rect($('restartBtn')) };
      const hudTexts = ['pauseBtn', 'saveBtn', 'restartBtn'].map((id) => $(id).textContent.trim());
      const player = rect($('player'));
      const demoInfo = rect($('demoInfo'));

      // —— M7：虚拟摇杆 / 右上角暂停 / 手牌栈顶详情行 ——
      const stick = rect($('stick'));
      const stickKnob = rect($('stickKnob'));
      const pauseT = rect($('pauseBtnTouch'));
      const handMeta = $('handMeta');
      const metaShown = !handMeta.hidden && getComputedStyle(handMeta).display !== 'none';
      const metaRect = metaShown ? rect(handMeta) : null;
      const metaText = metaShown ? textUnion(handMeta) : null;

      const problems = [
        prog && !inside(prog, vp) ? '进度条越出视口' : null,
        prog && hand && prog.b > hand.t ? '进度条压到手牌栏' : null,
        progBar && prog && !inside(progBar, prog) ? '进度条内的进度槽越界' : null,
        clipped(progText) ? '进度文字被截断' : null,
        hand && !inside(hand, vp) ? '手牌栏越出视口' : null,
        hand && prog && hand.t < prog.b ? '手牌栏压到进度条' : null,
        stack.every((s) => inside(s, hand)) ? null : '手牌栈缩略图越出手牌栏',
        drop && hand && !inside(drop, hand) ? '丢弃按钮越出手牌栏' : null,
        clipped(handCap) ? '手牌文字被截断' : null,
        toast && !inside(toast, vp) ? '提示越出视口' : null,
        toast && hand && toast.b > hand.t + 0.5 ? '提示压到手牌栏' : null,
        cross && (Math.abs(cross.l + cross.w / 2 - W / 2) > 1 || Math.abs(cross.t + cross.h / 2 - H / 2) > 1) ? '准星不居中' : null,
        skills && !inside(skills, vp) ? '技能按钮组越出视口' : null,
        !inside(ring.h1, vp) || !inside(ring.h2, vp) || !inside(ring.sum, vp) ? '技能冷却圈越出视口' : null,
        hit(btn.h1, btn.h2) || hit(btn.h2, btn.sum) || hit(btn.h1, btn.sum) ? '技能按钮互相压住' : null,
        hit(skills, prog) ? '技能按钮压到进度条' : null,
        hit(skills, hand) ? '技能按钮压到手牌栏' : null,
        hit(skills, toast) ? '技能按钮压到提示' : null,
        hit(skills, cross) ? '技能按钮压到准星' : null,
        ['skillHint1', 'skillHint2', 'skillSummon'].some((id) => [...$(id).querySelectorAll('.skill-name,.skill-sub')].some(clipped)) ? '技能按钮文字被截断' : null,
        hud && !inside(hud, vp) ? '常驻按钮越出视口' : null,
        hit(hud, prog) ? '常驻按钮压到进度条' : null,
        hit(hud, hand) ? '常驻按钮压到手牌栏' : null,
        hit(hud, skills) ? '常驻按钮压到技能按钮' : null,
        hit(hud, cross) ? '常驻按钮压到准星' : null,
        hit(hud, toast) ? '常驻按钮压到提示' : null,
        hit(hudBtn.pause, hudBtn.save) || hit(hudBtn.save, hudBtn.restart) || hit(hudBtn.pause, hudBtn.restart) ? '常驻按钮互相压住' : null,
        ['pauseBtn', 'saveBtn', 'restartBtn'].some((id) => clipped($(id))) ? '常驻按钮文字被截断' : null,
        // 唱片机控制条（M7 把摇杆放进来后要重新看它有没有被压）
        player && !inside(player, vp) ? '唱片机控制条越出视口' : null,
        hit(player, hand) ? '唱片机控制条压到手牌栏' : null,
        hit(player, toast) ? '唱片机控制条压到提示' : null,
        hit(player, cross) ? '唱片机控制条压到准星' : null,
        hit(player, skills) ? '唱片机控制条压到技能按钮' : null,
        hit(player, hud) ? '唱片机控制条压到常驻按钮' : null,
        hit(player, prog) ? '唱片机控制条压到进度条' : null,
        // 演示信息（触屏下常驻按钮是一行，它会折到第二行）
        demoInfo && !inside(demoInfo, vp) ? '演示信息越出视口' : null,
        demoInfo && hud && !inside(demoInfo, hud) ? '演示信息越出按钮行' : null,
        hit(demoInfo, pauseT) ? '演示信息压到右上角暂停' : null,
        hit(demoInfo, player) ? '演示信息压到唱片机控制条' : null,
        hit(demoInfo, prog) ? '演示信息压到进度条' : null,
        // 摇杆
        stick && !inside(stick, vp) ? '摇杆越出视口' : null,
        stickKnob && stick && !inside(stickKnob, stick) ? '摇杆头越出底座' : null,
        hit(stick, hand) ? '摇杆压到手牌栏' : null,
        hit(stick, hud) ? '摇杆压到常驻按钮' : null,
        hit(stick, skills) ? '摇杆压到技能按钮' : null,
        hit(stick, prog) ? '摇杆压到进度条' : null,
        hit(stick, toast) ? '摇杆压到提示' : null,
        hit(stick, cross) ? '摇杆压到准星' : null,
        hit(stick, player) ? '摇杆压到唱片机控制条' : null,
        hit(stick, pauseT) ? '摇杆压到右上角暂停' : null,
        // 右上角暂停
        pauseT && !inside(pauseT, vp) ? '右上角暂停越出视口' : null,
        hit(pauseT, prog) ? '右上角暂停压到进度条' : null,
        hit(pauseT, hud) ? '右上角暂停压到常驻按钮' : null,
        hit(pauseT, skills) ? '右上角暂停压到技能按钮' : null,
        hit(pauseT, hand) ? '右上角暂停压到手牌栏' : null,
        hit(pauseT, cross) ? '右上角暂停压到准星' : null,
        hit(pauseT, toast) ? '右上角暂停压到提示' : null,
        hit(pauseT, player) ? '右上角暂停压到唱片机控制条' : null,
        // 手牌栈顶详情行：> 560 px 显示，≤ 560 px 隐藏
        metaShown !== W > 560 ? `手牌详情行显示状态不对（应为 ${W > 560 ? '显示' : '隐藏'}）` : null,
        metaShown && clipped(handMeta) ? '手牌详情行被截断' : null,
        // 文字占位（Range 矩形）比行盒高一点（字体上下沿超出 line-height），纵向留 2 px；横向必须完全在框里
        metaShown && metaText && metaRect && (metaText.l < metaRect.l - 0.5 || metaText.r > metaRect.r + 0.5) ? '手牌详情文字横向越出详情行' : null,
        metaShown && metaText && metaRect && (metaText.t < metaRect.t - 2 || metaText.b > metaRect.b + 2) ? '手牌详情文字纵向越出详情行' : null,
        metaShown && metaRect && hand && !inside(metaRect, hand) ? '手牌详情行越出手牌栏' : null,
        // 触屏：左侧那一列的「暂停」让位给右上角暂停按钮
        getComputedStyle($('pauseBtn')).display !== 'none' ? '触屏下左侧「暂停」按钮没有收起' : null,
        document.body.scrollWidth > document.body.clientWidth + 1 ? '出现横向滚动' : null,
      ].filter(Boolean);

      const base = {
        W,
        H,
        prog,
        hand,
        toast,
        cross,
        skills,
        btn,
        subs,
        hud,
        hudBtn,
        hudTexts,
        handCapText: handCap.textContent,
        stackCount: stack.length,
        player,
        stick,
        stickKnob,
        pauseT,
        metaShown,
        metaRect,
        metaText: handInfo.metaText,
        problems,
      };

      // —— 暂停面板（文案取最长的：技能点 96 / 累计 480 专辑 / 用时 100 小时 + 3200 / 3200）——
      window.__vpLongest();
      const panel = rect($('pausePanel'));
      const card = $('pausePanel').querySelector('.card');
      const cardRect = rect(card);
      const up = { hint: rect($('hintUp')), summon: rect($('summonUp')) };
      const saveBtns = { save: rect($('pSave')), load: rect($('pLoad')), restart: rect($('pRestart')), swap: rect($('pSwap')) };
      const resume = rect($('resumeBtn'));
      const qRow = rect($('qualityRow'));
      const qBtns = [...document.querySelectorAll('#qualityRow button')].map(rect);
      const qBtnEls = [...document.querySelectorAll('#qualityRow button')];
      const keysEl = $('keysHelp');
      const keysShown = getComputedStyle(keysEl).display !== 'none';

      // 卡片内边界（去掉边框）：文字只要还在这里面就不会被裁掉
      const ccs = getComputedStyle(card);
      const cr = card.getBoundingClientRect();
      const padBox = {
        l: cr.left + parseFloat(ccs.borderLeftWidth),
        t: cr.top + parseFloat(ccs.borderTopWidth),
        r: cr.right - parseFloat(ccs.borderRightWidth),
        b: cr.bottom - parseFloat(ccs.borderBottomWidth),
      };
      const textIds = ['skillPoints', 'hintDesc', 'summonDesc', 'elapsed', 'keysHelp', 'saveStatus'];
      const textOut = textIds.map((id) => {
        const el = $(id);
        const u = textUnion(el);
        const er = el.getBoundingClientRect();
        return {
          id,
          lines: u ? Math.round((u.b - u.t) / parseFloat(getComputedStyle(el).lineHeight)) : 0,
          hang: u ? +(u.r - er.right).toFixed(1) : 0, // 行尾标点挂出元素右边多少 px（还在卡片内边距里就不算问题）
          over: u ? !(u.l >= padBox.l - 0.5 && u.r <= padBox.r + 0.5 && u.t >= padBox.t - 0.5 && u.b <= padBox.b + 0.5) : false,
          w: u ? +(u.r - u.l).toFixed(1) : 0,
        };
      });
      const overIds = textOut.filter((t) => t.over).map((t) => t.id);

      const panelProblems = [
        panel && !inside(panel, vp) ? '暂停面板遮罩越出视口' : null,
        cardRect && !inside(cardRect, vp) ? '暂停面板卡片越出视口' : null,
        up.hint1 && cardRect && !inside(up.hint1, cardRect) ? '提示升级按钮越出卡片' : null,
        up.summon && cardRect && !inside(up.summon, cardRect) ? '召唤升级按钮越出卡片' : null,
        ['save', 'load', 'restart', 'swap'].some((k) => saveBtns[k] && cardRect && !inside(saveBtns[k], cardRect)) ? '存档按钮越出卡片' : null,
        resume && cardRect && !inside(resume, cardRect) ? '继续按钮越出卡片' : null,
        hit(up.hint1, up.summon) ? '两个升级按钮互相压住' : null,
        ['save', 'load', 'restart', 'swap'].some((a, i, arr) => arr.slice(i + 1).some((b) => hit(saveBtns[a], saveBtns[b]))) ? '存档按钮互相压住' : null,
        overIds.length ? `暂停面板文字越出卡片内边界：${overIds.join(' / ')}` : null,
        card.scrollWidth > card.clientWidth + 1 ? '暂停面板卡片出现横向滚动' : null,
        card.scrollHeight > card.clientHeight + 1 ? '暂停面板内容超出卡片（要滚动才看得全）' : null,
        // —— M7：画质行 ——
        qRow && cardRect && !inside(qRow, cardRect) ? '画质行越出卡片' : null,
        qRow && resume && hit(qRow, resume) ? '画质行压到继续按钮' : null,
        qBtns.some((b) => qRow && !inside(b, qRow)) ? '画质按钮越出画质行' : null,
        qBtns.some((a, i) => qBtns.slice(i + 1).some((b) => hit(a, b))) ? '画质按钮互相压住' : null,
        qBtnEls.some(clipped) ? '画质按钮文字被截断' : null,
        keysShown !== !(W <= 560 && H <= 700) ? `操作说明显示状态不对（应为 ${W <= 560 && H <= 700 ? '隐藏' : '显示'}）` : null,
        // 遮罩必须盖在 HUD 之上：否则手牌栏会压住面板底部的「继续」
        (() => {
          const z = (el) => Number(getComputedStyle(el).zIndex) || 0;
          return z($('pausePanel')) <= z($('hand')) ? '暂停面板没有盖在手牌栏之上' : null;
        })(),
        (() => {
          const z = (el) => Number(getComputedStyle(el).zIndex) || 0;
          return z($('pausePanel')) <= z($('stick')) ? '暂停面板没有盖在摇杆之上' : null;
        })(),
      ].filter(Boolean);
      const panelInfo = {
        panel,
        card: cardRect,
        cardNeedsScroll: card.scrollHeight > card.clientHeight + 1,
        cardScroll: [card.scrollHeight, card.clientHeight],
        cardOverflowX: ccs.overflowX,
        resume,
        saveBtns,
        qRow,
        qBtnW: qBtns.map((b) => b && b.w),
        keysShown,
        text: textOut,
        points: $('skillPoints').textContent,
        hintDesc: $('hintDesc').textContent,
        summonDesc: $('summonDesc').textContent,
        elapsed: $('elapsed').textContent,
        saveStatus: $('saveStatus').textContent,
        problems: panelProblems,
      };
      R.setPause(false);
      R.hud.setPlayerBar(null);
      return { ...base, panel: panelInfo, problems: [...problems, ...panelProblems] };
    },
    { W, H },
  );
  out.viewports.push(res);
}

// —— 截图：触屏 HUD（最窄两档）+ 暂停面板（最窄两档）——
for (const [W, H] of [[393, 852], [360, 640]]) {
  await page.evaluate((arg) => {
    window.__vpApply(arg);
    const R = window.__rsr;
    R.hud.setPlayerBar({ visible: true, now: '正在播放：霓虹来信 · 近藤遥', insertLabel: '放入', playLabel: '暂停' });
    window.__vpHand();
  }, { W, H });
  await page.waitForTimeout(250);
  await page.screenshot({ label: `m7-touch-${W}x${H}` });
  await page.evaluate(() => {
    window.__vpLongest();
  });
  await page.waitForTimeout(250);
  await page.screenshot({ label: `m7-panel-${W}x${H}` });
  await page.evaluate(() => {
    window.__rsr.setPause(false);
    window.__rsr.hud.setPlayerBar(null);
  });
}

// 还原
await page.evaluate(() => {
  window.__vpRestore();
  const R = window.__rsr;
  R.hud.setHand(R.hand);
  R.hud.setProgress({ ok: R.shelf.stats.ok, bad: R.shelf.stats.bad, total: R.catalog.recordCount });
  R.setPause(false);
});

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);

// 返回摘要（完整矩形数据量太大，会把返回值截断）：出问题的那几档才带完整明细
return {
  harness: out.harness,
  problems: out.problems,
  summary: out.viewports.map((v) => ({
    size: `${v.W}x${v.H}`,
    problems: v.problems,
    stick: v.stick,
    pauseT: v.pauseT,
    metaShown: v.metaShown,
    metaRect: v.metaRect,
    metaText: v.metaText,
    player: v.player,
    cardScroll: v.panel.cardScroll,
    needsScroll: v.panel.cardNeedsScroll,
    qRow: v.panel.qRow,
    qBtnW: v.panel.qBtnW,
    keysShown: v.panel.keysShown,
    over: v.panel.text.filter((t) => t.over).map((t) => t.id),
    hang: v.panel.text.filter((t) => t.hang > 1).map((t) => `${t.id} +${t.hang}px`),
  })),
  failed: out.viewports.filter((v) => v.problems.length).map((v) => ({ size: `${v.W}x${v.H}`, problems: v.problems, panel: v.panel })),
  prep: out.prep,
  debug: out.debug,
};
