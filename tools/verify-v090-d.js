// v0.9.0 验收 D：静止 120 帧像素差 + 四档视口下开始面板（难度选择）/ 开场提示 / 暂停面板 / HUD 不越界。
// 视口模拟同 tools/verify-v080-viewports.js：把样式表里的 @media 按目标尺寸重新解算，
// 再用注入 CSS 把 html/body 收成目标尺寸、fixed 元素改 absolute。
// run_script 的函数体：page / assert / console 在作用域内。
const out = { static: null, sizes: [], touch: [] };
const sleep = (ms) => page.waitForTimeout(ms);

// ───────────── 1) 静止 120 帧像素差（WebGL 画布逐像素比对）─────────────
await page.evaluate(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.startNew('quake');
  R.intro.skip();
  R.hud.setLockHint('');
});
await sleep(2500);

const readCanvas = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const gl = R.gfx.renderer.getContext();
    R.gfx.render(); // 读之前先渲染一帧，保证读到的就是当前画面
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    const buf = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    const frame = R.gfx.renderer.info.render.frame;
    if (!window.__snapA) {
      window.__snapA = buf;
      window.__snapFrameA = frame;
      let hash = 2166136261;
      for (let i = 0; i < buf.length; i++) {
        hash ^= buf[i];
        hash = Math.imul(hash, 16777619);
      }
      return {
        first: true,
        w,
        h,
        bytes: buf.length,
        frame,
        hash: (hash >>> 0).toString(16),
        activeCount: R.physics.activeCount,
        introRunning: R.intro.running,
        paused: R.paused,
        calls: R.stats.calls,
        tris: R.stats.triangles,
      };
    }
    const a = window.__snapA;
    let diffBytes = 0;
    let maxDiff = 0;
    let diffPixels = 0;
    for (let i = 0; i < buf.length; i += 4) {
      let any = false;
      for (let k = 0; k < 4; k++) {
        const d = Math.abs(buf[i + k] - a[i + k]);
        if (d) {
          diffBytes++;
          any = true;
          if (d > maxDiff) maxDiff = d;
        }
      }
      if (any) diffPixels++;
    }
    return { first: false, frame, framesBetween: frame - window.__snapFrameA, diffBytes, maxDiff, diffPixels, pixels: w * h };
  });

const snapA = await readCanvas();
await sleep(2000);
const snapB = await readCanvas();
out.static = { first: snapA, second: snapB };

