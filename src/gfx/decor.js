// 装饰与绿植（M8）：把 data/decor.js 的摆放表变成 4 个网格，共 4 次 draw call。
//   decor          落地 / 台面的道具 + 它们的枝叶（卡通光照、投影）
//   decor-outline  实体道具的墨色描边（挂在 decor 下；画质「低」时整体隐藏）
//   decor-ceiling  天花板上的东西（吊篮、和纸吊灯、纸灯笼、吊扇；不投影——灯自己发光，不该在地上留影子）
//   decor-art      贴图面片（海报 / 黑板 / 暖帘 / 门垫 / 招牌）+ 发光体（无光照，纸罩靠顶点色渐变）
//
// 花盆 / 提灯 / 灯罩 / 招财猫来自 sculta（decor-geometry.js），叶片是程序化几何（plants.js），
// 其余道具是程序化长方体 / 圆柱。颜色一律走顶点色，整批共用一个材质。

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COLORS, ROOM } from '../config.js';
import * as D from '../data/decor.js';
import { DECOR_PARTS } from './decor-geometry.js';
import { MeshBuilder, quadGeometry, basisMatrix, tintByHeight } from './mesh-builder.js';
import { addLargePlant, addSmallPlant, addFernPlant, LEAF } from './plants.js';
import { createDecorAtlas, ART_RECT, artUV, norenUV } from './decor-art.js';
import { toonMaterial, outlineGeometry, GRADIENT_STEPS } from './toon.js';
import { ensureLeaf } from './door-swing.js';
import { LIGHT } from './renderer.js';

const HX = ROOM.x / 2;
const HZ = ROOM.z / 2;
const C = (hex) => new THREE.Color(hex);

/** 四面墙：right = 看的人眼里的「右」，normal = 朝店里；at(a, y, off) = 沿墙坐标 a、高 y、离墙面 off */
const WALL = {
  back: { right: [1, 0, 0], normal: [0, 0, 1], at: (a, y, off) => [a, y, -HZ + off] },
  front: { right: [-1, 0, 0], normal: [0, 0, -1], at: (a, y, off) => [a, y, HZ - off] },
  left: { right: [0, 0, -1], normal: [1, 0, 0], at: (a, y, off) => [-HX + off, y, a] },
  right: { right: [0, 0, 1], normal: [-1, 0, 0], at: (a, y, off) => [HX - off, y, a] },
};
const UP = [0, 1, 0];

const POT_COLORS = { fig: 0xe9dfce, rubber: 0x7a9b6a, palm: 0x3b5b8c, monstera: 0xd9534a };
const SMALL_POT_COLORS = [0xe9dfce, 0xd9534a, 0x3b5b8c, 0x7a9b6a, 0xe9dfce, 0x3b5b8c, 0xd9534a, 0xe9dfce];
const COL = {
  ceramic: C(0xe9dfce),
  wood: C(COLORS.wood),
  woodDark: C(COLORS.woodDark),
  woodLight: C(COLORS.woodLight),
  ink: C(COLORS.ink),
  cream: C(COLORS.cream),
  vermilion: C(COLORS.vermilion),
  indigo: C(COLORS.indigo),
  matcha: C(COLORS.matcha),
  gold: C(0xe0b040),
  tatami: C(0x9bb07a),
  cardboard: C(0xc9a36b),
  tape: C(0xefe6d2),
  neko: C(0xf5f0e6),
  glowLow: C(0xf7d58a),
  glowHigh: C(0xffe9b4),
};

