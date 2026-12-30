// 全部数值集中在这里，逻辑代码里不散落魔法数字。单位：米 / 秒 / 弧度。
// 改任何尺寸前先看 docs/PRD.md §5 与 docs/PLAN.md §5.5。

// ───────────── 店面 ─────────────
export const ROOM = {
  x: 24, // 长（X 方向）
  z: 16, // 宽（Z 方向）
  h: 4.2, // 墙高
  door: { cx: 7.5, w: 3.0, h: 2.5 }, // 前墙右侧的入口门洞
  frontShelfCenter: 0, // 前墙货架在 X 方向的中心
};

// ───────────── 唱片盒 ─────────────
export const REC = { w: 0.142, h: 0.125, t: 0.01 };

// ───────────── 货架格子与槽位 ─────────────
export const SLOT = {
  pitchU: 0.145, // 槽位水平间距
  pitchV: 0.135, // 槽位垂直间距
  perRow: 5, // 每排槽位数
  cellW: 0.725, // 专辑格宽 = 5 × pitchU
  slotH: 0.27, // 格内槽位区高度（两排）
  labelH: 0.05, // 标签条高度
  cellH: 0.32, // 每层总高 = slotH + labelH
  rows: 5, // 每个货架面的层数
};

export const SHELF = {
  wallDepth: 0.28, // 墙架进深（地柜与层板同深）
  wallBaseY: 0.9, // 墙架槽位起始高度（下面是地柜）
  islandBaseY: 0.3, // 中岛槽位起始高度
  islandThick: 0.4, // 中岛总厚（双面各占一半）
  islandZ: [-2.6, 2.6], // 两个中岛的中心 Z
  fasciaT: 0.02, // 标签条板厚
  floorT: 0.006, // 槽位底板厚
  dividerT: 0.003, // 格间立板厚（细线）
  ledgeT: 0.004, // 10 张格上排的托板厚（细线）
  sideT: 0.02, // 端板厚
  capH: 0.04, // 顶板厚
  toeH: 0.08, // 地柜踢脚高度
  recGap: 0.018, // 唱片封面比层板前沿退入多少
};

// 6 个货架单元、8 个货架面（两个中岛各两面）。顺序即专辑编号的填充顺序。
export const FACES_DEF = [
  { key: 'back', name: '后墙', kind: 'wall', cols: 14 },
  { key: 'left', name: '左墙', kind: 'wall', cols: 9 },
  { key: 'right', name: '右墙', kind: 'wall', cols: 9 },
  { key: 'front', name: '前墙', kind: 'wall', cols: 8 },
  { key: 'isleA1', name: '中岛A·背侧', kind: 'island', cols: 14, island: 0, side: -1 },
  { key: 'isleA2', name: '中岛A·前侧', kind: 'island', cols: 14, island: 0, side: 1 },
  { key: 'isleB1', name: '中岛B·背侧', kind: 'island', cols: 14, island: 1, side: -1 },
  { key: 'isleB2', name: '中岛B·前侧', kind: 'island', cols: 14, island: 1, side: 1 },
];

// 格子下方的专辑标签（贴在地柜 / 标签条上）
export const TAG = { w: 0.24, h: 0.05 };

// 5 张专辑格子下排的「封面展示牌」
export const DISPLAY = {
  back: 0.004, // 背板前沿比封面平面靠后多少
  thick: 0.008, // 背板厚
  cover: { size: 0.12, margin: 0.0075 }, // 左侧：专辑第 1 张封面
  label: { w: 0.528, h: 0.11, gap: 0.012 }, // 右侧：专辑标签
};

// ───────────── 玩家 ─────────────
export const PLAYER = {
  eye: 1.6, // 眼高
  radius: 0.25, // 碰撞半径
  walk: 3.0, // 行走速度
  sprint: 5.5, // 加速
  fov: 60, // 垂直视场角（度）
  near: 0.05,
  far: 60,
  pitchMax: 1.48, // 俯仰上限（约 85°）
  reach: 3.0, // 拾取 / 摆放距离
  start: { x: 7.5, z: 6.9 }, // 入口内侧
  lookSens: 0.0022, // 鼠标灵敏度（弧度 / 像素）
};

