/**
 * Background collector and local store for dsh-l1-monitor.
 *
 * Follows the dsh-inkstone-usage architecture: one system-cron writer keeps a
 * local mirror, and every Host/UI read comes from that mirror instead of
 * touching portalx. Files under `dataDir` (default <DSH_HOME>/l1-monitor):
 *
 *   snapshot.json   last successful full snapshot (nodes, quota groups, queue, ...)
 *   status.json     last attempt: ok/error/auth, timings, compact summary
 *   history.jsonl   append-only samples: node free GPUs, 4 specs, quota groups
 *   collect.lock    single-writer lock shared by cron, the Host watchdog, and login
 *
 * The portalx APIs are reached through the machine-local `campus-auth` module
 * (dedicated Chrome profile + CDP page-context fetch); no credentials are read
 * or written here.
 */
import { appendFile, mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { buildSnapshot } from './snapshot.mjs'

export const DEFAULT_BASE_URL = 'https://portalx.pjlab.org.cn/computility/gpu-dashboard'
export const DEFAULT_AUTH_MODULE = '~/.local/lib/campus-auth/index.mjs'
export const DEFAULT_APP = 'cluster'
const DEFAULT_TIMEOUT_MS = 25_000
const MIN_TIMEOUT_MS = 2_000
const MAX_TIMEOUT_MS = 60_000
const DEFAULT_HISTORY_DAYS = 14
const MIN_HISTORY_DAYS = 1
const MAX_HISTORY_DAYS = 60
const MAX_HISTORY_BYTES = 8 * 1024 * 1024
const LOCK_TTL_MS = 180_000
const MAX_CHART_POINTS = 360

export const HISTORY_WINDOWS = {
  '12h': 12 * 3600 * 1000,
  '24h': 24 * 3600 * 1000,
  '48h': 48 * 3600 * 1000,
  '7d': 7 * 24 * 3600 * 1000,
}

export function expandHome(input) {
  const text = typeof input === 'string' ? input.trim() : ''
  if (text === '') return text
  if (text === '~') return homedir()
  if (text.startsWith('~/')) return path.join(homedir(), text.slice(2))
  return text
}

function clampNumber(value, fallback, min, max) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.round(number)))
}

function defaultDataDir() {
  const dshHome = process.env.DSH_HOME || path.join(homedir(), '.dsh')
  return path.join(dshHome, 'l1-monitor')
}

export function resolveCollectConfig(raw) {
  const input = raw !== null && typeof raw === 'object' ? raw : {}
  return {
    dataDir: input.dataDir
      ? expandHome(String(input.dataDir))
      : defaultDataDir(),
    campusAuthModule: input.campusAuthModule
      ? expandHome(String(input.campusAuthModule))
      : expandHome(DEFAULT_AUTH_MODULE),
    app: typeof input.app === 'string' && input.app.trim() !== '' ? input.app.trim() : DEFAULT_APP,
    baseUrl: typeof input.baseUrl === 'string' && input.baseUrl.trim() !== ''
      ? input.baseUrl.trim().replace(/\/+$/, '')
      : DEFAULT_BASE_URL,
    timeoutMs: clampNumber(input.timeoutMs, DEFAULT_TIMEOUT_MS, MIN_TIMEOUT_MS, MAX_TIMEOUT_MS),
    historyRetentionDays: clampNumber(input.historyRetentionDays, DEFAULT_HISTORY_DAYS, MIN_HISTORY_DAYS, MAX_HISTORY_DAYS),
  }
}

const authModules = new Map()

