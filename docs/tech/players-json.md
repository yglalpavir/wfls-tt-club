# `data/players.json` 统一球员档案格式

本文档说明 `data/players.json` 的完整数据结构、各字段的取值形式、在站点各功能中的用途，以及相关的兼容与生成规则。本文档与 `wtt_data/*/score-log-*.json` 等 WTT 模拟数据无关，仅针对社团站内核心球员档案。

---

## 1. 文件位置与加载方式

- 路径：`data/players.json`
- 加载：`js/common.js` 中的 `loadPlayers()` 负责读取（唯一数据源，无回退文件；失败时页面显式报错）。
- 其余数据文件会**以本文件为事实来源**派生：
  - `initialScoresData`：由每位球员的 `initialScore` + 顶层 `baseDate` 生成（见 `js/score-engine.js` 的 `loadInitialScores()`）。
  - `playerTagsData`：由每位球员的 `tags` / `honors` 生成（见 `js/common.js` 的 `loadPlayerTagsData()`）。
  - `membersData`：由 `role` 非空的球员生成（见 `js/common.js` 的 `loadMembersData()`）。

---

## 2. 顶层结构

```json
{
  "version": 1,
  "baseDate": "2026-03-01",
  "players": []
}
```

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | :---: | --- |
| `version` | `number` | ✅ | 档案结构版本号，当前为 `1`。 |
| `baseDate` | `string` | ✅ | 初始积分基准日，格式 `YYYY-MM-DD`，即所有球员 `initialScore` 对应的基准快照日期。 |
| `players` | `Player[]` | ✅ | 球员档案数组。 |

---

## 3. 球员对象字段（`players[]` 每一项）

一个完整的球员对象示例：

```json
{
  "uid": 10000,
  "name": "陈瑜萱",
  "pinyin": "Chen Yuxuan",
  "aliases": [],
  "initialScore": 2000,
  "tags": ["25-26年副社长", "校队成员", "大满贯"],
  "honors": ["校乒赛2025单打冠军", "校乒赛2026团体冠军"],
  "role": "社长",
  "grade": { "enroll": 2024, "graduate": 2027 },
  "qq": "3152269031",
  "description": "统筹社团事务",
  "status": "active"
}
```

### 3.1 `uid` — 球员唯一编号

| 项 | 值 |
| --- | --- |
| 类型 | `number`（整数） |
| 约束 | 全站唯一；正则 `^\d{5,}$`（至少 5 位数字，当前从 `10000` 起）；`tools/build_players.js` 会校验唯一性与格式。 |
| 用途 | 个人主页地址参数 `player.html?uid=10000`；`getPlayerByUid()` 按此建立 `uidIndex` 索引。 |
| 注意 | 由构建脚本按 `initialScore` 降序（同分按姓名拼音升序）自动稳定分配，勿手动重复。 |

### 3.2 `name` — 规范姓名（主键）

| 项 | 值 |
| --- | --- |
| 类型 | `string` |
| 约束 | 全站唯一；唯一用于跨文件关联（`score-log.json` 中的姓名都要与其一致）。 |
| 用途 | 排名数据 `'姓名'` 字段的规范名；`nameIndex` 主键；比赛记录归一化基准（`normalizePlayerName()`）；积分计算/统计的匹配键。 |

> 注意：`name` 是全站积分系统的"事实来源"。`score-log.json` 中出现且不在 `players.json` 的姓名会被视为"无档案球员"（无 uid、无初始积分），`loadInitialScores()` 会给其赋予 `DEFAULT_INITIAL_SCORE`（默认 1300）。

### 3.3 `pinyin` — 拼音人名（英文界面显示）

