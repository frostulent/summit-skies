**[简体中文](README.md)** | [English](README.en.md)

# summit-skies（缙云航线）

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/frostulent/summit-skies/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/frostulent/summit-skies/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Summit Skies（缙云航线）** —— **3 段出击 · 12 个熔金环 · 12 项实时功绩 · 9 项机身改装 · 3 个天气锋面 · 3 档幽灵对手配速 · 3 种飞机涂装 · 32 个星光燃油拾取 · 8 根上升热气流柱 · 4 灯 PAPI 山巅降落 · 铆钉 5 表驾驶舱 · 零外部素材。**

一款原创离线 3D 黄昏高山空中竞速与丛林飞行游戏：选飞机涂装、飞行前机身改装与幽灵对手配速档，从阳光山谷跑道起飞（或用选段直接跳入任意一段），与全息王牌对手 **KESTREL** 在三条命名峡谷段与天气锋面（*Valley Breeze 山谷微风*、*Storm Front 暴风锋面*、*Summit Clear 山巅晴空*）中竞速，空中段间安装改装（共 9 项：3 选 × 3 段），穿过十二个熔金环，掠过照明高山村落、瀑布、热气球与 V 字鸟群，解锁十二项实时飞行功绩，靠星光拾取补燃油，在黄昏——与 4 分钟时钟——耗尽前飞 4 灯 PAPI 下滑道落上照明的山巅跑道。

### 数字一览

| 系统 | 数量 / 范围 |
| --- | --- |
| **命名出击段** | **3**（*Valley Run 山谷段* 环 01–04 · *Storm Gorge 暴风峡谷* 环 05–08 · *Summit Approach 山巅进近* 环 09–12，外加 `4/5/6` 选段） |
| **命名天气锋面** | **3**（`☀ Valley Breeze` 4–8 kt · `⛈ Storm Front` 14–26 kt · `✦ Summit Clear` 6–12 kt，HUD 与标题卡实时显示） |
| **机身改装** | **9** 项可玩改装（**3 选 × 3 段**，`7/8/9` 或点击：真实加速/燃油/阵风/失速/升力/减速板/储备修正） |
| **熔金环与连击** | **12** 个递进峡谷环，`PERFECT` 中心穿越冲击波与最高 **×5** 连击倍率 |
| **实时出击功绩（奖牌）** | **12** 项实时跟踪功绩（`game/src/feats.js`，最高 +3,400 奖励，HUD 提示、实时计数与胜利清单） |
| **幽灵对手配速档** | **3** 档可选 Catmull-Rom 样条（`ROOKIE` 152s ×1.00 · `ACE` 128s ×1.15 · `LEGEND` 108s ×1.35）+ 生涯记录 |
| **飞机涂装** | **3** 种可选机身涂装（`SCARLET CREST` · `ALPINE TEAL` · `TWILIGHT VIOLET`） |
| **能量、天气与世界** | **32** 个星光燃油拾取 · **8** 根螺旋热上升气流 · **6** 群 V 字鸟 · **9** 个燃烧器照明热气球 · **2** 个照明村落与石灯笼桥 · **2** 道悬崖瀑布 · **5,800** 棵落地松树 |
| **驾驶舱与进近航电** | **5** 个实时驾驶舱仪表 + **7** 个背光告警灯 + **4** 灯 PAPI 下滑道 + 战术航线/高程小地图 |
| **离线足迹** | **13** 个纯 JS 源码模块 · **0** 外部素材 · **0** 网络请求 |

### 9 项机身改装（`3 选 × 3 段` · `game/src/manifest.js`）

起飞前在标题画面 3 选 1 改装，每次段间过渡用 **`7` / `8` / `9`** 或点击再 3 选 1。生效改装在 `physics.js` 叠加，实时显示在 HUD **Airframe Refits** 横幅，并记录在山巅降落胜利报告：

- **第 1 段 · Valley Run（`☀ Valley Breeze` 4–8 kt）：** `7` **Lightweight Frame 轻量机身**（`+12% ACCEL` 与极速）· `8` **Long-Range Tank 远程油箱**（`-25% FUEL` 消耗与额外星光加油）· `9` **Storm Vanes 风暴翼片**（`-45% GUSTS` 侧风与滚转阻力）
- **第 2 段 · Storm Gorge（`⛈ Storm Front` 14–26 kt）：** `7` **Heated Leading Edge 加热前缘**（`-14% STALL` 失速阈值）· `8` **Yaw Gust Dampers 偏航阵风阻尼器**（`-55% SHEAR` 漂移与 +12% 滚转权限）· `9` **Storm Turbocharger 风暴涡轮增压器**（`+15% THRUST` 与极速）
- **第 3 段 · Summit Approach（`✦ Summit Clear` 6–12 kt）：** `7` **Thermal Wingfins 热气流翼鳍**（热气流中 `+35% LIFT` 与 +10% 环分）· `8` **Slotted PAPI Flaps 开缝 PAPI 襟翼**（`+30% BRAKE` 与更柔触地）· `9` **Aux Reserve Cell 辅助储备电池**（`+22% FUEL` 即时注入与 -18% 消耗）

