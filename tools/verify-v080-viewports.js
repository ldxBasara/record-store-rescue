// v0.8.0 验收 D：四档视口下 HUD、暂停面板、密码门、触屏按钮都不越界、不互相压住、文字不被截断。
// 视口模拟同 tools/verify-v030-viewports.js：把样式表里的 @media 按目标尺寸重新解算，
// 再用注入 CSS 把 html/body 收成目标尺寸、fixed 元素改 absolute。
// run_script 的函数体：page / assert / console 在作用域内。
const out = { sizes: [], touch: [] };

// —— 准备：手上有牌、站到唱片机前（控制条出现）、进度条带错放数、弹一条最长的短提示 ——
await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  R.player.setPose(4.6, 6.3, -0.337, -0.3);
  for (let r = 0; r < R.catalog.recordCount; r++) {
    if (R.state[r] === 0 && R.hand.size() < 3 && R.actions.pickGround(r)) break;
  }
  return true;
});
await page.waitForTimeout(500);
await page.keyboard.press('KeyF');
await page.waitForTimeout(700);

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
          if (!m.known) css.push(rule.cssText);
          else if (m.ok) walk(rule.cssRules);
        } else {
          css.push(rule.cssText);
        }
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
      `#levelBox,#levelUp,#stick,#crouchBtn,#pauseBtnTouch,#demoGate{position:absolute!important}` +
      `#debug{display:none!important}`;
  };
  window.__vpRestore = () => {
    document.querySelector('head style:not(#__vp)').textContent = window.__vpOrig;
    const st = document.getElementById('__vp');
    if (st) st.remove();
  };
  // 量测工具：全部挂在 window 上，供每次 evaluate 复用
  window.__m = {
    rect(el) {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { l: +r.left.toFixed(1), t: +r.top.toFixed(1), r: +r.right.toFixed(1), b: +r.bottom.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
    },
    inside(r, box) {
      return !!r && r.l >= box.l - 0.5 && r.r <= box.r + 0.5 && r.t >= box.t - 0.5 && r.b <= box.b + 0.5;
    },
    hit(a, b) {
      return !!a && !!b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
    },
    clipped(el) {
      return !!el && el.scrollWidth > el.clientWidth + 1;
    },
    textOut(el) {
      if (!el) return false;
      const range = document.createRange();
      range.selectNodeContents(el);
      const rects = [...range.getClientRects()];
      if (!rects.length) return false;
      const box = el.getBoundingClientRect();
      for (const q of rects) {
        if (q.left < box.left - 0.5 || q.right > box.right + 0.5) return true;
      }
      return false;
    },
  };
  return true;
});

const SIZES = [
  [1920, 1080],
  [1164, 655],
  [1024, 768],
  [860, 640],
  [393, 852],
  [360, 640],
];

