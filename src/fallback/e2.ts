// Local replica of E2's HTTP API (the Go worker-pool engine).
//
// Two workloads, chosen when a round starts:
// - linked: the local E1 replica has the matching round in PROCESSING, so
//   the replica processes those students in strict rank order through E1's
//   processStudent rules, exactly as live E2 does against live E1.
// - synthetic: E2's own fake mode (E2_MODE=fake): 250 students S00001…S00250,
//   three shuffled preferences each, pools CS 80, EE 80, ME 80, CE 60.
//
// Behaviour copied from E2: rounds 1–3 only, one round at a time, round n
// needs round n-1 COMPLETED, a cancelled or failed round resumes where it
// stopped, results are an always-present array, the failure registry keeps
// jobs whose retries ran out.
import type { MockRequest, RawResponse } from '../api/transport'
import type { E2FailedJob, E2Result, E2RoundStatus, E2State } from '../api/types'
import { config } from '../config'
import { engineStore } from '../api/engines'
import { getDb } from './db'
import { pendingStudents, processStudent } from './e1'

const KEY = 'counseldesk.fallback.e2.v2'
const QUEUE_CAPACITY = 64
const WORKERS = 8
const TICK_MS = 110
const COMMITS_PER_TICK = 8

type Workload = 'linked' | 'synthetic'

interface RoundRun {
  status: E2RoundStatus
  workload: Workload
  e1RoundId?: string
  results: E2Result[]
  /** Remaining job ids in commit (rank) order. */
  queue: string[]
}

interface FakeStore {
  capacity: Record<string, number>
  free: Record<string, number>
  prefs: Record<string, string[]>
  holdings: Record<string, string>
}

interface State {
  rounds: Record<number, RoundRun>
  failures: E2FailedJob[]
  fake: FakeStore
}

// Deterministic PRNG so the synthetic workload is the same every time.
function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function freshFake(): FakeStore {
  const capacity = { CS: 80, EE: 80, ME: 80, CE: 60 }
  const pools = Object.keys(capacity).sort()
  const rand = mulberry32(42)
  const prefs: Record<string, string[]> = {}
  for (let i = 1; i <= 250; i++) {
    const shuffled = [...pools]
    for (let j = shuffled.length - 1; j > 0; j--) {
      const k = Math.floor(rand() * (j + 1))
      ;[shuffled[j], shuffled[k]] = [shuffled[k], shuffled[j]]
    }
    prefs[`S${String(i).padStart(5, '0')}`] = shuffled.slice(0, 3)
  }
  return { capacity, free: { ...capacity }, prefs, holdings: {} }
}

function fresh(): State {
  return { rounds: {}, failures: [], fake: freshFake() }
}

let state: State = (() => {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as State) : fresh()
  } catch {
    return fresh()
  }
})()

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* keep running in memory */
  }
}

export function resetE2() {
  timers.forEach((t) => clearInterval(t))
  timers.clear()
  state = fresh()
  save()
}

const notStarted = (round: number): E2RoundStatus => ({ round, state: 'NOT_STARTED', total: 0, processed: 0, allotted: 0, unallocated: 0, failed: 0, queueDepth: 0 })

export function workloadOf(round: number): { workload: Workload; e1RoundId?: string } | null {
  const run = state.rounds[round]
  return run ? { workload: run.workload, e1RoundId: run.e1RoundId } : null
}

// ---------- the runner ----------

const timers = new Map<number, ReturnType<typeof setInterval>>()

function finish(run: RoundRun, final: E2State, error?: string) {
  run.status = { ...run.status, state: final, queueDepth: 0, ...(error ? { error } : {}) }
  const timer = timers.get(run.status.round)
  if (timer) clearInterval(timer)
  timers.delete(run.status.round)
  save()
}

