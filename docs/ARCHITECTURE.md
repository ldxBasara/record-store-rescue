# 震后唱片店 Record Rescue · 架构（按实现回写）

> 状态：M1、M2、M3、M4、M5 落地（2026-12-28），v0.3.0 新增需求批次落地（2026-12-28，见 §11），M6 演示模式落地（2026-12-28，见 §12），M7 触屏与画质档落地（2026-12-28，见 §13），M8 装饰与观感落地（2026-12-28，见 §14），触屏「按下不作业」修复落地（2026-12-29，见 §16），v0.8.0 新增需求批次落地（2026-12-29，见 §17），v0.9.0 难度与开场动画落地（2026-12-30，见 §18），v0.9.1 技能改名 / 幽灵打工镜头 / 演示镜头收敛（2026-12-30，见 §19），**v0.9.1 追加：光柱 / 边框 / 重新开始回主菜单（2026-12-30 晚，见 §20）**。规划见 `docs/PLAN.md`，本文只记「实际怎么做的」和「与规划的偏离」。
> 后续里程碑新增模块时在本文追加对应小节，不整篇重写。

## 1. 模块地图

| 路径 | 职责 | 关键点 |
|---|---|---|
| `src/config.js` | 全部数值 | 尺寸、速度、图集规格、色板；M7 加 `TOUCH`（摇杆尺寸 / 外圈加速阈值 / 拖动阈值）与 `QUALITY`（三档画质 + localStorage 键）；2026-12-29 给 `TOUCH` 加 `longPressMs: 350`（触屏长按多久才算「按住连续作业」）；v0.8.0 重排 `SKILLS`（四个技能各自的等级上限、提示时长 / 冷却的 base → top、幽灵张数与冷却）并新增 `LEVEL`（等级曲线参数）、`CROUCH`（下蹲眼高与插值速度）、`SPIRIT`（小幽灵的尺寸 / 颜色 / 淡入淡出）、`SAVE` 的三槽键与 `DEMO.password` / `DEMO.view`；逻辑代码里不写魔法数字 |
| `src/util/rng.js` | 确定性随机 | `mulberry32` / `hash32` / `pick` / `randInt` / `shuffle` |
| `src/data/catalog.js` | 480 专辑、160 作者、16 类型 | 种子 20261228；`label = '#' + 三位编号`；`first` = 首张唱片的全局序号 |
| `src/data/layout.js` | 8 个货架面、480 格、3200 槽位 | 面局部坐标、槽位位姿、射线解析、碰撞 AABB；M3 加 `rayShelf`（射线 × 货架整体正面，含遮挡判定）；v0.3.0 加收银台碰撞体（`COUNTER`）；M8 加装饰碰撞体（`decorColliders()`，63 个） |
| `src/gfx/pixel-art.js` | 32×32 像素封面（纯数据，Node 也能跑） | 18 种母题、像素字体、`albumPalette`、`drawPixelText`、`uvOf`、图集数据 |
| `src/gfx/cover-atlas.js` | 封面图集贴图 + `uvRect` | 数据翻行后才交给 `DataTexture`（见 §4） |
| `src/gfx/label-atlas.js` | 480 条专辑标签（canvas 贴图） | 192×40：像素编号 + 中文专辑名 / 作者 |
| `src/gfx/toon.js` | 卡通着色与描边 | 4 阶色阶贴图（档位导出成 `GRADIENT_STEPS`，装饰烘焙光照时读同一份）；按真实尺寸铺 UV 的 `boxGeometry`；反向壳描边 `outlineGeometry`（M8 起描边由 `room.js` / `decor.js` 各自合成一个网格，`addOutline` 已删） |
| `src/gfx/textures.js` | 木地板 / 木纹 canvas 贴图 | 地板横向无缝 |
| `src/gfx/room.js` | 房间外壳、8 个货架面、标签、展示牌 | 同材质几何合并成一个网格；M8 起护墙板 / 梁 / 门框与货架木件的描边合成一个 `room-outline`（省 1 次 draw call，装饰描边也并进来） |
| `src/data/decor.js` | 装饰与绿植的摆放表（M8，纯数据） | 22 盆绿植 + 13 类装饰的位置 / 朝向 / 种子 / 尺寸；`decorColliders()` 生成 63 个碰撞体（圆台用「十」字两盒近似）；`DECOR_COUNTS` 给复核脚本与文档对数 |
| `src/gfx/decor-geometry.js` | sculta 模型的内联几何（生成物，勿手改） | 7 个模型 14 个部件（花盆、吊篮盆、提灯、和纸灯罩、纸灯笼、招财猫），base64 位置 / 法线 / 索引；`node tools/sculta-to-geometry.mjs` 重新生成 |
| `src/gfx/mesh-builder.js` | 顶点色网格拼装器（M8） | 把很多带变换 / 颜色的小几何体攒成一个网格；`doubleSided` 把背面也烘进几何（薄叶片共用 FrontSide 材质）；`tintByHeight` 做发光体的上下渐变 |
| `src/gfx/plants.js` | 绿植的叶片与茎干（M8，程序化几何） | 8 个品种：琴叶榕 / 橡皮树 / 散尾葵 / 龟背竹 / 虎尾兰 / 多肉 / 绿萝 / 波士顿蕨；叶片是「中脉 + 左右两半」条带，正反两面都烘进几何 |
| `src/gfx/decor-art.js` | 装饰贴图图集（M8，1024² canvas） | 18 张像素海报（真实专辑封面放大 4 倍）、3 块竖版黑板、暖帘、门垫、一块纯白（发光体的 UV 指到它）；v0.8.0 去掉试听台与收银台的两块文字招牌（`drawSign` 与两个 `ART_RECT` 已删，图集位留空） |
| `src/gfx/decor.js` | 装饰与绿植的渲染（M8） | `buildDecor(gfx, catalog)` → 2 个网格：`decor`（落地 / 台面道具 + 枝叶，投影）与 `decor-art`（贴图面片 + 发光体 + 天花板装饰，光照烘进顶点色）；装饰描边并进 `room-outline`；返回 `stats`（三角形数、天花板包围盒） |
| `src/gfx/records.js` | 3200 张唱片 | 盒体 + 封面两个 InstancedMesh 共用实例矩阵；v0.3.0 盒体只留四个侧面、背面单独一个 `record-backs` InstancedMesh（背面图集）；`setPose` / `hide` / `poseOf` / `isHidden` |
| `src/gfx/back-art.js`、`src/gfx/back-atlas.js` | 唱片背面（v0.3.0） | 按专辑出图：曲目列表（10 首两列 / 5 首一列）+ 厂牌圆标 + 条码，配色取自专辑调色板；32×32 像素、1024² 图集（30×30 格用 480）；`flipRows` 翻行后才交给 `DataTexture`（同 §4） |
| `src/gfx/turntable.js` | 收银台上的唱片机（v0.3.0） | `buildTurntable(gfx, coverAtlas)` → `{ base, disc, arm, sleeve, setDiscLabel, setSleeve, update }`；唱盘并入静态网格、只有唱片单独转（33⅓ 转）；唱臂播放时落在唱片上、暂停时摆到外面 |
| `src/gfx/outside.js` | 玻璃门与门外街景（v0.3.0） | 街景 / 地面图集、玻璃贴图、`buildOutside`、`buildDoorGlass`；门外是封闭盒子（地面 + 左 / 右 / 后三面墙），接住所有斜着穿过门洞的视线 |
| `src/audio/music.js` | 旋律合成（v0.3.0） | `composeTrack` + `createMusic`（`play` / `stop` / `pause` / `resume` / `setPaused` / `renderOffline` / `playing` / `sounding` / `state` / `loops` / `spec`）；确定性程序化作曲，WebAudio 振荡器 + 包络，无噪声源 |
| `src/game/turntable.js` | 唱片机玩法（v0.3.0） | `insert` / `eject` / `toggle` / `step`、邻近判定（≤ 2.4 m）、`hudInfo`、`serialize` / `restore` / `reset`；上一曲 / 下一曲只在同专辑的曲目里循环 |
| `src/gfx/slots.js` | 槽位框（实例色 = 空 / 正确 / 错误）、槽位编号小面片、「已整理」标记 | 三个 InstancedMesh；`setSlot(s, kind)` / `setDone(cell, done)` |
| `src/gfx/ghost.js` | 准星所指空槽位的半透明唱片影子 | 场景里 6 个半透明材质之一（另 5 个：玻璃门、提示①高亮盒、提示②原位面片、提示②编号面片、v0.8.0 的小幽灵）；绿 `4f9d4a` / 红 `d9534a` |
| `src/gfx/spirit.js` | 幽灵技能的白色小幽灵（v0.8.0；v0.9.1 追评重塑：白布圆头 + 波浪下摆 + 两只小手 + 顶点色表情 + 礼花筒；v0.9.2 `setFacingYaw`） | 1 次 draw call 的程序化网格（`LatheGeometry` 圆头布裙 + 两只球手 + 全部顶点色的脸；`setFace` 换表情时整块重建）；`appear` / `setTarget` / `release` / `hide` / `update` / `setFacingYaw`；默认跟镜头的水平朝向（脸朝玩家），`facing` 非 null 时面朝固定方向（幽灵打工面朝货架）、不投影不描边、`renderOrder 12`；`transparent` + `opacity 0.88 × alpha`，但 `depthWrite: true`；平时 `visible = false` |
| `src/gfx/highlight.js` | 技能高亮：提示① 的金色透视盒、提示② 的高亮面片 + 槽位编号面片 | 都关 `depthTest`（穿透遮挡）；`targetGranularity(level)`；编号面片复用 `slots.js` 的 `numTex`，UV 以原始值为基准 |
| `src/game/skills.js` | 等级 / 技能点 / 四个冷却 / 提示①② / 召唤 / 幽灵 / 加点（v0.8.0 重写） | 四个技能各 1 级起步、各有等级上限（提示① ② 各 10、召唤 9、幽灵 10），提示的显示时长 / 冷却按**该提示自己的等级**线性取值；技能点 = (玩家等级 − 1) − 已用点数，等级由累计完成专辑数经 `level.js` 推出；幽灵队列 `ghostJobs` + `transit[]`（已被幽灵接手）+ `ghostFlying`，`castGhost` / `ghostBusy` / `isTransit` / `flushGhost`；`serialize` / `restore` / `reset` / `clearTransient` 给存档与重开用，`restore` 兼容 v0.7.1 老档的 `hint` 字段；M6 加 `setDemo(on)`（演示期间技能不可用；结束时把演示代劳完成的专辑记为「已计过」但不加累计数） |
| `src/game/level.js` | 玩家等级曲线（v0.8.0，纯函数） | `needFor(L)` / `albumsForLevel(L)` / `levelOf(count)` / `levelProgress(count)` → `{ level, need, done, left }`；`need(L) = round(3 + 7 × (L − 1) / 35)`，1–3 级各 3 个专辑，34 级起固定 10 个；不碰任何运行状态 |
| `src/game/save.js` | 存档快照 / 校验 / 读写 / 应用（v0.8.0 三槽位） | 键 `rsr-save-v1-slot1..3` + `rsr-save-slot`（最近使用）；`write` / `read` / `clear` / `lastSlot` / `setLastSlot` / `list` / `describe` / `migrate`（旧单键 `rsr-save-v1` 迁到槽位 1）；快照多一个只给列表用的 `meta`（`ok` / `bad` / `total` / `level` / `layoutName`）；内容格式与版本号不变，校验不过时 `apply` 不动世界 |
| `src/data/quake-layout-b.js` | 第二套震后布局（生成物，勿手改） | `q2-8744004f`，种子 20261229；`node tools/quake-sim.mjs --seed=20261229 --tag=q2 --out=src/data/quake-layout-b.js` |
| `src/gfx/renderer.js` | renderer / 场景 / 相机 / 灯光 / 阴影 | 竖屏放宽视场角；M7 加 `setQuality({pixelRatio, shadow, outline})`（像素比上限、`sun.castShadow` 开关、遍历场景隐藏 `*-outline` 网格）；M8 导出 `LIGHT`（装饰烘焙天花板光照时读同一份，保证两处一致） |
| `src/game/player.js` | 第一人称行走 + 解析碰撞 + 下蹲眼高插值（v0.8.0） | 玩家是幽灵，不进物理世界；`state.crouch` 为真时眼高在 `PLAYER.eye`（1.6 m）与 `CROUCH.eye`（0.9 m）之间按 `CROUCH.rate` 插值 |
| `src/game/state.js` | 唱片状态字节 | 0 地面 / 1 手牌 / 2 槽位正确 / 3 槽位错误 |
| `src/game/hand.js` | 手牌栈 | 最多 10 张，栈顶 = 当前；`push` / `pop` / `rotateTo` / `rotate(dir)` / `clear` / `restore` / `has`；v0.8.0 加 `remove(r)`（幽灵从手里取走某一张，不在手里返回 false） |
| `src/game/shelf.js` | 货架占用模型 | 槽位 s 的正确唱片就是唱片 s；`place` / `lift` / `isDone` / `stats{ok,bad,albums}` / `reset` / `restore` |
| `src/game/flights.js` | 拾取 / 摆放飞行的渲染插值 | 飞行中的唱片不进物理世界；`clear()`；M6 加 `startPath()`（折线路径：依次经过若干点，途经点不停顿，姿态在路程走到 `rotEnd` 时转到位） |
| `src/game/demo.js` | 演示模式（M6；v0.8.0 镜头跟随 + 入口改密码门） | 地上未正确归位的唱片逐张飞回正确槽位；目标槽位被错放占着先弹开；1× / 4× / 16× 三档；随时停止（当前这张立刻落位）；演示期间关掉拾取与技能、不计时；跑完自动停；`start` / `stop` / `cancel` / `cycleSpeed` 是作用域函数（见 §6 的坑）；v0.8.0 加 `view()`——返回镜头该站哪（目标槽位正前方 `DEMO.view.dist`、抬高 `lift`、夹在 `minY` / `maxY`）与该看哪（正在飞的那张，弹开阶段看被弹开的那张），没有正在处理的那张时返回 `null`；V / B 演示键已删，入口改到暂停菜单的密码门 |
| `src/game/actions.js` | 动作节拍：拾取 / 取回 / 摆放 / 丢弃 / 轮换 + 模式锁定 | 0.12 s 一拍；`target` 给调试 / HUD；M6 加 `setEnabled(false)`（演示期间关掉全部作业并收起影子） |
| `src/physics/statics.js` | 地板 / 墙 / 货架的静态碰撞盒 | 离线模拟与运行时共用同一份 |
| `src/physics/world.js` | Rapier 世界：3200 个刚体、冻结 / 局部解冻、落定重冻、准星射线 | 没有活跃刚体时完全不步进；`reset(poses, state)` 整批重置、`settle(maxSteps)` 存档前把没落定的推进到落定；M6 起 `take(r, thaw)` 第二个参数为 false 时只拿走不解冻周围 |
| `src/physics/pick.js` | 准星目标解析 | 地上唱片（Rapier 射线）与架上槽位（解析）取最近；`area` 区分槽位 / 标签条 / 展示牌 / 货架体 |
| `src/data/quake-layout.js` | 内联的震后布局（生成物，勿手改） | base64 → `Float32Array(3200×7)`，由 `tools/quake-sim.mjs` 写 |
| `src/util/base64.js` | base64 ↔ 字节 / Float32Array / Int16Array / Uint8Array | 浏览器与 Node 通用 |
| `src/input/pointer.js` | 键鼠、鼠标锁定、锁定失败退回拖动、触屏作业 | 每帧 `poll()` → 读 `state` → `endFrame()`；G 丢弃、Q / E / 滚轮轮换、1 / 2 / 3 技能、Tab / Esc 暂停（`state.pause`）；失焦清键与按住；v0.3.0 锁定改成状态机（想锁 → 重试 → 抖动补锁 → 全失败只给提示 → 点画面补锁，触屏不锁，`exitUntil` 区分「自己主动放开」与「玩家按 Esc」），F / P / Z / X 走 `state.player`；M6 曾加 `state.demo` / `state.demoSpeed`（V / B），**v0.8.0 已删**（演示入口改到暂停菜单的密码门）；M7 加画布上的 `touchstart / touchmove / touchend / touchcancel`（`passive: false` + `preventDefault`，只认第一根手指，6 px 阈值转视角并取消作业）、`setStick()`（与键盘相加后夹到 [-1, 1]）、`holdDrop(on)`（HUD 丢弃按钮按住连续丢）；2026-12-29 触屏改成 `pending / hold / drag` 三态状态机（按下不作业，见 §16），加 `state.tap` 轻点边沿；v0.8.0 加 `state.crouch`（左 Ctrl / C / HUD 按钮，按住下蹲松手站起，`holdCrouch(on)` 给 HUD 用）、技能键 `Digit4`（幽灵）、按住 Ctrl 期间的 `setGuard`（挂 / 摘 `beforeunload` 离开确认）与 `CTRL_SWALLOW`（吞掉能拦的 Ctrl 组合键；Ctrl+W / T / N 拦不了，只能靠离开确认兜底） |
| `src/input/touch.js` | 虚拟摇杆（M7） | `createStick(root, knob)` → `{x, y, sprint, active}`；自己听 touch 事件（`passive: false`），落在摇杆上的手指不会传到画布；`y` 向上为正 = 前进，推到外圈（≥ 0.85）= 加速 |
| `src/ui/hud.js` + `style.css` | 准星、开始 / 暂停面板、进度条、手牌栏、技能按钮、常驻按钮、短提示、调试信息 | `setProgress({ok,bad,total})`；`setSkills` / `renderSkillPanel`；`setPausePanel(open, info)`；`setStartMode({loaded, elapsedMs, ok, total, note})`；`formatElapsed`；`armConfirm`（破坏性操作上膛）；手牌栏格可点击；v0.3.0 加 `#lockHint`（未锁定常驻提示）与 `#player`（唱片机控制条 `#plNow` / `#plInsert` / `#plPlay` / `#plPrev` / `#plNext`，只有内容变了才动 DOM）；M6 加 `setDemo({running, speed, remaining})`（v0.8.0 起入口按钮是 `#demoEntryBtn`，另带 `#demoSpeedBtn` / `#demoInfo`）；M7 加 `#handMeta`（栈顶那张的「专辑名 · 作者 · 类型」，≤560px 隐藏）、画质三档按钮（`setQuality(id)` 高亮）、`setTouch(on)`（显示摇杆与右上角暂停、给 body 加 `touch` 类）、丢弃按钮改成「按下即丢 + 按住连续丢」（`pointerdown` / `pointerup` + 「上膛」标记吃掉松手补发的 click）；v0.8.0 加左上角等级框（`setLevel({level, need, done})` → `#levelText` + `#levelCells` 小格子）、准星下方白色升级提示（`levelUp()`，2.6 s 后自动隐藏）、密码门（`openGate` / `closeGate` / `isGateOpen`；4 个 `span` 输入框 + 12 个小键盘按钮，**页面里 0 个 `input` / `textarea`**；实体键盘用捕获阶段 + `stopImmediatePropagation` 拦下数字键 / 退格 / Esc / Tab）、三槽存档列表（`slotRows` + `updateSlotRow`，删除要 `armConfirm` 两次确认）、触屏「下蹲」按住按钮、暂停面板重排成技能 / 存档 / 设置 / 操作说明四块（`#keysHelp` 与 `#keysHelpTouch` 按 `body.touch` 切换，「继续」吸在 `.resume-bar` 米色底栏上） |
| `src/main.js` | 启动与主循环 | `?debug=1`、`?auto=1`、`window.__rsr`；`setPause(open)` 打开暂停面板即暂停（跳过玩家 / 动作 / 飞行 / 物理 / 技能更新与计时，只渲染）；`requestSave(force)` / `loadSave(manual)` / `restart()` / `swap()`；`LAYOUTS` 两套预置布局；v0.3.0 接线 `backAtlas` / `turntableView` / `music` / `turntable`、暂停联动音频、锁定提示；M6 接线 `demo`（帧循环里 `demo.update` → 停止那一帧存一份档 → `actions.setEnabled(!demo.running)`；演示期间不计时、不自动存；读档 / 重开 / 换一批先 `demo.cancel()`）；M7 接线摇杆（`input.setStick(createStick(...))`）、首次 `touchstart` 时 `hud.setTouch(true)`、`applyQuality(id, write)`（读 / 写 `localStorage['rsr-quality']`，启动时应用记住的档位；`window.__rsr` 暴露 `applyQuality` / `QUALITY` / `quality` / `touchMode`）；v0.8.0 接线 `spirit`（帧循环里 `spirit.update(dt)`）、`castSkill(k)`（键盘 1–4 与 HUD 按钮共用）、`saveToSlot` / `deleteSlot` / `loadSave(manual, slot)`、启动时 `save.migrate()`、演示镜头 `applyDemoView(dt)`（`demo.view()` + 位置 / 视线各自指数平滑，从玩家当前镜头起步、演示一停就交还给玩家）、密码门开着时 `inp.pause` 不切暂停（`hud.isGateOpen()`）、幽灵忙时推迟自动存档 / 强制存档先 `skills.flushGhost()`、幽灵忙时不让开演示；`window.__rsr` 新暴露 `spirit` / `startDemo` / `stopDemo` / `saveToSlot` / `deleteSlot` / `castSkill`，`toggleDemo` 已删 |
| `src/gfx/door-swing.js` | 门扇开合（v0.9.0） | `doorSwing`（共享 `angle` uniform + `hinge`）、`patchDoorSwing(material)`（顶点着色器补丁：`aLeaf ≠ 0` 的顶点绕各自门轴转，位置与法线一起转）、`tagLeaf(geometry, leaf)`、`ensureLeaf(list)`（合并前给缺标记的几何补 0）；约定 `uDoorAngle` 为正 = 朝店里开，两扇镜像 |
| `src/game/intro.js` | 开场动画（v0.9.0） | `createIntro({ layout, records, camera, canvas, hud, onSkipPress, onDone })` → `begin(kindId, poses, hint)` / `update(dt)` / `skip()` / `cancel()` / `running` / `progress` / `seconds`；解析路径插值（`drop` / `blow` 二次贝塞尔、`swirl` 绕店中心极坐标）、门角 `doorAt(t)`、镜头抖动 `shake()`；跳过监听只在画布上或已锁定鼠标时响应，且开场 0.4 s 内不响应；`onSkipPress` 让输入层别把这一下按下算成作业 |
| `src/data/wind-layout-gale.js` / `-storm.js` / `-tornado.js` | 风灾三档布局（v0.9.0，生成物，勿手改） | `g1-23412b6d` / `s1-ad71eb7c` / `t1-15d50162`；`node tools/wind-sim.mjs --mode=gale|storm|tornado`（各带 `--seed` / `--tag` / `--out` / `--bin` / `--no-write`）；裸位姿在 `tools/out/wind-*.bin` |
| `tools/wind-sim.mjs` | 风灾布局离线生成（v0.9.0） | 目标区域撒点（随机顺序吸附 + 空间哈希，同层最小间距 0.2 m，分层起始高度差 0.035 m）→ 物理沉降 → 8 轮推离松弛 → 90 步收尾 → 导出；参数在 `PHYS.wind`，门口 `x[5.8,9.2] z[6.2,8.0]` 留空 |
| `tools/verify-v090-*.js` | v0.9.0 的内置浏览器验收脚本 | `-a.js` 难度三态 / 开场 / 守卫 / 跳过 / 门 / 播完对齐 / 散落范围；`-b.js` 地震抖动 / 狂风门 / 存档记难度 / 老档兼容 / 换一批 / 面板两次点击 / 读档不播 / 性能；`-c.js` 面板按钮落点诊断；`-d.js` 静止像素差 + 六档视口 + 触屏三档 + 开场提示不压任何元素；`-e.js` 触屏开场；`-f.js` 未锁定 / 锁定点画面跳过 + 开场中 Esc → 继续；`-g.js` 跳过那一下会不会算作业；`-h.js` / `-h2.js` 给自动化入口准备无存档起点。`tools/debug-v090-click.js` / `-click2.js` 是本轮的诊断脚本 |
| `tools/build.mjs` | esbuild 单文件打包 + 产物自检 | |
| `tools/check-layout.mjs`、`tools/check-covers.mjs`、`tools/check-slots.mjs` | 布局 / 封面 / 槽位解析断言 | `check-slots` 是 3200 槽位 × 两条射线的全量校验 |
| `tools/quake-sim.mjs`、`tools/lib/obb.mjs` | 离线地震模拟 + OBB 穿插计算 | `--no-write` 只跑不写；`--seed` / `--tag` / `--out` / `--bin` 生成另一套布局（不给 `--out` 就直接退出） |
| `tools/check-poses.mjs` | 位姿快照的穿插 / 越界复核 | 离线布局与运行期导出共用；`--strict` 按 1% 线判不合格 |
| `tools/serve.mjs` | 本地静态服务（127.0.0.1:8791） | 开发端点 `POST /__dump?name=…` 把运行期位姿写到 `tools/out/` |
| `tools/verify-m3*.js` | M3 的内置浏览器验收脚本（`run_script` 的函数体） | 整辑标记 + record 模式 / 像素探针 / 多视口 / 错放回归 |
| `tools/verify-m4.js`、`tools/verify-m4-num.js`、`tools/verify-static.js` | M4 的内置浏览器验收脚本 | 技能 / 编号面片点阵探针 / 静止帧像素差（M4 的面板与多视口脚本已在 M5 被 `verify-m5-*` 取代并删掉） |
| `tools/verify-m5*.js` | M5 的内置浏览器验收脚本 | `verify-m5.js` 存档往返 / 暂停 / 计时 / 重开 / 换一批 / 损坏存档；`verify-m5-reload*.js` 真刷新往返；`verify-m5-panel.js` 面板与技能点；`verify-m5-viewports.js` 八档视口（含视口模拟自检）；`verify-m5-autosave.js` 30 秒周期 |
| `tools/check-backs.mjs`、`tools/check-music.mjs` | v0.3.0 的离线断言 | 背面：480 张两两不同 + 确定性重画 + 图集占用；旋律：3200 首互不相同 + 调式 / bpm / 音符数 / 强拍落和弦音 / 末音回主音 / 跳进上限 |
| `tools/verify-v030-*.js` | v0.3.0 的内置浏览器验收脚本 | `verify-v030-lock.js` 鼠标锁定 8 步（要用不带 `?auto=1` 的地址，脚本自己点「开始」）；`verify-v030-static.js` 静止帧；`verify-v030-viewports.js` 八档视口 |
| `tools/check-globals.mjs` | 裸引用 window 原生方法的检查（M6） | 用 esbuild 的 `define` 把 `stop` / `start` / `open` / `close` / `print` / `find` / `focus` / `blur` / `scroll` / `alert` … 替换成哨兵标识符（只替换未被局部声明遮蔽的裸引用），再在产物里找哨兵；`btoa` / `atob` 在白名单里 |
| `tools/verify-m6*.js` | M6 的内置浏览器验收脚本 | `verify-m6.js` 弹开 / 禁用 / 三档 / 停止一致 / 读档；`verify-m6-b.js` 跑完自动停 + 不给技能点；`verify-m6-b2.js` 演示期间唱片机；`verify-m6-b3.js` 演示中途重开；`verify-m6-static.js` 静止帧；`verify-m6-viewports.js` 八档视口。整段一起跑时宿主会在中途收走页面，所以拆成几个单步 |
| `tools/verify-m7*.js` | M7 的内置浏览器验收脚本 | `verify-m7.js` 触屏出现条件 / 摇杆 / 拖动转视角 / 单击拾取 / 第二根手指；`verify-m7-b.js` 按住连续拾取 / 手牌满提示 / 按住丢弃 / 轮换 / 暂停 / 按住摆放；`verify-m7-c.js` 画质三档 + 存档无关 + 认不出的档位名回默认；`verify-m7-c2.js` / `-c3.js` 刷新后读回与回默认（各要一次刷新）；`verify-m7-static.js` 画质切换前后静止帧；`verify-m7-viewports.js` 触屏 HUD + 画质行八档视口。**`verify-m7.js` 必须是刷新后第一个跑的**（它验「第一次触屏之前摇杆是隐藏的」） |
| `tools/sculta/*.sculta`、`tools/sculta-to-geometry.mjs` | M8 的 sculta 模型与内联转换 | `sculta eval --strict --scene --out x.glb x.sculta` 导出；转换脚本把 GLB 解析成 `src/gfx/decor-geometry.js`（**节点变换要烘进顶点**，见 §6） |
| `tools/check-decor.mjs` | M8 的离线复核 | 数量 / 天花板装饰高度 / 碰撞体在店内且互不重叠 / 两套布局的唱片净空 / 玩家可达性；`--strict` 任何一条不满足就 exit 1。**挪动装饰位置后必须先跑它** |
| `tools/verify-m8.js` | M8 的内置浏览器验收脚本 | 网格与描边宿主 / 包围盒不越界 / 天花板高度 / draw call（平时与最坏情况）/ 画质切换 |
| `tools/verify-v080-*.js` | v0.8.0 的内置浏览器验收脚本 | `-a.js` 等级 / 提示双技能 / 总进度文案 / 去招牌；`-b.js` 下蹲 / 幽灵 / 试听台与收银台实拍；`-c.js` 暂停面板 / 三槽存档 / 密码门 / 演示镜头；`verify-v080-viewports.js` 六档视口 + 触屏三档（**用 `R.setPause(true/false)` 开关面板**，别直接调 `hud.setPausePanel`）；`-e.js` 下蹲距离 / 升级 / 旧档兼容 / 幽灵不弹飞；`-f.js` / `-g.js` 幽灵实拍与屏幕尺寸 / 颜色。`tools/diag-ctrl.js` / `diag-ctrl2.js` / `diag-cooldown.js` 是本轮的诊断脚本（Ctrl 键进不了页面、冷却圈读数） |

