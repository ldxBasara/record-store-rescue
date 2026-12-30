// 【v0.9.1 部分过期】「重新开始」已改为回到「没选难度」的主菜单（不再原地重开 + 播开场），
//   下面「重新开始 第 2 次」之后的期待（introRunning 等）不再成立；重开流程改看 tools/verify-v091-d.js。
// v0.9.0 验收 C：暂停面板里「换一批」「重新开始」的真实鼠标点击（含落点诊断）。
// run_script 的函数体：page / assert / console 在作用域内。
const out = { steps: [] };
const sleep = (ms) => page.waitForTimeout(ms);

const probe = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const $ = (id) => document.getElementById(id);
    const res = { paused: R.paused, introRunning: R.intro.running, layoutIndex: R.layoutIndex, difficulty: R.difficulty, viewport: [innerWidth, innerHeight] };
    for (const id of ['pRestart', 'pSwap', 'resumeBtn']) {
      const el = $(id);
      if (!el) {
        res[id] = null;
        continue;
      }
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const top = document.elementFromPoint(cx, cy);
      res[id] = {
        text: el.textContent.trim(),
        rect: [r.left, r.top, r.right, r.bottom].map((v) => +v.toFixed(1)),
        hidden: el.hidden,
        display: getComputedStyle(el).display,
        topAtCenter: top ? `${top.tagName}#${top.id}.${top.className}` : null,
        centerIsSelf: top === el,
      };
    }
    res.panelHidden = $('pausePanel').hidden;
    res.toast = $('toast').textContent;
    return res;
  });

async function clickId(id) {
  const p = await page.evaluate((i) => {
    const el = document.getElementById(i);
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  }, id);
  await page.mouse.click(p.x, p.y);
  return p;
}

// 准备：地震局，开场跳过，打开暂停面板
await page.evaluate(() => {
  const R = window.__rsr;
  R.setPause(false);
  R.startNew('quake');
  R.intro.skip();
  R.setPause(true);
});
await sleep(400);
out.steps.push(['面板刚打开', await probe()]);

// 1) 点「换一批」：破坏性操作要两次（第一次上膛、3 秒内第二次才执行）
const at1 = await clickId('pSwap');
await sleep(300);
const after1 = await probe();
out.steps.push(['换一批 第 1 次', { clickAt: at1, after: after1 }]);
const at2 = await clickId('pSwap');
await sleep(400);
const after2 = await probe();
out.steps.push(['换一批 第 2 次', { clickAt: at2, after: after2 }]);

// 2) 点「重新开始」：同样两次
await page.evaluate(() => {
  const R = window.__rsr;
  R.intro.skip();
  R.setPause(true);
});
await sleep(300);
const at3 = await clickId('pRestart');
await sleep(300);
const after3 = await probe();
out.steps.push(['重新开始 第 1 次', { clickAt: at3, after: after3 }]);
const at4 = await clickId('pRestart');
await sleep(400);
const after4 = await probe();
out.steps.push(['重新开始 第 2 次', { clickAt: at4, after: after4 }]);
await page.screenshot({ label: 'v090-c-restart-intro' });

// 3) 收尾：跳过开场
await page.evaluate(() => window.__rsr.intro.skip());
await sleep(200);
out.steps.push(['收尾', await probe()]);

return out;
