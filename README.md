# Token Monitor for Android

在手机上查看 AI 编程工具的 Token 用量、费用、会话状态与账户额度。

[![Android CI](https://github.com/AoXIUy/token-monitor-For-Android/actions/workflows/android.yml/badge.svg)](https://github.com/AoXIUy/token-monitor-For-Android/actions/workflows/android.yml)
![Android 8.0+](https://img.shields.io/badge/Android-8.0%2B-34D399?logo=android&logoColor=white)
![Version 1.45.0](https://img.shields.io/badge/version-1.45.0-38BDF8)
[![Release Android](https://github.com/AoXIUy/token-monitor-For-Android/actions/workflows/release.yml/badge.svg)](https://github.com/AoXIUy/token-monitor-For-Android/actions/workflows/release.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![AI Assisted](https://img.shields.io/badge/AI--Assisted-AI%20%E8%BE%85%E5%8A%A9%E5%BC%80%E5%8F%91-8B5CF6)

![Token Monitor Android 展示图：用量总览、会话与额度，使用演示数据](docs/showcase.png)

本项目是 [Token Monitor 主线](https://github.com/Javis603/token-monitor) 的 Android 只读客户端独立仓库，同时配套桌面端与 Node Hub 分支 **[AoXIUy/token-monitor](https://github.com/AoXIUy/token-monitor)**。电脑上的桌面端或 Agent 负责采集，Hub 负责汇总，手机连接同一个 Hub 查看数据。Android 客户端支持 Node Hub 和 Cloudflare Worker Hub，可按需消费上述分支的只读扩展（AG 账号池快照、在线对话、审批提醒与项目分析报告），不采集手机上其他应用的使用情况。

> **AI 辅助开发项目说明（AI-Assisted Project）：** 本项目由 AI 辅助设计与开发，核心架构、界面与每次变更均经过人工审阅及自动化回归测试（Node 单元测试、Java 规则校验、Android Lint 与 Android 15 模拟器仪器测试）验证。主线项目、桌面端、采集器及 Hub 部署说明请前往 **[Javis603/token-monitor](https://github.com/Javis603/token-monitor)** 与配套分支 **[AoXIUy/token-monitor](https://github.com/AoXIUy/token-monitor)**。本仓库保留原项目 MIT 许可，来源与共享代码维护方式见 [UPSTREAM.md](docs/UPSTREAM.md)。

## 可以做什么

| 功能 | 说明 |
| --- | --- |
| 用量总览 | 查看全部设备或单设备的今日、本月、累计及四类固定统计区间（昨日 / 本周 / 近 7 天 / 近 30 天）Token、费用、缓存与构成分布（按工具、设备、模型、项目），支持自定义顶栏周期顺序与累计项目 SHA-256 分页恢复 |
| 年度回顾 | 全屏交互式年度用量回顾（WebGL2 / Canvas 2D 粒子动画叙事、24 小时作息时钟、年度订阅回报、性格象限终章及可定制 PNG 分享卡保存与系统分享），支持岁末自动邀约与常驻入口 |
| 历史趋势 | 展示 Hub 提供的每日记录，支持折线 / 柱状与每日 / 区间累计切换及单日数值查看 |
| 会话与状态 | 搜索并按工具筛选，按最近、用量或费用排序，查看状态及所有来源设备；工作区与子代理保留完整层级分组和用量 |
| 会话详情与在线对话 | 查看最近使用模型、完整模型组成、输入缓存命中率、推理强度、实时速率（Antigravity / Codex tok/s 与五分钟趋势），并按需分页查看在线对话流 |
| 额度、订阅与 AG 账号池 | 支持 37 家服务商额度窗口、余额/积分展示、v2 订阅月度/年度账单与自定义账户呈现；按需只读查看 Node Hub 的 Antigravity 账号池脱敏快照 |
| 额度历史 | 点击展开本机 SQLite 观测的剩余额度趋势和近 14 天净变化，缺失读数保持未知 |
| 完成与审批提醒 | 主动开启后台监控服务后，推送明确轮次结束通知，并可选开启 Codex / Antigravity 待确认操作只读提醒（不阻塞电脑端，仍在电脑端确认），详见 [审批提醒指南](docs/APPROVAL_ALERTS.md) |
| 分析报告 | 只读查看主 Hub 按天 / 按周 / 按月生成的标准项目分析报告、第三方 AI API 智能分析总结、OpenClaw 微信推送状态、第三方 API 余额快照与 Markdown 一键复制 |
| 6 类桌面微件 | 提供 **今日用量**、**紧凑速览**、**多周期总览**、**额度监控**、**7日趋势**、**工具分布** 六类纯数据展示原生自适应桌面卡片（无操作按钮），并在设置页内置实时微件画廊与添加指引 |
| 多 Hub、TLS 与外观主题 | Keystore AES-256-GCM 加密管理最多 20 套 Hub 配置与独立自定义 CA / 自签名证书绑定，内置 6 套高对比度主题（支持跟随系统浅/深色） |
| 软件更新 | 启动时弹窗提示新版本，支持应用内下载、SHA-256 完整性与签名证书指纹校验及系统确认安装 |

### 界面预览

<p align="center">
  <img src="docs/screenshots/overview.png" width="30%" alt="今日用量总览，演示数据" />
  <img src="docs/screenshots/sessions.png" width="30%" alt="会话与状态，演示数据" />
  <img src="docs/screenshots/limits.png" width="30%" alt="账户额度与余额，演示数据" />
</p>

更多预览：[设备](docs/screenshots/devices.png) · [会话详情](docs/screenshots/session-detail.png) · [连接设置](docs/screenshots/settings.png)

![原生桌面微件预览，包含正常、断网和未连接状态；演示数据，非真机截图](docs/screenshots/widget-preview.png)

展示图及截图均使用演示数据；实际内容取决于 Hub 和采集端提供的字段。

1.1.0 同步主线 v0.84/v0.85 的 Android 适配：工具筛选在搜索结果内生效，匹配组内任一工具时保留整个会话家族；来源标签列出当前周期内实际持有记录的所有设备。设备硬件图标使用 Hub 上报信息，旧 Hub 保留通用图标。模型组成明确显示已观测覆盖范围，其余组成保持未知；提示缓存估计仅用于 Claude。

[1.1.0 工具筛选与来源设备预览](docs/screenshots/sessions-1.1.0.jpg)：生产 React 包与演示原生桥接的浏览器截图，不代表真机验收。

1.4.0 适配上游主线 v0.86 / OpenDesign 及手机本地额度历史，范围和验证限制见 [适配记录](docs/upstream-0.86.md)，更新内容见 [发布说明](docs/releases/1.4.0.md)。

1.5.0 增量适配 [上游 v0.87 主线](docs/upstream-0.87.md)，包含 MiniMax 产品分离、已验证账户分组、现金消费周期、视频次数及无限额展示，更新内容见 [发布说明](docs/releases/1.5.0.md)。

1.6.0 适配 [主线 v0.88 / `eb8cf9d`](docs/upstream-0.88.md)：新增 Gemini CLI、Mistral Vibe、Prime Agent、Jcode 的工具展示，Mistral 额度、MiMo 余额组成，以及兼容来源反复接管后的额度历史，更新内容见 [发布说明](docs/releases/1.6.0.md)。

1.39.0 同步主线 `v0.110.0` 及伴生分支 `v0.120.0`：新增 Hermes Agent 用量与配额窗口、v2 订阅账单与自定义 PNG 图标/账户备注同步、固定统计区间（昨日 / 本周 / 近 7 天 / 近 30 天）与自定义顶栏周期、累计项目 SHA-256 分页恢复、Antigravity 账号池只读快照、多 Hub 独立自定义 CA / 自签名 TLS 证书绑定、6 套高对比度外观主题及 4 类自适应原生桌面微件。详见 [1.39.0 发布说明](docs/releases/1.39.0.md) 与 [上游同步记录](docs/UPSTREAM.md)。

1.17.0 适配主线 `v0.93.0`：新增多 Hub 加密保存与一键切换连接（不向网页暴露密钥）、默认合并展示 Qoder 与 Qoder CN（支持设置中分开展示并同步至桌面微件），以及按观测时间合并历史额度变化并自动迁移重加密旧密钥账户历史。详见 [发布说明](docs/releases/1.17.0.md)。

1.16.1 优化手机端「用量分布 → 按设备」卡片排版，将设备名、唯一设备 ID、系统版本与占比/用量/费用分行展示并支持自动换行，避免窄屏截断。详见 [发布说明](docs/releases/1.16.1.md)。

1.16.0 总览「用量分布」新增按设备维度（「工具 · 设备 · 模型 · 项目」），支持展开查看设备工具构成、按 Token / 费用排序、搜索与快捷筛选单设备，区分缺失、过期与真实零值。详见 [发布说明](docs/releases/1.16.0.md)。

1.11.0 优化核心额度速览：优先展示已采集的有效读数，标识历史读数，补充消费与余额展示，支持展开全部已采集账户。详见 [发布说明](docs/releases/1.11.0.md)。

1.10.0 扩展总览：新增会话、额度和设备贡献速览，支持下钻查看；趋势曲线、日期柱体与每日明细联动，用量分布支持搜索、费用排序及展开全部。详见 [发布说明](docs/releases/1.10.0.md)。

1.9.0 优化会话浏览：快捷进入对话与详情，支持对话搜索和同条续文合并；工具与上下文事件聚合后按需展开，新增会话排序与紧凑的完成提醒设置。详见 [发布说明](docs/releases/1.9.0.md)。

1.8.0 新增 [Antigravity / Codex 在线对话与上下文](docs/SESSION_CONVERSATIONS.md)：点击时从在线来源设备分页查询，Hub 不持久化正文。需要同步更新本分支的 Node Hub 与采集端，开启方式见该指南；[发布说明](docs/releases/1.8.0.md)。

1.7.0 适配 [主线 v0.89 / v0.90 / `82e0051`](docs/upstream-0.90.md)：Hark 额度、Qoder 个人 / 团队积分、最近模型、输入缓存命中率与会话缓存明细，以及累计活跃天数的完整性校验，更新内容见 [发布说明](docs/releases/1.7.0.md)。

## 安装与连接

需要 Android 8.0（API 26）及以上版本，并将系统 Android WebView 更新至 Chromium 111 或以上。

1. 在 [主线项目](https://github.com/Javis603/token-monitor) 的桌面端启用 Hub，或部署 Node / Cloudflare Hub，并让电脑端持续上传数据。
2. 从本仓库 [Releases](https://github.com/AoXIUy/token-monitor-For-Android/releases/latest) 下载正式签名 APK 安装；可用附带的 `SHA256SUMS` 校验文件。开发调试包仍可从 [GitHub Actions](https://github.com/AoXIUy/token-monitor-For-Android/actions/workflows/android.yml) 的成功运行下载，也可按下文自行构建。
3. 在 App 的「连接」页填写 Hub 根地址和 shared secret，例如 `https://monitor.example.com` 或 `http://192.168.1.10:17321`。
4. 局域网 HTTP 需要显式打开「允许 HTTP」。HTTP 会明文传输凭据，跨网络连接应使用有效 HTTPS 或已有 VPN。

手机上的 `localhost` 指手机自身；Android 模拟器访问宿主机可使用 `10.0.2.2`。支持反向代理路径前缀；Hub 地址不接受内嵌用户名、密码、查询参数或片段。

前台界面每 5 秒读取 Hub，进入后台后暂停界面轮询；断线后保留上次读数并显示更新时间。状态的新鲜程度取决于电脑端上传频率，过期数据会标记为未知或已过期。

完成提醒可在「会话」或「连接」页开启，需要通知权限并显示常驻通知。首次快照只建立基线，空闲、消失或推断活动不会被当作完成。Android 后台预算、省电策略和网络可能暂停或延迟监控；详细行为与验收步骤见 [开发指南](docs/DEVELOPMENT.md)。

长按系统桌面 → 微件 → 选择 **Token Monitor · 今日用量 / 紧凑速览 / 多周期总览 / 额度监控 / 7日趋势 / 工具分布** 可添加六类纯数据展示自适应桌面卡片（不含操作按钮，轻触卡片打开应用），长按拖拉边框可切换尺寸布局。微件显示带日期与时间的快照，系统约每 30 分钟请求刷新，实际执行可能延后；前台打开应用也会同步最新数据，并可在设置页的微件画廊中预览效果。

「连接」页的「软件更新」显示实际安装版本。自动检查默认开启，启动应用时检查新版本并弹窗展示说明，可选择“下载并安装”或“稍后再说”；普通前后台切换沿用 12 小时间隔，也可关闭自动检查后手动检查。更新提示独立于 Hub 连接，关闭提示后仍可在设置页继续更新。

安装包由 App 内下载，支持进度、取消和失败重试。下载后校验大小、SHA-256、包名、版本和原有正式签名，校验失败会阻止安装。首次安装更新时，系统可能要求允许 Token Monitor 安装应用；授权返回后会重新校验，再打开系统安装器由你确认。下载文件保存在应用私有目录，不需要存储权限；旋转屏幕、折叠屏切换或系统深浅色切换不会重置页面或中断下载，已完成的包可在复核后继续安装。详见 [更新流程与验证](docs/UPDATES.md)。

## 从源码构建

环境要求：**JDK 17、Node.js 22.15+、Android SDK Platform 36、Build Tools 35.0.0**。工程使用 Gradle Wrapper 8.13 和 Android Gradle Plugin 8.13.2。

```bash
git clone https://github.com/AoXIUy/token-monitor-For-Android.git
cd token-monitor-For-Android
npm ci --prefix ui
```

在 Android Studio 中直接打开仓库根目录，设置 JDK 17 并安装对应 SDK。Android Studio 的环境中也需要能够运行 Node.js 和 npm。

macOS / Linux：

```bash
sh ./gradlew assembleDebug lint
```

Windows PowerShell：

```powershell
.\gradlew.bat assembleDebug lint
```

Gradle 会先校验 TypeScript 并构建 React 界面。Debug APK 输出到 `app/build/outputs/apk/debug/app-debug.apk`，使用 Android 默认调试签名。正式签名与 Release 构建见 [开发指南](docs/DEVELOPMENT.md#正式签名)。

## 开发与验证

```bash
npm run verify                 # Node 展示/状态测试、Java 校验、React 类型检查和构建
npm run dev --prefix ui         # 仅本地界面开发预览
sh ./gradlew assembleDebug assembleDebugAndroidTest lint
sh ./gradlew connectedDebugAndroidTest  # 需要专用模拟器或测试设备
```

浏览器预览使用演示数据和模拟交互，不能替代 Android 原生 WebView、Keystore、通知和微件验收。仪器测试会清空测试设备中本 App 的连接配置。GitHub CI 配置见 [android.yml](.github/workflows/android.yml)。[Release 工作流](.github/workflows/release.yml) 在推送版本标签或手动触发后，先复用完整 CI，通过后正式签名并发布；配置与后续版本发布步骤见 [Actions 发布指南](docs/RELEASING.md)。

工程以 Java 原生层处理网络、加密存储、通知和微件，React + TypeScript 在本地 WebView 中展示界面；运行时不依赖 CDN 或远程字体。源码与边界约定见 [开发指南](docs/DEVELOPMENT.md)。

后续功能的现状对照、优先级、工作量和验收条件见 [新增功能与改进开发计划书](docs/plans/2026-11-04-feature-development-plan.md)；该计划为评审建议，未实现功能以文中标注为准。

## 数据与隐私

- Hub 连接仅调用允许的 GET 接口，不注册采集设备、不上传用量、不修改订阅、不删除设备。软件更新独立读取固定仓库的 GitHub 公开 Release 接口，不向它发送 Hub 凭据或统计。
- shared secret 由原生层通过 Android Keystore 的 AES-GCM 密钥加密保存，已有凭据不返回网页；更换地址需要重新输入 secret。
- WebView 仅加载 APK 中允许的本地资源，页面不直接访问网络；原生请求使用系统 TLS 校验并拒绝重定向。
- 不持久化完整统计快照或对话正文；提醒去重和微件只保存必要的有界摘要，应用禁用云备份。
- 额度历史只在本机保存散列账户 / 工作区身份、数值、时间和日汇总，不保存账户名称、邮箱或凭据，不上传 Hub；明细保留 180 个本地日，日汇总保留 730 个本地日。

## 致谢、参考开源项目与许可

- **[Javis603/token-monitor](https://github.com/Javis603/token-monitor)** — 官方主线项目、Hub / Worker 协议与 `src/shared/` 共享计算模块。
- **[AoXIUy/token-monitor](https://github.com/AoXIUy/token-monitor)** — 配套桌面端与 Node Hub 分支，提供只读 AG 账号池快照、在线会话对话、审批提醒、项目分析报告、AI 总结与 OpenClaw 微信集成后端。
- **[lbjlaq/Antigravity-Manager](https://github.com/lbjlaq/Antigravity-Manager)** — Antigravity 账号池模型配额分组、客户端激活槽位与数据结构的开源参考。
- **[farion1231/cc-switch](https://github.com/farion1231/cc-switch)** — 桌面端 Antigravity / Codex 本地会话日志解析格式参考（Android 端仅通过受限只读接口消费，不依赖其运行时或凭据）。
- **[openclaw/openclaw](https://github.com/openclaw/openclaw)** — OpenClaw 微信通道与 MCP 集成生态（Android 端只读展示周期报告的微信推送状态）。
- **[junhoyeo/tokscale](https://github.com/junhoyeo/tokscale)** — 上游底层 AI 工具日志解析与 Token 统计引擎。

遵循 [MIT License](LICENSE)，保留原作者版权声明。