## 2. 坐标与换算

- 世界坐标：原点在店中心，X 向右、Z 向前、Y 向上；店 24 × 16 m，墙高 4.2 m。
- 货架面局部坐标：u 沿面朝右（面对货架的人视角）、v 向上、d 朝外（法线）。`d = 0` 是**封面平面**——唱片在槽位里封面所在的平面，射线拾取与槽位换算都以它为准；层板前沿在 `d = +recGap`。
- 槽位：格内上排 k = 0..4、下排 k = 5..9；`slotPose` 给出的位姿是「封面朝外、竖直站立」，中心在封面平面后半个盒厚。
- 专辑编号的填充顺序即面的顺序：后墙 14 列 → 左墙 9 → 右墙 9 → 前墙 8 → 中岛 A 背 / 前 → 中岛 B 背 / 前，每面 5 层。
- 射线解析：`rayFace`（射线 × 封面平面）→ `resolveSlot`（面上的点 → 槽位 / 标签条 / 展示牌），不做网格射线检测。
- 玩家碰撞：6 个静态 AABB + 房间矩形，玩家是半径 0.25 m 的圆，移动后分小步推出。

## 3. 渲染约定

- 着色：`MeshToonMaterial` + 4 阶色阶贴图（最近邻，硬边）；半球光打底 + 一盏带阴影的暖色主光；不做色调映射。
- 阴影：`PCFShadowMap`，`autoUpdate = false`，启动时算一次；墙 / 天花板 / 梁不投影，货架木作投影，唱片只接收。
- 描边：反向壳（位置焊接后的平均法线外扩、只画背面），只给护墙板 / 梁 / 门框 / 货架木作；唱片、细线、标签不描边。
- 唱片：盒体去掉 +Z 面，封面面片正好盖上（避免共面闪烁）；盒体侧面墨色、背面米白（顶点色）。封面 UV 用实例属性 `aUvOff` + `onBeforeCompile` 把 0..1 的 UV 映射到图集格子，实例矩阵两个网格共用。
- 图集：封面 2048²（32 px 画面 + 四周 1 px 复制边距，格子间距 34 px，60×60）；`magFilter = Nearest`（保持像素颗粒）、`minFilter = LinearMipmapLinear`、各向异性 4。标签图集 2048²（10 列 × 48 行，线性放大）。
- 展示牌：5 张专辑的格子下排是靛蓝背板 + 封面 quad（复用封面图集）+ 标签 quad（复用标签图集），零新增显存。

## 4. 封面 UV 的方向（踩过）

`pixel-art.js` 的数据是「画面在上」（第 0 行 = 画面最上一行），而 three.js 的 `DataTexture` 不翻转（`flipY = false`）：数据第 0 行落在 v = 0，也就是面片的最下面。所以 `createCoverAtlas` 先把数据行上下翻转一次，再交给贴图；`pixel-art.js` 的 `uvOf` 是按「v = 0 是数据最后一行」推出来的，翻行之后才成立。改图集或换贴图类型时先核对这一点。

## 5. 与规划的偏离

