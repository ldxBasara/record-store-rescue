# 震后唱片店 Record Rescue · 变更记录

> 只记落地的东西。未发版（无 commit / tag / 部署）时写里程碑与日期。

## 项目说明 + MIT 开源许可（2026-12-30）

按用户要求更新「项目说明」，写明：这是一个**类图书整理游戏**，**仅用于学习交流**，以 **MIT 许可证**开源，由 **Minimax m4** 与 **DeepSeek V4.1 Flash 1214** 联合制作。

- 改动：`README.md` 开头加「项目说明」一段、末尾加「许可与制作」一节；新增 `LICENSE`（MIT，Copyright (c) 2026 dongxu_liu）；`package.json` 加 `"license": "MIT"` 并更新 `description`；面板项目描述与 gitee 仓库简介同步。
- 2026-12-30 同日：gitee 仓库改为**公开**；commit `395a2ac`（v0.9.2 + 项目说明/MIT）已推送 gitee `master`；新建 **GitHub 公开仓** `ldxBasara/record-store-rescue`（remote `github`，推送 `master` 与 tag `v0.9.0`、`v0.9.1`；主页指向线上试玩，topics: threejs / rapier / webgl / game / single-file-html）。
- 未动代码 / 产物 / 线上页面（当时线上仍是 v0.9.1）；随后 v0.9.2 相关改动提交为 `395a2ac` 并已发版上线（见上）。

## v0.9.2 幽灵打工不再抢镜头 + 面朝货架 + 玩家步数（2026-12-30，已发版）

用户 2026-12-30 15:20 提的 3 条，全部实现并在内置浏览器实开验收。**2026-12-30 16:07 已发版**：tag `v0.9.2`，commit `395a2ac`（feat）+ `2b94118`（docs）+ 发版文档提交；gitee 公开仓（`dongxu_liu/record-store-rescue`）与 GitHub 公开仓（`ldxBasara/record-store-rescue`）双远端；线上 `https://record-store-rescue.space.mcode.cn`（节点 `478909154521259`）就地更新。产物 5.58 MB（sha256 `296c8699ce3d5a4c1bdf81e60f02c5eb382332b6f5f4791d3ee9902b7b162be9`）。

**需求 → 改法**

| # | 需求 | 改法 |
|---|---|---|
| ① | 使用幽灵打工时镜头不要跟着幽灵走；放技能后幽灵直接开始干活、清空玩家手里的唱片，玩家可以继续干别的 | `skills.js`：删 `ghostView()` / `ghostAnchor`；`castGhost()` 当场把挑中的手牌从手牌栈拿走（`hand.remove` + `hud.setHand`，手牌立刻清空），`launchGhost` 的 fromHand 不再从手牌取；`main.js`：删 `ghostCam` 与幽灵镜头分支（镜头始终玩家视角），`actions.setEnabled(!demo.running)`（幽灵干活期间玩家可走动 / 拾取 / 摆放 / 用技能）；`config.js` 删 `SPIRIT.view` |
| ② | 幽灵干活时面朝货架 | `spirit.js` 新增 `setFacingYaw(yaw)` / `facingYaw`：非 null 时 `mesh.rotation.y` 用固定角，null 跟镜头；`appear` / `hide` 复位 null；`skills.js` 在 `launchGhost` 按目标槽位面法线算 `atan2(-face.n[0], -face.n[2])`（本地 +Z 指向货架），`castGhost` 出现那刻就朝第一个货架 |
| ③ | 记录玩家步数并显示在结算面板上 | `config.js` `PLAYER.stepLen = 0.65`（米 / 步）；`main.js` 在正常游玩块里按 `player.state` 水平位移累计 `walkDist`（演示 / 暂停 / 开场 / 通关不算），`resetWorld` / `loadSave` 清零（resetWalk 放在 setPose 之后）；`settleRows()` 新增一行「步数 = N 步（走了 M 米）」（第 4 行，木板变 13 行）；`__rsr.walk` 暴露 `{ dist, steps }` |

**我定的**：步长 0.65 m/步、步数 = floor(累计水平路程 / 0.65)（贴墙蹭路也算）；结算显示「N 步（走了 M 米）」；步数不存档（读档 / 重开清零，按当前会话）；手牌被幽灵拿走时 `state` 保持 IN_HAND 直到落地（由 `transit` 标记），强制存档 `flushGhost` 把排队中（已不在手牌）的手牌直接放回原位、正在飞的那张走 `landGhost`；排队期间槽位被玩家占了 → 手里放得下就塞回手里、手牌满就落回脚边；`landGhost` 落地失败补上 `state[r] = GROUND`（以前玩家被冻结碰不到，现在玩家能同时占槽位）。

**验证**（内置浏览器实开，`?debug=1` 固定一个 URL；逐项数值见 `docs/PRD.md` §19）

- 脚本：`tools/verify-v093-a.js`（步数 / 放技能清手牌 / 不抢镜头 / 玩家能动 / 面朝货架 / flushGhost 兜底）、`tools/shot-v093.js`（背后 / 侧面实拍，存 `tools/out/v093-ghost-facing-shelf.jpg` / `v093-ghost-side.jpg`）；更新 `verify-v091-a.js` / `-c.js`（幽灵镜头断言改成「不抢镜头」）、`verify-v092-b.js`（木板用例 13 行含步数）、`verify-v092-c.js`（先按住 W 走 0.7 s，验「步数 = 3 步（走了 2 米）」）。
- 步数：按住 W 1 s → 走 2.885 m（净位移 2.81 m，沿路微滑）、4 步；`startNew` 后 0 / 0。
- 放技能瞬间：手牌 2 → 0（HUD「手牌 0 / 10 …」）、`skills.ghostView` 不存在；相机在玩家（offPlayer 0、y 1.6）。
- 幽灵干活期间：按住 W 走 1.6 m（旧版被冻结）、还能捡地上的唱片（手牌 0 → 1）；4 张（2 手牌 + 2 地面）全归位 ok 0 → 4、两张手牌 `state` → 2。
- 面朝货架：26 个干活采样 `mesh.rotation.y` 与货架朝向 `atan2(-n.x, -n.z)` 误差 0°（两块不同朝向货架：−3.1416 / 0），与镜头朝向夹角最小 77.3°。
- flushGhost：手里 2 张 → 放技能 0.4 s 后 `requestSave(true)` → 手牌仍 0、`ok` +2、states [2,2]、`ghostBusy=false`、幽灵收起。
- 回归：`verify-v092-a/b/c`（六档视口 `problems: []`、13 行木板全部刻出）、`verify-v091-a/c/d` 全过；`check-globals` 退出码 0；控制台 0 条。

**发版记录（2026-12-30 16:07）**

- git：`395a2ac`（`feat: v0.9.2 幽灵打工去镜头/面朝货架/玩家步数 + 项目说明与 MIT 许可证`）+ `2b94118`（docs 登记 GitHub 远端）已推 gitee 与 GitHub；附注 tag `v0.9.2`（指向 `395a2ac`，双远端都推）；gitee 仓 2026-12-30 改为**公开**，GitHub 公开仓 `ldxBasara/record-store-rescue`（gh 登录 `ldxBasara`）新建。
- 部署：`website_deploy` 就地更新节点 `478909154521259`（主域名不变）；发布内容 `dist/site/index.html` 与验收用 `dist/record-store-rescue.html` 逐字节一致（sha256 `296c8699…`，本地 5,846,697 字节）。
- 线上实开（内置浏览器新开临时标签页，只读，未动用户标签页）：线上文件 5,853,225 字节（本地 5,846,697 + 平台注入 6,528），含 `setFacingYaw`（2 处）、无 `ghostView`；`window.__rsr` 里 `'ghostView' in skills === false`、`ghostTarget` / `spirit.setFacingYaw` / `walk` 都在、`facingYaw=null`、`finale` / `levelFx` / `ghostRec` 在；四个 tab、结算面板、PC 布局（`#hudBtns` 隐藏、右上角暂停可见）、四个新技能名；开始面板正常。控制台 0 条 warning / error；网络 3 条 = 文档 + 平台 page-view（204）+ 水印 `data:` 图。
- 面板：pin 从 v0.9.1 挪到 **v0.9.2**（`4722edd2-30d2-419d-9c7b-127305d25db4`）；新建 `v0.9.3`（`63eb5e6a-22eb-47a3-843f-a46412b9a37c`，`isCurrent=0`）给后续新卡挂；5 份文档再同步。

**没做 / 留到后面**：步数不进存档；真机触屏未验（沿用旧结论）。

## v0.9.1 追评：幽灵打工优化、幽灵重塑、暂停面板 tab 化、通关庆祝与结算（2026-12-30，已随 v0.9.1 发版）

用户 2026-12-30 下午提的 10 条，全部实现并在内置浏览器实开验收；幽灵新造型另请独立监工（verifier agent）读图审核通过。**2026-12-30 随 `v0.9.1` 一起发版**（此前未提交；与同日的「技能改名 / 光柱边框」两批一起上线）。产物 5.58 MB（sha256 `7d5b8537dc6b0ccf4199c1128be44d6877914d1eac468cd5bcf86d043941809f`）。

**需求 → 改法**

| # | 需求 | 改法 |
|---|---|---|
| ① | 幽灵动画太快看不清、看不到恢复的是哪张 → 拉长；移动到被恢复的唱片附近；被恢复的唱片用蓝色边框高亮 | `config.js`：`SKILLS.ghostFlySec` 1.1→1.35、`ghostGapSec` 0.07→0.28；幽灵改成**串行**（一张落地隔 0.28 s 再起下一张，`ghostFlying===0` 才扣 `ghostGap`）；`skills.update` 每帧 `records.poseOf(ghostCur)` → `spirit.snapTo(唱片 + 上方 0.28 m)` + `highlight.setGhostTarget(pose)`；`highlight.js` 新增 `ghostRec`（12 条细盒拼的蓝色唱片外框 `#4da3ff`、比唱片大 16 mm、`renderOrder 23`）与 `setGhostTarget / hideGhostTarget`；`landGhost` / `clearTransient` / `flushGhost` 收起 |
| ② | 幽灵优先级：手里的 → 补齐玩家已摆上一部分的专辑 → 随机 | `skills.castGhost` 三段挑片：手牌栈顶往下（槽位空才选）→ 按专辑序扫「0 < 已正确归位 < 专辑张数」的专辑，把缺的（可归位的）补进队列 → 余下名额从可归位的地面唱片里随机抽；`want = ghostCount()` 仍是地面张数上限（手牌不占名额） |
| ③ | 暂停菜单重新设计，加 tab 切换 | `index.html` 的 `#pausePanel` 改「页头 + `.ptabs`（技能 / 存档 / 设置 / 操作说明）+ `#tabBody` 四个 `.tab` + 底部「继续」」；`hud.js` 新增 `pauseTab / setPauseTab / applyTab`（打开时渲染当前 tab，默认「技能」）；`style.css` 两栏栅格改单栏 560 px + tab 样式 |
| ④ | 屏幕侧面菜单加「技能」按钮，点了直接切到技能 tab | `#hudBtns` 加 `#hudSkillBtn`「技能」；`hud.js` 绑 `onSkills`；`main.js` 的 `openSkillsPanel()` = `setPauseTab('skills') + setPause(true)` |
| ⑤ | PC 端左侧不显示菜单，暂停按钮放右上角 | `style.css` `body:not(.touch) #hudBtns { display: none }`；右上角 `#pauseBtnTouch` 去掉 `hidden` 常显（PC 与触屏都能点，PC 点了打开暂停面板）；`hud.setTouch` 不再切 `pauseBtnTouch.hidden` |
| ⑥ | 幽灵建模太丑 → 圆脑袋（球被布盖住）+ 两个小手、白色、按 4 张参考图重设计、找监工审核 | `spirit.js` 重写：`LatheGeometry` 圆头布裙（下摆 sin 波浪 + 白→浅灰蓝顶点色渐变）+ 两只小球手 + 脸（顶点色图形并进身体同一块网格，可切 idle / happy / wow / wink）+ 礼花筒 `popper`（条纹圆锥 + 环，`setPopper`）；新增 `snapTo / popperTip / face / popperOn`；监工审核 8.0/10 通过 |
| ⑦ | 高亮唱片时也高亮唱片边框 | `highlight.js` 的 `boxes` 几何改成「盒体 + 4 条边框」（顶点色 RGBA：盒体 alpha 0.5、边框 `#ffe066` alpha 1；`HIGHLIGHT.recordBorder*`），仍是一块几何 1 次 draw call |
| ⑧ | 升级时角色周围升起特效圈，提示文字再大一些 | 新 `src/gfx/levelfx.js`：`Torus` 平放（0.45 / 0.03、`#ffd84a`、`depthTest: false`、`renderOrder 30`），1.05 s 内 y 0.22→2.17、scale 0.65→2.25、opacity 0.9→0；`skills.recount` 升级时调 `onLevelUp(lv)` → `main.js` 的 `levelFx.play(player.x, player.z)`；`#levelUp` 字号 18→24 px |
| ⑨ | 通关：镜头先绕店一圈 → 小幽灵拿礼花筒连放多个礼花（表情要有变化） | 新 `src/game/finale.js`：`orbit`（6.5 s，半径 6.6 / 高 3.3 绕 (0,0) 看 (0,1.2,0)）→ `move`（0.9 s 到舞台机位 `[0,1.82,2.1]` 看 `[-0.55,1.8,0]`）→ `stage`：每 0.72 s 从 `spirit.popperTip` 喷 26–33 片礼花（`InstancedMesh` 170 片、7 色、重力 7.5），每 0.72 s 轮换表情 `happy / wow / wink`；`body.finale` 收起 HUD；主循环完成检测 `ok >= 3200 且 flights.count()===0` → `finale.start(settleRows())`；Esc / 暂停 / 锁定回调在庆祝期间都拦住 |
| ⑩ | 显示结算界面：木板背景 + 标题 + 数据挨个「刻」出来，后面礼花不要停 | `index.html` 的 `#settlePanel`（`.board` + `.board-kicker`「3200 / 3200 · ALL DONE」+ `.board-title`「整理完成！」+ `#carveList` + `.board-foot` + `#settleClose`「收起木板，继续逛店」）；`style.css` 横向木板条背景 + 木纹渐变 + `.carve-list li` 的 clip-path 刻字动画（`120 + i×200 ms` 逐行加 `.on`）；`hud.setSettleRows / showSettle / hideSettle / settleShown`；舞台后 1.4 s 弹木板；`settleRows()` 12 行（用时 / 难度 / 完成 / 等级 / 技能使用共 N 次 + 四项分列 / 一次摆对 / 摆错过 / 拾取·丢弃）；`shelf.stats` 加 `wrongRecords / badPlaces`、`actions.counts` 记 `pick/place/retrieve/drop`；点「收起木板」→ `finale.close()` + 回玩家视角 + 恢复操作 |

**我定的**：幽灵串行节奏（1.35 s/张 + 0.28 s 间隔）；蓝框颜色 `#4da3ff`；「补齐已摆一部分的专辑」按专辑序、只补槽位空的；脸从 canvas 贴图改成顶点色几何并进身体网格（省 1 次 draw call，最坏场景回到 30）；两只手颜色略暗一点（`#e2ecf6`）正面才分得出；通关镜头半径 6.6 m / 高 3.3 m / 一圈 6.5 s；礼花 170 片、7 色、每 0.72 s 一喷；木板 500 px 宽、12 行、每行 200 ms 刻出；「一次摆对」= 3200 − 摆错过张数；技能使用次数 / 错放计数不存档（读档清零，按当前会话统计）。

**验证**（内置浏览器实开，`?debug=1` 固定一个 URL；逐项数值见 `docs/PRD.md` §18）

