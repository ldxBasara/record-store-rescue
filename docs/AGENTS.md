# 震后唱片店 Record Rescue · 子项目手册

## 1. 项目边界

- 本目录只承载「震后唱片店 Record Rescue」，不做跨子项目搜索替换或重构。
- 文档统一放 `docs/`，任何 `docs/*.md` 变更必须同步到面板。
- 面板 API 默认走远端 `http://100.66.1.6:8788`。2026-12-25 实测远端不通（代理下 502、直连超时），兜底 `http://10.168.1.4:8788` 是同一块面板；2026-12-28 复测远端已通（71 个项目）；2026-12-29 上午复测远端不通（代理下 502、直连超时），那一轮走兜底 `10.168.1.4:8788`；2026-12-29 傍晚（v0.8.0 文档同步）复测**远端已通（71 个项目）**，本轮走远端 `100.66.1.6:8788`；**2026-12-30（v0.9.0 拆卡 + 文档同步）远端超时，本轮走兜底 `10.168.1.4:8788`**。每轮先探再写，登记时如实写明用了哪条，不静默切换。写操作带 `X-PB-Actor: panel-agent`。
- 探测面板通不通要用 `/api/projects` 之类的 API 端点：**兜底机的 `/health` 返回的是前端 `index.html`（200 但不是 JSON）**，拿它判断会误以为面板坏了。
- 硬约束：three.js + Rapier 真实刚体、**单个 HTML 文件**、界面文案全中文、唱片数 ≥ 3000（实际 3200）。

## 2. 产品与工程约束（动手前必读）

- **唯一归位 + 放错允许**：每张唱片只有一个正确槽位（专辑编号 + 序号），但**放错也允许**——错放会占位、槽位框变红、不计进度、可手动取回、不可召唤。屏幕中心有白色圆点准星，准星所指槽位显示**半透明唱片影子**（绿 = 正确，红 = 错误）。改规则前先看 `docs/PRD.md` §3。
- **手牌栈**：手上最多 10 张，**最上面一张**是当前操作对象；满 10 张不能再拿、再召唤。**架子上的唱片（含错放的）无法被召唤**，只能手动去拿。
- **按住连续作业**：按住左键 / 屏幕每 0.12 s 执行一次——准星下有唱片就持续捡到 10 张，准星对空槽位就把手里依次摆上去；**按下瞬间锁定拾取或摆放模式**（防止把刚摆好的又捡起来）；G / HUD 按钮从栈顶往下依次丢弃。**触屏是例外（2026-12-29 修）**：按下不作业——拖动（> 6 px）这次触摸只转视角、从头到尾不拿不放；按住不动满 0.35 s 才进入连续作业；在那之前松手算轻点（执行一次）。改操作前先看 `docs/PRD.md` §3.4 / §3.5。
- **组合规模**：每个专辑 5 张或 10 张两种，共 480 个专辑（160×10 + 320×5）= 3200 张。
- **真实刚体 + 冻结 / 局部解冻**：改物理前先看 `docs/PLAN.md` §5.4 与 §7 风险 1、2（含实测数据）。
- 玩家**第一人称在店里行走**，镜头就是玩家视角（站立眼高 1.6 m，**按住下蹲 0.9 m**，v0.8.0）；**幽灵形态**：走路不碰唱片堆，物理零开销。自动运镜只有两处：**演示模式**（v0.9.1：固定高 1.6 m、视线看目标槽位点）与**通关庆祝**（v0.9.1 追评：绕店一圈 → 舞台机位 → 收起木板回玩家）；**幽灵打工不抢镜头**（v0.9.2 起，镜头一直留在玩家身上，玩家照常走动 / 拾取 / 摆放 / 用技能）。
- **技能与等级（v0.8.0）**：四个技能各自升级（提示① / 提示② 各 10 级、召唤 9 级、幽灵 10 级），技能点来自**玩家等级**（每级 1 点，经验 = 累计完成专辑数）；幽灵归位的唱片照常计经验。改技能前先看 `docs/PRD.md` §7 与 `src/game/skills.js`。
- **存档三槽（v0.8.0）**：键 `rsr-save-v1-slot1..3` + `rsr-save-slot`（最近使用）；自动存档写进最近使用的槽位；旧单键存档启动时迁到槽位 1；**重新开始 / 换一批不再清存档**，存档只在槽位行上单独删。改存档前先看 `docs/PRD.md` §9 与 `src/game/save.js`。
- **演示模式要密码（v0.8.0）**：入口在暂停菜单「设置」，密码 `8888`（`DEMO.password`）；密码门用 `span` + 小键盘，**不用 `<input>`**（不呼起手机键盘）；「停止演示」不需要密码。
- **难度与开场动画（v0.9.0）**：四档难度（地震 / 大风 / 狂风 / 龙卷风）**只改散落范围（用哪套离线布局）与开场动画**，玩法数值一个都不改；每档 1 套布局、地震保留 2 套，「换一批」只在地震下可用；1 号唱片位置未知只在龙卷风。开新局 / 重新开始 / 换一批都播开场动画（点画面或空格可跳过，0.4 s 守卫），**读档不播**；演出期间放不出技能、开不了演示、不计时、不存档。改之前先看 `docs/PRD.md` §14 与 `src/game/intro.js` / `src/gfx/door-swing.js`。
- **幽灵打工（v0.9.1 追评 + v0.9.2）**：**串行**一张一张归位（1.35 s/张 + 0.28 s 间隔）；挑片优先级 = **手里的 → 补齐玩家已摆上一部分的专辑（按专辑序）→ 余下随机**；小幽灵**贴在正在飞的唱片上方 0.28 m**（`spirit.snapTo`，不是 lerp）、**面朝货架**（`spirit.setFacingYaw(atan2(-face.n[0], -face.n[2]))`），那张唱片套**蓝色边框** `#4da3ff`；**v0.9.2：放技能当场把挑中的手牌从手牌栈拿走（手牌立刻清空）、不抢镜头（`ghostView` 已删）、玩家照常行动**。改前看 `src/game/skills.js` 的 `castGhost` / `launchGhost` / `flushGhost` / `update`。
- **通关庆祝与结算（v0.9.1 追评）**：3200 张全归位且无唱片在飞 → 自动庆祝（绕店一圈 → 舞台机位 + 小幽灵礼花筒 + 表情轮换 → 木板结算逐行刻字）。庆祝期间 HUD 收起、玩家/技能/计时全停、Esc 不暂停、锁定回调忽略；`finale.done` 防止重触发（重开/读档时 reset）。数据行在 `main.js` 的 `settleRows()`，技能次数在 `skills.uses`、动作次数在 `actions.counts`、错放在 `shelf.stats.wrongRecords/badPlaces`（都不进存档）。
- **暂停面板 tab 化（v0.9.1 追评）**：四个 tab（技能 / 存档 / 设置 / 操作说明），默认「技能」；PC 端不显示左侧菜单（`body:not(.touch) #hudBtns`），右上角暂停按钮常显；触屏顶部一行有「技能」按钮直开技能 tab。**写验收脚本要注意：`#pRestart` 在「存档」tab 里、`#restartBtn` 在 `#hudBtns` 里（PC 隐藏）。**
- **幽灵外观（v0.9.1 追评）**：白色白布幽灵：圆头布裙（`LatheGeometry`）+ 波浪下摆 + 两只小球手 + 顶点色脸（idle / happy / wow / wink，**并进身体同一块网格，1 次 draw call**）+ 礼花筒 `popper`（仅庆祝时可见）。改造型看 `src/gfx/spirit.js`；不要把它改回独立贴图 plane（会让最坏 draw call 到 31）。
- **美术方向**：整体卡通（toon 着色 + 房间与道具描边，唱片不描边）、封面 32×32 像素风（最近邻放大）、室内装潢偏向日式碟片店、必须有装饰与绿植（13 类装饰、22 盆绿植，摆在空旷合理处）。改美术前先看 `docs/PRD.md` §4.1 / §5.4 / §5.5 与 `docs/PLAN.md` §5.1 / §5.2。
- **空间**：店 24 × 16 m，8 个货架面（四面墙架 + 两个双面中岛）合计 **480 个专辑格、3200 个槽位**（5 张专辑的格子下排放封面展示牌）。改布局前先看 `docs/PRD.md` §5 与 `src/config.js` 的 `FACES_DEF`。
- 封面图集、标签图集、震后布局都是内联或运行时生成，产物不得有外部请求。
- 所有数值（尺寸、时长、等级表、画质档）进 `src/config.js`，不散落在逻辑代码里。
- 界面文案全中文；`key` / `data-*` / CSS 类名等契约标识符不改。
- UI 必须在 1920 / 1024 / 860 / 393 四档自检，内容不得超出容器边界。