| 规划（`docs/PLAN.md`） | 实现 | 原因 |
|---|---|---|
| 货架 / 地柜 / 中岛用 sculta 建模后内联 GLB | 程序化长方体按 `config.js` 尺寸拼装，同材质合并 | 尺寸与槽位换算严格一致、draw call 少；sculta 留给 M8 的硬表面道具（花盆、收银台、试听台、梯子、招财猫、灯笼骨架、纸箱） |
| 封面编号条写 `#123` | 只写 3 位数字 `123`；`#` 只出现在标签上 | 5 列宽的 `#` 在 2 倍下要 10 px，32 px 的条放不下 `#123`（34 px）；3 列宽的 `#` 在 3×5 网格里读起来像 H |
| 槽位编号（像素数字图集 + 3200 个实例化小面片） | M1 未做，M3 做了 | 归到 M3 与槽位状态着色一起做 |
| 被拿起的唱片设为 `KinematicPositionBased`，飞行走独立碰撞组（`PLAN.md` §5.4 / 风险 18） | 拿起的唱片直接 `setEnabled(false)` 离开物理世界，飞行是纯渲染插值（拾取 0.15 s、摆放 0.25 s）；丢弃时 `drop()` 重新进物理世界 | 飞行唱片不参与碰撞，不会撞飞邻居；省掉运动学刚体的额外求解 |
| 产物预估 3–4 MB（Rapier 约 2 MB） | 实际 4.85 MB（Rapier compat 约 4.2 MB） | 仍在 6 MB 验收线内 |
| `game/rules.js`（归位判定、专辑完成、技能点） | 拆成 `game/shelf.js`（归位 / 整辑，M3）与 `game/skills.js`（技能点 / 技能，M4） | 两个模块各自内聚；技能点依赖「累计完成专辑数」，与架上当前状态不是一回事 |
| PRD 只写「两个技能：提示、召唤」 | 提示是一个等级、① 与 ② **各自独立冷却**（都是「显示时长 + 3 秒」）；② 的高亮跟着**栈顶那张**走；技能点按**累计**完成专辑数给 | 共享冷却会逼玩家在「先看地上」和「先看货架」之间二选一；按当前整辑数给点会让人反复摆放刷点 |
| 技能面板（`PLAN.md` 写的是暂停面板里的一块） | M4 先做成独立 overlay，`Tab` / HUD 按钮打开、打开即暂停 | 暂停面板是 M5 的内容；M4 先把加点流程跑通，M5 再并进去 |
| 读档校验失败「提示并保留旧档」（PRD / `PLAN.md` §5.6） | 启动时发现读不了的存档 → 开始面板写原因 + 清掉旧档；手动「读取存档」不合格时世界保持原样、旧档不动 | 留着旧档会每一局开局都再报一次同样的错 |
| 存档字段（`PLAN.md` §5.6） | 多存 `slotOf`（Int16Array，唱片 → 槽位）与 `skills.everDone` / `spent`；冷却不存（读档清零） | 错放必须靠 `slotOf` 重建占用（状态字节里没有）；不存累计与已用点数，读档后能重复刷技能点 |
| 「换一批」 | 第二套离线预置布局（`q2-8744004f`，种子 20261229），切换后清档；目录与货架不变 | 确定性、可复现，不引入运行时随机生成 |
| 技能面板独立 overlay（M4 的临时做法） | M5 并入暂停面板，`setPanel` 改名 `setPause`；`Tab` / `Esc` / HUD 按钮 / 指针锁定被收走都开它 | 一个面板管暂停 + 升级 + 存档，避免两套 overlay 互相盖 |
| 丢弃用固定初速度 | 初速度随镜头仰角线性取值（0.9–5.2 m/s），方向沿视线但**抛出仰角封顶 30°**（v0.3.0） | 用户 2026-12-28 需求；不封顶的话越抬头飞得越近、还会撞天花板 |
| 唱片背面 3200 张各画一张 | 按**专辑**出图（480 张），同一专辑的唱片共用一张背面（v0.3.0） | 真实唱片的背面本来就是按专辑印的；图集也省一半 |
| 柜台唱片机放在前墙靠门 / 右墙 | 独立的收银台 `x[3.6, 5.4] z[5.0, 5.6]`（v0.3.0） | 前墙靠门那块离最近唱片只有 0.186 m 净空，加碰撞体会和已算好的布局穿插；右墙位置在初始视野之外 |
| 存档字段（`PLAN.md` §5.6） | 加**可选**字段 `turntable`（唱片机里的唱片 + 曲目 + 播 / 停），不升存档版本号（v0.3.0） | 没有这个字段的旧档照常能读；字段在但内容对不上就整份判错 |
| 鼠标锁定 = 请求一次，失败就退回拖动 | 状态机：想锁 → 按 `[0, 180, 600, 1400]` ms 重试 → 抖动自动补锁 → 全失败只给常驻提示 → 点画面补锁（v0.3.0） | 浏览器在用户按 Esc 退出后有一小段冷却，冷却内再请求会被拒 |
| 门外 | 门扇放在墙平面之外 35 mm，门外是封闭盒子（地面 + 左 / 右 / 后三面墙 + 天空色背景）+ 街景贴图（v0.3.0） | 门洞照旧是墙的碰撞范围（走不出去）；盒子接住所有斜着穿过门洞的视线 |
| 演示模式（PRD §8） | 演示只动**地上**的唱片；手牌与唱片机里的不碰；演示期间唱片机照常可用；演示归位**不给技能点**；4× / 16× 限制同时活跃的刚体数（`[600, 60, 20]`） | PRD 只写「未正确归位的逐张飞回」「禁用拾取与技能、不计时」；加速档不限的话 16× 平均只有 51.6 fps |
| 触屏转视角 = 右半屏拖动（PRD §6.2） | 画布上任意位置按住拖动超过 6 px 都转视角（不只右半屏） | 左半屏除摇杆外没有别的触屏操作，放宽不会和「点击 / 按住作业」冲突（6 px 阈值照旧）；右半屏照常可用 |
| 触屏「按住连续作业」 | 触屏拖动 = 转视角并取消作业，所以**不能边按边扫**；按住只在「准星下一直有目标」时连续（对准一摞唱片能把整摞捡光），单层散落处按住只捡 1–2 张 | PRD §6.2 明确「移动超过 6 px 就算转视角，并停止连续动作」；要边按边扫得靠鼠标锁定 |
| 触屏丢弃 = HUD 丢弃按钮（PRD §6.2 写「按住连续丢」） | 按钮改成 `pointerdown` 立刻丢一张 + 按住连续丢；键盘回车 / 脚本 `click()` 仍只丢一张 | 原先只听 `click`，触屏上按住不会连续丢；桌面按住 G 的行为不变 |
| 画质档（`PLAN.md` §6 只写「画质三档」） | 三档 = 像素比上限 2 / 1.5 / 1 + 阴影 + 描边；入口在暂停面板，选择存 `localStorage['rsr-quality']`、**不属于存档** | 画质是设备偏好，不该跟着存档走；切换不重编译材质（阴影用 `sun.castShadow` 开关） |
| 触屏下左侧常驻按钮竖排 | 触屏改成顶部一行，并收起左侧那个「暂停」（右上角已有触屏暂停按钮）；窄屏把唱片机控制条挪到顶部、让出右侧技能按钮那一列；矮屏把摇杆上移 | 八档视口实测：竖排会压到左下角摇杆，唱片机控制条原位置正好压在摇杆上，右上角暂停会被最长文案的进度条盖住 |
| 「鼠标锁定开关」（`PLAN.md` §6 的 M7 行） | 没做独立开关：触屏不锁鼠标（`requestLock` / `attempt` 见到 `state.touch` 直接返回），桌面照旧自动锁 + 失败重试 | 锁定状态机 v0.3.0 已经稳定，加开关要改一整套已验收过的状态机；需要时再单独立项 |
| 13 类装饰的硬表面件都用 sculta 建模（`PLAN.md` §1） | **只有曲面件走 sculta**（花盆、吊篮盆、提灯、和纸灯罩、纸灯笼、招财猫）；试听台 / 纸箱 / 梯子 / 购物篮 / 黑板 / 榻榻米 / 吊扇是程序化长方体与圆柱 | 长方体件用 sculta 建模没有收益（和 `boxGeometry` 等价），还要多一层 GLB 转换；曲面件才需要 sculta 的旋转体与布尔 |
| 天花板装饰也有碰撞体 | 吊篮 / 和纸吊灯 / 纸灯笼 / 吊扇**没有碰撞体** | 唱片丢弃最高只能到 1.5 m、演示巡航 2.8 m，装饰最低点 3.074 m，够不着；加了只会白占物理静态盒 |
| 吊扇转动 | 吊扇**静止不转** | 转起来会破坏「静止画面连续 120 帧像素差 0」这条验收线 |
| 房间与道具描边（各自挂一层描边子网格） | 护墙板 / 梁 / 门框 / 货架木件 / 装饰的描边合成一个 `room-outline` 网格；贴图面片与叶片不描边 | 每层描边 1 次 draw call，M8 的装饰描边再单开一个就超 30 的线；薄片描边会穿模（`PLAN.md` 风险 7） |
| 装饰走实时卡通材质 | 天花板装饰（不接收阴影）的光照**烘进顶点色**并进贴图网格 | 它的光照只有「半球光 + 主光 × 色阶档」这一份、没有阴影，烘出来与实时算的一致，省 1 次 draw call；接收阴影的落地道具仍走实时材质 |
| 装饰位置由离线地震模拟一起算 | 装饰碰撞体**没有进离线模拟**，位置按唱片密度图挑空地，再由 `tools/check-decor.mjs` 复核两套布局的净空 | 两套布局在这些位置本来就空（最小净空 595 / 626 mm），重跑模拟会换掉已验收的布局 |
| 提示① ② 共用一个等级、技能点按累计完成专辑数给（M4 的做法） | **v0.8.0**：四个技能各自升级（提示① ② 各 10 级、召唤 9 级、幽灵 10 级），提示的显示时长 / 冷却按该提示自己的等级线性取值（10 s / 20 s → 30 s / 10 s）；技能点改由**玩家等级**给（每级 1 点，经验 = 累计完成专辑数，升级曲线 `need(L) = round(3 + 7 × (L − 1) / 35)`） | 用户 2026-12-29 需求：提示拆成两个升级、提示时长调高、经验获取加快（前期 3 个专辑升级、后期 10 个） |
| 存档单键 `rsr-save-v1`（重开 / 换一批会清档） | **v0.8.0**：三个槽位 `rsr-save-v1-slot1..3` + `rsr-save-slot`（最近使用）；自动存档写进最近使用的槽位；旧单键存档启动时迁到槽位 1；**重新开始 / 换一批不再清存档**，存档只在槽位行上删（两次确认） | 用户 2026-12-29 需求：存档可以保存多个、任选一个读取；多槽位后「重开即清档」会误删别的档 |
| 演示模式用 V / B 键开关 | **v0.8.0**：入口收进暂停菜单「设置」，要过 4 位密码门（`8888`）；演示期间镜头跟随正在归位的那张唱片（`demo.view()` + `applyDemoView`），玩家不能走动 | 用户 2026-12-29 需求：隐藏演示模式、加 4 位密码、镜头移动并跟随 |
| 试听台与收银台各有一块文字招牌（M8） | **v0.8.0**：两块招牌都去掉（图集位留空） | 用户 2026-12-29 需求 |

## 6. 已知坑

- three r186 起 `PCFSoftShadowMap` 已移除（会退回 `PCFShadowMap` 并告警）——直接用 `PCFShadowMap`。
- `displayRects` 的 v 是**中心高度**（`v0 + pitchV / 2`），不是下边距；写成边距会让展示牌整体下移、被下一层标签条挡住。
- 内置浏览器 `page.keyboard.down('ShiftLeft')` 不会向页面派发事件（`'ShiftRight'` / `'ControlLeft'` / `'AltLeft'` 同样），要用 `'Shift'`（页面收到的 `code` 是 `ShiftLeft`）。
- 后台 bash 任务默认 1 小时上限：静态服务这类常驻进程要显式给长 `timeout_ms`。
- 内置浏览器视口不能改大小：多档视口自检用注入 CSS（`html,body{width/height}` + `body{position:relative}` + 把 fixed 元素改 absolute；≤560px 的档位要手动补 `@media (max-width:560px)` 里的规则，因为视口宽度没变、媒体查询不会触发），再量 `getBoundingClientRect`。
- 内置浏览器里**真实 `mousedown` 之后约 27 ms 会触发 `window.blur`**（宿主把页面焦点收走；键盘事件不受影响，焦点为 false 时也照常派发）。`input` 的失焦处理会清掉按键与「左键按住」，所以「按住 + 键盘」这类组合只能用合成 DOM 事件驱动同一套监听来验收（`canvas.dispatchEvent(new MouseEvent('mousedown', {button:0, clientX, clientY, bubbles:true}))` / `window.dispatchEvent(new MouseEvent('mouseup', {button:0, bubbles:true}))`）。这是验收手段的限制，玩法规则（失焦即清按住）不改。
- 运行期位姿导出：页面里 `fetch('/__dump?name=xxx.bin', { method: 'POST', body: Float32Array })` 写到 `tools/out/`，再用 `node tools/check-poses.mjs tools/out/xxx.bin` 复核穿插；只监听 127.0.0.1，文件名做了白名单校验。
- **贴在货架正面的面片，深度要按「层板前沿」算，不是按「封面平面」算**。面局部坐标里 `d = 0` 是封面平面，层板前沿在 `d = +recGap`（0.018），标签条板占 `[recGap - fasciaT, recGap]`。任何要贴在标签条板正面的东西（印刷标签、`SLOTVIEW.markD`）都必须 ≥ `recGap + 0.001`，否则会被板子整个埋住——M3 的「已整理」标记一开始写成 `markD = 0.002`，实例矩阵缩放是对的、逻辑计数也是对的，但屏幕上根本看不见；只查矩阵 / 计数是查不出来的，**必须读渲染出来的像素**（`?debug=1` 保留绘制缓冲，用 `gl.readPixels` 在投影位置探一小块）。
- 验收「某个东西画出来了」时别只信实例数据：`?debug=1` 下把世界坐标用相机的 `matrixWorldInverse` / `projectionMatrix` 手工投影到屏幕，再用 `gl.readPixels` 读一块像素看颜色直方图，比截图肉眼判断可靠。
- **只靠 `alphaTest` 的面片会被半透明物体盖住**。three.js 先画不透明物体、再画透明物体，`renderOrder` 只在各自列表内部排序；所以一个 `alphaTest` 材质即使 `renderOrder` 更大，也会先于 `transparent` 材质画完，然后被后者整个盖上。要让它压在半透明物体上面，材质必须 `transparent: true`（可以同时保留 `alphaTest`）。M4 的槽位编号面片就是这样被金色高亮面片和绿色影子盖住的。
- **每帧都会被调用的函数里改 UV / 顶点属性，必须以原始值为基准**。M4 的 `highlight.setTarget` 每帧调用，一开始写成在**已经改过的 UV** 上再除一次 10，UV 逐帧漂走、数字一个都看不到。做法：建几何时把原始数组存一份（`baseUv`），并缓存「当前是第几格」，只在变化时重写。
- **带内部滚动的卡片也要按「装得下」来验收**。M4 的技能面板在 640×480（内容 508 > 可视 425）和 360×640（639 > 585）溢出，「继续」按钮被挤到可视区之外，只能滚动才够得着。矮视口 / 窄视口各补一套收紧规则，主按钮加 `position: sticky` 吸底兜底；多视口自检里把「内容高度 > 可视高度」直接算作问题。
- **多档视口的 CSS 模拟不要手抄 `@media`**。窗口固定 1164×655 时，样式表里按窗口判断的 `@media (min-width: 561px)` 会一直生效；手抄一份「等价规则」会漏掉它，测到的根本不是目标尺寸的布局。做法：每次从**原始样式文本**重新解析（`new CSSStyleSheet().replaceSync(原文)`），按目标尺寸把 `@media` 拆开（命中）或丢掉（不命中），再写回 `<style>`；不能直接走当前样式表的 `cssRules`——上一档解算后里面的 `@media` 已经没了，后面每一档都会继承上一档的布局。脚本里加自检（窄档解算成单栏 / 宽档两栏 / 同一尺寸两次解算一致），不然会静默地全档测成同一个布局。
- **行尾全角标点会被浏览器挂在行尾外面不换行**，`word-break: break-all`、`overflow-wrap: anywhere` 都压不住。实测只在「文案刚好比框宽多不到一个标点宽度」时出现（本项目 13 px 字号、框宽 309 px：315 px 那一档挂出 6 px，316 / 319 / 327 px 都正常换行）。所以判「文字被截断」不能只看 `scrollWidth > clientWidth`——要量文字真实占位（`Range.getClientRects()`）有没有越出容器内边界（去掉边框）。规避：把文案拆行，或保证内边距大于一个标点宽度。
- **两个 `onBeforeCompile` 材质源码文本相同会共用同一个编译程序**（v0.3.0 封面图集与背面图集各一个）：必须显式给 `customProgramCacheKey`，否则其中一个会按另一个的 shader 画。
- **「先 push 进数组、之后才合并成一个网格」的写法，push 必须在合并之前**。v0.3.0 的门扇边框 8 块是在 `merged(trim, …)` 之后才 push 的，逻辑上「有」、屏幕上没有。合并完再往数组里加东西不会有任何报错。
- **门外贴图图集里两块区域挨着**时要关掉 mipmap，否则缩小时会互相串色。
- **玻璃门用 `transparent: true` + `depthWrite: false`**（只写 `alphaTest` 的面片会被半透明物体盖住，见上面那条）。
- **验「旧档没有 `turntable` 字段也能读」时，不能人为造「状态字节是 4（在唱片机里）+ 没有 `turntable` 字段」的组合**——那本就不可能存在，会被严格校验拒绝。要先把唱片取出、再删字段。
- **鼠标锁定验收必须用不带 `?auto=1` 的地址**（`?debug=1`），让脚本自己点「开始」按钮走真实的锁定请求路径。
- **作用域里没有同名声明时，`stop` / `start` / `open` / `close` / `print` / `find` / `focus` / `blur` / `scroll` / `alert` / `confirm` / `prompt` 这些标识符不会抛 `ReferenceError`，而是静默调用 window 上的原生方法**。M6 的 `demo.js` 写了 `update() { … if (!begin()) stop('done'); }`，而 `stop` 只是返回对象的属性——于是调到了 `window.stop()`（无害的 no-op），演示永远停不下来；表现是「跑完了但按钮还显示停止演示」，控制台一条错都没有。esbuild 也不报（它假定未声明的标识符是全局）。**对策**：① 要在函数体里互相调用的方法提成作用域函数、对象属性只做引用；② 改完跑 `node tools/check-globals.mjs`。
- **验收脚本里「等某个状态结束」的循环不要只靠页面内的 `setTimeout`**：页面被节流时每次 `sleep(200)` 可能变成 1 秒，循环跑满上限就把 `run_script` 拖超时，错误信息只说「某个 page.evaluate 没返回」，看不出是哪一个。拆成几个单步分别跑，才能定位到是哪一步。
- **内置浏览器里没有真触摸屏，触屏只能靠合成 `Touch` / `TouchEvent` 驱动**（`new Touch({identifier, target, clientX, clientY})` + `new TouchEvent(type, {touches, targetTouches, changedTouches, bubbles, cancelable})`，已实测可用）。两个限制：① 合成 touch **不会产生 pointer 事件**，所以「真手指 → `pointerdown`（`pointerType = 'touch'`）」这段浏览器行为验不了，按钮上的 pointer 路径要用合成 `PointerEvent` 或真鼠标验；② 合成 touch 之后 `input.state.touch` 会一直是 true，会让后面的鼠标验收走「触屏分支」（不请求锁定），脚本末尾要 `canvas.dispatchEvent(new PointerEvent('pointerdown', {pointerType: 'mouse'}))` 复位。
- **这个内置浏览器页面没有系统焦点（`document.hasFocus() === false`），真鼠标一按下按钮，25 ms 后窗口就收到 `blur`**（`window` 和按钮各一次）。`blur` 里会（正确地）清掉「按住」状态，所以「真鼠标按住 HUD 按钮连续丢」在这里验不出来——用合成 `PointerEvent` 驱动同一套监听；真鼠标只验「点一下丢一张」。
- **丢弃按钮的「松手补发 click」不能用时间窗口去重**。一开始写成「松手后 600 ms 内的 click 不算」，结果 600 ms 内的下一次独立点击（连点 / 脚本 `click()`）也被吞掉。正确做法：按压时置「上膛」标记，只让**这一次按压自己的 click** 把它收掉；松手在按钮外（不会有 click）立即清掉；松手在按钮上但 click 迟迟不来（长按菜单等）用 700 ms 定时兜底。
- **判「文字越出容器」时，Range 矩形的纵向高度是字体盒、不是行盒**。`#handMeta` 的 `line-height: 1.3`（12 px → 15.6 px），而 `Range.getClientRects()` 给的是 16.82 px 高的字体盒，上下各超出 0.3–0.9 px；按 0.5 px 容差判会误报「文字越出详情行」。纵向留 2 px、横向必须严格在框里。
- **触屏 HUD 在窄屏 / 矮屏会互相挤压，改动后必须重跑八档视口**（`tools/verify-m7-viewports.js`）：左下摇杆 vs 左侧竖排按钮 / 唱片机控制条 / 手牌栏，右上角暂停 vs 最长文案的进度条，顶部按钮行 vs 唱片机控制条 vs 右侧技能按钮组（技能按钮组是竖排居中，360×640 下上沿到 163 px，比「顶部第二行」还低）。
- **sculta 导出的 GLB 会把几何相同的部件合并成一个 mesh、只在节点上挂变换**（M8 的纸灯笼上下盖、招财猫两只耳朵）。只读 accessor 的话，这些部件会全部落在原点（表现为「灯笼没有盖子」「猫少了两只耳朵」，控制台不报错）。转换脚本必须把节点的平移 / 旋转 / 缩放烘进顶点，法线按逆转置处理。
- **装饰的叶片 / 枝条尺寸不能凭「好看」给，要量包围盒**。M8 第一版散尾葵 / 龟背竹 / 绿萝的叶幅过大，落地装饰的包围盒探到 x = −12.298、z = −8.255（墙在 ±12 / ±8），叶片穿墙。`tools/verify-m8.js` 现在把「不探出墙外」当成硬断言。
- **斜放的道具底棱会探到地面以下**（M8 的梯子、A 字黑板各 4 mm）：旋转后盒子的下棱低于支点。抬高 6 mm 或把板长缩短 6 mm，再量包围盒最低点。
- **贴图面片的长宽比要和图集里的矩形一致**。M8 的立式黑板是竖板（0.64 × 0.86），一开始贴了横版贴图（256 × 192），粉笔字被横向压扁成竖排；改成竖版贴图（192 × 256）并把板面比例对齐。
- **大型盆栽不要摆在出生点正前方**。M8 收银台旁那盆龟背竹一开始放在 (6.15, 5.3)，开局视野被叶子盖掉一半；挪到收银台另一侧 (2.9, 5.3) 后视野干净，两套布局的净空复核仍通过。
- **装饰位置一改就要跑 `node tools/check-decor.mjs --strict`**：它复核数量、天花板高度、碰撞体、**两套**震后布局的唱片净空和玩家可达性。装饰碰撞体没有进离线地震模拟，位置是靠这份复核保证的。
- **`run_script` 在 `file://` 页面不可用**（返回 `BROWSER_PAGE_UNAVAILABLE`）：离线可玩只能用真实 `press_key` / `click` + `query #debug` + 截图取证，别指望脚本。
- **`verify-m5.js` 必须在非触屏页面跑**：触屏模式下 `body.touch #pauseBtn` / `#hudBtns` 被 CSS 隐藏，脚本点的桌面按钮没反应，会报一串假问题；先 `reload` 再跑。
- **合成 `pointerup` 派发到 `window` 时 `e.target` 不是 `Node`**：`b.contains(e.target)` 会抛 `TypeError: Failed to execute 'contains' on 'Node'`（M9 的丢弃按钮松手处理就中招，而且 `armed` 标记没清掉、下一次点击被吞）。按钮的 `pointerup` 要派发到**按钮本身**（与真实手指一致），代码里加 `e.target instanceof Node` 守卫。
- **写「唯一的半透明物体」这类断言前先清点**：M9 清出来场景里有 5 个半透明材质（玻璃门、槽位影子、提示①高亮、提示②原位面片、提示②编号面片），都 `depthWrite: false`。
- **「按下 / 松手」类验收必须等帧之后再读状态**：在派发事件的同一次 `page.evaluate` 里读手牌数，动作还没执行到，读到的是「没变」→ 假通过（触屏「拖动误拿」缺陷就是因此溜过 M7 / M9 验收的）。单帧边沿（`primaryPressed` / `primaryCancelled` / `tap`）会被 `endFrame()` 清掉，必须与派发同一次 `evaluate` 读。详见 §16。

