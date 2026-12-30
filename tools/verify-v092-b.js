// v0.9.1 追评验收 B：暂停面板 tab 化 / 侧边「技能」/ PC 布局（隐藏左侧菜单、暂停右上角）/ 各 tab 与结算木板多视口。
// run_script 的函数体：page / assert / console 在作用域内。
const sleep = (ms) => page.waitForTimeout(ms);
const out = {};
const ev = (fn, arg) => page.evaluate(fn, arg);

await ev(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.hud.setTouch(false);
  R.input.state.touch = true;
  R.startNew('quake');
  R.intro.skip();
  R.hud.setLockHint('');
});
await sleep(400);

const clickId = async (id) => {
  const p = await ev((i) => {
    const el = document.getElementById(i);
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, disp: getComputedStyle(el).display };
  }, id);
  if (p.w < 1 || p.h < 1) return { clicked: false, disp: p.disp };
  await page.mouse.click(p.x, p.y);
  return { clicked: true };
};
const uiState = () =>
  ev(() => {
    const R = window.__rsr;
    const $ = (id) => document.getElementById(id);
    const vis = (el) => !!el && !el.hidden && getComputedStyle(el).display !== 'none';
    return {
      paused: R.paused,
      panelHidden: $('pausePanel').hidden,
      tab: R.hud.pauseTab,
      actTabs: [...document.querySelectorAll('#ptabs button')].filter((b) => b.classList.contains('on')).map((b) => b.dataset.tab),
      shownTabs: [...document.querySelectorAll('#tabBody .tab')].filter((t) => !t.hidden).map((t) => t.dataset.tab),
      hudBtns: vis($('hudBtns')),
      hudBtnsDisp: getComputedStyle($('hudBtns')).display,
      pauseTouchDisp: getComputedStyle($('pauseBtnTouch')).display,
      pauseTouchHidden: $('pauseBtnTouch').hidden,
    };
  });