| 项 | 值 |
| --- | --- |
| 类型 | `string` |
| 格式 | 姓（全大写）+ 名（首字母大写）、空格分隔的护照式拼法（如 `CHEN Yuxuan`）；同姓名区分档（`张宸瑞1`/`张宸瑞2`）共用同一拼音 `ZHANG Chenrui`。 |
| 用途 | 语言切换为 English（`wfls-lang.v1` = `en`）时，所有展示层的球员姓名替换为该字段：`playerDisplayName()`（`js/common.js`）统一出口，供 `linkPlayerName()`、排名表、个人主页、成员卡片、积分明细弹窗、图表标签/图例、签表卡面等使用。搜索（全站搜索、season-review 签表/每日图 chips、draws-viewer 签表搜索）同时匹配原始姓名与拼音。 |
| 约束 | **仅展示层**——数据键（score-log 姓名、积分快照 `'姓名'`、URL 参数、`data-*` 属性）一律保持 `name` 原始中文姓名；字段缺失或球员无档案时回退显示原名。`ci_validate.py` 不强制要求该字段。 |

### 3.4 `aliases` — 别名数组

| 项 | 值 |
| --- | --- |
| 类型 | `string[]`，可为空数组 |
| 用途 | 
- 全站搜索时作为额外的匹配关键词（`js/common.js` 的 `performSearch`；`js/personal-stats.js` 的拼音/模糊搜索）。
- `buildPlayerIndexes()` 会把每个别名写入 `nameIndex`，使 `getPlayerByName(别名)` 也能找到对应球员。
- 建议：写入曾用名、英文名、昵称、易错拼写等，便于模糊检索时命中。 |

> 当前 `tools/build_players.js` 初始生成时为 `[]`，需手动维护补充别名。

### 3.5 `initialScore` — 初始积分

| 项 | 值 |
| --- | --- |
| 类型 | `number` |
| 约束 | 无数据时默认取 `DEFAULT_INITIAL_SCORE`（默认 1300）；积分地板 `SCORE_FLOOR` 为 1200。 |
| 用途 | 构建 `initialScoresData.initialScores`（姓名 → 分）映射，是积分引擎所有赛季计算的基准（见 `js/score-engine.js` 的 `getSeasonStartScores()`、`js/personal-stats.js` 的 `getApproxScoreAtDate()` / `computeDailyScoreHistory()` 等）。 |

> 说明：该字段由一次性迁移脚本 `tools/build_players.js` 从旧版初始积分表写入（迁移已完成）；旧版扁平文件已退役。

### 3.6 `tags` — 标签数组（可选）

| 项 | 值 |
| --- | --- |
| 类型 | `string[]` |
| 用途 | 
- 标签过滤：`data/personal-stats.html` 顶部「按标签筛选」，`js/personal-stats.js` 使用 `TAG_MERGE_RULES` 合并显示标签。
- 球员个人主页、个人数据页展示归类徽章。
- 全站搜索、个人数据搜索的匹配维度。 |
| 约定 | 标签名建议语义化（如 `校队成员`、`26-27年社长`），不限制数量；`loadPlayerTagsData()` 由 `tags`/`honors` 直接构造 `{ name: {tags, honors} }`。 |

> 显示层存在**标签合并规则** `TAG_MERGE_RULES`（`js/personal-stats.js`）：例如 `'社长/副社长'` 聚合了多个原始标签（`26-27年社长` 等），合并仅影响「标签筛选」的展示入口，不影响底层数据。

### 3.7 `honors` — 荣誉数组（可选）

| 项 | 值 |
| --- | --- |
| 类型 | `string[]` |
| 用途 | 在 `player.html` 个人主页与个人数据卡中以奖章徽章展示；首个荣誉带皇冠图标（`wtt_personal_stats.js` 中亦有使用）。 |

### 3.8 `role` — 职务（可选）

| 项 | 值 |
| --- | --- |
| 类型 | `string` |
| 约束 | `role` 非空 ⇒ 该球员自动出现在社团骨干页 `members.html`（`loadMembersData()` 筛选 `p.role` 非空者）。 |
| 用途 | 骨干卡片角色标签、`player.html` 的角色 chip（`player-role-chip`）、搜索摘要。 |
| 英文 | 同级可选字段 `role_en`（`string`）。英文模式下 `playerRole()` 优先取 `role_en`，缺失回退 `role`（复合职务用 `&` 连接，如 `社长&新高二校队成员` → `President & New Grade-11 School Team Member`）。 |