## 7. M2 物理与拾取（2026-12-28）

**离线（`tools/quake-sim.mjs`）**

- 3200 张从各自槽位脱落（沿货架法线向外 0.25–2.2 m/s + 横向 + 角速度，种子 20261228）→ 沉降 140 步 → 8 轮「推离松弛」（用 Rapier 接触流形按法线各推一半，gain 0.6，每轮 6 步收尾）→ 写出 `src/data/quake-layout.js`。
- 静态碰撞体（地板 + 四面墙 + 6 个货架）来自 `src/physics/statics.js`，离线与运行时共用同一份。
- 两次运行布局 id 一致（`q1-f79ffd67`），确定性成立。运行时不跑沉降，只载入 + 冻结。

**运行时（`src/physics/world.js`）**

- 3200 个 `Fixed` 刚体 + 12 mm 厚的碰撞体（模型 10 mm，多出的 2 mm 藏毫米级嵌入）；碰撞分组：唱片 `0x0001ffff`、静态 `0x0002ffff`、射线查询 `0xffff0001`（只命中唱片）。
- `step()`：没有活跃刚体直接返回，**一次都不步进**（幽灵行走的物理零开销来源）。
- `take(r)`：禁用刚体（离开物理世界）+ 解冻它周围半径 0.45 m、上方 0.6 m / 下方 0.25 m 柱体内的唱片 → 局部塌落。
- `drop(r, pose, v)`：重新启用并以给定位姿 / 速度进世界，解冻落点周围。
- 落定重冻：线速度 < 0.03 m/s 且角速度 < 0.5 rad/s 连续 15 帧，或活跃超过 420 步（7 s）就清速度、设回 `Fixed`。
- `castRay` 只查唱片；M3 起再叠一层「射线 × 货架面平面」的槽位解析，两者取最近。

**动作（`src/game/actions.js`）**

- 按下瞬间按准星目标锁定模式（`record` / M3 的 `slot`）；之后每 0.12 s 一拍，**没目标的那一拍跳过、模式保持到松手**；松手或拖动取消即清模式。
- 拾取：唱片离开物理世界 → 状态字节置 1 → 压入手牌栈顶 → 0.15 s 渲染插值飞到手牌位置（同时在飞的超过 3 张就暂停这一拍）。
- 满 10 张：不再拾取，给节流提示（同一类提示至少间隔 1 s）。
- 丢弃（G 或 HUD 按钮）：弹栈顶 → 放到面前 0.55 m、比视线低 0.45 m 处，带 1.1 m/s 初速落进物理世界；按住连续丢；落点若在货架体内就退到更近的位置。

**本轮没验到的**

- 指针锁定模式（真实浏览器里点「开始」后锁定鼠标）下的按住连续拾取：内置浏览器给不了指针锁定，用未锁定分支 + 合成事件覆盖了同一套动作逻辑。
- 运行期塌落只在「抽走压底一张」「捡 10 张再全丢」两种场景下复核过穿插，没有做全量随机压力测试。

## 8. M3 货架与归位（2026-12-28）

**准星目标解析（`src/physics/pick.js` + `src/data/layout.js`）**

- `rayShelf(face, …)`：射线 × 货架整体正面（地柜 + 槽位面 + 顶板 + 两端端板），返回 `{t, u, v, inside}`。`inside = false` 表示打到了货架体但不是槽位面。
- `aim.resolve()` 每帧一次：先取 8 个面里最近的货架命中，再在它之前那一段里查 Rapier 射线（只命中唱片）。**唱片优先于货架；货架挡住后面的唱片；超出 3 m 无目标。**
- 结果 `kind`：`none` / `record`（地上的唱片）/ `slot`（架上的槽位）。`area` 区分 `slot` / `label`（标签条）/ `display`（封面展示牌）/ `body`（货架体）/ `''`（没打到货架）——只有 `area === 'slot'` 才是可操作目标。
- 槽位 s 的正确唱片就是唱片 s（`album.first + k`），所以「放对」只需比较两个整数。

**占用模型（`src/game/shelf.js`）**

- `occupant[s]` / `slotOf[r]` 两张表 + `albumDone[a]`；`stats = { ok, bad, albums }`。
- `place(r, s)`：槽位被占或唱片已在架上就返回 `null`；否则占位、置状态字节 2（对）/ 3（错），并重判所属专辑是否整辑完成（返回 `albumChanged`）。
- `lift(r)`：把架上的唱片（放对的、错放的都算）取下来，回退计数并重判整辑。

**显示（`src/gfx/slots.js`、`src/gfx/ghost.js`）**

- 槽位框：3200 个实例，`MeshBasicMaterial` + 实例色——空 = 原木 `c89b6d`、正确 = 绿 `4f9d4a`、错误 = 朱红 `d9534a`。框线宽 4 mm，画在封面平面外 1.5 mm，唱片放进去后正好压住封面最外沿。
- 槽位编号：3200 个小面片，像素数字图集 1..10（3×5 字体放大 4 倍，`alphaTest`），放在唱片**背后**（`numD = -0.0115`）——槽位空着时看得见，放了唱片不遮封面。
- 「已整理」标记：480 个实例，抹茶绿圆角方块 + 米白对勾，贴在每个专辑格标签条板的右端（面局部 `u = col×cellW + cellW − 0.05`）；整辑完成时缩放 0 → 1，被取回一张就缩回 0。
- 影子：准星对空槽位且手牌栈顶有唱片时显示；绿 = 那张唱片的正确槽位，红 = 错误。`depthWrite: false`、`renderOrder: 10`、不参与阴影——场景里唯一的半透明物体。

**动作（`src/game/actions.js` 重写）**

- 按下瞬间锁定模式：地上唱片 → `record`；**空**槽位 + 手上有牌 → `slot`（摆放）；**已占用**槽位 → `record`（取回）；空槽位 + 空手 → 不锁定。
- 摆放：弹栈顶 → `shelf.place` → 从手牌位置（还在飞就用当前渲染位姿）0.25 s 插值到槽位位姿 → 槽位框着色 + 整辑标记 + 进度刷新。对错都允许。
- 取回：占用槽位按一下（放对的、错放的都行）→ `shelf.lift` → 0.15 s 飞回手牌栈顶，槽位框恢复原木色。
- 轮换：滚轮（监听挂 `window`，鼠标停在 HUD 上也生效）/ Q / E / 点手牌栏某一格；`hand.rotate(dir)`，dir > 0 下一张成栈顶。
- `record` 模式下准星扫过空槽位**不会摆放**（`actRecord` 只在槽位被占时取回）。

**本轮没验到的**

- 指针锁定模式下的按住连续摆放：同 M2，用未锁定分支 + 合成事件覆盖了同一套逻辑。
- 整辑完成 / 取消的播放反馈（音效、动效）留到 M6。

## 9. M4 技能系统（2026-12-28）

**规则（`src/game/skills.js`，数值全在 `config.js` 的 `SKILLS` / `HIGHLIGHT`）**

- 两个技能各 1–9 级、初始 1 级；**手上有唱片才能放**（空手只给提示，不进冷却）。
- **提示①**：把栈顶那张所属专辑里**还在地上**的唱片画成金色透视盒（最多 10 个实例）。显示期间每帧重算（玩家可能已经把其中一张捡走了），地上已经没有了就提前收起。提示「提示①：地上有 N 张 #XXX 的唱片」。
- **提示②**：高亮**栈顶那张**原本该去的货架位置，粒度由 `targetGranularity(level)` 给：1–3 级到「层」、4–6 级到「专辑格」、7–9 级到「槽位」并显示编号。显示期间跟着栈顶走，栈顶换了高亮就换；手里没牌就收起。
- 显示时长 = 2 + 0.75 × 等级 秒；冷却 = 显示时长 + 3 秒，**① 与 ② 各自一份**。
- **召唤**：把地上同专辑的 N = 等级 张召到手上——按到玩家的水平距离升序取前 `min(等级, 手牌空位, 地上张数)` 张：`physics.take`（离开物理世界 + 局部解冻）→ 状态置手牌 → 压栈 → 弧线飞到手牌位置（时长 `clamp(0.25 + 0.05 × 距离, 0.25, 0.8)` 秒，弧高 `clamp(0.25 × 距离, 0.3, 2.0)` 米，越过中岛与墙架）。**架上的（含错放的）召不到**；手牌满了给提示且不进冷却。冷却 = 15 + 等级 秒。
- **技能点**：每完成 5 个专辑得 1 点，按**累计**完成数算——`everDone[a]` 在该专辑第一次整辑完成时置 1，取回不回退，`points = floor(累计 / 5) − 已用`。两个技能满级共 16 点。
- 冷却中再按：提示「冷却中，还要 X 秒」，同一类提示至少间隔 1 秒。

**显示（`src/gfx/highlight.js`）**

- 提示① 的盒子：`InstancedMesh`（10 个实例）、金色 `ffc93c` 透明度 0.5、`depthTest: false` + `depthWrite: false`、`renderOrder: 20`、`frustumCulled = false`——隔着中岛、货架也看得见。
- 提示② 的高亮面片：单位平面按（u 跨度，v 跨度）缩放，贴在 `HIGHLIGHT.planeD = SHELF.recGap + 0.004`（比标签条板正面再靠前，见 §6），透明度 层 0.26 / 格 0.36 / 槽位 0.6。
- 槽位编号面片：复用 `slots.js` 的 1..10 像素数字图集，放在**空槽位正中**（0.11 × 0.073 m）；`alphaTest: 0.5` + **`transparent: true`** + `depthTest: false`、`renderOrder: 21`（不透明材质会被后面的半透明物体盖住，见 §6）；UV 以原始值为基准、只在 k 变化时重写。

**HUD**

- 右侧竖排三个圆形按钮（提示① / 提示② / 召唤）+ 「技能 Tab」按钮；冷却圈是 `conic-gradient` + `--ready`（0 → 1 转满一圈）；状态 class：`skill`（可用）/ `on`（显示中）/ `cool`（冷却中）/ `off`（空手不可用）。
- 技能面板 overlay：点数、两个技能的等级与描述（显示时长 / 冷却 / 粒度按当前等级实时算）、升级按钮（没点或满级时禁用）、继续按钮；`Tab` 或「继续」关闭。窄视口（≤560px）与矮视口（≤620px 高）各有一套收紧规则，「继续」吸底兜底。

**暂停**

- `main.js` 的 `setPanel(open)`：打开即 `paused = true`，主循环跳过 `player.update` / `actions.update` / `flights.update` / `physics.step` / `skills.update`，只渲染；打开时 `input.exitLock()`（面板要鼠标点按钮），关闭时 `input.requestLock()`；`input.onLockChange` 在面板开着时不弹开始面板。M5 会把技能面板并进正式暂停面板。

**本轮没验到的**

- 指针锁定态下的技能键：技能走键盘边沿 + HUD 按钮，与指针锁定无关，但没在锁定态实测。
- 触屏上点技能按钮：M7 一起验。
- 技能音效 / 动效：M6。

## 10. M5 存档与暂停（2026-12-28）

**存档（`src/game/save.js`，数值在 `config.js` 的 `SAVE`）**

- `localStorage['rsr-save-v1']`：`{ v, layoutIndex, layoutId, savedAt, state, slotOf, poses, hand, elapsedMs, skills, player }`，数组一律 base64，整份约 133 KB。
- `apply` 的重建顺序：先按 `slotOf` 重建架上占用（一个槽位只认一张；`slotOf` 越界或重复的按「不在架上」处理，状态退回地面 / 手牌）→ 手牌栈只留状态是「手牌」的，状态是手牌却不在栈里的退回地面（否则会凭空消失）→ `shelf.restore` / `hand.restore` / `flights.clear` / `skills.restore` → `physics.reset(poses, state)`（地面上的按存档位姿冻结，其余离开物理世界）→ 渲染位姿与槽位框 `slots.sync` → 玩家位姿与 HUD。
- 自动保存：每 30 秒；每次归位 / 取回 / 摆放后节流 2 秒；`pagehide` 存一次。还有活跃刚体时自动保存推迟 0.25 秒重试；手动保存与 `pagehide` 先 `physics.settle(600)` 把没落定的落定再写。
- 读档校验：版本、布局下标与 id、三个数组的长度、手牌范围、用时、玩家位姿。校验不过时 `apply` 不动世界。

**暂停面板（`main.js` 的 `setPause` + `hud.setPausePanel`）**

- 入口统一：`Tab`、`Esc`（未锁定时）、HUD「暂停」按钮、指针锁定被收走（`input.onLockChange` 收到 `locked = false`）都开同一个面板；锁定失败只给提示不弹面板。
- 打开即 `paused = true`：主循环跳过 `player.update` / `actions.update` / `flights.update` / `physics.step` / `skills.update` 与计时，只渲染；打开时 `input.exitLock()`、关闭时 `input.requestLock()`。
- 内容：已用时长（计时只在面板里显示）、技能升级（并进来的 M4 面板）、存档操作（保存 / 读取存档 / 重新开始 / 换一批）、操作说明、继续。宽屏（≥561px）两栏；窄（≤560px）单栏收紧；矮而宽（≤620px 高）两栏收紧；又窄又矮（≤560px 且 ≤700px 高）再收紧一档；「继续」`position: sticky` 吸底兜底；遮罩 `z-index` 高于 HUD（暂停 20 / 开始 30 / 致命 40）。
- 存档结果写在面板里的 `#saveStatus`（「还没有存档」/「上次保存 HH:MM:SS」），面板开着时 `toast()` 不弹、打开时隐藏旧提示。
- 破坏性操作（重新开始 / 换一批）第一次点只「上膛」（按钮变黄 + 「再点一次确认」），3 秒内再点才执行。

**开始 / 重开 / 换一批**

- `started` 标志：点过「进入店铺 / 继续」才开始更新、计时、存档；`?auto=1` 直接视为已开始。
- 启动先 `loadSave(false)`：读到了 → 开始面板变「继续整理 / 继续」+「重新开始」+ 恢复说明；读不了 → 把原因写进 `#startNote`（「发现一份读不了的存档（…），已开新局。」）并清掉旧档。
- `restart()` = `resetWorld()` + 清档（同一批唱片的震后布局）；`swap()` = 切到下一套预置布局 + `resetWorld()` + 清档。

**第二套布局**

- `tools/quake-sim.mjs --seed=20261229 --tag=q2 --out=src/data/quake-layout-b.js`：沉降 160 步 + 8 轮松弛；唱片之间 >5 mm 0 张（>1 mm 216 张、最深 4.9 mm），与地板 / 墙 / 货架 >5 mm 0 张，越界 0、落进货架体内 0，堆顶 0.210 m；与第一批逐张都不同。
- 换了 `--seed` / `--tag` 却不给 `--out` 会直接退出，免得冲掉已验收的布局。

**本轮没验到的**

- 指针锁定模式本身：内置浏览器在真实 `mousedown` 后约 27 ms 触发 `window.blur`，刚锁上的指针锁定被解除 → 按设计进入暂停面板。已验证的是未锁定分支与 Tab 路径。（**v0.3.0 已补上**：锁定状态机改完并用 `tools/verify-v030-lock.js` 8 步验过，见 §11。）
- 触屏上的暂停 / 保存 / 重开按钮：M7 一起验。

## 11. v0.3.0 新增需求批次（2026-12-28）

用户 2026-12-28 提的 6 条需求。验收数据见 `docs/CHANGELOG.md` 的 v0.3.0 段。

**丢弃远近跟仰角（`src/game/actions.js` 的 `drop()`，数值在 `config.js` 的 `ACTIONS`）**

- `dropSpeedMin 0.9` / `dropSpeedMax 5.2` m/s，`dropPitchLow -1.0`（约 −57°）/ `dropPitchHigh 0.52`（约 +30°）：仰角在两者之间**线性**映射到初速度。
- 方向取视线方向，但抛出仰角封顶 `dropElevMax 0.52`；再加 `dropLift -0.4` 的向下初速度，平视时也很快落地。
- 原来的固定 `dropSpeed` 删掉。

