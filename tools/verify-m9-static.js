// M9 验收 A：闪烁（PLAN §8 / PRD §12「静止画面连续 120 帧像素差为 0」）。
// 之前只验过「空手」与「提示高亮」；这里补上 M9 点名的三样：
//   ① 半透明影子（绿 = 正确槽位 / 红 = 错误槽位）显示期间连续 120 帧像素差 0；
//   ② 像素封面最近邻放大 + mipmap / 各向异性、卡通色阶最近邻采样（材质参数断言）；
//   ③ 影子是场景里唯一会盖在不透明物体上的半透明体（depthWrite 关、renderOrder 最后、不投影）；
//   ④ 非槽位区域 / 已占用槽位不显示影子。
// 手段同 verify-static.js：?debug=1 保留绘制缓冲，每帧 gl.readPixels 整幅缓冲算哈希。
// run_script 的函数体：page / assert / console 在作用域内。
const out = {};

// —— 干净开局 + 等物理落定 ——
await page.evaluate(() => {
  window.__rsr.restart();
});
await page.waitForTimeout(1200);
out.settle = await page.evaluate(async () => {
  const R = window.__rsr;
  const t0 = performance.now();
  while (R.physics.activeCount > 0 && performance.now() - t0 < 8000) {
    await new Promise((r) => setTimeout(r, 100));
  }
  return { waitedMs: Math.round(performance.now() - t0), active: R.physics.activeCount };
});

// —— ② ③ 材质断言（不占帧，纯读参数）——
out.materials = await page.evaluate(() => {
  const R = window.__rsr;
  const FILTER = { 1003: 'Nearest', 1004: 'NearestMipmapNearest', 1005: 'NearestMipmapLinear', 1006: 'Linear', 1007: 'LinearMipmapNearest', 1008: 'LinearMipmapLinear' };
  const name = (v) => FILTER[v] || String(v);
  const cover = R.records.cover.material.map;
  const back = R.records.back.material.map;
  const grad = R.records.body.material.gradientMap;
  const g = R.ghost.mesh;
  const gm = g.material;
  // 场景里所有半透明材质（预期：准星影子 + 玻璃门）
  const transparent = [];
  R.gfx.scene.traverse((o) => {
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) if (m.transparent) transparent.push({ object: o.name || o.type, opacity: +m.opacity.toFixed(3), depthWrite: m.depthWrite });
  });
  return {
    cover: {
      magFilter: name(cover.magFilter),
      minFilter: name(cover.minFilter),
      generateMipmaps: cover.generateMipmaps,
      anisotropy: cover.anisotropy,
      colorSpace: cover.colorSpace,
      size: [cover.image.width, cover.image.height],
    },
    back: { magFilter: name(back.magFilter), minFilter: name(back.minFilter), anisotropy: back.anisotropy },
    gradientMap: {
      steps: grad.image.width,
      values: Array.from(grad.image.data),
      minFilter: name(grad.minFilter),
      magFilter: name(grad.magFilter),
      generateMipmaps: grad.generateMipmaps,
      materialType: R.records.body.material.type,
    },
    ghost: {
      transparent: gm.transparent,
      opacity: gm.opacity,
      depthWrite: gm.depthWrite,
      renderOrder: g.renderOrder,
      castShadow: g.castShadow,
      receiveShadow: g.receiveShadow,
      visible: g.visible,
      hasEdges: !!g.children.length,
    },
    transparentInScene: transparent,
  };
});

// —— 装瞄准助手（与 verify-m3.js 同一套）——
await page.evaluate(() => {
  const R = window.__rsr;
  const EYE = 1.6;
  const inCollider = (x, z, pad) =>
    R.layout.colliders.some((c) => x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad);
  const inBounds = (x, z, pad) => {
    const b = R.layout.bounds;
    return x > b.minX + pad && x < b.maxX - pad && z > b.minZ + pad && z < b.maxZ - pad;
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
          return { d, ex: +ex.toFixed(2), ez: +ez.toFixed(2) };
        }
      }
      return null;
    },
    tap() {
      const c = document.getElementById('scene');
      const r = c.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      c.dispatchEvent(new MouseEvent('mousedown', { button: 0, clientX: x, clientY: y, bubbles: true }));
      window.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: x, clientY: y, bubbles: true }));
    },
  };
});