### 3.9 `qq` — QQ 号（可选，用于头像）

| 项 | 值 |
| --- | --- |
| 类型 | `string`（纯数字字符串） |
| 用途 | 骨干卡片头像走 QQ 头像服务 `https://q1.qlogo.cn/g?b=qq&nk=<qq>&s=640`（`getMemberAvatarHTML()`）；无 `qq` 时头像退化为姓名首字。 | 

### 3.10 `description` — 个人简介（可选）

| 项 | 值 |
| --- | --- |
| 类型 | `string` |
| 格式 | 支持 `\n` 换行；也可包含 `**加粗**`（见 `renderAllMembersPage` 使用 `formatExcerpt` 渲染）。 |
| 用途 | 骨干页卡片描述、全站搜索的匹配文本、`player.html` 档案区。 |
| 英文 | 同级可选字段 `description_en`（`string`）。英文模式下 `playerDescription()` 优先取 `description_en`，缺失回退 `description`。 |

> **`tags` / `honors` 不要加 `_en`**：这两个数组的值是显示层字典（`ptag_*` / `phonor_*`）的查表键，同时也被标签筛选与 `personal-stats` 的标签合并规则按原值引用。翻译只发生在 `playerTagLabel()` / `playerHonorLabel()` 的显示结果上，数组本身保持中文。

### 3.11 `status` — 在校状态

| 项 | 值 |
| --- | --- |
| 类型 | `string` |
| 枚举 | `"active"`（在校）或 `"alumni"`（已离校） |
| 用途 | `player.html` 状态徽章 `player-status-chip`（`active` 绿点 / 其余按 Alumni 处理）；`tools/build_players.js` 初始写入 `"active"`。 |

> 除 `active` / `alumni` 外的任意值都会被当作 `alumni` 处理（`js/player-page.js`：`player.status === 'active' ? active : alumni`）。

### 3.12 `grade` — 年级（可选）

| 项 | 值 |
| --- | --- |
| 类型 | `object`，形如 `{ "enroll": 2024, "graduate": 2027 }` |
| 字段 | `enroll` 入学年份（int）、`graduate` 毕业年份（int），均用四位数年份 |
| 约束 | 可选，缺失即不显示。存在时 `ci_validate.py` 校验两者为整数、且 `0 ≤ graduate - enroll ≤ 6`（跨度上限 `GRADE_MAX_SPAN`，超出视为录错）。 |
| 用途 | `player.html` 档案头 meta 行的年级 chip（`player-score-chip` 样式， Graduation Cap 图标）；`data/api/players.json` 原样透出。 |
| 英文 | **无 `_en` 兄弟字段**。显示文本由 `playerGrade()`（`js/common.js`）按当前语言套 i18n 模板 `pp_grade_fmt` 拼装：中文 `{e}级{g}届`，英文 `Class of {g}`。年份取自数据、模板不含硬编码年份，因此回填全体球员时无需再改 i18n 词典。 |

> **为什么存结构化对象而不是 `"24级27届"` 这样的字符串**：全站要求 EN 模式零中文，而「级/届」是中文。若存字符串，就得为每名球员各手写一份 `grade_en`，漏写一份即在英文界面漏出中文；存结构化对象则由代码统一拼装，新增/回填零维护。附带好处是按级排序或筛选（如「26 级新成员」）可直接比较数值，无需正则解析。

> **当前状态**：`players.json` 现有 57 名球员均已带 `grade`（2024 级 11 人、2025 级 35 人、2026 级 11 人），页面上正常显示年级 chip；新增球员按上表格式逐人补写即可。

### 3.13 `visible` — 前台可见性（可选）