## 3. 面板 ID 速查

- 项目：`010b5bc6-1abe-407e-9025-27a8065c9f1d`（震后唱片店 Record Rescue）
- 规划 / 开发卡版本：`v0.2.0` → `2b71947d-cb53-46ae-837a-088a1717ee43`（M1–M5、M8–M9 卡）；`v0.3.0` → `bf760990-7aa7-4cef-9fee-6ddddfd8fd78`（2026-12-28 的 6 条需求）；`v0.4.0` → `4db0a15a-b0db-4623-9098-794457f63acb`（M6 演示模式）；`v0.5.0` → `a06c8a25-2147-4983-bf45-90321291da63`（M7 触屏与画质档）；`v0.6.0` → `4376eb1e-a4ff-4172-9b11-f44f75dbd250`（M8 装饰与观感）；`v0.7.0` → `0654e00f-2388-48fc-a5b6-d9f9da1db1b3`（M9 打磨与量化验收）；`v0.7.1` → `79ebc7a2-91c5-41ab-9ccb-d6c0d7994096`（触屏「按下不作业」修复，**当前 pin**）；`v0.8.0` → `c531609b-6f2f-4ae5-b3ca-be9970da5ea1`（2026-12-29 的 9 条需求，`isCurrent=0`，**未发版**——发版后再把 pin 从 v0.7.1 挪过来）；`v0.9.0` → `5c26ac9f-97dd-45da-b7f5-d745fe3bd3e7`（2026-12-29 晚的难度选择 + 开场动画，**2026-12-30 已发版，pin 已挪到这一版**）；`v0.9.1` → `5207feef-4f06-4e03-a810-b7a8b7cc334e`（**2026-12-30 已发版，当前 pin**；技能改名 / 光柱边框 / 追评三批 14 张卡都挂在这一版）；`v0.9.2` → `4722edd2-30d2-419d-9c7b-127305d25db4`（**2026-12-30 16:07 已发版，当前 pin**；那批 3 条挂这一版：父卡 `44cda97a-d656-4537-b1fd-a9d835ee9051` + ① `538f7d32-75f2-4d4e-a8cf-4a240206d290` ② `fcb0da6f-e1f4-462d-bc0a-5545cb3724f3` ③ `c29eef95-8628-4c81-83be-3f9d98a3c08e`）；`v0.9.3` → `63eb5e6a-22eb-47a3-843f-a46412b9a37c`（发版后新建，`isCurrent=0`，后续新卡挂这一版）。**新卡不能建在 current 版本上**（400 `VERSION_IS_CURRENT`）——要挂卡先 `POST /api/projects/:id/versions` 建下一个版本（`isCurrent=0`），发版后再把 pin 挪过去
- 自动版本：`v0.1.0` → `87f24981-d7a4-4602-853d-e669264879d2`（面板默认 current，勿直接建卡）
- 主卡：`95db255e-9e46-43e4-bec9-f7a2695e21b4`（下挂 M1–M9 九个里程碑子卡片 + 触屏修复卡，共 10 个，全部完成）；M7 卡 `e07b178f-b198-423f-acee-a4bad62d76bc`、M8 卡 `197e7b2a-0b8c-499c-bfd1-7d5a8e3463d3`、M9 卡 `73b4db99-7273-474d-bc33-6866759b6803`、触屏修复卡 `a88fa9a0-f888-4de3-ba0b-9d7c667bd743`（已完成）
- v0.3.0 父卡：`ca9542cd-bf9e-4bc0-95d2-762704036076`；子卡：丢弃力度 `a3e5c308-0a7d-4da1-aced-6bf0cd82a032`、鼠标锁定 `4d55fbaa-1bac-4800-9761-28fe0d3459b2`、唱片背面 `40bc117b-a3ef-4bdb-a0d9-85d1599dd647`、柜台 + 唱片机 `3ee07af0-6003-4b65-bfd8-8e842ffeb5e9`、插碟旋律 `7e40fb9e-d9a7-4d56-bdda-a2b7b32a0a77`、玻璃门街景 `27eb1d8e-318f-4ca6-8fce-bec6c405c544`
- v0.8.0 父卡：`80a0363b-3f2a-43cf-ad16-a68c1fc94d8a`（新增需求批次 2026-12-29，9 条）；子卡：① 提示时长 `693183dd-ae27-4e34-90ef-8e63b2533632`、② 提示拆两个升级 `aa70ebee-7fe6-418e-8c5e-73635fed1403`、③ 下蹲 `46b9ca6e-1c4c-4834-b156-f7afe309867f`、④ 幽灵技能 `f33cf628-22e6-47dd-b667-2e07f31629ef`、⑤ 隐藏演示模式 + 密码 `93bfcf5c-d9d4-4ae2-a811-b1869aac7e44`、⑥ 经验与等级 `cec0da2d-e68a-49a9-b809-2bd2824e3284`、⑦ 多存档槽位 `2d3e4490-efa1-4d12-bfab-404060899f74`、⑧ 暂停菜单重排 `c178b1db-ad69-435f-9d62-29fe0577644c`、⑨ 去掉两块文字标签 `495d9a8d-e87b-4335-9dc4-80198dd76f6c`。**这 10 张卡 2026-12-29 已移到「已完成」列**（父卡 `childDone 9/9`，每张卡描述里追加了「验收」段）；主卡 `95db255e` 仍在「待办」（它的 10 个子卡都已完成，没动它）
- v0.9.0 父卡：`de94f12b-6132-4f1d-841a-db5879549178`（新增需求批次 2026-12-29 晚：难度选择 + 开场动画）；子卡：① 难度选择 `1e0151a2-3d1f-465d-8f48-0c77c73a0bd0`、② 开场动画 `76aca9ca-15eb-4606-b8d8-6610fa22286c`、③ 浏览器实开验收与缺陷修复 `7111aa97-16a3-426a-9122-b3596574d149`。**这 4 张卡 2026-12-30 已移到「已完成」列**（父卡 `childDone 3/3`）；v0.9.0 的 pin 要等发版后再从 v0.7.1 挪过来
- v0.9.1 父卡：`844516b6-aa1e-4aec-be03-893510d2bbc4`（新增需求批次 2026-12-30 午）；子卡：① 技能改名 `4a4b4c3d-f857-4252-962d-eeb61fb3856c`、② 幽灵打工镜头 `6b5aacf9-acda-4537-a18e-e03b2832e56d`、③ 演示镜头收敛 `6aacb13b-6494-4329-86e9-0cf24a0f3d57`。**这 4 张卡 2026-12-30 已移到「已完成」列**（父卡 `childDone 3/3`）；v0.9.1 的 pin 要等发版后再从 v0.9.0 挪过来
- v0.9.1 追加父卡：`3d516251-cc63-4792-b0a6-45db712e1d03`（新增需求批次 2026-12-30 晚）；子卡：① 光柱 `9e55aad9-c924-4363-bfb9-424c13c288ee`、② 边框 `302341da-c6b8-477f-b5e2-cd9d7bc9f409`、③ 重新开始回主菜单 `97ab52ed-5670-4653-9a67-b573f77933f4`。**这 4 张卡 2026-12-30 已移到「已完成」列**（父卡 `childDone 3/3`）
- v0.9.1 追评父卡：`74d6fa8d-2583-4916-bf25-9bed6bb3ae51`（新增需求批次 2026-12-30 下午，10 条）；子卡：① 幽灵动画/跟唱片/蓝框/优先级 `739b82c2-01fb-43de-85a0-c6df0fda4ee2`、② 幽灵建模 + 监工审核 `44d15bf9-9dbc-4300-a5e3-a4712747b7e2`、③ 暂停 tab / 侧边技能 / PC 布局 `38272e63-31d9-461f-b6c6-d25e52677f9b`、④ 唱片边框 + 升级光环 `4fe7f843-c7fe-41eb-b7cc-a35523a6be40`、⑤ 通关庆祝 + 结算 `9fc8054d-5803-4612-9686-8be744f61311`。**这 6 张卡已移到「已完成」列**（父卡 `childDone 5/5`）
- 待办：`3b515504-348e-4296-95c4-27a1a7bd3f32`
- 进行中：`d3866fa0-639b-453c-aa71-8f887f881d9e`
- 已完成：`78211ed5-1cd7-481f-809d-fba7f799040c`
- 再次打开：`06f63c59-aa38-48be-9051-0249dce9567f`
- 全局标签：需求 `f503813d-0d00-4aa3-b355-c1f2e3f14aa0`；文档 `f6abc287-4d68-4d7f-a60f-e0bd074656b8`；前端 `ba4deea5-998c-4d64-bb09-f85e6231e1c2`；另有全局的 性能 / 画面 / 功能 三个标签，完整 id 用 `GET /api/labels?projectId=<项目>` 查
- 文档：PRD `5007e418-85fb-4651-bc49-5fdab38def0c`；PLAN `60415d17-7544-423c-8f2f-c0e0d79f7065`；ARCHITECTURE `b1d3d805-76f3-4f79-a5a7-3d28b435f73d`；CHANGELOG `83c523b3-3609-4130-bff2-8279c0241dad`；本手册 `be805b80-6c6f-4e2a-afab-94b7d1fb3004`（2026-12-30 起标题带 **v0.9.0**，内容与本地 `docs/*.md` 逐字一致，回读核对过）
- gitee 远端（`origin`）：`git@gitee.com:dongxu_liu/record-store-rescue.git`（**2026-12-30 新建，同日改为公开**；分支 `master`，tag `v0.9.0`、`v0.9.1`、`v0.9.2`；建仓走 gitee API + 钥匙串 `repo-manager` token，推代码走 SSH）；GitHub 远端（`github`）：`git@github.com:ldxBasara/record-store-rescue.git`（**公开仓，2026-12-30 新建**；`gh` 登录账号 `ldxBasara`，SSH key 已绑定；分支 `master`，tag `v0.9.0`、`v0.9.1`、`v0.9.2`；推送 `git push github master` + `git push github --tags`）；许可证 **MIT**（`LICENSE`）
- 线上部署：`https://record-store-rescue.space.mcode.cn`（节点 `478909154521259`，2026-12-29 首次发布、同日就地更新过一次，**2026-12-30 就地更新为 v0.9.0，同日 15:18 又就地更新为 v0.9.1、16:07 又更新为 v0.9.2**；托管平台会注入一条 page-view 统计请求与水印 `data:` 图，本地产物本身 0 外部请求）

