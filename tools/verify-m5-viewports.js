// M5 验收 D：进度条 + 手牌栏 + 提示 + 准星 + 技能按钮 + 常驻按钮（暂停 / 保存 / 重开）+ 暂停面板在多档视口下不越界、不截断、不互相压住。
// 视口固定 1164×655，所以把页面自己的样式表里的 @media 按目标尺寸解算（匹配的拆开、不匹配的丢掉），
// 再用注入 CSS 把 html/body 收成目标尺寸、fixed 元素改 absolute。
// 不要手抄一份等价的 @media：窗口 1164 下 min-width:561px 的两栏规则会一直生效，手抄版测到的不是目标尺寸的真实布局。
// 暂停面板的文字检查量的是「文字真实占位（Range 矩形）是否越出卡片内边界」，不是 scrollWidth > clientWidth——
// 行尾全角标点会被浏览器挂在行尾外面不换行，只要还在卡片内边距里就不算越界。
// run_script 的函数体：page / assert / console 在作用域内。
// 【已过期 · v0.8.0】这个脚本断言的是 v0.8.0 之前的产品决定，直接跑会失败或给出误导结论：
//   失效点：暂停面板的 hintUp（现在是 hint1Up / hint2Up / summonUp / ghostUp 四行）。
//   v0.8.0 的对应验收见 tools/verify-v080-a.js（等级 / 提示双技能 / 去招牌）、-b.js（下蹲 / 幽灵）、
//   -c.js（暂停面板 / 三槽存档 / 密码门 / 演示镜头）、-d.js（视口）、-e.js（下蹲距离 / 升级 / 旧档兼容）、
//   -f.js 与 -g.js（幽灵实拍）。要恢复本脚本，按 docs/CHANGELOG.md 的 v0.8.0 段重写断言。
const out = { viewports: [] };

// —— 准备最挤的状态：技能 9 级（按钮副标题最长）+ 三个技能都在冷却 + 手牌装满 10 张 ——
out.prep = await page.evaluate(() => {
  const R = window.__rsr;
  R.skills.level.hint1 = 9;
  R.skills.level.hint2 = 9;
  R.skills.level.summon = 9;
  let picked = 0;
  for (let r = 0; r < 3200 && R.hand.size() < 1; r++) if (R.state[r] === 0 && R.actions.pickGround(r)) picked++;
  const cast = [R.skills.castHint1(), R.skills.castHint2(), R.skills.castSummon()];
  for (let r = 0; r < 3200 && R.hand.size() < 10; r++) if (R.state[r] === 0 && R.actions.pickGround(r)) picked++;
  return { picked, cast, hand: R.hand.size(), snap: R.skills.snapshot() };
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

// 页面里装「按目标尺寸解算样式表」「填最坏文案」两个函数（测量与截图共用）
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
      `#scene,#crosshair,#start,#debug,#fatal,#hand,#toast,#progress,#skills,#hudBtns,#pausePanel{position:absolute!important}` +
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
});

// —— 先自检视口模拟本身：窄 / 宽两档必须解算出不同的布局，而且同一尺寸解算两次结果一样 ——
// （解算不是幂等的：一旦样式表里的 @media 被拆掉，后面每一档都会继承上一档的布局——踩过一次）
out.harness = await page.evaluate(() => {
  const R = window.__rsr;
  const card = () => document.querySelector('#pausePanel .card');
  R.setPause(true);
  window.__vpApply({ W: 360, H: 640 });
  const narrow = getComputedStyle(card()).display;
  window.__vpApply({ W: 1164, H: 655 });
  const wide = getComputedStyle(card()).display;
  window.__vpApply({ W: 360, H: 640 });
  const narrowAgain = getComputedStyle(card()).display;
  window.__vpRestore();
  R.setPause(false);
  return { narrow, wide, narrowAgain, ok: narrow === 'block' && wide === 'grid' && narrowAgain === 'block' };
});
out.problems = out.harness.ok ? [] : ['视口模拟失效：窄档 / 宽档解算结果没区分开，或同一尺寸两次解算不一致'];