- 脚本：`tools/verify-v092-a.js`（幽灵优先级 / 节奏 / 蓝框贴合 / 高亮边框 / 升级光环）、`-b.js`（暂停面板四 tab / 侧边「技能」/ PC 布局 / 六档视口 + 结算木板）、`-c.js`（通关全流程：绕店 → 舞台 → 礼花与表情 → 木板逐行刻字 → 收起恢复）、`tools/check-calls-v092.js`（最坏 draw call）、`tools/shot-v092-ghost.js` / `tools/shot-v092-stage.js`（出图）。
- 幽灵优先级：预摆对专辑第 0 张 + 手里 1 张、幽灵 1 级（2 张）→ 该专辑前后状态 `[2,2,2,2,0,…]`、别的专辑 0 张被动、进度 1 → 4。节奏：手里 1 张 + 地上 2 张共 4.7 s；蓝框 26 个采样里 21 个可见、幽灵到蓝框距离恒 0.28 m（悬在唱片正上方）；结束后蓝框隐藏、幽灵淡出。
- 高亮唱片边框：`boxes` 几何 120 顶点（盒体 24 顶点 alpha 0.5 + 边框 96 顶点 alpha 1）、`itemSize 4`、`vertexColors: true`。
- 升级光环：7 次采样 y 1.04 → 2.17、opacity 0.69 → 0、scale 1.32 → 2.25、结束 `active=false`；`#levelUp` 字号 24 px。
- 暂停 tab：PC 下 `#hudBtns` 不显示、右上角 `#pauseBtnTouch` 可见且点击打开面板（tab=skills）；四个 tab 真实点击逐个切换；触屏下 `#hudBtns` 一行含「技能」，先切到存档 tab 再点「技能」→ 回到技能 tab；六档视口 `problems: []`。
- 通关：触发后 41 ms 进 `orbit`（`body.finale`，HUD 四项 `display: none`）；绕店 8 个采样 r 恒 6.6 / y 恒 3.3、角度持续推进一整圈；绕店中按 Esc 不暂停；`stage` 机位 `[0,1.82,2.1]`、视线 `(-0.253, -0.009, -0.967)`、幽灵在 `[0.55,1.86,0]` 拿礼花筒；表情 happy → wow → wink → happy 轮换；礼花存活数 33 → 64 → 92 → 72~98 持续波动（每 0.72 s 一喷）；木板舞台后约 1.4 s 出现、12 行在约 2.3 s 内从 0 逐行刻到 12（采样到 1,2,3,4,6,7,8,9,11,12）；木板在时礼花最少 72 片、表情又换了 3 次；点「收起木板」→ `active=false`、礼花清空、`body.finale` 移除、HUD 恢复、相机回玩家 `[7.5,1.6,6.9]`、popper 放下、表情回 idle；收起后还能正常拾取（手牌 1 → 2），不会再次触发庆祝。
- draw call：最坏实测 **30**（高亮① 光柱 + 金框、高亮② 面片 + 幽灵身体/蓝框同场）；最初做出「身体 + 脸贴图」两个网格时是 31，把脸并进身体网格后回到 30。
- 回归：`verify-v091-a.js`、`verify-v090-a.js`、`verify-v091-d.js`（已按新暂停面板更新：先点「存档」tab 再点「重新开始」、触屏「重开」前 `hud.setTouch(true)`）、`check-globals` 全过；控制台 0 条。

**监工审核**（独立 verifier agent，只读审图 + 读 `spirit.js`）：**通过，综合 8.0/10**。逐项：圆头感 ✓（头顶圆穹、裙摆外张，略偏钟形）、布感 ✓（波浪下摆 + 白→浅灰蓝渐变，无竖褶，低模可接受）、两只小手 ✓（左右各一只灰蓝圆球手，可辨但像气泡）、白色 ✓（头顶取样 RGB 253,253,253）、与参考图 3 气质接近、四种表情一眼可辨、礼花筒贴在右手；**无必须修项**；可选加分 3 条：手改成小布袖 / 波浪指端、加竖褶或更深的下摆波浪、裙摆少透出蓝框。

**浏览器实开抓到并修掉的缺陷**

- **嘴巴被头挡住**（幽灵重塑第一版）：脸平面放在 R×0.985，比头部最鼓处（R×1.0）靠里 → 只有远离中心的两只眼睛露得出来，微笑 / 张嘴 / 圆嘴全被布挡住。修：脸挪到 R×1.06（布外面）；两只手也从 ±1.02R / z 0.42R 前移到 ±1.06R / z 0.52R 并调暗一档。
- **draw call 31**（超 30 线）：脸改成顶点色几何并进身体网格（原先是身体 1 次 + 脸贴图 1 次）→ 最坏 30。
- **结算木板背景像格子**：初版木板带竖向分隔线，实拍像表格；改成横向木板条（细缝 + 明暗交替 + 两条淡木纹），去掉竖线。
- **`verify-v091-d.js` 过期**：暂停面板 tab 化后 `#pRestart` 在「存档」tab 里（默认显示「技能」tab），脚本点不到；PC 隐藏左侧菜单后 `#restartBtn` 也要先切触屏 UI。已更新脚本（不是产品缺陷）。

**发版记录（2026-12-30 15:18）**

- git：commit `10d23cb`（`release: v0.9.1 技能改名 + 高亮光柱/边框 + 幽灵重塑 + 暂停面板 tab + 通关庆祝与结算`，覆盖本批 32 个文件、+3416/−236 行）+ 附注 tag `v0.9.1`；已推 gitee 私有仓 `dongxu_liu/record-store-rescue`（master 与 tag）。作者沿用全局 git 配置（`1026647983@qq.com`）。
- 部署：`website_deploy` 就地更新节点 `478909154521259`（主域名 `https://record-store-rescue.space.mcode.cn` 不变）；发布内容 `dist/site/index.html` 与验收用 `dist/record-store-rescue.html` 逐字节一致（sha256 `7d5b8537…`）；`source_path` 为项目根（发布前扫过，无密钥文件；`dist/`、`tools/out/` 已 gitignore）。
- 线上实开（内置浏览器，新开临时标签页，未动用户自己的标签页，只读）：页面标题正常；`window.__rsr` 里 `finale` / `levelFx` / `highlight.ghostRec` / `skills.uses` 都在、`spirit.face = idle`；四个 tab（技能 / 存档 / 设置 / 操作说明）、`#settlePanel`、`#hudSkillBtn` 存在；PC 下 `#hudBtns` 隐藏、右上角 `#pauseBtnTouch` 可见；四个技能名是新名。控制台 0 条 warning / error；网络 3 条 = 文档本身 + 平台注入的 page-view（204）+ 水印 `data:` 图。线上文件 5,852,625 字节（本地产物 5,846,097 + 平台注入约 6.5 KB）。
- 面板：`v0.9.1`（`5207feef-4f06-4e03-a810-b7a8b7cc334e`）设为 current（`v0.9.0` 取消 pin）；新建 `v0.9.2`（`4722edd2-30d2-419d-9c7b-127305d25db4`，`isCurrent=0`）给后续新卡挂；5 份文档再同步。

## v0.9.1 追加：高亮光柱 / 高亮边框 / 重新开始回主菜单（2026-12-30，已随 v0.9.1 发版）

用户 2026-12-30 晚提的三条，全部实现并在内置浏览器实开验收。**并入 `v0.9.1` 一起发版**（2026-12-30；发布前未单独提交）。

**需求 → 改法**

| # | 需求 | 改法 |
|---|---|---|
| ① | 提示唱片时，高亮的唱片向上发一个淡淡黄色的光柱 | `src/gfx/highlight.js` 新增 `beams` InstancedMesh（圆台 底半径 0.055 → 顶 0.115、高 1.9 m + 1×64 canvas 渐变贴图，淡黄 `0xffe680`、底部 alpha 0.42 向上渐隐到 0，竖直不随唱片朝向，`depthTest: false`、renderOrder 19）；与 `boxes` 同批在 `setRecords` / `hideRecords` 里更新；参数进 `HIGHLIGHT.beam*` |
| ② | 提示货架时，高亮的货架显示一个更明显的边框 | `highlight.js` 的 `plane` 从单面片 + `scale` 改成一块 5 个四边形的米制几何（1 填充 + 4 条边框，顶点色 RGBA：填充 alpha 0.26/0.36/0.6、边框 `#ffdb4d` alpha 0.95），线宽 = 区域短边 × 0.09（夹 12–30 mm），与填充**同一块几何**（只多 0 draw call）；参数进 `HIGHLIGHT.frame*` |
| ③ | 点击重新开始时的逻辑，改为回到没选难度时的主菜单 | `src/main.js` 的 `restart()`：不再原地 `resetWorld()` + 播开场；改为取消开场 / 演示 → 关暂停面板（不请求锁定）→ `resetWorld()` → `started=false` → `input.exitLock()` → 音乐暂停 → 收起作业 / 影子 / 高亮 → `pickedId=null` → `hud.setStartMode({loaded:false})` + `showStart()` + `hud.showStart()`；`hud.js` 支持 `picked=null`（四个难度都不高亮、说明「先选一个难度（选好后再点下面的按钮开新局）」、`primaryMode()` 把 `null` 当「继续」）、新增 `hud.showStart()`；`hud.onStart` 没选难度只弹提示「先选一个难度」 |

**我定的**：光柱尺寸与透明度；边框线宽按区域大小夹在 12–30 mm、并进填充几何（独立网格会把最坏 draw call 顶到 31）；重新开始回到主菜单时按「首次进入」的样子显示（`loaded:false`、标题「震后唱片店」），存档不清、选难度后再点「进入店铺」开新局；主菜单里点「进入店铺」没选难度只提示不开始；回主菜单时 `resetWorld()` 把画面下的世界收拾回初始。

**验证**（内置浏览器实开，`?debug=1`，固定一个 URL；产物 5.56 MB，sha256 `e1506ef4fd0c4786909e712f624164c2d1c24b6b119085922a98e89c8447ffab`）

- 逐项数值见 `docs/PRD.md` §17；取证脚本 `tools/verify-v091-d.js`（几何 / 材质断言 + 像素探针 + 重新开始全流程）。
- 光柱：9 张高亮 = 9 根；像素探针（唱片上方 0.6 m 处 11×11 像素）开 = (233, 194, 103)、关 = (210.6, 186.3, 157.3)。
- 边框：几何包围盒 10.15 × 0.32 m（= 层粒度高亮区域）、顶点色 alpha 填充 0.26 / 边框 0.95；像素探针（上边缘中点 9×9）开 = (187.9, 152.2, 72.3)、关 = (141.8, 104.6, 69.1)。
- 重新开始：真实点两次 → 回到「震后唱片店」主菜单，四个难度都不高亮、`picked=null`、`started=false`、`paused=false`、无鼠标锁定、玩家在出生点、手牌 0、用时 0；没选难度点主按钮只提示「先选一个难度」；点「大风」→ 进入店铺 → 开场 5.1 s 在播；HUD「重开」同样回主菜单；主菜单按住 W 不走、`elapsedMs` 0；存档槽位仍在。
- draw call：高亮① + 高亮②（槽位粒度含编号）+ 影子 29；另一种视角下 30（≤ 30 线内）。之前单独做边框网格时是 31 → 合并进填充几何后达标。
- 回归：`verify-v090-a.js`、`verify-v090-d.js`（六档视口 + 触屏三档 `problems: []`、静止 130 帧像素差 0）、`verify-v091-a.js` 全过；控制台 0 条；`check-globals` 退出码 0。

**浏览器实开抓到并修掉的缺陷**

- **draw call 超线（31）**：边框做成独立 `frame` 网格时，最坏场景 31 > 30。改成把边框并进高亮面片同一块几何（顶点色带 alpha）→ 29–30。
- `verify-v090-b.js` / `-c.js` 里「点重新开始后播开场」的两步随本次需求改变，文件头加了「部分过期」横幅。

## v0.9.1 技能改名 + 幽灵打工镜头 + 演示模式镜头（2026-12-30，已随 v0.9.1 发版）

用户 2026-12-30 提的三条，全部实现并在内置浏览器实开验收。**并入 `v0.9.1` 一起发版**（2026-12-30；发布前未单独提交；验收时产物 sha256 `4870572e…`）。

**需求 → 改法**

| # | 需求 | 改法 |
|---|---|---|
| ① | 4 个技能名字分别改为：高亮唱片 / 高亮货架 / 召唤到手 / 幽灵打工 | 技能按钮 `.skill-name` × 4 + `title`、暂停面板 `.skill-title` × 4、`#keysHelp` 的技能行；`skills.js` 的提示文案（`高亮唱片：…` / `高亮货架：…` / `幽灵打工还在忙` / `幽灵打工：…`）；`main.js` 的调试行与面板提示。键位、`key`、`id`、存档字段都不动 |
| ② | 使用幽灵打工时，镜头切到幽灵附近 | `spirit.js` 暴露 `position`；`skills.js` 记下 `ghostAnchor`（小幽灵的停靠点 = 槽位正前方 0.57 m）并新增 `ghostView()`：镜头位置 = 停靠点沿槽位面法线往店里退 1.5 m、抬高 0.45 m（夹 1.0–2.6），视线 = 小幽灵此刻的位置；`cut: true` 第一帧直接切过去；`main.js` 抽出通用 `applyCineView(dt, view, cam)`，主循环加「幽灵镜头」一支，接管期间不跑 `player.update` 且 `actions.setEnabled(false)`；幽灵收工后回到玩家视角 |
| ③ | 演示模式镜头晃动太大：只看唱片落在货架上的点，保持跟随，不要上下晃动镜头 | `DEMO.view` 删 `lift` / `minY` / `maxY`，改固定 `camY: 1.6`；`demo.js` 的 `view()` 视线改成**目标槽位点**（不再盯飞行中的唱片），位置仍是槽位正前方 1.5 m（x / z 随目标槽位切换移动）；`main.js` 演示进行中若某一帧没有 `view()`（两张之间 50 ms 空隙）→ 镜头停在原地，不闪回玩家 |

**我定的**：幽灵镜头的锚点用「停靠点」而不是幽灵的瞬时位置（幽灵 lerp 横穿店铺只要约 0.5 s，追它永远落后 3–7 m，实测）；幽灵说明用「切」（不滑）；演示镜头固定高度取玩家站立眼高 1.6 m；幽灵镜头接管期间与演示模式一样冻结玩家移动与作业。

**验证**（内置浏览器实开，`?debug=1`，固定一个 URL；产物 5.55 MB，sha256 `a3eafa21e230e321ac7152d5a89cd3bceeae51ca48de0068ef409a066aaa9665`）

- 逐项数值见 `docs/PRD.md` §16；取证脚本 `tools/verify-v091-a.js`（改名 / 演示镜头 / 幽灵镜头）、`-b.js`（实拍）、`-c.js`（逐帧采样）。
- 改名：按钮 4 个 `.skill-name` + 暂停面板 4 个 `.skill-title` + `#keysHelp` 全换，整页文本无旧名；4 字在 62 px / 54 px 按钮里 52 px / 48 px 装得下；六档视口 + 触屏三档 `problems: []`。
- 演示镜头：逐帧 40 样 —— 相机 y 恒 1.6、视线恒为目标槽位点、x/z 跟槽位移动 17–19 m、**0 次闪回玩家**；视线误差稳定 ≤ 1.7°（换张过渡最大 17.6°）；停止后回到玩家位置。
- 幽灵镜头：切到停靠点后离幽灵 8.4 → 3.7 → 2.2 → 1.77 m 收敛（与目标位姿差 3.8 → 0.09 m）；6 帧在场样本全部在幽灵视角、离玩家最远 16.45 m；期间玩家只动 0.05 m（切镜前一帧），按住 W 也不动；落地 2 张后回到玩家位置。
- 回归：`verify-v090-a.js` 全过；`verify-v090-d.js` 六档 + 触屏三档 `problems: []`、静止 130 帧像素差 0；控制台 0 条；`check-globals` 退出码 0。

**浏览器实开抓到并修掉的缺陷**

- **演示换张瞬间闪回玩家视角**：`demo.running` 为真但 `demo.view()` 返回 null（两张之间的 50 ms 空隙）时，抽出来的主循环把它落进「回到玩家视角」那一支 → 每张唱片之间相机闪回玩家一帧。修：主循环加一支「演示进行中但没有 view → 镜头停在原地」（与 v0.8.0 的行为一致）。
- **幽灵镜头追不上幽灵**：初版按「幽灵瞬时位置 + 退 1.5 m」算，实开测到镜头离幽灵一直 3–7 m；改成锚定停靠点 + 视线跟幽灵。

## v0.9.0 难度选择 + 开场动画（2026-12-30，已发版）

用户 2026-12-29 晚提的两条，全部实现并在内置浏览器实开验收。**2026-12-30 已发版**：tag `v0.9.0`，gitee 私有仓 `git@gitee.com:dongxu_liu/record-store-rescue.git`（分支 `master`），线上 `https://record-store-rescue.space.mcode.cn`（节点 `478909154521259`）已**就地更新**——v0.8.0 的 9 条随本次一起上线（此前未单独发版）。

**需求 → 改法**