export function buildDecor(gfx, catalog) {
  const atlas = createDecorAtlas(catalog, D.POSTERS.length);
  const solid = new MeshBuilder(); // 落地 / 台面的实体道具（带描边）
  const soft = new MeshBuilder(); // 它们的枝叶与土面（不描边）
  const ceilSolid = new MeshBuilder(); // 天花板上的实体（带描边）
  const ceilSoft = new MeshBuilder(); // 天花板上的枝叶（不描边）
  const art = new MeshBuilder({ uv: true }); // 贴图面片 + 发光体

  const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cyl = (r, h, segs = 20) => new THREE.CylinderGeometry(r, r, h, segs);
  const wallMatrix = (wall, a, y, off) => {
    const w = WALL[wall];
    return basisMatrix(w.right, UP, w.normal, w.at(a, y, off));
  };
  /** 贴图面片：本地 XY 平面、朝 +Z，按矩阵摆好 */
  const quad = (w, h, uvRect, matrix) => art.add(quadGeometry(w, h, uvRect), matrix, null);
  /** 土面：一片朝上的圆盘 */
  const soil = (b, x, y, z, r) => b.add(new THREE.CircleGeometry(r, 16).rotateX(-Math.PI / 2), T(x, y, z), LEAF.soil);

  // ───────────── 绿植 22 盆 ─────────────
  D.LARGE_PLANTS.forEach((p) => {
    const pot = DECOR_PARTS[D.POT.large.part];
    solid.add(pot.geometry, T(p.x, 0, p.z), C(POT_COLORS[p.species] ?? 0xe9dfce));
    solid.add(DECOR_PARTS[D.POT.large.saucer].geometry, T(p.x, 0, p.z), COL.woodDark);
    soil(soft, p.x, D.POT.large.soilY + 0.002, p.z, 0.232);
    addLargePlant(soft, { species: p.species, x: p.x, y: D.POT.large.soilY, z: p.z, yaw: p.yaw, seed: p.seed });
  });
  D.SMALL_PLANTS.forEach((p, i) => {
    solid.add(DECOR_PARTS[D.POT.small.part].geometry, T(p.x, p.baseY, p.z), C(SMALL_POT_COLORS[i % SMALL_POT_COLORS.length]));
    soil(soft, p.x, p.baseY + D.POT.small.soilY + 0.002, p.z, 0.118);
    addSmallPlant(soft, { species: p.species, x: p.x, y: p.baseY + D.POT.small.soilY, z: p.z, yaw: p.yaw, seed: p.seed });
  });
  D.HANGING_PLANTS.forEach((p) => {
    const y0 = D.SIZE.basketBottom;
    ceilSolid.add(DECOR_PARTS[D.POT.basket.part].geometry, T(p.x, y0, p.z), COL.woodDark);
    soil(ceilSoft, p.x, y0 + D.POT.basket.soilY + 0.002, p.z, 0.146);
    addFernPlant(ceilSoft, { x: p.x, y: y0 + D.POT.basket.soilY, z: p.z, seed: p.seed });
    // 三根吊绳：从篮沿收拢到梁底
    for (let k = 0; k < 3; k++) {
      const ang = (k / 3) * Math.PI * 2 + 0.5;
      const a = new THREE.Vector3(p.x + Math.cos(ang) * 0.16, y0 + D.POT.basket.h, p.z + Math.sin(ang) * 0.16);
      const b = new THREE.Vector3(p.x + Math.cos(ang) * 0.04, D.SIZE.beamBottom, p.z + Math.sin(ang) * 0.04);
      ceilSolid.add(new THREE.CylinderGeometry(0.006, 0.006, a.distanceTo(b), 5).applyMatrix4(alignY(a, b)), null, COL.ink);
    }
  });

  // ───────────── 提灯（落地 2 + 天花板 6） ─────────────
  const lanternPaper = tintByHeight(DECOR_PARTS.lantern_paper.geometry, 0.06, 0.76, COL.glowLow, COL.glowHigh);
  for (const l of D.LANTERNS) {
    const m = T(l.x, 0, l.z);
    solid.add(DECOR_PARTS.lantern_foot.geometry, m, COL.woodDark);
    solid.add(DECOR_PARTS.lantern_cap.geometry, m, COL.woodDark);
    art.add(lanternPaper, m, null, { uvPoint: atlas.whiteUV });
  }
  const chochinPaper = tintByHeight(DECOR_PARTS.chochin_paper.geometry, -0.15, 0.15, COL.glowLow, COL.glowHigh);
  for (const c of D.CHOCHIN) {
    const m = T(c.x, D.SIZE.chochinCenter, c.z);
    art.add(chochinPaper, m, null, { uvPoint: atlas.whiteUV });
    ceilSolid.add(DECOR_PARTS.chochin_cap_top.geometry, m, COL.ink);
    ceilSolid.add(DECOR_PARTS.chochin_cap_bottom.geometry, m, COL.ink);
    const top = D.SIZE.chochinCenter + D.SIZE.chochin.half;
    ceilSolid.add(cyl(0.006, ROOM.h - top, 5), T(c.x, (ROOM.h + top) / 2, c.z), COL.ink);
  }

  // ───────────── 和纸吊灯 6 盏 ─────────────
  const shade = tintByHeight(DECOR_PARTS.pendant_shade.geometry, 0, 0.19, COL.glowHigh, COL.glowLow);
  for (const p of D.PENDANTS) {
    art.add(shade, T(p.x, D.SIZE.pendantBottom, p.z), null, { uvPoint: atlas.whiteUV });
    const top = D.SIZE.pendantBottom + D.SIZE.pendant.h;
    ceilSolid.add(cyl(0.05, 0.03, 12), T(p.x, top + 0.015, p.z), COL.woodDark);
    ceilSolid.add(cyl(0.006, D.SIZE.beamBottom - top - 0.03, 5), T(p.x, (D.SIZE.beamBottom + top + 0.03) / 2, p.z), COL.ink);
  }

  // ───────────── 吊扇 3 台（静止） ─────────────
  for (const f of D.FANS) {
    const y = D.SIZE.fan.y;
    ceilSolid.add(cyl(D.SIZE.fan.hubR, D.SIZE.fan.hubH, 16), T(f.x, y, f.z), COL.woodDark);
    ceilSolid.add(cyl(0.02, D.SIZE.beamBottom - y, 6), T(f.x, (D.SIZE.beamBottom + y) / 2, f.z), COL.ink);
    for (let k = 0; k < 4; k++) {
      const g = box(0.6, 0.02, 0.14).translate(0.4, 0, 0).rotateY((k / 4) * Math.PI * 2 + 0.4);
      ceilSolid.add(g, T(f.x, y - 0.01, f.z), COL.wood);
    }
  }

  // ───────────── 招财猫 2 只 ─────────────
  for (const n of D.NEKO) {
    const m = new THREE.Matrix4().makeRotationY(n.yaw).setPosition(n.x, n.y, n.z);
    solid.add(DECOR_PARTS.neko_cat.geometry, m, COL.neko);
    solid.add(DECOR_PARTS.neko_collar.geometry, m, COL.vermilion);
    solid.add(DECOR_PARTS.neko_coin.geometry, m, COL.gold);
  }
  // 招财猫的小木凳
  {
    const n = D.NEKO[1];
    solid.add(cyl(D.SIZE.stool.r, D.SIZE.stool.h - 0.02, 20), T(n.x, (D.SIZE.stool.h - 0.02) / 2, n.z), COL.wood);
    solid.add(cyl(D.SIZE.stool.r + 0.01, 0.02, 20), T(n.x, D.SIZE.stool.h - 0.01, n.z), COL.woodDark);
  }

  // ───────────── 试听台 2 台 ─────────────
  const st = D.SIZE.station;
  D.STATIONS.forEach((s, i) => {
    const x = s.x;
    const z = s.z;
    solid.add(box(st.w, st.h - 0.04, st.d), T(x, (st.h - 0.04) / 2, z), COL.wood);
    solid.add(box(st.w + 0.04, 0.04, st.d + 0.04), T(x, st.h - 0.02, z), COL.woodDark);
    // 台面上的小唱盘 + 一张唱片
    solid.add(cyl(0.12, 0.02, 20), T(x - 0.15, st.h + 0.01, z - 0.3), COL.ink);
    solid.add(cyl(0.11, 0.005, 20), T(x - 0.15, st.h + 0.0225, z - 0.3), i === 0 ? COL.vermilion : COL.indigo);
    // 耳机：两只耳罩 + 一段头梁，平放在台面上
    solid.add(new THREE.TorusGeometry(0.08, 0.012, 6, 12, Math.PI).rotateX(-Math.PI / 2), T(x - 0.2, st.h + 0.012, z - 0.05), COL.ink);
    solid.add(cyl(0.045, 0.035, 12), T(x - 0.2, st.h + 0.0175, z - 0.13), COL.ink);
    solid.add(cyl(0.045, 0.035, 12), T(x - 0.2, st.h + 0.0175, z + 0.03), COL.ink);
    // 试听台的文字招牌已按用户要求去掉（v0.8.0）
  });

  // ───────────── 榻榻米休息角 ─────────────
  {
    const t = D.SIZE.tatami;
    const tb = D.SIZE.table;
    const cx = (t.x0 + t.x1) / 2;
    const cz = (t.z0 + t.z1) / 2;
    const w = t.x1 - t.x0;
    const d = t.z1 - t.z0;
    solid.add(box(w, t.h - 0.03, d), T(cx, (t.h - 0.03) / 2, cz), COL.woodDark); // 木框
    solid.add(box(w - 0.12, 0.03, d - 0.12), T(cx, t.h - 0.015, cz), COL.tatami); // 席面
    // 矮桌
    solid.add(box(tb.w, tb.h - 0.05, tb.d), T(tb.x, t.h + (tb.h - 0.05) / 2, tb.z), COL.wood);
    solid.add(box(tb.w + 0.06, 0.05, tb.d + 0.06), T(tb.x, t.h + tb.h - 0.025, tb.z), COL.woodDark);
    // 坐垫
    D.CUSHIONS.forEach((z, i) => solid.add(box(D.SIZE.cushion, D.SIZE.cushionH, D.SIZE.cushion), T(tb.x, t.h + D.SIZE.cushionH / 2, z), i === 0 ? COL.vermilion : COL.indigo));
    // 茶具：茶壶 + 两只茶杯
    const tea = D.TEA;
    const tx = tb.x + tea.x;
    const ty = t.h + tb.h;
    solid.add(new THREE.SphereGeometry(0.065, 14, 10).scale(1, 0.85, 1), T(tx - 0.07, ty + 0.055, tb.z), COL.indigo);
    solid.add(cyl(0.02, 0.02, 12), T(tx - 0.07, ty + 0.115, tb.z), COL.woodDark);
    solid.add(cyl(0.03, 0.05, 12), T(tx + 0.07, ty + 0.025, tb.z - 0.06), COL.ceramic);
    solid.add(cyl(0.03, 0.05, 12), T(tx + 0.07, ty + 0.025, tb.z + 0.06), COL.ceramic);
  }

  // ───────────── 纸箱 5 只 ─────────────
  for (const c of D.CRATES) {
    const m = new THREE.Matrix4().makeRotationY(c.yaw).setPosition(c.x, c.y, c.z);
    const cr = D.SIZE.crate;
    solid.add(box(cr.w, cr.h, cr.d), m.clone().multiply(T(0, cr.h / 2, 0)), COL.cardboard);
    solid.add(box(0.07, 0.004, cr.d + 0.002), m.clone().multiply(T(0, cr.h + 0.002, 0)), COL.tape);
  }

  // ───────────── 梯子 ─────────────
  {
    const ld = D.SIZE.ladder;
    const lean = new THREE.Matrix4().makeRotationX(-ld.lean);
    const base = new THREE.Matrix4().makeTranslation(ld.x, 0.006, ld.zBase).multiply(lean); // 抬 6 mm：斜放时梯脚的下棱会探到地面以下
    for (const sx of [-1, 1]) solid.add(box(0.045, ld.h, 0.045), base.clone().multiply(T((sx * ld.w) / 2, ld.h / 2, 0)), COL.woodLight);
    for (let k = 0; k < 6; k++) solid.add(box(ld.w, 0.03, 0.03), base.clone().multiply(T(0, 0.25 + k * 0.33, 0)), COL.woodLight);
  }

  // ───────────── 购物篮 2 只 ─────────────
  for (const s of D.SHOPPING) {
    const sp = D.SIZE.shopping;
    const m = T(s.x, s.y, s.z);
    const add = (g, x, y, z, color) => solid.add(g, m.clone().multiply(T(x, y, z)), color);
    add(box(sp.w, 0.02, sp.d), 0, 0.01, 0, COL.vermilion);
    add(box(sp.w, sp.h, 0.012), 0, sp.h / 2, sp.d / 2 - 0.006, COL.vermilion);
    add(box(sp.w, sp.h, 0.012), 0, sp.h / 2, -sp.d / 2 + 0.006, COL.vermilion);
    add(box(0.012, sp.h, sp.d), sp.w / 2 - 0.006, sp.h / 2, 0, COL.vermilion);
    add(box(0.012, sp.h, sp.d), -sp.w / 2 + 0.006, sp.h / 2, 0, COL.vermilion);
    add(box(sp.w + 0.02, 0.016, 0.03), 0, sp.h + 0.008, 0, COL.ink); // 提手
  }

  // ───────────── 黑板 POP 3 块 ─────────────
  D.BLACKBOARDS.forEach((b, i) => {
    const uvRect = atlas.uv(ART_RECT.board(i));
    if (b.kind === 'wall') {
      const wb = D.SIZE.wallBoard;
      const m = wallMatrix('front', b.x, b.y, 0.015);
      solid.add(box(wb.w + 0.06, wb.h + 0.06, 0.03), m, COL.woodDark);
      quad(wb.w, wb.h, uvRect, wallMatrix('front', b.x, b.y, 0.032));
      return;
    }
    // 立式 A 字板：两块板在顶端相交，底脚前后各 0.2 m（与碰撞体一致）
    const bb = D.SIZE.blackboard;
    const L = Math.hypot(bb.h, 0.2); // 板长：从地面 (0, 0, ±0.2) 到顶端 (0, bb.h, 0)
    const th = Math.atan2(0.2, bb.h);
    const place = new THREE.Matrix4().makeRotationY(b.yaw).setPosition(b.x, 0, b.z);
    for (const side of [1, -1]) {
      const panel = place.clone().multiply(T(0, bb.h / 2, side * 0.1)).multiply(new THREE.Matrix4().makeRotationX(-side * th));
      solid.add(box(bb.w, L - 0.006, 0.02), panel, COL.woodDark); // 短 6 mm：斜放时板脚的下棱不探到地面以下
      const face = panel.clone().multiply(T(0, 0, side * 0.011));
      if (side === 1) quad(bb.w - 0.08, L - 0.16, uvRect, face);
      else quad(bb.w - 0.08, L - 0.16, uvRect, face.multiply(new THREE.Matrix4().makeRotationY(Math.PI)));
    }
  });

  // ───────────── 像素海报 18 张 ─────────────
  D.POSTERS.forEach((p, i) => {
    const ps = D.SIZE.poster;
    solid.add(box(ps.w + 0.04, ps.h + 0.04, 0.02), wallMatrix(p.wall, p.a, ps.y, 0.011), COL.wood);
    quad(ps.w, ps.h, atlas.uv(ART_RECT.poster(i)), wallMatrix(p.wall, p.a, ps.y, 0.022));
  });

  // ───────────── 暖帘 + 门垫 ─────────────
  {
    const nr = D.SIZE.noren;
    const total = ROOM.door.w;
    const pw = (total - nr.gap * (nr.panels - 1)) / nr.panels;
    const x0 = ROOM.door.cx - total / 2;
    for (let k = 0; k < nr.panels; k++) {
      const cx = x0 + pw / 2 + k * (pw + nr.gap);
      quad(pw, nr.y1 - nr.y0, norenUV(k, nr.panels), basisMatrix([-1, 0, 0], UP, [0, 0, -1], [cx, (nr.y0 + nr.y1) / 2, nr.z]));
    }
    solid.add(box(total, 0.03, 0.03), T(ROOM.door.cx, nr.y1 + 0.015, nr.z), COL.woodDark); // 挂杆
    const dm = D.SIZE.doorMat;
    quad(dm.x1 - dm.x0, dm.z1 - dm.z0, atlas.uv(ART_RECT.mat), basisMatrix([-1, 0, 0], [0, 0, 1], [0, 1, 0], [(dm.x0 + dm.x1) / 2, 0.006, (dm.z0 + dm.z1) / 2]));
  }

  // 收银台的文字招牌已按用户要求去掉（v0.8.0）

  // ───────────── 网格 ─────────────
  const outlineSrc = new MeshBuilder().append(solid).append(ceilSolid).build();
  const mainGeo = new MeshBuilder().append(solid).append(soft).build();
  const ceilGeo = new MeshBuilder().append(ceilSolid).append(ceilSoft).build();
  ceilGeo.computeBoundingBox();
  const ceilBox = ceilGeo.boundingBox;

  const toon = toonMaterial(0xffffff, { vertexColors: true });
  const main = new THREE.Mesh(mainGeo, toon);
  main.name = 'decor';
  main.castShadow = true;
  main.receiveShadow = true;

  // 描边：装饰的墨色描边并进房间里已有的描边网格（room-outline），省 1 次 draw call。
  // 画质「低」时那个网格会被 setQuality 整体隐藏，装饰的描边也跟着一起消失。
  const decorOutline = outlineGeometry(outlineSrc, 0.004);
  ensureLeaf([decorOutline]); // v0.9.0：房间描边带门扇标记 aLeaf，属性一致才能合并（装饰顶点全是 0 = 不动）
  let host = null;
  gfx.scene.traverse((o) => {
    if (o.name === 'room-outline') host = o;
  });
  if (host) {
    const merged = mergeGeometries([host.geometry, decorOutline]);
    if (!merged) throw new Error('合并描边几何失败');
    host.geometry.dispose();
    host.geometry = merged;
  } else {
    // 兜底：房间里找不到描边网格时，自己挂一个（正常构建顺序下不会走到这里）
    const om = new THREE.Mesh(decorOutline, new THREE.MeshBasicMaterial({ color: COLORS.ink, side: THREE.BackSide }));
    om.name = 'decor-outline';
    main.add(om);
    host = om;
  }

  // 天花板上的东西（吊篮、灯、吊扇）不接收阴影，光照只有「半球光 + 主光 × 色阶档」这一份，
  // 所以把光照直接烘进顶点色、并进无光照的贴图网格里：省 1 次 draw call，样子与实时算的一致。
  const artGeo = mergeGeometries([art.build(), bakeToon(ceilGeo, atlas.whiteUV)]);
  if (!artGeo) throw new Error('合并贴图网格失败');
  const artMesh = new THREE.Mesh(artGeo, new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true }));
  artMesh.name = 'decor-art';

  gfx.scene.add(main, artMesh);

  return {
    meshes: { main, art: artMesh, outlineHost: host },
    atlas,
    stats: {
      solidTris: solid.triangleCount + ceilSolid.triangleCount,
      leafTris: soft.triangleCount + ceilSoft.triangleCount,
      artTris: art.triangleCount,
      ceilingTris: ceilGeo.index.count / 3,
      outlineTris: decorOutline.attributes.position.count / 3,
      // 天花板那部分的包围盒（并进贴图网格后没法从网格上单独量，验收脚本读这个）
      ceilingBox: { min: [ceilBox.min.x, ceilBox.min.y, ceilBox.min.z], max: [ceilBox.max.x, ceilBox.max.y, ceilBox.max.z] },
    },
  };
}