## 4. 文档同步

新建或修改 `docs/*.md` 后，按面板文档列表匹配标题：不存在则 `POST /api/projects/:id/documents`，存在则 `PATCH /api/documents/:id`。标题带当前版本号。

## 5. 当前状态（2026-12-29）

- 规划轮完成：`docs/PRD.md`（玩法与规则）+ `docs/PLAN.md`（工程规划）已定稿并同步面板；面板项目、主卡、里程碑子卡片已建。
- **v2 修订（2026-12-25，用户提出）**：店不能是圆的 → 矩形店；货架在四周和中间都有 → 四面墙架 + 中央双面中岛；玩家可以在店里来回行走 → 第一人称；行走时幽灵形态不碰唱片堆 → 走动时物理世界全冻结。
- **v3 修订（2026-12-25，用户提出）**：空间再大一些 → 24×16 m；要有装饰元素与绿植（空旷且合理的位置）；唱片封面改像素风（32×32 逻辑像素 + 最近邻放大）；整体卡通风格（toon 着色 + 描边）；室内装潢偏向日式碟片店。规划稿与面板卡片已同步。
- **v4 修订（2026-12-28，用户提出）**：屏幕中心白色圆点准星；准星所指槽位显示绿 / 红半透明唱片影子；**放错也允许**（占位、标红、不计进度、可取回）；手牌最多 10 张、最上面一张为当前；**架子上的唱片无法被召唤**；每个组合 5 张或 10 张（480 专辑 = 160×10 + 320×5）。规划稿与面板卡片已同步。
- **v5 修订（2026-12-28，用户提出）**：按住左键 / 屏幕持续捡起直到手上 10 张；准星对空槽位时按住把手里的依次摆上去；新增丢弃键，从上往下依次丢弃。规划稿与面板卡片已同步。
- **M1 骨架、场景与行走已完成（2026-12-28）**：产物 `dist/record-store-rescue.html`（0.57 MB，Rapier 尚未进包）。验收数据与修掉的缺陷见 `docs/CHANGELOG.md`，实现现状与偏离见 `docs/ARCHITECTURE.md`。
- **M2 物理与拾取已完成（2026-12-28）**：离线震后布局内联（>5 mm 穿插 0.19%）、Rapier 冻结 / 局部解冻、准星射线、手牌栈、按住连续拾取 + 模式锁定、丢弃键、手牌栏。验收数据见 `docs/CHANGELOG.md` 的 M2 段，实现见 `docs/ARCHITECTURE.md` §7。
- **M3 货架与归位已完成（2026-12-28）**：槽位解析求交（`tools/check-slots.mjs` 全量通过）、货架占用模型、绿 / 红影子、放入（对错都允许）/ 取回 / 按住连续摆放、手牌轮换、槽位框着色 + 槽位编号 + 「已整理」标记、顶部进度条。产物 4.85 MB。验收数据见 `docs/CHANGELOG.md` 的 M3 段，实现见 `docs/ARCHITECTURE.md` §8。
- **M4 技能系统已完成（2026-12-28）**：提示①（地上同专辑金色透视）、提示②（栈顶那张的原位指引，1–3 层 / 4–6 专辑格 / 7–9 槽位 + 编号）、召唤（只召地上、受手牌上限）、技能点与升级面板（`Tab` 打开即暂停）、右侧技能按钮与冷却圈。产物 4.86 MB。验收数据见 `docs/CHANGELOG.md` 的 M4 段，实现见 `docs/ARCHITECTURE.md` §9。
- **M5 存档与暂停已完成（2026-12-28）**：localStorage 存档（自动 30 秒 / 归位后 2 秒 / 页面隐藏 + 手动）、读档 / 重新开始 / 换一批（第二套预置布局 `q2-8744004f`）、计时（只在暂停面板显示）、暂停面板（技能升级并入，存档操作与操作说明）、HUD 常驻 暂停 / 保存 / 重开。产物 4.99 MB。验收数据见 `docs/CHANGELOG.md` 的 M5 段，实现见 `docs/ARCHITECTURE.md` §10。
- **v0.3.0 新增需求批次已完成（2026-12-28）**：用户提的 6 条——丢弃远近随镜头仰角、PC 端鼠标锁定、唱片背面有内容、柜台 + 唱片机（播放 / 暂停 / 上一曲 / 下一曲）、插碟播放真实旋律（确定性程序化作曲，不是噪音）、玻璃门 + 门外街景（走不出去）。产物 5.02 MB；离线断言 `check-backs` / `check-music` 与内置浏览器验收 `verify-v030-*` 全过。验收数据见 `docs/CHANGELOG.md` 的 v0.3.0 段，实现见 `docs/ARCHITECTURE.md` §11。
- **M6 演示模式已完成（2026-12-28）**：`V` 开 / 关、`B` 切 1× / 4× / 16×；地上未归位的唱片逐张飞回正确槽位，错放占位的先弹开；随时停止（当前这张立刻落位）；演示期间禁用拾取与技能、不计时、玩家可走动；跑完自动停；演示只动地上的唱片、不给技能点。验收数据见 `docs/CHANGELOG.md` 的 M6 段，实现见 `docs/ARCHITECTURE.md` §12。
- **M7 触屏与画质档已完成（2026-12-28）**：左下虚拟摇杆（推到外圈加速）、画布上 touch 作业（按下即作业、超过 6 px 转视角并取消作业、只认第一根手指）、右上角暂停按钮、按住丢弃按钮连续丢、手牌栈顶详情行（M3 遗留）、画质三档（暂停面板里切、存 `localStorage`、不属于存档）；触屏下常驻按钮改成顶部一行、窄屏把唱片机控制条挪到顶部。验收数据见 `docs/CHANGELOG.md` 的 M7 段，实现见 `docs/ARCHITECTURE.md` §13。
- **M8 装饰与观感已完成（2026-12-28）**：22 盆绿植（大型 8 / 中小 8 / 吊篮 6）+ 13 类装饰（暖帘、提灯、招财猫、试听台、收银台、榻榻米休息角、黑板 POP、像素海报、纸箱、梯子、和纸吊灯、吊扇、购物篮）；花盆 / 提灯 / 灯罩 / 纸灯笼 / 招财猫走 sculta（转成内联几何），叶片是程序化几何；整批装饰压成 2 个网格，描边并进房间的 `room-outline`；63 个装饰碰撞体进 `layout.colliders`。产物 5.18 MB。验收数据见 `docs/CHANGELOG.md` 的 M8 段，实现见 `docs/ARCHITECTURE.md` §14。
- **M9 打磨与量化验收已完成（2026-12-28）**：性能 / 闪烁 / 穿插 / 按住连续作业 / 触屏 / 离线可玩逐项量化验收，新增八个 `tools/verify-m9-*.js` 脚本；修掉丢弃按钮松手处理的一个缺陷；PRD §12 的逐项验收表落在 `docs/PRD.md` §12.1。产物仍是 5.18 MB。验收数据见 `docs/CHANGELOG.md` 的 M9 段，实现与取证限制见 `docs/ARCHITECTURE.md` §15。
- 下一步：v0.8.0 / v0.9.0 已于 2026-12-30 发版；**v0.9.1（三批 14 张卡）于 2026-12-30 15:18 发版上线**（commit `10d23cb`、tag `v0.9.1`）；**v0.9.2（3 张卡）于 2026-12-30 16:07 发版上线**（commit `395a2ac` + docs、tag `v0.9.2`、线上节点 `478909154521259` 就地更新，面板 pin 已挪到 v0.9.2；gitee 已改公开，另建 GitHub 公开仓 `ldxBasara/record-store-rescue`）；后续新需求挂 `v0.9.3`（已建，`isCurrent=0`）。
- 未做：无（gitee 远端、commit、tag、线上更新都已完成）。仓库分支 `master`，tag `v0.9.0`、`v0.9.1`。
- **已部署（2026-12-29）**：`https://record-store-rescue.space.mcode.cn`，发布的是 `dist/site/index.html`（与 `dist/record-store-rescue.html` 逐字节一致，sha256 `3bca705c…`）；线上实开 60 fps / 25 draw call / 控制台 0 条。
- **触屏「按下不作业」修复已完成并已部署（2026-12-29）**：修掉用户报告的「移动端调整镜头时也会拿取或放置唱片」。`src/config.js` 加 `TOUCH.longPressMs = 350`；`src/input/pointer.js` 触屏改成 `pending / hold / drag` 三态（按下不再置 `primary`，拖动只转视角、长按 0.35 s 才连续、之前松手算轻点）；`src/game/actions.js` 接 `inp.tap` 轻点边沿；桌面鼠标路径不动。新增 `tools/verify-touch-drag.js`（A–G 七项，本地与**线上页面**都跑过 `problems: []`），触屏四份 + 桌面全套回归全过，产物仍是 5.18 MB（sha256 `3231fd53…`）。线上已就地更新（节点 `478909154521259`）。验收数据见 `docs/CHANGELOG.md` 的「触屏「按下不作业」修复」段，实现见 `docs/ARCHITECTURE.md` §16。
- **v0.8.0 新增需求批次已完成（2026-12-29，未发版）**：用户提的 9 条——提示基础时长调高（10 s / 20 s → 10 级 30 s / 10 s）与提示拆成两个升级（各 10 级）、下蹲（按住左 Ctrl / C / 触屏按钮，眼高 1.6 ↔ 0.9 m）、幽灵技能（蓝色小幽灵，手里 + 地上 2～20 张随等级，冷却 90 s，归位照常计经验）、隐藏演示模式（入口在暂停菜单 + 4 位密码 `8888` + 镜头跟随正在归位的唱片）、经验加快与玩家等级（升级白字「升级，技能点+1」、左上角等级 + 小格子、顶部改「总进度」）、三槽存档、暂停菜单重排、去掉试听台与收银台的文字标签。产物 5.20 MB（sha256 `c0c79334…`）。验收数据见 `docs/CHANGELOG.md` 的 v0.8.0 段与 `docs/PRD.md` §12.3，实现见 `docs/ARCHITECTURE.md` §17。**线上仍是 v0.7.1，本轮没有部署。**
- **v0.9.0 难度选择 + 开场动画已完成（2026-12-30，未发版）**：用户 2026-12-29 晚提的 2 条——四档难度（地震 / 大风 / 狂风 / 龙卷风，只改散落范围与开场动画；每档 1 套布局、地震 2 套；1 号位置未知只在龙卷风）与按难度不同的开场动画（地震 = 抖动 + 掉落；大风 = 门开一条缝 + 成片吹落；狂风 = 门突然被吹开 + 大面积吹落；龙卷风 = 门大开 + 卷起绕屋一圈）。新增 `tools/wind-sim.mjs`（三套风灾布局离线生成）、`src/gfx/door-swing.js`（门扇着色器旋转，draw call 不变）、`src/game/intro.js`（解析路径插值，不重跑物理）、`src/data/wind-layout-*.js`（生成物）。产物 5.55 MB（sha256 `4870572e…`）。验收数据见 `docs/PRD.md` §14–§15 与 `docs/CHANGELOG.md` 的 v0.9.0 段，实现见 `docs/ARCHITECTURE.md` §18。**2026-12-30 已发版**：tag `v0.9.0`、gitee 私有仓 `dongxu_liu/record-store-rescue`、线上节点 `478909154521259` 就地更新（v0.8.0 的 9 条一起上线）；线上实开通过（选狂风 → 开新局 → 开场 5.6 s → 进行中、门关回 0、控制台 0 条）。
- **v0.9.1 技能改名 / 幽灵打工镜头 / 演示镜头收敛已完成（2026-12-30，随 v0.9.1 发版）**：四个技能改名（高亮唱片 / 高亮货架 / 召唤到手 / 幽灵打工）；使用幽灵打工时镜头切到小幽灵附近（锚在停靠点、视线跟幽灵、`cut` 直接切、接管期间冻结玩家移动与作业、收工回玩家）；演示模式镜头只看目标槽位落点、相机高度固定 1.6 m、不再盯飞行中的唱片。产物 5.55 MB（sha256 `a3eafa21…`）。验收见 `docs/PRD.md` §16，实现见 `docs/ARCHITECTURE.md` §19。发布前未单独提交，2026-12-30 随 v0.9.1 一起发版。
- **v0.9.1 追加（2026-12-30，随 v0.9.1 发版）**：高亮唱片加淡黄色光柱、高亮货架加亮黄色边框（并进同一块几何，最坏 draw call 29–30）；「重新开始」改为回到「没选难度」的主菜单（四个难度都不高亮、说明「先选一个难度」，点主按钮只提示；选了难度再点「进入店铺」开新局并播开场）。产物 5.56 MB（sha256 `e1506ef4…`）。验收见 `docs/PRD.md` §17，实现见 `docs/ARCHITECTURE.md` §20。发布前未单独提交，2026-12-30 随 v0.9.1 一起发版。
- **v0.9.1 追评（2026-12-30，随 v0.9.1 发版）**：10 条——幽灵打工节奏放慢（1.35 s/张、串行）+ 贴在正在归位的唱片上方 + 蓝框高亮 + 优先级（手里→补齐已摆一部分的专辑→随机）；幽灵重塑（白布圆头 + 波浪下摆 + 两只小手 + 顶点色 4 表情 + 礼花筒）+ **独立监工审核 8.0/10 通过**；高亮唱片也高亮边框（并进 boxes 几何）；升级金色光环 + 提示文字 24 px；暂停面板四 tab、触屏顶部「技能」按钮、PC 隐藏左侧菜单 + 右上角暂停按钮；通关庆祝（绕店一圈 → 舞台机位礼花筒 + 表情轮换）与木板结算（12 行逐行刻出、礼花不停）。产物 5.58 MB（sha256 `7d5b8537…`）。验收见 `docs/PRD.md` §18，实现见 `docs/ARCHITECTURE.md` §21。**2026-12-30 15:18 发版**：commit `10d23cb` + tag `v0.9.1` 推 gitee；`website_deploy` 就地更新节点 `478909154521259`；线上实开只读复验通过（新对象都在、四 tab、PC 布局、控制台 0 条、网络 3 条 = 文档 + 平台 page-view + 水印）；面板 pin 挪到 v0.9.1 并新建 v0.9.2（`4722edd2…`）。
- **v0.9.2（2026-12-30，已发版）**：用户 15:20 提的 3 条——幽灵打工**不再抢镜头**（`ghostView` / `ghostCam` / `SPIRIT.view` 删掉，镜头一直玩家视角）、**放技能当场清空手牌**（`castGhost` 里 `hand.remove`）幽灵直接开工、**玩家可继续行动**；幽灵干活时**面朝货架**（`spirit.setFacingYaw`）；结算木板加「**步数**」一行（`walkDist / PLAYER.stepLen 0.65`，不存档，13 行）。产物 5.58 MB（sha256 `296c8699…`）。验收见 `docs/PRD.md` §19，实现见 `docs/ARCHITECTURE.md` §22。**2026-12-30 16:07 发版上线**（commit `395a2ac` + `2b94118`，tag `v0.9.2`；线上节点 `478909154521259` 就地更新；gitee 公开 + GitHub `ldxBasara/record-store-rescue` 公开；线上实开只读复验通过、控制台 0 条）。
- 遗留：`?debug=1` 下调试面板与未锁定提示有约 10 px 视觉重叠（只在调试模式）；触屏验收全靠合成 touch 事件，真机触屏没验；「鼠标锁定开关」没做。M8 之后新增两条：装饰位置没有进离线地震模拟（靠 `check-decor --strict` 复核两套布局的净空）；吊扇静止不转（转动会破坏静止帧像素差 0）。M9 之后新增两条：场景里的半透明材质是 5 个（不是「影子与玻璃门」2 个，都 `depthWrite: false`）；离线可玩只能用真实按键取证（`run_script` 在 `file://` 不可用）。**v0.8.0 之后新增**：半透明材质变成 6 个（多了小幽灵，它 `depthWrite: true`、只在幽灵出动时可见）；左 Ctrl 下蹲在真实浏览器里未实机验证（内置浏览器里 `ControlLeft` / `ControlRight` 的 keydown 进不了页面，只验了 C 键与合成事件）；`beforeunload` 离开确认、真机触屏、`file://` 离线都没重验；11 份 M5 / M6 / M7 / M9 老验收脚本已标「已过期」、未重写。**v0.9.0 之后新增**：内置浏览器里指针锁定状态下的合成点击会先丢锁再派发事件（真实浏览器不会），「锁定时点画面跳过」这条路径会顺带弹暂停面板；那 11 份老脚本仍未重写。**v0.9.1 之后新增**：演示镜头换张瞬间（50 ms 空隙）如果落进「回到玩家视角」那一支会闪回玩家一帧（已修，见 §7 第 38 条）；幽灵打工镜头不能追幽灵的瞬时位置（lerp 3.2 /s 横穿店铺约 0.5 s，追不上，见 §7 第 39 条）。

