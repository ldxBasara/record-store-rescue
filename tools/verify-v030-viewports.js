// v0.3.0 验收：唱片机控制条（#player）与未锁定提示（#lockHint）在多档视口下不越界、不截断、不压到别的 HUD。
// 视口模拟同 tools/verify-m5-viewports.js：把页面样式表里的 @media 按目标尺寸重新解算，
// 再用注入 CSS 把 html/body 收成目标尺寸、fixed 元素改 absolute。不要手抄等价 @media。
// run_script 的函数体：page / assert / console 在作用域内。
const out = { viewports: [] };

// —— 准备：站到唱片机前（控制条出现）、手里有牌、唱片机里有唱片在播（文案最长）——
out.prep = await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  R.player.setPose(4.6, 6.3, -0.337, -0.3);
  let picked = -1;
  for (let r = 0; r < R.catalog.recordCount && picked < 0; r++) if (R.state[r] === 0 && R.actions.pickGround(r)) picked = r;
  return { picked };
});
await page.waitForTimeout(500);
await page.keyboard.press('KeyF');
await page.waitForTimeout(800);
out.state = await page.evaluate(() => {
  const R = window.__rsr;
  return { record: R.turntable.record, playing: R.turntable.playing, now: document.getElementById('plNow').textContent };
});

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
      R.hud.setProgress({ ok: 3200, bad: 3200, total: 3200 });
      R.hud.toast('手牌已满 10 张，先摆上货架或按 G 丢弃');

      const rect = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { l: +r.left.toFixed(1), t: +r.top.toFixed(1), r: +r.right.toFixed(1), b: +r.bottom.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
      };
      const inside = (r, box) => r && r.l >= box.l - 0.5 && r.r <= box.r + 0.5 && r.t >= box.t - 0.5 && r.b <= box.b + 0.5;
      const hit = (a, b) => a && b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
      const clipped = (el) => !!el && el.scrollWidth > el.clientWidth + 1;
      const vp = { l: 0, t: 0, r: W, b: H };
      const $ = (id) => document.getElementById(id);

      const player = rect($('player'));
      const plNow = $('plNow');
      const plName = document.querySelector('#player .pl-name');
      const btns = ['plInsert', 'plPlay', 'plPrev', 'plNext'].map((id) => ({ id, r: rect($(id)), el: $(id) }));
      const others = {
        progress: rect($('progress')),
        hand: rect($('hand')),
        toast: rect($('toast')),
        cross: rect($('crosshair')),
        skills: rect($('skills')),
        hud: rect($('hudBtns')),
      };

      // 未锁定提示：同一帧里手动点亮再量（主循环每帧都会按状态重设，AUTO 模式下是收起的）
      R.hud.setLockHint('点一下画面锁定鼠标（按住拖动也能转视角）');
      const lockHint = rect($('lockHint'));
      const lockText = $('lockHint');
      const lockClipped = clipped(lockText);
      const lockTextRect = (() => {
        const range = document.createRange();
        range.selectNodeContents(lockText);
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
      })();
      const lockTextOut = lockTextRect ? !inside(lockTextRect, lockHint) : false;
      R.hud.setLockHint('');

      const problems = [
        player && !inside(player, vp) ? '唱片机控制条越出视口' : null,
        player && others.hand && hit(player, others.hand) ? '唱片机控制条压到手牌栏' : null,
        player && others.progress && hit(player, others.progress) ? '唱片机控制条压到进度条' : null,
        player && others.skills && hit(player, others.skills) ? '唱片机控制条压到技能按钮' : null,
        player && others.hud && hit(player, others.hud) ? '唱片机控制条压到常驻按钮' : null,
        player && others.toast && hit(player, others.toast) ? '唱片机控制条压到短提示' : null,
        player && others.cross && hit(player, others.cross) ? '唱片机控制条压到准星' : null,
        btns.some((b) => b.r && player && !inside(b.r, player)) ? '唱片机按钮越出控制条' : null,
        btns.some((a, i) => btns.slice(i + 1).some((b) => hit(a.r, b.r))) ? '唱片机按钮互相压住' : null,
        btns.some((b) => clipped(b.el)) ? '唱片机按钮文字被截断' : null,
        clipped(plNow) ? '唱片机曲目文字被截断' : null,
        plName && plNow && rect(plName).r > rect(plNow).l + 0.5 ? '唱片机标题压到曲目文字' : null,
        lockHint && !inside(lockHint, vp) ? '未锁定提示越出视口' : null,
        lockHint && others.progress && hit(lockHint, others.progress) ? '未锁定提示压到进度条' : null,
        lockHint && others.cross && hit(lockHint, others.cross) ? '未锁定提示压到准星' : null,
        lockClipped ? '未锁定提示文字被截断' : null,
        lockTextOut ? '未锁定提示文字越出提示框' : null,
      ].filter(Boolean);

      return {
        W,
        H,
        player,
        lockHint,
        plNow: plNow.textContent,
        btnRows: new Set(btns.map((b) => Math.round(b.r.t))).size,
        problems,
      };
    },
    { W, H },
  );
  out.viewports.push(res);
}

// —— 截图：最窄两档 ——
for (const [W, H] of [[393, 852], [360, 640]]) {
  await page.evaluate((arg) => {
    window.__vpApply(arg);
    window.__rsr.hud.setLockHint('点一下画面锁定鼠标（按住拖动也能转视角）');
  }, { W, H });
  await page.waitForTimeout(250);
  await page.screenshot({ label: `v030-${W}x${H}` });
  await page.evaluate(() => window.__rsr.hud.setLockHint(''));
}

await page.evaluate(() => {
  window.__vpRestore();
  const R = window.__rsr;
  R.hud.setProgress({ ok: R.shelf.stats.ok, bad: R.shelf.stats.bad, total: R.catalog.recordCount });
});

return {
  prep: out.prep,
  state: out.state,
  summary: out.viewports.map((v) => ({
    size: `${v.W}x${v.H}`,
    player: v.player,
    lockHint: v.lockHint,
    btnRows: v.btnRows,
    now: v.plNow,
    problems: v.problems,
  })),
  failed: out.viewports.filter((v) => v.problems.length).map((v) => ({ size: `${v.W}x${v.H}`, problems: v.problems })),
};
