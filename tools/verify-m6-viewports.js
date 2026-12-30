// M6 验收：演示模式的 HUD（左侧「演示 / 速度」按钮 + 「演示中 · 还剩 N 张」）在多档视口下不越界、不截断、不压别的 HUD。
// 视口模拟同 tools/verify-m5-viewports.js / verify-v030-viewports.js：把页面样式表里的 @media 按目标尺寸重新解算，
// 再用注入 CSS 把 html/body 收成目标尺寸、fixed 元素改 absolute。不要手抄等价 @media。
// run_script 的函数体：page / assert / console 在作用域内。
const out = { viewports: [] };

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

await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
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
      `#scene,#crosshair,#start,#debug,#fatal,#hand,#toast,#progress,#skills,#hudBtns,#pausePanel,#player,#lockHint{position:absolute!important}` +
      `#debug{display:none!important}`;
  };
  window.__vpRestore = () => {
    document.querySelector('head style:not(#__vp)').textContent = window.__vpOrig;
    const st = document.getElementById('__vp');
    if (st) st.remove();
  };
});

for (const [W, H] of SIZES) {
  const res = await page.evaluate(
    (arg) => {
      const R = window.__rsr;
      const { W, H } = arg;
      window.__vpApply(arg);
      // 最坏文案：进度满 + 错放满 + 手牌满提示 + 唱片机控制条 + 未锁定提示 + 演示 16× 还剩 3200 张
      R.hud.setProgress({ ok: 3200, bad: 3200, total: 3200 });
      R.hud.toast('手牌已满 10 张，先摆上货架或按 G 丢弃');
      R.hud.setDemo({ running: true, speed: 16, remaining: 3200, total: 3200, stage: 'fly' });
      R.hud.setLockHint('点一下画面锁定鼠标（按住拖动也能转视角）');

      const rect = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { l: +r.left.toFixed(1), t: +r.top.toFixed(1), r: +r.right.toFixed(1), b: +r.bottom.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
      };
      const inside = (r, box) => r && r.l >= box.l - 0.5 && r.r <= box.r + 0.5 && r.t >= box.t - 0.5 && r.b <= box.b + 0.5;
      const hit = (a, b) => a && b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
      const clipped = (el) => !!el && el.scrollWidth > el.clientWidth + 1;
      const textBox = (el) => {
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

      const hud = rect($('hudBtns'));
      const btnIds = ['pauseBtn', 'saveBtn', 'restartBtn', 'demoEntryBtn', 'demoSpeedBtn'];
      const btns = btnIds.map((id) => ({ id, r: rect($(id)), el: $(id) }));
      const info = $('demoInfo');
      const infoRect = rect(info);
      const infoText = textBox(info);
      const others = {
        progress: rect($('progress')),
        hand: rect($('hand')),
        toast: rect($('toast')),
        cross: rect($('crosshair')),
        skills: rect($('skills')),
        lockHint: rect($('lockHint')),
        player: rect($('player')),
      };

      const problems = [
        hud && !inside(hud, vp) ? '常驻按钮栏越出视口' : null,
        btns.some((b) => b.r && !inside(b.r, hud)) ? '按钮越出按钮栏' : null,
        btns.some((a, i) => btns.slice(i + 1).some((b) => hit(a.r, b.r))) ? '按钮互相压住' : null,
        btns.some((b) => clipped(b.el)) ? '按钮文字被截断' : null,
        infoRect && hud && !inside(infoRect, hud) ? '演示信息越出按钮栏' : null,
        infoRect && !inside(infoRect, vp) ? '演示信息越出视口' : null,
        info && clipped(info) ? '演示信息被横向截断' : null,
        infoText && infoRect && !inside(infoText, infoRect) ? '演示信息文字越出信息框' : null,
        btns.some((b) => b.r && infoRect && hit(b.r, infoRect)) ? '演示信息压到按钮' : null,
        hud && others.progress && hit(hud, others.progress) ? '按钮栏压到进度条' : null,
        hud && others.hand && hit(hud, others.hand) ? '按钮栏压到手牌栏' : null,
        hud && others.skills && hit(hud, others.skills) ? '按钮栏压到技能按钮' : null,
        hud && others.cross && hit(hud, others.cross) ? '按钮栏压到准星' : null,
        hud && others.toast && hit(hud, others.toast) ? '按钮栏压到短提示' : null,
        hud && others.lockHint && hit(hud, others.lockHint) ? '按钮栏压到未锁定提示' : null,
        hud && others.player && hit(hud, others.player) ? '按钮栏压到唱片机控制条' : null,
        document.body.scrollWidth > document.body.clientWidth + 1 ? '出现横向滚动' : null, // 量 body 自己：视口固定 1164 时 documentElement 至少这么宽
      ].filter(Boolean);

      const res = {
        W,
        H,
        hud,
        info: infoRect,
        infoText: info ? info.textContent : '',
        btnW: btns.map((b) => b.r && b.r.w),
        problems,
      };
      // 量完就收起来（主循环每帧会按真实状态重设）
      R.hud.setDemo({ running: false, speed: 1, remaining: 0, total: 3200, stage: null });
      R.hud.setLockHint('');
      return res;
    },
    { W, H },
  );
  out.viewports.push(res);
}

// —— 截图：真的开着演示拍最窄两档（主循环每帧会按真实状态重设 HUD，手动设的值留不住）——
for (const [W, H] of [[393, 852], [360, 640]]) {
  await page.evaluate((arg) => {
    window.__vpApply(arg);
    const R = window.__rsr;
    R.restart();
    let g = 0;
    while (R.demo.speed !== 16 && g++ < 5) R.demo.cycleSpeed();
    R.startDemo();
  }, { W, H });
  await page.waitForTimeout(400);
  await page.screenshot({ label: `m6-${W}x${H}` });
  await page.evaluate(() => {
    window.__rsr.stopDemo(); // 停止
  });
}

await page.evaluate(() => {
  window.__vpRestore();
  const R = window.__rsr;
  R.hud.setProgress({ ok: R.shelf.stats.ok, bad: R.shelf.stats.bad, total: R.catalog.recordCount });
});

return {
  summary: out.viewports.map((v) => ({ size: `${v.W}x${v.H}`, hud: v.hud, info: v.info, infoText: v.infoText, btnW: v.btnW, problems: v.problems })),
  failed: out.viewports.filter((v) => v.problems.length).map((v) => ({ size: `${v.W}x${v.H}`, problems: v.problems })),
};
