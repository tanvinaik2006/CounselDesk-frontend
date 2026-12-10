// TypeScript port of E3's pure allocation core (dsa-engine/src). Same
// validation codes, merit order (rank, then older first), roster-ordered
// eligibility, preference-major first-fit search, strictly-better upgrades
// and single-pass release semantics, so local results match the live engine.
import type { E3Candidate, E3Context, E3Decision, E3Outcome, E3Pool, E3Result, E3RosterEntry, E3Seat } from '../api/types'

export class E3Error extends Error {
  readonly code: string
  readonly details: Record<string, unknown>
  constructor(code: string, message: string, details: Record<string, unknown> = {}) {
    super(message)
    this.code = code
    this.details = details
  }
}
const fail = (code: string, message: string, details?: Record<string, unknown>): never => {
  throw new E3Error(code, message, details)
}

const REQUIREMENT_KINDS: Record<string, 'list' | 'flag'> = {
  verticalCategory: 'list', region: 'list', specialClaims: 'list', rural: 'flag', kannadaMedium: 'flag', govtEligible: 'flag',
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
const isTextList = (v: unknown): v is string[] => Array.isArray(v) && v.every(isText) && new Set(v).size === v.length

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  if (m < 1 || m > 12 || d < 1) return false
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]
  return d <= days
}

// ---------- seat pool index ----------

class SeatPoolIndex {
  private byId = new Map<string, E3Pool>()
  private nested = new Map<string, Map<string, Map<string, E3Pool>>>()
  private order: string[] = []

  constructor(pools: E3Pool[]) {
    for (const p of pools) {
      const copy = { ...p }
      this.byId.set(copy.id, copy)
      this.order.push(copy.id)
      let branches = this.nested.get(copy.collegeId)
      if (!branches) this.nested.set(copy.collegeId, (branches = new Map()))
      let codes = branches.get(copy.branchId)
      if (!codes) branches.set(copy.branchId, (codes = new Map()))
      codes.set(copy.seatCode, copy)
    }
  }
  has(id: string) {
    return this.byId.has(id)
  }
  get(id: string) {
    return this.byId.get(id)
  }
  forDestination(collegeId: string, branchId: string) {
    return this.nested.get(collegeId)?.get(branchId)
  }
  consume(id: string) {
    const p = this.byId.get(id) ?? fail('UNKNOWN_POOL', `unknown pool ${id}`, { poolId: id })
    if (p.availableSeats <= 0) fail('POOL_UNDERFLOW', `pool ${id} has no seats left`, { poolId: id })
    p.availableSeats -= 1
  }
  release(id: string) {
    const p = this.byId.get(id) ?? fail('UNKNOWN_POOL', `unknown pool ${id}`, { poolId: id })
    if (p.availableSeats >= p.totalSeats) fail('POOL_OVERFLOW', `pool ${id} is already full`, { poolId: id })
    p.availableSeats += 1
  }
  snapshot(): E3Pool[] {
    return this.order.map((id) => ({ ...this.byId.get(id)! }))
  }
}

// ---------- validation ----------