## 6. 构建与依赖

依赖只在构建期：`three@0.187.0`（锁定）、`@dimforge/rapier3d-compat@0.21.0`（M2 起进包）、`esbuild@0.28.2`；运行时零依赖。

```bash
npm install                       # 首次
node tools/build.mjs [--dev]      # → dist/record-store-rescue.html（默认压缩，--dev 不压缩）
node tools/serve.mjs              # http://127.0.0.1:8791/ 静态服务（常驻，用后台任务跑时显式给长 timeout_ms）
node tools/check-layout.mjs       # 布局断言
node tools/check-covers.mjs       # 封面断言（预览图写到 tools/out/）
node tools/check-slots.mjs        # 槽位解析全量校验（3200 槽位 × 正面 + 斜侧两条射线）
node tools/check-backs.mjs        # v0.3.0：背面唯一性（480 张）+ 确定性重画 + 图集占用
node tools/check-music.mjs        # v0.3.0：3200 首旋律的乐理断言
node tools/check-globals.mjs      # M6：源码里有没有裸引用 window 原生方法（stop / start / open / print …）
node tools/check-decor.mjs [--strict]   # M8：装饰数量 / 天花板高度 / 碰撞体 / 两套布局的唱片净空 / 玩家可达性（挪动装饰位置后必跑）
node tools/sculta-to-geometry.mjs   # M8：tools/sculta/*.glb → src/gfx/decor-geometry.js（生成物，勿手改）
node tools/quake-sim.mjs [--no-write]   # 重跑离线地震模拟 → src/data/quake-layout.js（生成物，勿手改）
node tools/wind-sim.mjs --mode=gale|storm|tornado [--no-write] [--seed=…] [--tag=…] [--out=…] [--bin=…]   # v0.9.0：生成大风 / 狂风 / 龙卷风三档布局 → src/data/wind-layout-*.js（生成物，勿手改）；裸位姿在 tools/out/wind-*.bin
node tools/check-poses.mjs <位姿.bin> [--strict]   # 复核一份位姿快照的穿插 / 越界
```

