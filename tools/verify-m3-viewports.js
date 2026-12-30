// M3 验收 G：进度条 + 手牌栏 + 提示 + 准星在多档视口下不越界、不截断、不互相压住。
// 视口固定 1164×655，所以用注入 CSS 把 html/body 收窄到目标尺寸，并把 fixed 元素改成 absolute；
// ≤560px 档位的 @media 规则不会触发，这里手动补一份等价的。
// run_script 的函数体：page / assert / console 在作用域内。
const out = { viewports: [] };

await page.evaluate(() => {
  const R = window.__rsr;
  const EYE = 1.6;
  const inCollider = (x, z, pad) =>
    R.layout.colliders.some((c) => x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad);
  const inBounds = (x, z, pad) => {
    const b = R.layout.bounds;
    return x > b.minX + pad && x < b.maxX - pad && z > b.minZ + pad && z < b.maxZ - pad;
  };
  const fire = (type, target) => {
    const r = document.getElementById('scene').getBoundingClientRect();
    target.dispatchEvent(
      new MouseEvent(type, { button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true }),
    );
  };
  window.__t = {
    aimRecord(r) {
      const p = new Float32Array(7);
      R.physics.poseOf(r, p);
      const px = p[0];
      const py = p[1];
      const pz = p[2];
      for (const d of [0.8, 1.0, 1.2, 0.6, 1.4, 1.6]) {
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const ex = px + Math.cos(a) * d;
          const ez = pz + Math.sin(a) * d;
          if (!inBounds(ex, ez, 0.3) || inCollider(ex, ez, 0.3)) continue;
          const dx = px - ex;
          const dy = py - EYE;
          const dz = pz - ez;
          const L = Math.hypot(dx, dy, dz);
          if (L > 2.9) continue;
          const t = R.aim.resolve(ex, EYE, ez, dx / L, dy / L, dz / L, 3.0);
          if (t.kind === 'record' && t.index === r) {
            R.player.setPose(ex, ez, Math.atan2(-dx, -dz), Math.asin(dy / L));
            return true;
          }
        }
      }
      return false;
    },
    tap() {
      fire('mousedown', document.getElementById('scene'));
      fire('mouseup', window);
    },
  };
});

// —— 先把手上装满 10 张（手牌栏最挤的情况）——
const picked = [];
for (let r = 0; r < 3200 && picked.length < 10; r++) {
  const st = await page.evaluate((rr) => window.__rsr.state[rr], r);
  if (st !== 0) continue;
  const ok = await page.evaluate((rr) => window.__t.aimRecord(rr), r);
  if (!ok) continue;
  await page.waitForTimeout(130);
  const t = await page.evaluate(() => {
    const R = window.__rsr;
    return { kind: R.aim.target.kind, index: R.aim.target.index };
  });
  if (t.kind !== 'record') continue;
  await page.evaluate(() => window.__t.tap());
  await page.waitForTimeout(380);
  picked.push(r);
}
out.picked = picked;
out.handSize = await page.evaluate(() => window.__rsr.hand.size());

const SIZES = [
  [1920, 1080],
  [1024, 768],
  [860, 640],
  [640, 480],
  [560, 800],
  [393, 852],
  [360, 640],
];

for (const [W, H] of SIZES) {
  const res = await page.evaluate(
    (arg) => {
      const R = window.__rsr;
      const { W, H } = arg;
      let st = document.getElementById('__vp');
      if (!st) {
        st = document.createElement('style');
        st.id = '__vp';
        document.head.appendChild(st);
      }
      const narrow =
        W <= 560
          ? `#progress{gap:6px!important;padding:5px 8px!important;font-size:12px!important}
             #progressBar{width:72px!important;height:10px!important}
             #hand{gap:8px!important;padding:6px 8px!important}
             #handNow{width:44px!important;height:44px!important}
             #handCap{font-size:12px!important}
             #handStack canvas{width:14px!important;height:14px!important}
             #dropBtn{padding:6px 8px!important}
             #dropBtn kbd{display:none!important}
             #toast{bottom:84px!important;font-size:13px!important}`
          : '';
      st.textContent =
        `html,body{width:${W}px!important;height:${H}px!important;position:relative!important;overflow:hidden!important}` +
        `#scene,#crosshair,#start,#debug,#fatal,#hand,#toast,#progress{position:absolute!important}` +
        `#debug{display:none!important}` +
        narrow;
      // 最挤的文案：进度与错放都取最大位数，提示取最长的一条
      R.hud.setProgress({ ok: 3200, bad: 3200, total: 3200 });
      R.hud.toast('手牌已满 10 张，先摆上货架或按 G 丢弃');

      const rect = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { l: +r.left.toFixed(1), t: +r.top.toFixed(1), r: +r.right.toFixed(1), b: +r.bottom.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
      };
      const inside = (r, box) => r && r.l >= box.l - 0.5 && r.r <= box.r + 0.5 && r.t >= box.t - 0.5 && r.b <= box.b + 0.5;
      const vp = { l: 0, t: 0, r: W, b: H };
      const $ = (id) => document.getElementById(id);

      const prog = rect($('progress'));
      const progText = $('progressText');
      const progBad = $('progressBad');
      const progBar = rect($('progressBar'));
      const hand = rect($('hand'));
      const handNow = rect($('handNow'));
      const handCap = $('handCap');
      const toast = rect($('toast'));
      const cross = rect($('crosshair'));
      const stack = [...$('handStack').children].map(rect);
      const drop = rect($('dropBtn'));

      return {
        W,
        H,
        prog,
        progTextClipped: progText.scrollWidth > progText.clientWidth + 1,
        progText: progText.textContent,
        progBadText: progBad.hidden ? null : progBad.textContent,
        progBarInside: inside(progBar, prog),
        hand,
        handCapText: handCap.textContent,
        handCapClipped: handCap.scrollWidth > handCap.clientWidth + 1,
        handNowInside: inside(handNow, hand),
        stackCount: stack.length,
        stackAllInside: stack.every((s) => inside(s, hand)),
        dropInside: inside(drop, hand),
        toast,
        cross,
        problems: [
          prog && !inside(prog, vp) ? '进度条越出视口' : null,
          prog && hand && prog.b > hand.t ? '进度条压到手牌栏' : null,
          hand && !inside(hand, vp) ? '手牌栏越出视口' : null,
          hand && prog && hand.t < prog.b ? '手牌栏压到进度条' : null,
          toast && !inside(toast, vp) ? '提示越出视口' : null,
          toast && hand && toast.b > hand.t + 0.5 ? '提示压到手牌栏' : null,
          cross && (Math.abs(cross.l + cross.w / 2 - W / 2) > 1 || Math.abs(cross.t + cross.h / 2 - H / 2) > 1) ? '准星不居中' : null,
        ].filter(Boolean),
      };
    },
    { W, H },
  );
  out.viewports.push(res);
}

// 还原
await page.evaluate(() => {
  const st = document.getElementById('__vp');
  if (st) st.remove();
  const R = window.__rsr;
  R.hud.setProgress({ ok: R.shelf.stats.ok, bad: R.shelf.stats.bad, total: R.catalog.recordCount });
});

return out;
