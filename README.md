# dsh-l1-monitor

在左侧栏增加一个 **L1 资源池实时监控** 主面板，复刻 portalx GPU 看板（`/computility/gpu-dashboard/monitoring`）中 L1 调度观测的内容。

- **左侧栏入口**：`L1 调度观测`（主面板）
- **页面只读**：不执行调度、取消或修改任务
- **登录态复用**：Host 半边通过本机共享 [`campus-auth`](https://github.com/dengnianchen) 模块访问 portalx 接口；浏览器只读取本插件同源快照，不接触 cookie / token

## 页面内容

### 左侧栏状态卡

左侧栏（OSS 用量与模型负载之间）新增紧凑的「L1 调度观测」卡片（侧栏收起成窄条时不显示）：

- 标题行最右是设置图标，点击跳到本插件的设置页
- 第一行（节点剩余卡数 + 4 个可调度规格）合并为一行，点击跳到主面板的「共享池概况」标签页
- 当前账号每个可见配额组的卡片：GPU 申请 / 并发额度、运行中与排队中任务数，点击跳到主面板的「配额组资源」标签页
- 数据与主面板共用同一份 `/dsh-l1-monitor/state` 快照，默认每 10 秒刷新

### 设置页

`插件 → L1 资源池监控 → 设置`（或侧栏卡片右上角的设置图标）：

- 展示当前集群平台登录状态（已登录 / 登录已失效 / 无法确定 / 检测失败）
- 登录失效时显示「打开浏览器登录」按钮；Host 经 `campus-auth` 打开有头浏览器等待扫码，完成后自动关闭并回到无头模式
- 自动轮询登录状态，也可手动「重新检测」

### 共享池概况

- 四项指标：**节点可分配 / GPU 申请量 / 节点剩余 / 未调度 Pod 申请**
- **CPU 与内存供需** 表：CPU / 核、内存 / GiB 的池内空闲与排队申请（节点理论供给源未提供时显示 `—`）
- **可调度规格**：1 / 2 / 4 / 8 卡规格数量（来自 task-queue 的调度侧口径，不是空闲卡简单换算）
- **全局 GPU 俯视图**：
  - 节点卡片 / 列表两种视图
  - 搜索节点、工作负载、配额组；筛选 `全部节点`、`Ready · 剩余至少 4 卡`、`Ready · 剩余至少 8 卡`、`Ready`、`NotReady`、`状态未知`、`有污点`
  - 按配额组高亮节点
  - 节点卡片展示短名、剩余卡数、逻辑 GPU 槽位、CPU / MEM Request 进度条、状态与最近调度/污点标记
  - 点击节点打开详情抽屉：完整节点名、GPU 申请/可分配/剩余、CPU/MEM Request、污点、逻辑槽位及其工作负载 / 命名空间 / 配额组
  - 图例：已申请 / 有余量 / 最近调度 / 负载结束

### 配额组资源

- 配额组 / 项目、卡时消耗 / 总额度及消耗比例、GPU 申请 / 并发额度及比例、运行中、排队中、归属中心

### 任务队列

- 汇总：排队工作负载、排队 GPU 申请、等待副本、有排队的配额组
- 子页签：**运行中 / 排队中 / 已调度等待统计 / 近期调度**
- 工作负载搜索、按配额组过滤、分页（20 条/页）

## 数据来源（均为只读 GET）

基础地址 `https://portalx.pjlab.org.cn/computility/gpu-dashboard`：

| 接口 | 用途 |
|---|---|
| `/api/v1/observability/nodes` | 节点卡片、总览指标（Host 压缩后下发） |
| `/api/v1/observability/task-queue` | 压力指标、可调度规格、排队/运行任务、等待统计 |
| `/api/v1/observability/queue` | 队列计数、配额组过滤列表 |
| `/api/v1/observability/quota-groups` | 配额组资源页 |
| `/api/v1/observability/events` | 近期调度 |
| `/api/v1/session` | 当前用户显示 |

注意两个口径差异：

- **节点剩余** = nodes 接口 `sourceFreeGpu`（所有节点空闲卡之和）
- **可调度规格** = task-queue 接口 `pressure.oneGpu/twoGpu/fourGpu/eightGpu`（调度侧过滤掉 node selector / affinity / taint / CPU 不足后的口径）

两者刷新时间也可能差 1 分钟左右，面板分别显示「节点更新于」「队列更新于」。

## 前置条件：本机共享校园登录态

本插件依赖本机安装的 `campus-auth` 模块（默认 `~/.local/lib/campus-auth/index.mjs`）以及已登录的 `cluster` 应用（`portalx.pjlab.org.cn`）：

```sh
campus-auth status --all-apps
campus-auth login --app cluster    # 首次或登录失效时扫码
```

`campus-auth` 维护专用 Chrome profile + CDP 浏览器，Host 通过它在已登录页面上下文里调用 portalx 接口；本插件不读取/导出 cookie。

登录失效时面板会显示「集群平台登录失效」，并提示执行上面的 login 命令；登录后点「刷新」即可。

## 安装

```sh
dsh plugin --profile web install github:dengnianchen/dsh-l1-monitor#v0.1.0-alpha.8
```

或在 Web GUI 的 Plugins 页添加。**首次安装**（新包名）需要重启宿主；同包名升级通常热生效。

## 配置

包内 patch 故意不带 `config`，不配也能跑。可在 profile 的 `cordis.patch.yml` 用同名 row override：

```yaml
- id: l1-monitor
  name: '@dyapple/dsh-l1-monitor'
  config:
    refreshMs: 10000        # 2000–120000，默认 10000
    timeoutMs: 25000        # 2000–60000，默认 25000
    baseUrl: https://portalx.pjlab.org.cn/computility/gpu-dashboard
    app: cluster            # campus-auth 配置里的 app 名
    campusAuthModule: ~/.local/lib/campus-auth/index.mjs
```

- `refreshMs`：浏览器轮询与 Host 快照缓存 TTL；面板隐藏时浏览器停止轮询
- `timeoutMs`：Host 单次调用 portalx 接口的超时
- `app`：`campus-auth` 配置里的应用名（默认 `cluster`）
- `campusAuthModule`：共享鉴权模块路径，支持 `~`

## Host 路由

- `GET /dsh-l1-monitor/state[?force=1]`：只读快照（压缩节点、汇总、配额组、等待/事件；不含完整队列列表）
- `GET /dsh-l1-monitor/queue?phase=running|pending&q=&group=&page=&pageSize=`：按需分页读取任务队列
- `GET /dsh-l1-monitor/node?id=<node id>`：按需读取节点详情（含槽位工作负载）
- `GET /dsh-l1-monitor/auth`：当前集群平台登录态（通过 `campus-auth` 探针检测）
- `POST /dsh-l1-monitor/login`：后台打开有头浏览器等待扫码登录（幂等，登录进行中会复用）
- `GET /dsh-l1-monitor/health`：配置摘要

## 开发与验证

```sh
node --check index.js && node --check client.js
node tests/host.test.mjs
```

开发期只装进 3098 沙箱；通过沙箱验证后再按双轨流程发版，主 DSH 只安装 GitHub tag。

## 版本

- `0.1.0-alpha.8`：去掉侧栏「节点剩余」块的圆角外框与背景，直接以文字展示。
- `0.1.0-alpha.7`：设置页去掉「L1 调度观测 · 设置」标题行与卡片边框/背景，改为全宽布局。
- `0.1.0-alpha.6`：侧栏卡片改为「L1 调度观测」标题 + 设置图标；节点剩余与可调度规格合并为一行并可点击进入共享池概况；配额组卡片可点击进入配额组资源页；去掉「我的配额组」标题与「打开完整面板」；新增插件设置页（登录状态展示、一键打开浏览器登录）与 `/auth`、`/login` 接口。
- `0.1.0-alpha.5`：修复左侧栏 L1 共享池卡片未撑满侧栏、比其他侧栏卡片窄的问题（补 `width:100%; flex:0 0 100%; box-sizing:border-box`）。
- `0.1.0-alpha.4`：左侧栏新增「L1 共享池」状态卡（节点剩余、可调度规格、当前账号配额组的 GPU 申请/并发额度与运行/排队任务数）。
- `0.1.0-alpha.3`：上游 nodes/queue 的 `status=partial` 是固定源状态（performance/quota section 默认关闭），不再据此显示「局部可用」横幅；只有接口失败或回退旧数据时才提示。
- `0.1.0-alpha.2`：修复状态快照丢失配额组摘要导致高亮/搜索失效；配额组改为真正高亮不过滤；补局部可用提示、节点详情加载/错误态、抽屉焦点管理与无障碍标签；可读性细节。
- `0.1.0-alpha.1`：首版（共享池概况、节点卡片/列表/详情、配额组资源、任务队列）
