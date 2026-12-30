// 房间：地面 / 天花板 / 四面墙 / 护墙板 / 梁 / 玻璃门 / 收银台，以及 8 个货架面（墙架 4 个 + 中岛 2 个双面）。
// 货架全部用程序化长方体按 config 的尺寸拼装，和槽位换算严格一致；同材质的合并成一个网格。
// 收银台、玻璃门框、拉手、门牌也都并进已有的网格里，不额外占 draw call。

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROOM, SLOT, SHELF, DISPLAY, COLORS, COUNTER, DOOR } from '../config.js';
import { facePoint, tagRect, displayRects } from '../data/layout.js';
import { toonMaterial, boxGeometry, outlineGeometry } from './toon.js';
import { makeFloorTexture, makeWoodTexture } from './textures.js';
import { buildOutside, buildDoorGlass } from './outside.js';
import { patchDoorSwing, tagLeaf, ensureLeaf } from './door-swing.js';

const UV = 1 / 0.6; // 木纹每 0.6 m 重复一次
const WAINSCOT = 0.9; // 护墙板高度（与墙架地柜同高）

// ── 面片拼装：把很多个矩形面片攒成一个几何体 ──
// leaf：门扇标记（v0.9.0）。门上的面片（「营业中」挂牌）要跟着门扇一起转，所以每个面片都带一个标记。
function quadBuilder() {
  return { pos: [], nor: [], uv: [], idx: [], leaf: [] };
}

/** 在货架面的 (u, v) 处、朝外 d 处放一个 w×h 的面片；uv = [u0, v0, u1, v1]（左下、右上） */
function pushQuad(q, face, u, v, w, h, d, uv, leaf = 0) {
  const base = q.pos.length / 3;
  const corners = [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ];
  for (const [du, dv] of corners) {
    const p = facePoint(face, u + du, v + dv, d);
    q.pos.push(p[0], p[1], p[2]);
    q.nor.push(face.n[0], 0, face.n[2]);
    q.leaf.push(leaf);
  }
  q.uv.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]);
  q.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function quadGeometry(q) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(q.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(q.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(q.uv, 2));
  g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(q.leaf, 1));
  g.setIndex(q.idx);
  return g;
}