for (const [W, H] of SIZES) {
  const res = await page.evaluate(
    (arg) => {
      const R = window.__rsr;
      const { W, H } = arg;
      window.__vpApply(arg);

      // 最挤的文案：进度与错放都取最大位数，提示取最长的一条
      R.hud.setProgress({ ok: 3200, bad: 3200, total: 3200 });
      R.hud.toast('手牌已满 10 张，先摆上货架或按 G 丢弃');

      const rect = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { l: +r.left.toFixed(1), t: +r.top.toFixed(1), r: +r.right.toFixed(1), b: +r.bottom.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
      };
      const inside = (r, box) => r && r.l >= box.l - 0.5 && r.r <= box.r + 0.5 && r.t >= box.t - 0.5 && r.b <= box.b + 0.5;
      const hit = (a, b) => a && b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
      const grow = (r, d) => (r ? { l: r.l - d, t: r.t - d, r: r.r + d, b: r.b + d, w: r.w + 2 * d, h: r.h + 2 * d } : null);
      // 只用于「不换行 + 省略号」的元素（进度文字 / 手牌文字 / 技能按钮 / 常驻按钮）：溢出一律算截断
      const clipped = (el) => !!el && el.scrollWidth > el.clientWidth + 1;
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
        // —— M5 新增：左侧常驻按钮 ——
        hud && !inside(hud, vp) ? '常驻按钮越出视口' : null,
        hit(hud, prog) ? '常驻按钮压到进度条' : null,
        hit(hud, hand) ? '常驻按钮压到手牌栏' : null,
        hit(hud, skills) ? '常驻按钮压到技能按钮' : null,
        hit(hud, cross) ? '常驻按钮压到准星' : null,
        hit(hud, toast) ? '常驻按钮压到提示' : null,
        hit(hudBtn.pause, hudBtn.save) || hit(hudBtn.save, hudBtn.restart) || hit(hudBtn.pause, hudBtn.restart) ? '常驻按钮互相压住' : null,
        ['pauseBtn', 'saveBtn', 'restartBtn'].some((id) => clipped($(id))) ? '常驻按钮文字被截断' : null,
      ].filter(Boolean);

      const base = { W, H, prog, hand, toast, cross, skills, btn, subs, hud, hudBtn, hudTexts, handCapText: handCap.textContent, stackCount: stack.length, problems };

      // —— 暂停面板（文案取最长的：技能点 96 / 累计 480 专辑 / 用时 100 小时 + 3200 / 3200）——
      window.__vpLongest();
      const panel = rect($('pausePanel'));
      const card = $('pausePanel').querySelector('.card');
      const cardRect = rect(card);
      const up = { hint: rect($('hintUp')), summon: rect($('summonUp')) };
      const saveBtns = { save: rect($('pSave')), load: rect($('pLoad')), restart: rect($('pRestart')), swap: rect($('pSwap')) };
      const resume = rect($('resumeBtn'));

      // 卡片内边界（去掉边框）：文字只要还在这里面就不会被裁掉
      const ccs = getComputedStyle(card);
      const cr = card.getBoundingClientRect();
      const padBox = {
        l: cr.left + parseFloat(ccs.borderLeftWidth),
        t: cr.top + parseFloat(ccs.borderTopWidth),
        r: cr.right - parseFloat(ccs.borderRightWidth),
        b: cr.bottom - parseFloat(ccs.borderBottomWidth),
      };
      // 文字真实占位（每个行盒一个矩形）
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
        // 遮罩必须盖在 HUD 之上：否则手牌栏会压住面板底部的「继续」
        (() => {
          const z = (el) => Number(getComputedStyle(el).zIndex) || 0;
          return z($('pausePanel')) <= z($('hand')) ? '暂停面板没有盖在手牌栏之上' : null;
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
        text: textOut,
        points: $('skillPoints').textContent,
        hintDesc: $('hintDesc').textContent,
        summonDesc: $('summonDesc').textContent,
        elapsed: $('elapsed').textContent,
        saveStatus: $('saveStatus').textContent,
        problems: panelProblems,
      };
      R.setPause(false);
      return { ...base, panel: panelInfo, problems: [...problems, ...panelProblems] };
    },
    { W, H },
  );
  out.viewports.push(res);
}

// —— 截图：最窄、最矮、最常见的三档 ——
for (const [W, H] of [[360, 640], [640, 480], [393, 852]]) {
  await page.evaluate((arg) => {
    window.__vpApply(arg);
    window.__vpLongest();
  }, { W, H });
  await page.waitForTimeout(200);
  await page.screenshot({ label: `m5-panel-${W}x${H}` });
  await page.evaluate(() => window.__rsr.setPause(false));
}

// 还原
await page.evaluate(() => {
  window.__vpRestore();
  const R = window.__rsr;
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
    cardScroll: v.panel.cardScroll,
    needsScroll: v.panel.cardNeedsScroll,
    lines: Object.fromEntries(v.panel.text.map((t) => [t.id, t.lines])),
    over: v.panel.text.filter((t) => t.over).map((t) => t.id),
    hang: v.panel.text.filter((t) => t.hang > 1).map((t) => `${t.id} +${t.hang}px`),
    handCap: v.handCapText,
    subs: v.subs,
  })),
  failed: out.viewports.filter((v) => v.problems.length).map((v) => ({ size: `${v.W}x${v.H}`, problems: v.problems, panel: v.panel })),
  prep: out.prep,
  debug: out.debug,
};
