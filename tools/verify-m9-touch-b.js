// M9 验收 F：触屏可完成全部操作（续）——HUD 上的按钮（技能 / 演示 / 暂停面板 / 存档 / 画质 / 重开 / 换一批）。
// 这些按钮都是普通 click 监听（真手指点一下浏览器就会补发 click），所以这里用 element.click() 驱动同一套监听；
// 画布与摇杆的触屏路径、丢弃按钮的 pointer 路径在 verify-m9-touch.js 里用合成 Touch / PointerEvent 验过。
// run_script 的函数体：page / assert / console 在作用域内。
// 【已过期 · v0.8.0】这个脚本断言的是 v0.8.0 之前的产品决定，直接跑会失败或给出误导结论：
//   失效点：save.read() 要传槽位号、单键存档键名。
//   v0.8.0 的对应验收见 tools/verify-v080-a.js（等级 / 提示双技能 / 去招牌）、-b.js（下蹲 / 幽灵）、
//   -c.js（暂停面板 / 三槽存档 / 密码门 / 演示镜头）、-d.js（视口）、-e.js（下蹲距离 / 升级 / 旧档兼容）、
//   -f.js 与 -g.js（幽灵实拍）。要恢复本脚本，按 docs/CHANGELOG.md 的 v0.8.0 段重写断言。
const out = { problems: [] };
const sleep = (ms) => page.waitForTimeout(ms);

await page.evaluate(() => {
  const R = window.__rsr;
  R.restart();
  R.applyQuality('high', false);
});
await sleep(1200);
await page.evaluate(async () => {
  const R = window.__rsr;
  const t0 = performance.now();
  while (R.physics.activeCount > 0 && performance.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 100));
});

// ───────── 1）技能按钮：提示① / 提示② / 召唤 ─────────
out.skillPrep = await page.evaluate(async () => {
  const R = window.__rsr;
  // 找一个「地上至少还有 3 张」的专辑，捡 1 张到手牌（提示②与召唤都要看栈顶）
  let album = -1;
  const count = new Map();
  for (let r = 0; r < 3200; r++) {
    if (R.state[r] !== 0) continue;
    const a = R.catalog.recordToAlbum[r];
    count.set(a, (count.get(a) || 0) + 1);
  }
  for (const [a, n] of count) {
    if (n >= 3) {
      album = a;
      break;
    }
  }
  let picked = -1;
  for (let r = 0; r < 3200 && picked < 0; r++) {
    if (R.state[r] === 0 && R.catalog.recordToAlbum[r] === album && R.actions.pickGround(r)) picked = r;
  }
  await new Promise((res) => setTimeout(res, 700));
  return { album, picked, hand: R.hand.size(), groundOfAlbum: count.get(album) };
});

await page.evaluate(() => document.getElementById('skillHint1').click());
await sleep(300);
out.hint1 = await page.evaluate(() => {
  const R = window.__rsr;
  return { boxes: R.highlight.boxes.visible, count: R.highlight.boxes.count, toast: document.getElementById('toast').textContent };
});
await sleep(1200); // 等提示冷却
await page.evaluate(() => document.getElementById('skillHint2').click());
await sleep(300);
out.hint2 = await page.evaluate(() => {
  const R = window.__rsr;
  return { plane: R.highlight.plane.visible, num: R.highlight.num.visible, toast: document.getElementById('toast').textContent };
});
if (!(out.hint1.boxes && out.hint1.count > 0)) out.problems.push('点「提示①」没有高亮地上的同专辑唱片');
// 提示②：1 级只画原位面片（粒度「层」），编号面片要更高等级才有；这里只要求原位面片出现
if (!out.hint2.plane) out.problems.push('点「提示②」没有高亮原位');

// 召唤：先把栈顶这张放进它自己的槽位（正确归位），再从地上捡一张同专辑的当栈顶，然后点召唤 ——
// 架上的召不到，只能召地上的同专辑
out.summonPrep = await page.evaluate(async () => {
  const R = window.__rsr;
  const top = R.hand.top();
  const album = R.catalog.recordToAlbum[top];
  const placed = R.actions.place(top);
  await new Promise((res) => setTimeout(res, 600));
  let picked2 = -1;
  for (let r = 0; r < 3200 && picked2 < 0; r++) {
    if (R.state[r] === 0 && r !== top && R.catalog.recordToAlbum[r] === album && R.actions.pickGround(r)) picked2 = r;
  }
  await new Promise((res) => setTimeout(res, 600));
  return { top, album, placed, state: R.state[top], ok: R.shelf.stats.ok, picked2, hand: R.hand.size(), stack: R.hand.stack.slice() };
});
await sleep(300);
out.summon = await page.evaluate(async () => {
  const R = window.__rsr;
  const top = R.hand.top();
  const hand0 = R.hand.size();
  const album = top >= 0 ? R.catalog.recordToAlbum[top] : -1;
  document.getElementById('skillSummon').click();
  await new Promise((res) => setTimeout(res, 900));
  const newTop = R.hand.top();
  return {
    hand0,
    hand: R.hand.size(),
    album,
    newTop,
    newTopAlbum: newTop >= 0 ? R.catalog.recordToAlbum[newTop] : -1,
    newTopState: newTop >= 0 ? R.state[newTop] : -1,
    toast: document.getElementById('toast').textContent,
  };
});
if (!(out.summonPrep.placed && out.summonPrep.state === 2)) out.problems.push('摆放（准备召唤测试）没有成功');
if (!(out.summon.hand === out.summon.hand0 + 1 && out.summon.newTopAlbum === out.summon.album && out.summon.newTopState === 1)) {
  out.problems.push(`召唤结果不对：手牌 ${out.summon.hand0} → ${out.summon.hand}，召来的是 ${out.summon.newTop}（专辑 ${out.summon.newTopAlbum}，期望 ${out.summon.album}）`);
}
out.summonShelf = await page.evaluate((r) => {
  const R = window.__rsr;
  return { r, state: R.state[r], inHand: R.hand.has(r), occupant: R.shelf.occupant[r] };
}, out.summonPrep.top);
if (out.summonShelf.state !== 2 || out.summonShelf.inHand) out.problems.push('召唤把架上已归位的唱片也召回来了');

