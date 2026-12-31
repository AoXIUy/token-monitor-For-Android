# Android 开发指南

## 工程与运行入口

本仓库由原工程的 Android 子项目独立提取。Android Studio 打开仓库根目录；Gradle 的 `app` 模块是应用入口，`MainActivity.java` 管理 WebView、原生桥接和前台 Hub 读取。

| 路径 | 职责 |
| --- | --- |
| `app/src/main/java/com/tokenmonitor/android/` | 网络、Keystore、生命周期、完成监控和桌面微件 |
| `app/src/main/assets/model.js` | Android 展示模型，供网页与 Node 测试使用 |
| `ui/src/` | React + TypeScript 界面与原生消息状态 |
| `src/shared/` | 从源工程带入的可移植计算模块，来源见 [UPSTREAM.md](UPSTREAM.md) |
| `app/src/androidTest/` | WebView、认证请求、通知与微件仪器测试 |
| `tests/` | 可独立运行的 Node 展示/状态测试和 Java 校验 |

`buildUi` 执行前端类型检查与 Vite 构建，输出 `app/build/generated/ui/`。`syncDisplayAssets` 把 `src/shared/` 中的指定脚本复制到 `app/build/generated/assets/shared/`。不要编辑或提交这些生成目录。

生产资源固定为 `index.html`、`app.js`、`app.css` 以及原生白名单中的模型脚本；单 JavaScript bundle 与原生允许列表必须一致。浏览器开发预览由 Vite 直接读取同一份共享脚本。运行时使用系统字体，不加载 CDN。

## 原生边界

`LocalContentClient` 使用 AndroidX `WebViewAssetLoader`，仅在固定 HTTPS 源上映射明确允许的 APK 资源。未知地址必须返回阻止响应，不能回退到网络。网页禁用直接联网及文件访问；Hub 请求通过原生层执行。

`ConnectionSpec` 限制 Hub 地址，所有请求均为只读 GET（包括 `/api/stats`、`/api/subscriptions`、`/api/sync/settings/limitAccountPresentation`、`/api/devices`、完整历史 `/api/history`、跨设备系统监控 `/api/system`、固定统计区间 `fixedRangesIndexEndpoint()` / `fixedRangesPageEndpoint()`、累计项目明细恢复 `allTimeProjectsIndexEndpoint()` / `allTimeProjectsPageEndpoint()`、在线对话 `conversationEndpoint()`、项目分析报告 `reportsListEndpoint()` / `reportDetailEndpoint()`、Antigravity 账号池快照 `antigravityManagerEndpoint()` 以及可选的 `GET /api/approval-alerts`）。所有请求使用 `Authorization: Bearer`，拒绝重定向，默认使用系统证书校验并允许按 HTTPS 连接配置独立的自定义 CA / 自签名证书。凭据与自定义 CA PEM 由 Android Keystore AES-256-GCM 加密保存，网页只能提交新值或查看脱敏摘要，不能读取已保存 secret 或原始 PEM。连接变化需要清空旧页面、通知和微件状态，并拒绝旧请求的迟到响应；只读审批提醒边界详见 [APPROVAL_ALERTS.md](APPROVAL_ALERTS.md)。

自定义 CA / TLS 加固边界由 `CertificateTrustPolicy`（纯 Java 17，无 `android.*` 依赖）与 `res/xml/network_security_config.xml` 共同维护：
- **证书导入与校验**：通过系统 SAF（`ACTION_OPEN_DOCUMENT`，不修改 Activity 启动 Intent）或设置页粘贴 PEM 导入 `.pem` / `.crt` / `.der`，限制 ≤ 24 KiB、最多 4 张证书、拒绝私钥块（`PRIVATE KEY`）、要求 RSA ≥ 2048 / EC ≥ 256 / EdDSA 并在导入时校验有效期。原生层返回短期 `draftToken` 与脱敏元数据（SHA-256 指纹、Subject、Issuer、有效期），不在 WebView、微件或日志中暴露原始 PEM；编辑配置时新增、替换或清除自定义 CA 均改变信任边界，必须重新输入 `secret`。
- **连接隔离与协议限制**：`HubClient` 按连接实例绑定 `CertificateTrustPolicy.createPinnedSocketFactory()`（CA 锚点走标准 PKIX 校验，直签 `CA:FALSE` 自签名叶证书仅允许精确 DER 指纹匹配且不提升为 CA），通过 `Tls12PlusSocketFactory` 强制仅启用 TLS 1.3 / TLS 1.2，不修改 `HttpsURLConnection` 全局默认工厂，也不削弱系统 `HostnameVerifier`。`network_security_config.xml` 移除全局 `usesCleartextTraffic`，并将 GitHub 更新域名与 `appassets.androidplatform.net` 锁定为仅 HTTPS + 系统证书；`SessionMonitorService` 与通知跳转比对 `ConnectionSpec.trustFingerprint()`，而 `LimitsHistoryStore` 继续使用 `ConnectionSpec.fingerprint()` 以保持既有本地历史连续性。