// 1) PC 布局：左侧菜单隐藏、右上角暂停按钮可见且能打开面板（技能 tab）
out.pcBefore = await uiState();
out.pcPauseClick = await clickId('pauseBtnTouch');
await sleep(300);
out.pcAfterClick = await uiState();
// 2) 逐个 tab 真实点击
const tabs = [];
for (const name of ['saves', 'settings', 'help', 'skills']) {
  const p = await ev((n) => {
    const el = document.querySelector(`#ptabs button[data-tab=${n}]`);
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, name);
  await page.mouse.click(p.x, p.y);
  await sleep(160);
  tabs.push({ name, st: await uiState() });
}
out.tabs = tabs.map((t) => ({ name: t.name, tab: t.st.tab, act: t.st.actTabs, shown: t.st.shownTabs }));
// 3) 关面板 → 触屏模式：顶部菜单含「技能」按钮，点它直接进技能 tab
await ev(() => window.__rsr.setPause(false));
await sleep(200);
await ev(() => window.__rsr.hud.setTouch(true));
await sleep(200);
out.touchRow = await ev(() => {
  return [...document.querySelectorAll('#hudBtns button')].map((b) => ({ id: b.id, text: b.textContent.trim(), vis: !b.hidden && getComputedStyle(b).display !== 'none' }));
});
// 先切到存档 tab，再点「技能」应该切回技能 tab
await ev(() => {
  const R = window.__rsr;
  R.hud.setPauseTab('saves');
  R.setPause(true);
});
await sleep(200);
const beforeSkillBtn = await uiState();
await ev(() => window.__rsr.setPause(false));
await sleep(150);
out.touchSkillClick = await clickId('hudSkillBtn');
await sleep(300);
out.touchAfterSkillClick = { before: beforeSkillBtn.tab, after: (await uiState()) };
await ev(() => window.__rsr.setPause(false));
await sleep(150);
await ev(() => {
  const R = window.__rsr;
  R.hud.setTouch(false);
  R.input.state.touch = true;
});

// 4) 多视口：暂停面板四个 tab + 结算木板 + 右上角暂停按钮不压东西
out.viewports = await ev(() => {
  const R = window.__rsr;
  const $ = (id) => document.getElementById(id);
  // 注入视口模拟（同 verify-v090-d）
  const styleEl = document.querySelector('head style:not(#__vp)');
  window.__vpOrig = window.__vpOrig || styleEl.textContent;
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
          if (!m.known) css.push(rule.cssText);
          else if (m.ok) walk(rule.cssRules);
        } else css.push(rule.cssText);
      }
    };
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
      `#scene,#crosshair,#start,#debug,#fatal,#hand,#toast,#progress,#skills,#hudBtns,#pausePanel,#player,#lockHint,` +
      `#levelBox,#levelUp,#stick,#crouchBtn,#pauseBtnTouch,#demoGate,#introHint,#settlePanel{position:absolute!important}` +
      `#debug{display:none!important}`;
  };
  window.__vpRestore = () => {
    document.querySelector('head style:not(#__vp)' && 'head style:not(#__vp)');
    const main = document.querySelector('head style:not(#__vp)');
    if (main) main.textContent = window.__vpOrig;
    const st = document.getElementById('__vp');
    if (st) st.remove();
  };
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
  };
  const inside = (r, box) => !!r && r.l >= box.l - 0.5 && r.r <= box.r + 0.5 && r.t >= box.t - 0.5 && r.b <= box.b + 0.5;
  const hit = (a, b) => !!a && !!b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
  const textOut = (el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const rs = [...range.getClientRects()];
    if (!rs.length) return false;
    const box = el.getBoundingClientRect();
    for (const q of rs) if (q.left < box.left - 0.5 || q.right > box.right + 0.5) return true;
    return false;
  };

  const SIZES = [[1920, 1080], [1164, 655], [1024, 768], [860, 640], [393, 852], [360, 640]];
  const results = [];
  for (const [W, H] of SIZES) {
    const problems = [];
    window.__vpApply({ W, H });
    const vp = { l: 0, t: 0, r: W, b: H };
    // 右上角暂停按钮不压别的 HUD
    const pr = rect($('pauseBtnTouch'));
    if (!inside(pr, vp)) problems.push('暂停按钮越出视口');
    for (const id of ['progress', 'levelBox']) {
      const el = $(id);
      if (el.hidden || getComputedStyle(el).display === 'none') continue;
      if (hit(pr, rect(el))) problems.push(`暂停按钮压到 ${id}`);
    }
    // 四个 tab
    R.setPause(true);
    for (const tab of ['skills', 'saves', 'settings', 'help']) {
      R.hud.setPauseTab(tab);
      const card = document.querySelector('#pausePanel .card');
      const cr = rect(card);
      if (!inside(cr, vp)) problems.push(`[${tab}] 暂停卡片越出视口`);
      if (card.scrollWidth > card.clientWidth + 1) problems.push(`[${tab}] 暂停卡片横向溢出`);
      const tabEl = document.querySelector(`#tabBody .tab[data-tab=${tab}]`);
      for (const b of tabEl.querySelectorAll('button')) {
        if (!b.textContent.trim()) continue;
        if (b.scrollWidth > b.clientWidth + 1 || textOut(b)) problems.push(`[${tab}] 按钮「${b.textContent.trim()}」文字被截断/越界`);
      }
      for (const d of tabEl.querySelectorAll('.skill-desc, .keys, .save-status, .slot-info, .skill-title, .lead, #keysHelp, #keysHelpTouch')) {
        if (getComputedStyle(d).display === 'none') continue;
        if (textOut(d)) problems.push(`[${tab}] 文字 ${d.className || d.id} 越出容器`);
      }
      const tb = rect(tabEl);
      if (tb.w > 0 && (tb.l < cr.l - 0.5 || tb.r > cr.r + 0.5)) problems.push(`[${tab}] tab 内容横向越出卡片`);
      if (!inside(rect($('resumeBtn')), vp)) problems.push(`[${tab}] 继续按钮越出视口`);
    }
    R.setPause(false);
    // 结算木板
    R.hud.setSettleRows([
      { k: '用时', v: '05:20' },
      { k: '难度', v: '龙卷风' },
      { k: '完成', v: '3200 / 3200 张 · 480 个专辑' },
      { k: '步数', v: '1234 步（走了 802 米）' },
      { k: '等级', v: 'Lv 36' },
      { k: '技能使用', v: '共 120 次' },
      { k: '· 高亮唱片', v: '40 次' },
      { k: '· 高亮货架', v: '30 次' },
      { k: '· 召唤到手', v: '25 次' },
      { k: '· 幽灵打工', v: '25 次' },
      { k: '一次摆对', v: '2801 张' },
      { k: '摆错过', v: '399 张（共 512 次）' },
      { k: '拾取 / 丢弃', v: '4200 次 / 130 次' },
    ]);
    R.hud.showSettle();
    const board = document.querySelector('#settlePanel .board');
    const br = rect(board);
    if (!inside(br, vp)) problems.push('结算木板越出视口');
    if (board.scrollWidth > board.clientWidth + 1) problems.push('结算木板横向溢出');
    for (const b of board.querySelectorAll('button')) if (b.scrollWidth > b.clientWidth + 1 || textOut(b)) problems.push(`木板按钮「${b.textContent.trim()}」文字被截断`);
    for (const li of board.querySelectorAll('li')) {
      const ck = li.querySelector('.ck');
      const cv = li.querySelector('.cv');
      if (textOut(ck) || textOut(cv)) problems.push(`木刻行「${ck.textContent}」文字越界`);
    }
    R.hud.hideSettle();
    results.push({ size: `${W}x${H}`, problems });
  }
  window.__vpRestore();
  return results;
});

return out;