`tools/verify-m3*.js` 是 M3 的内置浏览器验收脚本（`run_script` 的函数体，直接当 `path` 用）：`verify-m3.js` 整辑标记 + record 模式、`verify-m3-probe.js` 标记像素探针、`verify-m3-viewports.js` 多视口、`verify-m3-bad.js` 错放与取回回归。

`tools/verify-m4.js` / `verify-m4-num.js` / `verify-static.js` 是 M4 的：空手 / 提示①② / 召唤 / 手牌上限、编号面片点阵探针、静止帧像素差（M4 的面板与多视口脚本已在 M5 被 `verify-m5-panel.js` / `verify-m5-viewports.js` 取代并删掉）。

`tools/verify-m5*.js` 是 M5 的：`verify-m5.js` 存档往返 / 暂停 / 计时 / 重开 / 换一批 / 7 种损坏存档、`verify-m5-reload.js` 与 `-b` / `-c` / `-d` 真刷新往返与开始面板、`verify-m5-panel.js` 面板与技能点、`verify-m5-viewports.js` 八档视口（自带视口模拟自检）、`verify-m5-autosave.js` 30 秒周期与暂停期间不存。

`tools/verify-v030-*.js` 是 v0.3.0 的：`verify-v030-lock.js` 鼠标锁定 8 步（**要用不带 `?auto=1` 的 `?debug=1` 地址**，脚本自己点「开始」）、`verify-v030-static.js` 静止帧（空场 / 唱片机有唱片但暂停 / 播放中三种）、`verify-v030-viewports.js` 八档视口。

`tools/verify-m8.js` 是 M8 的：装饰网格与描边宿主 / 包围盒不越界 / 天花板高度 / draw call（平时与最坏情况）/ 画质切换。

`tools/verify-m7*.js` 是 M7 的：`verify-m7.js` 触屏出现条件 / 摇杆 / 拖动转视角 / 单击拾取 / 第二根手指（**必须是刷新后第一个跑的**，它验「第一次触屏之前摇杆是隐藏的」）、`verify-m7-b.js` 按住连续拾取 / 手牌满提示 / 按住丢弃 / 轮换 / 右上角暂停 / 按住摆放、`verify-m7-c.js` 画质三档 + 存档无关 + 认不出的档位名（末尾把画质写成「低」）、`verify-m7-c2.js` 刷新后读回 + 写一个认不出的档位名、`verify-m7-c3.js` 再刷新后验回默认档、`verify-m7-static.js` 画质切换前后静止帧、`verify-m7-viewports.js` 触屏 HUD + 画质行八档视口。

`tools/verify-m6*.js` 是 M6 的：`verify-m6.js`（弹开 / 禁用 / 三档 / 停止一致 / 读档）、`verify-m6-b.js`（跑完自动停 + 不给技能点）、`verify-m6-b2.js`（演示期间唱片机）、`verify-m6-b3.js`（演示中途重开）、`verify-m6-static.js`（静止帧）、`verify-m6-viewports.js`（八档视口）。**整段一起跑时宿主会在中途收走页面**，所以拆成几个单步分别跑。

`tools/verify-m9-*.js` 是 M9 的：`verify-m9-static.js`（影子 / 提示同亮下的静止帧 + 材质断言 + 非槽位与已占用槽位不显示影子）、`verify-m9-perf.js`（六阶段性能）、`verify-m9-penetration.js`（运行期导出位姿，干净 + 捡 10 丢 10 落定后各一份）、`verify-m9-hold.js` / `-b.js` / `-c.js`（按住拾取 / 横扫摆放 / 丢弃）、`verify-m9-touch.js` / `-b.js`（触屏全流程与按钮侧；末尾把 `state.touch` 复位）。

`tools/verify-touch-drag.js` 是 2026-12-29 触屏修复的专项验收：A 拖动不误捡 / B 拖动不误放 / C 轻点摆放 + 对已占用槽位拖动不取回 / D 轻点拾取只 1 张 / E 200 ms 不作业、1.5 s 捡 4 张 / F 长按中拖动取消 / G 复位 `state.touch`（**断言都在等帧之后读状态**，见 §7 第 27 条）。