// ───────────── 物理（Rapier） ─────────────
export const PHYS = {
  gravity: -9.81,
  dt: 1 / 60,
  lengthUnit: 0.1, // 场景里的小物体约 0.1 m 量级，容差按它缩放
  solverIters: 16,
  colT: 0.012, // 碰撞体厚度：比模型厚 2 mm，把毫米级嵌入藏进 2 mm 视觉缝隙
  contactSkin: 0.0005,
  friction: 0.7,
  linearDamping: 0.3,
  angularDamping: 0.9,
  // 局部解冻：拿走 / 丢下一张时，半径内 + 正上方柱体内的唱片解冻
  thawRadius: 0.45,
  thawUp: 0.6,
  thawDown: 0.25,
  // 落定判定：线速度 / 角速度连续 N 帧低于阈值就重新冻结
  settleLinvel: 0.03,
  settleAngvel: 0.5,
  settleFrames: 15,
  maxActiveSteps: 420, // 最多活跃 7 秒，之后强制冻结（防止无限抖动）
  // 离线地震模拟（tools/quake-sim.mjs）
  quake: {
    seed: 20261228,
    outMin: 0.25, // 沿货架法线向外的初速度范围（m/s）
    outMax: 2.2,
    sideMax: 0.45, // 沿货架面的横向初速度上限
    spinMax: 3.0, // 初始角速度上限（rad/s）
    startGap: 0.03, // 起始位置：层板前沿之外这么多
    maxSteps: 900,
    relaxRounds: 8,
    relaxGain: 0.6, // 每轮把穿透修正掉的比例
    relaxSteps: 6, // 每轮修正后再步进的帧数（让求解器收尾）
    allow: 0.0005, // 穿透小于这个值不修正
  },
  // 离线风灾模拟（tools/wind-sim.mjs，v0.9.0）：按难度把唱片撒到指定区域 → 沉降 → 推离松弛 → 导出位姿。
  // 与地震模拟共用同一套沉降 / 松弛 / 验收，只把「起始位置」从槽位正前方换成各档的目标区域。
  wind: {
    minDist: 0.2, // 同一层里两张唱片中心的最小间距（≥ 唱片外接直径 0.189 m，起始互不重叠）
    layerGap: 0.035, // 相邻两层的起始高度差（> 碰撞体厚度 0.012 m）
    drop: 0.03, // 第一层离地板的起始高度
    margin: 0.125, // 落点离墙 / 落地碰撞体的最小距离（≥ 唱片外接半径 0.095 m）
    door: { x0: 5.8, x1: 9.2, z0: 6.2, z1: 8.0 }, // 门口留空：开场时门扇朝店里打开，唱片不落在门扇扫过的范围
    maxSteps: 900,
    relaxRounds: 8,
    relaxGain: 0.6,
    relaxSteps: 6,
    allow: 0.0005,
    modes: {
      // 大风：每张唱片落在自己那面货架前 dMin–dMax 米的带里
      gale: { seed: 20261230, dMin: 0.2, dMax: 2.2, uPad: 0.4, cross: false },
      // 狂风：每张唱片落在「别的」货架面前（跨货架）
      storm: { seed: 20261231, dMin: 0.2, dMax: 2.4, uPad: 0.4, cross: true },
      // 龙卷风：全屋随机（1 号唱片可能落在任何地方）
      tornado: { seed: 20260101 },
    },
  },
};

// ───────────── 手牌与动作 ─────────────
export const HAND = { max: 10 };

