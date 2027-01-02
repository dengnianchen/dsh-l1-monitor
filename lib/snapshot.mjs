/**
 * Pure snapshot transforms shared by the Host half and the background collector.
 * No I/O, no Host dependencies: the same code turns portalx API payloads into the
 * compact snapshot served to the browser and the compact history samples.
 */

const MAX_MESSAGE_CHARS = 500
function num(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function optionalNum(value) {
  if (value === null || value === undefined || value === '') return null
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
    gpuPerReplica: optionalNum(workload?.gpuPerReplica),
    totalGpu: numOr(workload?.totalGpu, 0),
    cpu: text(workload?.cpu),
    memory: text(workload?.memory),
    since: workload?.since ?? null,
    reason: text(workload?.reason),
    message: text(workload?.message).slice(0, MAX_MESSAGE_CHARS),
    submitter: text(workload?.submitter),
    waitTime: optionalNum(workload?.waitTime),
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