// ───────────── 卡通光照烘焙（与 MeshToonMaterial 的算法逐项对齐） ─────────────
const SUN_DIR = new THREE.Vector3(LIGHT.sunPos[0], LIGHT.sunPos[1], LIGHT.sunPos[2]).normalize();
const SUN = new THREE.Color(LIGHT.sun).multiplyScalar(LIGHT.sunIntensity / Math.PI); // BRDF_Lambert = 反照率 / π
const SKY = new THREE.Color(LIGHT.sky).multiplyScalar(LIGHT.hemi / Math.PI);
const GROUND = new THREE.Color(LIGHT.ground).multiplyScalar(LIGHT.hemi / Math.PI);

/**
 * 把「半球光 + 主光 × 色阶档」烘进顶点色，返回带 UV 的新几何体（UV 统一指向贴图里的纯白块）。
 * 只用于不接收阴影的东西；接收阴影的道具仍然走实时材质。
 */
function bakeToon(src, whiteUV) {
  const nor = src.attributes.normal;
  const col = src.attributes.color;
  const out = new Float32Array(col.count * 3);
  const uv = new Float32Array(col.count * 2);
  const bands = GRADIENT_STEPS.length;
  for (let i = 0; i < col.count; i++) {
    const nx = nor.getX(i);
    const ny = nor.getY(i);
    const nz = nor.getZ(i);
    const ndl = nx * SUN_DIR.x + ny * SUN_DIR.y + nz * SUN_DIR.z;
    const band = GRADIENT_STEPS[Math.min(bands - 1, Math.max(0, Math.floor((ndl * 0.5 + 0.5) * bands)))];
    const k = 0.5 * ny + 0.5; // 半球光：朝上取天空色、朝下取地面色
    out[i * 3] = col.getX(i) * (GROUND.r + (SKY.r - GROUND.r) * k + SUN.r * band);
    out[i * 3 + 1] = col.getY(i) * (GROUND.g + (SKY.g - GROUND.g) * k + SUN.g * band);
    out[i * 3 + 2] = col.getZ(i) * (GROUND.b + (SKY.b - GROUND.b) * k + SUN.b * band);
    uv[i * 2] = whiteUV[0];
    uv[i * 2 + 1] = whiteUV[1];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', src.attributes.position);
  g.setAttribute('normal', src.attributes.normal);
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(src.index);
  return g;
}

/** 让一段圆柱（本地沿 +Y）从 a 指向 b */
function alignY(a, b) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  return new THREE.Matrix4().compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
}
