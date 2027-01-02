import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { buildSnapshot, compactNode, nodeShortName, publicState, resolveConfig } from '../index.js'
import { createCollector, resolveCollectConfig } from '../lib/collect.mjs'

assert.equal(nodeShortName('gpu-l-lg-cmc-h-h200-0011.host.h.pjlab.org.cn'), 'l-lg · 0011')
assert.equal(nodeShortName('gpu-lg-cmc-h-h200-0802.host.h.pjlab.org.cn'), 'lg · 0802')
assert.equal(nodeShortName('other-node.host'), 'other-node')

const cfg = resolveConfig({ refreshMs: 999999, timeoutMs: 1, baseUrl: 'https://x.test/base/' })
assert.equal(cfg.refreshMs, 120000)
assert.equal(cfg.timeoutMs, 2000)
assert.equal(cfg.baseUrl, 'https://x.test/base')
assert.equal(cfg.app, 'cluster')
assert.ok(cfg.chromeServerModule.endsWith('/.local/lib/headless-chrome-server/client.mjs'))

const collectorCfg = resolveCollectConfig({})
assert.ok(collectorCfg.chromeServerModule.endsWith('/.local/lib/headless-chrome-server/client.mjs'))

const node = compactNode({
  id: 'gpu-l-lg-cmc-h-h200-0011.host.h.pjlab.org.cn',
  ready: true,
  allocatableGpu: 8,
  sourceRequestedGpu: 3,
  sourceFreeGpu: 5,
  requestedCpuMillicores: 120000,
  requestedMemoryBytes: 2 ** 40,
  visual: {
    cpuMillicoresCapacity: 186000,
    memoryBytesCapacity: 2 ** 41,
    slots: [
      { index: 0, state: 'used', workload: 'job-a', pod: 'job-a-0', namespace: 'ns', project: 'p', quotaName: 'q', recent: true },
      { index: 1, state: 'free', workload: '', pod: '', namespace: '', project: '', quotaName: '', recent: false },
    ],
    taints: [{ key: 'node.brainpp.cn/maintenance', value: 'true', effect: 'NoSchedule' }],
    ended: false,
  },
})
assert.equal(node.name, 'l-lg · 0011')
assert.equal(node.cpuReq, 120)
assert.equal(node.cpuCap, 186)
assert.equal(node.memReq, 1024)
assert.equal(node.memCap, 2048)
assert.equal(node.slots[0].st, 'used')
assert.equal(node.slots[0].r, 1)
assert.equal(node.slots[1].st, 'free')
assert.equal(node.taints.length, 1)
assert.equal(node.recent, true)

const snapshot = buildSnapshot({
  nodes: {
    poolId: 'pool-1',
    status: 'partial',
    generatedAt: '2026-12-31T05:53:30Z',
    allocatableGpu: 8,
    sourceRequestedGpu: 3,
    sourceFreeGpu: 5,
    items: [{
      id: 'gpu-l-lg-cmc-h-h200-0011.host.h.pjlab.org.cn',
      ready: true,
      allocatableGpu: 8,
      sourceRequestedGpu: 3,
      sourceFreeGpu: 5,
      requestedCpuMillicores: 120000,
      requestedMemoryBytes: 2 ** 40,
      visual: {
        cpuMillicoresCapacity: 186000,
        memoryBytesCapacity: 2 ** 41,
        slots: [
          { index: 0, state: 'used', workload: 'job-a', pod: 'job-a-0', namespace: 'ns-a', project: 'proj-a', quotaName: 'quota-a', recent: false },
          { index: 1, state: 'free', workload: '', pod: '', namespace: '', project: '', quotaName: '', recent: false },
        ],
        taints: [],
        ended: false,
      },
    }],
  },
  taskQueue: {
    status: 'partial',
    generatedAt: '2026-12-31T05:52:50Z',
    pressure: {
      queued: { cpuMilli: 2000, memoryBytes: 2 ** 30, gpu: 4 },
      free: { cpuMilli: 1000, memoryBytes: 2 ** 31, gpu: 5 },
      oneGpu: 4, twoGpu: 2, fourGpu: 1, eightGpu: 0,
    },
    workloads: [
      { workload: 'pending-a', phase: 'pending', groupId: 'g1', replicas: 1, totalGpu: 4, gpuPerReplica: 4, cpu: '16', memory: '64Gi', reason: 'Unschedulable', message: 'x'.repeat(600), waitTime: null },
      { workload: 'running-a', phase: 'running', groupId: 'g1', replicas: 2, totalGpu: 2, gpuPerReplica: null, nodes: ['n1'] },
    ],
    waits: [{ replicas: 2, gpu: 4, p50Seconds: 10, p90Seconds: 20, averageSeconds: 15, maxSeconds: 30 }],
  },
  queue: { status: 'partial', poolId: 'pool-1', counts: { pendingReplicas: 1 }, groups: [{ id: 'g1', name: 'group1', project: 'proj' }], quotaGeneratedAt: '2026-12-31T05:52:50Z' },
  quotaGroups: { items: [{ alias: 'g1', entity: { name: 'group1', poolType: 'L1' }, project: 'proj', centerName: 'center', gpuRequest: 2, parallelQuota: 8, budget: { amounts: { total: 100, used: 25, remaining: 75, usageRatio: 0.25 } }, runningWorkloads: 1, pendingWorkloads: 1 }] },
  events: { fetchedAt: '2026-12-31T05:54:08Z', items: [{ id: 'e1', eventType: 'scheduled', requestedGpu: 8, quotaName: 'q' }] },
  session: { name: 'Tester', role: 'center', userId: 'u1' },
  config: cfg,
})