| # | 需求 | 改法 |
|---|---|---|
| ① | 难度选择：地震 / 大风 / 狂风 / 龙卷风，难度依次增加；地震 = 唱片掉落在原槽位附近，龙卷风 = 屋子里到处都是唱片且 1 号唱片位置未知 | `DIFFICULTY`（四档 + `localStorage['rsr-difficulty']` + `?difficulty=`）；`LAYOUTS` 扩成五套并带 `difficulty`（q1 / q2 = 地震，g1 = 大风，s1 = 狂风，t1 = 龙卷风，**顺序固定以兼容老存档的 `layoutIndex`**）；开始面板加难度行与三态主 / 次按钮；暂停面板显示当前难度，「换一批」只在地震下可用；存档写 `difficulty` / `meta.difficulty`（老档按布局算 = 地震） |
| ② | 按难度不同的开场动画：地震 = 整齐的货架 + 场景和镜头一阵抖动 → 唱片掉地上；狂风 = 店里的门突然被吹开 → 唱片被大面积吹落 | `src/game/intro.js`：3200 张从槽位位姿沿解析路径插值到布局位姿（不重跑物理，播完 `physics.reset`）；地震从震中向外扩散着掉落 + 镜头抖动 + 门被震得晃几下；大风门开一条缝（0.5 rad）、狂风门大开（1.65 rad）、龙卷风门大开（1.9 rad）并卷起绕屋 1.25 圈后四散落地；`src/gfx/door-swing.js` 用 `aLeaf` 顶点标记 + 共享 uniform 让门扇 / 描边 / 「营业中」挂牌一起转（draw call 不变）；开新局 / 重新开始 / 换一批都播，读档不播；点画面或空格 / 回车跳过（0.4 s 守卫） |

**用户拍板**（两次问卷）：难度只改散落范围 + 开场动画（行走 / 手牌上限 / 拾取距离 / 技能 / 计时全不变）；大风 = 同面货架前、狂风 = 跨货架；1 号位置未知只在龙卷风；每档 1 套布局、地震保留 2 套；大风 = 门吹开一条缝 + 成片吹落、龙卷风 = 门大开 + 卷起绕屋一圈；「重新开始」和「换一批」也播开场动画（可跳过）。

**我定的**：开场用解析路径插值而不是重跑刚体（不掉帧、结果可复现）；门扇不拆网格（draw call 保持 23–25）；难度记进存档、老档按布局算；读档不播动画；新布局用「目标区域 + 随机顺序吸附撒点 + 沉降 + 8 轮松弛」离线生成，门口 `x[5.8,9.2] z[6.2,8.0]` 留空；`?auto=1` 不播开场（除非 `&intro=1`）；触屏上的跳过提示不提空格键。

**验证**（内置浏览器实开，固定一个 URL，改代码只 reload；产物 5.55 MB，sha256 `4870572eaa86346c97df221661584989bac12cbd6169fa42a2860bc672cbb6cf`）

- 逐项数值见 `docs/PRD.md` §15；取证脚本 `tools/verify-v090-a.js` ~ `-h2.js`（难度三态 / 开场 / 守卫 / 跳过 / 门 / 播完逐位对齐 / 存档记难度 / 老档兼容 / 换一批 / 面板两次点击 / 读档不播 / 静止像素差 / 六档视口 / 触屏 / 自动化入口）。
- 三套风灾布局离线生成后 `check-poses <bin> --strict` 与 `check-decor --strict` 全过（唱片之间 > 5 mm 0 张、与静态 > 5 mm 0 张、越界 0、落进货架 0；装饰最小净空 33.1 / 35.4 / 31.9 mm）。
- 六档视口（1920×1080 / 1164×655 / 1024×768 / 860×640 / 393×852 / 360×640）+ 触屏三档 `problems: []`；静止 131 帧像素差 0；draw call 23–25、三角形 155,344–155,716、60 fps；控制台 0 条 warning / error、网络只有文档本身；`file://` 直接打开可玩（真实点击选难度 → 开新局 → 开场 → 进行中）。

**发版记录（2026-12-30）**

- 线上就地更新：节点 `478909154521259`，主域名 `record-store-rescue.space.mcode.cn` 不变；线上文件 5,830,400 字节（本地产物 5,823,872 + 平台注入约 6.5 KB），含 v0.9.0 独有标记（`rsr-difficulty` / `swallowNextPress`）。
- 线上实开（内置浏览器，**不写存档**）：开始面板难度行正常、旧档按「地震」显示；选「狂风」→「按「狂风」开新局」→ 开场 5.6 s → 进行中、门关回 0、手牌 0、draw call 25、三角形 155,716、60 fps；控制台 0 条 warning / error；网络 3 个请求 = 文档本身 + 平台注入的 page-view 统计（POST 204）+ 水印 `data:` 图（本地产物自身 0 外部请求）。
- git：首个 commit + tag `v0.9.0`；gitee 私有仓 `dongxu_liu/record-store-rescue`（2026-12-30 新建），推 `master` 与 tag。
- 面板：`v0.9.0` 的 pin 从 `v0.7.1` 挪过来；另建 `v0.9.1`（`isCurrent=0`）给后续新卡挂。

**浏览器实开抓到并修掉的缺陷**

1. **启动即失败**：`buildDecor` 把装饰描边（只有 `position`）并进 v0.9.0 起带 `aLeaf` 的 `room-outline`，属性不一致 → `mergeGeometries` 返回 `null` → 抛「合并描边几何失败」→ boot 中断、画布黑、开始面板停在静态 HTML。修：`decor.js` 补 `import { ensureLeaf }` 并 `ensureLeaf([decorOutline])`。
2. **点画面跳过开场会顺手捡起一张唱片**：跳过后的第一帧 `actions.update` 收到 `primaryPressed` / `tap`，准星正对落地唱片时手牌 0 → 1。修：输入层加 `swallowNextPress()`（`pointerdown` 早于 `mousedown` / `touchstart`；松手或 700 ms 后恢复），`intro` 的 `onSkipPress` 调它。复验：鼠标 / 触屏跳过都没有作业边沿、手牌保持 0；播完后再点一下仍正常捡起。
3. **短提示被开场提示条压住**：演出期间 `body.intro #toast { display: none }`。
4. **触屏上的跳过提示提到空格键**：加 `INTRO.hintTouch`。

**环境限制 / 未验**：内置浏览器里指针锁定状态下的合成点击会先丢锁再派发事件（真实浏览器不会），这条路径会顺带弹暂停面板；`run_script` 在 `file://` 不可用；v0.8.0 遗留未验项不变（左 Ctrl 下蹲、`beforeunload` 离开确认、真机触屏）。

## v0.8.0 新增需求批次（2026-12-29，随 v0.9.0 一起发版）

用户 2026-12-29 提的 9 条，全部实现并在内置浏览器实开验收。**当时没有 commit、没有 tag、没有部署**；**2026-12-30 随 v0.9.0 一起发版上线**（tag `v0.9.0`，线上节点 `478909154521259` 就地更新），本节其余内容是发版前的记录。

**需求 → 改法**

| # | 需求 | 改法 |
|---|---|---|
| ① | 提示基础时长调高（基础显示 10 s / 冷却 20 s，最高 10 级 30 s / 10 s） | `SKILLS.hintDur { base: 10, top: 30 }` / `hintCd { base: 20, top: 10 }`；`lerpByLevel` 按该提示自己的等级线性取值 |
| ② | 提示拆成两个升级，各 10 级 | `SKILLS.max = { hint1: 10, hint2: 10, summon: 9, ghost: 10 }`；提示① ② 各用各的等级算时长 / 冷却 / 粒度 |
| ③ | 下蹲（按住下蹲、松手站起，镜头离唱片更近） | `CROUCH { eye: 0.9, rate: 12 }`；`state.crouch` = 左 / 右 Ctrl ‖ C ‖ HUD 按钮；`player` 眼高插值 |
| ④ | 幽灵技能 | 第 4 个技能、10 级（1 级 2 张 → 10 级 20 张，每级 +2），冷却固定 90 s；先归位手里的（栈顶优先）再从地上随机挑；目标槽位被占的那张跳过；幽灵归位照常计经验；手里没唱片也能放；蓝色小幽灵 `src/gfx/spirit.js` |
| ⑤ | 隐藏演示模式 + 4 位密码 + 镜头跟随 | 入口移到暂停菜单「设置」；密码门 4 个 `span` 输入框 + 0–9 小键盘（不用 `<input>`，不呼起手机键盘）；密码 `8888`；`demo.view()` + `applyDemoView` 让镜头跟着正在归位的那张；V / B 演示键删除 |
| ⑥ | 经验加快 + 升级提示 + 等级进度 + 「总进度」 | `src/game/level.js`：`need(L) = round(3 + 7 × (L − 1) / 35)`（1–3 级各 3 个专辑，34 级起固定 10 个）；每级 1 技能点；准星下方白字「升级，技能点+1」；左上角 `Lv N` + 小格子；顶部文案「已归位」→「总进度」 |
| ⑦ | 存档可存多个、任选读取 | 3 个槽位（`rsr-save-v1-slot1..3`）+ 最近使用槽位；自动存档写进最近使用的那个；旧单键存档启动时迁到槽位 1；重新开始 / 换一批不再清存档 |
| ⑧ | 暂停菜单重排 + 引导更新 | 面板四块（技能 4 行 / 存档 3 槽 / 设置 / 操作说明）；键鼠与触屏两套说明按 `body.touch` 切换；「继续」吸在 `.resume-bar` 米色底栏 |
| ⑨ | 去掉试听台与收银台的文字标签 | 删掉两块招牌 quad、`decor-art.js` 的 `drawSign` 与两个 `ART_RECT`（玻璃门上的「营业中」挂牌不是这两块，保留） |

**用户拍板**：演示密码 `8888`；3 个存档槽位、自动存档写进最近用的那个；左 Ctrl 下蹲 + 4 键幽灵；升级曲线线性 3 → 10。

**我定的**：幽灵是第 4 个技能、每级 +2 张、冷却固定 90 s、目标槽位被占的那张跳过（不弹飞别人的唱片）；召唤维持 9 级；重新开始 / 换一批不再清存档（多槽位后「重开即清档」会误删别的档）；额外支持 C 键下蹲并挂 `beforeunload` 离开确认（Ctrl+W 浏览器不允许拦截）。

**验证**（内置浏览器实开 `?debug=1&auto=1`，固定一个 URL，改代码只 reload；产物 5.20 MB，sha256 `c0c79334e90504c999bf5aa546676fbbae6979c4eab2b655d5e8652c7d8f7600`）

- 九条需求逐条实测通过，逐项数值见 `docs/PRD.md` §12.3；取证脚本 `tools/verify-v080-a.js` / `-b.js` / `-c.js` / `verify-v080-viewports.js` / `-e.js` / `-f.js` / `-g.js`。
- 布局回归：1920×1080 / 1164×655 / 1024×768 / 860×640 / 393×852 / 360×640 六档，HUD + 暂停面板 + 密码门 `problems: []`；触屏三档（1024×768 / 393×852 / 360×640）`problems: []`。
- 硬线回归（未受影响）：`verify-static.js` 空手 120 帧 / 提示高亮 60 帧像素差 0；`verify-m9-perf.js` `problems: []`（六阶段 60 fps、draw call 21–25、三角形 15.5 万、物理步 ≤ 3.5 ms）；`verify-m9-penetration.js` + `check-poses --strict` 四份导出退出码全 0（> 5 mm 0.19% / 0.00%）；`check-globals` / `check-decor --strict` 退出码 0；控制台 0 条 warning / error。

**浏览器实开抓到并修掉的缺陷**

1. `ghostBusy is not defined`：`skills.js` 里它只作为返回对象的成员定义，内部 `update()` 却裸调用 → 每帧抛 `ReferenceError`、游戏完全不可用。改成模块内局部 `const ghostBusy = () => ...`，返回对象写 `ghostBusy,`。
2. Esc 关密码门时把暂停面板也关了：密码门的 keydown 监听改成 `{ capture: true }` + `e.stopImmediatePropagation()`（数字键 / 退格 / Esc / Tab 全部拦）。
3. 矮视口下「继续」按钮压住「操作说明」：给按钮包了 `<div class="resume-bar">`，sticky 挪到这条米色底栏并加 `::before` 渐隐。
4. 窄屏触屏右上角暂停按钮压到进度条 / 技能列：v0.8.0 窄屏块补 `body.touch #pauseBtnTouch { top: 86px }` 与 `body.touch #skills { top: 48% }`（进度条已从第一行挪到 `top: 46px`）。

**老验收脚本**

- 机械替换已做：`已归位` → `总进度`（5 份）、`toggleDemo()` → `startDemo()` / `stopDemo()`（5 份，按出现顺序区分开关）、`demoBtn` → `demoEntryBtn`、`save.read()` → `save.read(R.save.lastSlot())`、单键存档键 → `rsr-save-v1-slot1`、「重新开始后存档没有清掉」→ 断言存档保留、快照字段 `toNextPoint` → `left` / `s.hint` → `s.skills.hint1.lv`。
- 11 份仍失效的脚本加了「【已过期 · v0.8.0】」横幅并写明失效点：`verify-m5.js`、`-m5-panel.js`、`-m5-reload.js`、`-m5-reload-b.js`、`-m5-reload-d.js`、`-m5-autosave.js`、`-m5-viewports.js`、`-m6.js`、`-m6-static.js`、`-m7-viewports.js`、`-m9-touch-b.js`。
- `verify-m9-perf.js` 修好后实跑通过；`verify-m6-static.js` 实跑超时（演示期间镜头现在会动，「静止」断言不再成立）。

**没做 / 未验**

- 没有 commit、没有 tag、没有部署；gitee 远端仍未建。
- 左 Ctrl 下蹲在真实浏览器里**未实机验证**（内置浏览器里 `page.keyboard.down('ControlLeft' / 'ControlRight')` 的 keydown 进不了页面，`Control` 能进但会重复发两次；代码的 Ctrl 路径用合成 `KeyboardEvent` 与 `Control` 键名两条路验证过，C 键用真实按键验过）。
- `beforeunload` 离开确认未实测（测它要真的离开页面）；真机触屏未验；`file://` 离线未重验（`run_script` 在 `file://` 不可用）。
- 顺手把 `src/config.js` 与 `src/game/level.js` 里「36 级往后要 10 个」的注释改成「34 级起固定 10 个」（实测 `needFor(34) = 10`）；只改注释，重建后产物 sha256 不变。

## 触屏「按下不作业」修复（2026-12-29，已部署）

**修掉的缺陷**

- **移动端调整镜头时也会拿取或放置唱片**（用户报告）。成因：触屏 `touchstart` 就置 `state.primary` / `primaryPressed`，手指一落下就执行一次拾取 / 摆放，之后的拖动只能取消「连续」的那部分，已经发生的那一次收不回来。

**改法**

- `src/config.js`：`TOUCH` 加 `longPressMs: 350`。
- `src/input/pointer.js`：触屏改成 `pending / hold / drag` 三态——`touchstart` 不再置 `primary` / `primaryPressed`，只起 350 ms 定时器；越过 6 px → `drag`（这次触摸从头到尾只转视角；长按中拖动会取消作业）；定时器到点且仍是 `pending` → `hold`（第一下立刻执行，之后 0.12 s 一拍）；在那之前松手 → 轻点（独立边沿 `state.tap`，松手那一帧执行一次）；`touchcancel` 不算轻点；`blur` 里清定时器与状态。
- `src/game/actions.js`：`if (inp.primaryPressed || inp.tap)`——轻点走与按下同一支代码，只执行一次后被模式清空。
- 桌面鼠标路径不动（按下即作业；未锁定时按住拖动转视角仍有同类问题，本轮不扩大范围）。

**验证**（内置浏览器实开 `?debug=1&auto=1`；产物仍是 5.18 MB，重建后 sha256 `3231fd5371042b226883d1c9156b083528930ca5f37b79e10f91cfbcc28fa183`，与验收时逐字节一致）