分析报告（按天 / 按周 / 按月）使用两个独立的有界队列 `reportsListNetwork` 和 `reportsDetailNetwork`，通过 `ConnectionSpec.reportsListEndpoint()` 与 `ConnectionSpec.reportDetailEndpoint()` 严格校验周期类型（`daily` / `weekly` / `monthly`）、期次键与格式（`both`），不提供向 Hub 写入配置或触发 `POST /api/reports/generate` 的突变能力；切换连接或进入后台时取消在途请求并清空缓存，使用连接代次与请求标识拒绝迟到响应。

Antigravity 账号池只读视图（额度页内 `AG 账号池` 分段）使用独立的有界单线程队列 `agManagerNetwork` 通过 `ConnectionSpec.antigravityManagerEndpoint()` 查询 `GET /api/antigravity-manager`（响应上限 512 KiB，HTTP 404 降级提示 `unsupported_hub`），并复用 `MainActivity` 连接代次与请求标识拒绝迟到响应。桌面端凭据、设备指纹及账号切换/导入操作均不经过 Hub，Android 端仅做脱敏只读展示。

跨设备系统监控只读视图（设备页内 `系统监控` 分段）使用独立的有界单线程队列 `systemMonitorNetwork` 通过 `ConnectionSpec.endpoint("/api/system")` 查询 `GET /api/system`（Node Hub 与 Cloudflare Worker 均支持，响应上限 256 KiB），严禁发出 `PUT /api/system` 写入请求。因为 `GET /api/system` 会将 Hub 端标记为 `watched`（15 秒内将发布端采样上报间隔从 30 秒切至 10 秒），客户端仅在前台打开「系统监控」子视图且未暂停时每 5 秒轮询，切换页面、暂停、切换连接或退入后台时立即取消在途请求。前端通过同步共享模块 `src/shared/system/readings.js` 校验单条读数与 `[0, 45000)` 毫秒新鲜度，HTTP `404`（旧版 Hub）、`403`/`503`（Hub 未配置密钥）或空设备列表均独立降级提示，不影响 `/api/stats`、微件或额度历史。

年度回顾（Yearly Usage Recap）使用独立的有界单线程队列 `recapHistoryNetwork` 通过 `ConnectionSpec.historyEndpoint()` 查询 `GET /api/history`（Node Hub 与 Cloudflare Worker 均支持，响应上限 16 MiB），在同连接与同 `historyRevision` 内复用内存缓存，切换连接或进入后台时取消在途请求并清空缓存；旧版 Hub 不支持或拉取失败时自动回退至 `stats.historyPreview`。年度回顾的已读年份、稍后提醒年份与年度补充记录由 `RecapPrefs` 清洗后持久化在应用私有 `SharedPreferences("recap-prefs")`（不依赖被禁用的 WebView `localStorage`，也不包含任何 Hub 凭据）。分享卡片导出通过独立队列 `recapExportNetwork` 校验 Base64 PNG 数据（8 字节 PNG 签名且 ≤ 8 MiB），在 API 29+ 写入 `MediaStore.Images`（`Pictures/TokenMonitor`），或写入应用私有 `cache/recap-share/` 并经 `FileProvider` 临时只读 URI 调起系统分享。