export const ACTIONS = {
  interval: 0.12, // 按住连续作业的节拍
  maxFlights: 3, // 同时在飞的唱片上限，超过就暂停节拍
  pickFly: 0.15, // 拾起飞入手牌的时间
  dragPx: 6, // 未锁定鼠标 / 触屏：按下后移动超过这个距离就转为转视角
  dropForward: 0.55, // 丢弃点：相机前方多远
  dropDown: 0.45, // 丢弃点：比视线低多少
  // 丢弃的远近跟着镜头仰角走（v0.3.0）：初速度大小在 [dropSpeedMin, dropSpeedMax] 之间按仰角线性取值，
  // 方向是视线方向，但抛出仰角封顶 dropElevMax（再抬头也不会越飞越近、更不会撞天花板）。
  dropSpeedMin: 0.9, // 仰角 ≤ dropPitchLow 时的初速度（落在脚边）
  dropSpeedMax: 5.2, // 仰角 ≥ dropPitchHigh 时的初速度
  dropPitchLow: -1.0, // 弧度，约 -57°
  dropPitchHigh: 0.52, // 弧度，约 +30°
  dropElevMax: 0.52, // 抛出仰角上限（弧度）
  dropLift: -0.4, // 额外加一点向下的初速度，平视时也能很快落地
  placeFly: 0.25, // 摆放入槽位的飞行时间
  hintCooldown: 1.0, // 同一类提示至少间隔多久
};

// ───────────── 演示模式（M6）─────────────
// 规则见 docs/PRD.md §8：地上未正确归位的唱片一张张飞回各自唯一正确的槽位；
// 目标槽位被错放的唱片占着时，先把那张弹到地上，再放正确的。1× / 4× / 16× 三档，随时可停。
export const DEMO = {
  password: '8888', // 暂停菜单里开启演示模式要输的 4 位密码（v0.8.0，用户 2026-12-29 指定）
  speeds: [1, 4, 16], // 速度三档
  flySec: 0.8, // 1× 时一张从起飞到入槽的时间（PRD：每张约 0.8 秒）
  gapSec: 0.05, // 1× 时两张之间的间隔
  ejectSec: 0.25, // 1× 时把错放的那张弹开的时间
  cruiseY: 2.8, // 升起的高度：高于墙架顶（2.54 m）与中岛顶（1.94 m），低于天花板梁（3.9 m）
  frontDist: 0.32, // 入槽前先在槽位正前方这么远的地方对准（层板前沿在封面平面外 18 mm）
  ejectSpeed: 1.2, // 弹开后向外的初速度
  ejectDrop: -0.6, // 弹开后的竖直初速度
  fracs: [0.2, 0.6, 0.85, 1], // 升起 / 平移 / 降到槽位高度 / 推入槽位 各占多少路程
  rotEnd: 0.85, // 转到「封面朝外」在第几段结束（推入槽位时已经转正）
  maxActive: [600, 60, 20], // 与 speeds 一一对应：同时活跃的刚体超过这个数就不再解冻周围的唱片。
  // 1× 不限制（抽走一张上方照常塌落）；4× / 16× 收紧，免得塌落把帧率拖到 55 以下（实测 16× 不限时平均 51.6 fps）。
  // 收紧的代价：加速档下被抽走的唱片周围不再塌落，会保持冻结，等玩家恢复游玩后照常解冻。
  // 镜头跟随（v0.8.0；v0.9.1 改）：演示期间镜头站在目标槽位正前方 view.dist 米、高度固定 camY，
  // 只看唱片要落进去的那个槽位点（不再盯飞行中的唱片，免得视线上下大幅摆动）；位置随目标槽位切换而移动。
  view: {
    dist: 1.5, // 镜头站在槽位正前方多远
    camY: 1.6, // 镜头高度固定（= 玩家站立眼高），不随槽位高低上下动
    posRate: 3.5, // 镜头位置平滑系数（1/s）
    lookRate: 8, // 视线目标平滑系数（1/s）
  },
};

// ───────────── 触屏与画质档（M7）─────────────
// 触屏操作见 docs/PRD.md §6.2：左下虚拟摇杆移动（推到外圈加速）、拖动转视角、轻点 / 长按拾取摆放。
export const TOUCH = {
  stickSize: 118, // 摇杆底座直径（px）
  stickKnob: 54, // 摇杆头直径（px）
  stickMargin: 16, // 底座离视口左 / 下的距离（px）
  knobPad: 6, // 摇杆头中心能离底座中心多远（留一点边）
  sprintAt: 0.85, // 推到这个比例（占最大行程）算加速
  dragPx: 6, // 按下后移动超过这么多像素就转为转视角并取消作业（与鼠标未锁定分支一致）
  longPressMs: 350, // 触屏按住不动满这么久才开始连续作业；在此之前松手 = 轻点一次（2026-12-29 修「调整镜头时误拿 / 误放」）
};

