// M8 装饰与观感：场景数据核对（run_script 的函数体，顶层 return）。
// 用法：node --check 包装后由内置浏览器执行；先刷新页面再跑。
const out = await page.evaluate(async () => {
  const R = window.__rsr;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const res = { checks: {}, problems: [] };
  const ck = (name, cond, detail) => {
    res.checks[name] = { ok: !!cond, detail };
    if (!cond) res.problems.push(name + '：' + detail);
  };
  const scene = R.gfx.scene;
  const byName = (n) => {
    let hit = null;
    scene.traverse((o) => {
      if (o.name === n) hit = o;
    });
    return hit;
  };

  // ── 平时状态：从入口看全景（装饰全部入镜） ──
  R.restart();
  R.player.setPose(7.5, 6.9, Math.atan2(7.5, 6.9), -0.1);
  await wait(500);
  res.normal = { calls: R.stats.calls, triangles: R.stats.triangles, fps: +R.stats.fps.toFixed(1), buildMs: R.stats.buildMs };
  ck('平时 draw call ≤ 30', R.stats.calls <= 30, `${R.stats.calls}`);
  ck('三角形 ≤ 40 万', R.stats.triangles <= 400000, `${R.stats.triangles}`);

  const main = byName('decor');
  const art = byName('decor-art');
  const outline = byName('room-outline'); // 装饰的描边并进了房间的描边网格
  ck('两个装饰网格 + 描边宿主都在', !!(main && art && outline), [main, art, outline].map((m) => (m ? m.name : '缺')).join(','));
  if (!main || !art || !outline) return res;

  // 装饰的描边三角形已经并进 room-outline（省 1 次 draw call）
  const outlineTris = R.decor.stats.outlineTris;
  const hostTris = outline.geometry.attributes.position.count / 3;
  ck('装饰描边并进房间描边网格', hostTris > outlineTris, `宿主 ${hostTris} 三角形 ≥ 装饰描边 ${outlineTris} 三角形`);

  const bbox = (m) => {
    m.geometry.computeBoundingBox();
    const b = m.geometry.boundingBox;
    return { min: [b.min.x, b.min.y, b.min.z].map((v) => +v.toFixed(3)), max: [b.max.x, b.max.y, b.max.z].map((v) => +v.toFixed(3)) };
  };
  const bbMain = bbox(main);
  const bbArt = bbox(art);
  const cb = R.decor.stats.ceilingBox; // 天花板那部分（并进贴图网格后没法单独量，装饰自己报的包围盒）
  const bbCeil = { min: cb.min.map((v) => +v.toFixed(3)), max: cb.max.map((v) => +v.toFixed(3)) };
  res.bbox = { main: bbMain, art: bbArt, ceiling: bbCeil };

  // 天花板装饰必须整体高于演示巡航高度 + 唱片外接半径
  const need = 2.8 + Math.hypot(0.142 / 2, 0.125 / 2, 0.01 / 2);
  ck('天花板装饰最低点高于演示巡航高度', bbCeil.min[1] > need, `最低 ${bbCeil.min[1]} m，需要 > ${need.toFixed(3)} m`);
  // 落地装饰不能低于地面、不能探出墙外（叶片太大会穿墙）
  ck('落地装饰不低于地面', bbMain.min[1] >= -0.001, `最低 ${bbMain.min[1]} m`);
  ck(
    '落地装饰不探出墙外',
    bbMain.min[0] >= -12.0 && bbMain.max[0] <= 12.0 && bbMain.min[2] >= -8.0 && bbMain.max[2] <= 8.0,
    `x ${bbMain.min[0]}..${bbMain.max[0]}（墙 ±12）  z ${bbMain.min[2]}..${bbMain.max[2]}（墙 ±8）`,
  );
  ck('天花板装饰不探出墙外', bbCeil.min[0] >= -12.0 && bbCeil.max[0] <= 12.0 && bbCeil.min[2] >= -8.0 && bbCeil.max[2] <= 8.0, `x ${bbCeil.min[0]}..${bbCeil.max[0]}  z ${bbCeil.min[2]}..${bbCeil.max[2]}`);

  // 海报：贴图网格里 2.7–3.5 m 那一段应该有 18 张海报的顶点（每张 4 个）
  let posterVerts = 0;
  {
    const p = art.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 2.7 && p.getY(i) < 3.5) posterVerts++;
  }
  ck('18 张海报贴在墙架顶板之上', posterVerts >= 18 * 4, `2.7–3.5 m 之间的贴图顶点 ${posterVerts} 个（≥ ${18 * 4}）`);

  const tri = (m) => (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
  res.triangles = { decor: tri(main), art: tri(art), outlineHost: tri(outline), ceiling: R.decor.stats.ceilingTris };

  // 贴图图集：18 张海报 + 3 块黑板 + 暖帘 + 门垫 + 2 块招牌都在同一张 1024² 画布上
  const atlas = R.decor.atlas.canvas;
  ck('图集是 1024×1024', atlas.width === 1024 && atlas.height === 1024, `${atlas.width}×${atlas.height}`);

  // 碰撞体数量（装饰加进来之后）
  res.colliders = R.layout.colliders.length;
  res.decorColliders = R.layout.colliders.filter((c) => c.decor).length;
  ck('装饰碰撞体已进 layout.colliders', res.decorColliders >= 60, `${res.decorColliders} 个`);

  // 画质档切换：描边网格跟着隐藏 / 显示（装饰的描边并在里面）
  R.applyQuality('low', false);
  const lowHidden = outline.visible === false;
  const lowCalls = R.stats.calls;
  R.applyQuality('high', false);
  const highShown = outline.visible === true;
  ck('画质「低」隐藏描边、「高」恢复', lowHidden && highShown, `低=${lowHidden} 高=${highShown}`);
  res.low = { calls: lowCalls };

  // ── 最坏情况：提示① + 提示② + 槽位影子同时亮，仍从入口看全景 ──
  R.skills.level.hint = 9;
  let picked = -1;
  for (let r = 0; r < 3200 && picked < 0; r++) if (R.state[r] === 0 && R.actions.pickGround(r)) picked = r;
  await wait(800);
  const h1 = R.skills.castHint1();
  const h2 = R.skills.castHint2();
  await wait(400);
  R.player.setPose(7.5, 6.9, Math.atan2(7.5, 6.9), -0.1);
  R.setPause(true); // 暂停后主循环不再改影子 / 高亮，量到的就是三者同时亮的那一帧
  R.ghost.show(R.layout.slotPoses.subarray(0, 7), true);
  await wait(600);
  res.worst = { picked, h1, h2, calls: R.stats.calls, triangles: R.stats.triangles };
  res.worst.visible = { ghost: R.ghost.mesh.visible, boxes: R.highlight.boxes.visible, plane: R.highlight.plane.visible, num: R.highlight.num.visible };
  R.setPause(false);
  return res;
});
return out;
