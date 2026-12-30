// 幽灵技能的小幽灵（v0.8.0 初版；v0.9.1 追评按参考图重塑）：
//   白色床单幽灵 —— 圆脑袋像一颗球被布盖住，布往下垂成带波浪下摆的裙摆，两只小手，
//   脸是并进同一块网格的顶点色图形（可切换表情：普通 / 开心 / 惊讶 / 眨眼）。
//   默认只跟镜头的水平朝向（脸永远对着玩家）；幽灵打工干活时用 setFacingYaw 固定成「面朝货架」（v0.9.2）。
//   不投影、不描边；通关庆祝时手里会多一支礼花筒（setPopper）。
// 几何全部程序化：圆头 + 布裙 = LatheGeometry 旋转体（下摆按角度做波浪）；手是两个小球；
// 眼睛 / 嘴是平放在脑袋前的顶点色小面片 —— 全部并进 1 块网格 = 1 次 draw call（v0.9.1 追评：
// 原来是「身体 1 次 + 脸贴图 1 次」，合起来省 1 次，最坏场景回到 ≤ 30）。

import * as THREE from 'three';
import { SPIRIT } from '../config.js';
import { MeshBuilder } from './mesh-builder.js';

const FACES = ['idle', 'happy', 'wow', 'wink'];
const PI = Math.PI;