`tools/verify-v080-*.js` 是 v0.8.0 的：`verify-v080-a.js`（等级 / 提示双技能 / 总进度文案 / 去招牌）、`-b.js`（下蹲 / 幽灵 / 试听台与收银台实拍）、`-c.js`（暂停面板 / 三槽存档 / 密码门 / 演示镜头）、`verify-v080-viewports.js`（六档视口 + 触屏三档，**开关面板用 `R.setPause(true/false)`**，别直接调 `hud.setPausePanel`）、`-e.js`（下蹲距离 / 升级 / 旧档兼容 / 幽灵不弹飞）、`-f.js` / `-g.js`（幽灵实拍与屏幕尺寸 / 颜色）；`tools/diag-ctrl.js` / `diag-ctrl2.js` / `diag-cooldown.js` 是本轮的诊断脚本。**11 份 M5 / M6 / M7 / M9 老脚本已加「【已过期 · v0.8.0】」横幅**（`verify-m5.js` / `-m5-panel.js` / `-m5-reload.js` / `-m5-reload-b.js` / `-m5-reload-d.js` / `-m5-autosave.js` / `-m5-viewports.js` / `-m6.js` / `-m6-static.js` / `-m7-viewports.js` / `-m9-touch-b.js`），别再当回归用。

`tools/verify-v091-*.js` 是 v0.9.1 的：`verify-v091-a.js`（改名：按钮 / 暂停面板 / 操作说明 / 旧名残留；演示镜头：y 恒 1.6、视线对槽位点；幽灵镜头：镜头切到停靠点、收工回玩家；`R.demo.view()` / `R.skills.ghostView()` 直接读位姿）、`-b.js`（实拍）、`-c.js`（逐帧采样：演示 40 帧 0 次闪回玩家、幽灵 6 帧全在幽灵视角）。**要先 `reload` 再跑 `-a.js`**。`verify-v091-d.js`（高亮光柱：材质 / 位置 / 像素探针；高亮边框：几何包围盒 / 顶点色 alpha / 像素探针；重新开始 → 主菜单全流程：真实点两次、没选难度提示、选难度开新局、HUD 重开、主菜单冻结）。**同样先 `reload` 再跑**。

`tools/verify-v093-a.js` 是 v0.9.2 的：步数（按 W 走 1 s = 2.885 m / 4 步、重开清零）、放技能当场清手牌、不抢镜头（镜头离玩家恒 0）、玩家干活期间可走 / 可捡、幽灵面朝货架（yaw 误差 0°、与镜头夹角 ≥ 77°）、`flushGhost` 兜底；`tools/shot-v093.js` 出实拍（`tools/out/v093-ghost-facing-shelf.jpg` / `v093-ghost-side.jpg`）。**`verify-v091-a.js` / `-c.js` 已改成「幽灵不抢镜头」**；`verify-v092-b.js` 木板用例改成 13 行、`-c.js` 先走 0.7 s 验步数行。
`tools/verify-v092-*.js` 是 v0.9.1 追评的：`verify-v092-a.js`（幽灵优先级 / 节奏 / 蓝框贴合 / 高亮唱片边框顶点色 / 升级光环 + 字号）、`-b.js`（暂停面板四 tab 真实点击 / 触屏「技能」/ PC 布局 / 六档视口 + 结算木板）、`-c.js`（通关全流程：绕店 / Esc 不暂停 / 舞台机位 / 表情轮换 / 礼花不断 / 木板逐行刻字 / 收起恢复 / 完成后还能拾取；**先 reload 再跑**）；`tools/check-calls-v092.js`（最坏 draw call：高亮① + 高亮② + 幽灵同场）；`tools/shot-v092-ghost.js` / `tools/shot-v092-stage.js`（出图到 `tools/out/`，走 `/__dump`）。`verify-v091-d.js` 已按 tab 化暂停面板与 PC 隐藏左侧菜单更新（点 `#ptabs button`「存档」再点 `#pRestart`；`hud.setTouch(true)` 后才看得到「重开」按钮）。

`tools/verify-v090-*.js` 是 v0.9.0 的：`verify-v090-a.js`（难度三态 / 真实点击开新局 / 开场播放 / 演出期间守卫 / 跳过守卫 / 门角 / 播完逐位对齐 / 五套布局散落范围；**它假定开始面板可见，跑之前先 `reload`**）、`-b.js`（地震镜头抖动 / 狂风门 + 截图 / 存档记难度 / 老档兼容 / 换一批各难度 / 面板两次点击 / 读档不播 / 性能）、`-c.js`（面板按钮两次点击的落点诊断）、`-d.js`（静止像素差 + 六档视口 + 触屏三档 + 开场提示条不压任何还看得见的元素）、`-e.js`（触屏开场与触屏文案）、`-f.js`（未锁定 / 锁定点画面跳过 + 开场中 Esc → 继续接着播）、`-g.js`（跳过那一下会不会算作业：给 `R.actions.update` 套记录器）、`-h.js` / `-h2.js`（给自动化入口准备无存档起点）；`tools/debug-v090-click.js` / `-click2.js` 是本轮的诊断脚本。**11 份 M5 / M6 / M7 / M9 老脚本的「已过期」横幅仍在**，v0.9.0 之后会再多几份失效（布局从 2 套变 5 套、「换一批」只在地震下可用）。

产物自检（`build.mjs` 内置）：体积 ≤ 6 MB、无外链脚本 / 样式 / 图片 / 字体 / iframe / `importScripts`。`dist/` 与 `tools/out/` 都在 `.gitignore` 里。

## 7. 验收速查（改完代码必跑）

