#!/usr/bin/env node
/**
 * One-shot collector for dsh-l1-monitor — the entry system cron calls.
 *
 *   node bin/collect.mjs [--quiet] [--json]
 *   node bin/collect.mjs --data-dir <dir> --chrome-server-module <path> --app cluster
 *
 * Fetches the portalx L1 dashboard through the machine-local
 * `headless-chrome-server` client (background browser service) and writes the
 * local mirror under <dataDir> (default
 * <DSH_HOME>/l1-monitor):
 *
 *   snapshot.json   last successful full snapshot (read by the plugin Host)
 *   status.json     last attempt outcome / auth state
 *   history.jsonl   append-only samples of free GPUs, 4 specs and quota groups
 *
 * Exit codes: 0 collected (or skipped because another collector holds the
 * lock), 1 collection failed.
 */
import { createCollector } from '../lib/collect.mjs'

function parseArgs(argv) {
  const out = {}
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (!token.startsWith('--')) continue
    const key = token.slice(2)
    if (key === 'quiet' || key === 'json') {
      out[key] = true
      continue
    }
    const value = argv[index + 1]
    if (value === undefined || value.startsWith('--')) continue
    out[key] = value
    index += 1
  }
  return out
}

const args = parseArgs(process.argv.slice(2))
const collector = createCollector({
  dataDir: args['data-dir'],
  chromeServerModule: args['chrome-server-module'],
  app: args.app,
  baseUrl: args['base-url'],
  timeoutMs: args['timeout-ms'],
  historyRetentionDays: args['history-retention-days'],
})

const result = await collector.collectOnce({ trigger: args.trigger || 'cron' })

if (args.json === true) {
  process.stdout.write(JSON.stringify(result, null, 2) + '\n')
} else if (args.quiet !== true || !result.ok) {
  const stamp = new Date(result.at || Date.now()).toISOString()
  if (result.skipped === true) {
    console.log(`[${stamp}] skipped: ${result.error}`)
  } else if (result.ok === true) {
    const specs = result.sample?.specs || {}
    const quotas = result.sample?.quota || []
    console.log(`[${stamp}] ok free=${result.sample?.free ?? '—'} specs=${JSON.stringify(specs)} quotas=${quotas.length} (${result.durationMs}ms)`)
  } else {
    console.error(`[${stamp}] failed: ${result.error}`)
  }
}

process.exit(result.ok === true || result.skipped === true ? 0 : 1)