function validateContext(ctx: E3Context) {
  const bad = (code: string, message: string, details?: Record<string, unknown>) => fail(code, message, details)
  if (typeof ctx !== 'object' || ctx === null) bad('INVALID_CONTEXT', 'context must be an object')
  if (!isText(ctx.roundId)) bad('INVALID_CONTEXT', 'roundId must be a non-empty string')
  if (!isText(ctx.academicYear)) bad('INVALID_CONTEXT', 'academicYear must be a non-empty string')
  const rs = ctx.ruleSet
  if (typeof rs !== 'object' || rs === null) bad('INVALID_RULESET', 'ruleSet must be an object')
  if (!isText(rs.id) || !isText(rs.version)) bad('INVALID_RULESET', 'ruleSet.id and ruleSet.version must be non-empty strings')
  if (rs.strategy !== 'ORDERED_FIRST_FIT') bad('UNSUPPORTED_POLICY', `strategy "${rs.strategy}" is not supported`)
  if (rs.inventoryMode !== 'DISJOINT_POOLS') bad('UNSUPPORTED_POLICY', `inventoryMode "${rs.inventoryMode}" is not supported`)
  if (!Array.isArray(rs.roster) || rs.roster.length === 0) bad('INVALID_RULESET', 'roster must be a non-empty array')
  const rosterPosition = new Map<string, number>()
  rs.roster.forEach((entry: E3RosterEntry, i: number) => {
    if (!isText(entry?.code)) bad('INVALID_RULESET', `roster[${i}].code must be a non-empty string`)
    if (rosterPosition.has(entry.code)) bad('INVALID_RULESET', `duplicate roster code ${entry.code}`)
    if (typeof entry.requires !== 'object' || entry.requires === null) bad('INVALID_RULESET', `roster[${i}].requires must be an object`)
    for (const [key, value] of Object.entries(entry.requires)) {
      const kind = REQUIREMENT_KINDS[key]
      if (!kind) bad('UNSUPPORTED_POLICY', `roster requirement "${key}" is not supported`, { code: entry.code, key })
      if (kind === 'flag' && value !== true) bad('INVALID_RULESET', `roster[${i}].requires.${key} must be true`)
      if (kind === 'list' && (!isTextList(value) || (value as string[]).length === 0)) bad('INVALID_RULESET', `roster[${i}].requires.${key} must be a non-empty list`)
    }
    rosterPosition.set(entry.code, i)
  })
  if (!Array.isArray(ctx.seatPools)) bad('INVALID_CONTEXT', 'seatPools must be an array')
  const ids = new Set<string>()
  const destinations = new Set<string>()
  for (const p of ctx.seatPools) {
    if (!isText(p?.id) || !isText(p.collegeId) || !isText(p.branchId) || !isText(p.seatCode)) bad('INVALID_POOL', 'every pool needs id, collegeId, branchId and seatCode')
    if (!Number.isInteger(p.totalSeats) || p.totalSeats < 0 || !Number.isInteger(p.availableSeats) || p.availableSeats < 0 || p.availableSeats > p.totalSeats) bad('INVALID_POOL', `pool ${p.id} has invalid seat counts`, { poolId: p.id })
    if (ids.has(p.id)) bad('DUPLICATE_POOL', `duplicate pool id ${p.id}`, { poolId: p.id })
    const key = JSON.stringify([p.collegeId, p.branchId, p.seatCode])
    if (destinations.has(key)) bad('DUPLICATE_POOL', `pool ${p.id} duplicates a college/branch/seat code`, { poolId: p.id })
    if (!rosterPosition.has(p.seatCode)) bad('UNKNOWN_SEAT_CODE', `pool ${p.id} uses seat code ${p.seatCode} which is not in the roster`, { poolId: p.id })
    ids.add(p.id)
    destinations.add(key)
  }
  if (!Array.isArray(ctx.candidates)) bad('INVALID_CONTEXT', 'candidates must be an array')
  const candidateIds = new Set<string>()
  const held = new Map<string, number>()
  for (const c of ctx.candidates) {
    if (!isText(c?.id)) bad('INVALID_CANDIDATE', 'candidate id must be a non-empty string')
    if (candidateIds.has(c.id)) bad('DUPLICATE_CANDIDATE_ID', `duplicate candidate id ${c.id}`, { candidateId: c.id })
    candidateIds.add(c.id)
    if (!Number.isInteger(c.rank) || c.rank < 1) bad('INVALID_CANDIDATE', `candidate ${c.id} rank must be a positive integer`)
    if (c.dateOfBirth !== undefined && c.dateOfBirth !== null && !isValidIsoDate(c.dateOfBirth)) bad('INVALID_DATE_OF_BIRTH', `candidate ${c.id} has an invalid date of birth`)
    if (c.status !== 'ACTIVE' && c.status !== 'WITHDRAWN') bad('INVALID_CANDIDATE', `candidate ${c.id} status must be ACTIVE or WITHDRAWN`)
    const f = c.facts
    if (typeof f !== 'object' || f === null) bad('INVALID_CANDIDATE', `candidate ${c.id} facts must be an object`)
    if (!isText(f.verticalCategory)) bad('INVALID_CANDIDATE', 'facts.verticalCategory must be a non-empty string')
    for (const flag of ['rural', 'kannadaMedium', 'govtEligible'] as const) if (typeof f[flag] !== 'boolean') bad('INVALID_CANDIDATE', `facts.${flag} must be a boolean`)
    if (f.region !== null && !isText(f.region)) bad('INVALID_CANDIDATE', 'facts.region must be a non-empty string or null')
    if (!isTextList(f.specialClaims)) bad('INVALID_CANDIDATE', 'facts.specialClaims must be a list of distinct non-empty strings')
    if (typeof c.preferencesLocked !== 'boolean') bad('INVALID_CANDIDATE', `candidate ${c.id} preferencesLocked must be a boolean`)
    if (!Array.isArray(c.preferences)) bad('INVALID_PREFERENCES', `candidate ${c.id} preferences must be an array`)
    const seen = new Set<string>()
    for (const p of c.preferences) {
      if (!isText(p?.collegeId) || !isText(p.branchId)) bad('INVALID_PREFERENCES', `candidate ${c.id} has a malformed preference`)
      const key = JSON.stringify([p.collegeId, p.branchId])
      if (seen.has(key)) bad('INVALID_PREFERENCES', `candidate ${c.id} lists ${p.collegeId}/${p.branchId} twice`)
      seen.add(key)
    }
    if (c.currentHolding !== null && c.currentHolding !== undefined) {
      const h = c.currentHolding
      if (!isText(h.poolId) || typeof h.upgradeRequested !== 'boolean') bad('INVALID_HOLDING', `candidate ${c.id} has a malformed holding`)
      if (!ids.has(h.poolId)) bad('INVALID_HOLDING', `candidate ${c.id} holds unknown pool ${h.poolId}`)
      held.set(h.poolId, (held.get(h.poolId) ?? 0) + 1)
    }
  }
  for (const p of ctx.seatPools) {
    if ((held.get(p.id) ?? 0) > p.totalSeats - p.availableSeats) bad('HOLDINGS_EXCEED_CAPACITY', `pool ${p.id} has more holders than occupied seats`, { poolId: p.id })
  }
  return { pools: new SeatPoolIndex(ctx.seatPools), rosterPosition }
}