// 画质三档：切换入口在暂停面板，选择记在 localStorage（不属于存档）。
export const QUALITY = {
  key: 'rsr-quality',
  default: 'high',
  levels: [
    { id: 'high', label: '高', pixelRatio: 2, shadow: true, outline: true },
    { id: 'mid', label: '中', pixelRatio: 1.5, shadow: true, outline: true },
    { id: 'low', label: '低', pixelRatio: 1, shadow: false, outline: false },
  ],
};

// ───────────── 鼠标锁定（v0.3.0）─────────────
// 浏览器在用户按 Esc 退出锁定后有一小段冷却，冷却内再请求会被拒；所以失败要重试，并且允许玩家再点一下补锁。
export const LOCK = {
  retryMs: [0, 180, 600, 1400], // 一次请求失败后的重试间隔（第一次是立刻发）
  glitchMs: 400, // 刚锁上不到这么久就被收走：当成抖动，自动补一次，不弹暂停面板
  hint: '点一下画面锁定鼠标（按住拖动也能转视角）',
};

// ───────────── 收银台与唱片机（v0.3.0）─────────────
// 位置取自两套震后布局的实测：这一块在两套布局里离最近的一张唱片都有 0.5 m 以上净空，
// 所以把它加进静态碰撞体不会和任何一张已经算好的唱片穿插（tools/check-poses.mjs 会复核）。
export const COUNTER = {
  x0: 3.6,
  x1: 5.4, // 长 1.8 m（沿 X）
  z0: 5.0,
  z1: 5.6, // 深 0.6 m（沿 Z）
  h: 0.95, // 柜体高
  top: 0.05, // 台面板厚（略比柜体大一圈）
};

export const TURNTABLE = {
  reach: 2.4, // 离唱片机多近才出现控制条
  x: 4.95, // 唱片机中心（世界坐标，在台面之上）
  z: 5.3,
  base: { w: 0.46, h: 0.05, d: 0.38 }, // 机身
  platter: { r: 0.155, h: 0.018 }, // 唱盘
  disc: { r: 0.145, h: 0.004 }, // 唱片（唱盘上那张）
  armPivot: { x: 0.17, z: -0.12 }, // 唱臂支点（相对机身中心）
  armLen: 0.26,
  armSwingPlay: 0.15, // 唱臂从「指向唱盘中心」再摆开多少弧度：落在唱片上
  armSwingRest: 0.8, // 抬起 / 没在播：摆到唱片外面
  sleeve: { x: 4.02, z: 5.3, w: 0.142, h: 0.125, tilt: 0.2 }, // 「正在播放」的封面立牌
  spin: 3.49, // 唱盘角速度（rad/s）= 33⅓ 转
  insertFly: 0.3, // 放入 / 取出时唱片飞进飞出唱片机的时间
};

// ───────────── 旋律合成（v0.3.0）─────────────
export const MUSIC = {
  bars: 8, // 一首曲子 8 小节，循环播放
  beatsPerBar: 4,
  lookahead: 0.3, // 调度提前量（秒）
  tickMs: 80, // 调度器间隔
  master: 0.55, // 总音量
  fadeSec: 0.06, // 单个音的淡入淡出
};

// ───────────── 唱片背面图集（v0.3.0）─────────────
// 背面按专辑出图：480 张两两不同，同一专辑的唱片共用一张背面（和真实唱片一致）。
export const BACK = { size: 32, pitch: 34, atlas: 1024, cols: 30 }; // 30×30 = 900 格 ≥ 480