// ───────────── 2) 视口工具（复用 v0.8.0 的做法）─────────────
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
      `#levelBox,#levelUp,#stick,#crouchBtn,#pauseBtnTouch,#demoGate,#introHint{position:absolute!important}` +
      `#debug{display:none!important}`;
  };
  window.__vpRestore = () => {
    document.querySelector('head style:not(#__vp)').textContent = window.__vpOrig;
    const st = document.getElementById('__vp');
    if (st) st.remove();
  };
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

      // —— 开始面板：难度四档 + 说明 + 主 / 次按钮 ——
      R.setPause(false);
      R.hud.setStartMode({ loaded: true, elapsedMs: 1930000, ok: 1234, total: 3200, note: '' });
      R.hud.setStartDifficulty({ levels: R.DIFFICULTY.levels, picked: 'storm', saveDifficulty: 'quake' });
      const start = $('start');
      start.hidden = false;
      const scard = start.querySelector('.card');
      const sRect = m.rect(scard);
      if (!m.inside(sRect, vp)) problems.push('开始面板卡片越出视口');
      if (scard.scrollWidth > scard.clientWidth + 1) problems.push('开始面板卡片横向溢出');
      const diffBtns = [...$('diffRow').querySelectorAll('button')];
      if (diffBtns.length !== 4) problems.push(`难度按钮不是 4 个（${diffBtns.length}）`);
      for (const b of diffBtns) {
        if (!m.inside(m.rect(b), sRect)) problems.push(`难度按钮「${b.textContent.trim()}」越出卡片`);
        if (m.clipped(b) || m.textOut(b)) problems.push(`难度按钮「${b.textContent.trim()}」文字被截断`);
      }
      for (let i = 0; i < diffBtns.length; i++) {
        for (let j = i + 1; j < diffBtns.length; j++) {
          if (m.hit(m.rect(diffBtns[i]), m.rect(diffBtns[j]))) problems.push(`难度按钮 ${i} 与 ${j} 互相压住`);
        }
      }
      if (m.textOut($('diffBlurb'))) problems.push('难度说明文字越出容器');
      if (!m.inside(m.rect($('diffBlurb')), sRect)) problems.push('难度说明越出卡片');
      for (const id of ['startTitle', 'startLead', 'startBtn', 'startRestart']) {
        const el = $(id);
        if (getComputedStyle(el).display === 'none') continue;
        if (!m.inside(m.rect(el), sRect)) problems.push(`开始面板 ${id} 越出卡片`);
        if (m.clipped(el) || m.textOut(el)) problems.push(`开始面板 ${id} 文字被截断`);
      }
      // 卡片内滚动时，主按钮必须能滚到（不许被裁掉够不着）
      scard.scrollTop = scard.scrollHeight;
      if (!m.inside(m.rect($('startBtn')), sRect)) problems.push('滚到底时主按钮仍够不着');
      scard.scrollTop = 0;
      const startInfo = { card: sRect, scroll: { sw: scard.scrollWidth, cw: scard.clientWidth, sh: scard.scrollHeight, ch: scard.clientHeight }, blurb: $('diffBlurb').textContent };

      // —— 开场提示条（真实演出状态下量：开始面板已收起）——
      start.hidden = true;
      R.hud.toast('已重新开始（存档保留）'); // 重新开始 / 换一批之后紧跟着播开场：短提示与开场提示条不能互相压住
      R.hud.setIntro(true, '点击画面或按空格跳过开场');
      const hint = $('introHint');
      const hRect = m.rect(hint);
      if (hint.hidden) problems.push('开场提示没显示');
      if (!m.inside(hRect, vp)) problems.push('开场提示越出视口');
      if (m.clipped(hint) || m.textOut(hint)) problems.push('开场提示文字被截断');
      // 演出期间 HUD 应该都收起来
      for (const id of ['crosshair', 'hudBtns', 'skills', 'hand', 'levelBox', 'progress', 'player', 'lockHint', 'toast']) {
        if (getComputedStyle($(id)).display !== 'none') problems.push(`演出期间 ${id} 没收起`);
      }
      // 开场提示条不许压在任何还看得见的元素上（3D 画布是背景，不算）
      for (const el of document.body.querySelectorAll('body > *')) {
        if (el === hint || el.id === 'scene' || el.hidden) continue;
        if (getComputedStyle(el).display === 'none' || getComputedStyle(el).visibility === 'hidden') continue;
        const r = m.rect(el);
        if (!r || r.w === 0 || r.h === 0) continue;
        if (m.hit(hRect, r)) problems.push(`开场提示压到 ${el.tagName}#${el.id}.${el.className}`);
      }
      R.hud.setIntro(false);

      // —— 暂停面板（难度一行 + 换一批按难度显隐）——
      R.hud.setStartMode({ loaded: false });
      start.hidden = true;
      R.setPause(true);
      const card = document.querySelector('#pausePanel .card');
      const cardRect = m.rect(card);
      if (!m.inside(cardRect, vp)) problems.push('暂停面板卡片越出视口');
      if (card.scrollWidth > card.clientWidth + 1) problems.push('暂停面板卡片横向溢出');
      if (m.textOut($('panelDifficulty')) || m.clipped($('panelDifficulty'))) problems.push('面板难度一行文字被截断');
      if (!m.inside(m.rect($('panelDifficulty')), cardRect)) problems.push('面板难度一行越出卡片');
      const rows = [...card.querySelectorAll('.skill-row, .slot-row, .quality-row, .demo-row, .save-row, .keys, .resume-bar, .sec, .phead, .lead')];
      for (const row of rows) {
        if (getComputedStyle(row).display === 'none') continue;
        const r = m.rect(row);
        if (!r || r.w === 0) continue;
        if (r.l < cardRect.l - 0.5 || r.r > cardRect.r + 0.5) problems.push(`面板行 ${row.className || row.id} 横向越出卡片`);
      }
      for (const b of card.querySelectorAll('button')) {
        if (getComputedStyle(b).display === 'none') continue;
        if (m.clipped(b)) problems.push(`面板按钮「${b.textContent.trim()}」文字被截断`);
        if (m.textOut(b)) problems.push(`面板按钮「${b.textContent.trim()}」文字越出按钮`);
      }
      const bar = card.querySelector('.resume-bar');
      const barRect = m.rect(bar);
      if (!m.inside(m.rect($('resumeBtn')), barRect)) problems.push('继续按钮越出底栏');
      if (!m.inside(barRect, cardRect)) problems.push('底栏越出卡片');
      card.scrollTop = card.scrollHeight;
      const barRect2 = m.rect(bar);
      for (const el of card.querySelectorAll('.skill-row, .slot-row, .quality-row, .demo-row, .save-row, .keys, .sec, .phead, button, .skill-desc, .slot-info, .lead')) {
        if (getComputedStyle(el).display === 'none') continue;
        const r = m.rect(el);
        if (!r || r.w === 0 || r.h === 0) continue;
        if (bar.contains(el) || el.contains(bar)) continue;
        if (m.hit(r, barRect2)) problems.push(`滚到底时「${el.className || el.id || el.textContent.trim().slice(0, 8)}」仍压在底栏下面`);
      }
      card.scrollTop = 0;
      const pSwapShown = getComputedStyle($('pSwap')).display !== 'none';
      R.setPause(false);

      // —— HUD ——
      R.hud.setProgress({ ok: 1234, bad: 12, total: 3200 });
      R.hud.toast('手牌已满 10 张，先摆上货架或按 G 丢弃');
      const hudIds = ['levelBox', 'progress', 'skills', 'hudBtns', 'hand', 'toast', 'crosshair', 'lockHint', 'player'];
      const hud = {};
      for (const id of hudIds) hud[id] = m.rect($(id));
      for (const id of hudIds) {
        const el = $(id);
        if (el.hidden) continue;
        if (!m.inside(hud[id], vp)) problems.push(`HUD ${id} 越出视口`);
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
      for (let i = 0; i < hudIds.length; i++) {
        for (let j = i + 1; j < hudIds.length; j++) {
          const a = hudIds[i];
          const b = hudIds[j];
          if ($(a).hidden || $(b).hidden) continue;
          if (m.hit(hud[a], hud[b])) problems.push(`HUD ${a} 压到 ${b}`);
        }
      }

      return { size: `${W}x${H}`, start: startInfo, hint: hRect, card: cardRect, pSwapShown, problems };
    },
    { W, H },
  );
  out.sizes.push(res);
}

