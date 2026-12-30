// M3 验收 D：整辑「已整理」标记出现 / 消失 + record 模式按住扫过空槽位不摆放。
// run_script 的函数体：page / assert / console 在作用域内。
const out = { steps: [] };

await page.evaluate(() => {
  const R = window.__rsr;
  const EYE = 1.6;
  const inCollider = (x, z, pad) =>
    R.layout.colliders.some((c) => x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad);
  const inBounds = (x, z, pad) => {
    const b = R.layout.bounds;
    return x > b.minX + pad && x < b.maxX - pad && z > b.minZ + pad && z < b.maxZ - pad;
  };
  const center = () => {
    const r = document.getElementById('scene').getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };
  const fire = (type, target) => {
    const [x, y] = center();
    target.dispatchEvent(new MouseEvent(type, { button: 0, clientX: x, clientY: y, bubbles: true }));
  };
  window.__t = {
    /** 把玩家摆到能正对槽位 s 的位置（挑第一个解析结果确实是槽位 s 的距离） */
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
          return { d, ex: +ex.toFixed(2), ez: +ez.toFixed(2) };
        }
      }
      return null;
    },
    /** 把玩家摆到准星正好落在地上唱片 r 上的位置 */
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
            return { d, i, ex: +ex.toFixed(2), ez: +ez.toFixed(2) };
          }
        }
      }
      return null;
    },
    down() {
      fire('mousedown', document.getElementById('scene'));
    },
    up() {
      fire('mouseup', window);
    },
    tap() {
      this.down();
      this.up();
    },
  };
});

const info = await page.evaluate(() => {
  const R = window.__rsr;
  const A = R.catalog.albums.findIndex((a) => a.size === 5);
  return { A, first: R.catalog.albums[A].first, size: R.catalog.albums[A].size, label: R.catalog.albums[A].label };
});
out.album = info;

// —— 逐张：精确捡 → 绿影子 → 放进自己的槽位 ——
for (let k = 0; k < info.size; k++) {
  const r = info.first + k;
  const aimRec = await page.evaluate((rr) => window.__t.aimRecord(rr), r);
  await page.waitForTimeout(140);
  const t1 = await page.evaluate(() => {
    const R = window.__rsr;
    const t = R.aim.target;
    return { kind: t.kind, index: t.index, dist: +t.dist.toFixed(2) };
  });
  await page.evaluate(() => window.__t.tap());
  await page.waitForTimeout(420);
  const afterPick = await page.evaluate((rr) => {
    const R = window.__rsr;
    return { state: R.state[rr], hand: R.hand.size(), top: R.hand.top() };
  }, r);

  const aimS = await page.evaluate((rr) => window.__t.aimSlot(rr), r);
  await page.waitForTimeout(140);
  const before = await page.evaluate(() => {
    const R = window.__rsr;
    const t = R.aim.target;
    const m = R.ghost.mesh;
    return {
      kind: t.kind,
      slot: t.slot,
      area: t.area,
      ghostVisible: m.visible,
      ghostColor: m.material.color.getHexString(),
      handTop: R.hand.top(),
    };
  });
  await page.evaluate(() => window.__t.tap());
  await page.waitForTimeout(480);
  const afterPlace = await page.evaluate((rr) => {
    const R = window.__rsr;
    return { state: R.state[rr], ok: R.shelf.stats.ok, bad: R.shelf.stats.bad, albums: R.shelf.stats.albums, hand: R.hand.size() };
  }, r);

  out.steps.push({ r, aimRec, t1, afterPick, aimS, before, afterPlace });
}

const done = await page.evaluate((A) => {
  const R = window.__rsr;
  const arr = R.slots.marks.instanceMatrix.array;
  return {
    albums: R.shelf.stats.albums,
    albumDone: R.shelf.albumDone[A],
    markScaleX: arr[A * 16],
    markScaleY: arr[A * 16 + 5],
    ok: R.shelf.stats.ok,
    bad: R.shelf.stats.bad,
    hand: R.hand.size(),
    progressText: document.getElementById('progressText').textContent,
  };
}, info.A);
out.albumDone = done;
await page.screenshot({ label: 'm3-album-done' });

// —— 取回一张：标记应消失、计数回退 ——
const r0 = info.first;
const back = await page.evaluate((rr) => window.__t.aimSlot(rr), r0);
await page.waitForTimeout(140);
const tBack = await page.evaluate(() => {
  const R = window.__rsr;
  const t = R.aim.target;
  return { kind: t.kind, slot: t.slot, occupant: R.shelf.occupant[t.slot] };
});
await page.evaluate(() => window.__t.tap());
await page.waitForTimeout(480);
const afterBack = await page.evaluate(
  (arg) => {
    const R = window.__rsr;
    const arr = R.slots.marks.instanceMatrix.array;
    return {
      albums: R.shelf.stats.albums,
      albumDone: R.shelf.albumDone[arg.A],
      markScaleX: arr[arg.A * 16],
      ok: R.shelf.stats.ok,
      hand: R.hand.size(),
      state0: R.state[arg.r0],
      slotEmpty: R.shelf.isEmpty(arg.r0),
    };
  },
  { A: info.A, r0 },
);
out.retrieve = { r0, aimSlot: back, target: tBack, after: afterBack };

// —— record 模式：按住时把准星移到空槽位，不应摆放 ——
const r2 = await page.evaluate(() => {
  const R = window.__rsr;
  for (let r = 0; r < R.state.length; r++) if (R.state[r] === 0) return r;
  return -1;
});
const aimR2 = await page.evaluate((rr) => window.__t.aimRecord(rr), r2);
await page.waitForTimeout(140);
const beforeHold = await page.evaluate(() => {
  const R = window.__rsr;
  const t = R.aim.target;
  return { kind: t.kind, index: t.index, hand: R.hand.size() };
});
await page.evaluate(() => window.__t.down());
await page.waitForTimeout(260);
const midHold = await page.evaluate(() => {
  const R = window.__rsr;
  return { hand: R.hand.size(), mode: R.actions.mode };
});
const aimEmpty = await page.evaluate((rr) => window.__t.aimSlot(rr), r0);
await page.waitForTimeout(800);
const whileOnSlot = await page.evaluate((rr) => {
  const R = window.__rsr;
  const t = R.aim.target;
  return {
    kind: t.kind,
    slot: t.slot,
    slotEmpty: R.shelf.isEmpty(rr),
    occupant: R.shelf.occupant[rr],
    hand: R.hand.size(),
    mode: R.actions.mode,
    ghostVisible: R.ghost.mesh.visible,
    ok: R.shelf.stats.ok,
    bad: R.shelf.stats.bad,
  };
}, r0);
await page.evaluate(() => window.__t.up());
await page.waitForTimeout(200);
const afterUp = await page.evaluate(() => {
  const R = window.__rsr;
  return { mode: R.actions.mode, hand: R.hand.size() };
});
out.recordMode = { r2, aimR2, beforeHold, midHold, aimEmpty, whileOnSlot, afterUp };

const perf = await page.evaluate(() => {
  const R = window.__rsr;
  return { fps: +R.stats.fps.toFixed(1), calls: R.stats.calls, triangles: R.stats.triangles, debug: document.getElementById('debug').textContent };
});
out.perf = perf;

return out;
