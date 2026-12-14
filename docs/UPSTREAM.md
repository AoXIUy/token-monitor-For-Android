# 来源与共享代码

本项目是 [Javis603/token-monitor](https://github.com/Javis603/token-monitor) 的 Android 只读客户端独立工程，保留原作者 Javis 的 [MIT 版权声明](../LICENSE)。桌面端、Agent、Hub 部署与服务端能力继续以主线项目为准。

Android 源码从现有工作区的 `android/` 提取，初次提取版本为 **1.0.5 / versionCode 6**；当前版本以 `app/build.gradle` 与 `package.json` 为准。提取时源工作区提交为 `f945fba0dc70f6772c4f3173327b05e368937c0f`。这是本次本地源快照标识，不表示该提交一定存在于主线 GitHub 仓库。提取不包含源工作区未提交的桌面端或 Linux Agent 改动。

1.1.0 将主线 v0.84/v0.85 的 Android 适配从源工作区提交 `b8bd88e804a7998665f2e8e56fb7108898c1b9da` 整合至独立仓库，主线上游版本为 v0.85.0（`d7fd7db7`）。只移植 Android 展示模型、界面、必要共享模块和回归用例，保留本仓库的 GitHub 自动更新、界面改进与发布流程。独立仓库的发布提交由 `release-metadata.json` 记录，与源工作区提交分别标识。

## 共享模块

2026-12-14 增量同步与适配主线 `v0.109.0`（**`2d2062ffa11dd8c5b7609eac2f61283a55380fa2`**）：逐一核对全部 62 项上游提交，逐字节同步 3 个发生上游更新的共享计算模块（`src/shared/currency.js` `@ ad3f1881` 新增土耳其里拉 `TRY` / `₺`、`src/shared/clientCatalog.js` `@ 046b02de` 将 `claude` 客户端名称统一为 `Claude`、`src/shared/fixedPeriodRanges.js` `@ d1ac436f` 保留混合实时分页与历史汇总时的显式未分类 Token 并导出 `attributionComponents`），其余 10 个既有共享模块无上游变更并保持逐字节 SHA-256 一致；原生微件标签白名单 `WidgetLayoutPolicy.java` 已将 `claude` 映射为 `Claude` 且无新增客户端 ID（补充 `WidgetPolicyChecks` 回归校验）。完成全部只读客户端适配与边界核验：
- 适配主线 `#1889`、`#1921`、`#1954`、`#1963` 全新共享订阅结构（严格只读消费 `GET /api/subscriptions`，永不发送 `PUT /api/v2/subscriptions` 写入请求）：`app/src/main/assets/model.js` 新增 `subscriptionPresentation()` 并增强 `subscriptionAmount()`，支持多段方案历史（`periods[]`，向后兼容旧版无 `periods` 顶层字段）、自定义服务名称/色值/64×64 PNG 图标（严格校验 `#RRGGBB` 色值与 PNG `IDAT`/`IEND` 结构，拒绝远程 URL 与 SVG）、未绑定账户自定义名称（`bindingMode: 'none'` + `customAccountName`）、充值到账额度换算（`creditAmountMinor` / `creditCurrency`）以及已结束方案状态；`LimitsView.tsx` 同步呈现自定义服务视觉标识、可展开「方案历史（N 段）」明细、充值记录到账额度，并将 Z.ai 订阅服务显示为 `Z.ai / GLM`；
- 适配主线 `#1898` 土耳其里拉（`TRY` / `₺`）、`#1930` Claude 统一命名、`#1943` / `#1944` 桌面提供商方案名称简化（`limitAccount()` 自动去除 Muse Web 的 `Muse ` 前缀以及 Z.ai 含旧版 `accountLabel` 回退的 `GLM Coding ` 前缀），以及 `#1981` / `#1989` 总览用量分布按模型与项目直达相关会话并跳过无匹配会话的空链接；
- 核验主线 `#1926`（离线设备保留的 `stale: true` 额度继续由 `limitHasHistory()` 保留展示并标记为“数据过期”）、`#1908`/`#1919`（OpenCode Go OAuth 额度）、`#1949`（Grok Build 新版 CLI 额度）、`#1977`（Qoder 无组织时的个人积分）、`#1972`（Claude Cowork 会话标题与项目文件夹）、`#1915`（Orca Antigravity ACP）、`#1927`（Oh My Pi 实时速率）以及 `#1969`/`#1905`/`#1970`（Hub SQLite WAL 与 Worker 固定区间分页复用）均通过既有只读 Hub `GET` 接口自动兼容。桌面端订阅编辑器与 `PUT /api/v2/subscriptions` 写入、Edge Dock 多屏、Windows 亚克力与签名/安装包精简、macOS 小组件与 iCloud 同步以及本地 Antigravity 会话详情读取（Android 已通过分支 Node Hub 在线对话能力提供远程只读查看）属于桌面端、写入端或服务端实现，不改变 Android 只读 Hub 边界。

2026-12-08 增量同步与适配主线 `v0.107.0` + `v0.108.0`（**`ef5387ae6b5f3fb0a00cbf2343cf9f18bdf1d7d4`**）：逐一核对全部 25 项上游提交，确认 `docs/upstream-files.json` 跟踪的 13 个共享计算模块（含 `src/shared/clientCatalog.js`、`src/shared/sessionLive.js`、`src/shared/limits/balanceDisplay.js` 与 `src/shared/limits/historyModel.js`）均无上游变更并保持逐字节 SHA-256 一致，且 `clientCatalog.js` 与原生微件标签无需调整（新增 `WidgetPolicyChecks` 回归校验）。完成全部只读客户端适配与边界核验：
- 适配主线 `#1888` Antigravity 受限 5 小时额度显示：`app/src/main/assets/model.js` 在 `limitWindows()` 的分组重组逻辑中判断同组 `weekly` 窗口是否严格达到 `usedPercent === 100` 且 `showMeter !== false`；当且仅当满足该条件，且同组 `session` 窗口 `showMeter === false`、无独立 `resetsAt` 且 `resetDescription` 以 `'You have hit your weekly limit, the 5-hour limit does not currently apply.'` 开头时，在不修改 Hub 原始快照的前提下将该 5 小时展示副本映射为耗尽读数（`showMeter: true`、`remainingPercent: 0`、`usedPercent: 100`、`resetDescription: ''`），其余缺数停用窗口继续保留原提示；
- 核验主线 `#1876` Codex 加购点数余额兼容：Codex OAuth/RPC 新增的非计量 `credits` 窗口（`currency: 'CREDITS'`、`showMeter: false`、正数余额 / 显式 `0` 余额 / `detail: 'Unlimited'`）经由既有 `MonitorModel.quota()`、`balanceDisplay.js`、`limitHasHistory()` 与 `LimitsView` 准确展示为 `xxx.xx 积分` 或 `无限额`，并通过 `WidgetPolicyChecks` 确认 `showMeter: false` 不会触发原生微件百分比推算；
- 桌面端仪表板功能与外观优化（`#1778` 趋势按工具/模型筛选、`#1864` 用量条分段、`#1863` 打开即享 5 分钟实时速率、`#1874` 工具会话数与运行态、#1878 浮动滚动条、#1879 拓扑卡片移动动画、#1862 ERNIE 品牌图标、`#1848`/`#1882` Win10 拖拽还原）、桌面 Edge Dock / Codex Hover 交互（`#1871`、`#1873`）以及采集器/Agent/`tokscale` 修正（`#1858`、`#1869`、`#1881`、`#1890`、`#1892`、`#1857` Worker 文档）均属于桌面界面、采集端或服务端配置，不改变 Android 只读 Hub 边界。

2026-12-06 增量同步与适配主线 `v0.106.0`（**`21ef1f474176f690d6178853687f6a6dc0cadc0f`**）：逐一核对全部 23 项上游提交，确认 `docs/upstream-files.json` 跟踪的 13 个共享计算模块（含 `src/shared/clientCatalog.js`、`src/shared/sessionLive.js`、`src/shared/limits/historyModel.js` 及配额窗口标签/规则）与 `GET /api/stats`、`/api/subscriptions`、`/api/sync/settings/limitAccountPresentation` 等只读 Hub 接口均无上游变更，并完成相关只读客户端适配与边界核验：
- 适配主线 `#1803` / `#1844` 按提供商记忆额度历史周期偏好：`LimitsPrefs` 新增只读本机字段 `historyWindows`（仅在客户端与 Android `SharedPreferences` 的 `limits-prefs` 间同步持久化，永不上传 Hub），`nativeState.js` 与 `MainActivity.java` 均通过 `sanitizeHistoryWindows()` 限制最多 64 个合法提供商键名（小写过滤并拒绝原型链键）、剔除非字符串/控制字符/超长键（上限 400 字符）；`LimitsView.tsx` 与 `QuotaHistoryPreview.tsx` 为每个提供商务实记忆并恢复上次选中的额度历史窗口；
- 核验主线 `#1825`（Volcengine arkcli 个人与 Coding Plan 额度）及 `#1841`（阿里云 Token Plan 团队版 Cookie 周期重置倒计时）通过既有 Hub `GET /api/stats` 标准化窗口字段在 Android 额度页自动呈现；
- 桌面端主窗口底栏实时速率浮卡（`#1839`、`#1853`、`#1856`，Android 已在会话详情页独立提供 `SessionRealtime` 五分钟速率曲线）、桌面代理环境变量传递（`#1809`）、Antigravity 增量 `tokscale` 同步及空闲目录监听防抖（`#1834`、`#1840`）、Edge Dock / Notch 动画与 macOS 原生波形/Space 行为（`#1833`、`#1836`、`#1837`、`#1843`、`#1849`、`#1855`）、Claude 桌面凭据提取以及官网 `site/` 变更均属于桌面端、macOS 或官网工程实现，不改变 Android 只读 Hub 边界。

2026-12-05 增量核对与对齐主线 `v0.105.0`（**`9c63e554b7e901b27e4487b86364e349fdf20455`**）：逐一核对全部 12 项上游提交，确认 `docs/upstream-files.json` 跟踪的 13 个共享计算模块（含 `src/shared/clientCatalog.js`、`src/shared/sessionLive.js` 及配额窗口标签/规则）与 `GET /api/stats`、`/api/subscriptions`、`/api/sync/settings/limitAccountPresentation` 等只读 Hub 契约均无上游变更，且 `src/shared/collector.js`、`watchPolicy.js`、`sqliteReadOnly.js` 与 `opencode/session.js` 的采集防抖与本地只读查询优化属于桌面采集层，不涉及 Android 客户端闭包。核验全部用户向改动在 Android 端的适用边界：
- 侧边栏（Edge Dock）悬浮/点击内联 14 天额度历史展开（`#1810`）面向桌面边栏卡片；Android 额度页已支持点开单账号的 [QuotaHistoryPreview](ui/src/components/QuotaHistoryPreview.tsx) 趋势与 14 天用量预览；
- 启动时额度等待占位（`#1829`）与系统浅/深色外观启动初始化（`#1831`）在 Android 端已有原生与前端对应保障：`App.tsx` 在首个 `stats` 快照到达前保持连接等待态、不会误显示额度“读取失败”，`MainActivity.onCreate()` 在加载 WebView 前同步调用 `ThemePolicy.resolve(DisplayPrefs.theme(this), isSystemDark())` 并通过 `HubNative.initialDisplayPrefs()` 由 `buildInitialMonitorState()` 首帧同步写入文档主题变量；
- macOS Edge Dock / Notch 空闲 GPU 节流与 Space 空间固定（`#1819`、`#1827`）、Antigravity 本机 `tokscale` / SQLite 监听与延迟锚点写盘（`#1820`）、桌面 MiniMax 国际版 Atom 状态页解析（`#1822`，Android 不展示第三方状态页）以及官网预览构建（`site/`）属于桌面端、macOS 或官网工程实现，不改变 Android 只读 Hub 边界。

2026-12-04 增量同步与适配主线 `v0.103.0` + `v0.104.0`（**`e33f3411811400931b71f57d98d992a7da9659ed`**）：逐一核对全部 16 项上游提交，确认 `docs/upstream-files.json` 跟踪的 13 个共享计算模块（含 `src/shared/clientCatalog.js`、`src/shared/sessionLive.js` 及配额窗口标签/规则）均无上游变更并保持逐字节 SHA-256 一致，且 `clientCatalog.js` 无新增客户端 ID（`WidgetLayoutPolicy.java` 无需调整）。完成全部只读客户端适配：
- 支持主线 `#1800` 为 Antigravity CLI 配额行在 `GET /api/sync/settings/limitAccountPresentation` 中新增的只读 `antigravity.planLabels` 映射：`ui/src/nativeState.js` 的 `sanitizeLimitAccountPresentation()` 按与 `labels` 一致的规则（修剪空白、32 个 Unicode 码位上限、拒绝邮箱与 URL、保留显式空字符串 `""` 清空信号、最多 200 项）对 `antigravity.planLabels` 执行校验与保留，非 `antigravity` 提供商上的 `planLabels` 字段直接忽略；`app/src/main/assets/model.js` 的 `limitAccount()` 针对 `provider === 'antigravity' && source === 'cli'` 且具备 `accountKey` 的配额行优先按 `presentation.antigravity.planLabels[accountKey]` 覆盖或显式清空 `planLabel`，未命中使用 Hub 投影的 `provider.planLabel`，`LimitsView.tsx` 与 `OverviewView.tsx` 统一读取 `account.planLabel` 展示并参与搜索；
- 核验主线 `#1784`（Antigravity 无读数或未登录行不再渲染空白每周额度条，且 `LimitsHistoryStore` 按设备隔离无身份 CLI 槽位；跨设备未登录状态合并由 Hub / Worker 聚合输出后自动呈现）；
- 核验主线 `#1794`（`tokscale` 4.24.0 新增 Devin CLI 会话日志与 Desktop SQLite 用量、Antigravity Gemini 4 模型规范名以及 Mistral Vibe 推理 Token 与 3.x 每日历史修正）通过既有 Hub 统计字段与 `clientCatalog.js` 自动呈现。桌面端 `antigravityQuotaSource` 默认 `cli` 采集模式与连接开关、CLI 20 秒超时与 `agy usage --json` 探测、套餐名称写回编辑器（`PUT /api/sync/settings/limitAccountPresentation`）、WorkBuddy 中国版登录（`#1791`、`#1792`）、官网交互演示与 CI 时区计划脚本属于桌面采集、写入或网站工程实现，不改变 Android 只读 Hub 边界。

2026-12-02 增量核对与登记主线 `v0.102.1`（**`a149efa88ec0d667129a7007456beaa5cb410839`**）：逐一核对全部 19 项上游提交，确认 `docs/upstream-files.json` 跟踪的 13 个共享计算模块（含 `src/shared/clientCatalog.js`、`src/shared/sessionLive.js` 及配额窗口标签/规则）均无上游变更并保持逐字节 SHA-256 一致，且只读 Hub 契约（`GET /api/stats`、`/api/subscriptions`、`/api/sync/settings/limitAccountPresentation`、`/api/all-time-projects` 及分支扩展读取端点）无破坏性或新增展示字段变更：
- 桌面端会话环与加载动画降频优化（`#1762`、`#1759`）面向桌面 Electron 高刷屏；Android 自 `1.31.0` 起已对运行中状态胶囊采用静态描边开环圆弧 SVG 渲染且无连续旋转帧重绘，无需重复调整；
- 其余上游变更均为桌面采集器/后台与写入端实现，包括：普通手动刷新优先扫描当日与收集设置迁移（`#1752`、`#1764`）、Antigravity 启动延迟自同步与异步持久化锚点（`#717`、`#1761`）、主页热图缓存复用与会话列对齐（`#1760`、`8b9cb8a4`）、标准液态玻璃默认色调（`8471ae8a`）、额外同步暂停提示及按 Hub 归属作用域清理已共享会话标题（`#1765`、`#1777`）、Live Flow 工作区错开脉冲（`#1774`）、额外 Codex 主目录会话详情读取（`#1772`）、Goose 恢复会话按调用日期归档（`#1776`）、WorkBuddy 中国版登录与 Bailian CLI 遥测设置保留（`#1773`、`#1753`）。上述改动均不涉及 Android 只读客户端行为或原生逻辑变更，依据版本规范无需递增版本号与重发空包，Android 版本保持在 **1.31.0 / versionCode 54**。

2026-12-01 增量同步与适配主线 `v0.102.0`（**`15216847b2006c0b42e87f6e0c8a681cca43b0d9`**）：逐字节同步上游 `src/shared/sessionLive.js`（`cf73a064`，升级运行与结束状态圆环 SVG 路径，共用圆环旋转闭合与对勾标记），其余 12 个既有共享计算模块无上游变更并保持逐字节 SHA-256 一致，且 `clientCatalog.js` 与配额窗口标签无变更（`WidgetLayoutPolicy.java` 无需调整）。完成全部只读客户端适配：
- 总览「用量分布」切换至「模型」维度时，只要模型数量 `> 0` 即始终展示名称搜索栏（不再要求超过 5 项，保持所选周期顶部总计不变，`#1750`），无匹配结果时显示「没有匹配的模型」并提供可点击的「清除筛选」按钮；
- 会话列表状态胶囊对齐 `#1749` 描边 SVG 状态指示：运行中显示静态描边开环圆弧，本轮结束切换为闭合圆环与对勾，等待输入保持双竖线停顿符号，避免低帧率软件渲染下持续 CSS 旋转动画阻塞主线程；
- 核验 `#1457`（Claude 本地斜杠命令与中断不再误标为运行中）及 `#1757`（Mistral Vibe 3.x 统一会话用量恢复）通过既有 Hub 统计字段自动呈现。桌面端跟随系统浅/深色配色重写与透明玻璃默认值下调（`#1601`、`#1758`，Android 已具备 6 套主题与 `auto` 跟随系统）、macOS 小组件外观选项（`#1601`）、Codex 本机切换与活动状态设置（`#1744`）、Widget GPU 模糊剔除（`#1756`）、Copilot 登录弹窗保持验证码（`#1656`）、Edge Dock 失败提供商占位及支出弹窗（`#1742`、`#1747`）、Live Flow 拓扑工具色（`#1745`）、日常增量历史刷新（`#1748`）及 New API 10 秒超时（`#1181`）属于桌面采集或桌面窗口实现，不改变 Android 只读 Hub 边界。

2026-11-30 增量同步与适配主线 `v0.100.0` + `v0.100.1` + `v0.101.0`（**`78df916fbd02ccf01cda636c400f257d4964649c`**）：逐字节同步上游 `src/shared/clientCatalog.js`（`6d13b00b`，仅更新自同步注释，无新增客户端 ID）与 `src/shared/fixedPeriodRanges.js`（自 `src/electron/renderer/fixedPeriodRanges.js` `@ 61032c03` 同步，新增按设备时区的下一自然日边界查找 `nextDeviceDayBoundary()`），其余 11 个既有共享计算模块无上游变更并保持逐字节 SHA-256 一致。完成全部只读客户端适配：
- 当设备或全量统计因负载裁剪了累计项目明细（`allTimeProjectsOmitted` + `stats.allTimeProjectRevisions`）且允许展示项目时，原生侧通过只读端点 `GET /api/all-time-projects`（`MAX_ALL_TIME_PROJECT_PAGES = 32`）按修订号拉取分页索引与原始 `rows` 页数据，由纯 Java `ProjectPagesVerifier` 对逐页原始 `"rows"` 数组拼装后的扁平数组验证 UTF-8 SHA-256 摘要，验证通过后合并至设备与 `allTime.projects` 视图（`#1726`），并在不完整或旧版 Hub / Worker 404 时平滑降级与提示；
- 会话列表与详情在按工具筛选时新增 `MonitorModel.sessionToolSubtotal()` 工具小计卡片（展示工具汇总 Token、占本周期总量比例 `sharePct` 及费用，`#1710`、`#1739`），保持 Reasonix（`#1661`）、不完整汇总及 `tokenDataUnavailable` 场景不混算缺失流水；
- 详情数值（总览分布明细行、会话行/工具小计、会话详情 Token 组成与设备页今日/本月读数）新增「明细 Token 紧凑显示」设置（`compactDetailTokens`，默认保持关闭与历史一致），开启后按紧凑格式展示并支持仅驻留内存的点按临时切换精确千分位数字（`#1650`）；
- 配额告警阈值与视觉层级改为统一使用 `MonitorModel.limitWarning()`：耗尽（`<= 0%` 剩余 / `>= 100%` 已用）显示红色警示，低余量（`< 20%` 剩余 / `> 80%` 已用）显示琥珀色警示，其余维持常规强调色（`#1716`）；
- 核验 Antigravity CLI 与 ACP 上下文用量字段兼容（`#1697`）以及 Hermes 按子代理/时间归组排序兼容（`#1731`）。桌面端 Amp 历史导入、Windows native TCP 表、macOS 小组件 LaunchServices 恢复、`session:listReasonix` 与本机进程扫描优化属于桌面采集或系统集成实现，不改变 Android 只读 Hub 边界。

2026-11-05 从主线 `main` 同步至 **`8b22ae85502ba2fa9c9cf49d4cf99d3dabe99845`**（源码版本 **0.86.0**，包含标签之后的 OpenDesign 功能）。本次适配 OpenDesign 工作区额度、只在手机本地积累的额度历史和余额展示，随 Android **1.4.0 / versionCode 15** 发布；范围及 Android 差异见 [v0.86 适配记录](upstream-0.86.md)。

2026-11-06 增量同步至 **`00effb2b62535afeb9f85874ff349dc278a51bfa`**（源码版本 **0.87.0**，包含标签之后的 MiniMax 与月度托盘提交）。安卓适配 MiniMax Code / API / Token Plan 的独立展示、已确认账户关联、现金消费周期和视频次数 / 无限额窗口，随 Android **1.5.0 / versionCode 16** 发布；详见 [v0.87 适配记录](upstream-0.87.md)。

2026-11-09 增量同步主线 `main` 至 **`eb8cf9d8de2b243deb3f00658ec75440e7dfe880`**（源码版本 **0.88.0**，包含标签之后的 Gemini CLI 提交）。适配 Gemini CLI、Mistral Vibe、Prime Agent、Jcode 的工具展示，Mistral 额度、MiMo 产品及余额明细，以及兼容来源切换后的本地额度历史，随 Android **1.6.0 / versionCode 17** 发布；详见 [v0.88 适配记录](upstream-0.88.md)。

2026-11-10 增量同步主线 `main` 至 **`82e00510cf93fc61415571ccc04d4ab58e68202f`**（源码版本 **0.90.0**，覆盖 v0.89 及 v0.90 标签之后的缓存明细提交）。适配 Hark 额度、Qoder 个人 / 团队积分、会话最近模型、输入缓存命中率与会话明细，以及完整性受控的累计活跃天数，随 Android **1.7.0 / versionCode 18** 发布；范围及验证见 [v0.89 / v0.90 适配记录](upstream-0.90.md)。

2026-11-15 增量同步主线 `v0.93.0`（**`a88c69504b63f5fd7f36f87a32f4c762c7b36120`**）的 `src/shared/clientCatalog.js`（新增 `qodercn` 条目），并同步适配 Qoder 默认合并展示与分开显示开关、本地额度历史观测时间合并、`accountKeyAliases` 自动迁移与多 Hub 已保存连接。

2026-11-16 增量核对与同步主线 `v0.93.1`（**`55cd6bfb0e404cac25ac2ba5590c8a82ca16acbb`**）。完成全部 6 项更新的只读适配核对：New API 作用域令牌（未授予 `usage:read` 时缺失时段支出不捏造零支出）、Muse Web 动态 chunk 路径与刷新兼容、Tokscale 4.23.0 与 OpenClaw 会话/工具归属识别（`clientCatalog.js` 及原生微件标签）、Git worktree 项目合并统计消费、limits 类型声明与桌面 Edge Dock 动画连续性。确认主线 `v0.93.1` 未变更 `src/shared/` 与 `docs/upstream-files.json` 中跟踪的任何共享计算模块（9 个与主线对齐的模块与 `upstream/v0.93.1` 保持逐字节一致，3 个适配/分支保留模块保持各自既有快照与来源无漂移）。

2026-11-16 适配分支版本 **`0.96.0`** 新增的主 Hub 按天 / 按周 / 按月数据使用与项目分析报告功能，随 Android **1.18.0 / versionCode 36** 发布。Android 端保持严格只读 GET 边界，通过 `ConnectionSpec` 白名单端点读取主 Hub 报告列表与结构化/Markdown 报告详情，不发送写入或触发生成请求，也不修改 `src/shared/` 快照闭包。

2026-11-20 增量同步主线 `v0.94.0`（**`5888563c2bc76c02bb3b6e74073daa000d7c1c47`**）的 `src/shared/sessionLive.js`（新增 `sessionWithActivity` 可选 `now` 参数），并完成全部相关只读适配，随 Android **1.21.0 / versionCode 39** 发布：跨设备多账号配额与 `GET /api/sync/settings/limitAccountPresentation` 只读同步（按账号自定义名称与顺序展示、显式空名称清除回退及阿里云百炼 `region` 选区键隔离）、Alibaba Token Plan 区域/方案徽标及桌面微件白名单扩展、总览每日趋势精确 Token 数显示开关（`exactTrendTokens`）、`windows[].productId` 协议兼容及会话上下文行窄屏对齐。

2026-11-21 增量同步主线 `v0.95.0`（**`4a36ad4f487271a5cd2450914a9ce56376295501`**）的 `src/shared/clientCatalog.js`（新增 `junie` 与 `opencodereview` 客户端），随 Android **1.22.0 / versionCode 40** 发布，并同步扩展 `WidgetLayoutPolicy` 桌面微件白名单与前端客户端色调映射（`ui/src/utils/formatters.ts`）；同时核验 `sessionLive.sessionContextWindow` 与 `SessionDetailView` 已兼容呈现 Grok Build、WorkBuddy、CatPaw 的上下文用量与剩余容量，桌面端仅主窗口/外观/采集分组卡片重构与本机性能优化不改变 Hub 只读协议。

2026-11-23 增量同步主线 `v0.95.1` + `v0.96.0`（**`39606ac3453a88dcd6601b7f213dc15798f91548`**）的 `src/shared/limits/windowText.js`（新增 Notion AI 个人 `Standard` 与 `Select` 点数窗口的原始计数明细），随 Android **1.23.0 / versionCode 42** 发布，并完成全部相关只读适配：Notion AI `Standard` / `Select` 点数与桌面微件白名单标签、Devin 额度卡片优先展示匹配登录邮箱（缺失时回退组织名）、Qoder 跨设备站点标识与迁移临时槽位隔离（`model.js` 与 `LimitsHistoryStore`）、Z.ai Team 多项目隔离兼容、Antigravity 分组顺序（含新增服务组别与禁用的保留窗口）及旧版无读数池隐藏、以及每日趋势严格日历日期校验与宽屏等宽折线渲染（`HistoryChart.tsx` 保持“缺失日期不补零”策略与现有测试契约）；桌面端窗口休眠、内存回收、同步地图与 `deployment` 健康字段识别不改变 Android 只读 Hub 边界。

2026-11-24 增量同步与适配主线 `v0.96.1` + `v0.97.0`（**`9d745c106ac5030045dade55c0d1aea279cdcfd7`**），确认 `docs/upstream-files.json` 跟踪的 12 个 `src/shared/` 共享计算模块均无上游变更并保持逐字节校验一致，同时完成全部只读客户端适配：在权威模型 `model.js` 中统一会话按 Token 用量 / 最近活动 / 费用排序（对齐上游 `tokens → recent → cost → key` 并列回退，切换周期或设备时保留当前排序选择）；支持新会话待上报状态（`tokenDataUnavailable: true`）在列表、子代理组与详情首屏先展示 `0` Token 与 `$0.00`，待真实用量到达后立即替换，同时保持非待定缺失字段仍显示为 `—`；核验 Antigravity 关闭本机检测后的纯 OAuth 额度与匿名 RPC 恢复移除兼容，以及 Tokscale 4.23.1 的 Zed 用量、Pi 会话名清除回退与 Kimi Code 响应速度展示。桌面端单项设置重置、Edge Dock 多屏/触发区调整、macOS 休眠材质修复、设置页插件图标与本机采集配置不改变 Android 只读 Hub 边界。

2026-11-26 增量同步与适配主线 `v0.98.0`（**`3ea0ec251a3724622fe21a81ad37eea74570617f`**）：新增从上游 `src/electron/renderer/fixedPeriodRanges.js` 逐字节同步的可移植日历区间与历史回退模块 `src/shared/fixedPeriodRanges.js`（保持浏览器全局 `TokenMonitorFixedPeriodRanges` 与 CommonJS 双导出，零 Node/Electron 依赖，并完成 `docs/upstream-files.json`、`app/build.gradle`、`ui/vite.config.ts` 与 `LocalContentClient.java` 四处白名单注册；其余 12 个既有共享模块无上游变更并保持逐字节 SHA-256 一致）。完成全部只读客户端适配：通过只读端点 `GET /api/fixed-ranges`（按设备修订号读取索引与分页明细，遵循每周一作为 `week` 同步锚点）与 `GET /api/devices`（仅提取已开启历史同步的旧版/Worker 设备的 `history.daily` 汇总回退）支持「昨日」「本周」「近 7 天」「近 30 天」四类跨设备固定统计区间（`#1655`、`#1659`、`#1664`、`#1667`），保留固定区间内已删除/已归档会话状态（`#1660`）与 T3 Code Antigravity ACP 会话标识（`#1658`）；支持顶部统计周期栏自定义固定 3–6 个按钮与顺序持久化（`#1668`、`#1674`）；无标题独立会话在列表回退使用项目名并保留可见会话 ID、详情页保持「工具 · 模型」主标题（`#1678`、`#1680`）；总览「实时会话速览」支持详细/紧凑密度切换、单段简写活跃时长与确认来源设备标识（`#1644`、`#1648`、`#1654`），总览「核心额度速览」完整呈现账户内全部可见配额窗口与重置倒计时（`#1466`），并核验第三方多账号混合大小写键名的自定义排序与命名兼容（`#1645`）。桌面端全量窗口化 `tokscale` 扫描与 Codex 增量扫描加速（`#1651`、`#1665`）、Windows/Linux Chokidar 6 监听（`#1444`）、WSL UTF-8 发行版识别（`#1666`）、Windows 窗口材质与 Win10 圆角模糊修复（`#1642`、`#1669`）、Electron 本机启动区间缓存恢复（`#1662`）及桌面小组件纯色/品牌色外观开关属于桌面采集或系统窗口实现，不改变 Android 只读 Hub 边界。

2026-11-27 增量同步与适配主线 `v0.99.0`（**`49831523e3bbb3ec57ad6d30001306390592c59b`**）：逐字节同步上游 `src/shared/sessionActivityProviders.js`（`3788646c`，正式纳入 `antigravity` 及 `t3Driver: 'antigravity'`，对齐主线并移除原分支来源覆盖）与 `src/shared/sessionLive.js`（`2bec96a5`，ACP 本机临时行在实时租约过期后回退 `idle`），其余 11 个共享计算模块无上游变更并保持逐字节 SHA-256 一致。完成全部只读客户端适配：支持 Antigravity 桌面版、CLI 与 T3 Code ACP 的回合开始/结束状态（`turnEnded`）展示与后台完成通知兼容（`#1689`、`#1693`、`#1695`）；支持 T3 Code 下 Antigravity 与 Kiro 会话按 `t3ThreadId` 与委派关系（`parentSessionId` / `parentClient` / `t3ParentLink`）跨周期与跨设备合并归组及标题展示（`#1675`、`#1679`、`#1681`）；通过 `GET /api/fixed-ranges?deviceId=<id>&daily=1`（按日明细分页上限 `MAX_DAILY_RANGE_PAGES = 64`，兼容旧版命名区间上限 32 页）支持大历史上传下的按日会话/项目明细解码以及 `today` / `month` 被裁剪会话（`sessionDetailsOmitted`）的只读补齐（`#1682`）；在固定统计区间刷新期间保留上一份已完成会话与项目快照并在修订失效时即时剥离未重新授权的会话标题，同时当回退设备经历史记录确认为零用量、零费用时不再隐藏其他已扫描设备的会话与项目明细（`#1685`）。桌面端本机 Codex Work 实验采集与设置重命名（`#1673`、`#1683`）、空闲主进程堆内存回收（`#1688`）及 Windows 连续启动主窗口复用（`#1676`）属于桌面采集或系统窗口实现，不改变 Android 只读 Hub 边界。

独立仓库的 `src/shared/` 带入源工程的可移植计算模块。文件与 SHA-256 校验记录见 [upstream-files.json](upstream-files.json)，新同步文件同时注明上游提交、原路径和必要的导入路径调整。已有 v0.85 快照保持字节内容不变；`limits/historyModel.js` 从上游 renderer 的纯计算模块提取，仅重定位 CommonJS 的 `windowLabels` 导入，浏览器全局与计算语义保持一致。它们在此仓库构成独立依赖闭包，不需要克隆主线才能构建。

这些模块负责工具名称、紧凑 Token 显示、额度金额及窗口文字、活动来源、会话状态、会话分组及设备类型规范化。v0.88 新增 `clientCatalog.js`；v0.90 更新 `limits/windowText.js` 与 `limits/historyModel.js`；v0.93 更新 `clientCatalog.js`（新增 `qodercn`）。前者与固定上游提交字节一致，后者仅保留上述导入路径调整；其余文件保留各自快照与来源。Gradle 把它们复制进 APK；Node 测试与浏览器开发预览直接加载同一份源码，不引入 Electron 或新的 npm 依赖。

更新共享模块时，从对应源版本一次同步必要的闭包，检查 CommonJS require 和浏览器全局依赖，更新校验记录，并运行 `npm run verify` 和 Android 构建 / 仪器测试。不要仅更新 APK 生成目录，也不要为通过测试复制 Hub 或 Electron 应用。

会话实时速率模块 `sessionRealtime.js` 来自 [AoXIUy/token-monitor](https://github.com/AoXIUy/token-monitor) 分支，逐字节同步并在 `upstream-files.json` 中单独记录来源仓库、提交和 SHA-256；不代表主线已包含该功能。它保持浏览器全局 `TokenMonitorSessionRealtime` 与 CommonJS 双入口，不依赖 Electron 或第三方库。Android 和桌面使用相同的计数增量、时间、失效和曲线规则；安卓仅负责原生生命周期与界面适配。

## 官方 v0.92.0 兼容性

2026-11-14 核对了 [Javis603/token-monitor v0.92.0](https://github.com/Javis603/token-monitor/releases/tag/v0.92.0)（`001f1d4710f6bdcaa1a56f8836335153ca5babf8`）。Node Hub 和 Cloudflare Worker 通过现有统计接口提供 Copilot 多账号额度。Android 沿用 `accountKey` 区分账号及额度历史，并在默认额度筛选中保留需重新登录的已配置账号，即使该账号尚无额度读数。DeepSeek Search / Fetch 费用沿用既有展示。Android 前台通过 `GET /api/stats` 轮询，Hub 的 SSE 优化在升级服务端后供流式客户端使用。

此前 [v0.92 适配审计](audits/2026-11-12-v092-adaptation-audit.md) 对照的是 AoXIUy 桌面分支的同名版本（`67bfc951`）。在线对话与只读审批提醒仍依赖 AoXIUy 分支的 Node Hub 和采集端。

## 独立工程的调整

Android 工程提升至仓库根目录，修正 Gradle、Vite 和展示模型的相对路径；保留 Gradle Wrapper、前端锁文件、原生与仪器测试。GitHub CI 使用独立目录结构，Node 展示测试移除对整个 Hub / Electron 工程的依赖，具体范围见 [tests/README.md](../tests/README.md)。

README 和展示图为本次独立发布重新编写与排版，图中使用现有页面的演示数据截图。签名私钥、实际密码配置、旧设计压缩包及本地构建缓存不属于公开源码。