**鼠标锁定（`src/input/pointer.js`，数值在 `config.js` 的 `LOCK`）**

- 状态：`wantLock`（想锁）、`lockFailed`（请求全失败）、`glitchLeft`（抖动补锁剩余次数）、`exitUntil`（自己主动放开的窗口）。
- 请求失败按 `retryMs = [0, 180, 600, 1400]` 重试（浏览器在用户按 Esc 退出后有冷却，冷却内请求会被拒）。
- 刚锁上不到 `glitchMs = 400` ms 就被收走 → 当成抖动自动补一次锁，不弹暂停面板。
- 请求全失败 → 只给常驻提示（`#lockHint`：「点一下画面锁定鼠标（按住拖动也能转视角）」），**不暂停**；玩家点一下画面补锁。`pointerlockerror` 也接上。
- `exitUntil`：打开暂停面板时自己主动放开鼠标，在异步的 `pointerlockchange` 到达之前不会被当成玩家按了 Esc（否则会「关了又开」）。
- 触屏不请求锁定。相机欧拉顺序本来就是 `YXZ`，没改。

**唱片背面（`src/gfx/back-art.js` / `back-atlas.js`，数值在 `config.js` 的 `BACK`）**

- 按专辑出图：480 张两两不同，同一专辑的唱片共用一张背面。32×32 像素、`pitch 34`、1024² 图集、30×30 = 900 格。
- 内容 = 曲目列表（10 首两列 / 5 首一列）+ 厂牌圆标 + 条码，配色取自该专辑调色板。运行时生成，HTML 里不塞图片。
- `records.js`：盒体只留四个侧面（原来背面是纯米白顶点色），新增 `record-backs` InstancedMesh；封面与背面两个图集材质由 `atlasMaterial` 工厂产出（显式 `customProgramCacheKey`）。

**收银台与唱片机（`src/gfx/turntable.js` / `src/game/turntable.js`，数值在 `config.js` 的 `COUNTER` / `TURNTABLE`）**

- 收银台 `x[3.6, 5.4] z[5.0, 5.6]`，柜体高 0.95 + 台面 0.05；进静态碰撞体（`layout.js`）。位置取自两套震后布局的实测净空（≥ 0.519 m），所以不会和任何一张已算好的唱片穿插，`check-poses` 复核过。
- 唱片机中心 (4.95, 5.3)：机身 0.46 × 0.05 × 0.38、唱盘半径 0.155、唱片半径 0.145、唱臂支点 (0.17, −0.12)、臂长 0.26；唱盘 33⅓ 转（3.49 rad/s）；「正在播放」封面立牌在 (4.02, 5.3)，朝 +Z。
- 唱盘并入静态网格，**只有唱片单独转**；唱臂播放时落在唱片上（`armSwingPlay`）、暂停 / 没在播时摆到外面（`armSwingRest`）。没有 LED。
- 玩法：邻近判定 ≤ 2.4 m 才出现控制条；`insert`（手牌栈顶离开世界，状态字节 `IN_TURNTABLE = 4`）/ `eject`（回到手牌栈顶，手牌满 10 张时拒绝）/ `toggle`（播 / 停）/ `step`（上一曲 / 下一曲 = 同专辑相邻曲目循环，只换曲目不动唱片状态）。四个动作都要求在附近；按钮不禁用，够不着时用短提示说明原因。键盘 `F` / `P` / `Z` / `X`。
- 暂停时唱片停转、唱臂抬起，再播放从这一首开头重来；不拿出来一直循环；游戏暂停时音频一起挂起。

**旋律（`src/audio/music.js`，数值在 `config.js` 的 `MUSIC`）**

- 确定性程序化作曲：8 小节 × 4 拍循环，调式四选一（大调 / 多利亚 / 混合利底亚 / 小调），bpm 76–128；WebAudio 振荡器 + 包络，**没有任何噪声源**。
- 跳进限制：`MIN_DEG 0` / `MAX_DEG 9` / `MAX_LEAP 4` + `limit()` + `chordNear()`，强拍落和弦音，末音取最近的主音。
- `renderOffline` 给验收用（离线渲染成缓冲再算频谱）。

**玻璃门与门外街景（`src/gfx/outside.js` / `room.js`，数值在 `config.js` 的 `DOOR` / `OUTSIDE`）**

- 门扇放在墙平面之外 `DOOR.z = 0.035`（店里任何一张唱片都够不到），两扇之间留 16 mm 缝，边框宽 45 mm，拉手靠近中缝，「营业中」挂牌 0.56 × 0.24 挂在 1.72 m 高。
- 门外是封闭盒子 `x[-8, 20] z[0, 14] h 9`：地面 + 左 / 右 / 后三面墙 + 天空色（`scene.background` 改成 `OUTSIDE.sky`），接住所有斜着穿过门洞的视线；街景贴图有楼、行道树、自动贩卖机、马路中线、人行道。街景不做动画。
- 门洞照旧是墙的碰撞范围，**走不出去**（顶门 2.5 秒 z 停在 7.75 = bounds maxZ 8 − 半径 0.25）。

**存档**

- 加可选字段 `turntable`（不升版本号）。严格校验：状态字节里「在唱片机里」的唱片必须正好是存档记的那张、曲目必须同专辑、不得同时在槽位里；不合格整份判错、世界不变。没有这个字段的旧档照常能读。


## 12. M6 演示模式（2026-12-28）

规则见 `docs/PRD.md` §8，验收数据见 `docs/CHANGELOG.md` 的 M6 段。

**`src/game/demo.js`（数值在 `config.js` 的 `DEMO`）**

- 状态：`running` / `speed`（1、4、16）/ `cur`（正在处理的那一张：`{ stage: 'eject' | 'fly', r, ej }`）/ `gap`（上一张落地后隔多久再起飞下一张）/ `claimed`（本轮已经接手的唱片）。
- 接手顺序：**地上、未被本轮接手、不在飞行中的最小编号那张**。只动 `state === GROUND` 的唱片——手牌里的、唱片机里的不碰。
- 飞行路线是折线（`flights.startPath`）：起点 → 升到 `cruiseY = 2.8`（高于墙架顶 2.54 m 与中岛顶 1.94 m，低于天花板梁 3.9 m）→ 平移到槽位正前方 `frontDist = 0.32` m、高度仍是 2.8 m → 降到槽位高度 → 推入槽位。路程比例 `fracs = [0.2, 0.6, 0.85, 1]`，整体一个缓动、途经点不停顿；姿态在路程走到 `rotEnd = 0.85` 时已经转成「封面朝外」。同一时刻只有一张在飞。
- 错放占位：目标槽位 `r` 被别的唱片占着时先 `eject`——`shelf.lift` 把那张取下、状态改回地面、`slots.setSlot(r, 'empty')`，飞到槽位正前方 0.32 m 后 `physics.drop` 重新进物理世界（向外 1.2 m/s、向下 0.6 m/s）；弹开落地后正确的再起飞。
- 落地：`shelf.place(r, r)` + `slots.setSlot(r, 'ok')` + 整辑标记。
- 速度：`flySec 0.8` / `gapSec 0.05` / `ejectSec 0.25` 都除以当前速度档。
- 停止（`stop`）：`finishNow()` 把当前这一步立刻做完——正在飞的那张直接落到槽位、正在弹开的那张直接丢进物理世界——然后 `running = false`、清 `claimed`、恢复技能。**不停在半空**，状态保持一致。
- 放弃（`cancel`，读档 / 重开 / 换一批前调用）：不做任何落地动作，飞行由调用方 `flights.clear()` 清掉。
- 跑完：`begin()` 找不到下一张 → `stop('done')`，提示「演示完成：地上的唱片都归位了」。
- `start` / `stop` / `cancel` / `cycleSpeed` 是**作用域函数**，返回对象只做引用（`update` 内部要直接调 `stop`——写成对象方法会解析到 `window.stop()`，见 §6 的坑）。

**主循环里的接线（`src/main.js`）**

- 顺序：`demo.update(dt)` → 上一帧在跑而这一帧不在跑就 `requestSave(false)` → `actions.setEnabled(!demo.running)` → `actions.update` → 技能 → `flights.update` → `physics.step`。
- 演示期间：**不计时、不自动存档**（`elapsedMs` / `sinceSave` / `placeDirtyAt` 那一段整个包在 `if (!demo.running)` 里）；停止的那一帧存一份档。
- 技能（`skills.setDemo`）：开着时三个技能都拒绝并提示「演示中，技能用不了」，按钮显示为不可用，开始时收掉还在显示的高亮；关掉时把演示代劳完成的专辑记为「已计过」但**不加累计完成数**（演示归位不给技能点）。
- 读档 / 重开 / 换一批先 `demo.cancel()`。

**物理（`src/physics/world.js`）**

- `take(r, thaw)`：第二个参数为 false 时只把唱片移出物理世界、不解冻周围。
- `DEMO.maxActive = [600, 60, 20]` 与三档速度一一对应：同时活跃的刚体超过上限就不再解冻。1× 不限制（抽走一张上方照常塌落）；4× / 16× 收紧，代价是加速档下被抽走的唱片周围保持冻结。实测不限时 16× 平均 51.6 fps，限制后三档都是 60 fps。

**输入与 HUD**

- 键盘 `V` 开 / 关、`B` 切速度档（`input.state.demo` / `demoSpeed`）；HUD 左侧常驻按钮栏多了「演示」「速度 1×」两个按钮和一行「还剩 N 张」（`#demoInfo`，只有内容变了才动 DOM）。
- 演示进行中「演示」按钮变黄、文字变「停止演示」。


## 13. M7 触屏与画质档（2026-12-28）

规则见 `docs/PRD.md` §6.2 / §10，验收数据见 `docs/CHANGELOG.md` 的 M7 段。

**虚拟摇杆（`src/input/touch.js`，数值在 `config.js` 的 `TOUCH`）**

- DOM 圆盘 `#stick`（底座 118 px）+ `#stickKnob`（摇杆头 54 px），`position: fixed; left: 16px; bottom: 92px`（手牌栏之上），默认带 `hidden`，第一次触屏时由 `hud.setTouch(true)` 显示。
- 自己听 `touchstart / touchmove / touchend / touchcancel`（`passive: false` + `preventDefault`）：落在摇杆上的手指不会传到画布，松手后浏览器也不会在摇杆位置补发兼容 mouse 事件（那会打断画布上另一根手指的按住作业）。
- 行程 `travel = 底座宽 / 2 − 摇杆头宽 / 2 − knobPad`（实测 26 px）；输出 `x` / `y ∈ [-1, 1]`（`y` 向上为正 = 前进），推到外圈（`hypot(x, y) ≥ 0.85`）= 加速。只认第一根落在摇杆上的手指。
- `input.poll()` 里与键盘相加后各自夹到 [-1, 1]：`moveX = clamp(键盘 + stick.x)`、`moveZ = clamp(键盘 + stick.y)`，`sprint = Shift || stick.sprint`。

**触屏作业（`src/input/pointer.js`）**

- 画布上直接听 `touchstart / touchmove / touchend / touchcancel`（`passive: false` + `preventDefault`）。**必须走 touch 事件**：浏览器的兼容 `mousedown` 要等松手才派发，「按住连续作业」在触屏上根本不成立；`preventDefault` 同时挡掉页面滚动与兼容 mouse 事件。
- **按下不作业（2026-12-29 修，见 §16）**：一次触摸分三态——`pending`（按下未判定）/ `hold`（长按成立，连续作业中）/ `drag`（只转视角）。`touchstart` 只记 `touchId` / 起点并起一个 `TOUCH.longPressMs = 350` ms 定时器，**不置** `primary` / `primaryPressed`；移动超过 `TOUCH.dragPx = 6` px → `drag`（这一次的位移不计入视角，之后的才计），若当时已在 `hold` 则置 `primary = false` + `primaryCancelled = true`；定时器到点且仍是 `pending` → `hold`，置 `primary` + `primaryPressed`（第一下立刻执行）；在那之前松手（`touchend`）→ `tapEdge = true`，下一帧 `state.tap` 让 `actions.update` 走与按下同一支代码执行一次；`touchcancel` 不算轻点。只认第一根落在画布上的手指（`touchId`），第二根手指的按下 / 移动 / 松开都不影响第一根。
- 触屏不锁鼠标：`requestLock()` / `attempt()` 见到 `state.touch` 直接返回。
- HUD 丢弃按钮：`pointerdown` → `input.holdDrop(true)`（立刻丢栈顶一张并进入按住连续丢），`pointerup` / `pointercancel` → `holdDrop(false)`；「上膛」标记吃掉松手后浏览器补发的那次 click（见 §6）。`input.tapDrop()` 保留给脚本 / 键盘路径。

**画质三档（`src/gfx/renderer.js` + `src/main.js`，数值在 `config.js` 的 `QUALITY`）**

| 档 | 像素比上限 | 阴影 | 描边 |
|---|---|---|---|
| 高（默认） | 2 | 开 | 开 |
| 中 | 1.5 | 开 | 开 |
| 低 | 1 | 关（`sun.castShadow = false`） | 关（隐藏场景里所有 `*-outline` 网格） |

- 入口在暂停面板的 `.quality-row`（三个 `data-q` 按钮），`applyQuality(id, write)` 读 / 写 `localStorage['rsr-quality']`；启动时应用记住的档位（房间与描边网格都建好之后）。认不出的档位名回默认档。
- 阴影用 `sun.castShadow` 开关（灯的阴影数变化会触发一次材质重编译，只在切换那一帧）；描边是挂在各网格下的 `*-outline` 子网格，整体隐藏 / 显示；像素比通过 `resize()` 改绘制缓冲尺寸。
- **画质不属于存档**：存档快照里没有画质字段，读档 / 重开 / 换一批都不改画质。

**手牌栈顶详情行（PRD §10，M3 遗留）**

- `#handMeta` 显示栈顶那张的「专辑名 · 作者 · 类型」，在 `#handCap` 下面；`≤ 560px` 用 CSS 隐藏（窄屏手牌栏已经贴着视口两侧）。文案变长时手牌栏会跟着变宽（`width: fit-content`），不会截断。

**触屏布局（`src/ui/style.css` 末尾，全部挂在 `body.touch` 下）**

- 左侧常驻按钮改成顶部一行（`top: 52px`、`flex-direction: row`、留出右侧 110 px 给暂停按钮），并收起左侧那个「暂停」（`#pauseBtn`），右上角 `#pauseBtnTouch` 顶替它。
- 矮屏（`max-height: 560px`）摇杆上移到 `bottom: 112px`，免得压到手牌栏。
- 窄屏（`max-width: 560px`）：右上角暂停挪到 `top: 52px`（最长文案的进度条会盖住 `top: 12px` 的它）；唱片机控制条挪到 `top: 120px` 并让出右侧技能按钮那一列（`left: 12px; right: 84px`）。
- 触屏时短提示上移到 `bottom: 224px`（摇杆之上）。

## 14. M8 装饰与观感（2026-12-28）

规则见 `docs/PRD.md` §5.4 / §5.5，验收数据见 `docs/CHANGELOG.md` 的 M8 段。

**摆放表是唯一真源（`src/data/decor.js`）**

- 一份纯数据同时喂给三处：`data/layout.js`（`colliders.push(...decorColliders())` → 玩家碰撞 + `physics/statics.js` 派生的物理静态盒）、`gfx/decor.js`（模型）、`tools/check-decor.mjs`（复核）。位置改了只有一处要动。
- 碰撞体带 `decor: true` 标记，复核脚本靠它把「装饰」和「货架 / 收银台」分开。
- 圆台（花盆、提灯、木凳）用两个长方体拼成「十」字：外接正方形会在四个角多出 0.11 m 空气，内接正方形会让唱片嵌进盆壁 3 cm；「十」字在 0° / 45° 正好贴合圆，22.5° 最多外凸 2 cm。
- 大型盆栽除了花盆还有一根主干碰撞体（半径 0.12 m、0.4–2.0 m），唱片扔不进叶丛里；顶面 2.0 m 唱片够不着（丢弃最高 1.5 m）。
- 天花板装饰**没有碰撞体**（最低点 3.074 m > 演示巡航 2.8 m + 唱片外接半径 0.095 m）。
- 位置按唱片密度图挑空地（两套布局里最小净空 595 / 626 mm），所以**没有重跑离线地震模拟**；`tools/check-decor.mjs --strict` 复核数量、天花板高度、碰撞体、两套布局净空、玩家可达性。

**模型来源**

| 部件 | 来源 |
|---|---|
| 大 / 小花盆、浅碟、吊篮盆 | sculta（旋转体，`--strict` 校验通过） |
| 落地提灯（底座 / 纸罩 / 顶盖）、和纸吊灯灯罩、纸灯笼（纸罩 / 上下盖） | sculta |
| 招财猫（身体 / 项圈 / 金币） | sculta（球 + 圆锥 + 圆柱的并集，项圈与金币单独成件好上色） |
| 叶片、茎干、树干 | three.js 程序化几何（`src/gfx/plants.js`） |
| 试听台、纸箱、梯子、购物篮、黑板、榻榻米、矮桌、坐垫、茶具、吊扇、木凳 | 程序化长方体 / 圆柱 / 球 |

- sculta 产物不引入 GLTFLoader：`tools/sculta-to-geometry.mjs` 把 GLB 解析成 base64 内联几何（`src/gfx/decor-geometry.js`，118 KB），运行时用 `decodeFloat32` / `decodeUint8` 还原。**节点变换必须烘进顶点**（sculta 会合并几何相同的部件、只在节点上挂变换，见 §6）。
- 叶片是「中脉 + 左右两半」的条带：沿长度分 4 段，边缘比中脉高一点（V 形折），叶基到叶尖渐变、中脉更亮；正反两面都烘进几何（`MeshBuilder` 的 `doubleSided`），所以整株植物和道具共用一个 FrontSide 材质。

**渲染：2 个网格 + 并进房间的描边**

| 网格 | 内容 | 材质 |
|---|---|---|
| `decor` | 落地 / 台面的实体道具 + 全部枝叶与土面 | 卡通材质（顶点色），投影、接收阴影 |
| `decor-art` | 贴图面片（海报 / 黑板 / 暖帘 / 门垫 / 招牌）+ 发光体（提灯纸罩、和纸灯罩、纸灯笼）+ 天花板装饰（吊篮、吊灯、纸灯笼、吊扇） | 无光照（顶点色 × 图集） |
| `room-outline`（房间的） | 护墙板 / 梁 / 门框 / 货架木件 + **装饰的实体道具**的墨色描边 | 反向壳；画质「低」时整体隐藏 |