- **新脚本 `tools/verify-touch-drag.js`**（`problems: []`、`pageErrors: []`）：A 拖动 50 px 不误捡（按下那帧 `primary=false`、越过 6 px 后 `primary=false`、等帧后手牌 0、唱片仍是「地面」；视角 dYaw −0.11 / dPitch −0.044 = 位移 × 0.0022）；B 手牌 2 张对空槽位拖动不误放（槽位仍空、手牌仍 2）；C 轻点摆放成功（occupant 1 / state 2），随后对已占用槽位拖动不取回；D 轻点拾取只 1 张（700 ms 后仍 1）；E 按住 200 ms 不作业（手牌 0）、按住 1.5 s 捡 4 张、模式 `record`、松手即停；F 长按中拖动取消（`cancelled: true`、`primary: false`，之后手牌不再变）；G 复位 `state.touch`。
- **触屏回归**：`verify-m7.js` 14 条断言全 true（新增「按下不作业、松手算轻点」「拖动转视角时不作业」）、`verify-m7-b.js` 12 条全 true、`verify-m9-touch.js` / `-b.js` `problems: []`（长按第一下在 365 ms，之后 497 / 613 / 730 ms，约 0.12 s 一拍）。
- **桌面回归**：`verify-m9-hold.js`（只报 3 条老问题：脚本把 keydown / keyup 分两次 `evaluate`，按键实际被按住 150–250 ms、丢了 2 张）、`verify-m9-hold-b.js`（只报 1 条假阳性：它用「toast 文字变化」判定手牌已满提示，而提示在上一段就已亮着）、`verify-m9-hold-c.js` `problems: []`（3.2 s 内 3 次提示、间隔 1083 ms）、`verify-m3.js`、`verify-m5.js`（`problems: []`）、`verify-m6.js`、`verify-m8.js`（13 项全 ok）、`verify-static.js`（空手 120 帧 / 提示高亮 60 帧像素差 0）、`verify-m9-static.js`（绿影子 120 / 红影子 120 / 影子 + 提示 60 帧像素差 0）、`verify-m9-perf.js`（`problems: []`，六阶段 60 fps、draw call 21–26）、`verify-m9-penetration.js` + `check-poses --strict`（四份导出退出码全 0，> 5 mm 0.19% / 0.00%）、`verify-m7-c.js`（11 条全 true）、`verify-m7-viewports.js`（`failed: []`）。
- 控制台 0 条 warning / error；网络只有文档本身（另有 4 条 `POST /__dump` 是穿插导出脚本打的）。

**部署（2026-12-29，用户选择「就地更新现有站点」）**

- `website_deploy` 就地更新节点 `478909154521259`，主域名 `https://record-store-rescue.space.mcode.cn` 不变；发布内容 `dist/site/index.html`，与 `dist/record-store-rescue.html` 逐字节一致（sha256 `3231fd53…`）；`source_path` 为 `record-store-rescue`（发布前已扫，无密钥文件、源码与文档里没有 key / token / password 字样）。
- 线上实开复验（内置浏览器）：`tools/verify-touch-drag.js` 在**线上页面**上跑 `problems: []`、`pageErrors: []`；60 fps / 21 draw call / 155,342 三角形 / 启动 219 ms；控制台 0 条 warning / error；网络只有文档本身 + 平台注入的 page-view 统计（`POST agent.minimax.cn/…/page-views`，204）与水印 `data:` 图。

**顺手修掉的验收脚本竞态**

- `tools/verify-touch-drag.js` 的 E / F 两段原来把「快照」和「派发 / 松手」放在两次 `page.evaluate` 里，两次往返之间还会再落一拍（0.12 s 节拍），线上第一次跑就报了 1 条假问题「F：取消之后还在继续作业（手牌 4 → 5）」。实际取消是生效的（`cancelled: true`、`primary: false`、之后 `mode: null`、手牌不再变）。改成与派发放在同一次 `evaluate` 里读「那一刻的手牌」，线上复跑 `problems: []`。

**没做**

- 真机触屏没验（内置浏览器只有合成 touch / pointer 事件）。
- 没有 commit、没有 tag（只更新了线上静态产物）。

## 部署（2026-12-29）

- **首次发布到公网**：`https://record-store-rescue.space.mcode.cn`（站点节点 `478909154521259`）。
- 发布内容：`dist/site/index.html`，与已验收的 `dist/record-store-rescue.html` **逐字节一致**（sha256 `3bca705c33e28c3a494d42ac1b4c67ddfa0ec448f13f68eb9d5c5a4469813dc9`）；发布前重跑 `node tools/build.mjs`，产物与验收时一致。
- 线上实开（内置浏览器）：开始面板正常、点进游戏后 60 fps / 25 draw call / 155,722 三角形 / 启动 216 ms；演示 1× 跑了 16 张归位、2 个整辑；控制台 0 条 warning / error。
- 托管平台会注入一条 page-view 统计请求（`POST agent.minimax.cn/minimax-cloud/api/v1/website-traffic/page-views`），所以**线上页面不是 0 外部请求**；本地产物本身仍是 0 外部请求（`file://` 验收不变）。
- 没有 commit、没有建 gitee 远端、没有打 tag——只发布了静态产物。

## M9 打磨与量化验收（2026-12-28，未发版）

**新增**

- **八个验收脚本**：`tools/verify-m9-static.js`（影子 / 提示同亮下的静止帧 + 材质断言 + 非槽位与已占用槽位不显示影子）、`verify-m9-perf.js`（六阶段性能）、`verify-m9-penetration.js`（运行期导出位姿，干净 + 扰动后各一份）、`verify-m9-hold.js` / `-b.js` / `-c.js`（按住连续拾取 / 横扫摆放 / 丢弃）、`verify-m9-touch.js` / `-b.js`（触屏全流程与按钮侧）。
- **逐项验收表**：`docs/PRD.md` §12.1 把 PRD §12 的每一行对到取证脚本与实测数字。

**验证**（内置浏览器实开 `?debug=1&auto=1`，产物 `dist/record-store-rescue.html` 5.18 MB，自检通过）

- **性能**（`verify-m9-perf.js`，`problems: []`）：六个阶段（平时 / 最坏画面「影子 + 提示①②」/ 中 / 低 / 演示 16× / 演示停后）都是 60 fps；draw call 21–26；三角形 139,950–155,722；物理步 p50 1.0–1.6 ms、p99 ≤ 2.4 ms；dt p99 17.3–18.0 ms。`verify-m8.js` 在高画质下量到的最坏组合是 30 draw call / 155,846 三角形，两种最坏都在 ≤ 30 / ≤ 40 万线内。
- **闪烁**（`verify-m9-static.js`）：绿影子 120 帧、红影子 120 帧、影子 + 提示① + 提示②同亮 60 帧，像素差都是 0（缓冲 2326×1308）。材质断言：封面与背面图集 2048²、`magFilter=Nearest`、`minFilter=LinearMipmapLinear`、mipmap 开、各向异性 4、sRGB；gradientMap 4 阶 `[128,128,199,255]`、min / mag 都 Nearest、不生成 mipmap、材质 `MeshToonMaterial`；影子 `transparent` / `opacity 0.5` / `depthWrite false` / `renderOrder 10` / 不投影不接收阴影。
- **穿插**（`verify-m9-penetration.js` + `check-poses --strict`）：两套布局 ×（干净 + 捡 10 丢 10 落定后）共 4 份导出（各 89,600 字节，3200 张全在地上），退出码全 0。layout0 clean / after：> 1 mm 228（7.12%）、> 5 mm 6（0.19%）、最深 5.9 mm（第 1044 张）、与静态最深 0.5 mm、越界 0、堆顶 0.216 m；layout1 clean / after：> 1 mm 216 / 218、> 5 mm 0、最深 4.9 mm（第 2634 张）、堆顶 0.210 m。扰动确实生效（41 / 49 张位置变化，最大位移 16.4 m）。
- **按住连续作业**（`verify-m9-hold.js` / `-b.js` / `-c.js`）：拾取节拍 7 次间隔 min 115 / max 133 / avg 123.1 ms（目标 0.12 s）；一次按住不松手、只换准星位置，手牌 0 → 10、模式全程 `record`，满 10 后继续按住 1.2–1.5 s 手牌不变；横扫同一面同一层相邻 4 个空槽位（face 0，pitch 0.145 m，slots `[94,93,92,91]`）依次摆入栈顶优先的 `[1743,1748,1468,1590]`，手牌 10 → 6，回头扫过已占用槽位时模式仍 `slot`、`inHand=false`、`stillOnShelf=true`、手牌不变；单按 3 次各丢 1 张且都是栈顶（10→9→8→7），按住 G 连丢 7 张间隔 `[132,117,117,116,117,133]` ms，丢出的唱片状态全是「地面」；满手牌对准一摞按住 3.2 s，「手牌已满」提示出现 3 次（间隔 1083 / 1083 ms）。
- **触屏**（`verify-m9-touch.js` / `-b.js`，`problems: []`、`pageErrors: []`）：出现条件、摇杆（半程 1.48–1.5 m/s、外圈 5.48–5.59 m/s + sprint、松手 0）、拖动 > 6 px 取消作业且不误捡（视角变化 = 位移 × 0.0022）、单击拾取、按住连捡 4 张（间隔 ~134 / 116 / 117 ms）、按住摆放只放 1 张、单击摆放、丢弃按钮按住连丢（8 → 4）与单击只丢 1 张、点手牌栏轮换、收尾复位 `state.touch`；按钮侧提示①（9 个盒子）、提示②（1 级只画原位面片）、召唤（手牌 1 → 2，架上已归位那张 `state=2` 没被召走）、演示开关 + 速度循环（跨局保留）、演示期间手牌不变、暂停面板「已用时长」、保存写进 `localStorage['rsr-save-v1']`、读档后手牌栈与归位 / 错放回到存档值、画质三档（缓冲 1744×981 / 1163×654 / 2326×1308，低档描边 0、高档恢复）、重开与换一批的二次确认。
- **离线可玩**（`file://` 直接打开最终产物）：控制台 0 条 warning / error；网络只有文档本身 1 个请求；60 fps、25 draw call、155,722 三角形、物理 0 ms、启动 238 ms；页面自动恢复上次存档（归位 366、整辑 54、技能点 10）；`KeyV` 开演示 + `KeyB` 到 16×，归位 366 → 717、整辑 99 → 107；`KeyV` 停止；`Tab` 开暂停面板点「读取存档」回到存档点（归位 717、用时 01:13）。
- **回归**：`verify-static.js`（空手 120 帧、提示高亮 60 帧像素差 0）、`verify-m3.js` 全过、`verify-m5.js` → `problems: []`（存档往返 `diffs: []`、位姿最大偏差 1.19e-7、7 种损坏存档全被拒）、`verify-m6.js` 全过、`verify-m7.js` 14 条断言全 true、`verify-m7-b.js` 12 条全 true、`verify-m7-c.js` 11 条全 true、`verify-m7-viewports.js` → `failed: []`、`verify-m8.js` 13 项全 ok；`check-layout`（70 个碰撞体）/ `check-covers` / `check-slots` / `check-backs` / `check-music` / `check-globals` / `check-decor --strict` / `check-poses --strict`（两套布局）全部退出码 0。控制台 0 条 warning / error；网络只有文档本身。

**修掉的缺陷**

- **丢弃按钮松手处理**（`src/ui/hud.js`）：`release` 里写 `if (b.contains(e.target))`，`e.target` 不是 `Node` 时（合成 `pointerup` 派发到 `window`）抛 `TypeError: Failed to execute 'contains' on 'Node': parameter 1 is not of type 'Node'.`，而且 `armed` 标记没被清掉、下一次点击会被吞掉。改成 `if (e && e.target instanceof Node && b.contains(e.target))`；重建后 `check-globals` 仍干净，触屏脚本 `pageErrors: []`。

**偏离**

- 场景里的半透明材质是 **5 个**（玻璃门、槽位影子、提示①高亮、提示②原位面片、提示②编号面片，都 `depthWrite: false`），不是 `docs/PLAN.md` §5.3 / §9 写的「影子与玻璃门」2 个——那两处已改。
- 1080p 用高画质档的**绘制缓冲 2326×1308**（比 1920×1080 更大）量：内置浏览器视口固定 1164×655、不能改。
- 离线可玩没有用脚本验：`run_script` 在 `file://` 页面不可用（`BROWSER_PAGE_UNAVAILABLE`），改用真实按键 + `#debug` 文本 + 截图。
- 「单次按住拾到 10 张」按「不松手、只换准星位置」验：布局里最厚的一摞只有 3–4 张，单点按住捡不满 10 张是设计使然（准星下没唱片就停）。

**没做**

- 真机触屏没验（内置浏览器只有合成 touch / pointer 事件）。
- gitee 远端未建仓；目录已 `git init`（分支 `master`），未 commit、未部署。

## M8 装饰与观感（2026-12-28，未发版）

**新增**

- **摆放表**（`src/data/decor.js`，纯数据、不依赖 three）：22 盆绿植 + 13 类装饰的位置 / 朝向 / 种子 / 尺寸，以及 `decorColliders()` 生成的 63 个静态碰撞体。渲染（`gfx/decor.js`）、玩家与物理碰撞（`data/layout.js` → `physics/statics.js`）、离线复核（`tools/check-decor.mjs`）共用这一份表。
- **绿植 22 盆**（`src/gfx/plants.js`，叶片全部是程序化几何；花盆走 sculta）：
  - 大型 8 盆：琴叶榕 2、橡皮树 2、散尾葵 2、龟背竹 2（前左 / 前右 / 后右墙角、左墙架两端、右墙架上端、后墙架左端外侧、收银台旁）。
  - 中小 8 盆：多肉 3、虎尾兰 3、绿萝 2（两个中岛顶板两端各 1、试听台 2、收银台台面 1、休息角矮桌 1）。
  - 吊篮 6 盆：波士顿蕨，挂在沿 X 方向的梁下。
- **13 类装饰**：暖帘 + 门垫 1 套、提灯 8（门两侧落地 2 + 天花板纸灯笼 6）、招财猫 2（收银台台面 1、入口小木凳上 1）、试听台 2（右墙空段）、收银台（v0.3.0 已有，M8 补台面摆件与「收银台」招牌）、榻榻米休息角 1 套（地台 + 矮桌 + 2 坐垫 + 茶具）、黑板 POP 3（两块立式 A 字板 + 一块挂墙）、像素海报 18、纸箱 5、梯子 1、和纸吊灯 6、吊扇 3、购物篮 2。
- **sculta 模型 7 个 / 14 个部件**（`tools/sculta/*.sculta` → `.glb` → `src/gfx/decor-geometry.js`）：大花盆 + 浅碟、小花盆、吊篮盆、落地提灯（底座 / 纸罩 / 顶盖）、和纸吊灯灯罩、纸灯笼（纸罩 / 上下盖）、招财猫（身体 / 项圈 / 金币）。全部 `--strict` 校验通过（水密、非流形 0、边界 0），由 `tools/sculta-to-geometry.mjs` 转成内联几何（118 KB），不引入 GLTFLoader。
- **贴图图集**（`src/gfx/decor-art.js`，1024² canvas）：18 张像素海报（用真实专辑封面放大 4 倍 + 编号 + 专辑名 + 作者）、3 块竖版黑板、暖帘、门垫、2 块招牌、一块纯白（发光体的 UV 指到它，颜色交给顶点色）。
- **渲染**（`src/gfx/decor.js` + `src/gfx/mesh-builder.js`）：整批装饰压成 2 个网格——`decor`（落地 / 台面道具 + 枝叶，卡通光照、投影）与 `decor-art`（贴图面片 + 发光体 + 天花板装饰）；装饰的墨色描边并进房间的 `room-outline`。
- **房间描边合成一个网格**（`src/gfx/room.js`）：护墙板 / 梁 / 门框与货架木件原来各挂一层描边（2 次 draw call），现在合成 `room-outline`（1 次）；画质「低」时整体隐藏。
- **验收脚本**：`tools/check-decor.mjs`（离线：数量 / 天花板高度 / 碰撞体 / 两套布局的唱片净空 / 玩家可达性）、`tools/verify-m8.js`（浏览器：网格、包围盒、draw call、描边合并、画质切换）。

**验证**（内置浏览器实开 `?debug=1&auto=1`）