export function createSpirit(gfx) {
  const R = SPIRIT.size;
  const white = new THREE.Color(0xffffff);
  const shade = new THREE.Color(0xdde6ef); // 布褶下沿的浅灰蓝
  const handCol = new THREE.Color(0xe2ecf6); // 手比布身略暗一点，正面才分得出两只手
  const ink = new THREE.Color(0x26262b);

  // ── 圆头 + 布裙（旋转体）──
  // 轮廓点 [半径, 高度]：上半是球（头），过了赤道布略向外张、垂到下摆
  const prof = [
    [0.0, 1.02],
    [0.34, 0.99],
    [0.62, 0.88],
    [0.84, 0.66],
    [0.97, 0.36],
    [1.0, 0.02],
    [1.02, -0.34],
    [1.09, -0.78],
    [1.18, -1.22],
    [1.28, -1.66],
    [1.36, -2.02],
    [1.28, -2.1],
  ].map(([r, y]) => new THREE.Vector2(r * R, y * R));
  const lathe = new THREE.LatheGeometry(prof, 22);
  // 下摆波浪：越靠下摆幅越大（像布角垂下来）
  {
    const p = lathe.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const k = Math.min(1, Math.max(0, (-y / R - 1.2) / 0.9)); // 0（上面）→ 1（下摆）
      if (k <= 0) continue;
      const th = Math.atan2(x, z);
      const w = Math.sin(th * 5 + 0.4) * 0.085 * k;
      p.setXYZ(i, x * (1 + w), y + Math.sin(th * 5 + 1.1) * 0.05 * R * k, z * (1 + w));
    }
    lathe.computeVertexNormals();
  }
  // 顶点色：头顶纯白，往下摆渐变成浅灰蓝（布褶的层次）
  {
    const p = lathe.attributes.position;
    const col = new Float32Array(p.count * 3);
    const topY = 1.02 * R;
    const botY = -2.1 * R;
    for (let i = 0; i < p.count; i++) {
      const t = Math.min(1, Math.max(0, (topY - p.getY(i)) / (topY - botY)));
      const s = t * t; // 0（头顶）→ 1（下摆）
      col[i * 3] = white.r + (shade.r - white.r) * s;
      col[i * 3 + 1] = white.g + (shade.g - white.g) * s;
      col[i * 3 + 2] = white.b + (shade.b - white.b) * s;
    }
    lathe.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }

  // ── 两只小手：左右各一只圆滚滚的小手套（略往前伸，正面看得清是手）──
  const handGeos = [];
  for (const s of [-1, 1]) {
    const g = new THREE.SphereGeometry(R * 0.33, 10, 8);
    g.scale(1, 1.2, 0.82);
    handGeos.push({ g, m: new THREE.Matrix4().makeTranslation(s * R * 1.06, -R * 0.52, R * 0.52) });
  }

  // ── 脸：画在脑袋前的一块「顶点色图形」（并进身体那块网格，不另开 draw call）──
  // 原 128×96 的画布坐标 → 米：横竖同比例（128×0.00875 = 1.12；96×0.00875 = 0.84）
  const S = (R * 1.12) / 128;
  const FACE_Y = R * 0.06;
  const FACE_Z = R * 1.06; // 贴在球面（最鼓处 1.0R、下沿 1.02R）外面，嘴巴才不会被头挡住
  const fx = (px) => (px - 64) * S;
  const fy = (py) => (48 - py) * S + FACE_Y;

  /** 实心椭圆（半颗 = 下半圆，当张嘴笑的嘴） */
  function addOval(bld, px, py, rx, ry, half) {
    const g = half ? new THREE.CircleGeometry(1, 12, PI, PI) : new THREE.CircleGeometry(1, 18);
    const m = new THREE.Matrix4().makeTranslation(fx(px), fy(py), FACE_Z).multiply(new THREE.Matrix4().makeScale(rx * S, ry * S, 1));
    bld.add(g, m, ink);
    g.dispose();
  }

  /** 粗弧线（画布角度 a0→a1，弧度制；转成米制圆环扇段） */
  function addArc(bld, px, py, r, a0, a1, w) {
    const g = new THREE.RingGeometry(Math.max(0.001, (r - w / 2) * S), (r + w / 2) * S, 14, 1, -a1, a1 - a0);
    const m = new THREE.Matrix4().makeTranslation(fx(px), fy(py), FACE_Z);
    bld.add(g, m, ink);
    g.dispose();
  }

  function addFace(bld, name) {
    if (name === 'happy') {
      // 眯成两道弯弯的笑眼 + 张嘴笑
      addArc(bld, 42, 46, 12, PI * 1.08, PI * 1.92, 7);
      addArc(bld, 86, 46, 12, PI * 1.08, PI * 1.92, 7);
      addOval(bld, 64, 66, 13, 9, true);
    } else if (name === 'wow') {
      // 瞪大的圆眼 + 圆嘴
      addOval(bld, 42, 44, 10.5, 13, false);
      addOval(bld, 86, 44, 10.5, 13, false);
      addOval(bld, 64, 70, 8, 9.5, false);
    } else if (name === 'wink') {
      // 一只眼眨起来（弯的），一只圆眼 + 小笑
      addArc(bld, 42, 48, 11, PI * 1.12, PI * 1.88, 7);
      addOval(bld, 86, 44, 8.5, 11.5, false);
      addArc(bld, 64, 62, 14, PI * 0.18, PI * 0.82, 5);
    } else {
      // 普通：两颗黑椭圆眼 + 浅浅的笑
      addOval(bld, 42, 44, 8.5, 11.5, false);
      addOval(bld, 86, 44, 8.5, 11.5, false);
      addArc(bld, 64, 60, 13, PI * 0.22, PI * 0.78, 5);
    }
  }

  /** 拼一整块网格（身体 + 手 + 当前表情）——换表情时整块重建（很少发生，很便宜） */
  function buildSpirit(faceName) {
    const b = new MeshBuilder();
    b.add(lathe, null, null, { doubleSided: true });
    for (const h of handGeos) b.add(h.g, h.m, handCol);
    addFace(b, faceName);
    return b.build();
  }

  let face = 'idle';
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: true });
  const mesh = new THREE.Mesh(buildSpirit(face), mat);
  mesh.name = 'spirit';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.visible = false;
  mesh.renderOrder = 12;
  gfx.scene.add(mesh);

  // ── 礼花筒（v0.9.1 追评：通关庆祝时小幽灵手上拿的）──
  const pop = new MeshBuilder();
  {
    const cone = new THREE.CylinderGeometry(R * 0.52, R * 0.22, R * 1.5, 12, 1, true); // 开口朝上
    const c1 = new THREE.Color(0xffd84a);
    const c2 = new THREE.Color(0xd9534a);
    const c3 = new THREE.Color(0x4da3ff);
    // 三道斜条纹：按顶点角度分色
    const col = new Float32Array(cone.attributes.position.count * 3);
    const p = cone.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getX(i), p.getZ(i));
      const band = ((Math.floor((a / (Math.PI * 2) + 0.5) * 8) % 3) + 3) % 3;
      const c = band === 0 ? c1 : band === 1 ? c2 : c3;
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    cone.setAttribute('color', new THREE.BufferAttribute(col, 3));
    pop.add(cone, null, null, { doubleSided: true });
    const rim = new THREE.TorusGeometry(R * 0.52, R * 0.07, 8, 16);
    rim.rotateX(Math.PI / 2);
    rim.translate(0, R * 0.75, 0);
    pop.add(rim, null, new THREE.Color(0xfff3c4));
  }
  const popper = new THREE.Mesh(pop.build(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0 }));
  popper.name = 'spirit-popper';
  popper.position.set(R * 1.02, -R * 0.42, R * 0.55);
  popper.rotation.set(0.25, 0, -0.55);
  popper.visible = false;
  popper.renderOrder = 13;
  mesh.add(popper);

  const pos = new THREE.Vector3();
  const target = new THREE.Vector3();
  let state = 'off'; // 'off' | 'active' | 'leaving'
  let alpha = 0;
  let holdLeft = 0;
  let t = 0;
  let popperOn = false;
  let facing = null; // 朝向（弧度，本地 +Z 指向该方向）；null = 跟镜头（脸永远朝玩家）；v0.9.2：干活时面朝货架

  return {
    mesh,
    popper,
    /** 礼花筒口的世界坐标（通关庆祝喷礼花用） */
    popperTip(out) {
      popper.getWorldPosition(out);
      return out;
    },
    /** 幽灵正在场（还没被叫走） */
    get holding() {
      return state === 'active';
    },
    /** 小幽灵此刻的实际位置（含朝目标的平滑移动，不含上下浮动）；幽灵打工镜头用它当跟随点（v0.9.1） */
    get position() {
      return pos;
    },
    /** 当前表情（v0.9.1 追评：通关庆祝时要变化） */
    get face() {
      return face;
    },
    get popperOn() {
      return popperOn;
    },
    /** 干活时面朝的方向（弧度）：本地 +Z 指向该方向；传 null 恢复「脸永远朝镜头」（v0.9.2） */
    setFacingYaw(yaw) {
      facing = typeof yaw === 'number' && Number.isFinite(yaw) ? yaw : null;
    },
    get facingYaw() {
      return facing;
    },
    /** 切表情：'idle' | 'happy' | 'wow' | 'wink' */
    setFace(name) {
      const n = FACES.includes(name) ? name : 'idle';
      if (n === face) return;
      face = n;
      const old = mesh.geometry;
      mesh.geometry = buildSpirit(n);
      old.dispose();
    },
    /** 手里拿/放下礼花筒（通关庆祝用） */
    setPopper(on) {
      popperOn = !!on;
      popper.visible = popperOn;
    },
    /** 在 (x, y, z) 出现并淡入（朝向先恢复成「跟镜头」，要面朝货架由技能再设） */
    appear(x, y, z) {
      pos.set(x, y, z);
      target.set(x, y, z);
      alpha = 0;
      holdLeft = 0;
      facing = null;
      state = 'active';
      mesh.visible = true;
    },
    /** 下一个要去的位置（每张唱片起飞、或跟随时更新） */
    setTarget(x, y, z) {
      target.set(x, y, z);
    },
    /** 直接贴到某处（v0.9.1 追评：幽灵打工跟着飞行中的唱片走，不能被 lerp 甩开） */
    snapTo(x, y, z) {
      pos.set(x, y, z);
      target.set(x, y, z);
    },
    /** 全部落地：原地停一会儿再淡出 */
    release() {
      if (state !== 'active') return;
      state = 'leaving';
      holdLeft = SPIRIT.holdSec;
    },
    /** 立刻消失（重开 / 读档 / 演示开始） */
    hide() {
      state = 'off';
      alpha = 0;
      holdLeft = 0;
      facing = null;
      mesh.visible = false;
      mat.opacity = 0;
    },
    update(dt) {
      if (state === 'off') return;
      t += dt;
      pos.lerp(target, 1 - Math.exp(-SPIRIT.moveRate * dt));
      if (state === 'active') {
        alpha = Math.min(1, alpha + dt / SPIRIT.fadeSec);
      } else {
        holdLeft -= dt;
        if (holdLeft <= 0) {
          alpha -= dt / SPIRIT.fadeSec;
          if (alpha <= 0) {
            this.hide();
            return;
          }
        }
      }
      mesh.position.set(pos.x, pos.y + Math.sin(t * SPIRIT.bobRate) * SPIRIT.bob, pos.z);
      // 朝向：干活时面朝货架（setFacingYaw 给了固定角）；否则只跟镜头的水平朝向，让脸（本地 +Z）始终对着玩家
      mesh.rotation.y = facing === null ? gfx.camera.rotation.y : facing;
      mat.opacity = SPIRIT.opacity * alpha;
      if (popperOn) popper.material.opacity = alpha;
    },
  };
}