function processFake(studentId: string): E2Result {
  const fake = state.fake
  const held = fake.holdings[studentId]
  if (held) return { studentId, outcome: 'ALLOTTED', poolId: held }
  for (const pool of fake.prefs[studentId] ?? []) {
    if ((fake.free[pool] ?? 0) > 0) {
      fake.free[pool] -= 1
      fake.holdings[studentId] = pool
      return { studentId, outcome: 'ALLOTTED', poolId: pool }
    }
  }
  return { studentId, outcome: 'UNALLOCATED' }
}

async function tick(round: number) {
  const run = state.rounds[round]
  if (!run || run.status.state !== 'RUNNING') return
  if (busy.has(round)) return
  busy.add(round)
  try {
    for (let i = 0; i < COMMITS_PER_TICK && run.queue.length; i++) {
      const studentId = run.queue[0]
      let result: E2Result
      if (run.workload === 'linked') {
        let attempts = 0
        for (;;) {
          attempts++
          try {
            const res = await processStudent(run.e1RoundId!, studentId, `e2-${studentId}:${round}`)
            result = { studentId, outcome: res.outcome, ...(res.allocation ? { poolId: await poolOf(res.allocation) } : {}) }
            break
          } catch (error) {
            const code = (error as { code?: string }).code ?? 'TRANSIENT_FAILURE'
            if (code === 'RANK_ORDER_REQUIRED' && attempts < 3) continue
            if (attempts >= 3 || code !== 'TRANSIENT_FAILURE') {
              state.failures.push({ studentId, round, attempts, error: `${code}: ${(error as Error).message}` })
              result = { studentId, outcome: 'FAILED' }
              break
            }
          }
        }
      } else {
        result = processFake(studentId)
      }
      if (run.status.state !== 'RUNNING') return
      run.queue.shift()
      run.results.push(result)
      const s = run.status
      run.status = {
        ...s,
        processed: s.processed + 1,
        allotted: s.allotted + (result.outcome === 'ALLOTTED' ? 1 : 0),
        unallocated: s.unallocated + (result.outcome === 'UNALLOCATED' ? 1 : 0),
        failed: s.failed + (result.outcome === 'FAILED' ? 1 : 0),
        queueDepth: Math.max(0, Math.min(QUEUE_CAPACITY, run.queue.length - WORKERS)),
      }
    }
    if (!run.queue.length) finish(run, run.status.failed > 0 ? 'FAILED' : 'COMPLETED', run.status.failed > 0 ? `${run.status.failed} job(s) failed after retries` : undefined)
    else save()
  } finally {
    busy.delete(round)
  }
}
const busy = new Set<number>()

async function poolOf(allocationId: string) {
  const db = await getDb()
  return db.allocations.find((a) => a._id === allocationId)?.seatMatrix
}

function run(round: number) {
  clearInterval(timers.get(round))
  timers.set(round, setInterval(() => void tick(round), TICK_MS))
}

// Resume rounds that were running when the page was last closed. A linked
// run re-reads its queue from E1, which is the record of who is done.
for (const r of Object.values(state.rounds)) {
  if (r.status.state !== 'RUNNING') continue
  if (r.workload === 'linked' && r.e1RoundId) {
    void pendingStudents(r.e1RoundId)
      .then((pending) => {
        const open = new Set(pending.map((p) => p._id))
        r.queue = pending.map((p) => p._id)
        r.results = r.results.filter((x) => x.outcome !== 'FAILED' && !open.has(x.studentId))
        r.status = {
          ...r.status, total: r.results.length + r.queue.length, processed: r.results.length, failed: 0,
          allotted: r.results.filter((x) => x.outcome === 'ALLOTTED').length, unallocated: r.results.filter((x) => x.outcome === 'UNALLOCATED').length,
        }
        run(r.status.round)
      })
      .catch(() => finish(r, 'FAILED', 'Could not resume: E1 round is not processing'))
  } else run(r.status.round)
}

// ---------- HTTP surface ----------