- 产物 `dist/record-store-rescue.html` 5.18 MB（脚本 5.15 MB、样式 21.5 KB），自检通过（≤ 6 MB、无外链）；`check-globals` 干净。
- **数量**：大型 8 / 中小 8 / 吊篮 6 = 22 盆；13 类装饰每类至少 1 件；像素海报 18 张（要求 ≥ 12）。
- **天花板装饰**：最低点 3.074 m（要求 > 演示巡航 2.8 m + 唱片外接半径 0.095 m = 2.895 m），所以不加碰撞体。
- **碰撞体**：63 个全部在店内；与货架 / 收银台重叠 0；装饰之间重叠 0；出生点不被挡。圆台（花盆 / 提灯 / 木凳）用两个长方体拼成「十」字近似（0° / 45° 正好贴合圆，22.5° 最多外凸 2 cm）。
- **两套震后布局的唱片净空**：嵌入装饰 > 5 mm 的唱片 0 张；最小净空第一批 595.4 mm、第二批 625.7 mm。位置对两套布局都留了净空，**没有重跑离线地震模拟**。
- **玩家可达性**：从出生点出发可走区域占店内 81.1%；8 个货架面每一列前面都站得下人（走不到的列 0）。
- **性能**：平时（入口全景）25 draw call、155,722 三角形、60 fps、启动 205–218 ms；最坏情况（提示① + 提示② + 槽位影子同时亮）30 draw call，仍在 ≤ 30 的线内。
- **包围盒**：落地装饰 x ±11.999（墙 ±12）、z −7.999…8（墙 ±8）、最低 y = 0；天花板装饰 x ±11.172、z ±6.695；18 张海报都在 2.7–3.5 m（墙架顶板 2.58 m 之上）。
- **描边**：装饰描边 14,180 三角形并进 `room-outline`（合并后 15,404）；画质「低」隐藏、「高」恢复。
- **静止帧**（`verify-static.js`）：空手 120 帧像素差 0；提示① + ② 高亮显示期间 60 帧像素差 0。
- **画质三档**：draw call 25 → 25 → 24，三角形 155,722 → 155,722 → 140,318，三档 60 fps（低档瞬时 58.1）。
- **八档视口**（`verify-m7-viewports.js`）：`failed: []`。
- **回归**：`check-layout`（70 个碰撞体）/ `check-slots` / `check-covers` / `check-backs` / `check-music` / `check-poses --strict`（两套布局）全过；`verify-m3.js` 全过（5 张归位、整辑标记、取回、record 模式按住不误摆）；`verify-m5.js` → `problems: []`；`verify-m6.js` 全过（16× 17.49 张/秒 60 fps、停止后 3200 张核对 0 问题、读档一致）；`verify-m7-c.js` 11 项断言全 true。控制台 0 条 warning / error；网络只有文档本身 1 个请求。
- **外观**：入口全景、四个墙角、休息角、试听台、梯子、收银台、大门（暖帘 + 门垫）、天花板（吊篮 / 吊灯 / 纸灯笼 / 吊扇）逐个机位截图看过。

**修掉的缺陷**

- **sculta 导出的 GLB 会把几何相同的部件合并成一个 mesh、只在节点上挂变换**（纸灯笼的上下盖、招财猫的两只耳朵都是这样）。转换脚本一开始只读 accessor，部件会跑到原点；改成把节点的平移 / 旋转 / 缩放烘进顶点（法线按逆转置处理）。
- **叶片探出墙外**：散尾葵 / 龟背竹 / 绿萝的叶幅按「好看」给，落地后包围盒 x 到 −12.298、z 到 −8.255；收紧叶幅与外扩半径后回到墙内。
- **斜放道具的底棱探到地面以下**（梯子、A 字黑板各 4 mm）：抬高 6 mm / 板长缩短 6 mm。
- **收银台旁的大型盆栽挡在出生点正前方**，开局视野被叶子盖掉一半：挪到收银台另一侧 (2.9, 5.3)，两套布局净空复核通过。
- **立式黑板把横版贴图贴到竖版板面上**，粉笔字被压成竖排：黑板贴图改竖版 192×256，板面比例（0.64 × 0.86）对齐。
- **装饰描边单独一个网格多 1 次 draw call**：并进房间的 `room-outline`；天花板装饰不接收阴影、光照只有「半球光 + 主光 × 色阶档」，把这部分光照烘进顶点色并进贴图网格，再省 1 次。

**偏离**

- 卡片写「花盆走 sculta、叶片程序化」：做到了。**只有曲面件走 sculta**（花盆、吊篮盆、提灯、灯罩、纸灯笼、招财猫）；试听台 / 纸箱 / 梯子 / 购物篮 / 黑板 / 榻榻米 / 吊扇是程序化长方体与圆柱。
- 天花板上的东西（吊篮、和纸吊灯、纸灯笼、吊扇）**没有碰撞体**：唱片丢弃最高只能到 1.5 m、演示巡航 2.8 m，都够不着。
- **吊扇静止不转**：转起来会破坏「静止画面连续 120 帧像素差 0」这条验收线。
- 暖帘 / 门垫 / 海报 / 黑板面片是贴图面片、叶片是薄片，都**不描边**（薄物体描边会穿模）。
- `docs/PLAN.md` 风险 8 的兜底「中低画质档隐藏小装饰」**没做**：draw call 已经 ≤ 30，用不上。

**没做**

- 装饰的独立碰撞体没有进离线地震模拟（位置对两套布局都留了净空，`check-decor` 复核）；以后挪动装饰位置要先跑 `check-decor --strict`。
- sculta 模型只在 `tools/sculta/` 里留了脚本与 GLB，没有单独的模型预览页。

## M7 触屏与画质档（2026-12-28，未发版）

**新增**

- **虚拟摇杆**（`src/input/touch.js`，数值在 `config.js` 的 `TOUCH`）：左下角 DOM 圆盘（底座 118 px + 摇杆头 54 px，手牌栏之上），第一次触屏才显示；自己听 touch 事件（`passive: false` + `preventDefault`），输出 `x` / `y ∈ [-1, 1]`，推到外圈（≥ 0.85）= 加速；与键盘相加后各自夹到 [-1, 1]。
- **触屏作业**（`src/input/pointer.js`）：画布上直接听 `touchstart / touchmove / touchend / touchcancel`（`passive: false` + `preventDefault`）。按下即作业；移动超过 6 px 转为转视角并取消作业；松手结束；只认第一根手指。**必须走 touch 事件**——浏览器的兼容 `mousedown` 要等松手才派发，「按住连续作业」在触屏上不成立。触屏不锁鼠标。
- **右上角暂停按钮**（`#pauseBtnTouch`，PRD §6.2）：触屏时显示；触屏下左侧那一列的「暂停」收起，常驻按钮改成顶部一行。
- **画质三档**（暂停面板里切，存 `localStorage['rsr-quality']`，**不属于存档**）：高 = 像素比上限 2 + 阴影 + 描边；中 = 1.5 + 阴影 + 描边；低 = 1 + 关阴影（`sun.castShadow = false`）+ 关描边（隐藏所有 `*-outline` 网格）。认不出的档位名回默认档。
- **手牌栈顶详情行**（PRD §10，M3 遗留）：`#handCap` 下面加一行「专辑名 · 作者 · 类型」，≤ 560 px 隐藏。
- **丢弃按钮按住连续丢**（PRD §6.2）：`pointerdown` 立刻丢栈顶一张并进入按住连续丢，`pointerup` / `pointercancel` 结束。
- 验收脚本：`tools/verify-m7.js`（触屏出现条件 / 摇杆 / 拖动 / 单击 / 第二根手指）、`verify-m7-b.js`（按住连续拾取 / 手牌满提示 / 按住丢弃 / 轮换 / 暂停 / 按住摆放）、`verify-m7-c.js`（画质三档 + 存档无关 + 认不出的档位名）、`verify-m7-c2.js` / `-c3.js`（刷新后读回 / 回默认）、`verify-m7-static.js`（画质切换前后静止帧）、`verify-m7-viewports.js`（触屏 HUD + 画质行八档视口）。

**验证**（内置浏览器实开 `?debug=1&auto=1`；触屏靠合成 `Touch` / `TouchEvent` 驱动）

- 产物 `dist/record-store-rescue.html` 5.03 MB（脚本 5.00 MB、样式 21.5 KB），自检通过（≤ 6 MB、无外链）；`check-globals` 干净（26 个危险全局名零裸引用）。
- **触屏出现条件**：第一次触屏前摇杆与右上角暂停都隐藏、`body` 没有 `touch` 类；第一次 `touchstart` 后 `defaultPrevented = true`、摇杆与右上角暂停出现、`state.touch = true`、按下即作业（`primary` + `primaryPressed`），松手结束。
- **摇杆**：底座实测 118×118 px、行程 26.0 px。半程（13 px）实测 1.48–1.52 m/s（理论 1.5）；外圈（26 px）5.43–5.53 m/s（理论 5.5）且 `sprint = true`；松手后速度 0、摇杆头回中。按住 `W` 再把摇杆推到最右 → `moveX = 1`、`moveZ = 1`（各自夹到 [-1, 1]），松开后归零。
- **拖动转视角**：按下后移动 10 px → `primaryCancelled`、**不误捡**（手牌 0）、这一下位移不计入视角；再移动 50 / 20 px → 视角变化 −0.1100 / −0.0440 rad（= 位移 × 灵敏度 0.0022）。
- **单击拾取**：准星对唱片 0 → 手牌 1、状态「手牌」；详情行显示「霓虹来信 · 近藤遥 · 城市流行」。
- **第二根手指**：按下 / 移动 / 松开都不影响第一根（不转视角、不打断按住、不误捡）。
- **按住连续拾取**：对准最高的一摞（唱片 1464，中心高 0.121 m，周围 0.15 m 内 5 张）→ 150 ms 时手牌 3、1.4 s 时 4（整摞捡光），模式保持「拾取」，准星下没有唱片后自动停；单层散落处（周围 0.35 m 内 27 张）按住 0.9 s 只捡 2 张就停。**这个布局里 2144 张平铺在地面、只有约 67 张叠在 5 cm 以上**，所以触屏上「按住一路捡到 10 张」不成立（触屏拖动 = 转视角，不能边按边扫），散落的要一张张点。
- **手牌满提示**：手牌 10 张时继续按住 → 不再拾取，提示「手牌已满 10 张，先摆上货架或按 G 丢弃」。
- **按住丢弃按钮**：合成 pointer 按下约 1 s → 10 张丢到 0（`state.drop` 全程为 true）；松手后停止，松手补发的 click 不再丢；真鼠标点一次丢 1 张、脚本 `click()` 一次丢 1 张（6 → 5 → 4）。
- **点手牌栏轮换**：点最左边那格 → 那张变成栈顶。
- **按住摆放**：准星对空槽位、手上有牌，按住 1 s 只放 1 张（槽位 0 的占用 = 原来的栈顶），不会把刚放进去的取回来。
- **右上角暂停**：点一下开面板（`paused = true`），点「继续」关掉；触屏全程不锁鼠标（`locked = false`）。
- **画质三档**（把 `devicePixelRatio` 顶到 2 才量得出高 / 中的差别；这一档浏览器真实 dpr 是 2.2）：高 = 像素比 2、绘制缓冲 2326×1308、阴影开、2 个描边网格全开；中 = 1.5、1744×981、阴影开、描边全开；低 = 1、1163×654、阴影关、描边全关。draw call 24 → 24 → 22，三角形 86,090 → 86,090 → 84,866，三档都是 60 fps；按钮高亮与 `localStorage` 同步。
- **能存住**：刷新后启动读回「低」（像素比 1、阴影关、描边关、按钮高亮）；`localStorage` 里写认不出的档位名 `ultra` 时启动回默认「高」（像素比 2、阴影开、描边开）。
- **画质不属于存档**：存一份 → 切「低」→ 读档 → 画质仍是「低」；存档 133,178 字节里没有 `quality` 字段。
- **静止帧**（`verify-m7-static.js`）：默认「高」120 帧像素差 0；切「低」120 帧差 0；切回「高」120 帧差 0 且与切换前逐像素相同（整幅缓冲哈希一致）；「低」与「高」的画面确实不同。
- **八档视口**（`verify-m7-viewports.js`，触屏模式 + 最坏文案 + 演示开着）：`failed: []`；暂停面板八档都不用滚动（内容高度 = 可视高度），画质行与三个按钮都在卡片内、互不压住；360×640 那一档操作说明按设计收起。
- **回归**：`verify-m5-viewports.js` → `failed: []`；`verify-m3.js` 全过（拾取 / 摆放 / 绿红影子 / 取回 / record 模式按住不误摆）；`verify-m5.js` → `problems: []`；`verify-m6.js` 全过（错放先弹开、16× 18.98 张/秒 60 fps、停止后 3200 张核对 0 问题、读档一致）；`verify-v030-viewports.js` → `failed: []`；`verify-v030-lock.js` 8 步全过。控制台 0 条 warning / error；网络只有文档本身 1 个请求。

**修掉的缺陷**

- **丢弃按钮只响应单击**（PRD §6.2 要求触屏「按住连续丢」）：原来只听 `click`，触屏按住不会连续丢。改成 `pointerdown` 立刻丢一张 + 按住连续丢。
- **丢弃按钮的 click 去重用了时间窗口**：一开始写成「松手后 600 ms 内的 click 不算」，结果 600 ms 内的下一次独立点击（连点 / 脚本 `click()`）也被吞掉。改成按压时置「上膛」标记、只让这一次按压自己的 click 收掉；松手在按钮外立即清掉，松手在按钮上但 click 没来用 700 ms 兜底。
- **摇杆的 `touchend` / `touchcancel` 没有 `preventDefault`**：补上，避免松手后浏览器在摇杆位置补发兼容 mouse 事件、打断画布上另一根手指的按住作业。
- **触屏 HUD 在窄屏 / 矮屏互相挤压**（八档视口实测）：640×480 摇杆压到手牌栏 12 px 并压到左侧竖排按钮；393 / 360 摇杆压到唱片机控制条、右上角暂停被最长文案的进度条盖住；360×640 左侧按钮压到短提示、唱片机控制条压到技能按钮组。修法：触屏下常驻按钮改成顶部一行并收起左侧「暂停」；矮屏摇杆上移；窄屏把右上角暂停与唱片机控制条挪到顶部第二行，唱片机控制条让出右侧技能按钮那一列。
- **`config.js` 里 `LOCK` 的两行注释被并成一行**（M7 编辑时丢了换行）：修回。

**与 PRD / PLAN 的偏离**

- **触屏转视角不只右半屏**：画布上任意位置按住拖动超过 6 px 都转视角（左半屏除摇杆外没有别的触屏操作）。
- **触屏不能边按边扫**：PRD §6.2 规定移动超过 6 px 就转视角并停止作业，所以「按住扫过槽位连续摆放」「按住一路捡到 10 张」只在鼠标锁定下成立；触屏按住只在准星下一直有目标时连续。
- **「鼠标锁定开关」没做**（`PLAN.md` §6 的 M7 行）：触屏不锁鼠标、桌面照旧自动锁 + 失败重试；加独立开关要改 v0.3.0 已验收过的整套状态机。
- **画质档的存法**：`PLAN.md` 只写「画质三档」；实现是暂停面板里切 + 存 `localStorage`、不属于存档。

**没做 / 留到后面**

- 内置浏览器没有真触摸屏：触屏验收全部靠合成 `Touch` / `TouchEvent`（合成 touch 不产生 pointer 事件，HUD 按钮的 pointer 路径用合成 `PointerEvent` / 真鼠标验），真机触屏没验。
- 描边目前只有 2 个网格（房间木作），M8 补完房间与道具描边后「低」档省得更多。
- 未 commit、未建 gitee 远端。

## M6 演示模式（2026-12-28，未发版）

**新增**

- 演示规则 `src/game/demo.js`（数值在 `config.js` 的 `DEMO`）：地上还没正确归位的唱片**一张张**飞回它唯一正确的槽位。路线是折线「升起 → 平移到槽位正前方 → 降到槽位高度 → 推入槽位」：升到 2.8 m（高于墙架顶 2.54 m 与中岛顶 1.94 m，低于天花板梁 3.9 m），入槽前先在槽位正前方 0.32 m 对准，推入时姿态已经转成「封面朝外」。同一时刻只有一张在飞。
- 目标槽位被**错放**的唱片占着时，先把那张弹到地上（`shelf.lift` + 重新进物理世界，向外 1.2 m/s），弹开落地后正确的再起飞。
- 速度三档 1× / 4× / 16×（`V` 开 / 关，`B` 切档，HUD 左侧两个按钮）：1× 每张 0.8 s + 0.05 s 间隔，4× / 16× 按比例缩。演示中随时可切档、随时可停。
- 随时停止：按 `V` 或点按钮，当前这张**立刻落位**（不停在半空），已归位的保持归位，玩家接着玩。
- 演示期间：禁用拾取 / 摆放 / 取回 / 丢弃 / 轮换（`actions.setEnabled(false)`，准星影子收起）、技能不可用（`skills.setDemo(true)`，按钮变灰，按了给提示「演示中，技能用不了」）、**不计时**、不自动存档；玩家仍可走动观看。演示停下来（或跑完）的那一帧存一份档。
- 演示跑完自动停（提示「演示完成：地上的唱片都归位了」）。
- 配套改动：`flights.startPath()`（折线路径飞行，途经点不停顿）；`physics.take(r, thaw)`（只拿走不解冻）；`input` 加 `demo` / `demoSpeed` 两个边沿；HUD 加 `#demoBtn` / `#demoSpeedBtn` / `#demoInfo`（只有内容变了才动 DOM）；调试面板多一行「演示」。
- 新工具 `tools/check-globals.mjs`：检查源码里有没有「裸引用一个 window 上的原生方法」（见下面修掉的缺陷）。
- 验收脚本：`tools/verify-m6.js`（弹开 / 禁用 / 三档 / 停止一致 / 读档）、`verify-m6-b.js`（跑完自动停 + 不给技能点）、`verify-m6-b2.js`（演示期间唱片机）、`verify-m6-b3.js`（演示中途重开）、`verify-m6-static.js`（静止帧）、`verify-m6-viewports.js`（八档视口）。

