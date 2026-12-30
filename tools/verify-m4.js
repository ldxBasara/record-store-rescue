// M4 验收 A：空手不可用、提示① / 提示②、召唤（含「架上的召不到」与手牌上限）。
// run_script 的函数体：page / assert / console 在作用域内。
const out = {};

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
    aimSlot(s) {
      const p = R.layout.slotPoses;
      const px = p[s * 7];
      const py = p[s * 7 + 1];
      const pz = p[s * 7 + 2];
      const f = R.layout.faces[R.layout.slotFace[s]];
      for (const d of [1.2, 0.9, 0.7, 1.5, 1.8, 0.55]) {
        const ex = px + f.n[0] * d;
        const ez = pz + f.n[2] * d;
        if (!inBounds(ex, ez, 0.3) || inCollider(ex, ez, 0.3)) continue;
        const dx = px - ex;
        const dy = py - EYE;
        const dz = pz - ez;
        const L = Math.hypot(dx, dy, dz);
        const t = R.aim.resolve(ex, EYE, ez, dx / L, dy / L, dz / L, 3.0);
        if (t.kind === 'slot' && t.slot === s) {
          R.player.setPose(ex, ez, Math.atan2(-dx, -dz), Math.asin(dy / L));
          return true;
        }
      }
      return false;
    },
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
    btn(id) {
      const b = document.getElementById(id);
      return { cls: b.className, ready: b.dataset.r, sub: b.querySelector('.skill-sub').textContent };
    },
    groundOf(a) {
      const al = R.catalog.albums[a];
      const list = [];
      for (let k = 0; k < al.size; k++) if (R.state[al.first + k] === 0) list.push(al.first + k);
      return list;
    },
  };
});

const ui = () =>
  page.evaluate(() => ({
    hint1: window.__t.btn('skillHint1'),
    hint2: window.__t.btn('skillHint2'),
    summon: window.__t.btn('skillSummon'),
    toast: document.getElementById('toast').hidden ? null : document.getElementById('toast').textContent,
    hand: window.__rsr.hand.size(),
    boxes: window.__rsr.highlight.boxes.count,
    boxesVisible: window.__rsr.highlight.boxes.visible,
    planeVisible: window.__rsr.highlight.plane.visible,
    planeScale: window.__rsr.highlight.plane.scale.toArray().map((v) => +v.toFixed(3)),
    numVisible: window.__rsr.highlight.num.visible,
  }));

// ── A. 空手：技能不可用 ──
out.A_before = await ui();
await page.keyboard.press('Digit1');
await page.waitForTimeout(200);
out.A_afterKey1 = await ui();

// ── B. 捡一张 5 张专辑的唱片 ──
const A = await page.evaluate(() => window.__rsr.catalog.albums.findIndex((a) => a.size === 5));
const first = await page.evaluate((a) => window.__rsr.catalog.albums[a].first, A);
const r0 = first;
await page.evaluate((r) => window.__t.aimRecord(r), r0);
await page.waitForTimeout(140);
await page.evaluate(() => window.__t.tap());
await page.waitForTimeout(450);
out.B = { album: A, first, picked: r0, ...(await ui()) };

// ── C. 提示①：金色透视地上同专辑的唱片 ──
const groundBefore = await page.evaluate((a) => window.__t.groundOf(a), A);
await page.keyboard.press('Digit1');
await page.waitForTimeout(250);
out.C_cast = { groundOfAlbum: groundBefore, ...(await ui()) };
await page.screenshot({ label: 'm4-hint1' });
await page.waitForTimeout(3100); // 1 级显示 2.75 s
out.C_expired = await ui();

// ── D. 提示②：原位指引（1 级 = 到「层」）──
await page.keyboard.press('Digit2');
await page.waitForTimeout(250);
out.D_row = await ui();
await page.screenshot({ label: 'm4-hint2-row' });
await page.waitForTimeout(6000); // 等冷却过去