/** 世界坐标里一块朝 -Z（朝店里）的竖直面片；uv = [u0, v0, u1, v1]（左下、右上，看的人眼里） */
function pushWorldQuad(q, cx, cy, cz, w, h, uv, leaf = 0) {
  const base = q.pos.length / 3;
  // 看的人站在店里朝 +Z 看：他的左边是 +X。四个角按「左下、右下、右上、左上」给，绕序正好朝 -Z。
  const pts = [
    [w / 2, -h / 2, uv[0], uv[1]],
    [-w / 2, -h / 2, uv[2], uv[1]],
    [-w / 2, h / 2, uv[2], uv[3]],
    [w / 2, h / 2, uv[0], uv[3]],
  ];
  for (const [dx, dy, u, v] of pts) {
    q.pos.push(cx + dx, cy + dy, cz);
    q.nor.push(0, 0, -1);
    q.uv.push(u, v);
    q.leaf.push(leaf);
  }
  q.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

export function buildRoom(gfx, layout, { coverAtlas, labelAtlas }) {
  const group = new THREE.Group();
  group.name = 'room';
  const grain = makeWoodTexture();
  const offset = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };
  const M = {
    floor: toonMaterial(0xffffff, { map: makeFloorTexture() }),
    wall: toonMaterial(COLORS.cream),
    ceiling: toonMaterial(COLORS.creamLight),
    wood: toonMaterial(COLORS.wood, { map: grain }),
    woodDark: toonMaterial(COLORS.woodDark, { map: grain }),
    ink: new THREE.MeshBasicMaterial({ color: COLORS.ink }),
    board: toonMaterial(COLORS.indigo), // 展示牌背板：靛蓝衬底，让米白标签更跳
    quadCover: toonMaterial(0xffffff, { map: coverAtlas.texture, ...offset }),
    quadLabel: toonMaterial(0xffffff, { map: labelAtlas.texture, ...offset }),
  };
  // 门扇开合（v0.9.0）：木件（门扇边框）、墨色细件（拉手）、标签面片（「营业中」挂牌）都要跟着门轴转
  patchDoorSwing(M.wood);
  patchDoorSwing(M.ink);
  patchDoorSwing(M.quadLabel);
  const mesh = (geometry, mat, name, { cast = false, receive = true } = {}) => {
    const m = new THREE.Mesh(geometry, mat);
    m.name = name;
    m.castShadow = cast;
    m.receiveShadow = receive;
    group.add(m);
    return m;
  };
  const merged = (list, mat, name, opts) => {
    const g = mergeGeometries(list);
    if (!g) throw new Error(`合并几何失败：${name}`);
    return mesh(g, mat, name, opts);
  };

  // ───────── 外壳 ─────────
  const hx = ROOM.x / 2;
  const hz = ROOM.z / 2;
  const dl = ROOM.door.cx - ROOM.door.w / 2;
  const dr = ROOM.door.cx + ROOM.door.w / 2;

  mesh(new THREE.PlaneGeometry(ROOM.x, ROOM.z).rotateX(-Math.PI / 2), M.floor, 'floor');
  mesh(new THREE.PlaneGeometry(ROOM.x, ROOM.z).rotateX(Math.PI / 2).translate(0, ROOM.h, 0), M.ceiling, 'ceiling', { receive: false });

  const wallGeos = [];
  const plane = (w, h, x, y, z, rotY) => {
    const g = new THREE.PlaneGeometry(w, h);
    g.rotateY(rotY);
    g.translate(x, y, z);
    wallGeos.push(g);
  };
  plane(ROOM.x, ROOM.h, 0, ROOM.h / 2, -hz, 0); // 后墙（朝 +Z）
  plane(ROOM.z, ROOM.h, -hx, ROOM.h / 2, 0, Math.PI / 2); // 左墙（朝 +X）
  plane(ROOM.z, ROOM.h, hx, ROOM.h / 2, 0, -Math.PI / 2); // 右墙（朝 -X）
  plane(dl + hx, ROOM.h, (dl - hx) / 2, ROOM.h / 2, hz, Math.PI); // 前墙左段
  plane(hx - dr, ROOM.h, (hx + dr) / 2, ROOM.h / 2, hz, Math.PI); // 前墙右段
  plane(ROOM.door.w, ROOM.h - ROOM.door.h, ROOM.door.cx, (ROOM.h + ROOM.door.h) / 2, hz, Math.PI); // 门洞上方
  merged(wallGeos, M.wall, 'walls');

  // 护墙板、压顶线、天花板梁、门框
  const trim = [];
  const W = WAINSCOT;
  const rail = W + 0.025;
  trim.push(boxGeometry(ROOM.x, W, 0.02, 0, W / 2, -hz + 0.01, UV));
  trim.push(boxGeometry(0.02, W, ROOM.z, -hx + 0.01, W / 2, 0, UV));
  trim.push(boxGeometry(0.02, W, ROOM.z, hx - 0.01, W / 2, 0, UV));
  trim.push(boxGeometry(dl + hx, W, 0.02, (dl - hx) / 2, W / 2, hz - 0.01, UV));
  trim.push(boxGeometry(hx - dr, W, 0.02, (hx + dr) / 2, W / 2, hz - 0.01, UV));
  trim.push(boxGeometry(ROOM.x, 0.05, 0.04, 0, rail, -hz + 0.02, UV));
  trim.push(boxGeometry(0.04, 0.05, ROOM.z, -hx + 0.02, rail, 0, UV));
  trim.push(boxGeometry(0.04, 0.05, ROOM.z, hx - 0.02, rail, 0, UV));
  trim.push(boxGeometry(dl + hx, 0.05, 0.04, (dl - hx) / 2, rail, hz - 0.02, UV));
  trim.push(boxGeometry(hx - dr, 0.05, 0.04, (hx + dr) / 2, rail, hz - 0.02, UV));
  for (const z of [-4, 0, 4]) trim.push(boxGeometry(ROOM.x, 0.3, 0.25, 0, ROOM.h - 0.15, z, UV));
  for (const x of [-9, -3, 3, 9]) trim.push(boxGeometry(0.16, 0.2, ROOM.z, x, ROOM.h - 0.1, 0, UV));
  trim.push(boxGeometry(0.12, ROOM.door.h, 0.1, dl - 0.06, ROOM.door.h / 2, hz - 0.05, UV));
  trim.push(boxGeometry(0.12, ROOM.door.h, 0.1, dr + 0.06, ROOM.door.h / 2, hz - 0.05, UV));
  trim.push(boxGeometry(ROOM.door.w + 0.24, 0.12, 0.1, ROOM.door.cx, ROOM.door.h + 0.06, hz - 0.05, UV));

  // ───────── 玻璃门（v0.3.0）─────────
  // 两扇门放在墙平面之外 DOOR.z：店里任何一张唱片都够不到，不会和门穿插。门是关着的，玩家出不去。
  const dz = hz + DOOR.z;
  const leafW = (ROOM.door.w - DOOR.leafGap) / 2;
  const F = DOOR.frame;
  const ink = []; // 墨色细件：格间立板、托板、门拉手
  for (const side of [-1, 1]) {
    const cx = ROOM.door.cx + side * (leafW / 2 + DOOR.leafGap / 2);
    trim.push(tagLeaf(boxGeometry(leafW, F, 0.04, cx, F / 2, dz, UV), side)); // 下框
    trim.push(tagLeaf(boxGeometry(leafW, F, 0.04, cx, ROOM.door.h - F / 2, dz, UV), side)); // 上框
    trim.push(tagLeaf(boxGeometry(F, ROOM.door.h, 0.04, cx - leafW / 2 + F / 2, ROOM.door.h / 2, dz, UV), side)); // 左边框
    trim.push(tagLeaf(boxGeometry(F, ROOM.door.h, 0.04, cx + leafW / 2 - F / 2, ROOM.door.h / 2, dz, UV), side)); // 右边框
    const hx = cx - side * (leafW / 2 - DOOR.handle.inset); // 拉手：靠近中缝
    ink.push(tagLeaf(boxGeometry(DOOR.handle.w, DOOR.handle.h, 0.06, hx, 1.05, dz - 0.035, UV), side));
  }
  // 合并前给这批木件补上门扇标记（缺省 0 = 不动），属性不一致的话 mergeGeometries 会失败
  ensureLeaf(trim);
  // 门扇边框也并进这一批木件，所以合并必须放在它们 push 之后
  const trimMesh = merged(trim, M.wood, 'trim');
  // 玻璃（半透明）与门外街景各是一个独立网格
  buildDoorGlass(gfx);
  buildOutside(gfx);

  // ───────── 货架 ─────────
  const wood = []; // 柜体、端板、顶板、标签条、收银台（带描边）
  const woodDark = []; // 背板、踢脚
  const woodThin = []; // 槽位底板（不描边）
  const boards = []; // 展示牌背板
  const coverQuads = quadBuilder();
  const labelQuads = quadBuilder();
  let seed = 1;

  for (const face of layout.faces) {
    // 面局部坐标 → 世界：本地 x = u、y = v、z = d
    const yaw = Math.atan2(face.n[0], face.n[2]);
    const toWorld = new THREE.Matrix4().makeRotationY(yaw).setPosition(face.o[0], face.o[1], face.o[2]);
    const D = face.depth;
    const T = face.kind === 'wall' ? SHELF.wallDepth : SHELF.islandThick / 2;
    const zBack = -D; // 墙面 / 中岛中心
    const zFront = -D + T; // 层板前沿
    const backT = 0.01;
    const uL = -SHELF.sideT;
    const uR = face.width + SHELF.sideT;
    const fb = (list, u0, u1, v0, v1, d0, d1) => {
      const g = boxGeometry(u1 - u0, v1 - v0, d1 - d0, (u0 + u1) / 2, (v0 + v1) / 2, (d0 + d1) / 2, UV, (seed++ * 0.37) % 1, (seed++ * 0.61) % 1);
      g.applyMatrix4(toWorld);
      list.push(g);
    };

    // 地柜 / 底座 + 踢脚
    fb(wood, uL, uR, -face.baseY + SHELF.toeH, -SHELF.floorT, zBack, zFront);
    fb(woodDark, uL + 0.02, uR - 0.02, -face.baseY, -face.baseY + SHELF.toeH, zBack, zFront - 0.03);
    // 端板、顶板、背板
    fb(wood, uL, 0, -face.baseY + SHELF.toeH, face.height + SHELF.capH, zBack, zFront);
    fb(wood, face.width, uR, -face.baseY + SHELF.toeH, face.height + SHELF.capH, zBack, zFront);
    fb(wood, uL, uR, face.height, face.height + SHELF.capH, zBack, zFront);
    fb(woodDark, 0, face.width, 0, face.height, zBack, zBack + backT);
    // 每层：标签条 + 槽位底板
    for (let r = 0; r < SLOT.rows; r++) {
      const v = r * SLOT.cellH;
      fb(wood, 0, face.width, v + SLOT.slotH, v + SLOT.cellH, zFront - SHELF.fasciaT, zFront);
      fb(woodThin, 0, face.width, v - SHELF.floorT, v, zBack + backT, zFront - SHELF.fasciaT);
    }
    // 格间细立板（只到标签条背面为止，不穿出标签条）
    const zDiv = zFront - SHELF.fasciaT - 0.002;
    for (let c = 0; c <= face.cols; c++) {
      fb(ink, c * SLOT.cellW - SHELF.dividerT / 2, c * SLOT.cellW + SHELF.dividerT / 2, 0, face.height, zBack + backT, zDiv);
    }
    // 每个格子：标签；5 张专辑的格子另有上排托板 + 封面展示牌
    for (const cell of layout.cells) {
      if (cell.face !== face.index) continue;
      const u0 = cell.col * SLOT.cellW;
      const v0 = cell.row * SLOT.cellH;
      const album = layout.catalog.albums[cell.album];
      const tr = tagRect(cell);
      pushQuad(labelQuads, face, tr.u, tr.v, tr.w, tr.h, zFront + 0.001, labelAtlas.uvRect(album.index));
      if (cell.hasDisplay) {
        fb(ink, u0, u0 + SLOT.cellW, v0 + SLOT.pitchV - SHELF.ledgeT / 2, v0 + SLOT.pitchV + SHELF.ledgeT / 2, zDiv, -0.006);
        fb(boards, u0, u0 + SLOT.cellW, v0, v0 + SLOT.pitchV, -DISPLAY.back - DISPLAY.thick, -DISPLAY.back);
        const dr = displayRects(cell);
        const dq = -DISPLAY.back + 0.0006;
        pushQuad(coverQuads, face, dr.cover.u, dr.cover.v, dr.cover.w, dr.cover.h, dq, coverAtlas.uvRect(album.first));
        pushQuad(labelQuads, face, dr.label.u, dr.label.v, dr.label.w, dr.label.h, dq, labelAtlas.uvRect(album.index));
      }
    }
  }

  // ───────── 收银台（v0.3.0）：并进货架那批木件，不额外占 draw call ─────────
  const CW = COUNTER.x1 - COUNTER.x0;
  const CD = COUNTER.z1 - COUNTER.z0;
  const ccx = (COUNTER.x0 + COUNTER.x1) / 2;
  const ccz = (COUNTER.z0 + COUNTER.z1) / 2;
  wood.push(boxGeometry(CW, COUNTER.h - SHELF.toeH, CD, ccx, SHELF.toeH + (COUNTER.h - SHELF.toeH) / 2, ccz, UV, 0.13, 0.29));
  wood.push(boxGeometry(CW + 0.1, COUNTER.top, CD + 0.1, ccx, COUNTER.h + COUNTER.top / 2, ccz, UV, 0.41, 0.07)); // 台面略大一圈
  woodDark.push(boxGeometry(CW - 0.08, SHELF.toeH, CD - 0.08, ccx, SHELF.toeH / 2, ccz, UV, 0.23, 0.51)); // 踢脚

  // 「营业中」挂牌：贴在靠小 x 那扇玻璃门内侧（并进标签那批面片，不额外占 draw call）；门扇开合时跟着转
  pushWorldQuad(
    labelQuads,
    ROOM.door.cx - (leafW / 2 + DOOR.leafGap / 2),
    DOOR.sign.y,
    dz - 0.03,
    DOOR.sign.w,
    DOOR.sign.h,
    labelAtlas.signRect(),
    -1,
  );

  // 合并前补齐门扇标记（缺省 0 = 不动）：描边来源是「门框木件 + 货架木件」两块合并，属性必须一致
  ensureLeaf(wood);
  ensureLeaf(woodThin);
  ensureLeaf(woodDark);
  ensureLeaf(boards);
  ensureLeaf(ink);
  const woodMesh = merged(wood, M.wood, 'shelf-wood', { cast: true });
  merged(woodDark, M.woodDark, 'shelf-back');
  merged(woodThin, M.wood, 'shelf-floor');
  merged(ink, M.ink, 'shelf-lines', { receive: false });
  merged(boards, M.board, 'display-boards');
  mesh(quadGeometry(coverQuads), M.quadCover, 'display-covers');
  mesh(quadGeometry(labelQuads), M.quadLabel, 'labels');

  // 描边：护墙板 / 梁 / 门框与货架木件合成一个描边网格（省 1 次 draw call）。
  // 画质「低」时 setQuality 会按 `-outline` 后缀整体隐藏它；M8 的道具描边也并进这一个网格。
  // 门扇标记 aLeaf 一起带进描边几何，门打开时描边才跟着转。
  const outlineSrc = mergeGeometries([trimMesh.geometry, woodMesh.geometry]);
  if (!outlineSrc) throw new Error('合并描边来源失败');
  const outlineMat = patchDoorSwing(new THREE.MeshBasicMaterial({ color: COLORS.ink, side: THREE.BackSide }));
  const outline = new THREE.Mesh(outlineGeometry(outlineSrc, 0.005, ['aLeaf']), outlineMat);
  outline.name = 'room-outline';
  group.add(outline);

  gfx.scene.add(group);
  return { group, materials: M, outline };
}