for (const [W, H] of SIZES) {
  const res = await page.evaluate(
    (arg) => {
      const R = window.__rsr;
      const { W, H } = arg;
      const m = window.__m;
      const $ = (id) => document.getElementById(id);
      const vp = { l: 0, t: 0, r: W, b: H };
      const problems = [];
      window.__vpApply(arg);

      // 面板 / 密码门先关掉，量 HUD
      R.setPause(false);
      R.hud.closeGate();
      R.hud.setProgress({ ok: 1234, bad: 12, total: 3200 });
      R.hud.toast('手牌已满 10 张，先摆上货架或按 G 丢弃');
      R.hud.setLockHint('点一下画面锁定鼠标（按住拖动也能转视角）');

      const hudIds = ['levelBox', 'progress', 'skills', 'hudBtns', 'hand', 'toast', 'crosshair', 'lockHint', 'player'];
      const hud = {};
      for (const id of hudIds) hud[id] = m.rect($(id));
      for (const id of hudIds) {
        const el = $(id);
        if (el.hidden) continue;
        if (!m.inside(hud[id], vp)) problems.push(`HUD ${id} 越出视口`);
        // #skills 的「溢出」是冷却圈（::before inset -9px）故意画在按钮外面，不算文字截断
        if (id === 'skills') {
          for (const b of el.querySelectorAll('.skill')) {
            for (const t of b.querySelectorAll('.skill-name, .skill-sub')) {
              if (m.clipped(t) || m.textOut(t)) problems.push(`技能按钮「${t.textContent}」文字被截断`);
            }
          }
        } else if (m.clipped(el)) {
          problems.push(`HUD ${id} 文字被截断`);
        }
      }
      // HUD 之间不许互相压住
      for (let i = 0; i < hudIds.length; i++) {
        for (let j = i + 1; j < hudIds.length; j++) {
          const a = hudIds[i];
          const b = hudIds[j];
          if ($(a).hidden || $(b).hidden) continue;
          if (m.hit(hud[a], hud[b])) problems.push(`HUD ${a} 压到 ${b}`);
        }
      }
      // 等级框的小格子：数量 = need，且都在框里
      const cells = $('levelCells');
      const cellRects = [...cells.children].map((c) => m.rect(c));
      if (!m.inside(m.rect(cells), m.rect($('levelBox')))) problems.push('等级小格子越出等级框');
      for (const c of cellRects) if (!m.inside(c, m.rect($('levelBox')))) problems.push('等级小格子越出等级框');

      // —— 暂停面板 ——
      R.setPause(true);
      const card = document.querySelector('#pausePanel .card');
      const cardRect = m.rect(card);
      if (!m.inside(cardRect, vp)) problems.push('暂停面板卡片越出视口');
      if (card.scrollWidth > card.clientWidth + 1) problems.push('暂停面板卡片横向溢出');
      const rows = [
        ...card.querySelectorAll('.skill-row, .slot-row, .quality-row, .demo-row, .save-row, .keys, .resume-bar, .sec, .phead'),
      ];
      for (const row of rows) {
        if (getComputedStyle(row).display === 'none') continue; // 这一档收起的行不算
        const r = m.rect(row);
        if (!r || r.w === 0) continue;
        if (r.l < cardRect.l - 0.5 || r.r > cardRect.r + 0.5) problems.push(`面板行 ${row.className || row.id} 横向越出卡片`);
      }
      for (const b of card.querySelectorAll('button')) {
        if (getComputedStyle(b).display === 'none') continue;
        if (m.clipped(b)) problems.push(`面板按钮「${b.textContent.trim()}」文字被截断`);
        if (m.textOut(b)) problems.push(`面板按钮「${b.textContent.trim()}」文字越出按钮`);
      }
      for (const d of card.querySelectorAll('.skill-desc, .slot-info, .keys, .lead')) {
        if (getComputedStyle(d).display === 'none') continue;
        if (m.textOut(d)) problems.push(`面板文字 ${d.className} 越出容器`);
      }
      const bar = card.querySelector('.resume-bar');
      const barRect = m.rect(bar);
      const btn = $('resumeBtn');
      if (!m.inside(m.rect(btn), barRect)) problems.push('继续按钮越出底栏');
      if (!m.inside(barRect, cardRect)) problems.push('底栏越出卡片');
      // 滚到底：卡片里任何一块内容都不该压在底栏下面（底栏是吸住的，内容滚到它下面才算正常，
      // 但滚到底之后底栏下面必须没有内容）
      card.scrollTop = card.scrollHeight;
      const barRect2 = m.rect(bar);
      for (const el of card.querySelectorAll('.skill-row, .slot-row, .quality-row, .demo-row, .save-row, .keys, .sec, .phead, button, .skill-desc, .slot-info, .lead')) {
        if (getComputedStyle(el).display === 'none') continue;
        const r = m.rect(el);
        if (!r || r.w === 0 || r.h === 0) continue;
        if (bar.contains(el) || el.contains(bar)) continue;
        if (m.hit(r, barRect2)) problems.push(`滚到底时「${el.className || el.id || el.textContent.trim().slice(0, 8)}」仍压在底栏下面`);
      }
      if (m.rect(btn).b > cardRect.b + 0.5) problems.push('滚到底时继续按钮越出卡片');
      card.scrollTop = 0;

      // —— 密码门 ——
      R.setPause(false);
      R.hud.openGate();
      const gcard = document.querySelector('#demoGate .gate-card');
      const gRect = m.rect(gcard);
      if (!m.inside(gRect, vp)) problems.push('密码门卡片越出视口');
      const boxes = [...$('gateBoxes').children].map((b) => m.rect(b));
      for (const b of boxes) if (!m.inside(b, gRect)) problems.push('密码框越出卡片');
      const pad = [...$('gatePad').querySelectorAll('button')].map((b) => m.rect(b));
      for (let i = 0; i < pad.length; i++) {
        if (!m.inside(pad[i], gRect)) problems.push(`小键盘按钮 ${i} 越出卡片`);
        if (m.clipped($('gatePad').querySelectorAll('button')[i])) problems.push(`小键盘按钮 ${i} 文字被截断`);
        for (let j = i + 1; j < pad.length; j++) if (m.hit(pad[i], pad[j])) problems.push(`小键盘按钮 ${i} 与 ${j} 互相压住`);
      }
      R.hud.closeGate();

      return {
        size: `${W}x${H}`,
        card: cardRect,
        cardScroll: { sw: card.scrollWidth, cw: card.clientWidth, sh: card.scrollHeight, ch: card.clientHeight },
        gate: gRect,
        hud,
        problems,
      };
    },
    { W, H },
  );
  out.sizes.push(res);
}