assert.equal(snapshot.poolId, 'pool-1')
assert.equal(snapshot.user.name, 'Tester')
assert.equal(snapshot.summary.allocatableGpu, 8)
assert.equal(snapshot.summary.freeGpu, 5)
assert.equal(snapshot.summary.queuedGpu, 4)
assert.deepEqual(snapshot.summary.specs, [
  { size: 1, count: 4 }, { size: 2, count: 2 }, { size: 4, count: 1 }, { size: 8, count: 0 },
])
assert.equal(snapshot.summary.pendingWorkloads, 1)
assert.equal(snapshot.summary.runningWorkloads, 1)
assert.equal(snapshot.summary.waitingReplicas, 1)
assert.equal(snapshot.summary.pendingGroups, 1)
assert.equal(snapshot.queue.workloads[0].message.length, 500)
assert.equal(snapshot.queue.workloads[0].waitTime, null)
assert.equal(snapshot.queue.workloads[1].gpuPerReplica, null)
assert.equal(snapshot.queue.waits.length, 1)
assert.equal(snapshot.queue.events.length, 1)
assert.equal(snapshot.quotaGroups[0].budgetUsed, 25)
assert.equal(snapshot.quotaGroups[0].parallelQuota, 8)
assert.equal(snapshot.nodes[0].name, 'l-lg · 0011')

const pub = publicState(snapshot)
assert.deepEqual(pub.nodes[0].quotas, ['quota-a'])
assert.ok(pub.nodes[0].searchText.includes('job-a'))
assert.ok(pub.nodes[0].searchText.includes('ns-a'))
assert.deepEqual(pub.nodes[0].slots, [{ i: 0, st: 'used' }, { i: 1, st: 'free' }])
assert.equal(pub.queue.workloads, undefined)

// Lightweight mock headless-chrome-server client: exercises the collector's
// needLogin -> hasIamSession -> reauth -> retry path without any real browser.
const tempDir = await mkdtemp(path.join(tmpdir(), 'dsh-l1-monitor-test-'))
try {
  const mockPath = path.join(tempDir, 'mock-chrome-client.mjs')
  await writeFile(mockPath, [
    'export const state = { reauthCalls: 0, cookieCalls: 0, fetchCalls: 0, cookies: [], needLoginFetches: 0, lastReauthApp: null }',
    'export const client = {',
    '  async cookies() {',
    '    state.cookieCalls += 1',
    '    return state.cookies',
    '  },',
    '  async reauth({ app }) {',
    '    state.reauthCalls += 1',
    '    state.lastReauthApp = app',
    '    return { attempted: true, ok: true }',
    '  },',
    '  async fetchJson(url) {',
    '    state.fetchCalls += 1',
    '    if (state.needLoginFetches > 0) {',
    '      state.needLoginFetches -= 1',
    "      return { ok: false, needLogin: true, why: '集群平台登录已失效' }",
    '    }',
    '    const pathname = new URL(url).pathname',
    "    const data = pathname.endsWith('/nodes')",
    "      ? { poolId: 'pool-1', status: 'ok', allocatableGpu: 8, sourceRequestedGpu: 3, sourceFreeGpu: 5, items: [] }",
    "      : pathname.endsWith('/task-queue')",
    "        ? { status: 'ok', pressure: { queued: { gpu: 2 }, oneGpu: 4, twoGpu: 2, fourGpu: 1, eightGpu: 0 }, workloads: [], waits: [] }",
    "        : pathname.endsWith('/queue')",
    "          ? { status: 'ok', poolId: 'pool-1', counts: {}, groups: [] }",
    "          : pathname.endsWith('/quota-groups')",
    '            ? { items: [] }',
    "            : pathname.endsWith('/events')",
    '              ? { items: [] }',
    "              : { name: 'Tester', role: 'center', userId: 'u1' }",
    "    return { ok: true, status: 200, json: { code: 'OK', data }, text: '' }",
    '  },',
    '}',
    '',
  ].join('\n'))
  const mock = await import(pathToFileURL(mockPath).href)
  const dataDir = path.join(tempDir, 'data')
  const makeCollector = () => createCollector({
    dataDir,
    chromeServerModule: mockPath,
    app: 'cluster',
    baseUrl: 'https://portalx.test.example/computility/gpu-dashboard',
  })

  // IAM session present: needLogin triggers one reauth and a successful retry.
  mock.state.cookies = [{ name: 'usk', domain: '.iam.pjlab.org.cn' }]
  mock.state.needLoginFetches = 1
  mock.state.reauthCalls = 0
  mock.state.fetchCalls = 0
  const withIam = await makeCollector().collectOnce({ trigger: 'test' })
  assert.equal(withIam.ok, true)
  assert.equal(mock.state.reauthCalls, 1)
  assert.equal(mock.state.lastReauthApp, 'cluster')
  assert.equal(mock.state.fetchCalls, 7)
  const statusWithIam = JSON.parse(await readFile(path.join(dataDir, 'status.json'), 'utf8'))
  assert.equal(statusWithIam.ok, true)
  assert.equal(statusWithIam.reauth, true)
  assert.equal(statusWithIam.auth.needLogin, false)

  // No IAM session: do not reauth, surface the needLogin failure.
  mock.state.cookies = []
  mock.state.needLoginFetches = 1
  mock.state.reauthCalls = 0
  mock.state.fetchCalls = 0
  const withoutIam = await makeCollector().collectOnce({ trigger: 'test' })
  assert.equal(withoutIam.ok, false)
  assert.equal(withoutIam.auth.needLogin, true)
  assert.equal(mock.state.reauthCalls, 0)
  assert.equal(mock.state.fetchCalls, 1)
} finally {
  await rm(tempDir, { recursive: true, force: true })
}

console.log('host tests passed')