// ───────────── 玻璃门与门外街景（v0.3.0）─────────────
export const DOOR = {
  z: 0.035, // 玻璃门放在墙平面之外这么多（店里任何一张唱片都够不到）
  leafGap: 0.016, // 两扇门之间的缝
  frame: 0.045, // 门扇边框宽
  handle: { w: 0.03, h: 0.42, inset: 0.09 }, // 拉手（靠近中缝）
  sign: { w: 0.56, h: 0.24, y: 1.72 }, // 「营业中」挂牌
};

export const OUTSIDE = {
  x0: -8, // 门外盒子：左 / 右 / 后三面墙 + 地面，把所有斜着穿过门洞的视线都接住
  x1: 20,
  z1: 14, // 后墙离店门多远
  h: 9, // 后墙高度（再往上是天空色）
  sky: 0xcfe8f7, // 天空色（也是场景背景色）
};

// ───────────── 像素贴图 ─────────────
export const COVER = { size: 32, pitch: 34, atlas: 2048, cols: 60 }; // 60×60 = 3600 格
export const LABEL = { w: 192, h: 40, cols: 10, rows: 48, atlas: 2048 }; // 480 条

// ───────────── 主色板 ─────────────
export const COLORS = {
  wood: 0xc89b6d, // 原木
  woodDark: 0x9a6f47, // 深原木
  woodLight: 0xdcb68a, // 浅原木
  cream: 0xf3e9d8, // 米白
  creamLight: 0xf8f1e4,
  matcha: 0x7a9b6a, // 抹茶绿
  vermilion: 0xd9534a, // 朱红
  indigo: 0x3b5b8c, // 靛蓝
  ink: 0x2b2b2b, // 墨黑
};

// ───────────── 槽位显示与影子（M3） ─────────────
export const SLOTVIEW = {
  ringGap: 0.001, // 相邻槽位框之间留的缝
  ringT: 0.004, // 槽位框线宽
  ringD: 0.0015, // 槽位框比封面平面靠前多少（压住唱片封面的最外沿）
  numW: 0.034, // 槽位编号小面片
  numH: 0.02,
  numD: -0.0115, // 编号在唱片背后：槽位空着时看得见，放了唱片不遮封面
  numCell: { w: 48, h: 32 }, // 编号图集每格像素（1..10 共 10 格）
  markSize: 0.036, // 「已整理」标记边长
  // 标记贴在标签条板正面：板子在面局部深度上占 [recGap - fasciaT, recGap]，必须比它的正面再靠前，
  // 否则会被板子整个埋住（印刷标签用的是同一个深度 recGap + 0.001）
  markD: SHELF.recGap + 0.0015,
};

export const GHOST = {
  opacity: 0.5, // 半透明唱片影子
  ok: 0x4f9d4a, // 绿：正确槽位
  bad: 0xd9534a, // 红：错误槽位
};

// ───────────── 辅助技能（M4；v0.8.0 重排）─────────────
// 四个技能：提示①（地上同专辑透视）、提示②（栈顶那张的原位指引）、召唤、幽灵。
// v0.8.0（用户 2026-12-29）：提示① ② 拆成两个独立升级、各 10 级；幽灵是第 4 个技能、10 级。
// 每个技能有自己的等级上限（max），提示① ② 用同一条「显示时长 / 冷却」公式。
export const SKILLS = {
  startLevel: 1,
  max: { hint1: 10, hint2: 10, summon: 9, ghost: 10 },
  // 提示：显示时长 1 级 10 s → 满级 30 s；冷却 1 级 20 s → 满级 10 s（都按等级线性取值）
  hintDur: { base: 10, top: 30 },
  hintCd: { base: 20, top: 10 },
  summonBase: 15, // 召唤冷却 = 15 + 等级 秒
  summonPerLevel: 1,
  // 幽灵：从地上找 base + perLevel × (等级 − 1) 张（1 级 2 张 → 10 级 20 张），冷却固定
  ghostBase: 2,
  ghostPerLevel: 2,
  ghostCooldown: 90,
  // 幽灵归位飞行：沿用演示模式的折线（升起 → 平移 → 降到槽位高度 → 推入槽位）
  ghostFlySec: 1.35, // 一张从起飞到入槽的时间（v0.9.1 追评：放慢，让玩家看清幽灵与哪张唱片）
  ghostGapSec: 0.28, // 相邻两张的间隔（v0.9.1：改成一张一张来，两张之间停这么久）
  ghostMaxActive: 40, // 同时活跃的刚体超过这个数就不再解冻周围的唱片（免得塌落拖垮帧率）
  // 召唤飞行：时间与弧高随距离变（远处的飞得高一些，越过中岛与墙架）
  summonFlyBase: 0.25,
  summonFlyPerMeter: 0.05,
  summonFlyMax: 0.8,
  summonArcPerMeter: 0.25,
  summonArcMin: 0.3,
  summonArcMax: 2.0,
};