export async function loadAuthModule(modulePath) {
  const abs = expandHome(modulePath)
  if (!authModules.has(abs)) {
    const promise = import(pathToFileURL(abs).href).catch((error) => {
      authModules.delete(abs)
      throw new Error(`无法加载 campus-auth 模块（${abs}）：${error?.message ?? error}`)
    })
    authModules.set(abs, promise)
  }
  return authModules.get(abs)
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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function hasIamSession(mod) {
  if (typeof mod?.cookieSummary !== 'function') return false
  try {
    const cookies = await mod.cookieSummary()
    return (Array.isArray(cookies) ? cookies : []).some(
      (cookie) => cookie?.name === 'usk' && /(^|\.)iam\.pjlab\.org\.cn$/.test(String(cookie?.domain || '')),
    )
  } catch {
    return false
  }
}

/**
 * 看板 cookie 过期时，尝试走一次资源管理服务台的 IAM SSO（/computility/auth/start?channel=iam）。
 * 如果浏览器里还保留着 IAM 会话（usk session cookie），IAM 会静默签回新的 access_token，
 * 不需要人工扫码；没有 IAM 会话时会停到 IAM 登录页，这里返回 ok:false 并关闭这个临时页。
 */
async function attemptSilentReauth(config, mod) {
  const origin = new URL(config.baseUrl).origin
  const startUrl = `${origin}/computility/auth/start?channel=iam`
  const cdp = await mod.connect()
  try {
    const page = await mod.ensurePage(cdp, config.baseUrl)
    await cdp.send('Page.enable', {}, page.sessionId)
    await cdp.send('Page.navigate', { url: startUrl }, page.sessionId)
    let href = ''
    let onForeign = 0
    for (let i = 0; i < 40; i += 1) {
      await sleep(500)
      try {
        href = (await mod.evaluate(cdp, page.sessionId, 'location.href')) || ''
      } catch {
        continue
      }
      if (href.startsWith(origin) && !href.includes('/computility/auth/')) {
        await sleep(500)
        return { attempted: true, ok: true, href }
      }
      if (href.startsWith('https://') && !href.startsWith(origin)) {
        onForeign += 1
        if (onForeign >= 6) break
      }
    }
    try { await cdp.send('Target.closeTarget', { targetId: page.targetId }) } catch {}
    return { attempted: true, ok: false, href }
  } finally {
    cdp.close()
  }
}

async function fetchLive(config, mod) {
  const urls = makeUrls(config.baseUrl)

  async function fetchJson(url, label) {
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

  const nodes = await fetchJson(urls.nodes, '节点')
  const taskQueue = await fetchJson(urls.taskQueue, '任务队列')
  const warnings = []
  async function optional(url, label) {
    try {
      return await fetchJson(url, label)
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
  const snapshot = buildSnapshot({ nodes, taskQueue, queue, quotaGroups, events, session, config: { refreshMs: 0 } })
  snapshot.auth = { ok: true, needLogin: false }
  snapshot.warnings = warnings
  return snapshot
}

function historySample(full, at) {
  const summary = full.summary || {}
  const specs = {}
  for (const spec of Array.isArray(summary.specs) ? summary.specs : []) {
    specs[String(spec.size)] = spec.count
  }
  return {
    t: at,
    free: summary.freeGpu ?? null,
    specs,
    quota: (Array.isArray(full.quotaGroups) ? full.quotaGroups : []).map((group) => ({
      id: group.id,
      name: group.name,
      project: group.project,
      gpuRequest: group.gpuRequest,
      parallelQuota: group.parallelQuota,
      running: group.running,
      pending: group.pending,
    })),
  }
}

function normalizeSample(value) {
  const rawSpecs = value?.specs !== null && typeof value?.specs === 'object' ? value.specs : {}
  const spec = (size) => {
    const number = Number(rawSpecs[String(size)])
    return Number.isFinite(number) ? number : null
  }
  return {
    t: Number(value.t),
    free: Number.isFinite(Number(value.free)) ? Number(value.free) : null,
    specs: { 1: spec(1), 2: spec(2), 4: spec(4), 8: spec(8) },
    quota: Array.isArray(value.quota) ? value.quota : [],
  }
}

function downsample(samples, maxPoints) {
  if (samples.length <= maxPoints) return samples
  const bucket = Math.ceil(samples.length / maxPoints)
  const out = []
  for (let index = 0; index < samples.length; index += bucket) {
    out.push(samples[Math.min(samples.length - 1, index + bucket - 1)])
  }
  return out
}

async function writeAtomic(file, text) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  await writeFile(tmp, text)
  await rename(tmp, file)
}

async function acquireLock(file, ttlMs) {
  await mkdir(path.dirname(file), { recursive: true })
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const handle = await open(file, 'wx')
      await handle.writeFile(JSON.stringify({ pid: process.pid, at: Date.now() }))
      await handle.close()
      return async () => { await rm(file, { force: true }).catch(() => {}) }
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      const info = await stat(file).catch(() => null)
      if (info && Date.now() - info.mtimeMs > ttlMs) {
        await rm(file, { force: true }).catch(() => {})
        continue
      }
      return null
    }
  }
  return null
}

/**
 * One collector bound to a data directory. The Host and the CLI each create
 * their own instance; file mtimes make external writes visible to every reader.
 */
export function createCollector(rawConfig) {
  const config = resolveCollectConfig(rawConfig)
  const paths = {
    snapshot: path.join(config.dataDir, 'snapshot.json'),
    status: path.join(config.dataDir, 'status.json'),
    history: path.join(config.dataDir, 'history.jsonl'),
    lock: path.join(config.dataDir, 'collect.lock'),
  }
  let localCache = { snapshotMtime: -1, statusMtime: -1, snapshot: null, status: null }
  let historyCache = { mtime: -1, samples: null }

  async function readLocal() {
    const [snapshotInfo, statusInfo] = await Promise.all([
      stat(paths.snapshot).catch(() => null),
      stat(paths.status).catch(() => null),
    ])
    if (snapshotInfo === null) {
      localCache.snapshot = null
      localCache.snapshotMtime = -1
    } else if (snapshotInfo.mtimeMs !== localCache.snapshotMtime) {
      try {
        localCache.snapshot = JSON.parse(await readFile(paths.snapshot, 'utf8'))
        localCache.snapshotMtime = snapshotInfo.mtimeMs
      } catch {
        localCache.snapshot = null
      }
    }
    if (statusInfo === null) {
      localCache.status = null
      localCache.statusMtime = -1
    } else if (statusInfo.mtimeMs !== localCache.statusMtime) {
      try {
        localCache.status = JSON.parse(await readFile(paths.status, 'utf8'))
        localCache.statusMtime = statusInfo.mtimeMs
      } catch {
        localCache.status = null
      }
    }
    return {
      snapshot: localCache.snapshot,
      status: localCache.status,
      snapshotMtime: snapshotInfo?.mtimeMs ?? null,
      statusMtime: statusInfo?.mtimeMs ?? null,
    }
  }

  async function readAuth() {
    const local = await readLocal()
    const auth = local.status?.auth ?? local.snapshot?.auth ?? null
    return {
      auth: auth ?? { ok: false, needLogin: null, why: '尚未采集', pending: false },
      collectorAt: local.status?.at ?? null,
      collectorOk: local.status?.ok ?? null,
      collectorError: local.status?.error ?? null,
    }
  }

  async function readHistory({ window = '24h' } = {}) {
    const windowKey = Object.prototype.hasOwnProperty.call(HISTORY_WINDOWS, window) ? window : '24h'
    const windowMs = HISTORY_WINDOWS[windowKey]
    const info = await stat(paths.history).catch(() => null)
    if (info === null) {
      historyCache = { mtime: -1, samples: [] }
    } else if (info.mtimeMs !== historyCache.mtime) {
      let raw = ''
      try { raw = await readFile(paths.history, 'utf8') } catch { raw = '' }
      const samples = []
      for (const line of raw.split('\n')) {
        const text = line.trim()
        if (text === '') continue
        try {
          const parsed = JSON.parse(text)
          if (parsed !== null && typeof parsed === 'object' && Number.isFinite(Number(parsed.t))) {
            samples.push(normalizeSample(parsed))
          }
        } catch {
          // Skip one malformed line rather than failing the whole history.
        }
      }
      samples.sort((left, right) => left.t - right.t)
      historyCache = { mtime: info.mtimeMs, samples }
    }
    const now = Date.now()
    const from = now - windowMs
    const all = historyCache.samples || []
    const filtered = all.filter((sample) => sample.t >= from)
    const sampled = downsample(filtered, MAX_CHART_POINTS)
    return {
      window: windowKey,
      windowMs,
      from,
      to: now,
      total: filtered.length,
      points: sampled.map((sample) => ({ t: sample.t, free: sample.free, specs: sample.specs })),
    }
  }

  async function maybePruneHistory() {
    const info = await stat(paths.history).catch(() => null)
    if (!info || info.size < MAX_HISTORY_BYTES) return
    let raw = ''
    try { raw = await readFile(paths.history, 'utf8') } catch { return }
    const cutoff = Date.now() - config.historyRetentionDays * 86400 * 1000
    const kept = []
    for (const line of raw.split('\n')) {
      const text = line.trim()
      if (text === '') continue
      try {
        const parsed = JSON.parse(text)
        if (Number(parsed?.t) >= cutoff) kept.push(text)
      } catch {}
    }
    await writeAtomic(paths.history, kept.join('\n') + (kept.length > 0 ? '\n' : ''))
    historyCache = { mtime: -1, samples: null }
  }

  async function collectOnce({ trigger = 'cron' } = {}) {
    await mkdir(config.dataDir, { recursive: true })
    const release = await acquireLock(paths.lock, LOCK_TTL_MS)
    if (release === null) return { ok: false, skipped: true, error: '另一个采集进程正在运行' }
    const startedAt = Date.now()
    try {
      const mod = await loadAuthModule(config.campusAuthModule)
      let full
      let reauthUsed = false
      try {
        full = await fetchLive(config, mod)
      } catch (error) {
        if (error?.auth?.needLogin === true && (await hasIamSession(mod))) {
          const reauth = await attemptSilentReauth(config, mod).catch((e) => ({ attempted: true, ok: false, error: String(e?.message ?? e) }))
          if (reauth.ok) {
            reauthUsed = true
            full = await fetchLive(config, mod)
          } else {
            throw error
          }
        } else {
          throw error
        }
      }
      const at = Date.now()
      const snapshot = {
        ...full,
        ok: true,
        fetchedAt: at,
        collectedAt: new Date(at).toISOString(),
        trigger,
      }
      await writeAtomic(paths.snapshot, JSON.stringify(snapshot))
      const sample = historySample(snapshot, at)
      await appendFile(paths.history, JSON.stringify(sample) + '\n')
      await maybePruneHistory()
      const status = {
        ok: true,
        at,
        durationMs: at - startedAt,
        trigger,
        error: null,
        auth: { ok: true, needLogin: false },
        ...(reauthUsed ? { reauth: true } : {}),
        warnings: snapshot.warnings || [],
        summary: {
          freeGpu: snapshot.summary?.freeGpu ?? null,
          specs: (snapshot.summary?.specs || []).map((spec) => ({ size: spec.size, count: spec.count })),
          quotaGroups: (snapshot.quotaGroups || []).map((group) => ({
            id: group.id,
            name: group.name,
            gpuRequest: group.gpuRequest,
            parallelQuota: group.parallelQuota,
            running: group.running,
            pending: group.pending,
          })),
        },
      }
      await writeAtomic(paths.status, JSON.stringify(status))
      localCache = { snapshotMtime: -1, statusMtime: -1, snapshot: null, status: null }
      historyCache = { mtime: -1, samples: null }
      return { ok: true, at, durationMs: status.durationMs, sample }
    } catch (error) {
      const at = Date.now()
      const auth = error?.auth ?? { ok: false, needLogin: null, why: String(error?.message ?? error) }
      const status = {
        ok: false,
        at,
        durationMs: at - startedAt,
        trigger,
        error: String(error?.message ?? error),
        auth,
        warnings: [],
      }
      try {
        await mkdir(config.dataDir, { recursive: true })
        await writeAtomic(paths.status, JSON.stringify(status))
      } catch {}
      localCache = { snapshotMtime: -1, statusMtime: -1, snapshot: null, status: null }
      return { ok: false, at, durationMs: status.durationMs, error: status.error, auth }
    } finally {
      await release()
    }
  }

  return {
    config,
    paths,
    collectOnce,
    readLocal,
    readAuth,
    readHistory,
    loadAuthModule: () => loadAuthModule(config.campusAuthModule),
  }
}