固定统计区间（`yesterday` / `week` / `last7` / `last30`）与大历史上传下的当日/本月裁剪会话恢复（`today` / `month` 存在 `sessionDetailsOmitted > 0` 时）共用独立的有界单线程队列 `fixedRangeNetwork`：当 `stats.fixedRangeRevisions` 提供设备修订号时，通过 `ConnectionSpec.fixedRangesIndexEndpoint(deviceId)`（附带 `daily=1`，上限 512 KiB）与 `fixedRangesPageEndpoint(deviceId, revision, page)`（上限 1 MiB，按日明细分页允许 `0 <= page < 64`，旧版命名区间分页保持 `0 <= page < 32`）按设备时区的预期日历窗口（其中同步 `week` 固定以周一为起点）拉取并缓存区间扫描结果；在派生固定区间中，若有设备尚未上报固定区间扫描，则按需通过 `ConnectionSpec.devicesWithoutSessionsEndpoint()` 请求一次 `GET /api/devices?sessions=0`（上限 16 MiB，新版 Hub / Worker 省略会话负载、旧版 Hub 自动忽略该参数；客户端仅保留 `deviceId`、`updatedAt`、`historyAvailable` 与 `history.daily` 数值行，剥离会话/项目明细；且必须与当前 `stats.devices[].updatedAt` 一致才允许合并），由共享 `fixedPeriodRanges.js` 与 `model.js` 组合生成多设备汇总。当未扫描设备的历史记录确认为 0 Token、0 费用时，继续完整展示其他已扫描设备的会话与项目明细；仅当存在非零历史回退用量时才标记全局 `detailsAvailable = false`（不伪造会话或项目明细），而当存在未就绪设备时严格阻断全局小计并独立保留每台健康设备（已扫描或具备完整历史记录）的区间总量与对应明细。刷新期间保留同日历窗口的上一份明细快照并在修订变更时剥离未重新验证的会话标题；切换连接或退入后台时立即取消在途请求，从固定区间或分页补齐中打开的 Codex / Antigravity 会话也会将其已验证的 `(deviceId, sessionKey)` 纳入当前在线对话白名单。

累计项目分页恢复使用独立的有界单线程队列 `allTimeProjectsNetwork`：当 `stats.devices[]` 存在 `allTimeProjectsOmitted` 且允许项目统计（`projectsEnabled !== false`、`allTimeProjectsIncomplete !== true`）并携带有效 `stats.allTimeProjectRevisions[deviceId]` 时，原生通过 `ConnectionSpec.allTimeProjectsIndexEndpoint()`（上限 64 KiB）与 `allTimeProjectsPageEndpoint()`（上限 1 MiB，`MAX_ALL_TIME_PROJECT_PAGES = 32`）按原始文本读取分页 `"rows"`；纯 Java `ProjectPagesVerifier` 从每页原始 JSON 响应精确提取顶层 `"rows"` 数组切片并拼装计算 UTF-8 SHA-256，校验与 Hub 发布的 64 位十六进制修订号一致后才缓存并下发 WebView，HTTP 404 或校验不匹配时安全回退并保留不完整标记。

在线对话使用独立有界执行队列，通过 `ConnectionSpec.conversationEndpoint()` 从设备 ID、会话键和分页游标构建固定 GET 地址，网页不能传入 URL 或文件路径。仅允许当前原生统计快照中对应设备的 Antigravity / Codex 会话键。正文响应限制 384 KiB；连接代次和查询代次共同拒绝迟到结果。返回列表、切换来源或进入后台时取消读取并清除页面正文，不进入历史数据库、微件或完成通知。详见 [SESSION_CONVERSATIONS.md](SESSION_CONVERSATIONS.md)。

原生外层容器根据系统栏、DisplayCutout 和键盘边距缩小整个 WebView 视区，不能只给 WebView 加 padding。已处理的 Insets 继续传给子视图时清零，网页不重复添加安全区留白。`MainActivity` 在清单中声明处理 `orientation|screenSize|smallestScreenSize|screenLayout|keyboardHidden|uiMode` 配置变更并在 `onConfigurationChanged` 中联动刷新系统栏主题色、安全区 Insets 与前端 `systemDark`，避免横竖屏旋转、折叠屏切换或系统深浅色切换重建 Activity 而丢失页面上下文或中断 APK 下载；API 33+ 通过 `HubNative.setBackInterceptEnabled()` 仅在二级页或弹窗打开时按需注册 `OnBackInvokedCallback`，保留根页预测式返回手势。验收时覆盖刘海模拟、横竖屏、手势 / 三键导航和键盘弹出收起。