- 颜色一律走顶点色，整批共用一个材质；发光体（纸罩）的 UV 统一指到图集里的纯白块，颜色由顶点色做上下渐变。
- 天花板装饰不接收阴影，光照只有「半球光 + 主光 × 色阶档」，所以把这份光照**烘进顶点色**（`bakeToon`，档位读 `toon.js` 的 `GRADIENT_STEPS`、灯光读 `renderer.js` 的 `LIGHT`，与实时材质同一份常量），并进 `decor-art`。接收阴影的落地道具仍走实时材质。
- 贴图面片与叶片不描边（薄片描边会穿模，`PLAN.md` 风险 7）。

**贴图图集（`src/gfx/decor-art.js`，1024² canvas）**

| 区域 | 像素 | 内容 |
|---|---|---|
| 海报 18 张 | 144 × 192 | 真实专辑封面放大 4 倍（最近邻）+ 像素编号 + 专辑名 + 作者 |
| 黑板 3 块 | 192 × 256（竖版） | 木框 + 墨绿板面 + 粉笔字 |
| 暖帘 | 384 × 128 | 靛蓝布 + 米白圆纹与音符（3 幅） |
| 门垫 | 256 × 128 | 朱红底 + 米白芯 +「欢迎光临」 |
| 招牌 2 块 | 192 × 64 | 「试听台」「收银台」 |
| 纯白 | 144 × 144 | 发光体的 UV 落点 |

- 海报每 26 张专辑取一张（480 张里均匀铺开），18 张互不相同。

## 15. M9 打磨与量化验收（2026-12-28）

验收线见 `docs/PRD.md` §12 与 `docs/PLAN.md` §8，逐项实测数据见 `docs/CHANGELOG.md` 的 M9 段、逐项对脚本的表见 `docs/PRD.md` §12.1。

**M9 只改了一处代码**

- `src/ui/hud.js` 丢弃按钮的松手处理：原来写 `if (b.contains(e.target))`，`e.target` 不是 `Node`（合成 `pointerup` 派发到 `window`）时会抛 `TypeError: Failed to execute 'contains' on 'Node': parameter 1 is not of type 'Node'.`，而且 `armed` 标记没被清掉、下一次点击会被吞掉。改成 `if (e && e.target instanceof Node && b.contains(e.target))`。
- 重建后 `check-globals` 仍干净，触屏脚本 `pageErrors: []`；产物体积不变（5.18 MB）。

**半透明材质实际是 5 个**

`PLAN.md` §5.3 / §9 原来写「半透明物体只有影子与玻璃门」，M9 清点后是 5 个：`door-glass`、`slot-ghost`、`hint-record-highlight`（提示①）、`hint-target-highlight`（提示②原位面片）、`hint-target-number`（提示②编号面片）。全部 `depthWrite: false`，所以排序风险仍然很低；静止帧实测（影子 + 提示①②同亮 60 帧）像素差 0。文档两处已改成 5 个。

**取证手段上的限制**

- `run_script` 在 `file://` 页面不可用（`BROWSER_PAGE_UNAVAILABLE`），离线可玩只能用真实 `press_key` / `click` + `query #debug` + 截图；拿「演示 16× 跑通 + 读档回到存档点」当离线全链路证据。
- 1080p 用高画质档的**绘制缓冲 2326×1308**（比 1920×1080 更大）量性能与静止帧，因为内置浏览器视口固定 1164×655、不能改。
- `verify-m5.js` 必须在非触屏页面跑（触屏模式桌面 HUD 按钮被 CSS 隐藏，报假问题）；先 `reload`。
- 「单次按住拾到 10 张」按「不松手、只换准星位置」验：布局里最厚的一摞只有 3–4 张，单点按住捡不满 10 张是设计使然（准星下没唱片就停）。

**M9 新增的验收脚本**

| 脚本 | 验什么 |
|---|---|
| `verify-m9-static.js` | 影子 / 提示同亮下的静止帧 + 材质断言 + 非槽位与已占用槽位不显示影子 |
| `verify-m9-perf.js` | 六个阶段的 fps / draw call / 三角形 / 物理步 / dt p99 |
| `verify-m9-penetration.js` | 运行期导出位姿（干净 + 捡 10 丢 10 落定后各一份）给 `check-poses --strict` |
| `verify-m9-hold.js` | 按住拾取节拍、0 → 10、满手牌不再增长、手牌已满提示节流 |
| `verify-m9-hold-b.js` | 横扫摆放、回头扫过已占用槽位不捡回 |
| `verify-m9-hold-c.js` | 单按丢 1 张、按住连丢、丢出顺序与状态 |
| `verify-m9-touch.js` | 触屏全流程（摇杆 / 拖动 / 拾取 / 摆放 / 丢弃 / 轮换 / 复位 `state.touch`） |
| `verify-m9-touch-b.js` | 触屏按钮侧（提示①② / 召唤 / 演示 / 暂停面板 / 存读档 / 画质 / 二次确认） |

## 16. 触屏「按下不作业」修复（2026-12-29）

**缺陷**：移动端调整镜头时也会拿取或放置唱片。成因是触屏 `touchstart` 就置 `state.primary` / `primaryPressed`——手指一落下就执行一次拾取或摆放，之后的拖动只能取消「连续」的那部分，已经发生的那一次收不回来。

**改法**（`src/input/pointer.js` + `src/game/actions.js` + `src/config.js`）

- 触屏一次触摸拆成三态：`pending`（按下未判定）/ `hold`（长按成立，连续作业中）/ `drag`（只转视角）。
- `touchstart`：只记 `touchId` / 起点 / `press`，起 `TOUCH.longPressMs`（350 ms）定时器，**不置** `primary` / `primaryPressed`。
- `touchmove`：越过 `TOUCH.dragPx`（6 px）→ `drag`，清定时器；这一次的位移不计入视角，之后的才计。如果当时已在 `hold`，置 `primary = false` + `primaryCancelled = true`（长按中拖动会取消作业）。
- 定时器到点且仍是 `pending` → `hold`，置 `primary` + `primaryPressed`（第一下立刻执行，之后 `actions.update` 每 0.12 s 一拍）。
- `endTouch(e, allowTap)`：`pending` 且 `allowTap` → `tapEdge = true`（轻点，松手那一帧执行一次）；`hold` → 正常释放；`touchcancel` 传 `allowTap = false`（被系统打断不算轻点）。
- `poll()` 写 `state.tap = tapEdge; tapEdge = false;`，`endFrame()` 清 `state.tap`。
- `actions.update`：`if (inp.primaryPressed || inp.tap)`——轻点走与按下同一支代码（锁定模式并只执行一次），随后被 `if (!inp.primary || inp.primaryCancelled) mode = null;` 清掉，所以不会变成连续。
- `blur` 里加 `clearHold(); touchPhase = 'idle'; touchId = null;`。

**没动的**：桌面鼠标路径完全不变（按下即作业；未锁定时按住拖动转视角）。桌面「鼠标锁定失败时按住拖动转视角」有同类问题，本轮不扩大范围。

**取值**：`longPressMs = 350`。`PLAN.md` §7 风险 20 的兜底方案原写 0.4 s，但那条兜底从来没实现过；0.4 s 起手偏慢，取 0.35 s。

**验收脚本**：`tools/verify-touch-drag.js`（新增）——A 拖动不误捡 / B 拖动不误放 / C 轻点摆放 + 对已占用槽位拖动不取回 / D 轻点拾取只 1 张 / E 200 ms 不作业、1.5 s 捡 4 张 / F 长按中拖动取消 / G 复位 `state.touch`。实测 `problems: []`、`pageErrors: []`。触屏四份（`verify-m7.js` / `-b.js`、`verify-m9-touch.js` / `-b.js`）与桌面全套回归全过；产物 5.18 MB 不变。

**这次踩到的取证坑**（对所有「按下 / 松手」类验收都成立）

- **动作断言必须等帧之后再读**：旧脚本在派发事件的同一次 `page.evaluate` 里读手牌数，动作还没执行到，读到的是「没变」→ 假通过。这正是缺陷能溜过 M7 / M9 验收的原因。
- **单帧边沿（`primaryPressed` / `primaryCancelled` / `tap`）会被 `endFrame()` 清掉**，必须和派发放在同一次 `page.evaluate` 里读；拆成两次 `evaluate` 一定读到 `false`。
- **60 ms 间隔分两次 `evaluate` 发 keydown / keyup 不等于「单按」**：往返延迟让按键实际被按住 150–250 ms，0.12 s 节拍下会连丢 2 张（`verify-m9-hold.js` 的 3 条老问题就是这么来的）。要验「单按」就在同一帧里 keydown + keyup。

## 17. v0.8.0 新增需求批次（2026-12-29）

用户 2026-12-29 提的 9 条，规则见 `docs/PRD.md` §7–§10 与 §12.3，数值全在 `src/config.js`。本节只记「实际怎么做的」和踩到的坑。

**新增 / 重写的文件**

| 文件 | 变化 |
|---|---|
| `src/game/level.js` | 新增。等级曲线纯函数：`needFor` / `albumsForLevel` / `levelOf` / `levelProgress`，不碰运行状态 |
| `src/gfx/spirit.js` | 新增。蓝色小幽灵：1 次 draw call 的程序化网格，只跟镜头水平朝向 |
| `src/game/skills.js` | 整文件重写。四个技能各自升级 + 玩家等级 + 幽灵队列 |
| `src/ui/hud.js` | 整文件重写。等级框、升级白字、密码门、三槽存档列表、暂停面板四块 |
| `src/game/save.js` | 加三槽读写、最近使用槽位、槽位摘要、旧单键存档迁移 |
| `src/game/demo.js` | 加 `view()`（镜头跟随目标）；不再由 V / B 键开关 |
| `src/game/hand.js` | 加 `remove(r)` |
| `src/game/player.js` | 加下蹲眼高插值 |
| `src/input/pointer.js` | 加下蹲（Ctrl / C / HUD 按钮）、技能键 4、Ctrl 守卫；删掉 V / B 演示键 |
| `src/gfx/decor.js`、`src/gfx/decor-art.js` | 删掉试听台与收银台的两块文字招牌（quad、`drawSign`、两个 `ART_RECT`） |
| `src/config.js` | `SKILLS` 重排；新增 `LEVEL` / `CROUCH` / `SPIRIT`；`SAVE` 加槽位键；`DEMO` 加 `password` / `view` |
| `src/index.html`、`src/ui/style.css`、`src/main.js` | 面板结构、样式与接线 |

**实现要点**

- **提示双升级**：提示① ② 各有自己的等级（各 10 级），显示时长 / 冷却用同一条公式按**自己的等级**线性取值（`lerpByLevel`：1 级 10 s / 20 s → 10 级 30 s / 10 s）。提示② 的粒度（层 / 专辑格 / 槽位 + 编号）仍按它自己的等级算。
- **玩家等级**：经验 = 累计完成专辑数（`everDone[]` + `everCount`，取回不回退）；`recount()` 每帧比对 `shelf.albumDone`，有新增完成就 `everCount += add`，等级由 `levelProgress(everCount)` 推出，升级时 `hud.levelUp(lv)`。技能点 = (等级 − 1) − 已用点数。演示代劳完成的专辑仍只记「已计过」、不加累计数（M6 的规则没变）。
- **幽灵**：`castGhost()` 先排手里的（栈顶优先、目标槽位空着才排），再从地上随机挑 `2 + 2 × (等级 − 1)` 张（要求在地上、没被接手、目标槽位空着、没在飞）；`transit[]` 标记已接手；队列按 `ghostGapSec`（0.07 s）一张张 `launchGhost`；`landGhost` 走 `shelf.place(r, r)` → 专辑完成照常计经验；飞行途中槽位被别人占了就把这张放回地上（用当前渲染位姿），不让它凭空消失；起飞前复核「槽位还空着 / 这张还在手里或地上」，不符合就跳过这一张。冷却固定 90 s；忙时再按给「幽灵还在忙」；`ghostMaxActive = 40` 限制同时活跃刚体数（免得塌落拖垮帧率）。小幽灵从手牌位置出现，跟着每一张飞到目标槽位正前方，全部落地后停 1.2 s 再淡出。
- **下蹲**：`state.crouch` = HUD 按钮 || 左 / 右 Ctrl || C 键；`player.update` 里眼高按 `CROUCH.rate` 逼近目标（约 0.2 s 蹲到位）。按住 Ctrl 期间 `setGuard(true)` 挂 `beforeunload`（离开确认），并吞掉 `CTRL_SWALLOW` 里能拦的组合键。
- **密码门**：4 个 `span` 输入框 + 12 个小键盘按钮（0–9 / 取消 / 退格），页面里没有 `<input>`，不呼起手机键盘；密码 `DEMO.password`（`8888`），错了给「密码不对」并清空。实体键盘也能输，用**捕获阶段 + `stopImmediatePropagation`** 拦下数字键 / 退格 / Esc / Tab——否则 Esc 关密码门的那一次按键会被 `pointer.js` 记成「切换暂停」，把暂停面板也关了；主循环另有 `if (inp.pause && !hud.isGateOpen())` 兜底。
- **演示镜头**：`demo.view()` 给出站位（目标槽位正前方 1.5 m、抬高 0.35 m、夹在 1.0–2.6 m）与视线（正在飞的那张；弹开阶段看被弹开的那张）；`main.js` 的 `applyDemoView` 从玩家当前相机位姿起步（不瞬移），位置 3.5 /s、视线 8 /s 各自指数平滑，`camera.lookAt` 后 `updateMatrixWorld()`。演示期间不跑 `player.update`（玩家不能走动），演示一停 `demoCam.init = false` 交还给玩家。
- **三槽存档**：`rsr-save-v1-slot1..3` + `rsr-save-slot`；自动存档 / HUD「保存」写进 `lastSlot()`，手动存进哪个槽就把「最近使用」挪过去；快照多一个只给列表用的 `meta`（`ok` / `bad` / `total` / `level` / `layoutName`），槽位列表不必解析整份存档；`migrate()` 在启动时把 v0.7.1 的单键存档挪到槽位 1（槽位 1 已有档就原样留着旧键）。**格式版本号仍是 1**：`skills.restore` 兼容老档的 `hint`（提示① ② 共用一个等级）拆成 `hint1` / `hint2`。重新开始 / 换一批不再清存档，删除只在槽位行上（两次确认）。
- **去掉两块文字招牌**：`decor.js` 里试听台 / 收银台的招牌 quad、`decor-art.js` 的 `drawSign` 与两个 `ART_RECT` 都删了，图集位留空；玻璃门上的「营业中」挂牌（`label-atlas.js` 的 `drawSign`）不是这两块，保留。

**浏览器实开抓到并修掉的缺陷**

1. **`ghostBusy is not defined`**：`skills.js` 里 `ghostBusy` 只作为返回对象的成员定义，内部 `update()` 却裸调用它 → 每帧抛 `ReferenceError`，游戏完全不可用。改成模块内局部 `const ghostBusy = () => ...`，返回对象写 `ghostBusy,`。（与 §6 的「裸引用 window 原生方法」同类：对象属性不会自动变成作用域里的变量。）
2. **Esc 关密码门时把暂停面板也关了**：见上面「密码门」。
3. **矮视口下「继续」按钮压住「操作说明」**：给按钮包了 `<div class="resume-bar">`，把 sticky 移到这条米色底栏并加 `::before` 渐隐。
4. **窄屏触屏右上角暂停按钮压到进度条 / 技能列**：v0.8.0 窄屏块补 `body.touch #pauseBtnTouch { top: 86px }` 与 `body.touch #skills { top: 48% }`（进度条已从第一行挪到 `top: 46px`）。

**验收与取证限制**

- 九条需求逐条实测通过（数值见 `docs/PRD.md` §12.3）；六档视口 + 触屏三档 `problems: []`；`check-globals` / `check-decor --strict` 退出码 0；控制台 0 条。
- **左 Ctrl 下蹲在真实浏览器里未实机验证**：内置浏览器里 `page.keyboard.down('ControlLeft' / 'ControlRight')` 的 keydown 进不了页面（捕获监听一条都没收到），`page.keyboard.down('Control')` 能进但会重复发两次。代码的 Ctrl 路径用合成 `KeyboardEvent` 与 `Control` 键名两条路验证过，C 键用真实按键验过。
- `beforeunload` 离开确认未实测（测它要真的离开页面）；真机触屏未验；`file://` 离线未重验（`run_script` 在 `file://` 不可用）。
- `tools/` 下 11 份 M5 / M6 / M7 / M9 老脚本断言的是 v0.8.0 之前的决定（单键存档、`hintUp` 等旧 id、V / B 演示键、演示期间画面静止），已逐个加「【已过期 · v0.8.0】」横幅并写明失效点，能机械替换的已改。`verify-m6-static.js` 实跑超时（演示期间镜头现在会动，「静止」断言不再成立）；`verify-m6-b.js` / `-b2.js` / `-b3.js` / `verify-m6-viewports.js` 只做了机械替换，没有逐个重跑。

## 18. v0.9.0 难度与开场动画（2026-12-30）

用户 2026-12-29 晚提的两条：难度选择（地震 / 大风 / 狂风 / 龙卷风）与按难度不同的开场动画。规则见 `docs/PRD.md` §14，数值全在 `src/config.js`（`DIFFICULTY` / `INTRO` / `PHYS.wind`）。本节只记「实际怎么做的」和踩到的坑。

**新增 / 修改的文件**