1. `node tools/build.mjs`——产物自检必须过。
2. 起静态服务 → 内置浏览器打开 `http://127.0.0.1:8791/record-store-rescue.html?debug=1&auto=1`。**固定这一个 URL**，改代码只 reload，别换 URL 刷标签页。
3. `query` 看控制台（应为 0 条）与网络（应只有文档本身）。
4. `run_script` 截图 + 读 `#debug`（fps / draw call / 三角形 / 启动耗时）。
5. 多档视口自检（视口不能真的改大小）：**不要手抄 `@media`**——窗口固定 1164×655 时样式表里按窗口判断的 `@media (min-width: 561px)` 会一直生效，手抄等价规则会漏掉它。做法：每次从**原始样式文本**重新解析（`new CSSStyleSheet().replaceSync(原文)`），按目标尺寸把 `@media` 拆开（命中）或丢掉（不命中）再写回 `<style>`，同时注入 `html,body{width/height;position:relative}` 与「fixed 元素改 absolute」；不能直接走当前样式表的 `cssRules`（上一档解算后 `@media` 已经没了，后面每档都会继承上一档的布局）。脚本里先自检：窄档必须解算成单栏、宽档两栏、同一尺寸两次解算一致。量面板与子元素的 `getBoundingClientRect`，不得越界、互相不得压住；**带内部滚动的卡片还要量「内容高度 ≤ 可视高度」**；文字是否越界要量 `Range.getClientRects()` 的真实占位有没有超出容器内边界（行尾全角标点会被浏览器挂在行尾外面不换行，`scrollWidth > clientWidth` 不等于被截断）。`tools/verify-m5-viewports.js` 就是这套。
6. 量化脚本：`tools/check-layout.mjs`、`tools/check-covers.mjs`、`tools/check-slots.mjs`、`tools/check-poses.mjs`（离线布局 + 运行期导出）；M2 起的物理穿插抽查与幽灵验收见 `docs/PLAN.md` §8 与 `docs/CHANGELOG.md` 的 M2 段。
7. 「按住 + 键盘」这类组合在内置浏览器里**不能用真实鼠标**验收（真实 `mousedown` 后约 27 ms 宿主收走焦点，失焦处理会清掉按住状态）：用合成 `MouseEvent` 驱动同一套监听，键盘仍用真实事件。详见 `docs/ARCHITECTURE.md` §6。
8. 验收「某个东西画出来了」时**别只信实例数据**（实例矩阵缩放、逻辑计数都是对的也可能被别的几何体埋住）：`?debug=1` 下把世界坐标用相机的 `matrixWorldInverse` / `projectionMatrix` 手工投影到屏幕，再用 `gl.readPixels` 读一小块像素看颜色直方图。详见 `docs/ARCHITECTURE.md` §6。
9. 要压在半透明物体上面的面片，材质必须 `transparent: true`（只写 `alphaTest` 会排到透明通道之前画、被盖住）；每帧都会调用的函数里改 UV / 顶点属性要以原始值为基准。详见 `docs/ARCHITECTURE.md` §6。
10. 静止帧检查跑 `tools/verify-static.js`（整幅缓冲哈希，连续 120 帧应只有 1 个哈希值）；v0.3.0 起 `tools/verify-v030-static.js` 还要验「唱片机里有唱片但暂停时」同样 0 差异。
11. 任何 `docs/*.md` 变更 → 同步面板（§4）。
12. 鼠标锁定验收要用**不带 `?auto=1`** 的地址（`?debug=1`），让脚本自己点「开始」走真实的锁定请求路径；`?auto=1` 会跳过开始面板、直接当已开始。
13. `run_script` 的环境限制：`path` 必须相对**工作区根**（`record-store-rescue/tools/…`）；脚本体里不能出现裸 `window`（只能在 `page.evaluate` 内用）；对象字面量的键不能是带空格的中文（要加引号）；`page` 只有 `evaluate / mouse / keyboard / waitForTimeout / screenshot / title / url / viewportSize`（没有 `page.click` / `page.reload`）。语法检查要把函数体包一层：`{ echo 'async function __body(page, assert, console) {'; cat tools/xxx.js; echo '}'; } > /tmp/x.js && node --check /tmp/x.js`。
14. 验「旧档没有 `turntable` 字段也能读」时不能人造「状态字节是 4（在唱片机里）+ 没有 `turntable` 字段」的组合（那本就不可能存在，会被严格校验拒绝）；要先把唱片取出再删字段。
15. **作用域里没有同名声明时，`stop` / `start` / `open` / `close` / `print` / `find` / `focus` / `blur` / `scroll` / `alert` / `confirm` / `prompt` 不会抛 `ReferenceError`，而是静默调用 window 上的原生方法**（M6 的 `demo.js` 就这样调到了 `window.stop()`，演示永远停不下来，控制台一条错都没有，esbuild 也不报）。要在函数体里互相调用的方法**提成作用域函数**、对象属性只做引用；改完跑 `node tools/check-globals.mjs`。
16. 验收脚本里「等某个状态结束」的循环不要只靠页面内的 `setTimeout`：页面被节流时每次 `sleep(200)` 可能变成 1 秒，循环跑满上限就把 `run_script` 拖超时，而报错只说「某个 page.evaluate 没返回」，看不出是哪一个。**拆成几个单步分别跑**才能定位。
17. 多档视口自检里判「有没有横向滚动」要量 `document.body.scrollWidth > document.body.clientWidth`，**不能量 `documentElement`**：视口固定 1164 时它至少是 1164，比它窄的档位会全部误报。
18. 演示期间不要在验收脚本里绕过输入闸门直接调 `actions.pickGround` 之类的内部函数：演示可能已经接手了那张唱片，会造出「在手牌栈里却已归位」的不可能状态。要在**演示开始前**把手牌准备好。
19. **触屏验收只能靠合成事件**（内置浏览器没有真触摸屏）：`new Touch({identifier, target, clientX, clientY})` + `new TouchEvent(type, {touches, targetTouches, changedTouches, bubbles, cancelable})` 派发到 `#scene` 或 `#stick`。合成 touch **不产生 pointer 事件**，所以 HUD 按钮的 pointer 路径要用合成 `PointerEvent` 或真鼠标验；脚本末尾用 `canvas.dispatchEvent(new PointerEvent('pointerdown', {pointerType: 'mouse'}))` 把 `input.state.touch` 复位，否则后面的鼠标验收会走触屏分支（不请求锁定）。
20. 这个内置浏览器页面**没有系统焦点**（`document.hasFocus() === false`）：真鼠标一按下按钮，25 ms 后窗口就收到 `blur`，而 `blur` 里会（正确地）清掉「按住」状态——「真鼠标按住 HUD 按钮连续丢」在这里验不出来，用合成 `PointerEvent` 驱动同一套监听。判「文字越出容器」时 Range 矩形的纵向高度是字体盒、不是行盒，纵向要留 2 px。
21. 改动装饰或绿植（`src/data/decor.js`、`src/gfx/plants.js`、`src/gfx/decor.js`）后必须跑 `node tools/check-decor.mjs --strict`：它复核数量、天花板装饰高度、碰撞体是否在店内且互不重叠、**两套**震后布局的唱片净空、玩家可达性。装饰碰撞体没有进离线地震模拟，位置靠这份复核保证；叶片 / 枝条尺寸要量包围盒（`tools/verify-m8.js` 断言不探出墙外、不低于地面）。详见 `docs/ARCHITECTURE.md` §6 / §14。
22. `run_script` 在 `file://` 页面不可用（`BROWSER_PAGE_UNAVAILABLE`）：离线可玩只能用真实 `press_key` / `click` + `query #debug` + 截图取证，别指望脚本。
23. `verify-m5.js` 必须在**非触屏**页面跑：触屏模式下 `body.touch #pauseBtn` / `#hudBtns` 被 CSS 隐藏，脚本点的桌面按钮没反应，会报一串假问题；先 `reload` 再跑。
24. 合成 `pointerup` 派发到 `window` 时 `e.target` 不是 `Node`，`b.contains(e.target)` 会抛 `TypeError`（M9 的丢弃按钮松手处理就中招，还会吞掉下一次点击）；按钮的 `pointerup` 要派发到**按钮本身**（与真实手指一致），代码里加 `e.target instanceof Node` 守卫。
25. 写「唯一的半透明物体」这类断言前先清点：M9 清出来场景里有 5 个半透明材质（玻璃门、槽位影子、提示①高亮、提示②原位面片、提示②编号面片），都 `depthWrite: false`。
26. 1080p 的性能与静止帧用**高画质档的绘制缓冲 2326×1308** 量（比 1920×1080 更大），因为内置浏览器视口固定 1164×655、不能改。
27. **「按下 / 松手」类断言必须等帧之后再读状态**（2026-12-29 触屏修复踩到）：在派发事件的同一次 `page.evaluate` 里读手牌数，动作还没执行到，读到的是「没变」→ 假通过，触屏「拖动误拿」缺陷正是这样溜过 M7 / M9 验收的。单帧边沿（`primaryPressed` / `primaryCancelled` / `tap`）会被 `endFrame()` 清掉，必须与派发放在**同一次** `evaluate` 里读；拆成两次一定读到 `false`。另外 60 ms 间隔分两次 `evaluate` 发 keydown / keyup 不等于「单按」（往返延迟让按键实际被按住 150–250 ms，0.12 s 节拍下会连丢 2 张），要验单按就在同一帧里 keydown + keyup。详见 `docs/ARCHITECTURE.md` §16。
28. **对象属性不会自动变成作用域里的变量**（v0.8.0 踩到）：`skills.js` 的返回对象里写了 `ghostBusy`，内部 `update()` 却裸调用它 → 每帧抛 `ReferenceError`、游戏完全不可用，而 `node --check` 与 esbuild 都不报。要互相调用的方法提成作用域函数、对象属性只做引用（同第 15 条的「裸引用 window 原生方法」）。
29. **视口脚本里开关暂停面板要用 `R.setPause(true/false)`**，不能直接调 `R.hud.setPausePanel(false, null)`：后者会让游戏的 `paused` 状态与面板不同步，之后 `R.setPause(true)` 因 `paused === open` 直接 return，面板量到 0×0。
30. 对 `display: none` 的行做越界判断会误报（`getBoundingClientRect()` 返回 0×0），先看 `getComputedStyle(el).display === 'none'` 跳过；把 `#skills` 容器的 `scrollWidth > clientWidth` 当文字截断也是误报——那是冷却圈 `::before { inset: -9px }` 故意画在按钮外，要逐个量 `.skill-name` / `.skill-sub`。
31. **内置浏览器里 `page.keyboard.down('ControlLeft' / 'ControlRight')` 的 keydown 进不了页面**（捕获监听一条都收不到），`page.keyboard.down('Control')` 能进但会重复发两次；`page.keyboard.press('Digit4')` 在密码门关着时也打不开演示（密码门只在点「演示模式」后开）。要验 Ctrl 路径就用合成 `KeyboardEvent` 或 `Control` 键名，并把「真实浏览器未验」写进结论。
32. 幽灵只能在**飞行中**拍：用 `R.spirit.appear(...)` 摆的近景会在同一帧被 `skills.update` 的 `release()` 收掉，alpha 停在 0 拍不到。
33. **破坏性按钮要点两次**（「重新开始」/「换一批」/「删除」都是 `armConfirm`：第一次只是上膛、3 秒内再点一次才执行）。验收脚本里只点一次会「看起来没反应」，别误判成按钮坏了；先看按钮文字有没有变成「再点一次确认」。
34. **给 `R.actions.update` 套记录器之前先 `reload`**：上一轮脚本留下的包装层还在，新旧两层各推一条记录，数组里会混进旧格式的条目，结论不可靠（v0.9.0 验「跳过那一下会不会算作业」时踩到）。
35. **「跳过开场的那一下点击」要在输入层解决**（`input.swallowNextPress()`），别只在 `intro` 里 `preventDefault`：`pointerdown` 早于 `mousedown` / `touchstart`，而且跳过后的第一帧 `actions.update` 就会消费 `primaryPressed` / `tap`——点一下跳过会顺手把准星下的唱片捡起来。验法：先把准星对准一张落地唱片，再跳过，看手牌有没有变。
36. **要验「没存档」分支时光清档不够**：导航时的 `pagehide` 会强制再存一份（`requestSave(true)`），清完档一导航存档又回来了。先 `Storage.prototype.setItem = function () {}` 再导航。
37. **指针锁定状态下用合成点击（`page.mouse.click`）会先丢锁再派发事件**（这台内置浏览器特有，真实浏览器不会）：事件到达时锁已经没了、目标变成了暂停面板，于是「锁定时点画面跳过」在这里可能跳过、也可能不跳过，还会顺带弹暂停面板。结论里要写明这条路径是环境限制。
38. **镜头接管期间「`view()` 返回 null 的间隙」要单独一支**（v0.9.1 踩到）：演示两张唱片之间有 50 ms 的 `cur = null` 窗口（`demo.running` 仍为真但 `demo.view()` 为 null）。之前 `applyDemoView` 遇到 null 直接 return（镜头停在原地）；抽成通用 `applyCineView` 后若写 `demoV ? 接管 : 玩家视角`，每个空隙都会闪回玩家一帧。主循环必须保留「演示进行中但没有 view → 什么都不做」这一支。验法：逐帧采样相机位置，统计演示期间相机落在玩家位置（距玩家 ≤ 0.3 m）的帧数，应为 0。
39. **幽灵打工镜头别追幽灵的瞬时位置**（v0.9.1 踩到）：`spirit.update` 用 `moveRate 3.2` 的 lerp 朝目标点移动，从手牌横穿店铺到目标槽位只要约 0.5 s（约 20 m/s），镜头（4.5 /s）怎么追都落后 3–7 m。正确做法：镜头**锚在小幽灵的停靠点**（`ghostAnchor` = 槽位正前方 0.57 m，加 `face.n × back` 往店里退、抬高 `up`），视线再跟 `spirit.position`；第一帧 `cut: true` 直接切，不要从玩家镜头滑过去（滑过去来不及，幽灵 1 级只干活 ~1.2 s）。验法：看「相机到幽灵距离」是否收敛到 sqrt(back² + up²) ≈ 1.57 m、「相机到目标位姿距离」是否收到 0。
40. **要同时画「半透明填充 + 更不透明的边框」又不想多一次 draw call**（v0.9.1 转到）：把两者并进同一块几何，用**顶点色 RGBA**（`color` 属性 itemSize = 4）让每个四边形带自己的 alpha（three 的 `vertexAlphas` 在 `vertexColors: true` 且 color 是 4 分量时启用）；代价是尺寸得直接写进顶点（米制），不能再靠 `mesh.scale`（旧脚本读 `highlight.plane.scale` 的那几行已不适用）。
41. **「重新开始」= 回主菜单**（v0.9.1 起）：`restart()` 里**不要调 `setPause(false)`**——它会 `input.requestLock()` 请求鼠标锁定（回菜单要点按钮）。手动关面板（`paused=false; hud.setPausePanel(false, null)`）再 `started=false` + `input.exitLock()`；`started` 要先置 false，放开鼠标触发的 `pointerlockchange` 才不会弹暂停面板。主菜单允许 `pickedId = null`（四按钮都不高亮），点主按钮由 `hud.onStart` 在 main 里判空弹「先选一个难度」。
42. **幽灵的脸别放在头球里**（v0.9.1 追评踩到）：头是半径 R 的球、布裙到 1.02R，脸平面放 `R×0.985` 会被鼓起的布面挡住中间，只露两只眼（嘴全看不见）。挪到 `R×1.06`；随后把脸换成**顶点色几何并进身体网格**（`MeshBuilder` 的 `CircleGeometry` / `RingGeometry` 扇段，`setFace` 时整块重建 `mesh.geometry`）→ 身体 + 脸 = 1 次 draw call，最坏 draw call 31 → 30。
43. **暂停面板 tab 化后旧脚本的按钮会「点不到」**：`#pRestart` 在 `data-tab=saves` 的 pane 里（默认打开 skills，别的 pane `hidden` → 矩形 0×0）；PC 下 `#hudBtns`（含 `#restartBtn`）被 `body:not(.touch)` 隐藏。验暂停面板的「重新开始」先真实点 `#ptabs button`「存档」；验触屏「重开」先 `R.hud.setTouch(true)`。
44. **幽灵近景取证**：`?debug=1` 保留绘制缓冲才能 `drawImage(canvas)`；用 `R.setPause(true)` 冻住主循环（相机、技能都不再更新），再摆相机、手动 `spirit.mesh.rotation.y = camera.rotation.y`、隐藏 `#pausePanel` 并借 `body.finale` 收 HUD，`R.gfx.render()` 后用 2D canvas 缩到 960 px、`fetch('/__dump?name=…')` 存盘（别把 base64 塞回上下文，也别一次 evaluate 里等超过 ~25 s）。
45. **幽灵跟飞行中的唱片必须用 `snapTo`**（v0.9.1 追评）：唱片 1.35 s 横穿全店，`spirit` 的 `moveRate 2.2` lerp 追不上；每帧 `records.poseOf(ghostCur)` → `spirit.snapTo(x, y+0.28, z)`，蓝框 `setGhostTarget(pose)` 用同一份位姿（实测幽灵到蓝框恒 0.28 m）。
46. **发版 = commit + 附注 tag + push + `website_deploy` 就地更新 + 线上只读复验 + 面板 pin**（v0.9.1 流程）：发布前 `node tools/build.mjs` 并把 `dist/record-store-rescue.html` 复制成 `dist/site/index.html`（两者必须 sha256 相同）；`website_deploy` 传 `node_id` 478909154521259、`path` = `dist/site`、`source_path` = 项目根（不要传 `subdomain`）；线上复验**新开临时标签页**（不动用户的 tab 1 / tab 13），只 `query console/network` + 只读 `page.evaluate`，别调 `startNew` / `requestSave` 以免写线上 localStorage 存档；然后面板 `PATCH /api/projects/:id/versions/:vid {isCurrent}` 挪 pin（先把旧 pin 设 false 再设新 pin true，保证只有一个 current）并 POST 新建下一版；文档里的「未发版」表述和 sha 一起改掉再同步面板；docs 收尾单独 commit 补推一次。
47. **幽灵打工已经不给 `ghostView` 了**（v0.9.2）：`skills.ghostView` 删掉、主循环没有幽灵镜头分支；老脚本再调 `R.skills.ghostView()` 会 `TypeError`。验收看 `R.skills.ghostTarget`（这一趟要去的槽位）与 `R.spirit.mesh.rotation.y`（干活时 ≈ `atan2(-face.n[0], -face.n[2])`，不再是相机 yaw）；`R.walk` 给 `{ dist, steps }`。
48. **`castGhost` 当场清手牌后，别再用 `hand.has / hand.remove` 的旧假设**（v0.9.2）：`launchGhost` 的 fromHand 直接走（不再读手牌），`flushGhost` 必须把排队中（已不在手牌）的手牌 `records.setPose(slotPose)` + `shelf.place(r, r)` 落位，否则存档里会出现 `IN_HAND` 却不在手牌列表的记录；`landGhost` 落地失败要补 `state[r] = GROUND`（玩家现在能同时占槽位）。
49. **步数清零要在 `player.setPose` 之后**（v0.9.2）：`resetWorld` 里 `resetWalk()` 放到 `player.setPose(出生点)` 之后再调，否则「上一局位置 → 出生点」的位移会被下一帧记成步数；`loadSave` 在 `save.apply` 之后调。
