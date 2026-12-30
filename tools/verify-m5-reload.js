// M5 验收 B-1（刷新前）：摆出一个不平凡的世界 → 存档 → 把指纹另存到 localStorage 的测试键里，等刷新后比对。
// run_script 的函数体：page / assert / console 在作用域内。
// 之后：把页面导航到不带 auto 的同一地址（重新走启动读档 + 开始面板），再跑 tools/verify-m5-reload-b.js。
// 【已过期 · v0.8.0】这个脚本断言的是 v0.8.0 之前的产品决定，直接跑会失败或给出误导结论：
//   失效点：单键存档 rsr-save-v1、暂停面板的 hintUp。
//   v0.8.0 的对应验收见 tools/verify-v080-a.js（等级 / 提示双技能 / 去招牌）、-b.js（下蹲 / 幽灵）、
//   -c.js（暂停面板 / 三槽存档 / 密码门 / 演示镜头）、-d.js（视口）、-e.js（下蹲距离 / 升级 / 旧档兼容）、
//   -f.js 与 -g.js（幽灵实拍）。要恢复本脚本，按 docs/CHANGELOG.md 的 v0.8.0 段重写断言。
const out = { problems: [] };
const FP_KEY = 'rsr-verify-fp';

await page.evaluate(() => {
  const R = window.__rsr;
  if (R.layoutIndex !== 0) R.swap();
  R.restart();
});
await page.waitForTimeout(400);

const albums = await page.evaluate(() =>
  window.__rsr.catalog.albums.filter((a) => a.size === 5).slice(0, 7).map((a) => ({ index: a.index, first: a.first, size: a.size })),
);
const pick = async (r) => {
  await page.evaluate((rr) => window.__rsr.actions.pickGround(rr), r);
  await page.waitForTimeout(200);
};
const place = async (s) => {
  await page.evaluate((ss) => window.__rsr.actions.place(ss), s);
  await page.waitForTimeout(240);
};
// 整辑完成 5 个 → 1 技能点；第 6 个专辑归位 3 张；第 7 个专辑的第一张错放；手牌 4 张并轮换一次
for (let i = 0; i < 5; i++) {
  for (let k = 0; k < albums[i].size; k++) {
    await pick(albums[i].first + k);
    await place(albums[i].first + k);
  }
}
for (let k = 0; k < 3; k++) {
  await pick(albums[5].first + k);
  await place(albums[5].first + k);
}
await pick(albums[6].first);
await place(albums[5].first + 3);
await pick(albums[5].first + 3);
await pick(albums[5].first + 4);
await pick(albums[6].first + 1);
await pick(albums[6].first + 2);
await page.keyboard.press('KeyE');
await page.waitForTimeout(200);

// 走两步、丢一张，让玩家位置与地面位姿也偏离初始值
await page.keyboard.down('KeyW');
await page.waitForTimeout(500);
await page.keyboard.up('KeyW');
await page.waitForTimeout(150);
await page.evaluate(() => window.__rsr.actions.drop());
await page.waitForTimeout(1500);

// 升级「提示」到 2 级（面板里点）
await page.keyboard.press('Tab');
await page.waitForTimeout(300);
{
  const up = await page.evaluate(() => {
    const r = document.getElementById('hintUp').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.click(up.x, up.y);
  await page.waitForTimeout(250);
}
await page.keyboard.press('Tab');
await page.waitForTimeout(300);

out.fp = await page.evaluate((FP_KEY) => {
  const R = window.__rsr;
  const n = R.state.length;
  const tmp = new Float32Array(7);
  const b64 = (ta) => {
    const bytes = new Uint8Array(ta.buffer, ta.byteOffset, ta.byteLength);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  };
  R.physics.settle();
  R.records.flush();
  const poses = new Float32Array(n * 7);
  const render = new Float32Array(n * 7);
  const hidden = new Uint8Array(n);
  for (let r = 0; r < n; r++) {
    R.physics.poseOf(r, tmp);
    poses.set(tmp, r * 7);
    R.records.poseOf(r, tmp);
    render.set(tmp, r * 7);
    hidden[r] = R.records.isHidden(r) ? 1 : 0;
  }
  const ring = R.slots.ring.instanceColor.array;
  const colorHist = {};
  for (let s = 0; s < n; s++) {
    const k = [ring[s * 3], ring[s * 3 + 1], ring[s * 3 + 2]].map((v) => v.toFixed(4)).join(',');
    colorHist[k] = (colorHist[k] || 0) + 1;
  }
  const marks = R.slots.marks.instanceMatrix.array;
  const markScale = [];
  for (let c = 0; c < R.layout.cells.length; c++) markScale.push(marks[c * 16]);
  const p = R.player.state;
  const ok = R.requestSave(true);
  const fp = {
    v: 1,
    layoutIndex: R.layoutIndex,
    layoutId: R.stats.layoutId,
    state: b64(R.state),
    slotOf: b64(R.shelf.slotOf),
    poses: b64(poses),
    render: b64(render),
    hidden: b64(hidden),
    hand: R.hand.stack.slice(),
    stats: { ...R.shelf.stats },
    skills: R.skills.snapshot(),
    skillsRaw: R.skills.serialize(),
    player: { x: p.x, z: p.z, yaw: p.yaw, pitch: p.pitch },
    elapsedMs: Math.round(R.elapsedMs),
    colorHist,
    markScale,
    doneAlbums: Array.from(R.shelf.albumDone),
    progressText: document.getElementById('progressText').textContent,
    handCap: document.getElementById('handCap').textContent,
  };
  localStorage.setItem(FP_KEY, JSON.stringify(fp));
  const raw = localStorage.getItem('rsr-save-v1');
  return {
    saved: ok,
    saveBytes: raw ? raw.length : 0,
    fpBytes: localStorage.getItem(FP_KEY).length,
    summary: { state: fp.state ? Array.from(R.state).reduce((m, v) => ((m[v] = (m[v] || 0) + 1), m), {}) : null, hand: fp.hand, stats: fp.stats, player: fp.player, elapsedMs: fp.elapsedMs, skills: { hint: fp.skills.hint, summon: fp.skills.summon, points: fp.skills.points, everCount: fp.skills.everCount }, doneMarks: markScale.filter((v) => v > 0.5).length, colorHist },
  };
}, FP_KEY);

if (!out.fp.saved || !out.fp.saveBytes) out.problems.push('刷新前没有存上档');
return out;
