/**
 * dsh-l1-monitor — Host half.
 *
 * Reads the local mirror written by the background collector
 * (`<dataDir>/{snapshot,status,history.jsonl}`) and serves it on the
 * same-origin routes:
 *
 *   GET  /dsh-l1-monitor/state[?force=1]   compact snapshot for the panel/card
 *   GET  /dsh-l1-monitor/history?window=12h|24h|48h|7d   chart series
 *   GET  /dsh-l1-monitor/queue?phase=...    paged task queue (local snapshot)
 *   GET  /dsh-l1-monitor/node?id=...        node detail (local snapshot)
 *   GET  /dsh-l1-monitor/auth               current login state (local status)
 *   POST /dsh-l1-monitor/login              ask headless-chrome-server to sign in
 *   GET  /dsh-l1-monitor/health             config / collector status
 *
 * The Host never polls portalx for dashboard data. If the mirror is missing or
 * stale (for example cron is not installed), it runs the same collector once
 * under the shared file lock as a watchdog, mirroring dsh-inkstone-usage.
 */
import os from 'node:os'
import path from 'node:path'
import { createCollector, expandHome } from './lib/collect.mjs'
import { publicState } from './lib/snapshot.mjs'

export { buildSnapshot, compactNode, nodeShortName, publicState } from './lib/snapshot.mjs'

const ROUTE_PREFIX = '/dsh-l1-monitor'
const DEFAULT_BASE_URL = 'https://portalx.pjlab.org.cn/computility/gpu-dashboard'
const DEFAULT_CHROME_SERVER_MODULE = '~/.local/lib/headless-chrome-server/client.mjs'
const DEFAULT_APP = 'cluster'
const DEFAULT_REFRESH_MS = 10_000
const MIN_REFRESH_MS = 2_000
const MAX_REFRESH_MS = 120_000
const DEFAULT_TIMEOUT_MS = 25_000
const MIN_TIMEOUT_MS = 2_000
const MAX_TIMEOUT_MS = 60_000
const DEFAULT_WATCHDOG_MS = 150_000
const MIN_WATCHDOG_MS = 60_000
const MAX_WATCHDOG_MS = 600_000
const DEFAULT_HISTORY_DAYS = 14

export const inject = ['webServer']

function clampNumber(value, fallback, min, max) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.round(number)))
}

function normalizeBaseUrl(input) {
  const text = typeof input === 'string' ? input.trim() : ''
  if (text === '') return DEFAULT_BASE_URL
  return text.replace(/\/+$/, '')
}

export function resolveConfig(raw) {
  const input = raw !== null && typeof raw === 'object' ? raw : {}
  const dshHome = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  return {
    refreshMs: clampNumber(input.refreshMs, DEFAULT_REFRESH_MS, MIN_REFRESH_MS, MAX_REFRESH_MS),
    timeoutMs: clampNumber(input.timeoutMs, DEFAULT_TIMEOUT_MS, MIN_TIMEOUT_MS, MAX_TIMEOUT_MS),
    baseUrl: normalizeBaseUrl(input.baseUrl),
    app: typeof input.app === 'string' && input.app.trim() !== '' ? input.app.trim() : DEFAULT_APP,
    chromeServerModule: expandHome(input.chromeServerModule ?? DEFAULT_CHROME_SERVER_MODULE),
    dataDir: input.dataDir ? expandHome(String(input.dataDir)) : path.join(dshHome, 'l1-monitor'),
    historyRetentionDays: clampNumber(input.historyRetentionDays, DEFAULT_HISTORY_DAYS, 1, 60),
    watchdogMs: clampNumber(input.watchdogMs, DEFAULT_WATCHDOG_MS, MIN_WATCHDOG_MS, MAX_WATCHDOG_MS),
  }
}

/**
 * Host half factory.
 * @param {import('@deepseek-ai/dsh').Context} ctx
 * @param {unknown} rawConfig
 */
