// M3 验收 H（回归）：错放仍允许、槽位框变红、进度显示错放、取回后恢复。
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
  const lin2srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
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
    /** 槽位框实例颜色（线性 → sRGB 十六进制） */
    ringHex(s) {
      const a = R.slots.ring.instanceColor.array;
      return [a[s * 3], a[s * 3 + 1], a[s * 3 + 2]]
        .map((v) => Math.round(lin2srgb(v) * 255).toString(16).padStart(2, '0'))
        .join('');
    },
  };
});

const snap = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const bad = document.getElementById('progressBad');
    return {
      ok: R.shelf.stats.ok,
      bad: R.shelf.stats.bad,
      albums: R.shelf.stats.albums,
      hand: R.hand.size(),
      progressText: document.getElementById('progressText').textContent,
      progressBad: bad.hidden ? null : bad.textContent,
    };
  });

// 捡一张 r，挑一个不是它自己的空槽位 s 放进去
const r = await page.evaluate(() => {
  const R = window.__rsr;
  for (let i = 0; i < R.state.length; i++) if (R.state[i] === 0) return i;
  return -1;
});
await page.evaluate((rr) => window.__t.aimRecord(rr), r);
await page.waitForTimeout(140);
await page.evaluate(() => window.__t.tap());
await page.waitForTimeout(420);
out.afterPick = await snap();

const s = await page.evaluate((rr) => {
  const R = window.__rsr;
  for (let i = 0; i < R.state.length; i++) if (i !== rr && R.shelf.isEmpty(i)) return i;
  return -1;
}, r);
out.pair = { r, s };

await page.evaluate((ss) => window.__t.aimSlot(ss), s);
await page.waitForTimeout(140);
out.beforePlace = await page.evaluate((arg) => {
  const R = window.__rsr;
  const t = R.aim.target;
  const m = R.ghost.mesh;
  return {
    kind: t.kind,
    slot: t.slot,
    ghostVisible: m.visible,
    ghostColor: m.material.color.getHexString(),
    handTop: R.hand.top(),
    ringBefore: window.__t.ringHex(arg.s),
  };
}, { s });
await page.evaluate(() => window.__t.tap());
await page.waitForTimeout(480);
out.afterBad = await page.evaluate(
  (arg) => {
    const R = window.__rsr;
    return {
      state: R.state[arg.r],
      occupant: R.shelf.occupant[arg.s],
      ring: window.__t.ringHex(arg.s),
      ...window.__rsr.shelf.stats,
      hand: R.hand.size(),
      progressText: document.getElementById('progressText').textContent,
      progressBad: document.getElementById('progressBad').hidden ? null : document.getElementById('progressBad').textContent,
    };
  },
  { r, s },
);
await page.screenshot({ label: 'm3-bad-placed' });

// 取回
await page.evaluate((ss) => window.__t.aimSlot(ss), s);
await page.waitForTimeout(140);
await page.evaluate(() => window.__t.tap());
await page.waitForTimeout(480);
out.afterRetrieve = await page.evaluate(
  (arg) => {
    const R = window.__rsr;
    return {
      state: R.state[arg.r],
      slotEmpty: R.shelf.isEmpty(arg.s),
      ring: window.__t.ringHex(arg.s),
      ...R.shelf.stats,
      hand: R.hand.size(),
      progressBad: document.getElementById('progressBad').hidden ? null : document.getElementById('progressBad').textContent,
    };
  },
  { r, s },
);

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