| 文件 | 变化 |
|---|---|
| `tools/wind-sim.mjs` | 新增。风灾三档布局的离线生成（撒点 → 沉降 → 松弛 → 导出） |
| `src/data/wind-layout-gale.js` / `-storm.js` / `-tornado.js` | 新增（生成物）。`g1-23412b6d` / `s1-ad71eb7c` / `t1-15d50162`，各约 117 KB base64 |
| `src/gfx/door-swing.js` | 新增。门扇着色器旋转（`aLeaf` 标记 + 共享 uniform） |
| `src/game/intro.js` | 新增。开场动画 |
| `src/config.js` | 新增 `DIFFICULTY`（四档 + localStorage 键）、`INTRO`（跳过提示 / 守卫时间 / 飞行时长 / 四档演出参数）、`PHYS.wind`（风灾生成参数） |
| `src/gfx/toon.js` | `outlineGeometry(geometry, thickness, carry = [])`：把指定属性（如 `aLeaf`）带到描边几何 |
| `src/gfx/room.js` | 门扇边框 / 拉手 / 「营业中」挂牌打 `aLeaf`；`patchDoorSwing` 打在 `M.wood` / `M.ink` / `M.quadLabel` 与描边材质上；描边 `outlineGeometry(outlineSrc, 0.005, ['aLeaf'])`；`ensureLeaf(...)` |
| `src/gfx/outside.js` | 两块门玻璃 `tagLeaf(pane, side)` + 材质 `patchDoorSwing` |
| `src/gfx/decor.js` | 装饰描边 `ensureLeaf([decorOutline])`（房间描边带 `aLeaf`，属性一致才能合并） |
| `src/game/save.js` | 快照写 `difficulty` / `meta.difficulty`；`describe()` 返回 `difficulty`（老档为空 = 地震） |
| `src/input/pointer.js` | 新增 `swallowNextPress()`：接下来这一下按下不算作业（松手或 700 ms 后恢复） |
| `src/ui/hud.js` | 开始面板难度行（`setStartDifficulty` / `onPickDifficulty`）、`onStart(cb)`（mode = `continue` / `new`）、`setIntro(on, text)`、暂停面板难度一行与按难度显隐「换一批」 |
| `src/index.html`、`src/ui/style.css` | `#diffRow` / `#diffBlurb` / `#introHint` / `#panelDifficulty`；`.diff*` 样式、`#start .card { overflow-y: auto }`、`body.intro` 收起 HUD |
| `src/main.js` | `LAYOUTS` 扩成五套并带 `difficulty`；`layoutsOf` / `levelOf` / `difficultyLabel` / `useLayout`；`pickedId`（localStorage + `?difficulty=`）；`startIntro()` / `startNew(id)` / `continuePlay()`；`restart()` / `swap()` 先关面板再播开场；`castSkill` / `startDemo` / `loadSave` 加 `intro` 守卫；主循环在 `intro.running` 时只推进演出；`window.__rsr` 加 `intro` / `startNew` / `continuePlay` / `DIFFICULTY` / `layoutsOf` / `doorSwing` / `difficulty` / `picked` |
| `tools/check-decor.mjs` | 布局列表加入三套风灾布局（`--strict` 全过） |

**实现要点**

- **难度只改两件事**：`useLayout(i)` 决定用哪套布局（并把 `difficultyId` 跟着布局改），`startIntro()` 决定播哪种演出。`LAYOUTS` 顺序固定 q1=0 / q2=1 / g1=2 / s1=3 / t1=4——老存档用 `layoutIndex` 指布局，前两套必须留在 0 / 1。`swap()` 只在 `layoutsOf(difficultyId).length > 1`（地震）时可用。
- **风灾布局**：按难度的目标区域撒点（随机顺序吸附 + 空间哈希，同层最小间距 0.2 m，分层起始高度差 0.035 m）→ 物理沉降 → 8 轮推离松弛 → 90 步收尾。门口 `x[5.8,9.2] z[6.2,8.0]` 留空（门扇朝店里打开会扫过）。实测：大风 2 层（1636 + 1564）、堆顶 0.035 m、平均离原槽位 3.98 m；狂风跨货架 3200/3200、堆顶 0.052 m、平均 9.48 m、最远 23.99 m；龙卷风单层、堆顶 0.011 m、平均 9.84 m、最远 24.71 m、1 号唱片离原槽位 15.10 m 落在 (9.37, −3.78)。`check-poses --strict` 三套全过（唱片之间 > 5 mm 0 张、与静态 > 5 mm 0 张、越界 0、落进货架 0）；`check-decor --strict` 全过（装饰最小净空 33.1 / 35.4 / 31.9 mm）。
- **开场动画**：解析路径插值，不重跑 3200 个刚体——动画期间物理世界停在布局位姿上（没有活跃刚体、不步进），播完由 `onDone` 把物理世界重置一遍，渲染实例与刚体就完全对齐了。每张唱片的起飞时刻按难度铺开（地震从震中向外扩散、风灾从门口往里、龙卷风随机），途中绕随机轴翻整数圈（落点朝向才严丝合缝）。门角 `doorAt(t)`：地震只是被震得晃几下（`rattle × sin × exp`），风灾是「撞开 → 抖 → 关上」。镜头抖动直接改相机（`main.js` 每帧先 `player.apply()` 复位）。
- **门扇不拆网格**：`aLeaf` 顶点标记 + 共享 uniform `doorSwing.angle`，描边（`carry: ['aLeaf']`）与「营业中」挂牌一起转，draw call 不变（实测 23–25）；开场结束后门回到关闭，玩家依然出不去。
- **跳过**：`pointerdown`（window 捕获阶段）先于 `mousedown` / `touchstart`，所以点画面跳过时先调 `input.swallowNextPress()`「立牌」，紧跟的那一下按下直接 return；松手或 700 ms 后恢复。空格 / 回车走键盘路径，本来就不产生作业边沿。跳过监听只在画布上或已锁定鼠标时响应，且开场 0.4 s 内不响应。
- **存档记难度**：快照写 `difficulty`（id）与 `meta.difficulty`（显示名），槽位列表与开始面板显示；老档没有这个字段时按布局算（= 地震），格式版本号仍是 1。读档不播开场（`loadSave` 先 `intro.cancel()`）。

**浏览器实开抓到并修掉的缺陷**

1. **启动即失败**：`buildDecor` 把装饰描边（只有 `position`）并进 v0.9.0 起带 `aLeaf` 的 `room-outline` → `mergeGeometries` 返回 `null` → 抛「合并描边几何失败」→ boot 中断、画布黑、开始面板停在静态 HTML（难度按钮都不出现）。修：`decor.js` 补 `import { ensureLeaf } from './door-swing.js'` 并 `ensureLeaf([decorOutline])`。
2. **点画面跳过开场会顺手捡起一张唱片**：跳过后的第一帧 `actions.update` 收到 `primaryPressed`（鼠标）/ `tap`（触屏），准星正对落地唱片时手牌 0 → 1（`tools/verify-v090-g.js` 用记录器抓到）。修：输入层 `swallowNextPress()` + `intro` 的 `onSkipPress`。复验：鼠标 / 触屏跳过都没有作业边沿、手牌保持 0；播完后再点一下仍正常捡起。
3. **短提示被开场提示条压住**：演出期间 `body.intro #toast { display: none }`。
4. **触屏提示提到空格键**：加 `INTRO.hintTouch`「点一下画面跳过开场」。

**验收与取证限制**

- 逐项数值见 `docs/PRD.md` §15；六档视口 + 触屏三档 `problems: []`；静止 131 帧像素差 0；`check-globals` / `check-decor --strict` 退出码 0；控制台 0 条、网络只有文档本身；`file://` 直接打开可玩（`run_script` 在 `file://` 不可用，用真实 `click` + `query #debug` + 截图取证）。
- **2026-12-30 已发版**：tag `v0.9.0`，gitee 私有仓 `dongxu_liu/record-store-rescue`；线上节点 `478909154521259` 就地更新后实开通过（选狂风 → 开新局 → 开场 5.6 s → 进行中、门关回 0、手牌 0、draw call 25、60 fps；控制台 0 条；网络 3 个请求 = 文档 + 平台注入的 page-view 统计 + 水印 `data:` 图）。线上检查时先关掉该页的 `Storage.prototype.setItem`，不覆盖浏览器 profile 里线上站点的存档。
- **指针锁定状态下的合成点击会先丢锁再派发事件**（这台内置浏览器特有，真实浏览器不会）：这条路径下点画面跳过后会顺带弹暂停面板；跳过本身两轮都验到了（一次跳过、一次没跳过，取决于事件到达时锁还在不在），手牌都保持 0。
- v0.8.0 遗留的未验项不变：左 Ctrl 下蹲在真实浏览器里未实机验证、`beforeunload` 离开确认未实测、真机触屏未验。

## 19. v0.9.1 技能改名 / 幽灵打工镜头 / 演示镜头收敛（2026-12-30）

用户 2026-12-30 提的三条：四个技能改名、幽灵打工时镜头切到幽灵附近、演示模式镜头只看唱片落点且不上下晃。规则见 `docs/PRD.md` §7 / §8 / §16。本节只记「实际怎么做的」和踩到的坑。

**改动的文件**

| 文件 | 变化 |
|---|---|
| `src/index.html` | 技能按钮 `.skill-name` × 4 + `title` × 4、暂停面板 `.skill-title` × 4、`#keysHelp` 的技能一行（旧名「提示① / 提示② / 召唤 / 幽灵」全部换掉） |
| `src/game/skills.js` | 提示文案改名（`高亮唱片：…` / `高亮货架：…` / `幽灵打工还在忙` / `幽灵打工：…`）；加 `ghostSlot` / `ghostAnchor`（`launchGhost` 里记下小幽灵的停靠点）；新增 `ghostView()` 并在返回对象里暴露；`clearTransient()` 重置 `ghostSlot` |
| `src/gfx/spirit.js` | 暴露 `position` getter（当前实际位置，不含上下浮动） |
| `src/config.js` | `DEMO.view` 删掉 `lift` / `minY` / `maxY`，改成 `camY: 1.6`（固定高度）；`SPIRIT.view` 新增 `{ back, up, minY, maxY, lookAhead, posRate, lookRate }` |
| `src/game/demo.js` | `view()` 视线改成目标槽位点 `slotPoses[s]`，`py` 固定 `DEMO.view.camY`；返回值多带 `posRate` / `lookRate` |
| `src/main.js` | `applyDemoView` 抽成通用 `applyCineView(dt, view, cam)`（支持 `view.cut` 直接切）；新增 `ghostCam` 平滑状态；主循环 演示 > 幽灵 > 演示空隙（镜头不动）> 玩家 四支；`actions.setEnabled(!demo.running && !ghostV)`；去掉不再用的 `DEMO` import；调试行的技能名、面板提示称呼跟着改 |

**实现要点**

- **技能改名**：`key`（`hint1` / `hint2` / `summon` / `ghost`）、`data-*`、元素 id、存档字段一律不动，只改可见文案。4 个字在 `.skill`（62 px，窄屏 54 px）里分别是 52 px / 48 px，装得下（`verify-v091-a.js` 量过，`verify-v090-d.js` 的六档视口 + 触屏三档 `problems: []`）。
- **演示镜头**：原先 `demo.view()` 的视线是 `records.poseOf(r)`——正在飞的那张（从地面升到 2.8 m 再降回槽位），镜头跟着上下大摆；镜头 y 又随槽位在 1.0–2.6 m 间变。现在 **y 固定 1.6 m**（`DEMO.view.camY`）、**视线固定为目标槽位点**（`slotPoses[s]`），位置 x/z 随目标槽位切换而移动。平滑系数不变（3.5 / 8）。
- **幽灵打工镜头**：一开始按「幽灵位置 + 朝店里退 1.5 m」做，实开发现**小幽灵用 `moveRate 3.2` 的 lerp 横穿店铺只要约 0.5 s**，镜头（4.5 /s）追它的瞬时位置永远落后 3–7 m，根本不在幽灵附近。改成：**镜头位置锚在小幽灵的停靠点**（`ghostAnchor` = 槽位正前方 0.57 m，`launchGhost` 里设）再沿目标槽位面法线往店里退 `SPIRIT.view.back` 1.5 m、抬高 `up` 0.45 m（夹 1.0–2.6）；**视线跟小幽灵此刻的位置**（`spirit.position`）。第一帧 `cut: true` 直接切过去（不滑），之后跟着平滑移动。幽灵收工（`spirit.holding` 变 false）后 `ghostView()` 返回 null，主循环回到玩家视角。
- **镜头接管**：`applyCineView(dt, v, cam)` 统一演示与幽灵的平滑；`cam.init` 为 false 时默认从当前相机位姿起步（不瞬移），`v.cut` 为真则直接取 `v`。接管期间不跑 `player.update`、`actions.setEnabled(false)`（与演示模式一致）。

**踩到的坑**

1. **演示两张唱片之间的 50 ms 空隙会闪回玩家视角**：`demo.running` 为真但 `demo.view()` 返回 `null`（`cur` 已落地、下一张还没起飞）。v0.8.0 的 `applyDemoView` 在这种情况下是「直接 return，镜头不动」；抽成 `demoV ? ... : player.apply()` 之后，这一帧落到「玩家视角」那一支 → 相机跳回玩家一帧再滑回来。修：主循环里加一支「演示进行中但没有 view → 镜头停在原地」，不碰相机也不复位 `demoCam.init`。实拍值：修之前某一帧正好撞上（`view: null`、`cam = 玩家位置`），修之后逐帧 40 个样 **0 次**落在玩家位置。
2. **幽灵镜头追不上幽灵**（上面已写）：改锚停靠点 + 切镜。

**验收与限制**

- 逐项数值见 `docs/PRD.md` §16；脚本 `tools/verify-v091-a.js` / `-b.js`（实拍）/ `-c.js`（逐帧采样）。
- 回归：`tools/verify-v090-a.js`、`tools/verify-v090-d.js` 全过；控制台 0 条。`tools/verify-v080-c.js` 里关于演示镜头的部分只采样了 `demo.view()` 的原始数值、没有断言视线对象，仍能跑，但那里的数值已是旧语义（看飞行中的唱片）。

## 20. v0.9.1 追加（2026-12-30 晚）：高亮光柱、高亮边框、重新开始回主菜单

用户 2026-12-30 晚提的三条；规则见 `docs/PRD.md` §7 / §9 / §10 / §17。本节只记实现与踩到的坑。

**改动的文件**

| 文件 | 变化 |
|---|---|
| `src/gfx/highlight.js` | 新增 `beams` InstancedMesh（光柱：圆台几何 + 1×64 canvas 渐变贴图，竖直向上），`setRecords` / `hideRecords` 同步；`plane` 从 `PlaneGeometry(1,1)` + `scale` 改成一块 5 个四边形的几何（1 填充 + 4 边框，顶点色 RGBA），新增 `shapePlane(w, h, fillAlpha)`；`setTarget` 里调 `shapePlane`，去掉 `planeMat.opacity` 与 `plane.scale`；`renderOrder` 22；返回 `beams` |
| `src/config.js` | `HIGHLIGHT` 新增光柱参数（`beamColor / beamBottom / beamTop / beamHeight / beamOpacity`）与边框参数（`frameColor / frameOpacity / frameRatio / frameMin / frameMax`） |
| `src/main.js` | `restart()` 改为回到没选难度的主菜单（详见下）；`hud.onStart` 没选难度点主按钮只提示「先选一个难度」；`bootSaveDifficulty` 改成可变的 `menuSaveDifficulty`（`restart()` 里清空） |
| `src/ui/hud.js` | `showStart()`（重新显示 `#start`）；`pickedId` 可以是 `null`：`renderStart` 说明行写「先选一个难度（选好后再点下面的按钮开新局）」，`primaryMode()` 把 `null` 当「继续」（有存档时） |

**实现要点**

- **光柱**：`CylinderGeometry(beamTop, beamBottom, beamHeight, 12, 1, true)` 后 `translate(0, beamHeight/2, 0)`（底在原点）；1×64 的 canvas 渐变（`rgba(255,230,128, 0.42 → 0)`，`CanvasTexture`、sRGB、Linear 过滤、无 mipmap）；实例矩阵只有平移（不跟唱片旋转），所以光柱竖直向上。draw call +1（仅高亮唱片开启时）。
- **边框**：一开始做成独立的 `frame` 网格（4 条矩形动态刷顶点）时，最坏场景的 draw call 到了 **31**（超 30 的线）——于是把边框并进高亮面片那同一块 `plane` 几何（顶点色带 alpha：three 的 `vertexAlphas` 会在 `color` 属性 itemSize = 4 时启用）。边框色 `#ffdb4d`、alpha 0.95；填充用原来的 `HIGHLIGHT.color` 与该粒度 opacity。几何改成米制后不再用 `scale`（旧脚本里读 `plane.scale` 的断言已不适用；`highlight.plane.visible` 仍可用）。`renderOrder 22` 在编号面片（21）之上。
- **重新开始 → 主菜单**：`restart()` 顺序——取消开场 / 放弃演示 → 若在暂停面板里只关面板（不调 `setPause(false)`，因为它会请求鼠标锁定）→ `resetWorld()` → `started = false` → `input.exitLock()` → `music.setPaused(true)` → `actions.setEnabled(false)` + `highlight.hideRecords/hideTarget` + 清锁定提示 → `pickedId = null`、`menuSaveDifficulty = null` → `hud.setStartMode({loaded:false})` + `showStart()` + `hud.showStart()`。`started=false` 后主循环整段不跑（玩家不动、不计时、不自动存档），锁定变化的回调因为 `!started` 也不会再弹暂停面板。
- **没选难度**：`hud.setStartDifficulty({picked: null})` → `renderStart` 四个按钮都不带 `.on`，说明行写「先选一个难度（选好后再点下面的按钮开新局）」；点主按钮走 `hud.onStart('new')` → `main.js` 判断 `!pickedId` 只 `hud.toast('先选一个难度')`。选了难度 → 按钮高亮 + 说明更新 → 再点「进入店铺」走 `startNew(pickedId)`（照旧 `resetWorld` + 播开场）。
- 开始面板原有的次按钮「重新开始」（有存档时）也会走 `restart()`；此时 `!started`，它只把已选难度清掉（`pickedId = null; showStart()`）。

**踩到的坑**

1. **`vertexColors` 要顶点色带 alpha 才能同时表达填充与边框的不同透明度**：`MeshBasicMaterial` 的 `vertexColors: true` + `color` 属性 itemSize = 4 → three 以 `vertexAlphas` 编进着色器。像素探针验证了边框（alpha 0.95）确实比同区域填充亮得多。
2. **独立边框网格会把最坏 draw call 顶到 31（超 30 的线）**：合并进填充面片那同一块几何后回到 29–30。
3. **等别：旧 `plane.scale` 语义没了**：`plane` 现在是米制几何（`scale = 1`）；描/探针要用几何顶点算尺寸，`verify-v091-d.js` 就是这么读的。

**验收与限制**

- 逐项数值见 `docs/PRD.md` §17；脚本 `tools/verify-v091-d.js`（几何 + 材质断言 + 像素探针 + 重新开始全流程）。
- 回归：`verify-v090-a.js`、`verify-v090-d.js`、`verify-v091-a.js` 全过；`verify-v090-b.js` / `-c.js` 里「重新开始后播开场」那一步已随需求改变，文件头加了「部分过期」横幅。