| 项 | 值 |
| --- | --- |
| 类型 | `boolean` |
| 约束 | 可选，缺失等同 `true`；存在时必须是布尔（`ci_validate.py` 校验，并统计隐藏人数）。 |
| 用途 | `false` = **档案暂不在前台展示**。过滤点：排名行与时间线（`isRankingRowHidden()` / `isProfileActivePlayer()`，`js/score-engine.js`：名次编号按公开名单连续，隐藏者整行不出现）、数据可视化/个人数据页的球员列表与选择器（`getAllPlayers()`、`getAllPlayersForPersonal()`）、个人主页（`getPlayerByUid()` 返回 `null`，`player.html` 显示「未找到该球员」）、首页核心成员卡（`loadMembersData()`）、`submit.html` 姓名候选、`data_scale.html` 成员计数、公开 API（`data/api/players.json`，见 `tools/recompute_rankings.js`）。 |
| 恢复 | 删掉该键或改回 `true` 即可：数据本身不删，`uid` 不变，已有外链与积分不受影响。 |
| 英文 | 无 `_en` 兄弟字段（纯逻辑开关，不显示）。 |

> **只影响展示层，不影响算分**：`initialScoresData` 与引擎口径仍收录隐藏球员的 `initialScore`、仍照常重放他的比赛记录（别人的比分、衰减权重不受影响）——只是他自己不出现在任何前台列表里。**有战绩也一样隐藏**：排名行按 `isRankingRowHidden()` 过滤（`buildRankedSnapshotRows()` 与两个实时行生成器），所以隐藏球员打过的比赛不会让他出现在排名表/时间线上，也不会占用其他球员的名次编号；比赛记录照录不误，等他该公布时删掉 `visible` 即可一次还原。注意主客双方是两个人：他赢的那场对**对手**照样算分（对手的排名会真实变化）。

### 3.14 `joinDate` — 首次加入积分系统日期（可选）

| 项 | 值 |
| --- | --- |
| 类型 | `string`（`YYYY-MM-DD`） |
| 约束 | 可选，**缺失等同「建档即在」**（不写 = 从 baseDate 起就在系统里）。`ci_validate.py` 校验：合法日期、不早于顶层 `baseDate`、不晚于今日、且不得晚于该球员 score-log 首现日期（含双打逐成员拆分）。 |
| 用途 | 早于该日期的**时间性视图**不出现该球员：赛季初节点（`buildSeasonInitialNode()`，按 `season.startDate`）、全部快照行（`buildRankedSnapshotRows()`，按快照日）、实时行（两个 `calculateRealtimeRanking*`，按今日）、时间线图表的积分兜底（`club_race.js` 帧、`data-viz.js` `getPlayerRankAtSnapshot()` 名次池）——统一经 `isPlayerNotYetJoined(name, dateStr)`（`js/common.js`）判定、由 `isRankingRowHidden(name, dateStr)` 第二参接入。加入前的历史快照因此不留 0 场占位行，名次编号按公开名单连续（与 `visible:false` 同语义）。 |
| 恢复 | 删掉该键即可：加入日之后的一切视图不受影响，删键前的历史节点立即把该球员放回（数据从未删过）。 |
| 英文 | 无 `_en` 兄弟字段（纯逻辑开关，不显示）。 |

> **与 `visible`（§3.13）的区别**：`visible:false` 是**开关**（现在到以后都不展示）；`joinDate` 是**时间维度**（加入日之前不展示、之后照常展示）。新成员「先建档、后加入」用 `joinDate`；档案暂不公开用 `visible:false`；两者可叠加。
>
> **只影响展示层，不影响算分**：`initialScoresData` 仍收录其 `initialScore`、比赛记录照常重放——joinDate 只过滤**行生成**（见上表），不进任何积分重放路径，其他球员的比分与名次编号在加入日之后的快照完全不受影响。注意 `getClubFirstAppearanceDate()`（按 score-log 首场过滤时间线曲线）是另一条既有守卫，与 joinDate 互补：前者管「首次上场前的曲线点」，joinDate 管「加入前的名单行」。
>
> **维护**：新增球员在首次入库（score-log 首条记录）当日补写 `joinDate`，或日后一次性回填；首次参赛日期可先用 `getPlayerFirstAppearanceDate` 口径（score-log 首现）预填——校验规则保证两者不会矛盾。

