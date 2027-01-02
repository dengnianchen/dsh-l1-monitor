/**
 * Browser half of dsh-l1-monitor.
 *
 * One left-sidebar entry + main-panel page that mirrors the portalx
 * "L1调度观测" view: shared-pool metrics, CPU/memory supply, schedulable
 * specs, the global GPU node map (cards / list / detail), quota groups and
 * task queues. All reads go through the Host half's `/dsh-l1-monitor/*`
 * routes; the browser never sees portalx cookies or tokens.
 */
window.__ModuleLoader__.load({
  id: '@dyapple/dsh-l1-monitor',
  factory(require) {
    const React = require('react')
    const { createPortal } = require('react-dom')
    const h = React.createElement
    const { useState, useEffect, useMemo, useCallback, useRef } = React

    const NS = 'l1-monitor'
    const PANEL_ID = 'l1-monitor'
    const PACKAGE_NAME = '@dyapple/dsh-l1-monitor'
    const ROUTE = '/dsh-l1-monitor'
    const PAGE_SIZE = 20
    const TAB_EVENT = 'dsh-l1-monitor:select-tab'
    let pendingTab = 'overview'
    function requestTab(tab) {
      if (tab !== 'overview' && tab !== 'quota' && tab !== 'queue') return
      pendingTab = tab
      try { window.dispatchEvent(new CustomEvent(TAB_EVENT, { detail: { tab } })) } catch {}
    }

    // ── dictionaries ────────────────────────────────────────────────────────

    const zh = {
      title: 'L1 调度观测',
      subtitle: 'H 集群 · L1 共享资源池实时监控',
      tabOverview: '共享池概况',
      tabQuota: '配额组资源',
      tabQueue: '任务队列',
      refresh: '刷新',
      refreshing: '刷新中…',
      loading: '正在读取…',
      retry: '重试',
      nodesUpdated: '节点更新于 {time}',
      queueUpdated: '队列更新于 {time}',
      partial: '局部可用',
      stale: '数据可能已过期：{error}',
      authTitle: '集群平台登录失效',
      authHint: '请在终端执行下面的命令扫码登录，完成后点击重试。',
      authCommand: 'headless-chrome-server login --app cluster',
      errorTitle: '读取监控数据失败',
      empty: '暂无数据',
      metricAlloc: '节点可分配',
      metricRequested: 'GPU 申请量',
      metricFree: '节点剩余',
      metricQueued: '未调度 Pod 申请',
      unitCard: '卡',
      supplyTitle: 'CPU 与内存供需',
      supplyHint: '来源提供的资源供给、空闲与排队申请',
      colResource: '资源',
      colTheoretical: '节点理论供给',
      colFree: '池内空闲',
      colQueued: '排队申请',
      cpuCores: 'CPU / 核',
      memGiB: '内存 / GiB',
      specsTitle: '可调度规格',
      specLabel: '{n} 卡规格',
      specUnit: '个',
      nodeTitle: '全局 GPU 俯视图',
      viewCards: '节点卡片',
      viewList: '列表',
      searchNodes: '搜索节点 / 工作负载 / 配额组',
      filterAll: '全部节点',
      sortNodes: '节点排序',
      sortFree: '剩余卡数（降序）',
      sortName: '节点名（升序）',
      filterFree4: 'Ready · 剩余至少 4 卡',
      filterFree8: 'Ready · 剩余至少 8 卡',
      filterReady: 'Ready',
      filterNotReady: 'NotReady',
      filterUnknown: '状态未知',
      filterTaint: '有污点',
      quotaHighlight: '配额组高亮',
      quotaAll: '全部配额组',
      legendUsed: '已申请',
      legendFree: '有余量',
      legendRecent: '最近调度',
      legendEnded: '负载结束',
      showingNodes: '显示 {shown} / {total} 个节点',
      loadMore: '显示更多（剩余 {n}）',
      noNodes: '没有符合条件的节点',
      cpuRequest: 'CPU Request',
      memRequest: 'MEM Request',
      unitCore: '核',
      unitGiB: 'GiB',
      nodeReady: 'Ready',
      nodeNotReady: 'NotReady',
      nodeUnknown: '状态未知',
      badgeRecent: '最近调度',
      badgeEnded: '负载结束',
      badgeTaint: '污点 {n}',
      nodeFreeTitle: '剩余 {n} 卡',
      nodeCardAria: '{id}，{status}，请求占用 {req} / {alloc} 卡',
      nodeFreeBadge: '余 {n}',
      detailLoading: '正在读取完整节点信息…',
      detailError: '完整节点信息读取失败：{error}',
      detailRetry: '重试',
      detailWorkloadPending: '读取工作负载信息…',
      detailWorkloadUnavailable: '工作负载信息不可用',
      colNode: '节点',
      colStatus: '状态',
      colNodeOrReason: '节点 / 等待原因',
      colTaints: '污点',
      close: '关闭',
      slotTitle: '逻辑槽位 {i} · {state}',
      slotFree: '空闲',
      slotUsed: '已申请',
      detailGpu: 'GPU 申请 / 可分配 / 剩余',
      detailCpu: 'CPU Request',
      detailMem: 'MEM Request',
      detailTaints: '污点',
      detailSlots: '逻辑槽位',
      detailNoWorkload: '空闲',
      quotaSearch: '搜索配额组 / 项目',
      quotaExpand: '展开队列',
      quotaCollapse: '收起队列',
      quotaReplicas: '{n} 副本',
      quotaEmpty: '没有可见的配额组资源',
      qName: '配额组 / 项目',
      qBudget: '卡时消耗 / 总额度',
      qGpu: 'GPU 申请 / 并发额度',
      qRunning: '运行中',
      qPending: '排队中',
      qCenter: '归属中心',
      qBudgetRatio: '当前周期额度消耗比例',
      qUnit: '卡时',
      queueQueuedWorkloads: '排队工作负载',
      queueQueuedGpu: '排队 GPU 申请',
      queueWaitingReplicas: '等待副本',
      queuePendingGroups: '有排队的配额组',
      subRunning: '运行中',
      subPending: '排队中',
      subWaits: '已调度等待统计',
      subEvents: '近期调度',
      queueSearch: '搜索工作负载 / 配额组 / 提交人',
      queueGroupAll: '全部配额组任务',
      colWorkload: '工作负载',
      colGroup: '配额组 / 项目',
      colRequest: '资源申请',
      colNodes: '节点',
      colSubmitter: '提交人',
      colCreated: '创建 / 等待',
      colReason: '等待原因',
      colReplicas: '副本数',
      colGpuPerReplica: 'GPU / 副本',
      colCpu: 'CPU',
      colMemory: '内存',
      colP50: 'P50',
      colP90: 'P90',
      colAvg: '平均',
      colMax: '最大',
      colTime: '时间',
      colDuration: '运行/等待时长',
      colEvent: '事件',
      colEventGpu: 'GPU',
      colWaitSeconds: '等待',
      colEventStatus: '状态',
      eventScheduled: '负载占用',
      eventEnded: '负载释放',
      noWorkloads: '当前没有符合条件的任务',
      gpuRequestLine: '{gpu} GPU 申请 / 卡',
      waitingReplicas: '等待副本 {n}',
      runningReplicas: '副本 {n}',
      perReplica: '单副本资源 {gpu} GPU',
      cpuMemLine: 'CPU {cpu} · 内存 {memory}',
      createdNow: '创建至今 {age}',
      sinceLabel: '创建于 {time}',
      submitterLine: '提交人 {name}',
      prev: '上一页',
      next: '下一页',
      pageInfo: '第 {page} / {pages} 页 · 共 {total} 条',
      unitD: '天',
      unitH: '小时',
      unitM: '分',
      unitS: '秒',
      footerNote: '只读监控 · 数据来自 portalx L1 调度观测',
      noQueueData: '暂未取得队列缓存，请稍后刷新',
      chartTitle: '历史趋势',
      chartHint: '后台每分钟采集 · 节点剩余与可调度规格',
      chart12h: '12 小时',
      chart24h: '24 小时',
      chart48h: '48 小时',
      chart7d: '一周',
      chartLoading: '正在读取历史记录…',
      chartEmpty: '暂无足够的历史记录（后台每分钟采集一次）',
      chartError: '历史记录读取失败：{error}',
      sidebarTitle: 'L1 调度观测',
      sidebarUpdated: '更新于 {time}',
      settingsTitle: 'L1 调度观测 · 设置',
      settingsLoginTitle: '集群平台登录状态',
      settingsChecking: '检测中…',
      settingsLoggedIn: '已登录',
      settingsExpired: '登录已失效',
      settingsUnknown: '无法确定',
      settingsCheckFailed: '检测失败',
      settingsLoggedInNote: '集群平台登录态有效，看板数据可正常读取。',
      settingsExpiredNote: '当前登录态已失效，点击下面按钮打开浏览器扫码登录。',
      settingsUnknownNote: '暂时无法确认登录状态，请稍后重新检测。',
      settingsOpenBrowser: '打开浏览器登录',
      settingsOpening: '正在打开登录窗口…',
      settingsWaitingTitle: '等待扫码登录',
      settingsWaiting: '登录窗口已打开，请在浏览器中扫码登录；完成后服务会自动回到无头模式。',
      settingsRecheck: '重新检测',
      settingsApp: '应用',
      settingsModule: '浏览器服务',
      settingsLoginError: '启动登录失败：{error}',
      settingsPollHint: '本页会自动检测登录状态；登录成功后数据面板会在下一轮刷新恢复。',
      sidebarFree: '节点剩余',
      sidebarFreeShort: '剩余',
      sidebarSpecs: '可调度规格',
      sidebarSpecLabel: '{n} 卡',
      sidebarQuotaTitle: '我的配额组',
      sidebarGpuLabel: 'GPU 申请 / 并发额度',
      sidebarRunning: '运行中',
      sidebarPending: '排队中',
      sidebarOpen: '打开完整面板',
      sidebarOpenHint: '打开 L1 调度观测完整面板',
      sidebarNoQuota: '当前账号没有可见的配额组资源',
      sidebarQueueTitle: '当前队列',
      sidebarQueueEmpty: '当前没有任务',
      sidebarLogin: '登录失效，点开查看',
      sidebarError: '读取失败，点开查看',
    }

    const en = {
      title: 'L1 Scheduling',
      subtitle: 'H cluster · L1 shared pool live monitor',
      tabOverview: 'Shared pool',
      tabQuota: 'Quota groups',
      tabQueue: 'Task queue',
      refresh: 'Refresh',
      refreshing: 'Refreshing…',
      loading: 'Loading…',
      retry: 'Retry',
      nodesUpdated: 'Nodes updated {time}',
      queueUpdated: 'Queue updated {time}',
      partial: 'Partial',
      stale: 'Data may be stale: {error}',
      authTitle: 'Cluster platform login expired',
      authHint: 'Run the command below in a terminal to sign in, then retry.',
      authCommand: 'headless-chrome-server login --app cluster',
      errorTitle: 'Failed to read monitoring data',
      empty: 'No data',
      metricAlloc: 'Allocatable',
      metricRequested: 'GPU requested',
      metricFree: 'Node free',
      metricQueued: 'Unscheduled pod GPU',
      unitCard: 'GPUs',
      supplyTitle: 'CPU & memory supply',
      supplyHint: 'Source supply, pool free and queued requests',
      colResource: 'Resource',
      colTheoretical: 'Node theoretical supply',
      colFree: 'Pool free',
      colQueued: 'Queued',
      cpuCores: 'CPU / cores',
      memGiB: 'Memory / GiB',
      specsTitle: 'Schedulable specs',
      specLabel: '{n}-GPU spec',
      specUnit: '',
      nodeTitle: 'Global GPU map',
      viewCards: 'Cards',
      viewList: 'List',
      searchNodes: 'Search nodes / workloads / quota groups',
      filterAll: 'All nodes',
      sortNodes: 'Sort nodes',
      sortFree: 'Free GPUs (desc)',
      sortName: 'Node name (asc)',
      filterFree4: 'Ready · at least 4 free',
      filterFree8: 'Ready · at least 8 free',
      filterReady: 'Ready',
      filterNotReady: 'NotReady',
      filterUnknown: 'Unknown',
      filterTaint: 'Tainted',
      quotaHighlight: 'Quota highlight',
      quotaAll: 'All quota groups',
      legendUsed: 'Requested',
      legendFree: 'Free',
      legendRecent: 'Recently scheduled',
      legendEnded: 'Workload ended',
      showingNodes: 'Showing {shown} / {total} nodes',
      loadMore: 'Show more ({n} remaining)',
      noNodes: 'No matching nodes',
      cpuRequest: 'CPU Request',
      memRequest: 'MEM Request',
      unitCore: 'cores',
      unitGiB: 'GiB',
      nodeReady: 'Ready',
      nodeNotReady: 'NotReady',
      nodeUnknown: 'Unknown',
      badgeRecent: 'Recent',
      badgeEnded: 'Ended',
      badgeTaint: 'Taints {n}',
      nodeFreeTitle: '{n} free',
      nodeCardAria: '{id}, {status}, {req} / {alloc} GPUs requested',
      nodeFreeBadge: 'free {n}',
      detailLoading: 'Loading full node details…',
      detailError: 'Failed to load full node details: {error}',
      detailRetry: 'Retry',
      detailWorkloadPending: 'Loading workload info…',
      detailWorkloadUnavailable: 'Workload info unavailable',
      colNode: 'Node',
      colStatus: 'Status',
      colNodeOrReason: 'Nodes / waiting reason',
      colTaints: 'Taints',
      close: 'Close',
      slotTitle: 'Logical slot {i} · {state}',
      slotFree: 'free',
      slotUsed: 'used',
      detailGpu: 'GPU requested / allocatable / free',
      detailCpu: 'CPU Request',
      detailMem: 'MEM Request',
      detailTaints: 'Taints',
      detailSlots: 'Logical slots',
      detailNoWorkload: 'Free',
      quotaSearch: 'Search quota group / project',
      quotaExpand: 'Expand queue',
      quotaCollapse: 'Collapse queue',
      quotaReplicas: '{n} replicas',
      quotaEmpty: 'No visible quota resources',
      qName: 'Quota group / project',
      qBudget: 'Card-hours used / total',
      qGpu: 'GPU request / parallel quota',
      qRunning: 'Running',
      qPending: 'Pending',
      qCenter: 'Center',
      qBudgetRatio: 'Current-cycle budget usage',
      qUnit: 'card-h',
      queueQueuedWorkloads: 'Queued workloads',
      queueQueuedGpu: 'Queued GPU requests',
      queueWaitingReplicas: 'Waiting replicas',
      queuePendingGroups: 'Groups with queue',
      subRunning: 'Running',
      subPending: 'Pending',
      subWaits: 'Scheduled wait stats',
      subEvents: 'Recent scheduling',
      queueSearch: 'Search workload / quota group / submitter',
      queueGroupAll: 'All quota groups',
      colWorkload: 'Workload',
      colGroup: 'Quota group / project',
      colRequest: 'Resources',
      colNodes: 'Nodes',
      colSubmitter: 'Submitter',
      colCreated: 'Created / waiting',
      colReason: 'Waiting reason',
      colReplicas: 'Replicas',
      colGpuPerReplica: 'GPU / replica',
      colCpu: 'CPU',
      colMemory: 'Memory',
      colP50: 'P50',
      colP90: 'P90',
      colAvg: 'Average',
      colMax: 'Max',
      colTime: 'Time',
      colDuration: 'Running / waiting time',
      colEvent: 'Event',
      colEventGpu: 'GPU',
      colWaitSeconds: 'Wait',
      colEventStatus: 'Status',
      eventScheduled: 'Workload scheduled',
      eventEnded: 'Workload ended',
      noWorkloads: 'No matching workloads',
      gpuRequestLine: '{gpu} GPU requested',
      waitingReplicas: 'waiting replicas {n}',
      runningReplicas: 'replicas {n}',
      perReplica: '{gpu} GPU per replica',
      cpuMemLine: 'CPU {cpu} · memory {memory}',
      createdNow: 'waiting {age}',
      sinceLabel: 'created {time}',
      submitterLine: 'by {name}',
      prev: 'Previous',
      next: 'Next',
      pageInfo: 'Page {page} / {pages} · {total} items',
      unitD: 'd',
      unitH: 'h',
      unitM: 'm',
      unitS: 's',
      footerNote: 'Read-only monitor · data from portalx L1 scheduling',
      noQueueData: 'Queue cache is not available yet; refresh later',
      chartTitle: 'History',
      chartHint: 'Collected every minute in the background · free GPUs and schedulable specs',
      chart12h: '12 hours',
      chart24h: '24 hours',
      chart48h: '48 hours',
      chart7d: '1 week',
      chartLoading: 'Loading history…',
      chartEmpty: 'Not enough history yet (the background collector samples once a minute)',
      chartError: 'Failed to load history: {error}',
      sidebarTitle: 'L1 Scheduling',
      sidebarUpdated: 'Updated {time}',
      settingsTitle: 'L1 Scheduling · Settings',
      settingsLoginTitle: 'Cluster platform login',
      settingsChecking: 'Checking…',
      settingsLoggedIn: 'Signed in',
      settingsExpired: 'Login expired',
      settingsUnknown: 'Unknown',
      settingsCheckFailed: 'Check failed',
      settingsLoggedInNote: 'The cluster platform session is valid and dashboard data is readable.',
      settingsExpiredNote: 'The login has expired. Click the button below to open a browser and sign in.',
      settingsUnknownNote: 'Login status could not be determined; check again later.',
      settingsOpenBrowser: 'Open browser to sign in',
      settingsOpening: 'Opening login window…',
      settingsWaitingTitle: 'Waiting for sign-in',
      settingsWaiting: 'A browser window is open. Scan the QR code there; the service returns to headless mode after sign-in.',
      settingsRecheck: 'Recheck',
      settingsApp: 'App',
      settingsModule: 'Browser service',
      settingsLoginError: 'Failed to start sign-in: {error}',
      settingsPollHint: 'This page checks the login status automatically; data recovers on the next refresh after sign-in.',
      sidebarFree: 'Node free',
      sidebarFreeShort: 'Free',
      sidebarSpecs: 'Schedulable specs',
      sidebarSpecLabel: '{n} GPU',
      sidebarQuotaTitle: 'My quota groups',
      sidebarGpuLabel: 'GPU request / parallel quota',
      sidebarRunning: 'Running',
      sidebarPending: 'Pending',
      sidebarOpen: 'Open full panel',
      sidebarOpenHint: 'Open the full L1 scheduling panel',
      sidebarNoQuota: 'No visible quota group for this account',
      sidebarQueueTitle: 'current queue',
      sidebarQueueEmpty: 'No tasks',
      sidebarLogin: 'Login expired — open to sign in',
      sidebarError: 'Read failed — open to retry',
    }

    // ── formatting helpers ──────────────────────────────────────────────────

    const pad2 = (value) => String(value).padStart(2, '0')

    function fmtInt(value) {
      if (value === null || value === undefined || Number.isNaN(Number(value))) return '—'
      return Number(value).toLocaleString('en-US', { maximumFractionDigits: 0 })
    }

    function fmtQty(value) {
      if (value === null || value === undefined || Number.isNaN(Number(value))) return '—'
      const number = Number(value)
      if (Math.abs(number) >= 100) return number.toLocaleString('en-US', { maximumFractionDigits: 0 })
      if (Math.abs(number) >= 10) return number.toFixed(1).replace(/\.0$/, '')
      return number.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
    }

    function pct(part, whole) {
      const p = Number(part)
      const w = Number(whole)
      if (!Number.isFinite(p) || !Number.isFinite(w) || w <= 0) return 0
      return Math.min(100, Math.max(0, (p / w) * 100))
    }

    function fmtDate(iso) {
      if (!iso) return '—'
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return '—'
      return `${pad2(date.getMonth() + 1)}/${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
    }

    function fmtClock(value) {
      if (value === null || value === undefined) return '—'
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return '—'
      return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
    }

    function shortNodeName(id) {
      const base = String(id || '').split('.')[0]
      return base
        .replace(/^gpu-l-lg-cmc-h-h200-/, 'l-lg · ')
        .replace(/^gpu-lg-cmc-h-h200-/, 'lg · ')
    }

    function durationParts(seconds) {
      const total = Math.max(0, Math.round(Number(seconds) || 0))
      const days = Math.floor(total / 86400)
      const hours = Math.floor((total % 86400) / 3600)
      const minutes = Math.floor((total % 3600) / 60)
      const secs = total % 60
      return { days, hours, minutes, secs }
    }

    function fmtDuration(seconds, t) {
      if (seconds === null || seconds === undefined || Number.isNaN(Number(seconds))) return '—'
      const { days, hours, minutes, secs } = durationParts(seconds)
      if (days > 0) return `${days}${t('unitD')} ${hours}${t('unitH')}`
      if (hours > 0) return `${hours}${t('unitH')} ${minutes}${t('unitM')}`
      if (minutes > 0) return `${minutes}${t('unitM')} ${secs}${t('unitS')}`
      return `${secs}${t('unitS')}`
    }

    function ageSince(iso, waitTime, t) {
      if (waitTime !== null && waitTime !== undefined && Number.isFinite(Number(waitTime))) {
        return fmtDuration(waitTime, t)
      }
      const time = Date.parse(iso)
      if (Number.isNaN(time)) return '—'
      return fmtDuration((Date.now() - time) / 1000, t)
    }

    function statusLabel(node, t) {
      if (node.ready === true) return t('nodeReady')
      if (node.ready === false) return t('nodeNotReady')
      return t('nodeUnknown')
    }

    function nodeMatchesFilter(node, filter) {
      switch (filter) {
        case 'free4': return node.ready === true && node.free >= 4
        case 'free8': return node.ready === true && node.free >= 8
        case 'ready': return node.ready === true
        case 'not-ready': return node.ready === false
        case 'unknown': return node.ready !== true && node.ready !== false
        case 'taint': return Array.isArray(node.taints) && node.taints.length > 0
        default: return true
      }
    }

    // ── styles ──────────────────────────────────────────────────────────────

    const CSS = `
.l1m{position:relative;display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font-size:13px}
.l1m-scroll{flex:1 1 auto;min-height:0;overflow:auto;padding:18px 22px 30px}
.l1m-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:10px}
.l1m-head h1{margin:0;font-size:20px;line-height:1.25;font-weight:650;letter-spacing:-.01em}
.l1m-sub{color:var(--dsw-alias-label-secondary);font-size:12px;margin-top:3px}
.l1m-head-right{display:flex;align-items:center;gap:10px;flex-wrap:wrap;color:var(--dsw-alias-label-secondary);font-size:12px;padding-top:2px}
.l1m-dot{width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-success-primary);display:inline-block;flex:0 0 auto}
.l1m-dot.warn{background:var(--dsw-alias-state-warn-primary)}
.l1m-dot.err{background:var(--dsw-alias-state-error-primary)}
.l1m-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:28px;padding:4px 10px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.l1m-btn:hover{border-color:var(--dsw-alias-brand-primary)}
.l1m-btn[disabled]{opacity:.55;cursor:default}
.l1m-btn.primary{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}
.l1m-btn.small{min-height:24px;padding:2px 8px;font-size:11px}
.l1m-btn:focus-visible,.l1m-tab:focus-visible,.l1m-node:focus-visible,.l1m-input:focus-visible,.l1m-select:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.l1m-tabs{display:flex;gap:2px;border-bottom:1px solid var(--dsw-alias-border-l1);margin:0 0 14px}
.l1m-tab{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;padding:7px 12px;border-bottom:2px solid transparent;cursor:pointer;margin-bottom:-1px}
.l1m-tab:hover{color:var(--dsw-alias-label-primary)}
.l1m-tab.on{color:var(--dsw-alias-label-primary);border-bottom-color:var(--dsw-alias-brand-primary);font-weight:600}
.l1m-banner{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;border:1px solid var(--dsw-alias-state-warn-primary);border-radius:8px;padding:8px 12px;margin-bottom:12px;font-size:12px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1)}
.l1m-banner.error{border-color:var(--dsw-alias-state-error-primary)}
.l1m-banner code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;background:var(--dsw-alias-bg-layer-2);padding:2px 6px;border-radius:4px;word-break:break-all}
.l1m-msg{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;padding:44px 18px;color:var(--dsw-alias-label-secondary);font-size:13px}
.l1m-msg h2{margin:0;font-size:15px;color:var(--dsw-alias-label-primary);font-weight:600}
.l1m-msg p{margin:0;max-width:34em;line-height:1.6}
.l1m-spinner{width:24px;height:24px;border-radius:50%;border:3px solid var(--dsw-alias-border-l1);border-top-color:var(--dsw-alias-brand-primary);animation:l1m-spin .8s linear infinite}
@keyframes l1m-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.l1m-spinner{animation-duration:2.4s}}
.l1m-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:12px}
.l1m-metric{min-width:0;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.l1m-metric .k{display:block;font-size:11.5px;color:var(--dsw-alias-label-secondary);margin-bottom:4px}
.l1m-metric .v{font-size:24px;line-height:1.2;font-weight:650;font-variant-numeric:tabular-nums;letter-spacing:-.01em}
.l1m-metric .u{font-size:11px;font-weight:400;color:var(--dsw-alias-label-secondary);margin-left:4px}
.l1m-metric.free .v{color:var(--dsw-alias-state-success-primary)}
.l1m-two{display:grid;grid-template-columns:minmax(280px,1.2fr) minmax(240px,1fr);gap:12px;margin-bottom:12px}
@media (max-width:780px){.l1m-two{grid-template-columns:1fr}}
.l1m-card{min-width:0;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:12px 14px}
.l1m-card h2{margin:0 0 8px;font-size:14px;font-weight:600}
.l1m-card-hint{margin:-4px 0 8px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.l1m-table-wrap{overflow:auto;max-width:100%}
.l1m-table{width:100%;border-collapse:collapse;font-size:12px}
.l1m-table th{text-align:left;font-weight:600;color:var(--dsw-alias-label-secondary);padding:6px 8px;border-bottom:1px solid var(--dsw-alias-border-l1);white-space:nowrap}
.l1m-table td{padding:7px 8px;border-bottom:1px solid var(--dsw-alias-border-l1);vertical-align:top;line-height:1.45}
.l1m-table tr:last-child td{border-bottom:0}
.l1m-row-click{cursor:pointer}
.l1m-row-click:hover td{background:var(--dsw-alias-bg-layer-2)}
.l1m-mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;word-break:break-all}
.l1m-muted{color:var(--dsw-alias-label-secondary);font-size:11px}
.l1m-line{display:block}
.l1m-specs{display:grid;grid-template-columns:repeat(auto-fit,minmax(80px,1fr));gap:8px}
.l1m-spec{display:flex;flex-direction:column;gap:2px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);min-width:0}
.l1m-spec span{font-size:11px;color:var(--dsw-alias-label-secondary)}
.l1m-spec strong{font-size:20px;line-height:1.2;font-variant-numeric:tabular-nums;font-weight:650}
.l1m-spec.zero strong{color:var(--dsw-alias-label-secondary)}
.l1m-spec small{font-size:10px;color:var(--dsw-alias-label-secondary);font-weight:400;margin-left:3px}
.l1m-node-panel{margin-bottom:12px}
.l1m-node-headrow{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:8px}
.l1m-node-headrow h2{margin:0}
.l1m-view-switch{display:inline-flex;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;overflow:hidden}
.l1m-view-switch button{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;padding:4px 10px;cursor:pointer}
.l1m-view-switch button.on{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}
.l1m-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:9px}
.l1m-input,.l1m-select{min-height:28px;box-sizing:border-box;padding:4px 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px}
.l1m-input{flex:1 1 200px;min-width:140px;max-width:320px}
.l1m-select{max-width:260px}
.l1m-legend{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:11px;color:var(--dsw-alias-label-secondary);margin-bottom:9px}
.l1m-legend i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:4px;vertical-align:-1px;background:var(--dsw-alias-label-secondary)}
.l1m-legend i.free{background:var(--dsw-alias-state-success-primary)}
.l1m-legend i.recent{background:var(--dsw-alias-state-warn-primary)}
.l1m-legend i.ended{background:var(--dsw-alias-state-idle-primary)}
.l1m-node-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(174px,1fr));gap:8px}
.l1m-node{display:flex;flex-direction:column;gap:5px;align-items:stretch;min-width:0;padding:8px 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);color:inherit;font:inherit;text-align:left;cursor:pointer}
.l1m-node:hover{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.l1m-node.has-room{border-color:var(--dsw-alias-state-success-primary)}
.l1m-node.not-ready{opacity:.68}
.l1m-node.highlighted{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.l1m-node.context{opacity:.55}
.l1m-node-head{display:flex;align-items:baseline;justify-content:space-between;gap:6px;min-width:0}
.l1m-node-head strong{font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.l1m-free{font-size:11px;font-weight:650;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);flex:0 0 auto}
.l1m-free.has{color:var(--dsw-alias-state-success-primary)}
.l1m-slots{display:flex;gap:2px;height:8px}
.l1m-slot{flex:1 1 0;min-width:2px;border-radius:2px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1)}
.l1m-slot.used{background:var(--dsw-alias-label-secondary);border-color:var(--dsw-alias-label-secondary)}
.l1m-slot.free{background:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.l1m-slot.recent{outline:1px solid var(--dsw-alias-state-warn-primary);outline-offset:1px}
.l1m-rail{display:flex;flex-direction:column;gap:2px}
.l1m-rail-label{display:flex;justify-content:space-between;gap:6px;font-size:10px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.l1m-rail-label span:last-child{font-variant-numeric:tabular-nums}
.l1m-track{height:4px;border-radius:2px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.l1m-track i{display:block;height:100%;border-radius:2px;background:var(--dsw-alias-brand-primary)}
.l1m-node-foot{display:flex;align-items:center;justify-content:space-between;gap:5px;flex-wrap:wrap;font-size:10px;color:var(--dsw-alias-label-secondary)}
.l1m-node-foot .l1m-badge{margin-left:3px}
.l1m-row-click.highlighted td{background:var(--dsw-alias-bg-layer-2)}
.l1m-badge{display:inline-flex;align-items:center;border:1px solid var(--dsw-alias-border-l2);border-radius:4px;padding:0 4px;font-size:10px;line-height:16px;white-space:nowrap;color:var(--dsw-alias-label-secondary)}
.l1m-badge.ok{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.l1m-badge.err{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.l1m-badge.warn{color:var(--dsw-alias-state-warn-primary);border-color:var(--dsw-alias-state-warn-primary)}
.l1m-badge.brand{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.l1m-more{display:flex;justify-content:center;margin-top:10px}
.l1m-pager{display:flex;align-items:center;justify-content:flex-end;gap:8px;margin-top:10px;font-size:11.5px;color:var(--dsw-alias-label-secondary);flex-wrap:wrap}
.l1m-empty{padding:18px 0;text-align:center;color:var(--dsw-alias-label-secondary);font-size:12px}
.l1m-subtabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}
.l1m-subtab{appearance:none;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);border-radius:999px;padding:4px 11px;font:inherit;font-size:11.5px;cursor:pointer}
.l1m-subtab.on{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2)}
.l1m-overlay{position:fixed;inset:0;z-index:60;background:color-mix(in srgb,var(--dsw-alias-bg-base) 55%, transparent);display:flex;justify-content:flex-end}
.l1m-drawer{width:min(480px,100vw);height:100%;overflow:auto;background:var(--dsw-alias-bg-overlay);border-left:1px solid var(--dsw-alias-border-l2);padding:16px 18px 24px;box-sizing:border-box;color:var(--dsw-alias-label-primary)}
.l1m-drawer-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:10px}
.l1m-drawer-head h2{margin:0;font-size:16px;font-weight:650}
.l1m-drawer h3{margin:14px 0 6px;font-size:12px;color:var(--dsw-alias-label-secondary);font-weight:600}
.l1m-drawer .l1m-rail{margin-top:6px}
.l1m-slot-list{display:flex;flex-direction:column;gap:4px}
.l1m-slot-row{display:flex;gap:8px;align-items:flex-start;padding:5px 7px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-base);font-size:11.5px}
.l1m-slot-row .idx{flex:0 0 auto;width:18px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.l1m-quota-cell{display:flex;flex-direction:column;gap:3px;min-width:150px}
.l1m-quota-name{display:flex;align-items:flex-start;gap:6px;min-width:0}
.l1m-quota-toggle{appearance:none;flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;margin-top:1px;padding:0;border:0;border-radius:4px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:1;cursor:pointer}
.l1m-quota-toggle:hover{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}
.l1m-quota-toggle:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.l1m-quota-row.open td{background:var(--dsw-alias-bg-layer-2)}
.l1m-quota-detail td{padding:0 8px 12px 26px;background:var(--dsw-alias-bg-layer-2)}
.l1m-quota-queue{padding:2px 0 0}
.l1m-quota-status-col,.l1m-quota-status{width:30px;padding-right:0!important;text-align:center}
.l1m-quota-status-icon{display:inline-flex;align-items:center;justify-content:center}
.l1m-quota-status-icon svg{display:block;width:12px;height:12px}
.l1m-quota-status-icon.running svg{color:var(--dsw-alias-state-success-primary)}
.l1m-quota-status-icon.pending svg{color:var(--dsw-alias-state-warn-primary)}
.l1m-quota-queue-table .l1m-table{font-size:11.5px}
.l1m-quota-queue-table .l1m-table th{padding:4px 6px}
.l1m-quota-queue-table .l1m-table td{padding:5px 6px;vertical-align:middle}
.l1m-quota-queue-table tbody tr:hover td{background:var(--dsw-alias-bg-layer-3)}
.l1m-quota-wl-name{font-size:11.5px;max-width:250px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.l1m-quota-sub{font-size:10px}
.l1m-quota-gpu{font-weight:600;font-variant-numeric:tabular-nums}
.l1m-quota-res{white-space:nowrap}
.l1m-quota-reason{display:flex;align-items:center;gap:6px;min-width:0;max-width:260px}
.l1m-quota-reason .l1m-badge{flex:0 0 auto}
.l1m-quota-msg{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--dsw-alias-label-secondary)}
.l1m-quota-time{white-space:nowrap;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary)}
.l1m-quota-bar{display:flex;align-items:center;gap:6px}
.l1m-quota-bar .l1m-track{flex:1 1 auto;min-width:50px}
.l1m-row-title{font-weight:600;overflow-wrap:anywhere}
.l1m-msg-cell{max-width:340px;white-space:normal;overflow-wrap:anywhere;font-size:11px;color:var(--dsw-alias-label-secondary)}
.l1m-foot{margin-top:14px;color:var(--dsw-alias-label-secondary);font-size:10.5px;opacity:.85;text-align:center}
@media (max-width:640px){.l1m-scroll{padding:12px 12px 24px}.l1m-head h1{font-size:18px}.l1m-metric .v{font-size:20px}}
.l1m-chart-card{margin-bottom:12px;padding:10px 12px}
.l1m-chart-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:6px}
.l1m-chart-head h2{margin:0 0 1px;font-size:13px}
.l1m-chart-hint{font-size:10px;color:var(--dsw-alias-label-secondary)}
.l1m-chart-windows{display:inline-flex;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;overflow:hidden}
.l1m-chart-window{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:10.5px;padding:3px 8px;cursor:pointer}
.l1m-chart-window:hover{color:var(--dsw-alias-label-primary)}
.l1m-chart-window.on{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}
.l1m-chart-window:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.l1m-chart-legend{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:10px;color:var(--dsw-alias-label-secondary);margin-bottom:2px}
.l1m-chart-legend span{display:inline-flex;align-items:center;gap:3px;white-space:nowrap}
.l1m-chart-legend i{display:inline-block;width:10px;height:1px;border-radius:1px}
.l1m-chart-box{position:relative;min-height:220px}
.l1m-chart-box svg{display:block;width:100%;height:220px;overflow:visible}
.l1m-chart-axis{fill:var(--dsw-alias-label-secondary);font-size:13px;font-family:inherit}
.l1m-chart-grid{stroke:var(--dsw-alias-border-l1);stroke-width:0.5;opacity:.6}
.l1m-chart-guide{stroke:var(--dsw-alias-border-l2);stroke-width:0.5;stroke-dasharray:2 3}
.l1m-chart-tip{position:absolute;top:2px;transform:translateX(-50%);z-index:5;pointer-events:none;min-width:120px;max-width:240px;padding:4px 6px;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);font-size:10px;line-height:1.45;white-space:nowrap}
.l1m-chart-time{font-size:10px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.l1m-chart-empty{display:flex;align-items:center;justify-content:center;min-height:160px;padding:8px;color:var(--dsw-alias-label-secondary);font-size:11px;text-align:center}
`

    const SIDEBAR_CSS = `
.l1s{box-sizing:border-box;display:flex;flex:0 0 100%;flex-direction:column;gap:6px;width:100%;min-width:0;margin:0;padding:8px 10px 10px;border-top:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-primary);font-size:11.5px}
.l1s-head{display:flex;align-items:center;gap:6px;min-width:0}
.l1s-headmain{display:flex;align-items:center;gap:6px;flex:1 1 auto;min-width:0;padding:0;border:0;background:transparent;color:inherit;font:inherit;text-align:left}
.l1s-gear{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border:0;border-radius:5px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.l1s-gear:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.l1s-gear:focus-visible,.l1s-pool-row:focus-visible,.l1s-quota:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.l1s-pool-row{box-sizing:border-box;display:flex;align-items:center;gap:6px;width:100%;min-width:0;padding:4px 6px;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.l1s-pool-row:hover{background:var(--dsw-alias-bg-layer-2)}
.l1s-pool-row:hover .l1s-spec{border-color:var(--dsw-alias-border-l2)}
.l1s-dot{flex:0 0 auto;width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-success-primary)}
.l1s-dot.warn{background:var(--dsw-alias-state-warn-primary)}
.l1s-dot.err{background:var(--dsw-alias-state-error-primary)}
.l1s-dot.idle{background:var(--dsw-alias-state-idle-primary)}
.l1s-title{font-size:11.5px;font-weight:600;white-space:nowrap}
.l1s-stamp{margin-left:auto;font-size:10px;color:var(--dsw-alias-label-secondary);white-space:nowrap;font-variant-numeric:tabular-nums}
.l1s-free{box-sizing:border-box;flex:0 0 auto;display:flex;align-items:center;gap:4px;padding:0;border:0;border-radius:0;background:transparent}
.l1s-free .k{font-size:10px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.l1s-free .v{font-size:19px;line-height:1.1;font-weight:650;font-variant-numeric:tabular-nums;color:var(--dsw-alias-state-success-primary)}
.l1s-free .u{font-size:10px;color:var(--dsw-alias-label-secondary)}
.l1s-specs{flex:1 1 auto;min-width:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}
.l1s-spec{display:flex;flex-direction:column;align-items:center;gap:1px;min-width:0;padding:4px 2px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-base)}
.l1s-spec .k{font-size:9px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.l1s-spec .v{font-size:13px;line-height:1.2;font-weight:650;font-variant-numeric:tabular-nums}
.l1s-spec.zero .v{color:var(--dsw-alias-label-secondary)}
.l1s-section{display:flex;flex-direction:column;gap:4px;min-width:0}
.l1s-section-title{font-size:10px;color:var(--dsw-alias-label-secondary)}
.l1s-quota-list{display:flex;flex-direction:column;gap:5px;max-height:220px;overflow:auto}
.l1s-quota{box-sizing:border-box;display:flex;flex-direction:column;gap:3px;width:100%;min-width:0;padding:5px 6px;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.l1s-quota:hover{background:var(--dsw-alias-bg-layer-2)}
.l1s-quota-head{display:flex;align-items:center;gap:5px;min-width:0}
.l1s-quota-name{flex:0 1 auto;min-width:0;font-size:11px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.l1s-quota-counts{flex:0 0 auto;display:inline-flex;align-items:center;gap:4px}
.l1s-quota-stat{display:inline-flex;align-items:center;gap:2px;font-size:10px;line-height:16px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.l1s-quota-stat svg{display:block;width:11px;height:11px}
.l1s-quota-stat.running svg{color:var(--dsw-alias-state-success-primary)}
.l1s-quota-stat.pending svg{color:var(--dsw-alias-state-warn-primary)}
.l1s-quota-stat b{color:var(--dsw-alias-label-primary);font-weight:600}
.l1s-quota-gpu{flex:0 0 auto;margin-left:auto;font-size:10.5px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary);white-space:nowrap}
.l1s-pop{position:fixed;z-index:90;box-sizing:border-box;max-height:min(340px,60vh);overflow:auto;padding:5px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);box-shadow:0 8px 24px rgba(0,0,0,.35);font-size:11px}
.l1s-pop-list{display:flex;flex-direction:column}
.l1s-pop-item{display:flex;flex-direction:column;gap:2px;padding:5px 6px}
.l1s-pop-item + .l1s-pop-item{border-top:1px solid var(--dsw-alias-border-l1)}
.l1s-pop-line1{display:flex;align-items:baseline;gap:8px;min-width:0}
.l1s-pop-name{flex:1 1 auto;min-width:0;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.l1s-pop-gpu{flex:0 0 auto;font-size:10.5px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.l1s-pop-line2{display:flex;align-items:center;gap:8px;min-width:0;font-size:10px;color:var(--dsw-alias-label-secondary)}
.l1s-pop-submitter{flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.l1s-pop-when{flex:0 0 auto;display:inline-flex;align-items:center;gap:3px;font-variant-numeric:tabular-nums;white-space:nowrap}
.l1s-pop-when svg{display:block;width:10px;height:10px}
.l1s-pop-when.running svg{color:var(--dsw-alias-state-success-primary)}
.l1s-pop-when.pending svg{color:var(--dsw-alias-state-warn-primary)}
.l1s-pop-empty{padding:8px 6px;color:var(--dsw-alias-label-secondary);font-size:11px;text-align:center}
.l1s-track{height:3px;border-radius:2px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.l1s-track i{display:block;height:100%;border-radius:2px;background:var(--dsw-alias-brand-primary)}
.l1s-empty{padding:2px 0;font-size:10.5px;color:var(--dsw-alias-label-secondary)}
`

    const SETTINGS_CSS = `
.l1set{box-sizing:border-box;display:flex;flex-direction:column;gap:10px;width:100%;max-width:none;padding:0;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.55}
.l1set-card{display:flex;flex-direction:column;gap:8px;padding:0;border:0;border-radius:0;background:transparent}
.l1set-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.l1set-label{font-size:12px;color:var(--dsw-alias-label-secondary)}
.l1set-state{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600}
.l1set-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-idle-primary)}
.l1set-dot.ok,.l1set-state.ok .l1set-dot{background:var(--dsw-alias-state-success-primary)}
.l1set-state.ok{color:var(--dsw-alias-state-success-primary)}
.l1set-dot.warn,.l1set-state.warn .l1set-dot{background:var(--dsw-alias-state-warn-primary)}
.l1set-state.warn{color:var(--dsw-alias-state-warn-primary)}
.l1set-dot.err,.l1set-state.err .l1set-dot{background:var(--dsw-alias-state-error-primary)}
.l1set-state.err{color:var(--dsw-alias-state-error-primary)}
.l1set-note{font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.55;overflow-wrap:anywhere}
.l1set-error{font-size:12px;color:var(--dsw-alias-state-error-primary);overflow-wrap:anywhere}
.l1set-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.l1set-btn{display:inline-flex;align-items:center;justify-content:center;min-height:30px;padding:4px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.l1set-btn:hover{border-color:var(--dsw-alias-brand-primary)}
.l1set-btn.primary{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}
.l1set-btn[disabled]{opacity:.55;cursor:default}
.l1set-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.l1set-meta{font-size:11px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
`

    // ── small presentational helpers ────────────────────────────────────────

    function PanelIcon(props) {
      const size = Number(props?.size) > 0 ? Number(props.size) : 16
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.7,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
        style: { display: 'block' },
      },
      h('rect', { x: 3, y: 4, width: 18, height: 6, rx: 1.5 }),
      h('rect', { x: 3, y: 14, width: 7, height: 6, rx: 1.5 }),
      h('rect', { x: 14, y: 14, width: 7, height: 6, rx: 1.5 }))
    }

    function SettingsIcon() {
      return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('path', {
          d: 'M8 10.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4Z',
          stroke: 'currentColor',
          strokeWidth: 1.4,
        }),
        h('path', {
          d: 'M13.1 9.6a1.1 1.1 0 0 0 .22 1.21l.04.04a1.33 1.33 0 1 1-1.88 1.88l-.04-.04a1.1 1.1 0 0 0-1.21-.22 1.1 1.1 0 0 0-.67 1.01v.11a1.33 1.33 0 1 1-2.66 0v-.06a1.1 1.1 0 0 0-.72-1.01 1.1 1.1 0 0 0-1.21.22l-.04.04a1.33 1.33 0 1 1-1.88-1.88l.04-.04a1.1 1.1 0 0 0 .22-1.21 1.1 1.1 0 0 0-1.01-.67h-.11a1.33 1.33 0 1 1 0-2.66h.06a1.1 1.1 0 0 0 1.01-.72 1.1 1.1 0 0 0-.22-1.21l-.04-.04a1.33 1.33 0 1 1 1.88-1.88l.04.04a1.1 1.1 0 0 0 1.21.22h.05a1.1 1.1 0 0 0 .67-1.01v-.11a1.33 1.33 0 1 1 2.66 0v.06a1.1 1.1 0 0 0 .67 1.01 1.1 1.1 0 0 0 1.21-.22l.04-.04a1.33 1.33 0 1 1 1.88 1.88l-.04.04a1.1 1.1 0 0 0-.22 1.21v.05a1.1 1.1 0 0 0 1.01.67h.11a1.33 1.33 0 1 1 0 2.66h-.06a1.1 1.1 0 0 0-1.01.67Z',
          stroke: 'currentColor',
          strokeWidth: 1.2,
          strokeLinejoin: 'round',
        }))
    }

    function Metric({ label, value, unit, tone }) {
      return h('div', { className: `l1m-metric${tone ? ` ${tone}` : ''}` },
        h('span', { className: 'k' }, label),
        h('div', { className: 'v' }, value, h('span', { className: 'u' }, unit)))
    }

    function ProgressRail({ label, value, unit, part, whole }) {
      const width = pct(part, whole)
      return h('div', { className: 'l1m-rail' },
        h('div', { className: 'l1m-rail-label' },
          h('span', null, label),
          h('span', null, `${fmtQty(part)} / ${fmtQty(whole)} ${unit}`)),
        h('div', { className: 'l1m-track', 'aria-hidden': 'true' },
          h('i', { style: { width: `${width}%` } })))
    }

    function Badge({ tone, children }) {
      return h('span', { className: `l1m-badge${tone ? ` ${tone}` : ''}` }, children)
    }

    function SlotStrip({ slots, t }) {
      return h('span', { className: 'l1m-slots', 'aria-hidden': 'true' },
        (slots || []).map((slot) => {
          const state = slot.st === 'free' ? t('slotFree') : t('slotUsed')
          return h('i', {
            key: slot.i,
            className: `l1m-slot ${slot.st}${slot.r === 1 ? ' recent' : ''}`,
            title: t('slotTitle', { i: slot.i, state }),
          })
        }))
    }

    function NodeCard({ node, selected, highlighted, context, onClick, t }) {
      const classes = ['l1m-node']
      if (node.ready === true && node.free > 0) classes.push('has-room')
      if (node.ready === false) classes.push('not-ready')
      if (highlighted) classes.push('highlighted')
      if (context) classes.push('context')
      if (selected) classes.push('selected')
      return h('button', {
        type: 'button',
        className: classes.join(' '),
        title: node.id,
        'aria-label': t('nodeCardAria', { id: node.id, status: statusLabel(node, t), req: node.req, alloc: node.alloc }),
        onClick,
      },
      h('span', { className: 'l1m-node-head' },
        h('strong', null, node.name),
        h('span', {
          className: `l1m-free${node.free > 0 ? ' has' : ''}`,
          title: t('nodeFreeTitle', { n: node.free }),
        }, t('nodeFreeBadge', { n: node.free }))),
      h(SlotStrip, { slots: node.slots, t }),
      h(ProgressRail, { label: t('cpuRequest'), unit: t('unitCore'), part: node.cpuReq, whole: node.cpuCap }),
      h(ProgressRail, { label: t('memRequest'), unit: t('unitGiB'), part: node.memReq, whole: node.memCap }),
      h('span', { className: 'l1m-node-foot' },
        h('span', null, `${node.req}/${node.alloc} GPU`),
        h('span', null,
          node.recent ? h(Badge, { tone: 'warn' }, t('badgeRecent')) : null,
          node.ended ? h(Badge, null, t('badgeEnded')) : null,
          (node.taints || []).length > 0 ? h(Badge, { tone: 'warn' }, t('badgeTaint', { n: node.taints.length })) : null,
          h(Badge, { tone: node.ready === true ? 'ok' : node.ready === false ? 'err' : '' }, statusLabel(node, t)))))
    }

    function NodeDetail({ node, detail, loading, error, onRetry, t, onClose }) {
      const dialogRef = useRef(null)
      const closeRef = useRef(null)
      const previousRef = useRef(null)
      const onCloseRef = useRef(onClose)
      onCloseRef.current = onClose

      useEffect(() => {
        previousRef.current = document.activeElement
        const timer = window.setTimeout(() => {
          const target = closeRef.current || dialogRef.current
          if (target && typeof target.focus === 'function') target.focus()
        }, 0)
        const onKey = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            onCloseRef.current()
            return
          }
          if (event.key !== 'Tab') return
          const root = dialogRef.current
          if (!root) return
          const focusable = Array.from(root.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
            .filter((el) => !el.disabled && el.offsetParent !== null)
          if (focusable.length === 0) {
            event.preventDefault()
            root.focus()
            return
          }
          const first = focusable[0]
          const last = focusable[focusable.length - 1]
          const active = document.activeElement
          if (event.shiftKey) {
            if (active === first || active === root) {
              event.preventDefault()
              last.focus()
            }
          } else if (active === last) {
            event.preventDefault()
            first.focus()
          }
        }
        document.addEventListener('keydown', onKey, true)
        return () => {
          window.clearTimeout(timer)
          document.removeEventListener('keydown', onKey, true)
          const previous = previousRef.current
          if (previous && typeof previous.focus === 'function') {
            try { previous.focus() } catch {}
          }
        }
      }, [])

      const display = detail || node
      const slots = display.slots || []
      const hasDetail = detail !== null && detail !== undefined

      const workloadOf = (slot) => {
        if (slot.st === 'free') return h('div', { className: 'l1m-muted' }, t('detailNoWorkload'))
        if (!hasDetail) {
          return h('div', { className: 'l1m-muted' }, loading ? t('detailWorkloadPending') : t('detailWorkloadUnavailable'))
        }
        return h('div', null,
          h('div', { className: 'l1m-mono' }, slot.w || slot.p || '—'),
          h('div', { className: 'l1m-muted' }, `${slot.ns || '—'} / ${slot.q || '—'}${slot.pr ? ` · ${slot.pr}` : ''}`))
      }

      return h('div', {
        className: 'l1m-overlay',
        onClick: (event) => { if (event.target === event.currentTarget) onClose() },
      },
      h('aside', {
        className: 'l1m-drawer',
        ref: dialogRef,
        tabIndex: -1,
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': node.id,
      },
        h('div', { className: 'l1m-drawer-head' },
          h('div', null,
            h('h2', null, display.name),
            h('div', { className: 'l1m-mono l1m-muted' }, display.id),
            h('div', { style: { marginTop: '6px', display: 'flex', gap: '5px', flexWrap: 'wrap' } },
              h(Badge, { tone: display.ready === true ? 'ok' : display.ready === false ? 'err' : '' }, statusLabel(display, t)),
              display.recent ? h(Badge, { tone: 'warn' }, t('badgeRecent')) : null,
              display.ended ? h(Badge, null, t('badgeEnded')) : null,
              (display.taints || []).length > 0 ? h(Badge, { tone: 'warn' }, t('badgeTaint', { n: display.taints.length })) : null)),
          h('button', { type: 'button', className: 'l1m-btn small', ref: closeRef, onClick: onClose }, t('close'))),
        loading && !hasDetail
          ? h('div', { className: 'l1m-muted', role: 'status', style: { marginTop: '6px' } }, t('detailLoading'))
          : null,
        error && !hasDetail
          ? h('div', { className: 'l1m-msg-cell', role: 'alert', style: { marginTop: '6px' } },
            t('detailError', { error }),
            h('button', { type: 'button', className: 'l1m-btn small', style: { marginLeft: '8px' }, onClick: onRetry }, t('detailRetry')))
          : null,
        h('div', { className: 'l1m-muted', style: { marginTop: '4px' } }, t('detailGpu')),
        h('div', { className: 'l1m-mono', style: { marginTop: '4px' } }, `${display.req} / ${display.alloc} / ${display.free}`),
        h(ProgressRail, { label: t('detailCpu'), part: display.cpuReq, whole: display.cpuCap, unit: t('unitCore') }),
        h(ProgressRail, { label: t('detailMem'), part: display.memReq, whole: display.memCap, unit: t('unitGiB') }),
        (display.taints || []).length > 0
          ? h('div', null,
            h('h3', null, t('detailTaints')),
            h('div', { className: 'l1m-slot-list' }, display.taints.map((taint, index) => h('div', { key: index, className: 'l1m-mono' }, taint))))
          : null,
        h('h3', null, t('detailSlots')),
        h('div', { className: 'l1m-slot-list' },
          slots.length === 0
            ? h('div', { className: 'l1m-muted' }, t('empty'))
            : slots.map((slot) => h('div', { key: slot.i, className: 'l1m-slot-row' },
              h('span', { className: 'idx' }, String(slot.i)),
              h('div', null,
                h('div', null,
                  h(Badge, { tone: slot.st === 'free' ? 'ok' : '' }, slot.st === 'free' ? t('slotFree') : t('slotUsed')),
                  slot.r === 1 ? h('span', { style: { marginLeft: '5px' } }, h(Badge, { tone: 'warn' }, t('badgeRecent'))) : null),
                workloadOf(slot)))))))
    }

    // ── data hooks ──────────────────────────────────────────────────────────

    function useSnapshot() {
      const [snapshot, setSnapshot] = useState(null)
      const [loading, setLoading] = useState(true)
      const [refreshing, setRefreshing] = useState(false)
      const [transportError, setTransportError] = useState(null)
      const ctrlRef = useRef(null)
      const snapshotRef = useRef(null)
      snapshotRef.current = snapshot

      const fetchState = useCallback(async (force) => {
        ctrlRef.current?.abort()
        const ctrl = new AbortController()
        ctrlRef.current = ctrl
        if (force) setRefreshing(true)
        try {
          const response = await fetch(`${ROUTE}/state${force ? '?force=1' : ''}`, {
            signal: ctrl.signal,
            cache: 'no-store',
            headers: { accept: 'application/json' },
          })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          const data = await response.json()
          setSnapshot(data)
          setTransportError(null)
        } catch (error) {
          if (error?.name === 'AbortError') return
          setTransportError(String(error?.message || error))
        } finally {
          setRefreshing(false)
          setLoading(false)
        }
      }, [])

      useEffect(() => {
        let stopped = false
        let timer = null
        const tick = async () => {
          if (stopped) return
          if (document.visibilityState !== 'hidden') await fetchState(false)
          if (stopped) return
          const ms = Math.max(2000, Number(snapshotRef.current?.refreshMs) || 10000)
          timer = window.setTimeout(tick, ms)
        }
        void tick()
        const onVisibility = () => { if (document.visibilityState === 'visible') void fetchState(false) }
        document.addEventListener('visibilitychange', onVisibility)
        return () => {
          stopped = true
          if (timer !== null) window.clearTimeout(timer)
          document.removeEventListener('visibilitychange', onVisibility)
          ctrlRef.current?.abort()
        }
      }, [fetchState])

      const refresh = useCallback(() => fetchState(true), [fetchState])
      return { snapshot, loading, refreshing, transportError, refresh }
    }

    function useDebounced(value, delay) {
      const [debounced, setDebounced] = useState(value)
      useEffect(() => {
        const timer = window.setTimeout(() => setDebounced(value), delay)
        return () => window.clearTimeout(timer)
      }, [value, delay])
      return debounced
    }

    function useQueue({ phase, query, group, page, enabled, tick }) {
      const [state, setState] = useState({ data: null, loading: false, error: null })
      useEffect(() => {
        if (!enabled) return undefined
        let cancelled = false
        const ctrl = new AbortController()
        setState((previous) => ({ ...previous, loading: true, error: null }))
        const params = new URLSearchParams({
          phase,
          q: query,
          group,
          page: String(page),
          pageSize: String(PAGE_SIZE),
        })
        fetch(`${ROUTE}/queue?${params.toString()}`, { signal: ctrl.signal, cache: 'no-store' })
          .then((response) => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            return response.json()
          })
          .then((data) => {
            if (cancelled) return
            setState({
              data: data?.ok ? data : null,
              loading: false,
              error: data?.ok ? null : (data?.error || 'error'),
            })
          })
          .catch((error) => {
            if (error?.name === 'AbortError' || cancelled) return
            setState((previous) => ({ ...previous, loading: false, error: String(error?.message || error) }))
          })
        return () => {
          cancelled = true
          ctrl.abort()
        }
      }, [phase, query, group, page, enabled, tick])
      return state
    }

    function useNodeDetail(id, tick) {
      const [state, setState] = useState({ id: null, node: null, loading: false, error: null })
      useEffect(() => {
        if (!id) {
          setState({ id: null, node: null, loading: false, error: null })
          return undefined
        }
        let cancelled = false
        const ctrl = new AbortController()
        setState((previous) => ({
          id,
          node: previous.id === id ? previous.node : null,
          loading: true,
          error: null,
        }))
        fetch(`${ROUTE}/node?id=${encodeURIComponent(id)}`, { signal: ctrl.signal, cache: 'no-store' })
          .then((response) => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            return response.json()
          })
          .then((data) => {
            if (cancelled) return
            setState({ id, node: data?.ok ? data.node : null, loading: false, error: data?.ok ? null : (data?.error || 'not found') })
          })
          .catch((error) => {
            if (error?.name === 'AbortError' || cancelled) return
            setState((previous) => ({ ...previous, id, loading: false, error: String(error?.message || error) }))
          })
        return () => {
          cancelled = true
          ctrl.abort()
        }
      }, [id, tick])
      return {
        node: state.id === id ? state.node : null,
        loading: state.id === id ? state.loading : id !== null,
        error: state.id === id ? state.error : null,
      }
    }

    function Pager({ data, onPage, t }) {
      if (!data || data.pages <= 1) return null
      return h('div', { className: 'l1m-pager' },
        h('span', null, t('pageInfo', { page: data.page, pages: data.pages, total: data.total })),
        h('button', {
          type: 'button',
          className: 'l1m-btn small',
          disabled: data.page <= 1,
          onClick: () => onPage(data.page - 1),
        }, t('prev')),
        h('button', {
          type: 'button',
          className: 'l1m-btn small',
          disabled: data.page >= data.pages,
          onClick: () => onPage(data.page + 1),
        }, t('next')))
    }

    function NodeListTable({ nodes, t, quota, selectedId, onSelect }) {
      if (nodes.length === 0) return h('div', { className: 'l1m-empty' }, t('noNodes'))
      return h('div', { className: 'l1m-table-wrap' },
        h('table', { className: 'l1m-table' },
          h('thead', null, h('tr', null,
            h('th', null, t('colNode')),
            h('th', null, t('colStatus')),
            h('th', null, 'GPU'),
            h('th', null, t('cpuRequest')),
            h('th', null, t('memRequest')),
            h('th', null, t('colTaints')))),
          h('tbody', null,
            nodes.map((node) => {
              const highlighted = quota !== '' && (node.quotas || []).includes(quota)
              return h('tr', {
                key: node.id,
                className: `l1m-row-click${highlighted ? ' highlighted' : ''}`,
                tabIndex: 0,
                role: 'button',
                'aria-label': t('nodeCardAria', { id: node.id, status: statusLabel(node, t), req: node.req, alloc: node.alloc }),
                onClick: () => onSelect(node.id),
                onKeyDown: (event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelect(node.id)
                  }
                },
              },
              h('td', null, h('div', { className: 'l1m-row-title' }, node.name), h('div', { className: 'l1m-mono l1m-muted' }, node.id)),
              h('td', null, h(Badge, { tone: node.ready === true ? 'ok' : node.ready === false ? 'err' : '' }, statusLabel(node, t))),
              h('td', null, `${node.req} / ${node.alloc} / ${node.free}`),
              h('td', null, `${fmtQty(node.cpuReq)} / ${fmtQty(node.cpuCap)}`),
              h('td', null, `${fmtQty(node.memReq)} / ${fmtQty(node.memCap)}`),
              h('td', null,
                node.recent ? h(Badge, { tone: 'warn' }, t('badgeRecent')) : null,
                node.ended ? h(Badge, null, t('badgeEnded')) : null,
                (node.taints || []).length > 0 ? h(Badge, { tone: 'warn' }, t('badgeTaint', { n: node.taints.length })) : null))
            }))))
    }

    const CHART_MIN_WIDTH = 280
    const CHART_HEIGHT = 220
    const CHART_PAD = { left: 38, right: 12, top: 8, bottom: 20 }

    function niceMax(value) {
      if (!Number.isFinite(value) || value <= 0) return 1
      const rough = value * 1.08
      if (rough <= 10) return Math.ceil(rough)
      const step = rough <= 50 ? 5 : rough <= 200 ? 10 : rough <= 500 ? 25 : 50
      return Math.ceil(rough / step) * step
    }

    function chartAxisTime(ms, windowKey) {
      const date = new Date(ms)
      if (Number.isNaN(date.getTime())) return '—'
      const hm = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
      return windowKey === '7d' ? `${pad2(date.getMonth() + 1)}/${pad2(date.getDate())} ${hm}` : hm
    }

    function HistoryChart({ snapshot, t }) {
      const [windowKey, setWindowKey] = useState('24h')
      const [state, setState] = useState({ data: null, loading: true, error: null })
      const [hover, setHover] = useState(null)
      const [chartWidth, setChartWidth] = useState(820)
      const boxRef = useRef(null)
      const tick = snapshot?.fetchedAt || snapshot?.collector?.at || 0

      useEffect(() => { setHover(null) }, [windowKey])

      useEffect(() => {
        let cancelled = false
        const ctrl = new AbortController()
        setState((previous) => ({ data: previous.data, loading: true, error: null }))
        fetch(`${ROUTE}/history?window=${windowKey}`, { signal: ctrl.signal, cache: 'no-store', headers: { accept: 'application/json' } })
          .then((response) => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            return response.json()
          })
          .then((data) => {
            if (cancelled) return
            setState({ data: data?.ok ? data : null, loading: false, error: data?.ok ? null : (data?.error || 'error') })
          })
          .catch((error) => {
            if (error?.name === 'AbortError' || cancelled) return
            setState((previous) => ({ ...previous, loading: false, error: String(error?.message || error) }))
          })
        return () => {
          cancelled = true
          ctrl.abort()
        }
      }, [windowKey, tick])

      const points = Array.isArray(state.data?.points) ? state.data.points : []
      const hasData = points.length >= 2

      // 让 viewBox 宽度等于容器实际像素宽度（1 单位 = 1px），避免字号/线宽被等比放大
      useEffect(() => {
        const node = boxRef.current
        if (!node) return
        const measure = () => {
          const width = Math.max(CHART_MIN_WIDTH, Math.round(node.clientWidth || 0))
          setChartWidth((previous) => (previous === width ? previous : width))
        }
        measure()
        if (typeof ResizeObserver === 'function') {
          const observer = new ResizeObserver(measure)
          observer.observe(node)
          return () => observer.disconnect()
        }
        window.addEventListener('resize', measure)
        return () => window.removeEventListener('resize', measure)
      }, [hasData])
      const minT = hasData ? points[0].t : 0
      const maxT = hasData ? points[points.length - 1].t : 1
      const rangeT = Math.max(1, maxT - minT)
      const plotW = Math.max(1, chartWidth - CHART_PAD.left - CHART_PAD.right)
      const plotH = CHART_HEIGHT - CHART_PAD.top - CHART_PAD.bottom
      const xOf = (time) => CHART_PAD.left + ((time - minT) / rangeT) * plotW
      const freeValues = points.map((point) => (Number.isFinite(Number(point.free)) ? Number(point.free) : null))
      const specValues = (size) => points.map((point) => {
        const raw = point.specs?.[String(size)] ?? point.specs?.[size]
        return Number.isFinite(Number(raw)) ? Number(raw) : null
      })
      const specSeriesValues = [1, 2, 4, 8].map(specValues)
      const allValues = [...freeValues, ...specSeriesValues.flat()].filter((value) => value !== null)
      const maxY = niceMax(Math.max(0, ...allValues))
      const yOf = (value) => CHART_PAD.top + plotH - (value / maxY) * plotH
      const pathFor = (values, yOf) => {
        const parts = []
        values.forEach((value, index) => {
          if (value === null) return
          const x = xOf(points[index].t)
          const y = yOf(value)
          parts.push(`${parts.length === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
        })
        return parts.join(' ')
      }
      const seriesDefs = [
        { key: 'free', label: t('sidebarFree'), color: 'var(--dsw-alias-state-success-primary)', values: freeValues, y: yOf, width: 1 },
        { key: 's1', label: t('sidebarSpecLabel', { n: 1 }), color: 'var(--dsw-alias-brand-primary)', values: specSeriesValues[0], y: yOf, width: 0.75 },
        { key: 's2', label: t('sidebarSpecLabel', { n: 2 }), color: 'var(--dsw-alias-state-warn-primary)', values: specSeriesValues[1], y: yOf, width: 0.75 },
        { key: 's4', label: t('sidebarSpecLabel', { n: 4 }), color: 'var(--dsw-alias-state-error-primary)', values: specSeriesValues[2], y: yOf, width: 0.75 },
        { key: 's8', label: t('sidebarSpecLabel', { n: 8 }), color: 'var(--dsw-alias-label-secondary)', values: specSeriesValues[3], y: yOf, width: 0.75 },
      ]
      const yTicks = [0, 0.5, 1]
      const xTicks = hasData ? [0, 0.25, 0.5, 0.75, 1].map((fraction) => minT + rangeT * fraction) : []
      const hoverPoint = hover !== null && hasData && points[hover] ? points[hover] : null

      const onMove = (event) => {
        if (!hasData || boxRef.current === null) return
        const rect = boxRef.current.getBoundingClientRect()
        if (rect.width <= 0) return
        const viewX = ((event.clientX - rect.left) / rect.width) * chartWidth
        const ratio = Math.min(1, Math.max(0, (viewX - CHART_PAD.left) / plotW))
        // 按真实时间找最近的数据点：采样间隔可能不均匀（缺口/降采样），不能用索引等分
        const hoverTime = minT + ratio * rangeT
        let lo = 0
        let hi = points.length - 1
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1
          if (points[mid].t < hoverTime) lo = mid
          else hi = mid
        }
        const index = Math.abs(points[lo].t - hoverTime) <= Math.abs(points[hi].t - hoverTime) ? lo : hi
        setHover(index)
      }

      let body
      if (state.loading && state.data === null) {
        body = h('div', { className: 'l1m-chart-empty' }, t('chartLoading'))
      } else if (state.error !== null && state.data === null) {
        body = h('div', { className: 'l1m-chart-empty' }, t('chartError', { error: state.error }))
      } else if (!hasData) {
        body = h('div', { className: 'l1m-chart-empty' }, t('chartEmpty'))
      } else {
        body = h('div', { className: 'l1m-chart-box', ref: boxRef },
          h('svg', {
            viewBox: `0 0 ${chartWidth} ${CHART_HEIGHT}`,
            role: 'img',
            'aria-label': t('chartTitle'),
            onMouseMove: onMove,
            onMouseLeave: () => setHover(null),
          },
          yTicks.map((fraction) => {
            const y = CHART_PAD.top + plotH - plotH * fraction
            return h('g', { key: `tick-${fraction}` },
              h('line', { className: 'l1m-chart-grid', x1: CHART_PAD.left, x2: CHART_PAD.left + plotW, y1: y, y2: y }),
              h('text', { className: 'l1m-chart-axis', x: CHART_PAD.left - 6, y: y + 4, textAnchor: 'end' }, fmtInt(maxY * fraction)))
          }),
          xTicks.map((time, index) => h('text', {
            key: `xtick-${index}`,
            className: 'l1m-chart-axis',
            x: xOf(time),
            y: CHART_HEIGHT - 8,
            textAnchor: index === 0 ? 'start' : index === xTicks.length - 1 ? 'end' : 'middle',
          }, chartAxisTime(time, windowKey))),
          seriesDefs.map((series) => h('path', {
            key: series.key,
            d: pathFor(series.values, series.y),
            fill: 'none',
            stroke: series.color,
            strokeWidth: series.width || 1.5,
            strokeLinejoin: 'round',
            strokeLinecap: 'round',
          })),
          hoverPoint !== null
            ? h('g', null,
              h('line', {
                className: 'l1m-chart-guide',
                x1: xOf(hoverPoint.t),
                x2: xOf(hoverPoint.t),
                y1: CHART_PAD.top,
                y2: CHART_PAD.top + plotH,
              }),
              seriesDefs.map((series) => {
                const value = series.values[hover]
                if (value === null || value === undefined) return null
                return h('circle', {
                  key: `dot-${series.key}`,
                  cx: xOf(hoverPoint.t),
                  cy: series.y(value),
                  r: 1.6,
                  fill: series.color,
                  stroke: 'var(--dsw-alias-bg-base)',
                  strokeWidth: 1,
                })
              }))
            : null
        ),
        hoverPoint !== null
          ? h('div', {
            className: 'l1m-chart-tip',
            style: { left: `${Math.min(88, Math.max(12, (xOf(hoverPoint.t) / chartWidth) * 100))}%` },
          },
          h('div', { className: 'l1m-chart-time' }, fmtDate(new Date(hoverPoint.t).toISOString())),
          h('div', null, `${t('sidebarFree')} ${fmtInt(hoverPoint.free)} ${t('unitCard')}`),
          h('div', null,
            [1, 2, 4, 8].map((size) => {
              const raw = hoverPoint.specs?.[String(size)] ?? hoverPoint.specs?.[size]
              return `${t('sidebarSpecLabel', { n: size })} ${raw === null || raw === undefined ? '—' : fmtInt(raw)}`
            }).join(' · ')))
          : null)
      }

      return h('section', { className: 'l1m-card l1m-chart-card' },
        h('div', { className: 'l1m-chart-head' },
          h('div', null,
            h('h2', null, t('chartTitle')),
            h('div', { className: 'l1m-chart-hint' }, t('chartHint'))),
          h('div', { className: 'l1m-chart-windows', role: 'group', 'aria-label': t('chartTitle') },
            [
              ['12h', t('chart12h')],
              ['24h', t('chart24h')],
              ['48h', t('chart48h')],
              ['7d', t('chart7d')],
            ].map(([value, label]) => h('button', {
              key: value,
              type: 'button',
              className: `l1m-chart-window${windowKey === value ? ' on' : ''}`,
              'aria-pressed': windowKey === value,
              onClick: () => setWindowKey(value),
            }, label)))),
        h('div', { className: 'l1m-chart-legend' },
          seriesDefs.map((series) => h('span', { key: series.key },
            h('i', { style: { background: series.color } }),
            series.label))),
        body)
    }

    // ── overview tab ────────────────────────────────────────────────────────

    function OverviewTab({ snapshot, t }) {
      const [nodeView, setNodeView] = useState('cards')
      const [search, setSearch] = useState('')
      const [filter, setFilter] = useState('all')
      const [quota, setQuota] = useState('')
      const [sort, setSort] = useState('free')
      const [limit, setLimit] = useState(160)
      const [selectedId, setSelectedId] = useState(null)
      const [detailRetry, setDetailRetry] = useState(0)

      const nodes = snapshot.nodes || []
      const summary = snapshot.summary || {}
      const meta = snapshot.meta || {}

      const quotaOptions = useMemo(() => {
        const set = new Set()
        for (const node of nodes) {
          for (const name of node.quotas || []) {
            if (name) set.add(name)
          }
        }
        return [...set].sort()
      }, [nodes])

      const filtered = useMemo(() => {
        const needle = search.trim().toLowerCase()
        const matched = nodes.filter((node) => {
          if (!nodeMatchesFilter(node, filter)) return false
          if (needle === '') return true
          const hay = `${node.id} ${node.name} ${(node.quotas || []).join(' ')} ${node.searchText || ''}`.toLowerCase()
          return hay.includes(needle)
        })
        const byName = (left, right) => String(left.name || left.id).localeCompare(String(right.name || right.id), 'en', { numeric: true, sensitivity: 'base' })
        if (sort === 'name') return matched.slice().sort(byName)
        return matched.slice().sort((left, right) => (Number(right.free) || 0) - (Number(left.free) || 0) || byName(left, right))
      }, [nodes, search, filter, sort])

      useEffect(() => { setLimit(160) }, [search, filter, sort])

      const selectedNode = selectedId === null ? null : nodes.find((node) => node.id === selectedId) || null
      const detailState = useNodeDetail(selectedNode?.id || null, `${snapshot.fetchedAt}:${detailRetry}`)

      useEffect(() => {
        if (selectedId !== null && !nodes.some((node) => node.id === selectedId)) setSelectedId(null)
      }, [nodes, selectedId])

      const shown = filtered.slice(0, limit)
      const remaining = Math.max(0, filtered.length - shown.length)
      const specs = Array.isArray(summary.specs) ? summary.specs : []

      return h('div', null,
        h('div', { className: 'l1m-cards' },
          h(Metric, { label: t('metricAlloc'), value: fmtInt(summary.allocatableGpu), unit: t('unitCard') }),
          h(Metric, { label: t('metricRequested'), value: fmtInt(summary.requestedGpu), unit: t('unitCard') }),
          h(Metric, { label: t('metricFree'), value: fmtInt(summary.freeGpu), unit: t('unitCard'), tone: 'free' }),
          h(Metric, { label: t('metricQueued'), value: fmtInt(summary.queuedGpu), unit: t('unitCard') })),
        h('div', { className: 'l1m-two' },
          h('section', { className: 'l1m-card' },
            h('h2', null, t('supplyTitle')),
            h('div', { className: 'l1m-card-hint' }, t('supplyHint')),
            h('div', { className: 'l1m-table-wrap' },
              h('table', { className: 'l1m-table' },
                h('thead', null, h('tr', null,
                  h('th', null, t('colResource')),
                  h('th', null, t('colTheoretical')),
                  h('th', null, t('colFree')),
                  h('th', null, t('colQueued')))),
                h('tbody', null,
                  h('tr', null,
                    h('td', null, t('cpuCores')),
                    h('td', null, summary.cpuTheoretical === null ? '—' : fmtInt(summary.cpuTheoretical)),
                    h('td', null, fmtInt(summary.cpuFreeCores)),
                    h('td', null, fmtInt(summary.cpuQueuedCores))),
                  h('tr', null,
                    h('td', null, t('memGiB')),
                    h('td', null, summary.memTheoretical === null ? '—' : fmtInt(summary.memTheoretical)),
                    h('td', null, fmtInt(summary.memFreeGiB)),
                    h('td', null, fmtInt(summary.memQueuedGiB))))))),
          h('section', { className: 'l1m-card' },
            h('h2', null, t('specsTitle')),
            h('div', { className: 'l1m-specs' },
              specs.map((spec) => h('div', {
                key: spec.size,
                className: `l1m-spec${spec.count === 0 ? ' zero' : ''}`,
              },
              h('span', null, t('specLabel', { n: spec.size })),
              spec.count === null || spec.count === undefined
                ? h('strong', null, '—')
                : h('strong', null, fmtInt(spec.count), h('small', null, t('specUnit')))))))),
        h(HistoryChart, { snapshot, t }),
        h('section', { className: 'l1m-card l1m-node-panel' },
          h('div', { className: 'l1m-node-headrow' },
            h('h2', null, t('nodeTitle')),
            h('div', { className: 'l1m-view-switch', role: 'group', 'aria-label': t('nodeTitle') },
              h('button', {
                type: 'button',
                className: nodeView === 'cards' ? 'on' : '',
                'aria-pressed': nodeView === 'cards',
                onClick: () => setNodeView('cards'),
              }, t('viewCards')),
              h('button', {
                type: 'button',
                className: nodeView === 'list' ? 'on' : '',
                'aria-pressed': nodeView === 'list',
                onClick: () => setNodeView('list'),
              }, t('viewList')))),
          h('div', { className: 'l1m-toolbar' },
            h('input', {
              className: 'l1m-input',
              type: 'search',
              placeholder: t('searchNodes'),
              'aria-label': t('searchNodes'),
              value: search,
              onChange: (event) => setSearch(event.target.value),
            }),
            h('select', {
              className: 'l1m-select',
              'aria-label': t('filterAll'),
              value: filter,
              onChange: (event) => setFilter(event.target.value),
            },
            [
              ['all', t('filterAll')],
              ['free4', t('filterFree4')],
              ['free8', t('filterFree8')],
              ['ready', t('filterReady')],
              ['not-ready', t('filterNotReady')],
              ['unknown', t('filterUnknown')],
              ['taint', t('filterTaint')],
            ].map(([value, label]) => h('option', { key: value, value }, label))),
            h('select', {
              className: 'l1m-select',
              'aria-label': t('quotaHighlight'),
              title: t('quotaHighlight'),
              value: quota,
              onChange: (event) => setQuota(event.target.value),
            },
            h('option', { value: '' }, t('quotaAll')),
            quotaOptions.map((name) => h('option', { key: name, value: name }, name))),
            h('select', {
              className: 'l1m-select',
              'aria-label': t('sortNodes'),
              title: t('sortNodes'),
              value: sort,
              onChange: (event) => setSort(event.target.value),
            },
            [
              ['free', t('sortFree')],
              ['name', t('sortName')],
            ].map(([value, label]) => h('option', { key: value, value }, label)))),
          nodeView === 'cards'
            ? h('div', { className: 'l1m-legend' },
              h('span', null, h('i', null), t('legendUsed')),
              h('span', null, h('i', { className: 'free' }), t('legendFree')),
              h('span', null, h('i', { className: 'recent' }), t('legendRecent')),
              h('span', null, h('i', { className: 'ended' }), t('legendEnded')),
              h('span', { className: 'l1m-muted' }, t('showingNodes', { shown: shown.length, total: filtered.length })))
            : h('div', { className: 'l1m-muted', style: { marginBottom: '8px' } },
              t('showingNodes', { shown: shown.length, total: filtered.length })),
          nodeView === 'cards'
            ? (filtered.length === 0
              ? h('div', { className: 'l1m-empty' }, t('noNodes'))
              : h('div', { className: 'l1m-node-grid' },
                shown.map((node) => {
                  const highlighted = quota !== '' && (node.quotas || []).includes(quota)
                  return h(NodeCard, {
                    key: node.id,
                    node,
                    selected: selectedId === node.id,
                    highlighted,
                    context: quota !== '' && !highlighted,
                    onClick: () => setSelectedId(node.id),
                    t,
                  })
                })))
            : h(NodeListTable, { nodes: shown, t, quota, selectedId, onSelect: setSelectedId }),
          remaining > 0
            ? h('div', { className: 'l1m-more' },
              h('button', {
                type: 'button',
                className: 'l1m-btn small',
                onClick: () => setLimit((value) => value + 160),
              }, t('loadMore', { n: remaining })))
            : null),
        selectedNode !== null
          ? h(NodeDetail, {
            node: selectedNode,
            detail: detailState.node,
            loading: detailState.loading,
            error: detailState.error,
            onRetry: () => setDetailRetry((value) => value + 1),
            t,
            onClose: () => setSelectedId(null),
          })
          : null)
    }

    // ── quota groups tab ────────────────────────────────────────────────────

    function QuotaWorkloadTable({ data, phase, t }) {
      const items = data?.items || []
      if (items.length === 0) return h('div', { className: 'l1m-empty' }, t('noWorkloads'))
      const hasStatus = phase === 'all'
      return h('div', { className: 'l1m-table-wrap l1m-quota-queue-table' },
        h('table', { className: 'l1m-table' },
          h('thead', null, h('tr', null,
            hasStatus ? h('th', { className: 'l1m-quota-status-col' }, t('colStatus')) : null,
            h('th', null, t('colWorkload')),
            h('th', null, t('colRequest')),
            h('th', null, hasStatus ? t('colNodeOrReason') : phase === 'pending' ? t('colReason') : t('colNodes')),
            h('th', null, t('colDuration')),
            h('th', null, t('colSubmitter')))),
          h('tbody', null,
            items.map((workload, index) => {
              const pending = workload.phase === 'pending'
              return h('tr', { key: `${workload.name}:${index}` },
                hasStatus
                  ? h('td', { className: 'l1m-quota-status' },
                    h('span', {
                      className: `l1m-quota-status-icon ${pending ? 'pending' : 'running'}`,
                      title: pending ? t('sidebarPending') : t('sidebarRunning'),
                      role: 'img',
                      'aria-label': pending ? t('sidebarPending') : t('sidebarRunning'),
                    }, pending ? h(PendingIcon) : h(RunningIcon)))
                  : null,
                h('td', null,
                  h('div', { className: 'l1m-mono l1m-quota-wl-name', title: workload.name }, workload.name || '—'),
                  h('div', { className: 'l1m-muted l1m-quota-sub' }, workload.type || '—')),
                h('td', {
                  className: 'l1m-quota-res',
                  title: [
                    workload.gpuPerReplica !== null && workload.gpuPerReplica !== undefined
                      ? t('perReplica', { gpu: fmtInt(workload.gpuPerReplica) })
                      : null,
                    t('cpuMemLine', { cpu: workload.cpu || '—', memory: workload.memory || '—' }),
                  ].filter(Boolean).join(' · '),
                },
                h('span', { className: 'l1m-quota-gpu' }, `${fmtInt(workload.totalGpu)} ${t('unitCard')}`),
                h('span', { className: 'l1m-muted' }, `（${t('quotaReplicas', { n: fmtInt(workload.replicas) })}）`)),
                pending
                  ? h('td', null,
                    h('div', { className: 'l1m-quota-reason' },
                      workload.reason
                        ? h(Badge, { tone: workload.reason === 'Unschedulable' ? 'warn' : 'brand' }, workload.reason)
                        : null,
                      h('span', { className: 'l1m-quota-msg', title: workload.message || '' }, workload.message || '')))
                  : h('td', { className: 'l1m-mono' },
                    (workload.nodes || []).slice(0, 2).map((id) => shortNodeName(id)).join(', ') || '—',
                    (workload.nodes || []).length > 2 ? ` +${workload.nodes.length - 2}` : ''),
                h('td', { className: 'l1m-quota-time', title: fmtDate(workload.since) },
                  pending ? ageSince(workload.since, workload.waitTime, t) : ageSince(workload.since, null, t)),
                h('td', null, workload.submitter || '—'))
            }))))
    }

    function QuotaQueueDetail({ group, tick, t }) {
      const [page, setPage] = useState(1)
      const queueState = useQueue({ phase: 'all', query: '', group: group.id, page, enabled: true, tick })
      let body
      if (queueState.loading && queueState.data === null) {
        body = h('div', { className: 'l1m-empty' }, t('loading'))
      } else if (queueState.error) {
        body = h('div', { className: 'l1m-empty' }, `${t('errorTitle')}：${queueState.error}`)
      } else {
        body = h(React.Fragment, null,
          h(QuotaWorkloadTable, { data: queueState.data, phase: 'all', t }),
          h(Pager, { data: queueState.data, onPage: setPage, t }))
      }
      return h('div', { className: 'l1m-quota-queue' }, body)
    }

    function QuotaTab({ snapshot, t }) {
      const [search, setSearch] = useState('')
      const [expandedId, setExpandedId] = useState(null)
      const rows = snapshot.quotaGroups || []
      const toggleRow = (id) => setExpandedId((previous) => (previous === id ? null : id))
      const filtered = useMemo(() => {
        const needle = search.trim().toLowerCase()
        if (needle === '') return rows
        return rows.filter((row) => `${row.name} ${row.project} ${row.centerName} ${row.id}`.toLowerCase().includes(needle))
      }, [rows, search])

      return h('section', { className: 'l1m-card' },
        h('div', { className: 'l1m-toolbar' },
          h('input', {
            className: 'l1m-input',
            type: 'search',
            placeholder: t('quotaSearch'),
            'aria-label': t('quotaSearch'),
            value: search,
            onChange: (event) => setSearch(event.target.value),
          })),
        filtered.length === 0
          ? h('div', { className: 'l1m-empty' }, t('quotaEmpty'))
          : h('div', { className: 'l1m-table-wrap' },
            h('table', { className: 'l1m-table' },
              h('thead', null, h('tr', null,
                h('th', null, t('qName')),
                h('th', null, t('qBudget')),
                h('th', null, t('qGpu')),
                h('th', null, t('qRunning')),
                h('th', null, t('qPending')),
                h('th', null, t('qCenter')))),
              h('tbody', null,
                filtered.map((row) => {
                  const budgetRatio = row.budgetRatio !== null
                    ? row.budgetRatio * 100
                    : pct(row.budgetUsed, row.budgetTotal)
                  const gpuRatio = pct(row.gpuRequest, row.parallelQuota)
                  const open = expandedId === row.id
                  const detailId = `l1m-quota-queue-${String(row.id || '').replace(/[^A-Za-z0-9_-]/g, '-')}`
                  return h(React.Fragment, { key: row.id },
                    h('tr', {
                      className: `l1m-row-click l1m-quota-row${open ? ' open' : ''}`,
                      onClick: () => toggleRow(row.id),
                    },
                    h('td', null,
                      h('div', { className: 'l1m-quota-name' },
                        h('button', {
                          type: 'button',
                          className: 'l1m-quota-toggle',
                          'aria-expanded': open,
                          'aria-controls': detailId,
                          'aria-label': open ? t('quotaCollapse') : t('quotaExpand'),
                          title: open ? t('quotaCollapse') : t('quotaExpand'),
                          onClick: (event) => { event.stopPropagation(); toggleRow(row.id) },
                        }, open ? '▾' : '▸'),
                        h('div', { className: 'l1m-quota-titles' },
                          h('div', { className: 'l1m-row-title' }, row.name || '—'),
                          h('div', { className: 'l1m-muted' }, `${row.poolType || 'L1'} · ${row.project || '—'}`)))),
                    h('td', null, h('div', { className: 'l1m-quota-cell' },
                      row.budgetTotal === null
                        ? h('span', null, '—')
                        : h('span', null, `${fmtQty(row.budgetUsed)} / ${fmtQty(row.budgetTotal)} ${t('qUnit')}`),
                      h('div', { className: 'l1m-quota-bar' },
                        h('div', { className: 'l1m-track', 'aria-hidden': 'true' }, h('i', { style: { width: `${budgetRatio}%` } })),
                        h('span', { className: 'l1m-muted' }, `${budgetRatio.toFixed(1)}%`)))),
                    h('td', null, h('div', { className: 'l1m-quota-cell' },
                      h('span', null, `${fmtInt(row.gpuRequest)} / ${fmtInt(row.parallelQuota)}`),
                      h('div', { className: 'l1m-quota-bar' },
                        h('div', { className: 'l1m-track', 'aria-hidden': 'true' }, h('i', { style: { width: `${gpuRatio}%` } })),
                        h('span', { className: 'l1m-muted' }, `${gpuRatio.toFixed(1)}%`)))),
                    h('td', null, fmtInt(row.running)),
                    h('td', null, fmtInt(row.pending)),
                    h('td', null, row.centerName || '—')),
                    open
                      ? h('tr', { className: 'l1m-quota-detail', id: detailId },
                        h('td', { colSpan: 6 }, h(QuotaQueueDetail, { group: row, tick: snapshot.fetchedAt, t })))
                      : null)
                })))))
    }

    // ── task queue tab ──────────────────────────────────────────────────────

    function resourceCell(workload, t) {
      return h('div', null,
        h('span', { className: 'l1m-line' }, t('gpuRequestLine', { gpu: fmtInt(workload.totalGpu) })),
        h('span', { className: 'l1m-line l1m-muted' },
          workload.phase === 'pending'
            ? t('waitingReplicas', { n: workload.replicas })
            : t('runningReplicas', { n: workload.replicas })),
        workload.gpuPerReplica !== null && workload.gpuPerReplica !== undefined
          ? h('span', { className: 'l1m-line l1m-muted' }, t('perReplica', { gpu: fmtInt(workload.gpuPerReplica) }))
          : null,
        h('span', { className: 'l1m-line l1m-muted' },
          t('cpuMemLine', { cpu: workload.cpu || '—', memory: workload.memory || '—' })))
    }

    function WorkloadTable({ data, phase, t }) {
      const items = data?.items || []
      if (items.length === 0) return h('div', { className: 'l1m-empty' }, t('noWorkloads'))
      return h('div', { className: 'l1m-table-wrap' },
        h('table', { className: 'l1m-table' },
          h('thead', null, h('tr', null,
            h('th', null, t('colWorkload')),
            h('th', null, t('colGroup')),
            h('th', null, t('colRequest')),
            phase === 'pending' ? h('th', null, t('colCreated')) : h('th', null, t('colNodes')),
            h('th', null, t('colSubmitter')),
            phase === 'pending' ? h('th', null, t('colReason')) : null)),
          h('tbody', null,
            items.map((workload, index) => h('tr', { key: `${workload.name}:${index}` },
              h('td', null,
                h('div', { className: 'l1m-row-title l1m-mono' }, workload.name || '—'),
                h('div', { className: 'l1m-muted' }, workload.type || '—')),
              h('td', null,
                h('div', null, workload.quotaName || '—'),
                h('div', { className: 'l1m-muted' }, workload.project || '—')),
              h('td', null, resourceCell(workload, t)),
              phase === 'pending'
                ? h('td', null,
                  h('div', { className: 'l1m-muted' }, t('sinceLabel', { time: fmtDate(workload.since) })),
                  h('div', null, t('createdNow', { age: ageSince(workload.since, workload.waitTime, t) })))
                : h('td', null, h('div', { className: 'l1m-mono' },
                  (workload.nodes || []).slice(0, 2).map((id) => shortNodeName(id)).join(', ') || '—',
                  (workload.nodes || []).length > 2 ? ` +${workload.nodes.length - 2}` : '')),
              h('td', null, workload.submitter || '—'),
              phase === 'pending'
                ? h('td', null,
                  workload.reason ? h(Badge, { tone: workload.reason === 'Unschedulable' ? 'warn' : 'brand' }, workload.reason) : null,
                  workload.message ? h('div', { className: 'l1m-msg-cell', title: workload.message }, workload.message) : null)
                : null)))))
    }

    function WaitsTable({ waits, t }) {
      if (waits.length === 0) return h('div', { className: 'l1m-empty' }, t('empty'))
      return h('div', { className: 'l1m-table-wrap' },
        h('table', { className: 'l1m-table' },
          h('thead', null, h('tr', null,
            h('th', null, t('colReplicas')),
            h('th', null, t('colGpuPerReplica')),
            h('th', null, t('colCpu')),
            h('th', null, t('colMemory')),
            h('th', null, t('colP50')),
            h('th', null, t('colP90')),
            h('th', null, t('colAvg')),
            h('th', null, t('colMax')))),
          h('tbody', null,
            waits.map((wait, index) => h('tr', { key: index },
              h('td', null, fmtInt(wait.replicas)),
              h('td', null, fmtInt(wait.gpu)),
              h('td', null, wait.cpu || '—'),
              h('td', null, wait.memory || '—'),
              h('td', null, fmtDuration(wait.p50Seconds, t)),
              h('td', null, fmtDuration(wait.p90Seconds, t)),
              h('td', null, fmtDuration(wait.averageSeconds, t)),
              h('td', null, fmtDuration(wait.maxSeconds, t)))))))
    }

    function EventsTable({ events, t }) {
      if (events.length === 0) return h('div', { className: 'l1m-empty' }, t('empty'))
      const typeLabel = (event) => {
        if (event.eventType === 'scheduled') return t('eventScheduled')
        if (event.eventType === 'ended') return t('eventEnded')
        return event.eventType || '—'
      }
      return h('div', { className: 'l1m-table-wrap' },
        h('table', { className: 'l1m-table' },
          h('thead', null, h('tr', null,
            h('th', null, t('colTime')),
            h('th', null, t('colEvent')),
            h('th', null, t('colGroup')),
            h('th', null, t('colEventGpu')),
            h('th', null, t('colWaitSeconds')),
            h('th', null, t('colEventStatus')))),
          h('tbody', null,
            events.map((event) => h('tr', { key: event.id },
              h('td', null, fmtDate(event.occurredAt)),
              h('td', null,
                typeLabel(event),
                event.endPhase ? h('span', { className: 'l1m-muted' }, ` · ${event.endPhase}`) : null),
              h('td', null,
                h('div', null, event.quotaName || '—'),
                h('div', { className: 'l1m-muted' }, event.project || '—')),
              h('td', null, fmtInt(event.requestedGpu)),
              h('td', null,
                event.detail?.waitingSeconds === null || event.detail?.waitingSeconds === undefined
                  ? '—'
                  : fmtDuration(event.detail.waitingSeconds, t)),
              h('td', null, event.detail?.status || '—'))))))
    }

    function QueueTab({ snapshot, t }) {
      const [sub, setSub] = useState('running')
      const [search, setSearch] = useState('')
      const [group, setGroup] = useState('')
      const [page, setPage] = useState(1)
      const debounced = useDebounced(search, 250)
      const queue = snapshot.queue || {}
      const summary = snapshot.summary || {}
      const groups = Array.isArray(queue.groups) ? queue.groups : []
      const enabled = sub === 'running' || sub === 'pending'
      const queueState = useQueue({
        phase: sub === 'running' ? 'running' : 'pending',
        query: debounced,
        group,
        page,
        enabled,
        tick: snapshot.fetchedAt,
      })

      useEffect(() => { setPage(1) }, [sub, debounced, group])

      const queueSummary = [
        { key: 'pendingWorkloads', label: t('queueQueuedWorkloads'), value: summary.pendingWorkloads, unit: '' },
        { key: 'pendingGpu', label: t('queueQueuedGpu'), value: summary.pendingGpu, unit: t('unitCard') },
        { key: 'waitingReplicas', label: t('queueWaitingReplicas'), value: summary.waitingReplicas, unit: '' },
        { key: 'pendingGroups', label: t('queuePendingGroups'), value: summary.pendingGroups, unit: '' },
      ]

      let body
      if (enabled) {
        if (queueState.loading && queueState.data === null) {
          body = h('div', { className: 'l1m-empty' }, t('loading'))
        } else if (queueState.error) {
          body = h('div', { className: 'l1m-empty' }, `${t('errorTitle')}：${queueState.error}`)
        } else {
          body = h(React.Fragment, null,
            h(WorkloadTable, { data: queueState.data, phase: sub, t }),
            h(Pager, { data: queueState.data, onPage: setPage, t }))
        }
      } else if (sub === 'waits') {
        body = h(WaitsTable, { waits: queue.waits || [], t })
      } else {
        body = h(EventsTable, { events: queue.events || [], t })
      }

      return h('div', null,
        h('div', { className: 'l1m-cards' },
          queueSummary.map((item) => h(Metric, { key: item.key, label: item.label, value: fmtInt(item.value), unit: item.unit }))),
        h('section', { className: 'l1m-card' },
          h('div', { className: 'l1m-subtabs', role: 'tablist' },
            [
              ['running', t('subRunning')],
              ['pending', t('subPending')],
              ['waits', t('subWaits')],
              ['events', t('subEvents')],
            ].map(([value, label]) => h('button', {
              key: value,
              type: 'button',
              role: 'tab',
              'aria-selected': sub === value,
              className: `l1m-subtab${sub === value ? ' on' : ''}`,
              onClick: () => setSub(value),
            }, label))),
          enabled
            ? h('div', { className: 'l1m-toolbar' },
              h('input', {
                className: 'l1m-input',
                type: 'search',
                placeholder: t('queueSearch'),
                'aria-label': t('queueSearch'),
                value: search,
                onChange: (event) => setSearch(event.target.value),
              }),
              h('select', {
                className: 'l1m-select',
                'aria-label': t('queueGroupAll'),
                value: group,
                onChange: (event) => setGroup(event.target.value),
              },
              h('option', { value: '' }, t('queueGroupAll')),
              groups.map((item) => h('option', { key: item.id, value: item.id },
                `${item.name || item.id}${item.project ? ` · ${item.project}` : ''}`))))
            : null,
          body))
    }

    // ── main panel ──────────────────────────────────────────────────────────

    function MainPanel({ t }) {
      const { snapshot, loading, refreshing, transportError, refresh } = useSnapshot()
      const [tab, setTab] = useState(pendingTab)

      useEffect(() => {
        const onSelect = (event) => {
          const next = event?.detail?.tab
          if (next === 'overview' || next === 'quota' || next === 'queue') setTab(next)
        }
        window.addEventListener(TAB_EVENT, onSelect)
        return () => window.removeEventListener(TAB_EVENT, onSelect)
      }, [])

      const auth = snapshot?.auth || null
      const needLogin = auth?.needLogin === true
      const meta = snapshot?.meta || {}
      // 上游 nodes/queue 的 status 天然常为 partial（performance/quota section 默认关闭），
      // 不代表这份数据此刻不可用；只有真正失败或回退旧数据时才提示。
      const degraded = snapshot?.ok === true && (snapshot.stale === true || (snapshot.warnings || []).length > 0)
      const partialText = !snapshot?.ok
        ? null
        : (snapshot.warnings || []).length > 0
          ? `${t('partial')}：${snapshot.warnings.join(' · ')}`
          : null

      const tabs = [
        ['overview', t('tabOverview')],
        ['quota', t('tabQuota')],
        ['queue', t('tabQueue')],
      ]

      return h('div', { className: 'l1m' },
        h('style', null, CSS),
        h('div', { className: 'l1m-scroll' },
          h('header', { className: 'l1m-head' },
            h('div', null,
              h('h1', null, t('title')),
              h('div', { className: 'l1m-sub' }, t('subtitle'))),
            h('div', { className: 'l1m-head-right' },
              h('span', {
                className: `l1m-dot${snapshot?.ok ? (degraded ? ' warn' : '') : ' err'}`,
                title: degraded ? t('partial') : undefined,
              }),
              snapshot?.ok && meta.nodesGeneratedAt
                ? h('span', null, t('nodesUpdated', { time: fmtDate(meta.nodesGeneratedAt) }))
                : null,
              snapshot?.ok && meta.queueGeneratedAt
                ? h('span', null, t('queueUpdated', { time: fmtDate(meta.queueGeneratedAt) }))
                : null,
              snapshot?.user?.name ? h('span', { className: 'l1m-muted' }, snapshot.user.name) : null,
              h('button', {
                type: 'button',
                className: 'l1m-btn small',
                onClick: refresh,
                disabled: refreshing,
              }, refreshing ? t('refreshing') : t('refresh')))),

          transportError !== null
            ? h('div', { className: 'l1m-banner error' }, `${t('errorTitle')}：${transportError}`)
            : null,

          loading && snapshot === null
            ? h('div', { className: 'l1m-msg' }, h('div', { className: 'l1m-spinner' }), h('p', null, t('loading')))
            : snapshot === null
              ? h('div', { className: 'l1m-msg' },
                h('h2', null, t('errorTitle')),
                h('p', null, transportError || t('empty')),
                h('button', { type: 'button', className: 'l1m-btn', onClick: refresh }, t('retry')))
              : snapshot.ok === false
                ? (needLogin
                  ? h('div', { className: 'l1m-msg' },
                    h('h2', null, t('authTitle')),
                    h('p', null, t('authHint')),
                    h('code', { className: 'l1m-mono' }, t('authCommand')),
                    snapshot.error ? h('p', { className: 'l1m-muted' }, snapshot.error) : null,
                    h('button', { type: 'button', className: 'l1m-btn primary', onClick: refresh }, t('retry')))
                  : h('div', { className: 'l1m-msg' },
                    h('h2', null, t('errorTitle')),
                    h('p', null, snapshot.error || t('empty')),
                    auth?.why ? h('p', { className: 'l1m-muted' }, auth.why) : null,
                    h('button', { type: 'button', className: 'l1m-btn primary', onClick: refresh }, t('retry'))))
                : h(React.Fragment, null,
                  (needLogin || snapshot.stale)
                    ? h('div', { className: 'l1m-banner' },
                      h('span', null, needLogin ? `${t('authTitle')} · ${t('authHint')}` : t('stale', { error: snapshot.error || '' })),
                      needLogin ? h('code', { className: 'l1m-mono' }, t('authCommand')) : null,
                      h('button', { type: 'button', className: 'l1m-btn small', onClick: refresh }, t('retry')))
                    : null,
                  partialText !== null
                    ? h('div', { className: 'l1m-banner' }, partialText)
                    : null,
                  h('div', { className: 'l1m-tabs', role: 'tablist' },
                    tabs.map(([value, label]) => h('button', {
                      key: value,
                      type: 'button',
                      role: 'tab',
                      'aria-selected': tab === value,
                      className: `l1m-tab${tab === value ? ' on' : ''}`,
                      onClick: () => {
                        pendingTab = value
                        setTab(value)
                      },
                    }, label))),
                  tab === 'overview'
                    ? h(OverviewTab, { snapshot, t })
                    : tab === 'quota'
                      ? h(QuotaTab, { snapshot, t })
                      : h(QueueTab, { snapshot, t }),
                  h('div', { className: 'l1m-foot' }, t('footerNote')))))
    }

    function RunningIcon() {
      return h('svg', { viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M5 3.2v9.6L12.6 8 5 3.2Z', fill: 'currentColor' }))
    }

    function PendingIcon() {
      return h('svg', { viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true', focusable: 'false' },
        h('circle', { cx: 8, cy: 8, r: 5.4, stroke: 'currentColor', strokeWidth: 1.4 }),
        h('path', { d: 'M8 4.8V8l2.2 1.4', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function SidebarStatusCard({ t, onOpenTab, onOpenSettings }) {
      const { snapshot, loading, transportError } = useSnapshot()
      const [quotaHover, setQuotaHover] = useState(null)
      const [quotaQueue, setQuotaQueue] = useState({ groupId: null, loading: false, data: null, error: null })
      const hideTimerRef = useRef(null)
      const tick = snapshot?.fetchedAt || snapshot?.collector?.at || 0
      const hoverGroupId = quotaHover ? quotaHover.groupId : null

      useEffect(() => {
        if (hoverGroupId === null) return undefined
        let cancelled = false
        const ctrl = new AbortController()
        setQuotaQueue({ groupId: hoverGroupId, loading: true, data: null, error: null })
        const params = new URLSearchParams({ phase: 'all', q: '', group: hoverGroupId, page: '1', pageSize: '50' })
        fetch(`${ROUTE}/queue?${params.toString()}`, { signal: ctrl.signal, cache: 'no-store' })
          .then((response) => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            return response.json()
          })
          .then((data) => {
            if (cancelled) return
            setQuotaQueue({ groupId: hoverGroupId, loading: false, data: data?.ok ? data : null, error: data?.ok ? null : (data?.error || 'error') })
          })
          .catch((error) => {
            if (error?.name === 'AbortError' || cancelled) return
            setQuotaQueue({ groupId: hoverGroupId, loading: false, data: null, error: String(error?.message || error) })
          })
        return () => {
          cancelled = true
          ctrl.abort()
        }
      }, [hoverGroupId, tick])

      useEffect(() => () => { if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current) }, [])

      const cancelQuotaHide = () => {
        if (hideTimerRef.current) {
          window.clearTimeout(hideTimerRef.current)
          hideTimerRef.current = null
        }
      }
      const showQuotaPopover = (event, group) => {
        cancelQuotaHide()
        const rect = event.currentTarget.getBoundingClientRect()
        const width = Math.min(300, Math.max(236, Math.round(rect.width)))
        const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
        const above = rect.top > 280
        setQuotaHover({
          groupId: group.id,
          width,
          left,
          top: above ? null : Math.round(rect.bottom + 6),
          bottom: above ? Math.round(window.innerHeight - rect.top + 6) : null,
        })
      }
      const hideQuotaPopover = () => {
        cancelQuotaHide()
        hideTimerRef.current = window.setTimeout(() => {
          setQuotaHover(null)
          hideTimerRef.current = null
        }, 120)
      }
      const summary = snapshot?.summary || {}
      const specs = Array.isArray(summary.specs) && summary.specs.length > 0
        ? summary.specs
        : [1, 2, 4, 8].map((size) => ({ size, count: null }))
      const quotaGroups = Array.isArray(snapshot?.quotaGroups) ? snapshot.quotaGroups : []
      const auth = snapshot?.auth || null
      const needLogin = auth?.needLogin === true
      const failed = snapshot !== null && snapshot.ok === false
      const stale = snapshot?.ok === true && (snapshot.stale === true || (snapshot.warnings || []).length > 0)
      const dot = failed
        ? (needLogin ? 'warn' : 'err')
        : snapshot === null
          ? (loading ? 'idle' : 'err')
          : (stale || transportError !== null ? 'warn' : 'ok')
      const updatedAt = snapshot?.meta?.nodesGeneratedAt || snapshot?.fetchedAt
      const updated = fmtClock(updatedAt)
      const note = failed ? (needLogin ? t('sidebarLogin') : t('sidebarError')) : transportError !== null ? t('sidebarError') : stale ? t('partial') : t('sidebarTitle')
      const openTab = (tab) => { if (typeof onOpenTab === 'function') onOpenTab(tab) }
      const openSettings = () => { if (typeof onOpenSettings === 'function') onOpenSettings() }

      return h('div', { className: 'l1s', role: 'group', 'aria-label': t('sidebarTitle') },
        h('style', null, SIDEBAR_CSS),
        h('div', { className: 'l1s-head' },
          h('div', { className: 'l1s-headmain' },
            h('span', { className: `l1s-dot ${dot}`, title: note, 'aria-hidden': 'true' }),
            h('span', { className: 'l1s-title' }, t('sidebarTitle')),
            h('span', { className: 'l1s-stamp' }, snapshot?.ok ? t('sidebarUpdated', { time: updated }) : '')),
          h('button', { type: 'button', className: 'l1s-gear', onClick: openSettings, title: t('settingsTitle'), 'aria-label': t('settingsTitle') }, h(SettingsIcon))),
        snapshot === null && loading
          ? h('div', { className: 'l1s-empty' }, t('loading'))
          : failed || (snapshot === null && transportError !== null)
            ? h('div', { className: 'l1s-empty' }, needLogin ? t('sidebarLogin') : (snapshot?.error || transportError || t('sidebarError')))
            : h(React.Fragment, null,
              h('button', {
                type: 'button',
                className: 'l1s-pool-row',
                onClick: () => openTab('overview'),
                title: t('sidebarOpenHint'),
                'aria-label': `${t('sidebarOpenHint')} · ${t('sidebarFreeShort')} ${fmtInt(summary.freeGpu)} ${t('unitCard')}`,
              },
              h('span', { className: 'l1s-free', title: t('sidebarFree') },
                h('span', { className: 'k' }, t('sidebarFreeShort')),
                h('span', { className: 'v' }, fmtInt(summary.freeGpu)),
                h('span', { className: 'u' }, t('unitCard'))),
              h('span', { className: 'l1s-specs' },
                specs.map((spec) => h('span', {
                  key: spec.size,
                  className: `l1s-spec${spec.count === 0 || spec.count === null || spec.count === undefined ? ' zero' : ''}`,
                  title: `${t('sidebarSpecs')} · ${t('specLabel', { n: spec.size })}`,
                },
                h('span', { className: 'k' }, t('sidebarSpecLabel', { n: spec.size })),
                h('span', { className: 'v' }, spec.count === null || spec.count === undefined ? '—' : fmtInt(spec.count)))))),
              h('div', { className: 'l1s-section' },
                quotaGroups.length === 0
                  ? h('div', { className: 'l1s-empty' }, t('sidebarNoQuota'))
                  : h('div', { className: 'l1s-quota-list' },
                    quotaGroups.map((group, index) => {
                      const ratio = pct(group.gpuRequest, group.parallelQuota)
                      return h('button', {
                        key: group.id || index,
                        type: 'button',
                        className: 'l1s-quota',
                        onClick: () => openTab('quota'),
                        onMouseEnter: (event) => showQuotaPopover(event, group),
                        onMouseLeave: hideQuotaPopover,
                        'aria-label': `${group.name || group.id || ''} · ${t('sidebarGpuLabel')} ${fmtInt(group.gpuRequest)} / ${fmtInt(group.parallelQuota)} · ${t('sidebarRunning')} ${fmtInt(group.running)} · ${t('sidebarPending')} ${fmtInt(group.pending)}`,
                      },
                      h('span', { className: 'l1s-quota-head' },
                        h('span', { className: 'l1s-quota-name' }, group.name || group.id || '—'),
                        h('span', { className: 'l1s-quota-counts' },
                          h('span', {
                            className: 'l1s-quota-stat running',
                            'aria-label': `${t('sidebarRunning')} ${fmtInt(group.running)}`,
                            role: 'img',
                          }, h(RunningIcon), h('b', null, fmtInt(group.running))),
                          h('span', {
                            className: 'l1s-quota-stat pending',
                            'aria-label': `${t('sidebarPending')} ${fmtInt(group.pending)}`,
                            role: 'img',
                          }, h(PendingIcon), h('b', null, fmtInt(group.pending)))),
                        h('span', { className: 'l1s-quota-gpu' }, `${fmtInt(group.gpuRequest)} / ${fmtInt(group.parallelQuota)}`)),
                      h('span', {
                        className: 'l1s-track',
                        role: 'progressbar',
                        'aria-label': `${group.name || group.id || ''} ${t('sidebarGpuLabel')}`,
                        'aria-valuemin': 0,
                        'aria-valuemax': 100,
                        'aria-valuenow': Math.round(ratio),
                      }, h('i', { style: { width: `${ratio}%` } })))
                    })))),
        quotaHover === null
          ? null
          : createPortal(
            (() => {
              const group = quotaGroups.find((item) => item.id === quotaHover.groupId)
              if (!group) return null
              const current = quotaQueue.groupId === quotaHover.groupId ? quotaQueue : null
              const items = Array.isArray(current?.data?.items) ? current.data.items : []
              let body
              if (current === null || (current.loading && current.data === null)) {
                body = h('div', { className: 'l1s-pop-empty' }, t('loading'))
              } else if (current.error) {
                body = h('div', { className: 'l1s-pop-empty' }, `${t('errorTitle')}：${current.error}`)
              } else if (items.length === 0) {
                body = h('div', { className: 'l1s-pop-empty' }, t('sidebarQueueEmpty'))
              } else {
                body = h('div', { className: 'l1s-pop-list' },
                  items.map((workload, index) => {
                    const pending = workload.phase === 'pending'
                    return h('div', { key: `${workload.name}:${index}`, className: 'l1s-pop-item' },
                      h('div', { className: 'l1s-pop-line1' },
                        h('span', { className: 'l1s-pop-name' }, workload.name || '—'),
                        h('span', { className: 'l1s-pop-gpu' }, `${fmtInt(workload.totalGpu)} ${t('unitCard')}`)),
                      h('div', { className: 'l1s-pop-line2' },
                        h('span', { className: 'l1s-pop-submitter' }, workload.submitter || '—'),
                        h('span', { className: `l1s-pop-when ${pending ? 'pending' : 'running'}` },
                          pending ? h(PendingIcon) : h(RunningIcon),
                          h('span', null, pending ? ageSince(workload.since, workload.waitTime, t) : ageSince(workload.since, null, t)))))
                  }))
              }
              return h('div', {
                className: 'l1s-pop',
                role: 'dialog',
                'aria-label': `${group.name || group.id || ''} ${t('sidebarQueueTitle')}`,
                style: {
                  left: `${quotaHover.left}px`,
                  width: `${quotaHover.width}px`,
                  ...(quotaHover.top !== null ? { top: `${quotaHover.top}px` } : {}),
                  ...(quotaHover.bottom !== null ? { bottom: `${quotaHover.bottom}px` } : {}),
                },
                onMouseEnter: cancelQuotaHide,
                onMouseLeave: hideQuotaPopover,
              }, body)
            })(),
            document.body))
    }

    function SettingsPanel({ t }) {
      const [state, setState] = useState({ data: null, loading: true, error: null })
      const [busy, setBusy] = useState(false)
      const [actionError, setActionError] = useState(null)
      const aliveRef = useRef(true)
      const stateRef = useRef(state)
      stateRef.current = state

      const load = useCallback(async () => {
        try {
          const response = await fetch(`${ROUTE}/auth`, { cache: 'no-store', headers: { accept: 'application/json' } })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          const data = await response.json()
          if (aliveRef.current) setState({ data, loading: false, error: null })
        } catch (error) {
          if (aliveRef.current) setState((previous) => ({ ...previous, loading: false, error: String(error?.message || error) }))
        }
      }, [])

      useEffect(() => {
        aliveRef.current = true
        let stopped = false
        let timer = null
        const tick = async () => {
          if (stopped) return
          if (document.visibilityState !== 'hidden') await load()
          if (stopped) return
          const ms = stateRef.current?.data?.loginInProgress === true ? 3000 : 8000
          timer = window.setTimeout(tick, ms)
        }
        void tick()
        const onVisibility = () => { if (document.visibilityState === 'visible') void load() }
        document.addEventListener('visibilitychange', onVisibility)
        return () => {
          stopped = true
          aliveRef.current = false
          if (timer !== null) window.clearTimeout(timer)
          document.removeEventListener('visibilitychange', onVisibility)
        }
      }, [load])

      const startLogin = async () => {
        setBusy(true)
        setActionError(null)
        try {
          const response = await fetch(`${ROUTE}/login`, {
            method: 'POST',
            cache: 'no-store',
            headers: { accept: 'application/json', 'content-type': 'application/json' },
            body: '{}',
          })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          const data = await response.json()
          if (data?.ok === false) throw new Error(data.error || 'unknown')
          await load()
        } catch (error) {
          setActionError(t('settingsLoginError', { error: String(error?.message || error) }))
        } finally {
          setBusy(false)
        }
      }

      const data = state.data
      const auth = data?.auth || null
      const inProgress = data?.loginInProgress === true
      const needLogin = auth?.needLogin === true && auth?.ok !== true
      const ok = auth?.ok === true
      const checking = state.loading && data === null
      const failed = state.error !== null && data === null
      let tone = 'idle'
      let label = t('settingsChecking')
      let note = ''
      if (failed) {
        tone = 'err'
        label = t('settingsCheckFailed')
        note = state.error
      } else if (checking) {
        tone = 'idle'
        label = t('settingsChecking')
        note = ''
      } else if (inProgress) {
        tone = 'warn'
        label = t('settingsWaitingTitle')
        note = t('settingsWaiting')
      } else if (ok) {
        tone = 'ok'
        label = t('settingsLoggedIn')
        note = t('settingsLoggedInNote')
      } else if (needLogin) {
        tone = 'err'
        label = t('settingsExpired')
        note = auth?.why || t('settingsExpiredNote')
      } else {
        tone = 'warn'
        label = t('settingsUnknown')
        note = auth?.why || t('settingsUnknownNote')
      }

      return h('div', { className: 'l1set' },
        h('style', null, SETTINGS_CSS),
        h('div', { className: 'l1set-card' },
          h('div', { className: 'l1set-row' },
            h('span', { className: 'l1set-label' }, t('settingsLoginTitle')),
            h('span', { className: `l1set-state ${tone}` }, h('i', { className: `l1set-dot ${tone}`, 'aria-hidden': 'true' }), label)),
          note ? h('div', { className: 'l1set-note' }, note) : null,
          actionError !== null ? h('div', { className: 'l1set-error' }, actionError) : null,
          h('div', { className: 'l1set-actions' },
            needLogin && !inProgress
              ? h('button', { type: 'button', className: 'l1set-btn primary', disabled: busy, onClick: startLogin },
                busy ? t('settingsOpening') : t('settingsOpenBrowser'))
              : null,
            h('button', { type: 'button', className: 'l1set-btn', disabled: busy, onClick: () => { void load() } }, t('settingsRecheck')))),
        h('div', { className: 'l1set-meta' }, `${t('settingsApp')}: ${data?.app || 'cluster'} · portalx.pjlab.org.cn`),
        h('div', { className: 'l1set-meta' }, `${t('settingsModule')}: ${data?.chromeServerModule || '—'}`),
        h('div', { className: 'l1set-meta' }, t('settingsPollHint')))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'l1-monitor: dictionaries')
        const t = ctx.locale.bind(NS)
        const openPanel = () => {
          const layout = ctx.get('layout')
          if (layout !== undefined && typeof layout.selectPanel === 'function') layout.selectPanel(PANEL_ID)
        }
        const openTab = (tab) => {
          requestTab(tab)
          openPanel()
        }
        const openSettings = () => {
          try {
            const navigation = ctx.get('pluginNavigation')
            if (navigation !== undefined && navigation !== null && typeof navigation.openBundle === 'function') {
              navigation.openBundle(PACKAGE_NAME)
              return
            }
          } catch {}
          try {
            const layout = ctx.get('layout')
            if (layout !== undefined && typeof layout.selectPanel === 'function') layout.selectPanel('plugins')
          } catch {}
        }
        const PluginSettingsEntry = (props) => {
          const subject = props?.subject
          if (subject === null || typeof subject !== 'object' || subject.kind !== 'bundle' ||
              subject.pkg === null || typeof subject.pkg !== 'object' || subject.pkg.name !== PACKAGE_NAME) {
            return null
          }
          return h(SettingsPanel, { ...props, t })
        }
        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 35,
          label: () => t('title'),
        }, PanelIcon)), 'l1-monitor: sidebar entry')
        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, () => h(MainPanel, { t }))), 'l1-monitor: main panel')
        ctx.effect(() => ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: PANEL_ID,
          order: 25,
          locale: NS,
          label: () => t('sidebarTitle'),
        }, (owner) => owner?.wide === false
          ? null
          : h(SidebarStatusCard, { t, onOpenTab: openTab, onOpenSettings: openSettings }))), 'l1-monitor: sidebar status card')
        ctx.effect(() => ctx.slots.inject('plugins.bundle.settings', () => ctx.slots.register({
          name: 'plugins.bundle.settings',
          id: PANEL_ID,
          order: 80,
          locale: NS,
        }, PluginSettingsEntry)), 'l1-monitor: settings page')
      },
    }
  },
})