## 21. v0.9.1 追评（2026-12-30 下午）：幽灵打工、幽灵重塑、暂停面板 tab、通关庆祝与结算

用户 2026-12-30 下午提的 10 条；规则见 `docs/PRD.md` §7 / §10 / §18。本节只记实现与踩到的坑。

**改动的文件**

| 文件 | 变化 |
|---|---|
| `src/config.js` | `SKILLS.ghostFlySec` 1.1→1.35、`ghostGapSec` 0.07→0.28；`SPIRIT.moveRate` 3.2→2.2、`holdSec` 1.2→1.6；`HIGHLIGHT` 新增 `recordBorderColor 0xffe066 / recordBorderOpacity 1 / recordBorderW 0.011 / ghostColor 0x4da3ff`；新增 `LEVELFX { color: 0xffd84a, dur: 1.05 }`；新增 `FINALE { orbitSec 6.5, orbitRadius 6.6, orbitHeight 3.3, orbitLookY 1.2, moveSec 0.9, stage: { cam:[0,1.82,2.1], look:[-0.55,1.8,0], spirit:[0.55,1.86,0] }, burstEvery 0.72, faceEvery 0.72, settleDelay 1.4, confetti 170, gravity 7.5 }` |
| `src/gfx/highlight.js` | `boxes` 几何改成盒体 + 4 条边框并成一块（顶点色 RGBA：盒体 24 顶点 alpha 0.5、边框 96 顶点 alpha 1）；新增 `ghostRec` 蓝框（12 条细盒拼的唱片外框）+ `setGhostTarget(pose) / hideGhostTarget()`，`renderOrder 23` |
| `src/gfx/spirit.js` | 重写：白布圆头布裙（`LatheGeometry` 22 段 + 下摆 sin 波浪 + 白→浅灰蓝顶点色）+ 两只小球手 + 顶点色脸（`addOval / addArc / addFace` 4 种表情）+ 礼花筒 `popper`；`buildSpirit(face)` 整块重建；`setFace` 换几何、`setPopper / popperTip / snapTo / face / popperOn` |
| `src/gfx/levelfx.js`（新） | `createLevelFx(gfx)`：平放的 `Torus(0.45, 0.03)` 金色环，1.05 s 内 y 0.22→2.17、scale 0.65→2.25、opacity 0.9→0；`play(x, z)`、`update(dt)`、`active`、`ring` |
| `src/game/finale.js`（新） | `createFinale({ gfx, spirit, hud, getRows })`：orbit → move → stage 三段；礼花 `InstancedMesh(PlaneGeometry 0.058×0.038, 170)`、`instanceColor` 7 色、重力 7.5；`start(rows)` 加 `body.finale`、`hud.setSettleRows(rows)`；`close()` 清理；`update(dt)` 推进；暴露 `active / done / phase / reset / start / close / update / confetti / particles` |
| `src/game/skills.js` | `import SLOT_OK`；`ghostCur / ghostAnchor`、`uses = { hint1, hint2, summon, ghost }`；`castGhost` 三段挑片（手牌 → 补齐部分归位专辑 → 随机）；`update` 每帧 `records.poseOf(ghostCur)` → `spirit.snapTo(+0.28)` + `highlight.setGhostTarget`，串行（`ghostFlying===0` 才扣 `ghostGap`）；`landGhost` / `clearTransient` / `flushGhost` 清 `ghostCur` 与蓝框；四个 cast 成功各 `uses.x++`；`recount` 升级调 `onLevelUp(lv)`；`reset / restore` 清零 uses；暴露 `uses / ghostView / ghostBusy` |
| `src/game/shelf.js`、`src/game/actions.js` | `shelf.stats` 加 `wrongRecords / badPlaces`（`place` 错放计数，`reset / restore` 清零）；`actions` 加 `counts = { pick, place, retrieve, drop }` 与 `resetCounts()` |
| `src/index.html` | `#pauseBtnTouch` 去掉 `hidden` 常显；`#hudBtns` 加 `#hudSkillBtn`「技能」；`#pausePanel` 改「页头 + `.ptabs` 四 tab + `#tabBody` 四 pane + `.resume-bar`」；新增 `#settlePanel`（`board` / `board-kicker` / `board-title` / `#carveList` / `board-foot` / `#settleClose`） |
| `src/ui/style.css` | 暂停面板 tab 样式（`.ptabs` / `.tab[hidden]` / 单栏 560 px）；`body:not(.touch) #hudBtns { display:none }`；`#levelUp` 字号 24 px；`body.finale` 收起 HUD 清单；木板背景（横向木板条）+ `#settlePanel .board` + `.carve-list li` clip-path 刻字动画 |
| `src/ui/hud.js` | options 加 `onSkills / onSettleClose`；`pauseTab / setPauseTab / applyTab`；`#hudSkillBtn` 绑 `onSkills`；`setTouch` 不再切 `pauseBtnTouch.hidden`；`setSettleRows / showSettle / hideSettle / settleShown`（`showSettle` 逐行 `setTimeout(120 + i×200)` 加 `.on`） |
| `src/main.js` | `import createFinale / createLevelFx`；`levelFx`、`finale`、`openSkillsPanel()`、`settleRows()`（12 行）；hud 选项接 `onSkills / onSettleClose`；`createSkills({ onLevelUp })` → `levelFx.play(player.x, player.z)`；`resetWorld / loadSave` 里 `finale.reset()` + `actions.resetCounts()`；主循环：`inp.pause` 加 `&& !finale.active`、`started && !paused` 里加 `finale.active` 支、完成检测 `if (!finale.done && !demo.running && ok >= recordCount && flights.count()===0) finale.start(settleRows())`、`levelFx.update(dt)`；onLockChange 忽略庆祝期间；`window.__rsr` 暴露 `levelFx / finale` |

**实现要点**

- **幽灵跟唱片**：`ghostCur` 是正在飞的那张；`skills.update` 每帧读 `records.poseOf(ghostCur, tmp)`（当前飞行位姿）→ `spirit.snapTo(tmp.x, tmp.y + 0.28, tmp.z)`（直接贴过去，不用 lerp——唱片 1.35 s 横穿全店，`moveRate` 2.2 的 lerp 追不上）+ `highlight.setGhostTarget(tmp)` 把蓝框套在同一处。串行：`ghostFlying > 0` 时不扣 `ghostGap`，落地后 `ghostGap = ghostGapSec`（0.28）再起下一张。
- **幽灵挑片**：`castGhost()` 先扫手牌栈（槽位空才选），然后按专辑序找「0 < 已正确归位 < 专辑张数」的专辑、把缺的且可归位的（`state===GROUND && !transit && shelf.isEmpty && !flights.has`）补进队列，余下名额再从可归位地面唱片里做部分洗牌随机抽。`want = ghostCount()` 只限制地面张数。
- **幽灵建模**：`LatheGeometry` 轮廓上半是球（半径 R、球心在 y=0.02R）、下半外张成布裙到 −2.1R；下摆按 `sin(θ×5)` 做放射 + 上下波浪；顶点色从头顶白渐变到下摆浅灰蓝。手是 `SphereGeometry(R×0.33)` 压扁成 (1, 1.2, 0.82)、放在 (±1.06R, −0.52R, 0.52R)、颜色 `#e2ecf6`（比布身略暗才分得出）。脸是一组平放在 z=1.06R 的顶点色几何：`CircleGeometry`（椭圆眼 / 圆嘴 / 半圆张嘴）与 `RingGeometry` 扇段（弯眼 / 微笑弧），由 `MeshBuilder` 并进身体同一块网格；`setFace` 换表情时 `buildSpirit(face)` 重建整块几何并 `dispose` 旧的。
- **通关庆祝**：`finale.update(dt)` 接管相机（`orbit` 用 `a0 + smoothstep(t/orbitSec)·2π` 绕 (0,0) 半径 6.6 高 3.3；`move` 0.9 s 从绕店终点平滑到舞台机位；`stage` 固定机位）。`stage` 每 `burstEvery` 秒 `burst()` 从 `spirit.popperTip()` 喷 26–33 片（`next` 环形复用粒子槽），每 `faceEvery` 秒按 `happy / wow / wink / happy` 轮换表情；`updateConfetti` 积分重力与阻力并写 `InstancedMesh` 矩阵；`t >= settleDelay` 时 `hud.showSettle()`。舞台阶段 `spirit.setFace('happy') / setPopper(true) / appear(stageSpirit)` 在建 `move→stage` 那帧做。
- **结算数据**：`settleRows()` 读 `skills.snapshot()`、`skills.uses`、`actions.counts`、`shelf.stats.wrongRecords / badPlaces`、`elapsedMs`、`difficultyLabel()`、`catalog.recordCount / albums.length`。`showSettle` 每行 `setTimeout(120 + i × 200)` 加 `.on`（`clip-path: inset(0 100% 0 0)` → `inset(0)`，0.42 s steps(10)）；`hideSettle` 清掉计时器。点「收起木板」走 `hud.onSettleClose` → `finale.close()` + `input.requestLock()`。
- **暂停面板 tab**：`#tabBody .tab[data-tab]` 四个 pane；`applyTab()` 给当前 tab 按钮加 `.on`、别的 pane `hidden = true`；`setPausePanel(open)` 打开时 `applyTab()`。侧边「技能」按钮 `onSkills` → `setPauseTab('skills') + setPause(true)`（暂停时 `setPausePanel(true)` 也会再 `applyTab()`）。
- **PC / 触屏布局**：`body:not(.touch) #hudBtns { display: none }`（左侧常驻菜单在 PC 不显示）；右上角 `#pauseBtnTouch` 不再按触屏切换显示（PC 也常显，点了走同一个 `onPauseTouch`）。

**踩到的坑**

1. **脸平面放进球体里**：`faceMesh.position.z = R×0.985` 比头部最鼓处 `R×1.0` 靠里 → 平脸中间被鼓起的布面挡在后面，只有两侧的眼睛露出来（微笑 / 张嘴 / 圆嘴都看不见）。挪到 `R×1.06` 后全部可见；随后把脸从「贴图 plane」改成「顶点色几何并进身体网格」，省 1 次 draw call（最坏 31 → 30）。
2. **`boxes` 的顶点色带 alpha 是两段**：前 24 个顶点（`BoxGeometry` 一份）是盒体、后 96 个（4 条 `BoxGeometry` 各自 24 个）是边框——拼几何时顺序固定（`parts = [box, 上, 下, 右, 左]`），按 `i >= 24` 分色。
3. **`ghostRec` 是最外层框**：比唱片宽 16 mm、高 16 mm、厚 20 mm，12 条细杆（`gt=0.011`）分三层拼；`renderOrder 23` 在 `plane`（22）之上，`depthTest: false` 半透明 0.95。
4. **结算木板别画竖线**：初版 `repeating-linear-gradient` 带竖向分隔 → 实拍像表格格子；改成 180° 横向木板条（40 px 亮 / 2 px 暗缝 / 42 px / 84 px / 2 px 暗缝）+ 两条淡木纹。
5. **暂停面板 tab 化会让老脚本点不到旧按钮**：`#pRestart` 现在在「存档」tab 的 pane 里（默认打开「技能」tab，pane `hidden` → 矩形 0×0）；`verify-v091-d.js` 要先点 `#ptabs button` 「存档」。同理 PC 隐藏了 `#hudBtns`，要验触屏「重开」按钮得先 `hud.setTouch(true)`。
6. **`window.__rsr` 的调试浮层**：`?debug=1` 下 `#debug` 不在 `body.finale` 的隐藏清单里，通关截图能看到它；正常发布版 `#debug` 本来 `hidden`。
7. **幽灵的近景取证**：`?debug=1` 保留绘制缓冲，`canvas.toDataURL` / `drawImage(canvas)` 才能拿到 WebGL 画面；截图脚本用 `R.setPause(true)` 把主循环的相机/技能更新冻住，再直接摆相机、隐藏 `#pausePanel`、借 `body.finale` 收起 HUD，最后 `R.gfx.render()` 后用 2D canvas 缩到 960 px 再做 `fetch('/__dump?name=…')` 存盘（不经过上下文 base64）。

**验收与限制**

- 逐项数值见 `docs/PRD.md` §18；脚本 `tools/verify-v092-a.js` / `-b.js` / `-c.js`、`tools/check-calls-v092.js`、出图 `tools/shot-v092-ghost.js` / `tools/shot-v092-stage.js`。
- 回归：`verify-v091-a.js`、`verify-v090-a.js`、`verify-v091-d.js`（已更新）全过；控制台 0 条。
- 限制：技能使用次数、错放计数不存档（读档清零，结算按当前会话）；`run_script` 单次 `page.evaluate` 时间过长会超时（出图脚本被拆成两段）；监工审核在「脸并入网格」前做的，合并后视觉一致（重出过截图核对）。

## 22. v0.9.2 幽灵打工去镜头 + 面朝货架 + 玩家步数（2026-12-30）

用户 2026-12-30 15:20 提的 3 条；规则见 `docs/PRD.md` §7 / §10 / §19。本节只记实现与踩到的坑。

**改动的文件**

| 文件 | 变化 |
|---|---|
| `src/config.js` | `PLAYER.stepLen = 0.65`；删 `SPIRIT.view`（幽灵镜头参数） |
| `src/game/skills.js` | 删 `ghostView()` / `ghostAnchor` 与返回对象的 `ghostView`；`castGhost()` 当场 `hand.remove` 挑中的手牌 + `hud.setHand`，出现时 `spirit.setFacingYaw(第一张的货架朝向)`；`launchGhost` 的 fromHand 不再读手牌、槽位被占兜底（塞回手里 / 满则落脚边）、起飞时 `spirit.setFacingYaw(Math.atan2(-face.n[0], -face.n[2]))`；`flushGhost` 处理排队中的手牌（直接放回原位）；`landGhost` 落地失败补 `state[r] = GROUND`；返回对象加 `get ghostTarget()`（验收用） |
| `src/gfx/spirit.js` | 加 `facing` 状态 + `setFacingYaw(yaw)` / `facingYaw`：`update` 里 `mesh.rotation.y = facing === null ? gfx.camera.rotation.y : facing`；`appear` / `hide` 复位 null |
| `src/main.js` | 删 `ghostCam` 与幽灵镜头分支；`actions.setEnabled(!demo.running)`；步数累计 `walkDist` + `steps()` + `resetWalk()`（`resetWorld` 在 `player.setPose` 之后调、`loadSave` 在 `save.apply` 后调），计时块里按 `player.state` 位移累计；`settleRows()` 加「步数」行；`__rsr.walk` |

**实现要点**

- **手牌当场清空**：`castGhost` 把挑中的手牌从 `hand.stack` 里拿走并刷新手牌栏；`transit[r] = 1` 标记「幽灵已接手」；`state[r]` 保持 `IN_HAND` 直到 `landGhost` → `shelf.place` 置 `SLOT_OK`。排队中的手牌不在手里、也不在世界里——所以 `launchGhost` 起飞时不再检查 / 再从手牌拿，`flushGhost`（强制存档）对排队中的手牌直接 `records.setPose(slotPose)` + `shelf.place(r, r)` 落位（槽位被占则 `state=GROUND` + `physics.drop`），避免存档里出现「不在手牌也不在架上」的半空唱片。
- **不抢镜头 / 玩家自由**：主循环删掉 `ghostV` 分支后，只有演示模式接管相机；幽灵干活时主循环照常 `player.update → actions.update → skills.update`，`actions.setEnabled(!demo.running)` 恒为真。碰撞边角：玩家可把别的唱片放 / 错放进幽灵还在飞的槽位——`landGhost` 的 `shelf.place` 失败分支改成先把 `state[r] = GROUND` 再 `physics.drop`（旧版漏了 state，以前玩家被冻结碰不到）。
- **面朝货架**：`spirit` 默认 `mesh.rotation.y = gfx.camera.rotation.y`（脸朝玩家）；`facing` 非 null 时改用固定角。本地 +Z 是脸的方向，要朝货架（指向 −face.n）→ `yaw = Math.atan2(-face.n[0], -face.n[2])`。`castGhost` 出现即朝第一张的货架，每次 `launchGhost` 换成新目标货架的朝向；落地后小幽灵在槽位前停 1.6 s 再淡出，朝向保持。通关庆祝 `appear` 时 `facing` 复位 null → 照旧脸朝镜头。
- **步数**：`walkDist` 只在 `started && !paused && !intro.running && !finale.active` 的正常游玩块里累计（`!demo.running` 内）；每帧拿 `player.state.x/z` 与上一帧比，`Math.hypot(dx, dz)` 加到路程；`steps() = Math.floor(walkDist / PLAYER.stepLen)`。结算行插在「完成」与「等级」之间：`步数 = N 步（走了 M 米）`。

**踩到的坑**

1. **手牌「清空」不能只改 HUD**：手牌被幽灵接手后若还留在 `hand.stack`，玩家摆牌 / 轮换 / 丢弃都会摸到它。必须在 `castGhost` 当场拿走，并把 `launchGhost` 里旧的「队列到点再从手里拿」逻辑改掉。
2. **`flushGhost` 的排队手牌会变半空**：旧版排队中的手牌「原样留在手里」（`transit = 0`），现在手已空 → 强制存档前必须把它们放回原位，不然存档里会出现 `IN_HAND` 却不在手牌列表里的记录。
3. **`resetWalk` 顺序**：`resetWorld` 里先 `resetWalk()` 再 `player.setPose(出生点)` 会把「上一局位置 → 出生点」的位移记成步数；放到 `setPose` 之后才对。
4. **旧验收脚本查 `skills.ghostView`**：`verify-v091-a.js` / `-c.js` 里直接调 `R.skills.ghostView()` 会 `TypeError`；已按「不抢镜头」更新（`'ghostView' in R.skills === false`、没有幽灵镜头分支，幽灵朝向与货架 yaw 误差 0°，与镜头夹角 ≥ 77°）。

**验收与限制**

- 逐项数值见 `docs/PRD.md` §19；脚本 `tools/verify-v093-a.js`、`tools/shot-v093.js`（实拍 `tools/out/v093-ghost-facing-shelf.jpg` / `v093-ghost-side.jpg`）。
- 回归：`verify-v092-a/b/c`、`verify-v091-a/c/d` 全过；`check-globals` 退出码 0；控制台 0 条。
- 限制：步数不存档；手牌被幽灵拿走后按 G 丢弃 / 轮换手牌都不会碰到它（已不在手牌）。
