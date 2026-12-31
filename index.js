/**
 * dsh-l1-monitor — Host half.
 *
 * Serves one read-only snapshot of the H-cluster L1 GPU pool on the
 * same-origin route
 *   GET /dsh-l1-monitor/state[?force=1]
 *
 * The Host reuses the machine-local `campus-auth` module (dedicated Chrome
 * profile + CDP page-context fetch) for the portalx dashboard APIs, so no
 * cookie or token ever crosses into the browser half. The Client polls this
 * route while the main panel is mounted; the Host caches the snapshot and only
 * refreshes when it is stale, so multiple panels share one upstream fetch.
 */
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const ROUTE_PREFIX = '/dsh-l1-monitor'
const PLUGIN_ID = 'l1-monitor'
const DEFAULT_BASE_URL = 'https://portalx.pjlab.org.cn/computility/gpu-dashboard'
const DEFAULT_AUTH_MODULE = '~/.local/lib/campus-auth/index.mjs'
const DEFAULT_APP = 'cluster'
const DEFAULT_REFRESH_MS = 10_000
const MIN_REFRESH_MS = 2_000
const MAX_REFRESH_MS = 120_000
const DEFAULT_TIMEOUT_MS = 25_000
const MIN_TIMEOUT_MS = 2_000
const MAX_TIMEOUT_MS = 60_000
const MAX_MESSAGE_CHARS = 500

export const inject = ['webServer']

function clampNumber(value, fallback, min, max) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.round(number)))
}

function expandHome(input) {
  const text = typeof input === 'string' ? input.trim() : ''
  if (text === '') return path.join(os.homedir(), '.local', 'lib', 'campus-auth', 'index.mjs')
  if (text === '~') return os.homedir()
  if (text.startsWith('~/')) return path.join(os.homedir(), text.slice(2))
  return text
}

function normalizeBaseUrl(input) {
  const text = typeof input === 'string' ? input.trim() : ''
  if (text === '') return DEFAULT_BASE_URL
  return text.replace(/\/+$/, '')
}

export function resolveConfig(raw) {
  const input = raw !== null && typeof raw === 'object' ? raw : {}
  return {
    refreshMs: clampNumber(input.refreshMs, DEFAULT_REFRESH_MS, MIN_REFRESH_MS, MAX_REFRESH_MS),
    timeoutMs: clampNumber(input.timeoutMs, DEFAULT_TIMEOUT_MS, MIN_TIMEOUT_MS, MAX_TIMEOUT_MS),
    baseUrl: normalizeBaseUrl(input.baseUrl),
    app: typeof input.app === 'string' && input.app.trim() !== '' ? input.app.trim() : DEFAULT_APP,
    campusAuthModule: expandHome(input.campusAuthModule ?? DEFAULT_AUTH_MODULE),
  }
}

