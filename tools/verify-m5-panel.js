// M5 验收 C：技能点累计（含「取回不重复计点」）、暂停面板里的技能升级、面板打开时暂停、提示② 近景。
// （M4 的独立技能面板在 M5 并入了暂停面板，脚本随之改指向 #pausePanel）
// run_script 的函数体：page / assert / console 在作用域内。
// 【已过期 · v0.8.0】这个脚本断言的是 v0.8.0 之前的产品决定，直接跑会失败或给出误导结论：
//   失效点：暂停面板的技能行 id（hintLv / hintDesc / hintUp）。
//   v0.8.0 的对应验收见 tools/verify-v080-a.js（等级 / 提示双技能 / 去招牌）、-b.js（下蹲 / 幽灵）、
//   -c.js（暂停面板 / 三槽存档 / 密码门 / 演示镜头）、-d.js（视口）、-e.js（下蹲距离 / 升级 / 旧档兼容）、
//   -f.js 与 -g.js（幽灵实拍）。要恢复本脚本，按 docs/CHANGELOG.md 的 v0.8.0 段重写断言。
const out = {};

const snap = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const s = R.skills.snapshot();
    return {
      points: s.points,
      everCount: s.everCount,
      left: s.left,
      hint: s.skills.hint1.lv, hint2: s.skills.hint2.lv,
      summon: s.skills.summon.lv,
      granularity: s.skills.hint2.granLabel,
      hintDur: +s.skills.hint1.dur.toFixed(2),
      hintCd: +s.skills.hint1.cd.toFixed(2),
      summonCd: s.skills.summon.cd,
      shelfAlbums: R.shelf.stats.albums,
      ok: R.shelf.stats.ok,
    };
  });

// ── 1. 摆满 5 个 5 张专辑 → 应得 1 技能点 ──
const albums = await page.evaluate(() =>
  window.__rsr.catalog.albums.filter((a) => a.size === 5).slice(0, 5).map((a) => ({ index: a.index, first: a.first, size: a.size })),
);
out.albums = albums;
for (const al of albums) {
  for (let k = 0; k < al.size; k++) {
    const r = al.first + k;
    await page.evaluate((rr) => window.__rsr.actions.pickGround(rr), r);
    await page.waitForTimeout(240);
    await page.evaluate((rr) => window.__rsr.actions.place(rr), r);
    await page.waitForTimeout(300);
  }
}
out.after5 = await snap();

// ── 2. 取回一张（取消一个专辑的完成）→ 累计不回退、不重复计点 ──
const r0 = albums[0].first;
await page.evaluate((rr) => window.__rsr.actions.retrieve(rr), r0);
await page.waitForTimeout(400);
out.afterRetrieve = await snap();
// 再放回去
await page.evaluate((rr) => window.__rsr.actions.place(rr), r0);
await page.waitForTimeout(400);
out.afterReplace = await snap();

// ── 3. 暂停面板：Tab 打开 → 暂停（玩家不动）→ 升级 → Tab 关闭 ──
const posBefore = await page.evaluate(() => ({ x: window.__rsr.player.state.x, z: window.__rsr.player.state.z }));
await page.keyboard.press('Tab');
await page.waitForTimeout(300);
out.panelOpen = await page.evaluate(() => {
  const p = document.getElementById('pausePanel');
  return {
    hidden: p.hidden,
    elapsed: document.getElementById('elapsed').textContent,
    saveStatus: document.getElementById('saveStatus').textContent,
    hasResume: !!document.getElementById('resumeBtn'),
    points: document.getElementById('skillPoints').textContent,
    hintLv: document.getElementById('hintLv').textContent,
    hintDesc: document.getElementById('hintDesc').textContent,
    summonLv: document.getElementById('summonLv').textContent,
    summonDesc: document.getElementById('summonDesc').textContent,
    hintUpDisabled: document.getElementById('hintUp').disabled,
    summonUpDisabled: document.getElementById('summonUp').disabled,
  };
});
await page.screenshot({ label: 'm5-pause-panel-skills' });
// 面板开着时按 W：玩家不应该动
await page.keyboard.down('KeyW');
await page.waitForTimeout(600);
await page.keyboard.up('KeyW');
const posDuring = await page.evaluate(() => ({ x: window.__rsr.player.state.x, z: window.__rsr.player.state.z }));
out.pausedMove = { before: posBefore, during: posDuring, moved: Math.hypot(posDuring.x - posBefore.x, posDuring.z - posBefore.z) };