// ───────────── 玩家等级与经验（v0.8.0）─────────────
// 经验来源不变：累计完成专辑数（某个专辑第一次全部正确归位计 1 次，之后取回不回退）。
// 每升 1 级给 1 技能点。升到 L+1 级需要的专辑数 need(L) = round(needBase + (needTop − needBase) × (L − 1) / span)，
// 封顶 needTop：前期 3 个专辑就能升级，34 级起固定 10 个（四个技能满级共需 35 点 ≈ 36 级、累计 224 个专辑）。
export const LEVEL = {
  needBase: 3,
  needTop: 10,
  span: 35, // needBase → needTop 均匀摊在 1 → 36 级上
};

// ───────────── 下蹲（v0.8.0）─────────────
// 按住下蹲、松手站起；下蹲后镜头离地上的唱片更近。不改移动速度、不进存档。
export const CROUCH = {
  eye: 0.9, // 下蹲眼高（站立 PLAYER.eye = 1.6）
  rate: 12, // 眼高插值速度（1/s）：约 0.2 s 蹲到位
};

// ───────────── 幽灵技能的小幽灵（v0.8.0）─────────────
export const SPIRIT = {
  color: 0x6fb7ff, // 身体蓝
  belly: 0xd9eeff, // 肚皮浅蓝
  eye: 0x2b2b2b, // 眼睛墨黑
  size: 0.15, // 身体半径（米）
  opacity: 0.88, // 完全显示时的不透明度（半透明才有幽灵味）
  ahead: 0.55, // 备用：出现在玩家视线前方多远（当前从手牌位置出现）
  rise: 0.1, // 备用：比视线高多少
  moveRate: 2.2, // 朝目标位置移动的平滑系数（1/s；v0.9.1 从 3.2 放慢，让幽灵的移动看得清）
  bob: 0.05, // 悬停时的上下浮动幅度
  bobRate: 3.2, // 浮动角速度（rad/s）
  fadeSec: 0.35, // 出现 / 消失的淡入淡出
  holdSec: 1.6, // 全部落地后还在目标处停多久
  // 幽灵打工镜头（v0.9.1）：使用幽灵打工时镜头切到小幽灵附近、跟着它；打完回到玩家视角。
  view: {
    back: 1.5, // 镜头站在小幽灵身后多远（沿目标槽位朝店里的方向）
    up: 0.45, // 比小幽灵高多少
    minY: 1.0, // 镜头高度夹在这个区间里（免得钻进地柜或天花板）
    maxY: 2.6,
    lookAhead: 0.35, // 视线在幽灵前面多远（朝目标槽位方向偏一点，既看得见幽灵也看得见货架）
    posRate: 4.5, // 镜头位置平滑系数（1/s）
    lookRate: 10, // 视线目标平滑系数（1/s）
  },
};