function num(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function numOr(value, fallback) {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function text(value) {
  return typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value)
}

export function nodeShortName(id) {
  const base = text(id).split('.')[0]
  const short = base
    .replace(/^gpu-l-lg-cmc-h-h200-/, 'l-lg · ')
    .replace(/^gpu-lg-cmc-h-h200-/, 'lg · ')
  return short === base ? base.replace(/^gpu-/, '') : short
}

function compactSlot(slot) {
  const state = slot?.state === 'free' ? 'free' : 'used'
  const out = { i: numOr(slot?.index, 0), st: state }
  if (slot?.recent === true) out.r = 1
  if (state === 'used') {
    out.w = text(slot?.workload)
    out.p = text(slot?.pod)
    out.ns = text(slot?.namespace)
    out.q = text(slot?.quotaName)
    out.pr = text(slot?.project)
  } else {
    // free slots still carry the quota that owned them most recently in the source
    if (slot?.recent === true) {
      out.w = text(slot?.workload)
      out.q = text(slot?.quotaName)
    }
  }
  return out
}

function compactTaint(taint) {
  if (typeof taint === 'string') return taint
  if (taint === null || typeof taint !== 'object') return ''
  const key = text(taint.key || taint.name || taint.effect)
  const value = text(taint.value)
  const effect = text(taint.effect)
  return [key, value !== '' ? `=${value}` : '', effect !== '' && effect !== key ? `:${effect}` : '']
    .filter(Boolean)
    .join('')
}

export function compactNode(node) {
  const visual = node?.visual !== null && typeof node?.visual === 'object' ? node.visual : {}
  const slots = Array.isArray(visual.slots) ? visual.slots.map(compactSlot) : []
  const taints = Array.isArray(visual.taints) ? visual.taints.map(compactTaint).filter(Boolean) : []
  const ready = node?.ready === true ? true : node?.ready === false ? false : null
  return {
    id: text(node?.id),
    name: nodeShortName(node?.id),
    ready,
    alloc: numOr(node?.allocatableGpu, 0),
    req: numOr(node?.sourceRequestedGpu, 0),
    free: numOr(node?.sourceFreeGpu, 0),
    cpuReq: numOr(node?.requestedCpuMillicores, 0) / 1000,
    cpuCap: numOr(visual.cpuMillicoresCapacity, 0) / 1000,
    memReq: numOr(node?.requestedMemoryBytes, 0) / 2 ** 30,
    memCap: numOr(visual.memoryBytesCapacity, 0) / 2 ** 30,
    slots,
    taints,
    ended: visual.ended === true,
    recent: slots.some((slot) => slot.r === 1),
  }
}

function compactWorkload(workload) {
  return {
    name: text(workload?.workload),
    type: text(workload?.type),
    phase: text(workload?.phase),
    groupId: text(workload?.groupId),
    project: text(workload?.project),
    quotaName: text(workload?.quotaName),
    replicas: numOr(workload?.replicas, 0),
    gpuPerReplica: num(workload?.gpuPerReplica),
    totalGpu: numOr(workload?.totalGpu, 0),
    cpu: text(workload?.cpu),
    memory: text(workload?.memory),
    since: workload?.since ?? null,
    reason: text(workload?.reason),
    message: text(workload?.message).slice(0, MAX_MESSAGE_CHARS),
    submitter: text(workload?.submitter),
    waitTime: num(workload?.waitTime),
    nodes: Array.isArray(workload?.nodes) ? workload.nodes.slice(0, 24).map(text) : [],
    poolID: workload?.poolID ?? null,
  }
}

function compactWait(wait) {
  return {
    groupId: text(wait?.groupId),
    project: text(wait?.project),
    quotaName: text(wait?.quotaName),
    type: text(wait?.type),
    replicas: numOr(wait?.replicas, 0),
    gpu: numOr(wait?.gpu, 0),
    cpu: text(wait?.cpu),
    memory: text(wait?.memory),
    p50Seconds: numOr(wait?.p50Seconds, 0),
    p90Seconds: numOr(wait?.p90Seconds, 0),
    averageSeconds: numOr(wait?.averageSeconds, 0),
    maxSeconds: numOr(wait?.maxSeconds, 0),
  }
}

function compactEvent(event) {
  return {
    id: text(event?.id),
    quotaId: text(event?.quotaId),
    project: text(event?.project),
    quotaName: text(event?.quotaName),
    centerName: text(event?.centerName),
    occurredAt: event?.occurredAt ?? null,
    eventType: text(event?.eventType),
    endPhase: text(event?.endPhase),
    requestedGpu: numOr(event?.requestedGpu, 0),
    detail: event?.detail ?? null,
  }
}

function slimNodeForState(node) {
  const quotas = new Set()
  const terms = new Set()
  for (const slot of node.slots) {
    if (slot.q) quotas.add(slot.q)
    if (slot.w) terms.add(slot.w)
    if (slot.ns) terms.add(slot.ns)
    if (slot.pr) terms.add(slot.pr)
  }
  return {
    ...node,
    // 卡片/筛选/搜索只需要配额组与名称摘要；槽位工作负载全文由 /node 按需加载
    quotas: [...quotas],
    searchText: [...terms].join(' '),
    slots: node.slots.map((slot) => ({
      i: slot.i,
      st: slot.st,
      ...(slot.r === 1 ? { r: 1 } : {}),
    })),
  }
}

/** The browser polls this lighter shape; full slot details are loaded per node. */
export function publicState(full) {
  const queue = { ...full.queue }
  delete queue.workloads
  return {
    ...full,
    nodes: full.nodes.map(slimNodeForState),
    queue,
  }
}

export function buildSnapshot({ nodes, taskQueue, queue, quotaGroups, events, session, config }) {
  const nodesData = nodes !== null && typeof nodes === 'object' ? nodes : {}
  const queueData = queue !== null && typeof queue === 'object' ? queue : {}
  const taskData = taskQueue !== null && typeof taskQueue === 'object' ? taskQueue : {}
  const pressure = taskData.pressure !== null && typeof taskData.pressure === 'object' ? taskData.pressure : {}
  const items = Array.isArray(nodesData.items) ? nodesData.items.map(compactNode) : []
  const workloads = Array.isArray(taskData.workloads) ? taskData.workloads.map(compactWorkload) : []
  const waits = Array.isArray(taskData.waits) ? taskData.waits.map(compactWait) : []
  const pending = workloads.filter((w) => w.phase === 'pending')
  const running = workloads.filter((w) => w.phase === 'running')

  const specMap = new Map([
    [1, num(pressure.oneGpu)],
    [2, num(pressure.twoGpu)],
    [4, num(pressure.fourGpu)],
    [8, num(pressure.eightGpu)],
  ])
  for (const capacity of Array.isArray(pressure.capacities) ? pressure.capacities : []) {
    const size = Number(capacity?.gpu)
    if (!Number.isInteger(size) || size < 1 || size > 32) continue
    const replicas = capacity?.replicas === null || capacity?.replicas === undefined
      ? null
      : num(capacity.replicas)
    specMap.set(size, replicas)
  }
  const specs = [...specMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([size, count]) => ({ size, count }))

  const quotaItems = Array.isArray(quotaGroups?.items) ? quotaGroups.items : []
  const quotaRows = quotaItems.map((item) => {
    const budget = item?.budget?.amounts ?? {}
    return {
      id: text(item?.alias || item?.entity?.legacyId),
      name: text(item?.entity?.name || item?.alias),
      project: text(item?.project),
      centerName: text(item?.centerName),
      poolType: text(item?.entity?.poolType),
      gpuRequest: num(item?.gpuRequest),
      parallelQuota: num(item?.parallelQuota),
      budgetTotal: num(budget.total),
      budgetUsed: num(budget.used),
      budgetRemaining: num(budget.remaining),
      budgetRatio: num(budget.usageRatio),
      running: num(item?.runningWorkloads),
      pending: num(item?.pendingWorkloads),
      schedulingStatus: text(item?.schedulingStatus),
    }
  })

  const summary = {
    allocatableGpu: numOr(nodesData.allocatableGpu, 0),
    requestedGpu: numOr(nodesData.sourceRequestedGpu, 0),
    freeGpu: numOr(nodesData.sourceFreeGpu, 0),
    queuedGpu: numOr(pressure.queued?.gpu, 0),
    offerGpu: numOr(pressure.offer?.gpu, 0),
    cpuFreeCores: numOr(pressure.free?.cpuMilli, 0) / 1000,
    cpuQueuedCores: numOr(pressure.queued?.cpuMilli, 0) / 1000,
    memFreeGiB: numOr(pressure.free?.memoryBytes, 0) / 2 ** 30,
    memQueuedGiB: numOr(pressure.queued?.memoryBytes, 0) / 2 ** 30,
    cpuTheoretical: null,
    memTheoretical: null,
    specs,
    pendingWorkloads: pending.length,
    runningWorkloads: running.length,
    pendingGpu: numOr(pressure.queued?.gpu, pending.reduce((sum, w) => sum + w.totalGpu, 0)),
    waitingReplicas: pending.reduce((sum, w) => sum + w.replicas, 0),
    pendingGroups: new Set(pending.map((w) => w.groupId).filter(Boolean)).size,
  }

  return {
    fetchedAt: Date.now(),
    refreshMs: config.refreshMs,
    poolId: text(nodesData.poolId || queueData.poolId || taskData.poolId),
    meta: {
      nodesStatus: text(nodesData.status),
      queueStatus: text(taskData.status),
      nodesGeneratedAt: nodesData.generatedAt ?? null,
      nodesScopeLastSuccessAt: nodesData.scopeLastSuccessAt ?? null,
      queueGeneratedAt: taskData.generatedAt ?? null,
      queueCollectedAt: taskData.collectedAt ?? null,
      queueQuotaGeneratedAt: queueData.quotaGeneratedAt ?? null,
      eventsFetchedAt: events?.fetchedAt ?? null,
    },
    user: {
      name: text(session?.name),
      role: text(session?.role),
      userId: text(session?.userId),
    },
    summary,
    nodes: items,
    quotaGroups: quotaRows,
    queue: {
      counts: queueData.counts ?? null,
      groups: Array.isArray(queueData.groups) ? queueData.groups : [],
      workloads,
      waits,
      events: Array.isArray(events?.items) ? events.items.map(compactEvent) : [],
      pressure: {
        queued: pressure.queued ?? null,
        offer: pressure.offer ?? null,
        free: pressure.free ?? null,
      },
    },
  }
}

function makeUrls(baseUrl) {
  const base = baseUrl.replace(/\/+$/, '')
  return {
    nodes: `${base}/api/v1/observability/nodes`,
    taskQueue: `${base}/api/v1/observability/task-queue`,
    queue: `${base}/api/v1/observability/queue`,
    quotaGroups: `${base}/api/v1/observability/quota-groups`,
    events: `${base}/api/v1/observability/events`,
    session: `${base}/api/v1/session`,
  }
}

function authFailure(message, needLogin, why) {
  const error = new Error(message)
  error.auth = { ok: false, needLogin: needLogin === true, why: why || message }
  return error
}

/**
 * Host half factory.
 * @param {import('@deepseek-ai/dsh').Context} ctx
 * @param {unknown} rawConfig
 */
export function apply(ctx, rawConfig) {
  const config = resolveConfig(rawConfig)
  const urls = makeUrls(config.baseUrl)
  const log = (message) => {
    try {
      ctx.logger?.info?.(`l1-monitor: ${message}`)
    } catch {
      // Logging must never break the panel.
    }
  }

  let authModulePromise = null
  function loadAuthModule() {
    if (authModulePromise === null) {
      authModulePromise = import(pathToFileURL(config.campusAuthModule).href)
        .catch((error) => {
          authModulePromise = null
          throw authFailure(
            `无法加载 campus-auth 模块（${config.campusAuthModule}）：${error?.message ?? error}`,
            false,
            'campus-auth 模块未安装或路径不可访问',
          )
        })
    }
    return authModulePromise
  }

  async function fetchJson(mod, url, label) {
    let result
    try {
      result = await mod.fetchJson(url, { method: 'GET', timeoutMs: config.timeoutMs })
    } catch (error) {
      throw new Error(`${label} 请求失败：${error?.message ?? error}`)
    }
    const code = result?.json?.code
    if (result?.needLogin === true || result?.status === 401 || code === 'UNAUTHENTICATED') {
      throw authFailure(
        `${label} 接口返回未登录（${code || result?.status || 'redirect'}）`,
        true,
        result?.why || '集群平台登录已失效',
      )
    }
    if (result?.error) throw new Error(`${label} 请求失败：${result.error}`)
    if (!result?.ok) throw new Error(`${label} HTTP ${result?.status ?? '?'}`)
    if (!result?.json || code !== 'OK') {
      throw new Error(`${label} 接口返回异常：${code || '非 JSON 响应'}`)
    }
    return result.json.data
  }

  async function fetchLive() {
    const mod = await loadAuthModule()
    const nodes = await fetchJson(mod, urls.nodes, '节点')
    const taskQueue = await fetchJson(mod, urls.taskQueue, '任务队列')
    const warnings = []
    async function optional(url, label) {
      try {
        return await fetchJson(mod, url, label)
      } catch (error) {
        if (error?.auth) throw error
        warnings.push(`${label}：${error?.message ?? error}`)
        return null
      }
    }
    const queue = await optional(urls.queue, '队列汇总')
    const quotaGroups = await optional(urls.quotaGroups, '配额组')
    const events = await optional(urls.events, '调度事件')
    const session = await optional(urls.session, '会话')
    const snapshot = buildSnapshot({ nodes, taskQueue, queue, quotaGroups, events, session, config })
    snapshot.auth = { ok: true, needLogin: false }
    snapshot.warnings = warnings
    return snapshot
  }

  let cached = null
  let inflight = null
  let loginTask = null
  let loginStartedAt = null

  async function startLogin() {
    if (loginTask !== null) return { ok: true, started: false, running: true }
    const mod = await loadAuthModule()
    loginStartedAt = Date.now()
    loginTask = (async () => {
      try {
        const result = await mod.login({ app: config.app, timeoutMs: 10 * 60 * 1000 })
        log(result?.ok ? 'login succeeded' : 'login failed or timed out')
        return result
      } catch (error) {
        log(`login failed: ${error?.message ?? error}`)
        return { ok: false, error: String(error?.message ?? error) }
      } finally {
        loginTask = null
        loginStartedAt = null
        cached = null
      }
    })()
    return { ok: true, started: true, running: false }
  }

  async function getSnapshot(force) {
    // 登录窗口打开期间不访问页面（会打断扫码或弹出多余标签页），直接使用旧数据/等待提示。
    if (loginTask !== null) {
      const auth = { ok: false, needLogin: true, why: '正在等待登录', pending: true }
      if (cached !== null && cached.data?.ok) {
        return {
          ...cached.data,
          ok: true,
          stale: true,
          error: '正在等待登录',
          auth,
          fetchedAt: Date.now(),
          loginInProgress: true,
        }
      }
      return {
        ok: false,
        error: '正在等待登录',
        auth,
        fetchedAt: Date.now(),
        refreshMs: config.refreshMs,
        loginInProgress: true,
      }
    }
    if (!force && cached !== null && Date.now() - cached.at < config.refreshMs) return cached.data
    if (inflight !== null) return inflight
    inflight = (async () => {
      try {
        const full = await fetchLive()
        const data = {
          ok: true,
          ...publicState(full),
          refreshMs: config.refreshMs,
          fetchedAt: Date.now(),
          auth: full.auth,
          warnings: full.warnings,
        }
        cached = { data, full, at: Date.now() }
        return data
      } catch (error) {
        const auth = error?.auth ?? { ok: false, needLogin: null, why: '' }
        if (cached !== null && cached.data?.ok) {
          return {
            ...cached.data,
            ok: true,
            stale: true,
            error: error?.message ?? String(error),
            auth,
            fetchedAt: Date.now(),
          }
        }
        return {
          ok: false,
          error: error?.message ?? String(error),
          auth,
          fetchedAt: Date.now(),
          refreshMs: config.refreshMs,
        }
      } finally {
        inflight = null
      }
    })()
    return inflight
  }

  function sendJson(res, status, body) {
    const payload = JSON.stringify(body)
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    })
    res.end(payload)
  }

  function rejected(req, res) {
    const connection = ctx.get('connection')
    if (connection === undefined || typeof connection.requestRejection !== 'function') return false
    const rejection = connection.requestRejection({ headers: req.headers })
    if (rejection === undefined) return false
    sendJson(res, rejection, { ok: false, error: 'untrusted' })
    return true
  }

  async function handle(req, res) {
    const url = new URL(req.url ?? '/', 'http://dsh.invalid')
    const action = url.pathname.slice(ROUTE_PREFIX.length).replace(/^\/+/, '')
    if (action === 'state' && (req.method === 'GET' || req.method === 'HEAD')) {
      const force = url.searchParams.get('force') === '1'
      const snapshot = await getSnapshot(force)
      sendJson(res, 200, snapshot)
      return
    }
    if (action === 'queue' && req.method === 'GET') {
      const snapshot = await getSnapshot(false)
      if (!snapshot.ok || cached === null || cached.full === undefined) {
        sendJson(res, 200, { ok: false, error: snapshot.error || 'no snapshot', auth: snapshot.auth })
        return
      }
      const phase = url.searchParams.get('phase') === 'running' ? 'running' : 'pending'
      const query = (url.searchParams.get('q') || '').trim().toLowerCase()
      const group = url.searchParams.get('group') || ''
      const pageSize = Math.min(100, Math.max(5, Number(url.searchParams.get('pageSize')) || 20))
      const all = cached.full.queue.workloads.filter((w) => w.phase === phase)
      const filtered = all.filter((w) => {
        if (group !== '' && w.groupId !== group) return false
        if (query === '') return true
        const hay = `${w.name} ${w.type} ${w.quotaName} ${w.project} ${w.submitter} ${w.reason} ${w.groupId}`.toLowerCase()
        return hay.includes(query)
      })
      const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
      const page = Math.min(pages, Math.max(1, Number(url.searchParams.get('page')) || 1))
      sendJson(res, 200, {
        ok: true,
        phase,
        total: filtered.length,
        phaseTotal: all.length,
        page,
        pageSize,
        pages,
        items: filtered.slice((page - 1) * pageSize, page * pageSize),
        fetchedAt: snapshot.fetchedAt,
        refreshMs: snapshot.refreshMs,
      })
      return
    }
    if (action === 'auth' && req.method === 'GET') {
      let auth
      if (loginTask !== null) {
        auth = { ok: false, needLogin: true, pending: true, why: '正在等待登录' }
      } else {
        try {
          const mod = await loadAuthModule()
          const probe = await mod.probeSession({ app: config.app })
          auth = {
            ok: probe.ok === true,
            needLogin: probe.needLogin === true,
            pending: probe.pending === true,
            why: probe.why || '',
            code: probe.code ?? null,
            status: probe.status ?? null,
          }
        } catch (error) {
          auth = { ok: false, needLogin: null, why: String(error?.message ?? error) }
        }
      }
      sendJson(res, 200, {
        ok: true,
        auth,
        loginInProgress: loginTask !== null,
        loginStartedAt,
        app: config.app,
        campusAuthModule: config.campusAuthModule,
        fetchedAt: Date.now(),
      })
      return
    }
    if (action === 'login' && req.method === 'POST') {
      try {
        const result = await startLogin()
        sendJson(res, 200, { ok: true, ...result })
      } catch (error) {
        sendJson(res, 200, { ok: false, error: String(error?.message ?? error) })
      }
      return
    }
    if (action === 'node' && req.method === 'GET') {
      const id = url.searchParams.get('id') || ''
      const snapshot = await getSnapshot(false)
      if (!snapshot.ok || cached === null || cached.full === undefined) {
        sendJson(res, 200, { ok: false, error: snapshot.error || 'no snapshot', auth: snapshot.auth })
        return
      }
      const node = cached.full.nodes.find((item) => item.id === id)
      if (node === undefined) {
        sendJson(res, 404, { ok: false, error: 'node not found' })
        return
      }
      sendJson(res, 200, { ok: true, node, fetchedAt: snapshot.fetchedAt })
      return
    }
    if (action === 'health' && req.method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        plugin: 'dsh-l1-monitor',
        refreshMs: config.refreshMs,
        timeoutMs: config.timeoutMs,
        baseUrl: config.baseUrl,
        app: config.app,
        campusAuthModule: config.campusAuthModule,
      })
      return
    }
    sendJson(res, 404, { ok: false, error: 'not found' })
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: ROUTE_PREFIX,
    auth: 'required',
    handler: (req, res) => {
      if (rejected(req, res)) return
      void handle(req, res).catch((error) => {
        log(`route failed: ${error?.message ?? error}`)
        try {
          sendJson(res, 500, { ok: false, error: 'internal error' })
        } catch {
          // The response may already be gone.
        }
      })
    },
  }), 'l1-monitor: http routes')

  // Keep the export referenced for tooling that inspects plugin ids.
  void PLUGIN_ID
}