// ── E. 提示② 粒度：直接改等级看渲染（4 级 = 专辑格，7 级 = 槽位 + 编号）──
out.E_map = await page.evaluate(async () => {
  const R = window.__rsr;
  const g = (lv) => (lv >= 7 ? 'slot' : lv >= 4 ? 'cell' : 'row');
  const res = { map: {} };
  for (let lv = 1; lv <= 9; lv++) res.map[lv] = g(lv);
  const r = R.hand.top();
  const out2 = {};
  for (const gran of ['row', 'cell', 'slot']) {
    R.highlight.setTarget(r, gran);
    out2[gran] = {
      planeScale: R.highlight.plane.scale.toArray().map((v) => +v.toFixed(3)),
      opacity: +R.highlight.plane.material.opacity.toFixed(2),
      numVisible: R.highlight.num.visible,
    };
  }
  R.highlight.hideTarget();
  return { ...res, render: out2 };
});

// 把等级调到 9 再实放一次提示②（7–9 级 = 槽位 + 编号）
await page.evaluate(() => {
  window.__rsr.skills.level.hint = 9;
});
await page.keyboard.press('Digit2');
await page.waitForTimeout(250);
out.E_slot = await ui();
await page.screenshot({ label: 'm4-hint2-slot' });
await page.waitForTimeout(11000); // 9 级显示 8.75 s

// ── F. 召唤：只召地上的，架上的召不到 ──
await page.evaluate(() => {
  window.__rsr.skills.level.summon = 3;
});
// 先把同专辑的另一张放到货架上（错放），确认它不会被召回来
const onShelf = await page.evaluate((a) => {
  const R = window.__rsr;
  const al = R.catalog.albums[a];
  const g = window.__t.groundOf(a);
  return g.length ? g[0] : -1;
}, A);
if (onShelf >= 0) {
  await page.evaluate((r) => window.__t.aimRecord(r), onShelf);
  await page.waitForTimeout(140);
  await page.evaluate(() => window.__t.tap());
  await page.waitForTimeout(450);
  const wrongSlot = await page.evaluate((r) => {
    const R = window.__rsr;
    for (let i = 0; i < R.state.length; i++) if (i !== r && R.shelf.isEmpty(i)) return i;
    return -1;
  }, onShelf);
  await page.evaluate((s) => window.__t.aimSlot(s), wrongSlot);
  await page.waitForTimeout(140);
  await page.evaluate(() => window.__t.tap());
  await page.waitForTimeout(500);
  out.F_shelved = await page.evaluate(
    (arg) => {
      const R = window.__rsr;
      return { record: arg.r, slot: arg.s, state: R.state[arg.r], occupant: R.shelf.occupant[arg.s], hand: R.hand.size() };
    },
    { r: onShelf, s: wrongSlot },
  );
}
const groundNow = await page.evaluate((a) => window.__t.groundOf(a), A);
const handBefore = await page.evaluate(() => window.__rsr.hand.size());
await page.keyboard.press('Digit3');
await page.waitForTimeout(1200);
out.F_summon = await page.evaluate(
  (arg) => {
    const R = window.__rsr;
    const al = R.catalog.albums[arg.a];
    const states = [];
    for (let k = 0; k < al.size; k++) states.push(R.state[al.first + k]);
    return {
      hand: R.hand.size(),
      top: R.hand.top(),
      albumStates: states,
      stillOnShelf: arg.shelved >= 0 ? R.state[arg.shelved] : null,
      summonBtn: window.__t.btn('skillSummon'),
    };
  },
  { a: A, shelved: onShelf },
);
out.F_expect = { groundBefore: groundNow, handBefore, level: 3, expectTake: Math.min(3, 10 - handBefore, groundNow.length) };
await page.screenshot({ label: 'm4-summon' });

// ── G. 手牌上限：装满 10 张再召唤 ──
for (let r = 0; r < 3200; r++) {
  const st = await page.evaluate((rr) => ({ s: window.__rsr.state[rr], n: window.__rsr.hand.size() }), r);
  if (st.n >= 10) break;
  if (st.s !== 0) continue;
  await page.evaluate((rr) => window.__rsr.actions.pickGround(rr), r);
  await page.waitForTimeout(260); // 等飞行排空（同时在飞的上限 3 张）
}
await page.waitForTimeout(1200);
out.G_full = await ui();
await page.evaluate(() => {
  window.__rsr.skills.level.summon = 9;
});
await page.waitForTimeout(17000); // 等召唤冷却（3 级 = 18 s）过去
await page.keyboard.press('Digit3');
await page.waitForTimeout(300);
out.G_afterSummon = await ui();

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