// ───────── 2）演示按钮 + 速度按钮 ─────────
out.demo = await page.evaluate(() => {
  const R = window.__rsr;
  const hand0 = R.hand.size();
  const ok0 = R.shelf.stats.ok;
  const speed0 = R.demo.speed; // 速度档跨局保留，所以不假设从 1× 开始
  document.getElementById('demoBtn').click();
  const running1 = R.demo.running;
  const speed1 = R.demo.speed;
  document.getElementById('demoSpeedBtn').click();
  const speed2 = R.demo.speed;
  document.getElementById('demoSpeedBtn').click();
  const speed3 = R.demo.speed;
  return { hand0, ok0, speed0, running1, speed1, speed2, speed3 };
});
await sleep(2500);
out.demoMid = await page.evaluate(() => {
  const R = window.__rsr;
  return { running: R.demo.running, speed: R.demo.speed, ok: R.shelf.stats.ok, hand: R.hand.size(), label: document.getElementById('demoBtnLabel').textContent };
});
out.demoStop = await page.evaluate(() => {
  const R = window.__rsr;
  document.getElementById('demoBtn').click();
  return { running: R.demo.running, ok: R.shelf.stats.ok, hand: R.hand.size() };
});
await sleep(600);
if (!out.demo.running1) out.problems.push('点「演示」没有开始');
const cycle = [1, 4, 16];
const speeds = [out.demo.speed1, out.demo.speed2, out.demo.speed3];
const start = cycle.indexOf(out.demo.speed0);
const cycleOk = start >= 0 && speeds.every((v, i) => v === cycle[(start + i) % 3]);
if (!cycleOk) out.problems.push(`演示速度档不是按 1× / 4× / 16× 循环：${out.demo.speed0} → ${speeds.join(' → ')}`);
if (out.demoMid.hand !== out.demo.hand0) out.problems.push('演示期间手牌被改动了');
if (!(out.demoStop.ok > out.demo.ok0)) out.problems.push('演示没有把唱片归位');
if (out.demoStop.running) out.problems.push('再点一次「演示」没有停下来');

// ───────── 3）右上角暂停 → 面板 → 保存 / 继续 / 读档 ─────────
out.pause = await page.evaluate(() => {
  const R = window.__rsr;
  document.getElementById('pauseBtnTouch').click();
  return {
    paused: R.paused,
    panelHidden: document.getElementById('pausePanel').hidden,
    elapsed: document.getElementById('elapsed').textContent,
    saveStatus: document.getElementById('saveStatus').textContent,
    loadDisabled: document.getElementById('pLoad').disabled,
    hand: R.hand.size(),
    stack: R.hand.stack.slice(),
    ok: R.shelf.stats.ok,
    bad: R.shelf.stats.bad,
  };
});
if (!(out.pause.paused && !out.pause.panelHidden)) out.problems.push('点右上角暂停没有打开暂停面板');
if (!out.pause.elapsed.includes('已用时长')) out.problems.push('暂停面板没有显示已用时长');

out.save = await page.evaluate(() => {
  const R = window.__rsr;
  document.getElementById('pSave').click();
  const d = R.save.read();
  return {
    hasSave: !!d,
    raw: !!localStorage.getItem('rsr-save-v1'),
    savedHand: d && d.hand ? d.hand.slice() : null,
    saveStatus: document.getElementById('saveStatus').textContent,
    toast: document.getElementById('toast').textContent,
  };
});
if (!(out.save.hasSave && out.save.raw)) out.problems.push('点「保存」没有写进存档');

await page.evaluate(() => document.getElementById('resumeBtn').click());
await sleep(200);
out.resumed = await page.evaluate(() => ({ paused: window.__rsr.paused, panelHidden: document.getElementById('pausePanel').hidden }));
if (out.resumed.paused || !out.resumed.panelHidden) out.problems.push('点「继续」没有关掉暂停面板');