### 12 项实时出击功绩（`game/src/feats.js`）

每项功绩飞行中实时判定，带庆祝奖牌铃声、金色 HUD 提示、实时 `FEATS XX/12` HUD 计数、标题预览条与完整 12 项胜利清单：

1. **Golden Trio**（`+300`）—— 单次连击穿 3 个 `PERFECT` 环（`×3`）
2. **River Skimmer**（`+200`）—— 河面上触发低空 `CANYON SKIM` 掠飞
3. **Cliff Razor**（`+250`）—— 高速擦过陡峭峡谷壁得 `CLIFF NEAR MISS`
4. **Thermal Rider**（`+250`）—— 一次出击两次连锁上升热气流升力
5. **Kestrel Hunter**（`+300`）—— 飞行中超越幽灵对手或领先对手分段完赛
6. **Eye of the Storm**（`+350`）—— 零失速通过第 2 段 *Storm Gorge*（环 5–8）
7. **PAPI Glideslope**（`+300`）—— 在下滑道上触地山巅跑道且进近检查全绿
8. **Airshow Ace**（`+150`）—— 拖着特技烟穿过熔金环
9. **Starlight Collector**（`+300`）—— 收集 32 个星光燃油拾取中至少 12 个
10. **Speed Demon**（`+200`）—— 高山峡谷内空中超过 265 km/h
11. **Low-Fuel Finish**（`+300`）—— 燃油剩 35% 或更少时触地山巅跑道
12. **Summit Legend**（`+500`）—— 山脊降落报告拿 `S` 飞行评级

### 3 档幽灵对手配速（`game/src/rival.js`）

标题画面用 **`1` / `2` / `3`** 或点击选择；调节样条巡航速度、对手呼号/全息色调、分数倍率、HUD 段横幅、小地图分段片与胜利遥测：

- **`1` · ROOKIE（`KESTREL-01`）** —— `152s` 标准样条配速 · `×1.00` 分数倍率
- **`2` · ACE（`KESTREL-02`）** —— `128s` 标准样条配速 · `×1.15` 分数倍率
- **`3` · LEGEND（`KESTREL-03`）** —— `108s` 标准样条配速 · `×1.35` 分数倍率

### 3 种飞机涂装（`game/src/aircraft.js`）

标题画面用 **`Q` / `E`** 或点击选择；动态重绘机身、机翼条纹、翼梢小翼、襟翼、尾鳍、轮罩与螺旋桨尖，并显示在标题、HUD 与胜利报告：

- **SCARLET CREST** —— 猩红、暖奶油、午夜海军蓝与熔金
- **ALPINE TEAL** —— 高山蓝绿、冰川象牙、深峡湾与旭日金
- **TWILIGHT VIOLET** —— 黄昏紫、航空银、黄昏靛蓝与极光青

### 飞行系统与活世界

- **街机真实飞行物理与燃油：**速度相关升力、失速抖振与低头、协调压坡转弯、油门与减速板配动画襟翼、油门联动燃油消耗（32 个星光拾取补油，低油警告与 `FUEL EXHAUSTED` 发动机停车失败）、峡谷掠飞与悬崖近失计分、判定式山巅触地遥测（速度、下沉率、对准、S/A/B/C 评级）。
- **动态暴风峡谷与 PAPI 山巅跑道：**第 2 段冲入阴沉雷雨云，带 3D 斜雨丝、驾驶舱座舱盖雨滴丝、闪电与雷声、侧风阵风；第 3 段冲出云层上 4 灯 PAPI 引导的山巅跑道，带黄昏胜利烟花。
- **手工程序化黄昏世界与 WebAudio 音景：**有机凹凸贴图山谷、雕刻的雪冠高山山脊、斑驳反射的落日河、5,800 棵落地多色松树与河岸巨石、分层积云/卷云/河雾云、体积落日神光、闪烁星星与流星、6 群 V 字鸟、9 个热气球、两个照明高山村落（*Jinyun Hamlet* 与 *Upper Bend*，带石灯笼河桥与烟囱烟）、双悬崖瀑布，以及 100% WebAudio 合成的飞行/风暴/奖牌音频。

### 源码布局