外观主题与顶部周期栏偏好由纯 Java 的 `ThemePolicy`（允许 `obsidian` / `daylight` / `amber` / `emerald` / `nebula` / `frost` 与 `auto`，非法或旧版缺省配置回退 `obsidian`）与 `DisplayPrefs` 持久化（含 `separateQoderClients`、`exactTrendTokens`、`compactDetailTokens` 与 `periodTabOrder`，校验去重后允许固定 3–6 个有效周期 ID，不足 3 项时回退默认空数组 `[]`），`auto` 按 `Configuration.UI_MODE_NIGHT_MASK` 解析为 `obsidian` 或 `daylight`。`MainActivity` 在启动创建视图与运行期切换时同步窗口、外层视区、WebView 背景色以及系统状态栏 / 导航栏配色与图标明暗（API 30+ 使用 `WindowInsetsController`，API 26–29 使用 `SYSTEM_UI_FLAG_LIGHT_*`），并经 `HubNative.initialDisplayPrefs()` 在 React 首次挂载前写入文档主题属性，避免启动闪烁（FOUC）。

## 软件更新

`AppUpdates` 使用独立的有界执行队列和 `GitHubUpdateClient` 读取固定的 `AoXIUy/token-monitor-For-Android/releases/latest` 公开 API，使用系统 TLS、10 秒连接 / 读取超时、512 KiB 响应上限并拒绝重定向。请求不读取 `ConnectionStore`，不带 Hub 凭据，WebView 仍保持禁止直接联网。自动检查默认开启，冷启动时检查，普通前后台切换沿用 12 小时间隔；手动检查可在自动检查关闭时执行。同一次检查合并重复请求，进入后台或销毁时取消；代次检查拒绝迟到结果，取消的检查可在恢复前台后重试。

`AppUpdatePolicy` 按三段整数比较稳定版本，不能使用字典序。`GitHubRelease` 排除草稿和预发布，严格匹配版本、Release 页面、APK 与 `release-metadata.json` 的文件名、上传状态和固定仓库 HTTPS 下载路径；缺少有效附件时显示失败，不能把它当作已是最新。只缓存有界的更新元数据和检查时间，读取缓存时重新验证；失败保留旧结果，界面显示旧检查时间和错误。更新状态独立于 Hub 连接，更新说明按纯文本显示；原生生成提示标识，稍后、返回键和配置重建不会重复弹出同一次提示，手动检查可生成新提示。

`HubNative.downloadUpdate()`、`installUpdate()` 与取消接口不接收 URL 或文件路径。`AppUpdateDownloads` 在独立有界队列内下载、校验与恢复安装包；`UpdateDownloadClient` 仅从已验证的固定附件地址开始，最多允许 4 次重定向到明确列出的 GitHub HTTPS 资产主机，无 Hub 认证头，限制响应大小、读写时间和 APK 上限。部分文件不进入分享目录，取消或失败后清理；完成包与最小校验记录保存在应用私有目录，恢复与每次交给安装器前重新校验。

`UpdateManifest` 绑定版本、文件名、正整数版本代码、SHA-256、源码 SHA 与签名指纹；存在 GitHub APK 摘要时也必须匹配。`UpdateApkVerifier` 核对文件完整性，并通过 `PackageManager` 获取 APK 身份与签名，拒绝错误包名、版本代码未增加、调试包、多个签名、非原正式签名及当前安装包签名不兼容的情况。Gradle 从公开 `release-signing.sha256` 生成 BuildConfig 校验常量。FileProvider 仅映射 `files/updates/verified/`（已校验 APK 安装）与 `cache/recap-share/`（年度回顾卡片 PNG 分享），均以临时只读 URI 授权交给系统安装器或分享目标，不开放其他文件。

应用声明 `REQUEST_INSTALL_PACKAGES`，仅在用户主动选择下载安装且包已校验后检查来源安装授权；需要时打开本 App 的系统授权页，返回后复核文件再继续。系统安装器仍需要用户确认，应用不会宣称仅打开安装器就已安装成功。安装版本从 `PackageManager` 获取。

回归包括 Java 版本 / 调度 / APK 信任规则、Node 消息状态、原生 Release 与元数据解析、下载取消和迟到结果、缓存恢复、受限 URI、异常网络及真实 WebView 更新弹窗。仪器测试使用注入数据并关闭自动联网，不依赖 GitHub 可用性，也不实际安装软件。真实系统授权和正式签名覆盖安装仍需专用设备验收，验证记录见 [UPDATES.md](UPDATES.md)。

## 状态与提醒