**验证**（内置浏览器实开 `?debug=1&auto=1`）

- 产物 `dist/record-store-rescue.html` 5.02 MB（脚本 5.00 MB、样式 18.1 KB），自检通过（≤ 6 MB、无外链）。`check-layout`（7 个碰撞体）、`check-covers`（2,872,815 次断言）、`check-slots`（3200 槽位全量）、`check-backs`（493,927）、`check-music`（2,237,236）、`check-globals`（26 个危险全局名零裸引用）全绿；`check-poses --strict` 两套布局都退出码 0（>5 mm 0.19% / 0%）。
- **错放先弹开**：把唱片 5 错放进槽位 0（`bad=1`、`occupant[0]=5`）→ 开演示后 `occupant[0]=0`、`state[0]=2`（正确归位）、`state[5]=0`（弹回地面）、`bad=0`。批量场景（唱片 20 / 21 错放进槽位 18 / 19）同样弹开并归位。
- **三档速度**（实测归位速度）：1× 1.00 张/秒、4× 4.83 张/秒、16× 18.09 张/秒（16× 比 1× 快 18 倍而不是 16 倍，因为 1× 的 0.05 s 间隔在 16× 下被帧量化吃掉）。
- **三档帧率**（逐帧采样 5–8 秒）：1× 平均 60.1 fps（dt p99 18.5 ms、物理 p50 1.4 ms）、4× 60.0 fps（p99 19.0 ms、1.5 ms）、16× 59.9 fps（p99 19.3 ms、1.9 ms，活跃刚体平均 21 / 峰值 37）。平时不演示：60 fps、24 draw call、86,090 三角形、29 个网格（23 可见）、启动 364 ms。控制台 0 条 warning / error；网络只有文档本身 1 个请求。
- **演示期间的禁用与不计时**：手牌栈不变（合成鼠标按住 + `G` + `Q` 都不动它）、`actions.mode` 为 null、三个技能都返回 false 并提示「演示中，技能用不了」、技能按钮 class 变 `skill off`、`elapsedMs` 增量 0；按住 `W` 0.6 秒移动 1.80 m（玩家能走动）。
- **随时停止**：按 `V` 后 `running=false`、按钮变回「演示」、`#demoInfo` 收起、在飞 0 张；逐张核对 3200 张（地面 3150 / 手牌 2 / 归位 48 / 错放 0，合计 3200）、地面唱片的渲染位姿与物理位姿一致、归位唱片的槽位对、**问题 0 条**；停止后存了一份档，读档回来 `ok` / `bad` / 手牌栈完全一致。
- **跑完自动停**：22 张（18 张在地上 + 2 处错放 + 被弹开的 2 张）在 16× 下 1.41 秒跑完，`running=false`、提示「演示完成：地上的唱片都归位了」、`ok=3200`、480 个专辑全部完成。
- **演示不给技能点**：演示前累计完成 476 个专辑 / 95 点，演示代劳 4 个专辑后仍是 476 / 95（演示归位的专辑记为「已计过」但不加累计数，避免白拿技能点）。
- **演示不动手牌与唱片机**：手牌里的唱片 100 / 101 状态一直是「手牌」；唱片机里的唱片 500 一直是 `IN_TURNTABLE`、音乐照常播（`music.state = running`）；演示期间唱片机照常可操作。
- **演示中途重开 / 读档**：演示被取消，世界回到震后布局（`running=false`、`ok=0`、3200 张全在地面、`remaining=3200`）。
- **静止帧**（`verify-m6-static.js`）：演示中 60 帧有 59 帧不同（飞行清晰可见）；玩家停止并落定后 120 帧像素差 0；自然跑完并落定后 120 帧像素差 0。
- **八档视口**（`verify-m6-viewports.js`，1920 / 1164 / 1024 / 860 / 640 / 560 / 393 / 360）：`failed: []`，演示按钮、速度按钮、「还剩 3200 张」都在按钮栏内、互不压住、文字不越界、没有横向滚动。
- **回归**：`verify-m5.js` → `problems: []`；`verify-m5-viewports.js` → `failed: []`；`verify-v030-viewports.js` → `failed: []`；`verify-v030-lock.js` 8 步全过。

**修掉的缺陷**

- **演示永远停不下来**（`src/game/demo.js`）：`update()` 里写了 `stop('done')`，但 `stop` 只是**返回对象的属性**，作用域里没有这个函数——于是解析到浏览器全局的 `window.stop()`（一个不报错的无害原生函数），演示跑完后 `running` 恒为 true。表现：地上全部归位后演示按钮还显示「停止演示」，验收脚本里「等演示结束」的循环跑满超时。已把 `start` / `stop` / `cancel` / `cycleSpeed` 提成作用域函数。**同类坑的通用教训**：作用域里没有同名声明时，`stop` / `start` / `open` / `close` / `print` / `find` / `focus` / `blur` / `scroll` / `alert` / `confirm` / `prompt` 这些标识符不会抛 `ReferenceError`，而是静默调用 window 上的原生方法。已加 `tools/check-globals.mjs`（用 esbuild 的 `define` 把这些名字替换成哨兵再在产物里找）防复发。
- **演示停止后 `remaining()` 少数**：`stop()` 没清 `claimed`，下次开局前 `remaining()` 会把上次演示接手的也算成「已接手」。改成「演示中 = 还没接手的；没在演示 = 地上全部还没归位的」，并在 `stop()` 里清 `claimed`。
- **16× 下帧率掉到 55 以下**：不限活跃刚体时平均 51.6 fps、dt p99 88 ms、单拍物理最高 84.7 ms。改成按速度档限制同时活跃的刚体数（`DEMO.maxActive = [600, 60, 20]`），三档都回到 60 fps。

**与 PRD / PLAN 的偏离**

- **演示只动地上的唱片**：手牌里的、唱片机里的都不碰（PRD §8 写的是「从地上飞起」）。
- **演示期间唱片机照常可用**（PRD 只写「禁用拾取与技能」）。
- **加速档不塌落**：4× / 16× 下同时活跃的刚体超过上限就不再解冻周围的唱片，被抽走的唱片周围会保持冻结（等玩家恢复游玩后照常解冻）。1× 不限制。
- **演示归位不给技能点**（PRD 没规定）：演示代劳的专辑记为「已计过」但不加累计完成数。
- **接手顺序是唱片编号从小到大**，不是离玩家由近到远。
- **演示不存「正在演示」这个状态**：存档里没有演示进度，读档 / 重开 / 换一批都会取消演示。

**没做 / 留到后面**

- 演示没有独立的进度提示音 / 音效。
- 触屏上的演示按钮可点，触屏专项验收在 M7。
- 未 commit、未建 gitee 远端。

## v0.3.0 新增需求批次（2026-12-28，未发版）

用户 2026-12-28 提的 6 条需求一次做完。不动 M1–M9 的里程碑编号：面板上另立父卡「新增需求批次 2026-12-28（6 条）」，6 条各一张子卡，都挂 v0.3.0。

**新增**

- **丢弃远近跟镜头仰角走**（`src/game/actions.js` 的 `drop()` + `config.js` 的 `ACTIONS.drop*`）：初速度在 0.9–5.2 m/s 之间按仰角线性取值（仰角 ≤ −57° 取最小，≥ +30° 取最大）；方向沿视线，但**抛出仰角封顶 30°**——再抬头也不会越飞越近、也不会撞天花板；额外加一点向下的初速度，平视时也能很快落地。原来的固定 `dropSpeed` 删掉。
- **PC 端鼠标锁定修好**（`src/input/pointer.js` + `config.js` 的 `LOCK`）：做成状态机——想锁（`wantLock`）→ 失败按 `[0, 180, 600, 1400]` ms 重试（浏览器在用户按 Esc 后有冷却，冷却内请求会被拒）→ 刚锁上不到 400 ms 就被收走当成抖动自动补锁、不弹暂停面板 → 请求全失败只给常驻提示不暂停 → 玩家点一下画面补锁 → `pointerlockerror` 也接上。触屏不锁。新增 `exitUntil` 标记：自己主动放开鼠标（开暂停面板）在异步事件到达之前不会被当成玩家按了 Esc。HUD 加 `#lockHint`（「点一下画面锁定鼠标（按住拖动也能转视角）」）。
- **唱片背面有内容**（`src/gfx/back-art.js` + `src/gfx/back-atlas.js` + `config.js` 的 `BACK`）：按**专辑**出图（同一专辑的唱片共用一张背面，和真实唱片一致），32×32 像素、1024² 图集（30×30 = 900 格，用 480）。内容 = 曲目列表（10 首两列 / 5 首一列）+ 厂牌圆标 + 条码，配色取自该专辑的调色板。运行时生成，不往 HTML 里塞图片。`src/gfx/records.js` 的盒体只留四个侧面（原来背面是纯米白顶点色），新增 `record-backs` InstancedMesh。
- **收银台 + 唱片机**（`src/gfx/turntable.js`、`src/data/layout.js` 的碰撞体、`config.js` 的 `COUNTER` / `TURNTABLE`）：独立收银台 `x[3.6, 5.4] z[5.0, 5.6]`（位置取自两套震后布局的实测净空 ≥ 0.519 m，加进静态碰撞体不会和任何一张已算好的唱片穿插）；台面上是机身 + 唱盘 + 唱臂 + 「正在播放」封面立牌。唱盘并入静态网格、只有唱片单独转（33⅓ 转）；没有 LED。走近到 2.4 m 内出现控制条（放入 / 取出、播放 / 暂停、上一曲、下一曲），键盘 `F` / `P` / `Z` / `X`；四个动作都要求在附近，按钮不禁用、够不着时用短提示说明原因。
- **插碟播放真实旋律**（`src/audio/music.js`、`src/game/turntable.js`、`src/game/state.js` 的 `IN_TURNTABLE = 4`）：放入 = 手牌栈顶离开世界进唱片机；上一曲 / 下一曲 = 同专辑相邻曲目循环，只换曲目不动唱片状态，播 / 停状态保持不变；暂停时唱片停转、唱臂抬起，再播放从这一首开头重来；**不拿出来一直循环**；游戏暂停时音频一起挂起。旋律是确定性程序化作曲（8 小节循环、调式四选一、bpm 76–128），WebAudio 振荡器 + 包络，**没有任何噪声源**。存档加可选字段 `turntable`（不升存档版本号）。
- **玻璃门 + 门外街景**（`src/gfx/outside.js`、`src/gfx/room.js`、`config.js` 的 `DOOR` / `OUTSIDE`）：两扇带木框的玻璃门、拉手、「营业中」挂牌；门扇放在墙平面之外 35 mm（店里任何一张唱片都够不到）；门外是一个封闭盒子（地面 + 左 / 右 / 后三面墙 + 天空色背景）接住所有斜着穿过门洞的视线，街景贴图上有楼、行道树、自动贩卖机、马路中线、人行道。**走不出去**：门洞照旧是墙的碰撞范围。街景不做动画。
- 验收脚本：`tools/check-backs.mjs`（背面唯一性 + 图集 + 确定性重画）、`tools/check-music.mjs`（3200 首乐理断言）、`tools/verify-v030-static.js`（静止帧）、`tools/verify-v030-viewports.js`（八档视口）、`tools/verify-v030-lock.js`（鼠标锁定 8 步）。

**验证**（内置浏览器实开 `?debug=1&auto=1`，锁定验收用不带 `auto` 的 `?debug=1`）

- 产物 `dist/record-store-rescue.html` 5.02 MB（脚本 4.99 MB、样式 17.7 KB），自检通过（≤ 6 MB、无外链）。`check-layout`（含收银台，7 个碰撞体）、`check-covers`（2,872,815 次断言）、`check-slots`（3200 槽位全量）全绿；`check-poses tools/out/quake.bin --strict` 唱片之间 >5 mm 6 张（0.19%）、与静态最深 0.5 mm、退出码 0；`quake-q2.bin` >5 mm 0 张、静态最深 0.6 mm、退出码 0。
- **丢弃远近**（清场后实测落点距离）：−57° 0.54 m、−34° 1.21 m、−14° 1.86 m、0° 2.46 m、+15° 3.41 m、+30° 4.08 m、+46° 4.23 m——单调变远，抬头后基本持平。
- **鼠标锁定**（`verify-v030-lock.js` 8 步全过）：点继续 → `locked=true` 且 `pointerLockElement: scene`；移动鼠标镜头跟着转（yaw −0.5764 / pitch −0.0792）；浏览器收走鼠标 → 暂停面板；点继续 → 重新锁上；抖动 → 自动补锁不弹面板；快速暂停 → 继续 → 仍锁着且不弹回；请求全失败 → `lockFailed=true`、提示常驻、不暂停；点画面 → 补锁成功。
- **背面**（`check-backs`）：480 张两两不同（最接近的两张差 111 像素）、确定性重画一致、图集 30×30 = 900 格已用 480、断言 493,927 次；浏览器里截图确认编号不镜像、10 首两列 / 5 首一列、厂牌圆标 + 条码、配色取自专辑调色板。
- **唱片机**：站到收银台前控制条出现（339×77，在手牌栏之上不重叠）；按 `F` 放入 → state = 4、disc / sleeve 可见、音频 `running`、HUD「正在播放 #177-1 · 潮汐来信」；16 秒内 loops 1 → 2（一直循环）；下一曲 / 上一曲换曲目且 bpm 各自不同（124 → 123 → 109 → 123）；暂停 → `sounding=false`、按钮变「播放」；再播放恢复；取出 → disc / sleeve 隐藏、音乐停、唱片回手牌；离 11 米按 `F` 只弹提示；手牌满 10 张取出被拒（提示 + state 保持 4）；存档含 `turntable` 字段、读档恢复、跨刷新恢复；改坏 `turntable.r` 整份判错「存档里的唱片机不对」且世界不变；没有 `turntable` 字段的旧档能读。
- **旋律不是噪音**（`check-music` + 三首离线渲染）：3200 首互不相同、调式四分布 823 / 807 / 789 / 781、bpm 76–128、每首 94–123 音符、强拍落和弦音 47,622 / 47,622、末音回主音 3200 / 3200、级进 / 小跳占 93.4%、最大跳进 7 半音、耗时 764 ms、断言 2,237,236 次。三首离线渲染（#001-1 大调 124 bpm、#001-2 多利亚 89 bpm、#185-5 混合利底亚 109 bpm）谱平坦度 0.0008 / 0.0004 / 0.0005（白噪声对照 0.9956），最强 20 个谱峰 20 / 20 可被乐谱解释，rms ≈ 0.19、peak 0.70–0.80，旋律最大跳进 5–7 半音。
- **玻璃门**：截图确认两扇带木框玻璃门、拉手、「营业中」挂牌、门外街景；顶门走 2.5 秒 z 停在 7.75（bounds maxZ 8 − 半径 0.25），走不出去。
- **静止帧**（`verify-v030-static.js`）：空场连续 120 帧像素差 0；唱片机里有唱片但暂停时 120 帧像素差 0；播放中 60 帧有 59 处不同（唱片确实在转）。
- **八档视口**（`verify-v030-viewports.js`，1920 / 1164 / 1024 / 860 / 640 / 560 / 393 / 360）：`failed: []`，控制条与未锁定提示都不越界、不截断、不压别的 HUD。
- **回归**：`verify-m5.js` → `problems: []`；`verify-m5-viewports.js` → `problems: []`（八档全过）。
- 内置浏览器实开：60 fps、draw call 24、三角形 85,898、29 个网格、控制台 0 条 warning / error、网络只有文档本身 1 个请求；唱片机里有唱片时 25 个可见网格、24 draw call、86,328 三角形。