// ---------- ordering ----------

function compareCandidates(a: E3Candidate, b: E3Candidate) {
  if (a.rank !== b.rank) return a.rank - b.rank
  const x = a.dateOfBirth
  const y = b.dateOfBirth
  // Older first: an earlier birth date sorts first. ISO dates compare as text.
  return typeof x === 'string' && typeof y === 'string' ? (x < y ? -1 : x > y ? 1 : 0) : 0
}

function orderCandidates(candidates: E3Candidate[]) {
  const ordered = [...candidates].sort(compareCandidates)
  for (let i = 1; i < ordered.length; i++) {
    const prev = ordered[i - 1]
    const cur = ordered[i]
    if (prev.rank !== cur.rank) continue
    const separable = isValidIsoDate(prev.dateOfBirth) && isValidIsoDate(cur.dateOfBirth) && prev.dateOfBirth !== cur.dateOfBirth
    if (!separable) fail('AMBIGUOUS_RANK_TIE', `candidates ${prev.id} and ${cur.id} share rank ${cur.rank} and age cannot separate them`, { rank: cur.rank, candidateIds: [prev.id, cur.id] })
  }
  return ordered
}

// ---------- eligibility ----------

function resolveEligibility(facts: E3Candidate['facts'], roster: E3RosterEntry[]) {
  const codes: string[] = []
  const rejected: { code: string; failed: string[] }[] = []
  for (const entry of roster) {
    const failed: string[] = []
    for (const [key, value] of Object.entries(entry.requires)) {
      const actual = (facts as unknown as Record<string, unknown>)[key]
      const pass =
        REQUIREMENT_KINDS[key] === 'flag'
          ? actual === true
          : Array.isArray(actual)
            ? actual.some((v) => (value as string[]).includes(v))
            : (value as string[]).includes(actual as string)
      if (!pass) failed.push(key)
    }
    if (failed.length === 0) codes.push(entry.code)
    else rejected.push({ code: entry.code, failed })
  }
  return { codes, rejected }
}

export function explainEligibility(facts: E3Candidate['facts'], roster: E3RosterEntry[]) {
  return resolveEligibility(facts, roster)
}

// ---------- seat search ----------

interface Position {
  preferenceIndex: number
  rosterPosition: number
}

