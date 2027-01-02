# dsh-l1-monitor

在左侧栏增加一个 **L1 资源池实时监控** 主面板，复刻 portalx GPU 看板（`/computility/gpu-dashboard/monitoring`）中 L1 调度观测的内容。

- **左侧栏入口**：`L1 调度观测`（主面板）
- **页面只读**：不执行调度、取消或修改任务
- **登录态复用**：Host 半边通过本机 [`headless-chrome-server`](https://github.com/dengnianchen) 后台浏览器服务的客户端访问 portalx 接口；浏览器只读取本插件同源快照，不接触 cookie / token

## 页面内容

### 左侧栏状态卡

左侧栏（OSS 用量与模型负载之间）新增紧凑的「L1 调度观测」卡片（侧栏收起成窄条时不显示）：

- 标题行最右是设置图标，点击跳到本插件的设置页
- 第一行（节点剩余卡数 + 4 个可调度规格）合并为一行，点击跳到主面板的「共享池概况」标签页
- 当前账号每个可见配额组的卡片：GPU 申请 / 并发额度、运行中与排队中任务数，点击跳到主面板的「配额组资源」标签页；悬停时在上方浮出该配额组当前队列（每项两行：任务名 + 申请卡数；创建人 + 状态图标与运行/等待时长）
- 数据与主面板共用同一份 `/dsh-l1-monitor/state` 快照，默认每 10 秒刷新

### 设置页

`插件 → L1 资源池监控 → 设置`（或侧栏卡片右上角的设置图标）：

- 展示当前集群平台登录状态（已登录 / 登录已失效 / 无法确定 / 检测失败）
- 登录失效时显示「打开浏览器登录」按钮；Host 经 `headless-chrome-server` 客户端请服务打开登录窗口等待扫码，完成后服务自动回到无头模式
- 自动轮询登录状态，也可手动「重新检测」

### 共享池概况

- 四项指标：**节点可分配 / GPU 申请量 / 节点剩余 / 未调度 Pod 申请**
- **CPU 与内存供需** 表：CPU / 核、内存 / GiB 的池内空闲与排队申请（节点理论供给源未提供时显示 `—`）
- **可调度规格**：1 / 2 / 4 / 8 卡规格数量（来自 task-queue 的调度侧口径，不是空闲卡简单换算）
- **历史趋势**（节点卡片上方）：折线图展示节点剩余卡数与 4 个可调度规格的历史，支持 12 小时 / 24 小时 / 48 小时 / 一周窗口切换；悬停显示该时刻的剩余与 1/2/4/8 卡规格数量。数据来自本地 `history.jsonl`
- **全局 GPU 俯视图**：
  - 节点卡片 / 列表两种视图
  - 搜索节点、工作负载、配额组；筛选 `全部节点`、`Ready · 剩余至少 4 卡`、`Ready · 剩余至少 8 卡`、`Ready`、`NotReady`、`状态未知`、`有污点`
  - 按配额组高亮节点
  - 排序：默认按剩余卡数降序，可切换为节点名升序（卡片与列表视图共用）
  - 节点卡片展示短名、剩余卡数、逻辑 GPU 槽位、CPU / MEM Request 进度条、状态与最近调度/污点标记
  - 点击节点打开详情抽屉：完整节点名、GPU 申请/可分配/剩余、CPU/MEM Request、污点、逻辑槽位及其工作负载 / 命名空间 / 配额组
  - 图例：已申请 / 有余量 / 最近调度 / 负载结束

### 配额组资源

- 配额组 / 项目、卡时消耗 / 总额度及消耗比例、GPU 申请 / 并发额度及比例、运行中、排队中、归属中心
- 点击配额组行（或行首 ▸）可展开该配额组当前的队列信息：运行中与排队中任务合并在同一张紧凑列表里，行首用 ▶ / 🕐 图标区分状态；展示工作负载、资源申请（`N 卡（M 副本）`）、节点 / 等待原因、运行/等待时长与提交人（等待原因超长时省略并悬停看全文），支持分页

### 任务队列

- 汇总：排队工作负载、排队 GPU 申请、等待副本、有排队的配额组
- 子页签：**运行中 / 排队中 / 已调度等待统计 / 近期调度**
- 工作负载搜索、按配额组过滤、分页（20 条/页）

## 后台采集与本地记录

参考 `dsh-inkstone-usage` 的架构：一个后台采集器持续写入本地镜像，插件 Host 只读本地记录，不再自己轮询 portalx。

```
portalx 看板接口 ──(headless-chrome-server 客户端 → 服务)──► bin/collect.mjs
                                                              ├─► snapshot.json   最近一次成功快照（节点/配额组/队列…）
                                                              ├─► status.json     最近一次采集结果、登录态、耗时
                                                              └─► history.jsonl   每次采样：剩余卡数 + 4 规格 + 配额组
插件 Host / 客户端 / 侧栏卡片 ──读──► 以上本地文件
```

- **定时**：默认由系统 cron 每分钟跑一次 `bin/collect.mjs`；安装/更新 crontab：

  ```sh
  sh /path/to/@dyapple/dsh-l1-monitor/bin/install-cron.sh
  sh .../bin/install-cron.sh --print    # 只看会写入的 cron 行
  sh .../bin/install-cron.sh --remove   # 移除
  ```

  手工跑一次：`node .../bin/collect.mjs`。每行 crontab 带 `# dsh-l1-monitor` 标记，重复安装会替换而不是叠加。
- **兜底**：如果忘了装 cron 或 cron 坏了，镜像超过 `watchdogMs`（默认 150 秒）没有更新时，Host 会用同一个采集库在文件锁保护下兜底采集一次；多个 DSH 实例只会有一个真正去拉。
- **数据目录**：默认 `<DSH_HOME>/l1-monitor`（`DSH_HOME` 未设置时为 `~/.dsh/l1-monitor`），可用 `dataDir` 覆盖。
- **历史**：每条 record 记录时间 `t`、`free`（节点剩余卡数）、`specs`（1/2/4/8 规格数量）、`quota`（每个配额组的 GPU 申请/并发额度、运行中/排队中任务数）。默认采样间隔 1 分钟，`historyRetentionDays` 默认 14 天；历史文件过大时自动裁剪。
- **插件 Host 只在 `/login` 和兜底采集时接触 headless-chrome-server 客户端**；常规数据展示全部来自本地文件。

## 数据来源（均为只读 GET，由后台采集器调用）

基础地址 `https://portalx.pjlab.org.cn/computility/gpu-dashboard`：

| 接口 | 用途 |
|---|---|
| `/api/v1/observability/nodes` | 节点卡片、总览指标（Host 压缩后下发） |
| `/api/v1/observability/task-queue` | 压力指标、可调度规格、排队/运行任务、等待统计 |
| `/api/v1/observability/queue` | 队列计数、配额组过滤列表 |
| `/api/v1/observability/quota-groups` | 配额组资源页 |
| `/api/v1/observability/events` | 近期调度 |
| `/api/v1/session` | 当前用户显示 |

Host 不再直接请求这些接口；`bin/collect.mjs` 每分钟采集一次并写入本地镜像，插件各视图读取本地快照与历史。

注意两个口径差异：

- **节点剩余** = nodes 接口 `sourceFreeGpu`（所有节点空闲卡之和）
- **可调度规格** = task-queue 接口 `pressure.oneGpu/twoGpu/fourGpu/eightGpu`（调度侧过滤掉 node selector / affinity / taint / CPU 不足后的口径）

两者刷新时间也可能差 1 分钟左右，面板分别显示「节点更新于」「队列更新于」。

## 前置条件：本机共享后台浏览器服务

本插件依赖本机运行的 `headless-chrome-server` 后台浏览器服务（客户端默认 `~/.local/lib/headless-chrome-server/client.mjs`）以及已登录的 `cluster` 应用（`portalx.pjlab.org.cn`）：

```sh
headless-chrome-server status --all-apps
headless-chrome-server login --app cluster    # 首次或登录失效时扫码
```

`headless-chrome-server` 维护专用 Chrome profile 与后台浏览器；本插件通过其客户端（`fetchJson` / `reauth` / `cookies` / `login`）访问 portalx 接口，不直接连接 CDP、不启停 Chrome，也不读取/导出 cookie 值。

登录失效时面板会显示「集群平台登录失效」，并提示执行上面的 login 命令；登录后点「刷新」即可。

## 安装

```sh
dsh plugin --profile web install github:dengnianchen/dsh-l1-monitor#v0.1.0-alpha.25
```

或在 Web GUI 的 Plugins 页添加。**首次安装**（新包名）需要重启宿主；同包名升级通常热生效。

## 配置

包内 patch 故意不带 `config`，不配也能跑。可在 profile 的 `cordis.patch.yml` 用同名 row override：

```yaml
- id: l1-monitor
  name: '@dyapple/dsh-l1-monitor'
  config:
    refreshMs: 10000        # 2000–120000，默认 10000（浏览器端读本地快照的轮询间隔）
    timeoutMs: 25000        # 2000–60000，默认 25000（采集器单次调用 portalx 的超时）
    baseUrl: https://portalx.pjlab.org.cn/computility/gpu-dashboard
    app: cluster            # headless-chrome-server 配置里的 app 名
    chromeServerModule: ~/.local/lib/headless-chrome-server/client.mjs
    dataDir: ~/.dsh/l1-monitor   # 本地镜像目录，默认 <DSH_HOME>/l1-monitor
    watchdogMs: 150000      # 60000–600000，兜底采集阈值，默认 150000
    historyRetentionDays: 14 # 1–60，历史保留天数
```

- `refreshMs`：浏览器读取本地快照的轮询间隔；面板隐藏时浏览器停止轮询
- `timeoutMs`：采集器单次调用 portalx 接口的超时
- `app`：`headless-chrome-server` 配置里的应用名（默认 `cluster`）
- `chromeServerModule`：headless-chrome-server 客户端模块路径，支持 `~`
- `dataDir`：本地镜像目录；后台采集器与 Host 必须指向同一个目录（cron 通过 `DSH_HOME` 解析默认值）
- `watchdogMs`：Host 兜底采集阈值（镜像超过该时间未更新时由 Host 补一次）
- `historyRetentionDays`：历史记录保留天数（默认 14，覆盖一周窗口）

## Host 路由

- `GET /dsh-l1-monitor/state[?force=1]`：从本地镜像读取的只读快照（压缩节点、汇总、配额组、等待/事件；不含完整队列列表）
- `GET /dsh-l1-monitor/history?window=12h|24h|48h|7d`：本地历史折线图序列（按窗口过滤并降采样）
- `GET /dsh-l1-monitor/queue?phase=running|pending|all&q=&group=&page=&pageSize=`：按需分页读取本地快照里的任务队列（`all` 合并运行中与排队中，运行中在前）
- `GET /dsh-l1-monitor/node?id=<node id>`：按需读取本地快照里的节点详情（含槽位工作负载）
- `GET /dsh-l1-monitor/auth`：从本地 `status.json` 读取当前登录态（无记录时先触发一次兜底采集）
- `POST /dsh-l1-monitor/login`：请求 headless-chrome-server 打开登录窗口等待扫码；成功后触发一次采集刷新本地镜像
- `GET /dsh-l1-monitor/health`：配置与采集状态摘要

## 开发与验证

```sh
node --check index.js && node --check client.js && node --check lib/snapshot.mjs && node --check lib/collect.mjs && node --check bin/collect.mjs
node tests/host.test.mjs
node bin/collect.mjs --json            # 手工跑一次后台采集
```

开发期只装进 3098 沙箱；通过沙箱验证后再按双轨流程发版，主 DSH 只安装 GitHub tag。

## 版本

- `0.1.0-alpha.25`：迁移到 `headless-chrome-server` 后台浏览器服务客户端：配置键 `chromeServerModule`（默认 `~/.local/lib/headless-chrome-server/client.mjs`），采集器改用客户端 `fetchJson` / `cookies` / `reauth`，Host 登录改用客户端 `login`；不再直接连接 CDP 或启停 Chrome；登录提示命令改为 `headless-chrome-server login --app cluster`。
- `0.1.0-alpha.24`：修复上游 `waitTime=null` 被转成 `0` 导致排队任务一直显示「0秒」的问题：快照保留 null，客户端回退按 `since` 计算等待时长。
- `0.1.0-alpha.23`：全局 GPU 俯视图新增节点排序，默认按剩余卡数降序，可切换为节点名升序。
- `0.1.0-alpha.22`：侧栏配额组悬停浮层显示当前队列（两行：任务名 + 申请卡数 / 创建人 + 状态图标与运行/等待时长），移除配额组卡片原有的原生 title tooltip。
- `0.1.0-alpha.21`：配额组展开表「时间」列改为「运行/等待时长」（运行中按启动时间换算，排队中显示等待时长，悬停看启动时间）；资源列改为 `N 卡（M 副本）` 形式。
- `0.1.0-alpha.20`：修复历史趋势图悬停位置与数值错位：鼠标横坐标改为换算成时间后匹配最近的真实采样点（兼容采样缺口 / 非均匀降采样），十字线与提示数值和鼠标位置一致。
- `0.1.0-alpha.19`：配额组展开区把运行中与排队中合并为一个列表，用状态图标区分；`/queue` 接口新增 `phase=all` 支持。
- `0.1.0-alpha.18`：优化配额组展开区样式：去掉冗余列与内层边框卡片，改为紧凑单行任务列表（资源合并为一行、等待原因截断并可悬停查看、展开高度约减半）。
- `0.1.0-alpha.17`：配额组资源页支持点击展开配额组，查看该配额组当前的运行中 / 排队中任务队列（复用 `/queue?group=`，支持分页与子标签切换）。
- `0.1.0-alpha.16`：折线图高度还原为 220px（取消上一版的压缩），字号、线宽与共享纵轴保持不变。
- `0.1.0-alpha.15`：折线图按容器实际像素宽度渲染（viewBox 跟随容器宽度，不再等比放大），坐标轴字号与「历史趋势」标题同为 13px，图表高度再减半到 110px，线宽进一步缩细（节点剩余 1px、其余 0.75px），网格线更淡。
- `0.1.0-alpha.14`：历史折线图改为单一共享纵轴（节点剩余与各规格同值同高）；线条缩细（节点剩余 1.25px、其余 1px），字号、图例、坐标轴、悬停提示和图表高度一并缩小。
- `0.1.0-alpha.13`：共享浏览器开启 `--restore-last-session` 保留 IAM 会话；采集器在 portalx 401 且存在 IAM 会话时自动走服务台 SSO 静默续期并重试。
- `0.1.0-alpha.12`：配额组卡片去掉常驻外框/背景，改为与上方整行一致的 hover 圆角背景。
- `0.1.0-alpha.11`：配额组卡片去掉项目名行；运行中/排队中数量移到配额组名称右侧并改为图标+数字（悬停显示文字说明）。
- `0.1.0-alpha.10`：侧栏卡片「节点剩余」改为「剩余」并垂直居中，整行 hover 背景圆角；标题栏改为不可点击（仍保留设置图标）。
- `0.1.0-alpha.9`：新增后台采集器（`bin/collect.mjs`，cron 每分钟）与本地镜像 `snapshot.json / status.json / history.jsonl`；Host 改为只读本地记录（cron 缺失时兜底采集）；主面板新增历史折线图（节点剩余 + 4 可调度规格，12h/24h/48h/一周窗口，悬停提示）。
- `0.1.0-alpha.8`：去掉侧栏「节点剩余」块的圆角外框与背景，直接以文字展示。
- `0.1.0-alpha.7`：设置页去掉「L1 调度观测 · 设置」标题行与卡片边框/背景，改为全宽布局。
- `0.1.0-alpha.6`：侧栏卡片改为「L1 调度观测」标题 + 设置图标；节点剩余与可调度规格合并为一行并可点击进入共享池概况；配额组卡片可点击进入配额组资源页；去掉「我的配额组」标题与「打开完整面板」；新增插件设置页（登录状态展示、一键打开浏览器登录）与 `/auth`、`/login` 接口。
- `0.1.0-alpha.5`：修复左侧栏 L1 共享池卡片未撑满侧栏、比其他侧栏卡片窄的问题（补 `width:100%; flex:0 0 100%; box-sizing:border-box`）。
- `0.1.0-alpha.4`：左侧栏新增「L1 共享池」状态卡（节点剩余、可调度规格、当前账号配额组的 GPU 申请/并发额度与运行/排队任务数）。
- `0.1.0-alpha.3`：上游 nodes/queue 的 `status=partial` 是固定源状态（performance/quota section 默认关闭），不再据此显示「局部可用」横幅；只有接口失败或回退旧数据时才提示。
- `0.1.0-alpha.2`：修复状态快照丢失配额组摘要导致高亮/搜索失效；配额组改为真正高亮不过滤；补局部可用提示、节点详情加载/错误态、抽屉焦点管理与无障碍标签；可读性细节。
- `0.1.0-alpha.1`：首版（共享池概况、节点卡片/列表/详情、配额组资源、任务队列）