**修掉的缺陷**

- **门扇边框没画出来**（`src/gfx/room.js`）：8 块边框是在 `merged(trim, …)` 之后才 push 进数组的，没进合并后的网格。已把合并挪到玻璃门之后。
- **旋律相邻音最大跳 24 半音**（`src/audio/music.js` 的作曲）：加 `MIN_DEG 0 / MAX_DEG 9 / MAX_LEAP 4` + `limit()` + `chordNear()`，末音取最近的主音。修后最大跳进 7 半音、级进 / 小跳 93.4%。
- **锁不上鼠标时反而被暂停**（`src/main.js`，本轮自己引入的回归）：`onLockChange` 丢了 `failed` 判断。已补回。

**与 PRD / PLAN 的偏离**

- 丢弃从「固定力度」改成「随仰角」；抛出仰角封顶 30°（视线方向不变）。
- 背面按专辑出图，不是 3200 张各画一张（同一专辑的背面本来就一样）。
- 唱片机是一个**独立的收银台**，不是把柜台挪到前墙靠门的位置（那一块离最近唱片只有 0.186 m 净空，加碰撞体会和已算好的布局穿插）；右墙位置初始视野外，也弃用。
- 上一曲 / 下一曲只在**同一张唱片**的曲目里循环，不换唱片。
- 存档 `turntable` 是可选字段：没有这个字段的旧档照常能读；字段在但内容对不上（状态字节里「在唱片机里」的唱片不是存档记的那张、曲目不同专辑、同时又在槽位里）→ 整份判错、世界不变。

**没做 / 留到后面**

- 触屏上的唱片机控制条只做了按钮，触屏专项验收在 M7；鼠标锁定态下的触屏分支同样留到 M7。
- 街景不做动画；唱片机没有 LED / 音效。
- `?debug=1` 下调试面板右边缘与未锁定提示左边缘有约 10 px 视觉重叠（只在调试模式，不影响正式界面）。
- 未 commit、未建 gitee 远端。

## M5 存档与暂停（2026-12-28，未发版）

**新增**

- 存档 `src/game/save.js`（`snapshot` / `parse` / `apply` / `write` / `read` / `clear`）写 `localStorage['rsr-save-v1']`：每张唱片的位姿（地面上的）与状态字节、「唱片 → 槽位」表、手牌栈顺序、用时、技能（等级 / 累计完成 / 已用点数）、玩家位置与朝向；冷却不存（读档清零）。整份 133,163–133,199 字节。
- 自动保存：每 30 秒一次；每次归位 / 取回 / 摆放后节流 2 秒再存；页面隐藏（`pagehide`）时存一次。还有唱片没落定时自动保存推迟 0.25 秒重试；手动保存与页面隐藏先 `physics.settle(600)` 把没落定的落定再写。
- 暂停面板（`Tab` / `Esc` / HUD「暂停」按钮 / 指针锁定被收走都开它）：打开即暂停（玩家 / 动作 / 飞行 / 物理 / 技能 / 计时全停，只渲染），技能升级并入其中；内容 = 已用时长、技能升级、存档操作（保存 / 读取存档 / 重新开始 / 换一批）、操作说明、继续。存档结果写在面板里的 `#saveStatus`（「还没有存档」/「上次保存 HH:MM:SS」）；面板开着时短提示不弹（会被遮罩盖住）。
- 计时：后台累计，HUD 不显示，只在暂停面板显示「已用时长 mm:ss · 已归位 n / 3200」。
- 重新开始：清档回到同一批唱片的震后布局。换一批：切到第二套离线预置布局 `src/data/quake-layout-b.js`（`q2-8744004f`，种子 20261229），切换后清档；唱片目录与货架不变，只有地上散落不同。两个破坏性操作第一次点只「上膛」，3 秒内再点才执行。
- HUD 常驻按钮（左侧竖排）：暂停 / 保存 / 重开。
- 开始面板：读到存档 → 「继续整理」+「继续」+「重新开始」，并写「上次的进度已经恢复：已用时长 …，已归位 … / 3200。」；点过「进入店铺 / 继续」才开始跑（开始面板期间不更新、不计时、不存档）；`?auto=1` 视为已开始。
- 第二套布局：`tools/quake-sim.mjs` 加 `--seed` / `--tag` / `--out` / `--bin` / `--no-write`；换了 seed / tag 却不给 `--out` 会直接退出，免得冲掉已验收的布局。
- 验收脚本：`tools/verify-m5.js`（存档往返 / 暂停 / 计时 / 重开 / 换一批 / 损坏存档）、`verify-m5-reload.js` 与 `-b` / `-c` / `-d`（真刷新往返 / 开始面板重新开始 / 启动遇到读不了的存档）、`verify-m5-panel.js`（技能点 / 面板 / 升级 / 暂停）、`verify-m5-viewports.js`（八档视口）、`verify-m5-autosave.js`（30 秒周期 + 暂停期间不存）。

**验证**（内置浏览器实开 `?debug=1&auto=1`）

- 产物 `dist/record-store-rescue.html` 4.99 MB（脚本 4.97 MB、样式 15.7 KB），自检通过（≤ 6 MB、无外链）。
- **存档往返**：指纹 A → 重开清空 → 面板「读取存档」→ 指纹 B，`diffs: []`；地面位姿最大偏差 1.19e-7（Rapier 写回四元数会归一化，差 1 ulp；按 1e-5 容差比）。读档后技能点不重复计、计时接着走。
- **真刷新往返**（`verify-m5-reload-b`）：刷新前把指纹存到测试键 → 重新启动 → 开始面板「继续整理 / 继续」+「上次的进度已经恢复：已用时长 00:46，已归位 28 / 3200。」+「重新开始」可见，点继续前计时不走；启动读档后 `diffs: []`、`maxPoseDiff: 0`（状态、槽位表、地面位姿、渲染位姿、手牌栈顺序、玩家位姿、技能、槽位框颜色直方图、「已整理」标记、进度与手牌文案）。
- **暂停**：Tab 暂停后丢一张唱片，600 ms 内位姿 / 用时 / 玩家位置全部不变；「继续」后物理落定（唱片下落 1267.7 mm）；面板开着时按 W 位移 0。
- **计时**：1 秒内走 1133 ms；暂停面板之外没有任何 `mm:ss`。
- **自动保存**（`verify-m5-autosave`）：清档后 30 秒出现第一份存档（用时 30017 ms）；暂停 3 秒期间存档不变、计时停；恢复后再过 30 秒出现第二份（用时 60033 ms）。
- **归位后 2 秒自动保存**：存档用时比归位时刻晚 2017 ms，存档里该唱片状态 = 2；有活跃刚体时 `requestSave(false)` 返回 false、落定后补写；`pagehide` 触发存档。
- **重开 / 换一批**：重开按钮先上膛（「再点一次确认」），3.3 秒后退膛，再点两次才执行；面板「换一批」二次确认后切到 `q2-8744004f`（位姿最大偏差 1.19e-7、存档清空）。
- **损坏存档**：版本不对 / 布局对不上 / 数组长度不对 / 手牌越界 / 用时不是数字 / 玩家位置缺失 / 不是 JSON 共 7 种，全部被拒绝且世界不变，好存档之后仍能读回；启动时遇到读不了的存档 → 开始面板写「发现一份读不了的存档（存档里的数组解不开），已开新局。」，旧档已清、世界全新。
- **第二套布局**：沉降 160 步；松弛 8 轮后唱片之间 >5 mm 0 张（>1 mm 216 张、最深 4.9 mm）、与地板 / 墙 / 货架 >5 mm 0 张；越界 0、落进货架体内 0；堆顶 0.210 m；3200/3200 离开原槽位 0.3 m 以上；`node tools/check-poses.mjs tools/out/quake-q2.bin --strict` 退出码 0；默认种子仍复现 `q1-f79ffd67`；两套布局逐张都不同（位移 >5 cm 的 3159 张）。
- **八档视口**（1920×1080 / 1164×655 / 1024×768 / 860×640 / 640×480 / 560×800 / 393×852 / 360×640）：技能 9 级 + 手牌 10 张 + 进度 / 错放 / 提示取最长文案 + 面板取最坏文案（技能点 96、累计 480 专辑、用时 100 小时、已归位 3200 / 3200）——HUD 与暂停面板全部在视口内、互不压住，卡片不用滚动（360×640 内容 502 = 可视 502），文字真实占位不越出卡片内边界，没有横向滚动；视口模拟自检通过（窄档解算为单栏、宽档两栏、同一尺寸两次解算一致）。
- **M4 回归**（`verify-m4.js`）：空手三个按钮都是 `skill off`、按 `1` 提示「手上没有唱片，技能用不了」且不进冷却；提示① 地上同专辑 4 张 → 4 个透视盒、2.75 秒后收起；提示② 粒度 1–3 层 / 4–6 格 / 7–9 槽位 + 编号；召唤 3 级 → 手牌 1 → 4、架上那张召不到、冷却 16.8 秒；手牌满 10 张按 `3` → 提示且不进冷却。
- **静止帧**：空手、物理沉降后连续 120 帧整幅缓冲哈希只有 1 个；提示① + 提示② 高亮显示期间连续 60 帧同样 0 差异。
- 内置浏览器实开：fps 60、draw call 18–23、三角形 85,424–85,540、启动 144–477 ms；控制台 0 条；网络只有文档本身 1 个请求。

**修掉的缺陷**

- **`createPhysics` 少传一个参数，运行期物理整体失效**（`src/main.js` 重写时调成 `(poses, onPose)`，签名是 `(layout, poses, onPose)`）：构建不报错，只有实开才发现。已改回。
- **暂停面板在 1164×655 单栏太高**（卡片要内部滚动）且底部「继续」被手牌栏盖住点不到；HUD 元素画在暂停遮罩之上。修法：`.overlay` 系列加 `z-index`（暂停 20 / 开始 30 / 致命 40）；宽屏（≥561px）默认两栏（左技能升级 / 右存档操作 + 操作说明 + 继续）；新增 `#saveStatus` 行；`toast()` 在面板打开时不弹、打开时隐藏旧提示。
- **360×640 报「暂停面板文字被横向截断」——真因是验收脚本的视口模拟坏了，不是界面越界**。脚本原来手抄一份等价的 `@media` 注入，漏掉了「真实窗口 1164 下仍然生效的 `@media (min-width: 561px)` 两栏规则」，测到的根本不是 360 的布局；改成「把样式表里的 `@media` 按目标尺寸解算」之后又发现解算不幂等——第一档把 `@media` 拆掉后，后面每一档都继承上一档的布局（八档里后七档全是 1920 的两栏）。两处都修掉，并给脚本加了自检（窄档必须解算成单栏、宽档两栏、同一尺寸两次解算结果一致）。
  真实 360×640 布局下唯一的异常是：技能点那行文案在 13 px 字号下刚好 315 px（框宽 309 px），行尾的全角「）」被浏览器挂在行尾外面 6 px 不换行（`word-break: break-all`、`overflow-wrap: anywhere` 都压不住）。实测只有 315 px 这一档会挂，316 / 319 / 327 px 的其它文案都正常换行；挂出的 6 px 在卡片 14 px 内边距里，不会被裁、也没越出卡片。仍然把文案拆成两行（`\n` + `white-space: pre-line`），不再依赖这个浏览器行为：最坏文案（技能点 96、累计 480 专辑）最长一行 249 px。
  验收口径同时改掉：不再用 `scrollWidth > clientWidth` 判截断（行尾标点挂在内边距里不算问题），改成量文字真实占位（`Range` 矩形）是否越出卡片内边界（去掉边框）+ 卡片不能出现横向滚动。
- 删掉已下线的 `tools/verify-m4-panel.js` / `tools/verify-m4-viewports.js`（引用的是并入暂停面板前的 `#skillPanel` / `#skillOpen` / `#skillClose` / `R.setPanel`），由 `verify-m5-panel.js` / `verify-m5-viewports.js` 取代。

**与 PRD / PLAN 的偏离**

- **读档校验失败时清掉旧档**（PRD / PLAN §5.6 写的是「提示并保留旧档」）：启动时发现读不了的存档，把原因写在开始面板上并清掉旧档。理由：留着会每一局开局都再报一次同样的错。手动「读取存档」不合格时世界保持原样、旧档不动。
- **存档比 PLAN §5.6 多两样**：`slotOf`（Int16Array，唱片 → 槽位；错放必须靠它重建占用，状态字节里没有）与 `skills.everDone` / `skills.spent`（否则读档后能重复刷技能点）。
- **「换一批」是第二套离线预置布局**，不是随机生成：换的是地上散落，唱片目录与货架不变。
- **暂停入口统一**：`Tab` / `Esc`（未锁定时）/ HUD「暂停」按钮 / 指针锁定被收走都开同一个面板；锁定失败只给提示不弹面板。

**没做 / 留到后面**

- 演示模式不计时已按 M6 卡预留，演示模式本身在 M6。
- 触屏上的暂停 / 保存 / 重开按钮可点，触屏专项验收在 M7。
- 指针锁定模式本身在这个环境复验不了（内置浏览器在真实 `mousedown` 后约 27 ms 触发 `window.blur`，刚锁上的指针锁定被解除 → 按设计进入暂停面板）；已验证的是未锁定分支与 Tab 路径。
- 未 commit、未建 gitee 远端。

## M4 技能系统（2026-12-28，未发版）

**新增**

- 技能规则 `src/game/skills.js`：两个技能各 1–9 级（初始 1 级）、技能点、三个独立冷却（提示① / 提示② / 召唤）、提示① 透视地上同专辑、提示② 原位指引（粒度随等级）、召唤（只召地上、按距离升序、受手牌上限）、加点、快照。
- 高亮 `src/gfx/highlight.js`：提示① 的金色透视盒（`depthTest: false`，隔着中岛与货架也看得见）；提示② 的可缩放高亮面片（层 / 专辑格 / 槽位三档）+ 槽位编号面片（复用 `slots.js` 的 1..10 像素数字图集）。
- HUD：右侧竖排三个圆形技能按钮（冷却圈用 `conic-gradient` + `--ready`）+ 「技能 Tab」按钮；技能面板 overlay（等级、描述、加点、继续）。
- 输入：`1` / `2` / `3` 放技能、`Tab` 开关技能面板（`preventDefault`）；`src/main.js` 接线 `setPanel`（打开即暂停、释放鼠标锁定；关闭后重新请求锁定）。
- `src/game/flights.js` 的 `start()` 加 `arc` 参数（召唤飞行的弧线）；`src/game/actions.js` 暴露 `handAnchor`（召唤飞到同一个手牌位置）；`src/config.js` 加 `SKILLS` / `HIGHLIGHT`。
- 验收脚本：`tools/verify-m4.js`（空手 / 提示①② / 召唤 / 上限）、`verify-m4-panel.js`（技能点 / 面板 / 升级 / 暂停）、`verify-m4-num.js`（编号面片点阵探针）、`verify-m4-viewports.js`（多视口）、`verify-static.js`（静止帧像素差）。

**验证**

