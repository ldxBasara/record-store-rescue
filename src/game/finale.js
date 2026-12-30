// 通关庆祝与结算（v0.9.1 追评）：3200 张全部归位后触发。
//   1) 镜头绕店一圈（orbitSec 秒，绕中心水平圆环、俯看全店）
//   2) 镜头移到中间过道正对两座中岛之间：小幽灵拿着礼花筒连放礼花，表情不断变化
//   3) 弹出木板结算界面（数据一条条「刻」出来），背后的礼花一直放到玩家收起木板
// 期间镜头由这里直接控制（主循环进 finale 分支，不跑玩家 / 动作 / 技能 / 物理），鼠标放开给按钮点。

import * as THREE from 'three';
import { FINALE } from '../config.js';

const FACES = ['happy', 'wow', 'wink', 'happy'];
const COLORS = [0xff5d5d, 0xffd84a, 0x4da3ff, 0x7ed957, 0xff8ad8, 0xfff3c4, 0xff9a3c];

const smooth = (k) => k * k * (3 - 2 * k);
const clamp01 = (v) => Math.min(1, Math.max(0, v));

export function createFinale({ gfx, spirit, hud, getRows }) {
  const cam = gfx.camera;

  // ── 礼花碎片：一个小方片 InstancedMesh ──
  const N = FINALE.confetti;
  const quad = new THREE.PlaneGeometry(0.058, 0.038);
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const conf = new THREE.InstancedMesh(quad, mat, N);
  conf.name = 'finale-confetti';
  conf.frustumCulled = false;
  conf.visible = false;
  conf.castShadow = false;
  conf.receiveShadow = false;
  conf.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < N; i++) conf.setMatrixAt(i, zero);
  const white = new THREE.Color(1, 1, 1);
  for (let i = 0; i < N; i++) conf.setColorAt(i, white);
  conf.instanceMatrix.needsUpdate = true;
  if (conf.instanceColor) conf.instanceColor.needsUpdate = true;
  gfx.scene.add(conf);

  const P = [];
  for (let i = 0; i < N; i++) P.push({ life: 0, max: 1, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, vrx: 0, vry: 0, vrz: 0 });
  let next = 0;

  const m4 = new THREE.Matrix4();
  const q4 = new THREE.Quaternion();
  const e3 = new THREE.Euler();
  const v3 = new THREE.Vector3();
  const s3 = new THREE.Vector3();
  const c3 = new THREE.Color();

  const stageCam = new THREE.Vector3(...FINALE.stage.cam);
  const stageLook = new THREE.Vector3(...FINALE.stage.look);
  const stageSpirit = new THREE.Vector3(...FINALE.stage.spirit);
  const moveFrom = { px: 0, py: 0, pz: 0, lx: 0, ly: 0, lz: 0 };

  let active = false;
  let done = false; // 本局已触发过（重开 / 读档时 reset）
  let phase = 'idle'; // 'orbit' | 'move' | 'stage'
  let t = 0;
  let a0 = 0;
  let burstT = 0;
  let faceT = 0;
  let faceI = 0;
  let settleShown = false;

  function burst() {
    spirit.popperTip(v3);
    const ox = v3.x;
    const oy = v3.y;
    const oz = v3.z;
    const n = 26 + Math.floor(Math.random() * 8);
    for (let k = 0; k < n; k++) {
      const i = next;
      next = (next + 1) % N;
      const p = P[i];
      const ang = Math.random() * Math.PI * 2;
      const rad = 1.0 + Math.random() * 2.4;
      p.x = ox;
      p.y = oy;
      p.z = oz;
      p.vx = Math.cos(ang) * rad;
      p.vy = 5.0 + Math.random() * 4.4;
      p.vz = Math.sin(ang) * rad - 0.6;
      p.rx = Math.random() * 6.28;
      p.ry = Math.random() * 6.28;
      p.rz = Math.random() * 6.28;
      p.vrx = (Math.random() - 0.5) * 16;
      p.vry = (Math.random() - 0.5) * 16;
      p.vrz = (Math.random() - 0.5) * 16;
      p.life = 1.5 + Math.random() * 0.9;
      p.max = p.life;
      conf.setColorAt(i, c3.setHex(COLORS[Math.floor(Math.random() * COLORS.length)]));
    }
    if (conf.instanceColor) conf.instanceColor.needsUpdate = true;
  }

  function updateConfetti(dt) {
    let any = false;
    for (let i = 0; i < N; i++) {
      const p = P[i];
      if (p.life <= 0) continue;
      any = true;
      p.life -= dt;
      if (p.life <= 0) {
        conf.setMatrixAt(i, zero);
        continue;
      }
      p.vy -= FINALE.gravity * dt;
      const drag = Math.max(0, 1 - 0.85 * dt);
      p.vx *= drag;
      p.vz *= drag;
      p.vy *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      p.rz += p.vrz * dt;
      const k = clamp01(p.life / p.max);
      const s = 0.35 + 0.65 * Math.min(1, k * 3);
      e3.set(p.rx, p.ry, p.rz);
      q4.setFromEuler(e3);
      v3.set(p.x, p.y, p.z);
      s3.set(s, s, s);
      m4.compose(v3, q4, s3);
      conf.setMatrixAt(i, m4);
    }
    conf.instanceMatrix.needsUpdate = true;
    conf.visible = any || phase === 'stage';
  }

  /** 开始庆祝（拿到了结算需要的各行数据 rows：[{ k, v }]） */
  function start(rows) {
    if (active) return false;
    active = true;
    done = true;
    phase = 'orbit';
    t = 0;
    settleShown = false;
    a0 = Math.atan2(cam.position.x, cam.position.z);
    document.body.classList.add('finale');
    hud.setSettleRows(rows); // 先备好数据，进入舞台后再显示
    return true;
  }

  function close() {
    if (!active) return;
    active = false;
    phase = 'idle';
    document.body.classList.remove('finale');
    hud.hideSettle();
    spirit.setPopper(false);
    spirit.setFace('idle');
    spirit.hide();
    for (const p of P) p.life = 0;
    for (let i = 0; i < N; i++) conf.setMatrixAt(i, zero);
    conf.instanceMatrix.needsUpdate = true;
    conf.visible = false;
  }

  function update(dt) {
    if (!active) return;
    t += dt;
    if (phase === 'orbit') {
      const k = clamp01(t / FINALE.orbitSec);
      const e = smooth(k);
      const ang = a0 + e * Math.PI * 2;
      const r = FINALE.orbitRadius;
      cam.position.set(Math.sin(ang) * r, FINALE.orbitHeight, Math.cos(ang) * r);
      cam.lookAt(0, FINALE.orbitLookY, 0);
      cam.updateMatrixWorld();
      if (k >= 1) {
        moveFrom.px = cam.position.x;
        moveFrom.py = cam.position.y;
        moveFrom.pz = cam.position.z;
        moveFrom.lx = 0;
        moveFrom.ly = FINALE.orbitLookY;
        moveFrom.lz = 0;
        phase = 'move';
        t = 0;
        // 小幽灵就位并拿出礼花筒、张嘴笑
        spirit.setFace('happy');
        spirit.setPopper(true);
        spirit.appear(stageSpirit.x, stageSpirit.y, stageSpirit.z);
        spirit.update(0);
      }
      return;
    }
    if (phase === 'move') {
      const k = clamp01(t / FINALE.moveSec);
      const e = smooth(k);
      v3.set(
        moveFrom.px + (stageCam.x - moveFrom.px) * e,
        moveFrom.py + (stageCam.y - moveFrom.py) * e,
        moveFrom.pz + (stageCam.z - moveFrom.pz) * e,
      );
      cam.position.copy(v3);
      cam.lookAt(
        moveFrom.lx + (stageLook.x - moveFrom.lx) * e,
        moveFrom.ly + (stageLook.y - moveFrom.ly) * e,
        moveFrom.lz + (stageLook.z - moveFrom.lz) * e,
      );
      cam.updateMatrixWorld();
      spirit.update(dt);
      if (k >= 1) {
        phase = 'stage';
        t = 0;
        burstT = 0.05;
        faceT = 0.5;
        faceI = 0;
      }
      return;
    }
    // stage：机位固定，礼花一直放，结算木板按点弹出
    cam.position.copy(stageCam);
    cam.lookAt(stageLook);
    cam.updateMatrixWorld();
    spirit.update(dt);
    burstT -= dt;
    if (burstT <= 0) {
      burst();
      burstT += FINALE.burstEvery;
    }
    faceT -= dt;
    if (faceT <= 0) {
      spirit.setFace(FACES[faceI % FACES.length]);
      faceI++;
      faceT += FINALE.faceEvery;
    }
    updateConfetti(dt);
    if (!settleShown && t >= FINALE.settleDelay) {
      settleShown = true;
      hud.showSettle();
    }
  }

  return {
    get active() {
      return active;
    },
    get done() {
      return done;
    },
    get phase() {
      return phase;
    },
    /** 本局是否已经庆祝过（重开 / 读档 / 换一批 / 开新局时复位） */
    reset() {
      if (active) close();
      done = false;
    },
    start,
    close,
    update,
    confetti: conf,
    particles: P,
  };
}