// 改一下状态（再捡一张），然后读档：手牌应回到存档时的样子
out.diverge = await page.evaluate(async () => {
  const R = window.__rsr;
  let picked = -1;
  for (let r = 0; r < 3200 && picked < 0; r++) {
    if (R.state[r] === 0 && !R.hand.has(r) && R.actions.pickGround(r)) picked = r;
  }
  await new Promise((res) => setTimeout(res, 600));
  return { picked, hand: R.hand.size(), stack: R.hand.stack.slice() };
});
await page.evaluate(() => document.getElementById('pauseBtnTouch').click());
await sleep(150);
out.load = await page.evaluate(() => {
  const R = window.__rsr;
  document.getElementById('pLoad').click();
  return { hand: R.hand.size(), stack: R.hand.stack.slice(), ok: R.shelf.stats.ok, bad: R.shelf.stats.bad, toast: document.getElementById('toast').textContent };
});
if (!(out.diverge.hand === out.pause.hand + 1)) out.problems.push('读档前的状态改动没有生效（手牌没有 +1）');
if (JSON.stringify(out.load.stack) !== JSON.stringify(out.pause.stack)) {
  out.problems.push(`读档后手牌栈与存档不一致：${out.load.stack} ≠ ${out.pause.stack}`);
}
if (out.load.ok !== out.pause.ok || out.load.bad !== out.pause.bad) out.problems.push('读档后归位 / 错放数与存档不一致');

// ───────── 4）画质三档（面板里的按钮）─────────
out.quality = [];
for (const q of ['mid', 'low', 'high']) {
  const r = await page.evaluate((id) => {
    const R = window.__rsr;
    const btn = document.querySelector(`#qualityRow button[data-q="${id}"]`);
    btn.click();
    const outlines = [];
    R.gfx.scene.traverse((o) => {
      if (o.name && o.name.endsWith('-outline')) outlines.push({ name: o.name, visible: o.visible });
    });
    const gl = R.gfx.renderer.getContext();
    return {
      id,
      quality: R.quality,
      stored: localStorage.getItem('rsr-quality'),
      buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      pixelRatio: R.gfx.renderer.getPixelRatio(),
      outlinesVisible: outlines.filter((o) => o.visible).length,
      outlinesTotal: outlines.length,
    };
  }, q);
  out.quality.push(r);
  await sleep(250);
}
const [mid, low, high] = out.quality;
if (!(mid.quality === 'mid' && low.quality === 'low' && high.quality === 'high')) out.problems.push('画质按钮没有切到对应档位');
if (!(low.outlinesVisible === 0 && high.outlinesVisible === high.outlinesTotal && high.outlinesTotal > 0)) out.problems.push('低档没有关描边 / 高档没有恢复描边');
if (!(low.buffer[0] < mid.buffer[0] && mid.buffer[0] < high.buffer[0])) out.problems.push('三档的绘制缓冲没有按像素比变化');

// ───────── 5）重新开始 / 换一批（都要点两次确认）─────────
out.restart = await page.evaluate(() => {
  const R = window.__rsr;
  const b = document.getElementById('pRestart');
  const ok0 = R.shelf.stats.ok;
  b.click();
  const armedText = b.textContent;
  const okAfterFirst = R.shelf.stats.ok;
  b.click();
  return { ok0, armedText, okAfterFirst, ok: R.shelf.stats.ok, hand: R.hand.size(), bad: R.shelf.stats.bad, hasSave: !!R.save.read(R.save.lastSlot()) };
});
if (!(out.restart.armedText.includes('再点一次确认') && out.restart.okAfterFirst === out.restart.ok0)) out.problems.push('「重新开始」第一次点击没有停在二次确认');
if (!(out.restart.ok === 0 && out.restart.hand === 0 && out.restart.bad === 0 && out.restart.hasSave)) out.problems.push('「重新开始」第二次点击没有清零（存档应保留）');

out.swap = await page.evaluate(() => {
  const R = window.__rsr;
  const b = document.getElementById('pSwap');
  const i0 = R.layoutIndex;
  const id0 = R.stats.layoutId;
  b.click();
  const armedText = b.textContent;
  const iAfterFirst = R.layoutIndex;
  b.click();
  return { i0, id0, armedText, iAfterFirst, i1: R.layoutIndex, id1: R.stats.layoutId, toast: document.getElementById('toast').textContent };
});
if (!(out.swap.armedText.includes('再点一次确认') && out.swap.iAfterFirst === out.swap.i0)) out.problems.push('「换一批」第一次点击没有停在二次确认');
if (out.swap.i1 === out.swap.i0) out.problems.push('「换一批」第二次点击没有换布局');

// ───────── 6）收尾 ─────────
await page.evaluate(() => document.getElementById('resumeBtn').click());
await sleep(200);
out.reset = await page.evaluate(() => {
  const R = window.__rsr;
  document.getElementById('scene').dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', bubbles: true }));
  return { paused: R.paused, stateTouch: R.input.state.touch, quality: R.quality };
});
if (out.reset.paused) out.problems.push('收尾时还停在暂停面板');
if (out.reset.stateTouch !== false) out.problems.push('收尾没有把 state.touch 复位');

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