- 产物 `dist/record-store-rescue.html` 4.86 MB，自检通过（≤ 6 MB、无外链）。
- **空手不可用**：三个按钮都是 `skill off`；按 `1` → 提示「手上没有唱片，技能用不了」，不进冷却。捡起一张后三个按钮转为可用。
- **提示①**：地上同专辑 4 张（`[11,12,13,14]`）→ 4 个金色透视盒可见、按钮 `skill on`、副标题「5.5 秒」（1 级 = 显示 2.75 s + 3 s）、提示「提示①：地上有 4 张 #002 的唱片」；2.75 s 后盒子隐藏、按钮转 `skill cool`。
- **提示②**：1 级 → 高亮面片 `[10.15, 0.32]`（整层）、提示「提示②：#002-1 该去「层」」；粒度映射 1–3 层 / 4–6 专辑格 / 7–9 槽位；三档实测面片 `[10.15, 0.32]` 透明度 0.26、`[0.725, 0.32]` 0.36、`[0.145, 0.135]` 0.6 + 编号面片可见；9 级实放 → 提示「该去「槽位」」、冷却 11.5 秒。
- **编号面片真的画出来了**（点阵探针）：对一张 10 张专辑的 k = 0..9 逐张拾取 → 9 级提示② → 把编号面片按 24×16 网格采样、逐点 `gl.readPixels` 判米白，得到的点阵依次是 1 / 2 / 3 / 4 / 5 / 6 / 7 / 8 / 9 / 10 十个数字，UV 恰为 `[k/10, (k+1)/10]`；截图里也能直接看到数字。
- **召唤**：先把 11 号放进错误槽位 0（状态字节 3），再以 3 级召唤 → 手牌 1 → 4、该专辑状态 `[1,3,1,1,1]`（11 号仍在架上、没被召回）、取 3 张与预期一致、冷却 16.8 秒。
- **手牌上限**：装满 10 张后按 `3` → 提示「手牌已满 10 张，先摆上货架或按 G 丢弃」，手牌仍 10 张。
- **技能点**：摆满 5 个 5 张专辑 → 累计完成 5、可用技能点 1、架上整辑 5、已归位 25；取回一张 → 累计仍 5、点数仍 1、架上整辑 4；再放回 → 累计 5、整辑 5（不重复计点、不刷点）。
- **技能面板**：`Tab` 打开 → 「可用技能点 1 · 已完成专辑 5 个（再有 5 个得 1 点）」、「Lv 1 / 9」、描述含 2.75 秒 / 5.75 秒 / 16 秒、两个升级按钮可点；点「升级」→ 提示 2 级、点数 0、显示 3.5 秒、冷却 6.5 秒、面板刷新为「Lv 2 / 9」且按钮禁用；`Tab` 关闭。
- **面板开着即暂停**：按住 `W` 600 ms，位移 0。
- **多视口**（1920×1080 / 1024×768 / 860×640 / 640×480 / 560×800 / 393×852 / 360×640）：技能 9 级 + 三个技能都在冷却（副标题最长）+ 手牌 10 张 + 进度与提示取最长文案——技能按钮、冷却圈、技能面板按钮、进度条、手牌栏、提示、准星全部在视口内，互不压住，文字不被截断，技能面板不用滚动就装得下。
- **静止帧**：空手、物理沉降后连续 120 帧整幅缓冲哈希只有 1 个（帧间差异 0）；提示① + 提示② 高亮显示期间连续 60 帧同样 0 差异。
- 内置浏览器实开（`?debug=1&auto=1`）：fps 60、draw call 18–23、三角形 85,424–85,540、物理步 1.1–1.8 ms、启动 131–234 ms；控制台 0 条；网络只有文档本身。

**修掉的缺陷**

- **编号面片的 UV 逐帧漂走，屏幕上一个数字都看不到**——`setTarget` 每帧都被调用，UV 在**已经改过的值**上再除一次 10。改成以原始 UV 为基准并缓存当前 k，只在 k 变化时重写。点阵探针在修之前只读到金色。
- **编号面片被金色高亮面片和槽位影子盖住**——编号材质只用了 `alphaTest`（不透明），three.js 把不透明物体排在透明通道**之前**画，后面的高亮面片（`renderOrder` 20）与绿色影子直接盖在数字上。改成 `transparent: true` + `renderOrder` 21；像素探针从「只有金色」变成「米白 `f3e9d8` ×90」。
- **技能面板在 640×480 与 360×640 溢出卡片**（内容 508 > 可视 425、639 > 585），「继续」按钮被挤到卡片可视区之外，只能靠卡片内滚动才够得着。给窄视口（≤560px）与矮视口（≤620px 高）各补一套收紧规则，并给「继续」加 `position: sticky` 吸底兜底；复跑 7 档全部不用滚动。

**没做 / 留到后面**

- 技能面板目前是独立 overlay，M5 并入正式暂停面板；技能音效与动效留到 M6。
- 触屏上的技能按钮已可点，但触屏专项验收在 M7。
- 指针锁定模式下的技能键未复验（内置浏览器给不了指针锁定；技能走的是键盘边沿 + HUD 按钮，与指针锁定无关，但未在锁定态实测）。
- 未 commit、未建 gitee 远端。

## M3 货架与归位（2026-12-28，未发版）

**新增**

- 准星目标解析 `src/physics/pick.js` + `src/data/layout.js` 的 `rayShelf`：地上唱片（Rapier 射线）与架上槽位（射线 × 货架正面解析）取最近；唱片优先于货架、货架挡住后面的唱片、超出 3 m 无目标；`area` 区分槽位 / 标签条 / 展示牌 / 货架体，只有槽位可操作。
- 货架占用模型 `src/game/shelf.js`：槽位 s 的正确唱片就是唱片 s；`place` / `lift` / 整辑判定 / `stats{ok,bad,albums}`。
- 槽位显示 `src/gfx/slots.js`：3200 个槽位框（实例色 空 `c89b6d` / 正确 `4f9d4a` / 错误 `d9534a`）、3200 个槽位编号小面片（像素数字图集 1..10，放在唱片背后）、480 个「已整理」标记。
- 半透明唱片影子 `src/gfx/ghost.js`：绿 = 手上最上面一张的正确槽位，红 = 错误。
- `src/game/actions.js` 重写：摆放（对错都允许）、取回、按住连续摆放、手牌轮换（滚轮 / Q / E / 点手牌栏）、影子显示、模式锁定（地上唱片 → 拾取；空槽位 + 有牌 → 摆放；已占用槽位 → 取回）。
- HUD 顶部进度条 `#progress`（已归位 n / 3200 + 进度条 + 错放标红）；`src/game/hand.js` 加 `rotate`；`src/gfx/records.js` 加 `poseOf` / `isHidden`。
- 校验与验收脚本：`tools/check-slots.mjs`（槽位解析全量校验）、`tools/verify-m3.js` / `verify-m3-probe.js` / `verify-m3-viewports.js` / `verify-m3-bad.js`（内置浏览器验收）。

**验证**

- `node tools/check-slots.mjs`：3200 个槽位 × 正面 + 斜侧两条射线全部解析到自己的槽位；480 条标签条、960 块展示牌、32 处货架体全部判为非槽位；超出 3 m 无目标、唱片优先于货架、货架挡住后面的唱片；槽位总数 3200（10 张专辑 1600 + 5 张专辑 1600）；8 个货架面都能解析。退出码 0。
- 产物 `dist/record-store-rescue.html` 4.85 MB，自检通过（≤ 6 MB、无外链）。
- **影子**：空手对空槽位无影子；捡起后对正确槽位绿 `4f9d4a`、对错误槽位红 `d9534a`；对标签条无动作。
- **放入正确槽位**：状态字节 2、位姿与槽位位姿差 0、离开物理世界、进度「已归位 1 / 3200」。
- **错放**：状态字节 3、`bad=1`、HUD 显示「错放 1」、槽位框实例色变 `d9534a`、进度不变；取回后框恢复 `c89b6d`、`bad=0`、「错放」隐藏。
- **取回**：对已占用槽位按一下（放对的、错放的都算）回到手牌栈顶，槽位框恢复、计数回退。
- **按住连续摆放**：横扫 4 个空槽位依次摆入；回头扫过已占用槽位不会捡回来；松手后模式清空。`record` 模式与 `slot` 模式互不串扰。
- **record 模式不摆放**：按住（模式 `record`）把准星移到空槽位停 800 ms（≈6 拍），手牌 2 张不变、槽位仍空、`ok` / `bad` 不变、模式保持 `record`；松手后模式清空。
- **整辑「已整理」标记**：5 张专辑逐张「精确捡 → 绿影子 → 放进自己的槽位」，`ok` 1→5；随后 `albums=1`、`albumDone=1`、480 个标记里只有这 1 个缩放为 (1,1,1)、进度「已归位 5 / 3200」；取回一张后 `albums=0`、标记缩放归 0、`ok=4`。
- **标记真的画出来了**（像素探针）：把标记的世界坐标投影到屏幕，在该处读 15×15 像素块，得到抹茶绿 `7a9b6a` ×159 + 米白 `f3e9d8` ×66（标记的两种颜色）；隔壁未整理格子的同一位置只有木纹色（`b28050` 等）。
- **多视口**（1920×1080 / 1024×768 / 860×640 / 640×480 / 560×800 / 393×852 / 360×640）：手上装满 10 张、进度与错放都取最大位数、提示取最长一条——进度条 / 手牌栏 / 提示 / 准星全部在视口内，10 格手牌栈与丢弃按钮都在手牌栏内，计数文字不被截断，提示不压手牌栏，进度条不压手牌栏，准星居中。
- 内置浏览器实开（`?debug=1&auto=1`）：fps 60、draw call 18–20、三角形 85,424–85,436、物理步 1.4–1.8 ms、启动 130–148 ms；控制台 0 条；网络只有文档本身。

**修掉的缺陷**

- 对已占用槽位按下时没有取回——模式判定漏了「占用槽位 = 取回」，改成 `shelf.isEmpty(t.slot) ? (top >= 0 ? 'slot' : null) : 'record'`。
- 滚轮监听挂在画布上，鼠标停在手牌栏 / 进度条上时不生效——改挂 `window`。
- **「已整理」标记被标签条板埋住，屏幕上根本看不见**——`SLOTVIEW.markD = 0.002` 落在标签条板的深度区间 `[recGap − fasciaT, recGap]` = `[-0.002, 0.018]` 内部，比板子正面靠后 16 mm。实例矩阵缩放与逻辑计数都是对的，只查这两样查不出来；改成 `SHELF.recGap + 0.0015` 后用像素探针确认（见上）。教训记在 `docs/ARCHITECTURE.md` §6。

**没做 / 留到后面**

- 手牌栈顶的专辑名 / 作者 / 类型 HUD 文案（PRD §10 界面要求）——记到 M7 卡。
- 整辑完成 / 取消时的音效与动效——M6。
- 指针锁定模式下的按住连续摆放未复验（内置浏览器给不了指针锁定；用未锁定分支 + 合成鼠标事件覆盖了同一套动作逻辑）。
- 存档、计时、暂停面板（M5）；触屏（M7）；装饰与绿植、sculta 道具（M8）。
- 未 commit、未建 gitee 远端。

## M2 物理与拾取（2026-12-28，未发版）

**新增**

- 离线地震模拟 `tools/quake-sim.mjs`：3200 张脱落 → 沉降 → 8 轮推离松弛 → 内联布局 `src/data/quake-layout.js`（base64 116.7 KB）；OBB 穿插工具 `tools/lib/obb.mjs`。
- 运行时物理 `src/physics/world.js`：载入布局、3200 个冻结刚体、局部解冻 / 落定重冻、准星射线；静态碰撞盒 `src/physics/statics.js` 与离线共用。
- 手牌与动作：`src/game/{state,hand,flights,actions}.js`——手牌栈（最多 10 张、栈顶为当前）、拾取飞行插值、按住连续拾取 + 模式锁定、丢弃键（G / HUD 按钮，从栈顶往下）。
- 输入与 HUD：G 键、未锁定时 6 px 拖动阈值、失焦清键；手牌栏（当前卡特写 + 10 格栈 + 计数 + 丢弃按钮）与短提示。
- 复核工具 `tools/check-poses.mjs`（位姿快照的穿插 / 越界）+ `tools/serve.mjs` 的 `POST /__dump` 导出端点。

**验证**

- 离线模拟：沉降 140 步 2.3 s（16.8 ms/步）；最终唱片之间 >5 mm 6 张（0.19%）、>1 mm 228 张、最深 5.9 mm；与地板 / 墙 / 货架 >5 mm 0 张；越界 0、落进货架体内 0；堆顶 0.216 m；3200/3200 离开原槽位 0.3 m 以上；两次运行布局 id 一致（`q1-f79ffd67`）。
- `node tools/check-poses.mjs tools/out/quake.bin --strict`：复现同一组数字（>5 mm 0.19%，最深 5.9 mm），退出码 0。
- 产物 `dist/record-store-rescue.html` 4.83 MB，自检通过（≤ 6 MB、无外链）。
- 内置浏览器实开（`?debug=1&auto=1`）：fps 60、draw call 15、三角形 52,464、启动 133–140 ms、物理步 1.1–1.8 ms；控制台 0 条；网络只有文档本身（外加验收用的 `/__dump`）。
- **幽灵验收**：沿货架前沿穿过唱片堆走 9.47 m（路径 0.25 m 内有 90 张唱片、最近 6 mm），3200 张位姿变化 0（位置与四元数逐张比对），物理步进 0 次。
- **按住连续拾取**：按住 + 横移穿过唱片堆，手牌 0 → 10，模式全程保持（准星下没唱片的那几拍不中断），满 10 张不再增长；松手后模式清空、不再拾取。
- **满手提示**：手牌 10 张时再对准唱片按下，提示「手牌已满 10 张，先摆上货架或按 G 丢弃」，手牌仍为 10。
- **丢弃**：G 丢栈顶一张（10 → 9，HUD 当前张换成下一张），按住 G 1.4 s 丢空（→ 0），空手机再按 G 无异常；丢下的唱片落定后全部重新冻结，最低中心 0.0054 m、越界 0。
- **局部塌落**：抽走压在最底下的一张（上方 6 张），解冻 24 张，上方最多下落 9.4 mm，0.4 s 内落定重冻。
- **运行期穿插复核**：捡满 10 张再全部丢下、落定后导出 3200 张位姿，`check-poses` 得 >5 mm 仍为 6 张（0.19%）、最深 5.9 mm（与初始布局同一张），>1 mm 从 228 涨到 234。
- **静止 120 帧**：连续 121 帧读回画布像素，帧间差异像素 0。
- **多视口**：手牌栏（满 10 张 + 长提示）在 1920 / 1024 / 860 / 640 / 560 / 393 / 360 七档都在视口内、无子元素越界、计数文字不被截断、提示不压手牌栏、准星居中。

**修掉的缺陷**

- 按住期间某一拍准星下没唱片就把模式清空，导致横扫时断断续续——改成「按下瞬间锁定模式，没目标的那一拍跳过，模式保持到松手」。

**没做 / 留到后面**

- 指针锁定模式下的按住连续拾取未复验（内置浏览器给不了指针锁定；用未锁定分支 + 合成鼠标事件覆盖了同一套动作逻辑）。
- 槽位解析求交、绿 / 红影子、摆放（M3）；存档、计时、暂停面板（M5）；触屏（M7）；装饰与绿植、sculta 道具（M8）。
- 未 commit、未建 gitee 远端。

## M1 骨架、场景与行走（2026-12-28，未发版）

**新增**

- 工程骨架：npm 依赖（three 0.187.0 / Rapier 0.21.0 / esbuild 0.28.2）、esbuild 单文件构建与产物自检、本地静态服务。
- 数据层：480 专辑目录（160×10 + 320×5）、8 个货架面 480 格 3200 槽位、射线解析与碰撞体；两个校验脚本。
- 像素封面：32×32、18 种母题、专辑级限定调色板、像素字体、2048² 图集。
- 场景：24 × 16 m 矩形店、四面墙架 + 两个双面中岛、480 条专辑标签、320 块封面展示牌、3200 张唱片、卡通着色与描边。
- 玩法骨架：第一人称行走（3.0 m/s，Shift 5.5 m/s）、解析碰撞、键鼠输入与鼠标锁定、准星、开始 / 暂停面板。

**验证**

- `node tools/check-layout.mjs`：全部通过（19200 条槽位射线、480 条标签、480 块展示牌区域、碰撞体）。
- `node tools/check-covers.mjs`：3200/3200 像素 hash 唯一；同专辑 10400 对最少差异 59 像素；480/480 调色板互异；编号条对比度最小 11.77。
- `node tools/build.mjs`：产物 `dist/record-store-rescue.html` 0.57 MB，自检通过（≤ 6 MB、无外链）。
- 内置浏览器实开（`?debug=1&auto=1`）：fps 60、draw call 15–17、三角形 52,464、启动约 110 ms；控制台 0 条；网络请求只有文档本身。
- 行走 2.99 m/s、冲刺 5.52 m/s；后墙 / 前墙 / 左墙 / 右墙货架、两个中岛、墙角都按预期拦住。
- 开始面板在 1920×1080 / 1024×640 / 860×640 / 640×800 / 393×850 下都在视口内、无子元素溢出；准星在各档都居中。

**修掉的缺陷**

- 封面图集 UV 上下颠倒（`DataTexture` 不翻转）——后墙上层唱片采样到图集未用的墨色格子；改为建贴图前翻行。
- 展示牌（封面 + 大标签）整体下移约 4 cm，被下一层标签条挡住——`displayRects` 的 v 改成竖直居中。
- `#` 字形在 3×5 网格里读起来像 H——改成 5 列宽；封面编号条只放 3 位数字，标签保留 `#`。

**没做 / 留到后面**

- 槽位编号小面片（M3）；震后布局与物理（M2）；装饰与绿植（M8）；sculta 道具（M8）。
- 未 commit、未建 gitee 远端。