const measure = (frames) =>
  page.evaluate(async (n) => {
    const R = window.__rsr;
    const gl = R.gfx.renderer.getContext();
    const W = gl.drawingBufferWidth;
    const H = gl.drawingBufferHeight;
    const buf = new Uint8Array(W * H * 4);
    const hash = () => {
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      let h = 2166136261;
      for (let i = 0; i < buf.length; i++) {
        h ^= buf[i];
        h = Math.imul(h, 16777619);
      }
      return h >>> 0;
    };
    const hashes = [];
    for (let i = 0; i < n; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      hashes.push(hash());
    }
    let diff = 0;
    for (let i = 1; i < hashes.length; i++) if (hashes[i] !== hashes[i - 1]) diff++;
    return { W, H, frames: hashes.length, diffFrames: diff, distinct: new Set(hashes).size, active: R.physics.activeCount };
  }, frames);

const ghostState = () =>
  page.evaluate(() => {
    const R = window.__rsr;
    const t = R.aim.target;
    const m = R.ghost.mesh;
    return {
      aim: { kind: t.kind, slot: t.slot, index: t.index, area: t.area, dist: t.dist === undefined ? null : +t.dist.toFixed(2) },
      ghostVisible: m.visible,
      ghostColor: m.material.color.getHexString(),
      handTop: R.hand.top(),
      hand: R.hand.size(),
      active: R.physics.activeCount,
    };
  });

// —— 捡一张到手里 ——
out.pick = await page.evaluate(() => {
  const R = window.__rsr;
  for (let r = 0; r < 3200; r++) {
    if (R.state[r] === 0 && R.shelf.isEmpty(r) && R.actions.pickGround(r)) return { r, album: R.catalog.recordToAlbum[r] };
  }
  return null;
});
await page.waitForTimeout(900);

// —— ① 绿影子：准星对着这张唱片自己的槽位 ——
out.greenAim = await page.evaluate((r) => window.__t.aimSlot(r), out.pick.r);
await page.waitForTimeout(200);
out.green = await ghostState();
out.greenFrames = await measure(120);

// —— ① 红影子：准星对着另一张专辑的空槽位 ——
out.wrongSlot = await page.evaluate((r) => {
  const R = window.__rsr;
  const A = R.catalog.recordToAlbum[r];
  for (let s = 0; s < 3200; s++) {
    if (s !== r && R.shelf.isEmpty(s) && R.catalog.recordToAlbum[s] !== A) return s;
  }
  return -1;
}, out.pick.r);
out.redAim = await page.evaluate((s) => window.__t.aimSlot(s), out.wrongSlot);
await page.waitForTimeout(200);
out.red = await ghostState();
out.redFrames = await measure(120);

// —— ① 影子 + 提示① + 提示② 同时亮（最坏画面）——
out.hints = await page.evaluate(() => {
  const R = window.__rsr;
  R.skills.level.hint = 9;
  return { h1: R.skills.castHint1(), h2: R.skills.castHint2() };
});
await page.waitForTimeout(700);
out.worst = await ghostState();
out.worstFrames = await measure(60);
out.worstHighlight = await page.evaluate(() => {
  const R = window.__rsr;
  return { boxes: R.highlight.boxes.count, boxesVisible: R.highlight.boxes.visible, planeVisible: R.highlight.plane.visible, numVisible: R.highlight.num.visible };
});

// —— ④a 非槽位区域（抬头看天花板）不显示影子 ——
out.nonSlot = await page.evaluate(() => {
  const R = window.__rsr;
  R.player.setPose(0, 0, 0, 1.2); // 站在店中间抬头
  return null;
});
await page.waitForTimeout(250);
out.nonSlotState = await ghostState();

// —— ④b 已占用槽位不显示影子：先把手里这张放进它自己的槽位，再捡一张来瞄它 ——
await page.evaluate((r) => window.__t.aimSlot(r), out.pick.r);
await page.waitForTimeout(200);
await page.evaluate(() => window.__t.tap());
await page.waitForTimeout(700);
out.placed = await page.evaluate((r) => {
  const R = window.__rsr;
  return { state: R.state[r], ok: R.shelf.stats.ok, bad: R.shelf.stats.bad, hand: R.hand.size(), slotEmpty: R.shelf.isEmpty(r) };
}, out.pick.r);
out.pick2 = await page.evaluate(() => {
  const R = window.__rsr;
  for (let r = 0; r < 3200; r++) {
    if (R.state[r] === 0 && R.shelf.isEmpty(r) && R.actions.pickGround(r)) return { r };
  }
  return null;
});
await page.waitForTimeout(900);
out.occupiedAim = await page.evaluate((r) => window.__t.aimSlot(r), out.pick.r);
await page.waitForTimeout(200);
out.occupiedState = await ghostState();
// 同一张手牌对回自己的槽位：影子应重新出现（证明上一条是「槽位被占」而不是「手牌没了」）
out.selfAim2 = await page.evaluate((r) => window.__t.aimSlot(r), out.pick2.r);
await page.waitForTimeout(200);
out.selfState2 = await ghostState();

out.debug = await page.evaluate(() => document.getElementById('debug').textContent);
return out;