会话工具筛选在搜索后、分页前执行，匹配组内任一工具时保留完整会话家族及用量；切换周期、设备、连接或选择失效时清除工具选择。活跃 / 等待数量使用当前工具筛选结果，状态筛选在其上继续过滤，均不改变总览或原生通知计算。

“已结束”的数量与筛选只接受明确的 `ended` 状态。断线、后台或读取过期后的 `unknown`，以及空闲、归档会话仍可在“全部”查看。设备会话详情与总览共用周期失效检查；优先周期失效后尝试另一个有效周期，两者都失效时显示明细不可用。

来源设备按当前周期的真实会话统计键查找，跨设备家族和多设备副本保留全部来源，同名设备通过 ID 区分。硬件图标仅使用 Hub 的 `deviceKind`，由可移植 `src/shared/deviceKind.js` 规范化；旧 Hub 或未知类型使用通用图标，不从操作系统推断硬件。新增脚本须同时进入 Gradle 打包、Vite 加载和 `LocalContentClient` 精确允许列表。

Antigravity / Codex 会话详情的实时速率使用 `sessionRealtime.js`，仅从 `stats.devices[].periods.today/month.sessions` 读取所选来源的 `outputTokens` 与设备 `updatedAt`；不使用聚合计数、网页刷新时间或历史匹配均速。两次来源快照的输出增量除以来源时间差得到 tok/s，tok/min 为同一间隔乘 60。来源日志只在回复结束时更新时，这是批量观测速率，不能当作逐 Token 流速。重复或迟到快照不增加点，缺失读数和离线不补零，过长间隔重新建立基线；图表只保留打开详情之后的五分钟内存记录。监控沿用现有原生统计推送，未新增 Hub 请求或联网权限；后台清除监控并在恢复后重新观测。完整口径见[桌面端功能说明](https://github.com/AoXIUy/token-monitor/blob/main/docs/session-realtime.md)。

用量工具名称来自共享 `clientCatalog.js`，与额度 provider 和模型名称分开：`gemini` 工具显示 Gemini CLI，`mistral` 工具显示 Mistral Vibe，额度 provider 仍显示 Mistral。Prime Agent、Jcode 等工具沿用 Hub 的 Token、费用及会话身份；没有逐消息数据时不补造消息归属，也不将最近使用时间升级为原生活动或完成通知。

会话 `latestModel` 是上游提供的最近模型快照，与各模型的历史用量分开。组标题只使用最新主会话续接记录的字段，子代理不能覆盖它；缺失或显式 `null` 时回退到模型数量，不从最大用量或对象顺序推断。详情保留完整模型组成，最近模型可以尚无 Token 记录，归档会话也可以保留历史快照。输入缓存命中率使用已观测缓存读取 / 已观测总输入，缓存写入属于未命中；输出与 `unclassifiedTokens` 不参与。总览可展开全部有测量的会话明细，包含已结束会话，且不读取实时状态。会话零命中需要明确的 `cacheReported` 或真实缓存流量；没有读数不显示为零。原生微件原有“缓存读取占比”继续表示缓存读取 / 总 Token，与输入命中率分别命名。

累计活跃天数只接受 `historyPreview.summary.activeDaysComplete === true` 的计数。旧 Hub、混合版本或失败采集没有确认完整性时，仅显示当前 14 条日记录内去重后的活跃日期，不把设备天数相加，也不把滚动记录叫作累计值；不额外请求完整历史接口。

Codex / Claude 推理强度独立于活动状态和推理 Token 显示；模型组成只展示 Hub 的已观测覆盖范围，不按比例补齐未知组成。提示缓存估计仅用于 Claude，旧 Codex 记录携带此字段时也不展示。额度保持 Hub 的产品和账户边界：Muse 网页与 CLI 分开，Manus 积分不显示为美元，Notion AI 展示个人 `Standard` / `Select` 点数池（微件仅使用对应白名单标签）或兼容回退的 Rolling / Monthly 额度，Devin 卡片优先显示匹配的登录邮箱并回退组织名，余额说明与重置时间可同时展示。Antigravity 分组配额保持既有顺序并保留新增组别与未启用槽位，旧版无读数模型池隐藏而真实 `0%` 耗尽保留可见。

MiniMax 按 `source`、`accountKey` 和区域保留 Code、API 与 Token Plan 的独立卡片。只有同区域 API 行的有效 `relatedAccountKey` 明确指向当前 Code 行时才共享账户分组；这不改变卡片读数、状态、历史身份或币种，也不加总额度。Code 积分保持 `CREDITS`，API 账单现金消费仅展示原始 `todaySpend` / `weekSpend` / `monthSpend` / `allTimeSpend`，未知周期保持未知，近 7 天不解释为自然周。API 密钥和 Code 登录异常分别提示在来源设备处理。

Mistral 的 Included API / Included Vibe Code 展示上游占用率与已知金额；仅有占用率的快照不推算金额。独立钱包 `Balance` 保留原币种和负余额，`showMeter: false` 时不画额度条，没有明确周期时长时不倒推自然月。当前上游没有验证过的 Mistral 账户键，匿名读数按来源设备隔离。MiMo 的 Console / Desktop 产品名称与套餐分开，赠送及现金余额只在折叠明细展示，零值保留，不再累加进已有总余额。上游桌面插件的本地额度尚未进入 Hub 传输，安卓不直接读取插件凭据或建立新接口。

Hark 仅是额度 provider，不创建用量工具或会话。Daily / Monthly / 功能额度显示原始已用与上限，超额读数保留绝对值，仅限制进度条宽度；Top-up 以独立 USD 消费展示，不画额度条。没有窗口不代表零额度或无限额，周期时长只采用明确字段。Qoder 的 Credits 与 Team credits 使用独立上限、重置时间及历史窗口，站点（国际站 / 中国站）与多设备账户分别保留，迁移临时默认槽位按来源设备隔离；部分失败保留 Hub 给出的旧读数与失败状态，不将个人额度填入团队池，也不重新合计为一个积分池。

前台每 5 秒读取 Hub，失败后退避至 60 秒；后台暂停界面轮询。会话状态依赖观测所属设备及新鲜 Hub 读取，30 秒原生活动租约到期后重新判断。推断活动保留独立标记，其他在线设备不能使旧观测重新有效。父子分组只使用明确关系或已验证连续身份，不能按标题合并。

`SessionMonitorService` 是用户主动开启的 `dataSync` 前台服务，支持会话完成提醒与可选只读审批提醒，使用独立通知通道。只有先观察到活动，再观察到明确结束标记才提醒；首次、重启及长断线后的快照仅建立基线。前台 `MainActivity` 活跃且持续推送新鲜快照时，`SessionMonitorService` 复用前台 `/api/stats` 观测结果并跳过重复的 5 秒 HTTP 轮询，应用退入后台后自动接管后台轮询。去重标记在通知展示前持久化；连接切换、授权失败或存储失败时停止监控。空闲、消失、租约到期或推断活动不能升级为完成事件。

会话时间校验以收到 `/api/stats` 响应后的时间为准；Hub 在请求期间生成的活动记录应能建立基线，真正晚于接收时间的记录仍被拒绝。仪器测试通过延迟响应后生成活动快照覆盖这一边界，并重复返回同一个结束事件验证只提醒一次。WebView 操作回调与页面就绪共用 20 秒的有界等待设置，以覆盖 CI 模拟器较慢的页面切换。

Android 15+ 对 `dataSync` 前台服务有后台运行预算；应用处理服务超时并停止，用户需在 App 内重新开启。网络、省电、系统清理及强行停止也可能中断送达。应用不自动申请电池白名单、不在开机后自动启动监控。

已有 Activity 收到通知点击时，只更新启动 Intent 中的会话键与连接指纹，页面就绪后校验并消费一次；通知 URI 仅区分 PendingIntent，不替换 Activity 的启动身份。AndroidX `ActivityScenario` 按启动 Intent 的 action、data 和 categories 等字段匹配生命周期事件，替换整个 Intent 会使通知跳转后的销毁事件被忽略，最终在测试清理时停留于 `PAUSED` 并超时。回归用真实通知 PendingIntent 检查跳转、参数消费及跳转后的后台 / 前台转换，清理仍须正常等待 Activity 销毁。

## 额度历史

`LimitsHistoryStore` 将前台成功读取的 Hub 额度写入 Android 私有 SQLite；记录使用 provider 的原始 `updatedAt`，不把轮询时间当作新的测量。所有写入与查询均在现有网络工作线程执行，不额外探测 provider、不增加 Hub API，也不在后台新增服务。数据库异常只影响历史，界面显示存储错误并继续展示 Hub 统计；保留出错数据库，不自动删除或重建。

历史按连接指纹、provider、已验证账户/工作区、产品、窗口 ID 与单位隔离；匿名账户继续按来源设备隔离。持久化仅包含散列身份、数值、时间和摘要，不存储账户名称、邮箱、工作区名称或凭据。当前原生统计附加不透明的 `androidHistoryKey`，`HubNative.quotaHistory(key)` 只允许查询当前快照中的键，并使用连接代次拒绝迟到响应。查询最多保留一个进行中的任务及一个最新待查询键；WebView 仍禁止直接联网。

观测与日汇总在同一事务提交。相同时间戳、乱序或过期读数不新增消费；一致的来源切换沿用已验证账户时间线，冲突、配额缺失、实际额度变化和重置打断比较。失败刷新与普通采样间隔仍允许同一手机本地日期的兼容端点计算净变化，并标记覆盖不完整；跨日变化不分摊。零变化需要真实区间，无区间保持未知。百分比与原币种分别记录，不把余额推算比例写成测量。

来源切换规则由 `LimitsHistoryPolicy` 与 SQLite 存储共用：失败或过期后接管的兼容来源记录为 `guarded=2`，健康期间优先保留它，后续失败或过期后仍可用兼容端点计算当日净变化，覆盖继续标记不完整。真正冲突、分母改变与旧数据库中的 `guarded=1` 仍按冲突处理，不把来源差异计算为消费；无需修改数据库结构，也不重写旧标记。纯 Java 检查覆盖决策，仪器测试另覆盖 SQLite 重开、反复接管及旧冲突数据。

保留 180 个本地日的明细与 730 个本地日的摘要，保留最后真实基线以检测重置；稳定读数在同一小时合并首尾观测。预览只显示当前周期/最近范围的趋势和近 14 天日汇总；一次曲线最多 1440 个点，高密度数据省略的区间不连线，日汇总不受绘图采样影响。新增共享计算脚本必须同时进入 Gradle、Vite 与 `LocalContentClient` 的明确白名单。详见 [v0.86 适配记录](upstream-0.86.md)。

MiniMax Code 的新历史另加 OAuth 产品边界，旧 MiniMax API 历史身份保持不变；关联账户键只用于展示。`detail: unlimited` 不生成历史测量。Video 虽使用 `weekly` 传输种类，只有明确 `windowMinutes` 才能建立完整周期；缺少时使用最近范围，不能倒推七天起点。其绝对次数说明来自共享 `windowText.js`。相关增量规则见 [v0.87 适配记录](upstream-0.87.md)。

## 桌面微件

桌面微件提供六类纯数据展示原生 `RemoteViews` 卡片（不含任何交互按钮，轻触整卡打开应用）：`UsageWidgetProvider`（今日用量，支持 `2×2` / `4×2` / `4×3`）、`CompactUsageWidgetProvider`（紧凑速览，支持 `2×1` 横条与 `2×2` / `4×2` 展开）、`PeriodOverviewWidgetProvider`（多周期总览，同屏对比今日、本月、累计及展开的近 7 日总量与单日峰值）、`QuotaWidgetProvider`（额度监控，展示账户健康数与高占用率窗口三态进度条）、`TrendWidgetProvider`（7 日趋势，以纯 `RemoteViews` 竖向柱状图展示近 7 个本地日历日用量波动、7 日总量/小计、7 日峰值与已记录日均）以及 `ToolsWidgetProvider`（工具分布，展示白名单内置工具 Top 2–4 占比进度条与今日输入/输出/缓存占比）。Android 12+ 使用 `SizeF` 响应式视图映射，Android 8.0–11 按 `AppWidgetOptions` 断点切换尺寸布局；所有卡片共享同一个 `UsageWidgetRefreshService`（`JobScheduler`）与本地快照。系统每 30 分钟请求刷新，实际运行可能延后；前台成功读取也会同步更新全部已放置微件。

`UsageWidgetSnapshot` 只持久化带日期的有界展示摘要（周期汇总、输入输出组成、近 7 日汇总与 7 日柱状图归一化读数、最多 4 个内置工具白名单名称与活跃工具计数、以及匿名窗口占用率），不保存完整统计、会话标题 / ID、设备名称 / ID、账户邮箱 / 名称或凭据。旧版缓存缺少新增趋势或计数键时保持向后兼容，空槽位安全降级为 `—` 或空轨道直至下次刷新。失败时标记并保留旧快照，未知费用和缺失字段不能显示成零。连接替换立即清除旧卡片，使用连接代次拒绝迟到响应；仅当所有种类的微件全部从桌面移除后才取消调度并清除摘要。微件不表示实时会话状态，也不自动开启完成监控。

成功与失败结果共用 `startedAt` 排序边界，较旧的结果不能覆盖更新的错误；失败不改变最后成功数据的 `fetchedAt`。历史汇总以快照读取时的手机本地日期为终点，分别使用含当日在内的 7 / 14 个日历日；非法、未来和窗口外日期不参与，同日重复行取最大读数以避免重复累计。缺失日期不补零（柱状图保持空轨且日均仅除以已记录天数），无有效读数显示未知；不足 7 天读数时标为“7日小计”，无障碍说明包含实际天数。旧版缓存缺少日历窗口标记时保留其他读数，历史汇总等待重新读取。

额度微件与共享余额展示保持同一口径：优先使用明确百分比，余额型窗口否则使用余额及已观测月支出估算剩余比例；预警阈值统一为已用 `> 80%`（对应剩余 `< 20%`）黄色关注、已用 `>= 100%`（或明确零余额）玫瑰红耗尽进度条，缺失余额保持未知。隐藏进度条、金额消费窗口和 Muse 网页的额外 Token 文案不被转换为额度条；账户、余额金额及月支出仍不进入微件持久化摘要。

## 正式签名

首次创建自己的签名（在仓库根目录运行）：

```bash
mkdir -p signing
keytool -genkeypair -keystore signing/token-monitor-release.jks -storetype JKS -alias token-monitor-release -keyalg RSA -keysize 4096 -sigalg SHA256withRSA -validity 36500
```

复制 `keystore.properties.example` 为 `keystore.properties`，填写真实密码。`storeFile` 相对于仓库根目录，也支持绝对路径。密钥与配置必须在项目外安全备份，不能提交或分享。后续升级必须继续使用同一签名。

```bash
sh ./gradlew assembleRelease lintRelease
```

Windows 使用 `.\gradlew.bat assembleRelease lintRelease`。输出为 `app/build/outputs/apk/release/app-release.apk`。缺少签名配置会明确失败，不会回退到调试签名。可使用 SDK Build Tools 的 `apksigner verify --verbose --print-certs` 验证生成的 APK。

首次从不同签名的调试版或正式版切换时需要先卸载旧版，连接配置会随卸载清除。仓库不包含发布私钥；普通 GitHub CI 只构建调试包，正式发布工作流从 Actions Secrets 恢复签名，详见 [发布指南](RELEASING.md)。`release-signing.sha256` 是正式签名的公开证书指纹；发布校验必须与它匹配，不能换用临时密钥或调试签名。

## 验证范围

安装 `ui/` 依赖后，`npm run verify` 运行 Node 展示与原生消息状态测试、Java 连接与完成检测校验，以及前端类型检查和生产构建。独立仓库使用协议形状的测试数据验证客户端行为；完整 Node Hub、生产端额度解析及 Electron 对照集成测试仍属于源工程，不作为此仓库的运行依赖。

```bash
sh ./gradlew assembleDebug assembleDebugAndroidTest lint
sh ./gradlew connectedDebugAndroidTest
```

后一个命令需要专用设备或模拟器，并会清空本 App 的测试连接配置。GitHub Actions 使用 Android 15 模拟器，以提供 Chromium 111+ 的 WebView。SDK setup 明确只请求 `platform-tools`，避免安装已下线的旧 `tools` 包。

本地启动 Android 15 模拟器时，使用与 CI 相同的 `-gpu swangle -feature -Vulkan` 参数，完整命令见 [AGENTS.md](../AGENTS.md#local-android-development-on-ubuntu-x86_64)。模拟器 37.3.10 使用默认 SwiftShader 后端时，可能在 WebView 测试期间崩溃，导致 ADB 设备消失且测试报告没有断言信息。该设置仅影响模拟器，应用仍使用设备自身的图形配置。

原生验收应包括：本地资源白名单、认证读取、Keystore、通知允许 / 拒绝、后台完成 / 去重 / 点击跳转、常驻通知停止按钮、连接替换、服务超时，以及微件添加 / 调整 / 移除、刷新、断网和跨日读数。浏览器截图只能验证显示效果；不同系统版本、桌面启动器及字体缩放仍需真机检查。