// —— 触屏模式：摇杆 / 下蹲 / 右上角暂停 + 开场提示不压住它们 ——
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
      R.hud.setIntro(true, '点一下画面跳过开场');
      const hint = m.rect($('introHint'));
      if (!m.inside(hint, vp)) problems.push('触屏：开场提示越出视口');
      for (const id of ids) {
        // 演出期间这些触屏控件本来就该收起来（body.intro）；收起来的当然谈不上被压住
        if ($(id).hidden || getComputedStyle($(id)).display === 'none') continue;
        if (m.hit(hint, m.rect($(id)))) problems.push(`触屏：开场提示压到 ${id}`);
      }
      R.hud.setIntro(false);
      R.hud.setTouch(false);
      return { size: `${W}x${H}`, hint, problems };
    },
    { W, H },
  );
  out.touch.push(res);
}

// —— 截图：窄屏 / 矮屏各一张开始面板（带难度行）——
for (const [W, H] of [
  [860, 640],
  [393, 852],
]) {
  await page.evaluate((arg) => {
    const R = window.__rsr;
    window.__vpApply(arg);
    R.setPause(false);
    R.hud.setStartMode({ loaded: true, elapsedMs: 1930000, ok: 1234, total: 3200, note: '' });
    R.hud.setStartDifficulty({ levels: R.DIFFICULTY.levels, picked: 'tornado', saveDifficulty: 'quake' });
    document.getElementById('start').hidden = false;
  }, { W, H });
  await sleep(300);
  await page.screenshot({ label: `v090-d-start-${W}x${H}` });
}

await page.evaluate(() => {
  window.__vpRestore();
  const R = window.__rsr;
  R.hud.setLockHint('');
  R.hud.setProgress({ ok: R.shelf.stats.ok, bad: R.shelf.stats.bad, total: R.catalog.recordCount });
  R.hud.setStartMode({ loaded: false });
  R.hud.setStartDifficulty({ levels: R.DIFFICULTY.levels, picked: R.picked, saveDifficulty: null });
});

out.failed = {
  sizes: out.sizes.filter((s) => s.problems.length).map((s) => ({ size: s.size, problems: s.problems })),
  touch: out.touch.filter((s) => s.problems.length).map((s) => ({ size: s.size, problems: s.problems })),
};
out.summary = out.sizes.map((s) => ({ size: s.size, startScroll: s.start.scroll, pSwapShown: s.pSwapShown, hint: s.hint }));
return out;