class E2Error extends Error {
  readonly code: string
  readonly status: number
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

function parseRound(text: string) {
  const n = Number(text)
  if (!Number.isInteger(n) || !/^-?\d+$/.test(text)) throw new E2Error(400, 'INVALID_ROUND', 'round must be an integer')
  return n
}
function requireValid(n: number) {
  if (n < 1 || n > 3) throw new E2Error(400, 'INVALID_ROUND', 'round must be 1, 2 or 3')
}

async function start(n: number) {
  requireValid(n)
  if (Object.values(state.rounds).some((r) => r.status.state === 'RUNNING')) throw new E2Error(409, 'ROUND_BUSY', 'another round is running')
  if (n > 1 && state.rounds[n - 1]?.status.state !== 'COMPLETED') throw new E2Error(409, 'ROUND_ORDER', `round ${n - 1} has not completed`)
  const existing = state.rounds[n]
  if (existing?.status.state === 'COMPLETED') throw new E2Error(409, 'ROUND_DONE', `round ${n} already completed`)

  if (existing && (existing.status.state === 'CANCELLED' || existing.status.state === 'FAILED')) {
    // Resume: retry failed jobs, keep committed ones.
    if (existing.workload === 'linked') {
      const pending = await pendingStudents(existing.e1RoundId!).catch(() => [])
      existing.queue = pending.map((p) => p._id)
      existing.results = existing.results.filter((r) => r.outcome !== 'FAILED')
    }
    state.failures = state.failures.filter((f) => f.round !== n)
    const done = existing.results
    existing.status = {
      round: n, state: 'RUNNING', total: done.length + existing.queue.length, processed: done.length,
      allotted: done.filter((r) => r.outcome === 'ALLOTTED').length, unallocated: done.filter((r) => r.outcome === 'UNALLOCATED').length,
      failed: 0, queueDepth: Math.min(QUEUE_CAPACITY, existing.queue.length),
    }
    save()
    run(n)
    return existing.status
  }

  // Link to the local E1 replica when it is the E1 in use and has this round PROCESSING.
  let workload: Workload = 'synthetic'
  let e1RoundId: string | undefined
  let queue: string[]
  const e1Local = engineStore.get().demoMode || engineStore.get().engines.e1.mode === 'fallback'
  const db = e1Local ? await getDb() : null
  const e1Round = db?.rounds.find((r) => r.academicYear === config.academicYear && r.roundNumber === n && r.status === 'PROCESSING')
  if (e1Round) {
    workload = 'linked'
    e1RoundId = e1Round._id
    queue = (await pendingStudents(e1Round._id)).map((p) => p._id)
  } else {
    queue = Object.keys(state.fake.prefs).sort()
  }
  const status: E2RoundStatus = { round: n, state: 'RUNNING', total: queue.length, processed: 0, allotted: 0, unallocated: 0, failed: 0, queueDepth: Math.min(QUEUE_CAPACITY, queue.length) }
  state.rounds[n] = { status, workload, e1RoundId, results: [], queue }
  save()
  run(n)
  return status
}

// ---------- the automatic season ----------

/** Start (or resume) a round on the local E2, as the season scheduler does. */
export function startLocalRound(n: number) {
  return start(n)
}

/** The local E2's view of a round, and which E1 round it is linked to. */
export function localRound(n: number): { status: E2RoundStatus; e1RoundId?: string } {
  const run = state.rounds[n]
  return { status: run?.status ?? notStarted(n), e1RoundId: run?.e1RoundId }
}

/** Committed results of a local run, in commit (rank) order. */
export function localResults(n: number): E2Result[] {
  return state.rounds[n]?.results ?? []
}

function requireStarted(n: number) {
  const r = state.rounds[n]
  if (!r) throw new E2Error(404, 'ROUND_NOT_STARTED', 'round has not been started')
  return r
}

async function release(body: unknown) {
  const b = (body ?? {}) as { studentId?: string; round?: number; poolId?: string }
  if (!b.studentId || !(Number(b.round) > 0) || !b.poolId) throw new E2Error(400, 'INVALID_REQUEST', 'studentId, round, and poolId are required')
  const fake = state.fake
  if (fake.holdings[b.studentId] === b.poolId) {
    delete fake.holdings[b.studentId]
    fake.free[b.poolId] = Math.min(fake.capacity[b.poolId], (fake.free[b.poolId] ?? 0) + 1)
    save()
  }
  return { released: true }
}

async function upgrade(body: unknown) {
  const b = (body ?? {}) as { studentId?: string; round?: number; oldPool?: string; newPool?: string }
  if (!b.studentId || !(Number(b.round) > 0) || !b.oldPool || !b.newPool) throw new E2Error(400, 'INVALID_REQUEST', 'studentId, round, oldPool, and newPool are required')
  const fake = state.fake
  // Ordered locking in E2 makes this atomic: take the new seat, then free the old one.
  if (fake.holdings[b.studentId] !== b.oldPool || (fake.free[b.newPool] ?? 0) <= 0) return { upgraded: false }
  fake.free[b.newPool] -= 1
  fake.free[b.oldPool] = Math.min(fake.capacity[b.oldPool], (fake.free[b.oldPool] ?? 0) + 1)
  fake.holdings[b.studentId] = b.newPool
  save()
  return { upgraded: true }
}

export function fakePools() {
  return Object.keys(state.fake.capacity).map((id) => ({ id, capacity: state.fake.capacity[id], free: state.fake.free[id] }))
}
export function fakeHolding(studentId: string) {
  return state.fake.holdings[studentId]
}

export async function handleE2(req: MockRequest): Promise<RawResponse> {
  await new Promise((resolve) => setTimeout(resolve, 40 + Math.random() * 80))
  const ok = (data: unknown, status = 200): RawResponse => ({ status, body: { success: true, data, error: null } })
  try {
    const path = req.path.replace(/\/+$/, '') || '/'
    let m: RegExpMatchArray | null
    if (path === '/health' && req.method === 'GET') return ok({ engine: 'e2', status: 'ok' })
    if (path === '/api/v1/rounds' && req.method === 'GET') return ok([1, 2, 3].map((n) => state.rounds[n]?.status ?? notStarted(n)))
    if ((m = path.match(/^\/api\/v1\/rounds\/([^/]+)\/start$/)) && req.method === 'POST') return ok(await start(parseRound(m[1])), 202)
    if ((m = path.match(/^\/api\/v1\/rounds\/([^/]+)\/cancel$/)) && req.method === 'POST') {
      const r = requireStarted(parseRound(m[1]))
      if (r.status.state === 'RUNNING') finish(r, 'CANCELLED')
      return ok(r.status)
    }
    if ((m = path.match(/^\/api\/v1\/rounds\/([^/]+)\/results$/)) && req.method === 'GET') {
      const r = requireStarted(parseRound(m[1]))
      const offset = Math.max(0, Number(req.query?.offset ?? 0) || 0)
      const limit = Math.max(0, Number(req.query?.limit ?? 100) || 0)
      return ok(r.results.slice(offset, offset + limit))
    }
    if ((m = path.match(/^\/api\/v1\/rounds\/([^/]+)$/)) && req.method === 'GET') return ok(requireStarted(parseRound(m[1])).status)
    if (path === '/api/v1/seats/release' && req.method === 'POST') return ok(await release(req.body))
    if (path === '/api/v1/seats/upgrade' && req.method === 'POST') return ok(await upgrade(req.body))
    if (path === '/api/v1/jobs/failed' && req.method === 'GET') return ok(state.failures)
    throw new E2Error(404, 'NOT_FOUND', 'endpoint not found')
  } catch (error) {
    const e = error instanceof E2Error ? error : new E2Error(500, 'INTERNAL_ERROR', 'internal server error')
    return { status: e.status, body: { success: false, data: null, error: { code: e.code, message: e.message } } }
  }
}