### 3.15 `hand` / `grip` / `style` — 持拍手 / 握板方式 / 打法（可选，自由文本）

| 项 | 值 |
| --- | --- |
| 类型 | `string`（自由文本，如「右手」「横拍」「弧圈结合快攻」；三键独立填写） |
| 约束 | 可选（2026-11 起新建档建议留空串占位）。`ci_validate.py` 只校验「存在时须为字符串」——**取值不做白名单**，空串与缺失同义。 |
| 展示 | **只在个人页（player.html）头部信息条展示**，且**空值整块省略**：`renderPlayerHeader()` 经 `playerHand()` / `playerGrip()` / `playerStyle()`（`js/common.js`）读取，非空才渲染对应 chip（图标：`fa-hand` / `fa-table-tennis-paddle-ball` / `fa-bullseye`）。排名行、球员列表、会员卡等其余视图不展示。 |
| 英文 | 可带 `hand_en` / `grip_en` / `style_en` 同级字段，英文界面优先显示，缺失回退中文原文（与 `role_en` / `description_en` 同模式）。 |

> **只影响展示层，不影响算分**：三键不进任何积分/排名/搜索路径；`data/api/players.json` 会透出非空值（只读公开 API）。删除键或清空值即可从页面消失。

---

## 4. 数据结构与上游/下游依赖

```
                data/players.json（唯一数据源；旧版扁平文件已于 2026-09 退役）
                                          │
                    ┌─────────────────────┼─────────────────────┐
                    ▼                     ▼                     ▼
            积分引擎/排名            会员展示               搜索
            score-engine.js /       common.js             common.js / personal-stats.js
            ranking.js 等           loadMembersData        performSearch / 拼音模糊搜索
```

---

## 5. 兼容与回退

- `loadPlayers()` 读取 `players.json`；若解析失败或结构异常（`!Array.isArray(players.players)`），会置空 `playersData` 并返回 `false`，调用方显示可见错误。
- `players.json` 是唯一数据源，**没有回退文件**：`initialScoresData` / `playerTagsData` / `membersData` 全部由它派生（旧版 `data/_legacy/` 回退分支已于 2026-09-13 从前端移除）。

---

## 6. 维护与写入约束

| 关注点 | 约束 |
| --- | --- |
| 新增球员 | 手动为该球员补 `uid`（5 位以上唯一数字）、`name`、`pinyin`（英文界面显示用）、`initialScore`、空数组 `tags`/`honors`/`aliases`、`status:"active"`；`grade`（年级）如已知则一并补 `{ "enroll": <入学年>, "graduate": <毕业年> }`，未知则留空；需要「先建档、后公布」时加 `"visible": false`，需要「加入日之前的历史快照不出现他」时加 `"joinDate"`（见 §3.13 / §3.14）。 |
| 一致性 | `name` 必须与 `data/score-log.json` 中的 `'胜者'` / `'负者'` / `'对象'` 完全一致，否则该姓名会脱离档案（无 uid、无名下初始积分）。 |
| uid 校验 | `tools/build_players.js`（一次性迁移脚本）内含 `/^\d{5,}$/` 与唯一性校验；不建议手工改动已存在的 `uid`，避免破坏 `player.html` 外链。 |
| 别名 | 建议随角色变更补充 `aliases`，让英文名/曾用名也能被搜索命中。 |
| 生成 | 若需从旧数据重建，删除 `data/players.json` 后运行 `node tools/build_players.js`（注意脚本默认拒绝覆盖已存在的目标文件）。 |