// 点「升级」给提示 +1（run_script 的 page 没有 click，用鼠标坐标点）
const upBox = await page.evaluate(() => {
  const r = document.getElementById('hintUp').getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
await page.mouse.click(upBox.x, upBox.y);
await page.waitForTimeout(200);
out.afterUpgrade = await snap();
out.panelAfterUpgrade = await page.evaluate(() => ({
  points: document.getElementById('skillPoints').textContent,
  hintLv: document.getElementById('hintLv').textContent,
  hintUpDisabled: document.getElementById('hintUp').disabled,
}));

await page.keyboard.press('Tab');
await page.waitForTimeout(300);
out.panelClosed = await page.evaluate(() => ({ hidden: document.getElementById('pausePanel').hidden }));

// ── 4. 提示② 近景：把等级调到 9（槽位 + 编号），对准货架实拍 ──
// 先随便捡一张（提示② 要求手上有唱片）
const picked = await page.evaluate(() => {
  const R = window.__rsr;
  for (let r = 0; r < R.state.length; r++) {
    if (R.state[r] === 0) return R.actions.pickGround(r) ? r : -1;
  }
  return -1;
});
await page.waitForTimeout(500);
out.picked = picked;
await page.evaluate(() => {
  const R = window.__rsr;
  R.skills.level.hint1 = 9;
  R.skills.level.hint2 = 9;
  // 手牌栈顶那张的正确槽位就是它自己
  const r = R.hand.top();
  const p = R.layout.slotPoses;
  const f = R.layout.faces[R.layout.slotFace[r]];
  const d = 1.1;
  const ex = p[r * 7] + f.n[0] * d;
  const ez = p[r * 7 + 2] + f.n[2] * d;
  const dx = p[r * 7] - ex;
  const dy = p[r * 7 + 1] - 1.6;
  const dz = p[r * 7 + 2] - ez;
  const L = Math.hypot(dx, dy, dz);
  R.player.setPose(ex, ez, Math.atan2(-dx, -dz), Math.asin(dy / L));
});
await page.waitForTimeout(300);
await page.keyboard.press('Digit2');
await page.waitForTimeout(350);
out.hint2Slot = await page.evaluate(() => {
  const R = window.__rsr;
  return {
    planeVisible: R.highlight.plane.visible,
    planeScale: R.highlight.plane.scale.toArray().map((v) => +v.toFixed(3)),
    numVisible: R.highlight.num.visible,
    numPos: R.highlight.num.position.toArray().map((v) => +v.toFixed(3)),
    toast: document.getElementById('toast').hidden ? null : document.getElementById('toast').textContent,
  };
});
await page.screenshot({ label: 'm4-hint2-slot-closeup' });

// 像素探针：标记 / 高亮面片是否真的画出来了（沿用 M3 的教训）
out.probe = await page.evaluate(() => {
  const R = window.__rsr;
  const cam = R.gfx.camera;
  const e = cam.matrixWorldInverse.elements;
  const p = cam.projectionMatrix.elements;
  const project = (x, y, z) => {
    const vx = e[0] * x + e[4] * y + e[8] * z + e[12];
    const vy = e[1] * x + e[5] * y + e[9] * z + e[13];
    const vz = e[2] * x + e[6] * y + e[10] * z + e[14];
    const vw = e[3] * x + e[7] * y + e[11] * z + e[15];
    const cx = p[0] * vx + p[4] * vy + p[8] * vz + p[12] * vw;
    const cy = p[1] * vx + p[5] * vy + p[9] * vz + p[13] * vw;
    const cw = p[3] * vx + p[7] * vy + p[11] * vz + p[15] * vw;
    return [cx / cw / 2 + 0.5, 1 - (cy / cw / 2 + 0.5)];
  };
  const gl = R.gfx.renderer.getContext();
  const W = gl.drawingBufferWidth;
  const H = gl.drawingBufferHeight;
  const readAt = (x, y, z, half = 5) => {
    const [nx, ny] = project(x, y, z);
    const sx = Math.round(nx * W);
    const sy = Math.round(ny * H);
    const size = half * 2 + 1;
    const buf = new Uint8Array(size * size * 4);
    gl.readPixels(sx - half, H - 1 - sy - half, size, size, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    const hist = {};
    for (let i = 0; i < size * size; i++) {
      const key = [buf[i * 4], buf[i * 4 + 1], buf[i * 4 + 2]].map((v) => v.toString(16).padStart(2, '0')).join('');
      hist[key] = (hist[key] || 0) + 1;
    }
    return { px: [sx, sy], top: Object.entries(hist).sort((a, b) => b[1] - a[1]).slice(0, 4) };
  };
  const pl = R.highlight.plane.position;
  const nu = R.highlight.num.position;
  return { plane: readAt(pl.x, pl.y, pl.z), num: readAt(nu.x, nu.y, nu.z) };
});

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