export function apply(ctx, rawConfig) {
  const config = resolveConfig(rawConfig)
  const collector = createCollector({
    dataDir: config.dataDir,
    chromeServerModule: config.chromeServerModule,
    app: config.app,
    baseUrl: config.baseUrl,
    timeoutMs: config.timeoutMs,
    historyRetentionDays: config.historyRetentionDays,
  })
  const log = (message) => {
    try {
      ctx.logger?.info?.(`l1-monitor: ${message}`)
    } catch {
      // Logging must never break the panel.
    }
  }

  let loginTask = null
  let loginStartedAt = null
  let fallbackTask = null

  function collectorMeta(status) {
    if (status === null || status === undefined) return null
    return {
      ok: status.ok === true,
      at: status.at ?? null,
      error: status.error || null,
      trigger: status.trigger || null,
      durationMs: status.durationMs ?? null,
    }
  }

  // Cron owns the clock. If the mirror goes stale anyway (cron missing or
  // broken), the Host collects once under the same lock, like dsh-inkstone-usage.
  async function maybeFallbackCollect() {
    if (loginTask !== null) return
    if (fallbackTask !== null) return fallbackTask
    const local = await collector.readLocal()
    const lastAttempt = Number(local.status?.at || 0)
    if (lastAttempt > 0 && Date.now() - lastAttempt < config.watchdogMs) return
    fallbackTask = (async () => {
      try {
        const result = await collector.collectOnce({ trigger: 'watchdog' })
        if (!result.ok && !result.skipped) log(`watchdog collection failed: ${result.error}`)
      } catch (error) {
        log(`watchdog collection failed: ${error?.message ?? error}`)
      } finally {
        fallbackTask = null
      }
    })()
    return fallbackTask
  }

  async function readLocalWithFallback() {
    await maybeFallbackCollect()
    return collector.readLocal()
  }

  async function getSnapshot() {
    if (loginTask !== null) {
      const local = await collector.readLocal()
      const auth = { ok: false, needLogin: true, why: '正在等待登录', pending: true }
      if (local.snapshot) {
        return {
          ok: true,
          ...publicState(local.snapshot),
          refreshMs: config.refreshMs,
          fetchedAt: Math.round(local.snapshotMtime || local.snapshot.fetchedAt || Date.now()),
          auth,
          warnings: local.snapshot.warnings || [],
          stale: true,
          error: '正在等待登录',
          loginInProgress: true,
          collector: collectorMeta(local.status),
        }
      }
      return {
        ok: false,
        error: '正在等待登录',
        auth,
        fetchedAt: Date.now(),
        refreshMs: config.refreshMs,
        loginInProgress: true,
        collector: collectorMeta(local.status),
      }
    }

    const local = await readLocalWithFallback()
    const status = local.status
    if (local.snapshot) {
      const full = local.snapshot
      const auth = status?.auth || full.auth || { ok: true, needLogin: false }
      const stale = status !== null && status.ok !== true
      return {
        ok: true,
        ...publicState(full),
        refreshMs: config.refreshMs,
        fetchedAt: Math.round(local.snapshotMtime || full.fetchedAt || Date.now()),
        auth,
        warnings: full.warnings || [],
        ...(stale ? { stale: true, error: status.error || '后台采集失败' } : {}),
        collector: collectorMeta(status),
      }
    }
    return {
      ok: false,
      error: status?.error || '尚未采集到本地监控记录',
      auth: status?.auth || { ok: false, needLogin: null, why: status?.error || '尚未采集' },
      fetchedAt: Date.now(),
      refreshMs: config.refreshMs,
      collector: collectorMeta(status),
    }
  }

  async function startLogin() {
    if (loginTask !== null) return { ok: true, started: false, running: true }
    const mod = await collector.loadChromeServerModule()
    if (typeof mod?.login !== 'function') throw new Error('headless-chrome-server 客户端不支持 login')
    loginStartedAt = Date.now()
    loginTask = (async () => {
      try {
        const result = await mod.login({ app: config.app, timeoutMs: 10 * 60 * 1000 })
        log(result?.ok ? 'login succeeded' : 'login failed or timed out')
        if (result?.ok === true) {
          const collected = await collector.collectOnce({ trigger: 'login' })
          if (!collected.ok && !collected.skipped) log(`post-login collection failed: ${collected.error}`)
        }
        return result
      } catch (error) {
        log(`login failed: ${error?.message ?? error}`)
        return { ok: false, error: String(error?.message ?? error) }
      } finally {
        loginTask = null
        loginStartedAt = null
      }
    })()
    return { ok: true, started: true, running: false }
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
      const snapshot = await getSnapshot()
      sendJson(res, 200, snapshot)
      return
    }

    if (action === 'history' && req.method === 'GET') {
      const window = url.searchParams.get('window') || '24h'
      const history = await collector.readHistory({ window })
      const local = await collector.readLocal()
      sendJson(res, 200, {
        ok: true,
        ...history,
        collector: collectorMeta(local.status),
        generatedAt: new Date().toISOString(),
      })
      return
    }

    if (action === 'auth' && req.method === 'GET') {
      if (loginTask !== null) {
        sendJson(res, 200, {
          ok: true,
          auth: { ok: false, needLogin: true, pending: true, why: '正在等待登录' },
          loginInProgress: true,
          loginStartedAt,
          app: config.app,
          chromeServerModule: config.chromeServerModule,
          dataDir: config.dataDir,
          fetchedAt: Date.now(),
        })
        return
      }
      await maybeFallbackCollect()
      const info = await collector.readAuth()
      sendJson(res, 200, {
        ok: true,
        ...info,
        loginInProgress: false,
        loginStartedAt: null,
        app: config.app,
        chromeServerModule: config.chromeServerModule,
        dataDir: config.dataDir,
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

    if (action === 'queue' && req.method === 'GET') {
      const local = await readLocalWithFallback()
      if (!local.snapshot) {
        sendJson(res, 200, {
          ok: false,
          error: local.status?.error || 'no local snapshot',
          auth: local.status?.auth || null,
        })
        return
      }
      const phaseParam = url.searchParams.get('phase')
      const phase = phaseParam === 'all' ? 'all' : phaseParam === 'running' ? 'running' : 'pending'
      const query = (url.searchParams.get('q') || '').trim().toLowerCase()
      const group = url.searchParams.get('group') || ''
      const pageSize = Math.min(100, Math.max(5, Number(url.searchParams.get('pageSize')) || 20))
      const fullWorkloads = Array.isArray(local.snapshot.queue?.workloads) ? local.snapshot.queue.workloads : []
      const all = phase === 'all'
        ? fullWorkloads.slice().sort((a, b) => (a.phase === 'running' ? 0 : 1) - (b.phase === 'running' ? 0 : 1))
        : fullWorkloads.filter((workload) => workload.phase === phase)
      const filtered = all.filter((workload) => {
        if (group !== '' && workload.groupId !== group) return false
        if (query === '') return true
        const hay = `${workload.name} ${workload.type} ${workload.quotaName} ${workload.project} ${workload.submitter} ${workload.reason} ${workload.groupId}`.toLowerCase()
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
        fetchedAt: local.status?.at ?? local.snapshot.fetchedAt ?? Date.now(),
        refreshMs: config.refreshMs,
      })
      return
    }

    if (action === 'node' && req.method === 'GET') {
      const id = url.searchParams.get('id') || ''
      const local = await readLocalWithFallback()
      if (!local.snapshot) {
        sendJson(res, 200, {
          ok: false,
          error: local.status?.error || 'no local snapshot',
          auth: local.status?.auth || null,
        })
        return
      }
      const nodes = Array.isArray(local.snapshot.nodes) ? local.snapshot.nodes : []
      const node = nodes.find((item) => item.id === id)
      if (node === undefined) {
        sendJson(res, 404, { ok: false, error: 'node not found' })
        return
      }
      sendJson(res, 200, { ok: true, node, fetchedAt: local.status?.at ?? local.snapshot.fetchedAt ?? Date.now() })
      return
    }

    if (action === 'health' && req.method === 'GET') {
      const local = await collector.readLocal()
      sendJson(res, 200, {
        ok: true,
        plugin: 'dsh-l1-monitor',
        refreshMs: config.refreshMs,
        timeoutMs: config.timeoutMs,
        baseUrl: config.baseUrl,
        app: config.app,
        chromeServerModule: config.chromeServerModule,
        dataDir: config.dataDir,
        watchdogMs: config.watchdogMs,
        collector: collectorMeta(local.status),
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
}