function selectBestSeat(preferences: E3Candidate['preferences'], eligibleCodes: string[], pools: SeatPoolIndex, rosterPosition: Map<string, number>, limit: Position | null = null): E3Seat | null {
  const lastIndex = limit === null ? preferences.length - 1 : Math.min(limit.preferenceIndex, preferences.length - 1)
  for (let i = 0; i <= lastIndex; i++) {
    const { collegeId, branchId } = preferences[i]
    const codesHere = pools.forDestination(collegeId, branchId)
    if (codesHere === undefined) continue
    for (const seatCode of eligibleCodes) {
      const position = rosterPosition.get(seatCode)!
      if (limit !== null && i === limit.preferenceIndex && position >= limit.rosterPosition) break
      const pool = codesHere.get(seatCode)
      if (pool !== undefined && pool.availableSeats > 0) return { poolId: pool.id, collegeId, branchId, seatCode, preferenceIndex: i, rosterPosition: position }
    }
  }
  return null
}

// ---------- the round ----------

const describe = (pool: E3Pool, preferenceIndex: number | null, rosterPosition: number): E3Seat => ({
  poolId: pool.id, collegeId: pool.collegeId, branchId: pool.branchId, seatCode: pool.seatCode, preferenceIndex, rosterPosition,
})
const decision = (c: E3Candidate, outcome: E3Outcome, reason: string, seat: E3Seat | null = null, previousSeat: E3Seat | null = null): E3Decision => ({
  candidateId: c.id, rank: c.rank, outcome, reason, seat, previousSeat,
})

export function allocateRound(context: E3Context): E3Result {
  const { pools, rosterPosition } = validateContext(context)
  const ordered = orderCandidates(context.candidates)
  const roster = context.ruleSet.roster
  const byOutcome: Record<E3Outcome, number> = { ALLOTTED: 0, UPGRADED: 0, RETAINED: 0, UNALLOCATED: 0, SKIPPED: 0 }
  const decisions: E3Decision[] = []

  for (const c of ordered) {
    let d: E3Decision
    if (c.status === 'WITHDRAWN') {
      d = decision(c, 'SKIPPED', c.currentHolding ? 'WITHDRAWN_WITH_HOLDING' : 'WITHDRAWN')
    } else if (c.currentHolding) {
      const heldPool = pools.get(c.currentHolding.poolId)!
      const index = c.preferences.findIndex((p) => p.collegeId === heldPool.collegeId && p.branchId === heldPool.branchId)
      const held = { listed: index !== -1, preferenceIndex: index === -1 ? c.preferences.length : index, rosterPosition: rosterPosition.get(heldPool.seatCode)! }
      const keep = describe(heldPool, held.listed ? held.preferenceIndex : null, held.rosterPosition)
      if (!c.preferencesLocked) d = decision(c, 'RETAINED', 'PREFERENCES_NOT_LOCKED', keep)
      else if (!c.currentHolding.upgradeRequested) d = decision(c, 'RETAINED', 'UPGRADE_NOT_REQUESTED', keep)
      else {
        const { codes } = resolveEligibility(c.facts, roster)
        const better = selectBestSeat(c.preferences, codes, pools, rosterPosition, held)
        if (better === null) d = decision(c, 'RETAINED', 'NO_BETTER_SEAT', keep)
        else {
          pools.consume(better.poolId)
          pools.release(heldPool.id)
          d = decision(c, 'UPGRADED', 'BETTER_SEAT_FOUND', better, keep)
        }
      }
    } else if (!c.preferencesLocked) {
      d = decision(c, 'SKIPPED', 'PREFERENCES_NOT_LOCKED')
    } else if (c.preferences.length === 0) {
      d = decision(c, 'UNALLOCATED', 'NO_PREFERENCES')
    } else {
      const { codes } = resolveEligibility(c.facts, roster)
      if (codes.length === 0) d = decision(c, 'UNALLOCATED', 'NO_ELIGIBLE_SEAT_CODE')
      else {
        const seat = selectBestSeat(c.preferences, codes, pools, rosterPosition)
        if (seat === null) d = decision(c, 'UNALLOCATED', 'NO_SEAT_AVAILABLE')
        else {
          pools.consume(seat.poolId)
          d = decision(c, 'ALLOTTED', 'SEAT_ALLOTTED', seat)
        }
      }
    }
    byOutcome[d.outcome]++
    decisions.push(d)
  }

  return {
    roundId: context.roundId,
    academicYear: context.academicYear,
    ruleSetId: context.ruleSet.id,
    ruleSetVersion: context.ruleSet.version,
    snapshotId: context.snapshotId ?? null,
    decisions,
    seatPools: pools.snapshot(),
    counters: { candidates: decisions.length, byOutcome, seatsConsumed: byOutcome.ALLOTTED + byOutcome.UPGRADED, seatsReleased: byOutcome.UPGRADED },
  }
}
