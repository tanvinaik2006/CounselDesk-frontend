// Local replica of E3's HTTP service (dsa-engine/server/app.js): same routes,
// envelope, error codes and per-round in-memory plans.
import type { MockRequest, RawResponse } from '../api/transport'
import type { E3Context, E3Result } from '../api/types'
import { E3Error, allocateRound } from './e3core'

interface Plan {
  round: number
  result: E3Result
  byStudent: Map<string, E3Result['decisions'][number]>
  jobs: { sequence: number; rank: number; studentId: string }[]
}

// Like the live service, plans live in memory and vanish on reload.
const plans = new Map<number, Plan>()

class HttpError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

function parseRound(text: string) {
  const round = Number(text)
  if (![1, 2, 3].includes(round)) throw new HttpError(400, 'INVALID_ROUND', 'round must be 1, 2 or 3')
  return round
}

function buildPlan(round: number, result: E3Result): Plan {
  const byStudent = new Map<string, E3Result['decisions'][number]>()
  const jobs: Plan['jobs'] = []
  for (const d of result.decisions) {
    byStudent.set(d.candidateId, d)
    if (d.outcome !== 'SKIPPED') jobs.push({ sequence: jobs.length + 1, rank: d.rank, studentId: d.candidateId })
  }
  return { round, result, byStudent, jobs }
}

const summary = (plan: Plan) => ({
  round: plan.round,
  roundId: plan.result.roundId,
  snapshotId: plan.result.snapshotId,
  ruleSetId: plan.result.ruleSetId,
  ruleSetVersion: plan.result.ruleSetVersion,
  jobs: plan.jobs.length,
  counters: plan.result.counters,
})

function requirePlan(round: number) {
  const plan = plans.get(round)
  if (!plan) throw new HttpError(404, 'ROUND_NOT_LOADED', `no snapshot loaded for round ${round}`)
  return plan
}

export async function handleE3(req: MockRequest): Promise<RawResponse> {
  await new Promise((resolve) => setTimeout(resolve, 30 + Math.random() * 60))
  const ok = (data: unknown): RawResponse => ({ status: 200, body: { success: true, data, error: null } })
  try {
    const path = req.path.replace(/\/+$/, '') || '/'
    const method = req.method
    let m: RegExpMatchArray | null
    if (path === '/health') return ok({ engine: 'e3', status: 'ok', version: '0.1.0-local' })
    if (path === '/api/v1/allocate') {
      if (method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'use POST')
      return ok(allocateRound(req.body as E3Context))
    }
    if ((m = path.match(/^\/api\/v1\/rounds\/([^/]+)$/))) {
      const round = parseRound(m[1])
      if (method === 'GET') return ok(summary(requirePlan(round)))
      if (method === 'DELETE') {
        plans.delete(round)
        return ok({ round, cleared: true })
      }
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'use GET or DELETE')
    }
    if ((m = path.match(/^\/api\/v1\/rounds\/([^/]+)\/context$/))) {
      const round = parseRound(m[1])
      if (method !== 'PUT') throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'use PUT')
      const plan = buildPlan(round, allocateRound(req.body as E3Context))
      plans.set(round, plan)
      return ok(summary(plan))
    }
    if ((m = path.match(/^\/api\/v1\/rounds\/([^/]+)\/jobs$/))) return ok(requirePlan(parseRound(m[1])).jobs)
    if ((m = path.match(/^\/api\/v1\/rounds\/([^/]+)\/proposals\/([^/]+)$/))) {
      const plan = requirePlan(parseRound(m[1]))
      const studentId = decodeURIComponent(m[2])
      const d = plan.byStudent.get(studentId)
      if (!d) throw new HttpError(404, 'STUDENT_NOT_FOUND', `student ${studentId} is not in round ${plan.round}`)
      const proposes = d.outcome === 'ALLOTTED' || d.outcome === 'UPGRADED'
      return ok({
        round: plan.round, studentId, poolId: proposes ? d.seat!.poolId : '',
        previousPoolId: d.outcome === 'UPGRADED' ? d.previousSeat!.poolId : '', outcome: d.outcome, reason: d.reason, seat: d.seat,
      })
    }
    if ((m = path.match(/^\/api\/v1\/rounds\/([^/]+)\/results$/))) {
      const round = parseRound(m[1])
      const offset = Number(req.query?.offset ?? 0)
      const limit = Number(req.query?.limit ?? 100)
      if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 1000) {
        throw new HttpError(400, 'INVALID_REQUEST', 'offset must be >= 0 and limit between 1 and 1000')
      }
      const { decisions } = requirePlan(round).result
      return ok({ total: decisions.length, offset, limit, items: decisions.slice(offset, offset + limit) })
    }
    throw new HttpError(404, 'NOT_FOUND', `no route for ${method} ${path}`)
  } catch (error) {
    const e = error instanceof HttpError ? error : error instanceof E3Error ? new HttpError(400, error.code, error.message) : new HttpError(500, 'INTERNAL_ERROR', 'internal error')
    return { status: e.status, body: { success: false, data: null, error: { code: e.code, message: e.message } } }
  }
}