- `game/index.html` — 页面标记、量化标题画面（深度条、3 段与天气锋面卡、对手档、涂装与改装选择器、12 功绩预览）、玻璃 HUD（生效改装面板、段间改装选择器、锋面/风药丸）与胜利报告清单
- `game/src/manifest.js` — 世界数量、3 段、**3 个天气锋面**、**9 项机身改装**、3 档对手、3 种涂装、12 项功绩与存储键的单一事实源
- `game/src/main.js` — 游戏循环、标题配装控制、选段（`4/5/6`）、改装递进（`7/8/9`）、相机与功绩/档位/涂装接线
- `game/src/feats.js` — **12 项功绩奖牌系统**与 localStorage 生涯记录（实时事件钩子、奖励计分、HUD 提示/计数、标题与胜利清单）
- `game/src/rival.js` — **3 档幽灵对手配速**（`ROOKIE` / `ACE` / `LEGEND`）、Catmull-Rom 3D 竞速样条、双尾迹、实时时间分段与超越计分
- `game/src/physics.js` — 飞行动力学、改装修正叠加、失速抖振、3 个天气锋面与风暴阵风、上升热气流、油门联动燃油、峡谷掠飞、悬崖近失、襟翼与判定式山巅降落
- `game/src/rings.js` — 12 个带空心 rim 光晕的熔金环、3 条命名段、`PERFECT` 连击、32 个星光拾取与 8 根上升螺旋热气流柱
- `game/src/world-life.js` — 6 群 V 字鸟、9 个燃烧器照明热气球、2 个照明高山村落与拱形灯笼河桥、2 道悬崖瀑布与流星
- `game/src/hud.js` — 航空玻璃 HUD、天气锋面与生效改装横幅、段间改装选择器、航线小地图 + 高程条、PAPI 下滑道条、风暴座舱盖雨滴画布与铆钉 5 表驾驶舱
- `game/src/terrain.js` — 程序化高山高程场、各向同性凹凸贴图、雕刻远峰、落日河、5,800 棵松树、分层云、暴风峡谷锋面与 PAPI 照明跑道
- `game/src/aircraft.js` — 雕刻高翼丛林特技飞机配 **3 种可选涂装**、RPM 螺旋桨模糊、襟翼、导航光晕、翼尖蒸汽丝带与地面阴影
- `game/src/effects.js` — 太阳镜头光晕与神光、可切换特技航展烟（`X`）、环冲击波与山巅庆祝烟花
- `game/src/audio.js` — WebAudio 合成发动机嗡鸣、风/雨、雷声、环琶音、改装铃声、功绩解锁铃、近失呼啸、烟雾阀与胜利号角
- `game/src/shot-staging.js` — 确定性 `?shot=cover|cockpit|title|victory` staging 辅助
- `game/styles.css` — 航空玻璃 HUD、改装与天气锋面面板、功绩清单与响应式模态样式

Three.js 本地 vendored 于 `game/vendor/three.min.js`；游戏零网络请求。

## 玩法

桌面浏览器打开 `game/index.html`。无构建、无服务器、无网络。

- **标题画面：** **1 / 2 / 3** 选对手配速档（`ROOKIE` / `ACE` / `LEGEND`）· **4 / 5 / 6** 直接启动任意一段（选段）· **7 / 8 / 9** 选第 1 段飞行前改装 · **Q / E** 循环飞机涂装 · **Enter** 或点击起飞
- **飞行中：** **W/S** 俯仰 · **A/D** 压坡与转弯 · **Shift** 油门加 · **Space** 减速板与襟翼 · **7 / 8 / 9**（或点击）选空中第 2 / 第 3 段改装 · **鼠标**轻柔飞行转向 · **X** 循环航展烟 · **C** 追逐 / 铆钉驾驶舱视图 · **P** 暂停 · **R** 重开 · **M** 静音

## 提交（make.fun 程序）

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts`（Node 22）把 `game/` 与 `screenshots/` 复制到输出目录，并用 `vendor/makefun-game.ts` 里 vendored 的 make.fun 库写 `dossier.json`。

## 截图

游戏真实渲染图，可用 `game/index.html?shot=cover|cockpit|title|victory` 复现：

1. `screenshots/1-cover.jpg` — 英雄 3/4 追逐视图，**SCARLET CREST** 压坡进入晶莹熔金环 4，**☀ Valley Breeze** 下，**ACE** 幽灵对手 `KESTREL-02` 在右上方干净掠过，`AIRFRAME REFITS 1/3`（`LIGHT FRAME`），热气球、V 字鸟、照明村落、热气流柱、深红金烟与完整 HUD（`FEATS 04/12`、`PERFECT ×3`）。
2. `screenshots/2-cockpit.jpg` — 第 2 段 **Storm Gorge**（`⛈ Storm Front · 18 kt`）铆钉 5 表驾驶舱带背光告警灯（`STORM | SMOKE | RIVAL`）、座舱盖雨滴、斜 3D 雨丝、不遮 HUD 文字的分叉峡谷闪电、前方干净的环 6、右 rim 外的 `KESTREL-02` 与 `AIRFRAME REFITS 2/3`。
3. `screenshots/3-valley.jpg` — 量化标题与配装卡停靠左侧，**ALPINE TEAL** 山谷全景上显示全部 3 段及明确天气锋面与风、3 档对手与记录、3 种涂装、第 1 段改装选择器（`7/8/9`，共 9 项改装）与 12 功绩终身跟踪。
4. `screenshots/4-victory.jpg` — 山巅跑道终章，**TWILIGHT VIOLET** 涂装在雕刻雪冠高山峰与黄昏烟花下，旁有 S 评级报告卡、3 列 **Refits Taken** 汇总与 12 功绩清单（`11 / 12 UNLOCKED`）。

---

<sub>参赛于 [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