// —— 触屏模式：摇杆 / 下蹲按钮 / 右上角暂停 / 触屏操作说明 ——
for (const [W, H] of [
  [1024, 768],
  [393, 852],
  [360, 640],
]) {
  const res = await page.evaluate(
    (arg) => {
      const R = window.__rsr;
      const { W, H } = arg;
      const m = window.__m;
      const $ = (id) => document.getElementById(id);
      const vp = { l: 0, t: 0, r: W, b: H };
      const problems = [];
      window.__vpApply(arg);
      R.hud.setTouch(true);
      const ids = ['stick', 'crouchBtn', 'pauseBtnTouch', 'skills', 'hand', 'hudBtns', 'levelBox', 'progress'];
      const rects = {};
      for (const id of ids) rects[id] = m.rect($(id));
      for (const id of ids) {
        if ($(id).hidden) problems.push(`${id} 在触屏模式下没显示`);
        else if (!m.inside(rects[id], vp)) problems.push(`${id} 越出视口`);
      }
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          if ($(ids[i]).hidden || $(ids[j]).hidden) continue;
          if (m.hit(rects[ids[i]], rects[ids[j]])) problems.push(`${ids[i]} 压到 ${ids[j]}`);
        }
      }
      // 触屏时面板里应显示触屏操作说明、隐藏键鼠那份
      R.setPause(true);
      const kd = $('keysHelp');
      const kt = $('keysHelpTouch');
      const kdShown = getComputedStyle(kd).display !== 'none';
      const ktShown = getComputedStyle(kt).display !== 'none';
      // 又窄又矮那一档（360×640 一类）按既有决定把操作说明整段收起，两份都不显示是正常的
      if (kdShown && ktShown) problems.push('面板同时显示了两套操作说明');
      if (kdShown && !ktShown) problems.push('触屏模式下面板仍显示键鼠操作说明');
      if (!kdShown && !ktShown && !(W <= 560 && H <= 700)) problems.push('面板没有显示操作说明');
      const card = document.querySelector('#pausePanel .card');
      const cardRect = m.rect(card);
      if (ktShown) {
        const ktRect = m.rect(kt);
        if (ktRect.l < cardRect.l - 0.5 || ktRect.r > cardRect.r + 0.5) problems.push('触屏操作说明横向越出卡片');
        if (m.textOut(kt)) problems.push('触屏操作说明文字越出容器');
      }
      R.setPause(false);
      R.hud.setTouch(false);
      return { size: `${W}x${H}`, keysShown: { desktop: kdShown, touch: ktShown }, problems };
    },
    { W, H },
  );
  out.touch.push(res);
}

// —— 截图：矮屏 + 窄屏各一张面板、一张密码门 ——
for (const [W, H] of [
  [1164, 655],
  [393, 852],
]) {
  await page.evaluate((arg) => {
    window.__vpApply(arg);
    window.__rsr.setPause(true);
  }, { W, H });
  await page.waitForTimeout(300);
  await page.screenshot({ label: `v080-d-panel-${W}x${H}` });
  await page.evaluate(() => {
    window.__rsr.setPause(false);
    window.__rsr.hud.openGate();
  });
  await page.waitForTimeout(250);
  await page.screenshot({ label: `v080-d-gate-${W}x${H}` });
  await page.evaluate(() => window.__rsr.hud.closeGate());
}

await page.evaluate(() => {
  window.__vpRestore();
  const R = window.__rsr;
  R.hud.setLockHint('');
  R.hud.setProgress({ ok: R.shelf.stats.ok, bad: R.shelf.stats.bad, total: R.catalog.recordCount });
});

out.failed = {
  hud: out.sizes.filter((s) => s.problems.length).map((s) => ({ size: s.size, problems: s.problems })),
  touch: out.touch.filter((s) => s.problems.length).map((s) => ({ size: s.size, problems: s.problems })),
};
out.summary = out.sizes.map((s) => ({ size: s.size, card: s.card, scroll: s.cardScroll, gate: s.gate }));
return out;