// 提示高亮（M4）：金色，depthTest 关掉 = 穿透遮挡可见
export const HIGHLIGHT = {
  color: 0xffc93c,
  recordScale: 1.1, // 提示① 的高亮盒比唱片略大，露出一圈金边
  recordOpacity: 0.5,
  rowOpacity: 0.26, // 提示② 到「层」
  cellOpacity: 0.36, // 到「专辑格」
  slotOpacity: 0.6, // 到「槽位」
  planeD: SHELF.recGap + 0.004, // 高亮面片贴在标签条板正面再靠前一点
  numW: 0.11, // 7–9 级显示的槽位编号（放在空槽位正中，比槽位编号小面片大一圈）
  numH: 0.073,
  // 提示① 的光柱（v0.9.1）：高亮唱片向上发一根淡黄色光柱，越往上越淡
  beamColor: 0xffe680,
  beamBottom: 0.055, // 光柱底部半径（米）
  beamTop: 0.115, // 顶部半径（往上散开）
  beamHeight: 1.9, // 光柱高度（米）
  beamOpacity: 0.42, // 底部不透明度（向上渐隐到 0）
  recordBorderColor: 0xffe066, // 高亮唱片的边框色（v0.9.1 追评：「高亮唱片时，也高亮唱片的边框」）
  recordBorderOpacity: 1,
  recordBorderW: 0.011, // 边框条宽（米）
  ghostColor: 0x4da3ff, // 「正在被幽灵归位」那张唱片的蓝色边框（v0.9.1 追评）
  // 提示② 的边框（v0.9.1）：高亮区域四周一圈更明显的亮黄色描边
  frameColor: 0xffdb4d,
  frameOpacity: 0.95,
  frameRatio: 0.09, // 线宽 = 高亮区域短边 × 这个比例，夹在 frameMin / frameMax 之间
  frameMin: 0.012,
  frameMax: 0.03,
};

// ───────────── 存档、计时与暂停（M5；v0.8.0 多槽位）─────────────
// 存档格式见 docs/PLAN.md §5.6；写入前会保证物理已落定（不会存下悬在半空的唱片）。
// v0.8.0：3 个槽位（rsr-save-v1-slot1..3）+ 一个「最近使用的槽位」记录；
// 自动存档写进最近使用的那个槽位；旧单键存档（key）首次启动时迁移到槽位 1。
// 存档内容格式没变（version 仍是 1）：技能字段由 restore 兼容老形状。
export const SAVE = {
  key: 'rsr-save-v1', // 旧单键存档（只用于迁移）
  slotPrefix: 'rsr-save-v1-slot', // 槽位键 = slotPrefix + 序号（1 起）
  lastSlotKey: 'rsr-save-slot', // 最近使用的槽位（1..slots）
  slots: 3,
  version: 1,
  autoSec: 30, // 每 30 秒自动保存一次
  afterPlaceSec: 2, // 每次归位 / 取回 / 摆放后，节流这么久再存
  retrySec: 0.25, // 还有唱片没落定时，隔这么久再试
  maxSettleSteps: 600, // 强制保存（手动 / 页面隐藏）时最多推进多少步物理把没落定的唱片落定
};


// ───────────── 难度（v0.9.0）─────────────
// 只改两件事：唱片散落范围（用哪套离线布局）与开场动画。行走 / 手牌 / 拾取距离 / 技能 / 计时全部不变。
// 布局与难度的对应在 main.js 里按布局 id 前缀绑定（q1 / q2 = 地震，g1 = 大风，s1 = 狂风，t1 = 龙卷风）；
// 「换一批」只在有多套布局的难度（地震）下可用。
export const DIFFICULTY = {
  key: 'rsr-difficulty', // 记住上次选的难度（localStorage，不属于存档）
  default: 'quake',
  levels: [
    { id: 'quake', label: '地震', blurb: '唱片掉落在原槽位附近' },
    { id: 'gale', label: '大风', blurb: '唱片被吹落到自己那面货架前' },
    { id: 'storm', label: '狂风', blurb: '门被吹开，唱片跨货架散落' },
    { id: 'tornado', label: '龙卷风', blurb: '唱片满屋都是，1 号唱片位置不明' },
  ],
};

// ───────────── 开场动画（v0.9.0）─────────────
// 3200 张唱片从「整齐的槽位」沿解析路径飞到「布局位姿」，不重跑物理；播完再把物理世界摆到布局位姿。
// 开新局 / 重新开始 / 换一批都播；读档不播。点一下画面或按空格 / 回车跳过。
export const INTRO = {
  hint: '点击画面或按空格跳过开场',
  hintTouch: '点一下画面跳过开场', // 触屏上没有空格键，别提它
  skipGuardSec: 0.4, // 刚开始这么久内不响应跳过（免得「补锁鼠标」的那一下把动画跳了）
  flyMin: 1.1, // 单张飞行时长下限（秒）
  flyMax: 2.0, // 单张飞行时长上限（秒）
  flyPerMeter: 0.06, // 飞得越远飞得越久：时长 = clamp(flyMin + 距离 × flyPerMeter, flyMin, flyMax)
  stagger: 3.0, // 起飞时刻铺开的范围（秒）
  tail: 0.9, // 最后一张落地后再留这么久（门在这段时间里关上）
  // 各难度的演出参数
  kinds: {
    // 地震：抖动从震中向外扩散，唱片从货架上掉到面前
    quake: {
      path: 'drop',
      wave: 'epicenter',
      bulge: 0.35, // 路径中段朝货架外鼓出多少（米）
      lift: 0.15, // 控制点抬高多少（米）
      turns: 1, // 途中额外翻几圈（整数圈，落点朝向才严丝合缝）
      door: { rattle: 0.05, hz: 11, decay: 0.8 }, // 门关着，只是被震得晃几下
      shake: { amp: 0.05, roll: 0.02, hz: 13, decay: 0.9 }, // 场景和镜头一阵抖动
    },
    // 大风：门被吹开一条缝，唱片成片被吹落到本面前方
    gale: {
      path: 'blow',
      wave: 'door',
      push: 0.6, // 路径中段朝货架外推出多少（米）
      lift: 0.5,
      turns: 1,
      door: { open: 0.5, at: 0.15, openSec: 0.4, flutter: 0.03, closeSec: 0.9 },
      shake: null,
    },
    // 狂风：门突然被吹开，唱片被大面积吹到别的货架前
    storm: {
      path: 'blow',
      wave: 'door',
      push: 1.2,
      lift: 0.9,
      turns: 2,
      door: { open: 1.65, at: 0.1, openSec: 0.25, flutter: 0.05, closeSec: 0.9 },
      shake: { amp: 0.012, roll: 0.006, hz: 7, decay: 1.2 }, // 门被撞开那一下的轻微震动
    },
    // 龙卷风：门大开，唱片被卷起绕屋一圈后四散落地
    tornado: {
      path: 'swirl',
      wave: 'random',
      swirlTurns: 1.25, // 绕店中心转几圈
      hump: 1.6, // 飞行中段抬高多少（米），越过中岛
      turns: 2,
      door: { open: 1.9, at: 0.1, openSec: 0.35, flutter: 0.06, closeSec: 0.9 },
      shake: null,
    },
  },
};

// ───────────── 升级光环（v0.9.1 追评）─────────────
// 升级时角色周围升起一圈光环（地面 → 头顶，逐渐放大淡出）。
export const LEVELFX = {
  color: 0xffd84a,
  dur: 1.05, // 一圈升起的时间（秒）
};

// ───────────── 通关庆祝与结算（v0.9.1 追评）─────────────
// 全部归位后：镜头绕店一圈 → 小幽灵拿礼花筒连放礼花（表情变化）→ 木板结算界面（礼花不停）。
export const FINALE = {
  orbitSec: 6.5, // 绕店一圈
  orbitRadius: 6.6, // 绕行半径（店里 24×16，墙架面约 ±11.8 / ±7.8）
  orbitHeight: 3.3, // 绕行时镜头高度
  orbitLookY: 1.2, // 绕行时看店中心这个高度
  moveSec: 0.9, // 绕完移到舞台机位
  stage: {
    cam: [0, 1.82, 2.1], // 舞台机位（中间过道，正对两座中岛之间）
    look: [-0.55, 1.8, 0], // 看向左前一点 → 小幽灵落在画面右 1/4
    spirit: [0.55, 1.86, 0], // 小幽灵站位
  },
  burstEvery: 0.72, // 每隔多久放一发礼花
  faceEvery: 0.72, // 每隔多久换一次表情
  settleDelay: 1.4, // 进入舞台后多久弹出结算木板
  confetti: 170, // 礼花碎片数量
  gravity: 7.5,
};
