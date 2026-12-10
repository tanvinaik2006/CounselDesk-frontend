// Local replica of E1's HTTP API. Each handler follows the matching E1
// service: same routes, validation, state rules, error codes and response
// shapes. Round status rules (DRAFT → … → PUBLISHED) are enforced here; the
// calendar is driven by src/fallback/season.ts, which advances rounds when
// their dates arrive, as the counselling backend does in production.
import type { MockRequest, RawResponse } from '../api/transport'
import type { Account, Allocation, AuditAction, PreferenceList, RoundStatus } from '../api/types'
import {
  type AdminDoc, type Db, type ResultDoc, type RoundDoc, type StudentDoc,
  PROGRAMMES, SEAT_COLLEGES, digest, getDb, mulberry32, objectId, persist, token, transaction,
} from './db'

const ACCESS_MS = 15 * 60_000
const REFRESH_MS = 7 * 86_400_000

class ServiceError extends Error {
  readonly code: string
  readonly status: number
  constructor(code: string, message: string, status = 409) {
    super(message)
    this.code = code
    this.status = status
  }
}
function need(condition: unknown, code: string, message: string, status?: number): asserts condition {
  if (!condition) throw new ServiceError(code, message, status)
}
const invalid = () => new ServiceError('INVALID_INPUT', 'Request fields do not match the API schema', 400)
const isId = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v)
const isInt = (v: unknown, min = -Infinity, max = Infinity): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max
const isCode = (v: unknown): v is string => typeof v === 'string' && /^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(v.trim().toUpperCase())
const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max
const isEmail = (v: unknown): v is string => typeof v === 'string' && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())
const isIsoDateTime = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/.test(v) && !Number.isNaN(Date.parse(v))

function strict(body: unknown, allowed: string[], required: string[] = []): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw invalid()
  const record = body as Record<string, unknown>
  for (const key of Object.keys(record)) if (!allowed.includes(key)) throw invalid()
  for (const key of required) if (record[key] === undefined) throw invalid()
  return record
}

function paging(query: MockRequest['query'], extra: string[] = []) {
  const q = query ?? {}
  for (const key of Object.keys(q)) if (q[key] !== undefined && !['page', 'limit', ...extra].includes(key)) throw invalid()
  const num = (value: unknown, min: number, max: number, fallback: number) => {
    if (value === undefined || value === '') return fallback
    const text = String(value)
    if (!/^\d+$/.test(text)) throw invalid()
    const n = Number(text)
    if (n < min || n > max) throw invalid()
    return n
  }
  return { page: num(q.page, 1, 10000, 1), limit: num(q.limit, 1, 100, 25) }
}
function pageOf<T>(rows: T[], { page, limit }: { page: number; limit: number }) {
  const slice = rows.slice((page - 1) * limit, (page - 1) * limit + limit + 1)
  return { items: slice.slice(0, limit), page, limit, hasMore: slice.length > limit }
}
function yearQuery(value: unknown, required: boolean) {
  if (value === undefined || value === '') {
    if (required) throw invalid()
    return undefined
  }
  if (!/^\d+$/.test(String(value))) throw invalid()
  const year = Number(value)
  if (year < 2000 || year > 2200) throw invalid()
  return year
}

// ---------- actors ----------

interface Actor {
  type: 'Student' | 'Admin'
  id: string
}

function identity(db: Db, type: 'Student' | 'Admin', id: string): Account {
  if (type === 'Admin') {
    const a = db.admins.find((x) => x._id === id)!
    return { id: a._id, name: a.name, email: a.email, type: 'Admin', role: a.role }
  }
  const s = db.students.find((x) => x._id === id)!
  return { id: s._id, name: s.name, email: s.email, type: 'Student', academicYear: s.academicYear, applicationNumber: s.applicationNumber }
}

async function authenticate(db: Db, accessToken: string | undefined) {
  const unauthorized = () => new ServiceError('UNAUTHORIZED', 'Valid authentication is required', 401)
  if (!accessToken || !/^[A-Za-z0-9_-]{43}$/.test(accessToken)) throw unauthorized()
  const hash = await digest(accessToken)
  const now = Date.now()
  const session = db.sessions.find((s) => s.accessHash === hash && !s.revokedAt && s.accessExpiresAt > now && s.expiresAt > now)
  if (!session) throw unauthorized()
  if (session.accountType === 'Admin') {
    const admin = db.admins.find((a) => a._id === session.account)
    if (!admin || admin.status !== 'ACTIVE') throw unauthorized()
  } else if (!db.students.some((s) => s._id === session.account)) throw unauthorized()
  return { actor: { type: session.accountType, id: session.account } as Actor, session }
}

function requireAdmin(db: Db, actor: Actor) {
  need(actor.type === 'Admin', 'FORBIDDEN', 'Administrator access required', 403)
  const account = db.admins.find((a) => a._id === actor.id)
  need(account && account.status === 'ACTIVE' && ['SUPER_ADMIN', 'COUNSELLING_ADMIN'].includes(account.role), 'FORBIDDEN', 'An active counselling administrator is required', 403)
}
function requireOwner(db: Db, actor: Actor | { type: 'SYSTEM' }, studentId: string) {
  if (actor.type === 'Admin') return requireAdmin(db, actor)
  need(actor.type === 'Student' && actor.id === studentId, 'FORBIDDEN', 'This student record belongs to another account', 403)
  get(db.students, studentId, 'Student')
}

function get<T extends { _id: string }>(rows: T[], id: unknown, name: string): T {
  need(isId(id), 'INVALID_ID', 'A valid ObjectId is required', 400)
  const row = rows.find((r) => r._id === id)
  need(row, 'NOT_FOUND', `${name} was not found`, 404)
  return row
}

function audit(db: Db, actor: Actor | { type: 'SYSTEM' }, action: AuditAction, fields: { student?: string; round?: string; allocation?: string; academicYear?: number; summary: string }, requestId: string) {
  db.audit.push({
    _id: objectId(),
    action,
    actorType: actor.type,
    ...(actor.type === 'SYSTEM' ? {} : { actor: actor.id }),
    ...fields,
    requestId,
    occurredAt: new Date().toISOString(),
  })
}

const HOLDING = ['ALLOTTED', 'ACCEPTED', 'UPGRADE_REQUESTED']
const strip = (s: StudentDoc) => {
  const { passwordDigest: _omit, ...rest } = s
  void _omit
  return rest
}
const publicRound = (r: RoundDoc) => {
  const { ruleSet: _r, managedBy: _m, ...rest } = r
  void _r
  void _m
  return rest
}

// ---------- auth ----------

async function issue(db: Db, accountType: 'Student' | 'Admin', account: string, existing?: Db['sessions'][number]) {
  const now = Date.now()
  const accessToken = token(32)
  const refreshToken = token(48)
  const expiresAt = existing?.expiresAt ?? now + REFRESH_MS
  const accessExpiresAt = Math.min(now + ACCESS_MS, expiresAt)
  const accessHash = await digest(accessToken)
  const refreshHash = await digest(refreshToken)
  if (existing) {
    existing.accessHash = accessHash
    existing.accessExpiresAt = accessExpiresAt
    existing.refresh[refreshHash] = false
  } else {
    db.sessions.push({ id: objectId(), accountType, account, accessHash, accessExpiresAt, expiresAt, refresh: { [refreshHash]: false } })
  }
  return {
    accessToken,
    refreshToken,
    tokenType: 'Bearer' as const,
    accessExpiresAt: new Date(accessExpiresAt).toISOString(),
    refreshExpiresAt: new Date(expiresAt).toISOString(),
    account: identity(db, accountType, account),
  }
}

async function login(type: 'Student' | 'Admin', body: unknown) {
  const fields = type === 'Student' ? ['academicYear', 'email', 'password'] : ['email', 'password']
  const input = strict(body, fields, fields)
  if (!isEmail(input.email) || typeof input.password !== 'string' || !input.password || input.password.length > 72) throw invalid()
  if (type === 'Student' && !isInt(input.academicYear, 2000, 2200)) throw invalid()
  const email = (input.email as string).trim().toLowerCase()
  return transaction(async (db) => {
    const account: StudentDoc | AdminDoc | undefined =
      type === 'Student'
        ? db.students.find((s) => s.email === email && s.academicYear === input.academicYear)
        : db.admins.find((a) => a.email === email)
    const matches = account && account.passwordDigest === (await digest(input.password as string))
    need(matches && (type !== 'Admin' || (account as AdminDoc).status === 'ACTIVE'), 'UNAUTHORIZED', 'Valid authentication is required', 401)
    return issue(db, type, account._id)
  })
}

async function refresh(body: unknown) {
  const input = strict(body, ['refreshToken'], ['refreshToken'])
  const unauthorized = () => new ServiceError('UNAUTHORIZED', 'Valid authentication is required', 401)
  if (typeof input.refreshToken !== 'string' || !/^[A-Za-z0-9_-]{64}$/.test(input.refreshToken)) throw invalid()
  const hash = await digest(input.refreshToken)
  const db = await getDb()
  const now = Date.now()
  const session = db.sessions.find((s) => hash in s.refresh && !s.revokedAt && s.expiresAt > now)
  if (!session) throw unauthorized()
  if (session.refresh[hash]) {
    // Reuse of a consumed refresh token revokes the whole session.
    session.revokedAt = now
    persist()
    throw unauthorized()
  }
  session.refresh[hash] = true
  const issued = await issue(db, session.accountType, session.account, session)
  persist()
  return issued
}

/**
 * Not part of E1's API. When a live E1 session loses its engine mid-session,
 * the client continues as the same person on the local replica: find the
 * account by email (creating a local stand-in if the replica has never seen
 * it) and open a local session.
 */
export async function shadowLogin(account: Account) {
  return transaction(async (db) => {
    if (account.type === 'Admin') {
      let admin = db.admins.find((a) => a.email === account.email)
      if (!admin) {
        admin = { _id: objectId(), name: account.name, email: account.email, role: account.role ?? 'COUNSELLING_ADMIN', status: 'ACTIVE', passwordDigest: '' }
        db.admins.push(admin)
      }
      return issue(db, 'Admin', admin._id)
    }
    let student = db.students.find((s) => s.email === account.email && s.academicYear === account.academicYear)
    if (!student) {
      const rank = Math.max(0, ...db.students.map((s) => s.rank)) + 1
      student = {
        _id: objectId(), applicationNumber: account.applicationNumber ?? `LOCAL-${rank}`, academicYear: account.academicYear ?? 2026,
        name: account.name, email: account.email, dateOfBirth: '2008-01-01T00:00:00.000Z', rank, category: 'OPEN',
        eligibilityGroups: [], verificationStatus: 'PENDING', status: 'REGISTERED', passwordDigest: '',
      }
      db.students.push(student)
    }
    return issue(db, 'Student', student._id)
  })
}

// ---------- catalogue reads ----------

function poolView(db: Db, pool: Db['pools'][number]) {
  const college = db.colleges.find((c) => c._id === pool.college)
  const branch = db.branches.find((b) => b._id === pool.branch)
  if (!college || !branch || !college.isActive || !branch.isActive || branch.college !== college._id) return null
  return { ...pool, college, branch }
}

// ---------- preferences ----------

async function getPreferences(actor: Actor, roundId: string) {
  const db = await getDb()
  requireOwner(db, actor, actor.id)
  const round = get(db.rounds, roundId, 'Round')
  const student = get(db.students, actor.id, 'Student')
  need(student.academicYear === round.academicYear, 'YEAR_MISMATCH', 'Round belongs to another academic year')
  const list = db.preferences.find((p) => p.student === actor.id && p.round === roundId)
  need(list, 'NOT_FOUND', 'Preference list was not found', 404)
  return list
}

async function savePreferences(actor: Actor, roundId: string, body: unknown, requestId: string) {
  const input = strict(body, ['choices', 'expectedVersion'], ['choices'])
  if (!Array.isArray(input.choices) || input.choices.length > 1000) throw invalid()
  const choices = input.choices.map((c) => strict(c, ['college', 'branch'], ['college', 'branch']))
  if (choices.some((c) => !isId(c.college) || !isId(c.branch))) throw invalid()
  if (input.expectedVersion !== undefined && !isInt(input.expectedVersion, 0)) throw invalid()
  return transaction((db) => {
    const round = get(db.rounds, roundId, 'Round')
    requireOwner(db, actor, actor.id)
    const student = get(db.students, actor.id, 'Student')
    need(student.academicYear === round.academicYear && student.status !== 'WITHDRAWN', 'INVALID_STUDENT', 'Student cannot participate in this round')
    need(round.status === 'OPEN', 'PREFERENCE_WINDOW_CLOSED', 'Preference editing window is closed')
    let list = db.preferences.find((p) => p.student === actor.id && p.round === roundId)
    need(!list?.locked, 'PREFERENCES_LOCKED', 'Locked preferences cannot be changed')
    need(list ? input.expectedVersion === list.__v : input.expectedVersion === undefined || input.expectedVersion === null, 'VERSION_CONFLICT', 'Reload the preference list before editing')
    const normalized = choices.map((choice, index) => {
      const branch = get(db.branches, choice.branch, 'Branch')
      const college = get(db.colleges, choice.college, 'College')
      need(branch.college === college._id && branch.isActive && college.isActive, 'INVALID_CHOICE', 'Branch must belong to an active college')
      return { _id: objectId(), college: college._id, branch: branch._id, preferenceOrder: index + 1 }
    })
    need(new Set(normalized.map((c) => c.branch)).size === normalized.length, 'INVALID_INPUT', 'A branch offering cannot appear twice', 400)
    const held = db.allocations.find((a) => a.student === actor.id && a.academicYear === round.academicYear && HOLDING.includes(a.status))
    if (held) {
      const pool = db.pools.find((p) => p._id === held.seatMatrix)
      need(normalized.some((c) => c.branch === pool?.branch), 'CURRENT_SEAT_REQUIRED', 'Include the currently held branch in the new preference list')
    }
    const now = new Date().toISOString()
    if (!list) {
      list = { _id: objectId(), student: actor.id, round: roundId, academicYear: round.academicYear, choices: normalized, locked: false, submittedAt: now, __v: 0 }
      db.preferences.push(list)
    } else {
      list.choices = normalized
      list.submittedAt = now
      list.__v += 1
    }
    audit(db, actor, 'PREFERENCES_SAVED', { student: actor.id, round: roundId, summary: 'Ordered preferences saved' }, requestId)
    return structuredClone(list)
  })
}

async function lockPreferences(actor: Actor, roundId: string, requestId: string) {
  return transaction((db) => {
    get(db.rounds, roundId, 'Round')
    const round = db.rounds.find((r) => r._id === roundId)!
    requireOwner(db, actor, actor.id)
    const list = db.preferences.find((p) => p.student === actor.id && p.round === roundId)
    need(list, 'NOT_FOUND', 'Save preferences before locking', 404)
    if (list.locked) return structuredClone(list)
    need(round.status === 'OPEN', 'PREFERENCE_WINDOW_CLOSED', 'Preference locking window is closed')
    need(list.choices.length > 0, 'INVALID_INPUT', 'A locked list requires choices', 400)
    list.locked = true
    list.lockedAt = new Date().toISOString()
    audit(db, actor, 'PREFERENCES_LOCKED', { student: actor.id, round: roundId, summary: 'Preference list locked' }, requestId)
    return structuredClone(list)
  })
}

// ---------- allocation ----------

export function eligibleCategories(student: StudentDoc, db: Db, ruleSetId: string) {
  const rules = db.ruleSets.find((r) => r._id === ruleSetId)
  need(rules, 'NOT_FOUND', 'RuleSet was not found', 404)
  return rules.seatCategories
    .filter((rule) =>
      rule.allowedStudentCategories.includes(student.category) &&
      (!rule.requiresVerification || student.verificationStatus === 'VERIFIED') &&
      rule.requiredEligibilityGroups.every((g) => student.eligibilityGroups.includes(g)))
    .map((rule) => rule.category)
}

function heldSeat(db: Db, student: StudentDoc) {
  const holding = db.holdings.find((h) => h.student === student._id && h.academicYear === student.academicYear)
  if (!holding) return {}
  const allocation = get(db.allocations, holding.allocation, 'Allocation')
  need(allocation.student === student._id && HOLDING.includes(allocation.status), 'INCONSISTENT_HOLDING', 'Held seat does not match allocation history')
  return { holding, allocation }
}

function selectSeat(db: Db, student: StudentDoc, round: RoundDoc, list: PreferenceList | undefined, current?: Allocation) {
  if (!list?.locked) return null
  const categories = eligibleCategories(student, db, round.ruleSet)
  let choices = list.choices
  if (current) {
    const oldPool = get(db.pools, current.seatMatrix, 'SeatMatrix')
    const position = choices.findIndex((c) => c.branch === oldPool.branch)
    need(position >= 0, 'CURRENT_SEAT_REQUIRED', 'Locked list must contain the currently held branch')
    choices = choices.slice(0, position)
  }
  for (const choice of choices) {
    const branch = db.branches.find((b) => b._id === choice.branch)
    const college = db.colleges.find((c) => c._id === choice.college)
    if (!branch || !college || !branch.isActive || !college.isActive) continue
    for (const category of categories) {
      const pool = db.pools.find((p) => p.academicYear === round.academicYear && p.branch === branch._id && p.category === category && p.availableSeats > 0)
      if (pool) return { pool, choice }
    }
  }
  return null
}

/** E1's internal worker route, used by the local E2 replica. */
export async function processStudent(roundId: string, studentId: string, requestId: string, proposedSeatMatrixId?: string): Promise<ResultDoc> {
  return transaction((db) => {
    const round = get(db.rounds, roundId, 'Round')
    const student = get(db.students, studentId, 'Student')
    need(student.academicYear === round.academicYear, 'YEAR_MISMATCH', 'Student belongs to another academic year')
    const prior = db.results.find((r) => r.student === studentId && r.round === roundId)
    if (prior) return structuredClone(prior)
    need(round.status === 'PROCESSING', 'ROUND_NOT_PROCESSING', 'Round is not accepting allocation work')
    need(student.status !== 'WITHDRAWN', 'WITHDRAWN', 'Withdrawn student cannot be processed')
    const processed = new Set(db.results.filter((r) => r.round === roundId).map((r) => r.student))
    const earlier = db.students.some((s) => s.academicYear === round.academicYear && s.status !== 'WITHDRAWN' && s.rank < student.rank && !processed.has(s._id))
    need(!earlier, 'RANK_ORDER_REQUIRED', 'Process all higher-ranked students first')
    const list = db.preferences.find((p) => p.student === studentId && p.round === roundId)
    const { holding, allocation: current } = heldSeat(db, student)
    let selected: ReturnType<typeof selectSeat> = null
    if (!current || current.status === 'UPGRADE_REQUESTED') selected = selectSeat(db, student, round, list, current)
    if (proposedSeatMatrixId !== undefined) {
      need(selected && selected.pool._id === proposedSeatMatrixId, 'STALE_DECISION', 'The proposed seat is no longer the best eligible available choice')
    }
    const system = { type: 'SYSTEM' as const }
    let allocation = current
    let reason = current ? 'Previous seat retained' : 'No locked eligible preference with an available seat'
    const now = new Date().toISOString()
    if (selected) {
      const { pool, choice } = selected
      if (current) {
        const previousRound = get(db.rounds, current.round, 'Round')
        need(previousRound.roundNumber < round.roundNumber, 'INVALID_UPGRADE', 'Upgrades must be in a later round')
      }
      need(pool.availableSeats > 0, 'SEAT_CONFLICT', 'Seat availability changed or is inconsistent')
      pool.availableSeats -= 1
      if (current) {
        const oldPool = get(db.pools, current.seatMatrix, 'SeatMatrix')
        need(oldPool.availableSeats < oldPool.totalSeats, 'SEAT_CONFLICT', 'Seat availability changed or is inconsistent')
        oldPool.availableSeats += 1
        current.status = 'UPGRADED'
      }
      allocation = {
        _id: objectId(), student: studentId, round: roundId, academicYear: round.academicYear, seatMatrix: pool._id,
        preference: list!._id, preferenceOrder: choice.preferenceOrder, rankSnapshot: student.rank, status: 'ALLOTTED', allocatedAt: now,
        ...(current ? { previousAllocation: current._id } : {}),
      }
      db.allocations.push(allocation)
      if (holding) holding.allocation = allocation._id
      else db.holdings.push({ _id: objectId(), student: studentId, academicYear: round.academicYear, allocation: allocation._id })
      student.status = 'ALLOTTED'
      reason = current ? 'Upgraded to a higher preference' : 'Best eligible available preference'
      audit(db, system, current ? 'SEAT_UPGRADED' : 'ALLOCATION_CREATED', { student: studentId, round: roundId, allocation: allocation._id, summary: reason }, requestId)
    }
    const result: ResultDoc = {
      _id: objectId(), student: studentId, round: roundId, academicYear: round.academicYear,
      outcome: allocation ? 'ALLOTTED' : 'UNALLOCATED', ...(allocation ? { allocation: allocation._id } : {}), reason, processedAt: now,
    }
    db.results.push(result)
    if (!selected) audit(db, system, 'ROUND_RESULT_RECORDED', { student: studentId, round: roundId, summary: reason }, requestId)
    return structuredClone(result)
  })
}

/** E1's internal pending-students read, used by the local E2 replica. */
export async function pendingStudents(roundId: string) {
  const db = await getDb()
  const round = get(db.rounds, roundId, 'Round')
  need(round.status === 'PROCESSING', 'ROUND_NOT_PROCESSING', 'Round is not accepting allocation work')
  const processed = new Set(db.results.filter((r) => r.round === roundId).map((r) => r.student))
  return db.students
    .filter((s) => s.academicYear === round.academicYear && s.status !== 'WITHDRAWN' && !processed.has(s._id))
    .sort((a, b) => a.rank - b.rank)
    .map((s) => ({ _id: s._id, rank: s.rank, academicYear: s.academicYear, verificationStatus: s.verificationStatus, status: s.status }))
}

async function decide(actor: Actor, allocationId: string, body: unknown, requestId: string) {
  const input = strict(body, ['roundId', 'action'], ['roundId', 'action'])
  if (!isId(input.roundId) || !['ACCEPT', 'RELEASE', 'REQUEST_UPGRADE'].includes(input.action as string)) throw invalid()
  const action = input.action as 'ACCEPT' | 'RELEASE' | 'REQUEST_UPGRADE'
  const target = { ACCEPT: 'ACCEPTED', RELEASE: 'RELEASED', REQUEST_UPGRADE: 'UPGRADE_REQUESTED' } as const
  return transaction((db) => {
    const round = get(db.rounds, input.roundId, 'Round')
    const allocation = get(db.allocations, allocationId, 'Allocation')
    requireOwner(db, actor, allocation.student)
    const result = db.results.find((r) => r.student === allocation.student && r.round === round._id && r.allocation === allocationId)
    need(result && allocation.academicYear === round.academicYear, 'INVALID_ALLOCATION', 'Allocation is not this student round result')
    if (allocation.status === target[action]) return structuredClone(allocation)
    need(round.status === 'PUBLISHED', 'DECISION_WINDOW_CLOSED', 'Seat decisions are closed')
    const later = db.rounds.some((r) => r.academicYear === round.academicYear && r.roundNumber > round.roundNumber && r.status !== 'DRAFT')
    need(!later, 'DECISION_WINDOW_CLOSED', 'A later round has already opened')
    const student = get(db.students, allocation.student, 'Student')
    const { holding, allocation: held } = heldSeat(db, student)
    need(held && held._id === allocation._id, 'NOT_HELD', 'Student no longer holds this seat')
    if (action === 'RELEASE') {
      need(round.allowRelease, 'ACTION_DISABLED', 'Releases are disabled for this round')
      const pool = get(db.pools, allocation.seatMatrix, 'SeatMatrix')
      need(pool.availableSeats < pool.totalSeats, 'INCONSISTENT_CAPACITY', 'Cannot return a seat to this pool')
      pool.availableSeats += 1
      db.holdings = db.holdings.filter((h) => h._id !== holding!._id)
      student.status = student.verificationStatus === 'VERIFIED' ? 'ELIGIBLE' : 'REGISTERED'
    } else if (action === 'REQUEST_UPGRADE') {
      need(round.allowUpgrade, 'ACTION_DISABLED', 'Upgrades are disabled for this round')
      student.status = 'ALLOTTED'
    } else {
      student.status = 'ACCEPTED'
    }
    allocation.status = target[action]
    const event = ({ ACCEPT: 'SEAT_ACCEPTED', RELEASE: 'SEAT_RELEASED', REQUEST_UPGRADE: 'UPGRADE_REQUESTED' } as const)[action]
    audit(db, actor, event, { student: student._id, round: round._id, allocation: allocation._id, summary: `Student action: ${action}` }, requestId)
    return structuredClone(allocation)
  })
}

async function result(actor: Actor, studentId: string, roundId: string) {
  const db = await getDb()
  requireOwner(db, actor, studentId)
  const round = get(db.rounds, roundId, 'Round')
  need(round.status === 'PUBLISHED' || actor.type === 'Admin', 'RESULT_UNPUBLISHED', 'Round results are not published', 403)
  const doc = db.results.find((r) => r.student === studentId && r.round === roundId)
  need(doc, 'NOT_FOUND', 'Round result was not found', 404)
  return { ...doc, allocation: doc.allocation ? db.allocations.find((a) => a._id === doc.allocation) : undefined }
}

async function history(actor: Actor, studentId: string, query: MockRequest['query']) {
  const p = paging(query)
  const db = await getDb()
  requireOwner(db, actor, studentId)
  const published = new Set(db.rounds.filter((r) => r.status === 'PUBLISHED').map((r) => r._id))
  const rows = db.allocations
    .filter((a) => a.student === studentId && (actor.type === 'Admin' || published.has(a.round)))
    .sort((a, b) => a.allocatedAt.localeCompare(b.allocatedAt) || a._id.localeCompare(b._id))
  return pageOf(rows, p)
}

// ---------- admin writes ----------

function requireUnopenedYear(db: Db, academicYear: number) {
  need(!db.rounds.some((r) => r.academicYear === academicYear && r.status !== 'DRAFT'), 'YEAR_FROZEN', 'Student eligibility and capacities are frozen after counselling opens')
}

async function createStudent(actor: Actor, body: unknown, requestId: string) {
  const input = strict(body, ['data', 'password'], ['data', 'password'])
  const data = strict(input.data, ['applicationNumber', 'academicYear', 'name', 'email', 'dateOfBirth', 'rank', 'category', 'eligibilityGroups', 'verificationStatus', 'status'],
    ['applicationNumber', 'academicYear', 'name', 'email', 'dateOfBirth', 'rank', 'category'])
  const password = input.password
  if (typeof password !== 'string' || password.length < 10 || new TextEncoder().encode(password).length > 72) throw invalid()
  if (!isCode(data.applicationNumber) || !isInt(data.academicYear, 2000, 2200) || !isText(data.name, 120) || !isEmail(data.email)
    || typeof data.dateOfBirth !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.dateOfBirth) || !isInt(data.rank, 1) || !isCode(data.category)) throw invalid()
  if (data.eligibilityGroups !== undefined && (!Array.isArray(data.eligibilityGroups) || !data.eligibilityGroups.every(isCode))) throw invalid()
  if (data.verificationStatus !== undefined && !['PENDING', 'VERIFIED', 'REJECTED'].includes(data.verificationStatus as string)) throw invalid()
  if (data.status !== undefined && !['REGISTERED', 'ELIGIBLE'].includes(data.status as string)) throw invalid()
  const passwordDigest = await digest(password)
  return transaction((db) => {
    requireAdmin(db, actor)
    requireUnopenedYear(db, data.academicYear as number)
    const email = (data.email as string).trim().toLowerCase()
    const app = (data.applicationNumber as string).trim().toUpperCase()
    const dup = db.students.some((s) => s.academicYear === data.academicYear && (s.email === email || s.rank === data.rank || s.applicationNumber === app))
    need(!dup, 'DUPLICATE_RECORD', 'A unique student, round or seat record already exists')
    const student: StudentDoc = {
      _id: objectId(), applicationNumber: app, academicYear: data.academicYear as number, name: (data.name as string).trim(), email,
      dateOfBirth: new Date(data.dateOfBirth as string).toISOString(), rank: data.rank as number, category: (data.category as string).toUpperCase(),
      eligibilityGroups: ((data.eligibilityGroups as string[]) ?? []).map((g) => g.toUpperCase()),
      verificationStatus: (data.verificationStatus as StudentDoc['verificationStatus']) ?? 'PENDING',
      status: (data.status as StudentDoc['status']) ?? 'REGISTERED', passwordDigest,
    }
    db.students.push(student)
    audit(db, actor, 'STUDENT_CREATED', { student: student._id, summary: 'Student registered by administrator' }, requestId)
    return strip(student)
  })
}

async function verifyStudent(actor: Actor, studentId: string, body: unknown, requestId: string) {
  const input = strict(body, ['verificationStatus', 'eligibilityGroups'], ['verificationStatus', 'eligibilityGroups'])
  if (!['PENDING', 'VERIFIED', 'REJECTED'].includes(input.verificationStatus as string) || !Array.isArray(input.eligibilityGroups) || !input.eligibilityGroups.every(isCode)) throw invalid()
  return transaction((db) => {
    const student = get(db.students, studentId, 'Student')
    requireAdmin(db, actor)
    requireUnopenedYear(db, student.academicYear)
    student.verificationStatus = input.verificationStatus as StudentDoc['verificationStatus']
    student.eligibilityGroups = (input.eligibilityGroups as string[]).map((g) => g.toUpperCase())
    student.status = student.verificationStatus === 'VERIFIED' ? 'ELIGIBLE' : 'REGISTERED'
    audit(db, actor, 'VERIFICATION_CHANGED', { student: studentId, summary: 'Verification status updated' }, requestId)
    return strip(student)
  })
}

async function createCollege(actor: Actor, body: unknown) {
  const input = strict(body, ['data'], ['data'])
  const data = strict(input.data, ['collegeCode', 'name', 'location', 'type', 'address', 'state', 'institutionKind', 'autonomous', 'minorityInstitution', 'womenOnly', 'website', 'isActive', 'matrixListings'],
    ['collegeCode', 'name', 'location', 'type'])
  if (!isCode(data.collegeCode) || !isText(data.name, 300) || !isText(data.location, 200) || !['GOVERNMENT', 'AIDED', 'PRIVATE'].includes(data.type as string)) throw invalid()
  return transaction((db) => {
    requireAdmin(db, actor)
    const code = (data.collegeCode as string).trim().toUpperCase()
    need(!db.colleges.some((c) => c.collegeCode === code), 'DUPLICATE_RECORD', 'A record with that identity already exists')
    const now = new Date().toISOString()
    const college = { ...(data as object), _id: objectId(), collegeCode: code, matrixListings: (data.matrixListings as []) ?? [], isActive: data.isActive !== false, createdAt: now, updatedAt: now } as unknown as Db['colleges'][number]
    db.colleges.push(college)
    db.colleges.sort((a, b) => a.name.localeCompare(b.name))
    return college
  })
}

async function createBranch(actor: Actor, body: unknown) {
  const input = strict(body, ['data'], ['data'])
  const data = strict(input.data, ['college', 'name', 'programCode', 'programType', 'department', 'durationYears', 'isActive'],
    ['college', 'name', 'programCode', 'programType', 'department', 'durationYears'])
  if (!isId(data.college) || !isText(data.name, 120) || !isCode(data.programCode) || !isText(data.programType, 40) || !isText(data.department, 120) || !isInt(data.durationYears, 1, 8)) throw invalid()
  return transaction((db) => {
    requireAdmin(db, actor)
    const college = get(db.colleges, data.college, 'College')
    need(college.isActive, 'INACTIVE_COLLEGE', 'College is inactive')
    const code = (data.programCode as string).trim().toUpperCase()
    need(!db.branches.some((b) => b.college === college._id && b.programCode === code), 'DUPLICATE_RECORD', 'A record with that identity already exists')
    const branch = { _id: objectId(), college: college._id, name: (data.name as string).trim(), programCode: code, programType: (data.programType as string).trim(), department: (data.department as string).trim(), durationYears: data.durationYears as number, isActive: data.isActive !== false }
    db.branches.push(branch)
    return branch
  })
}

async function createRules(actor: Actor, body: unknown, requestId: string) {
  const input = strict(body, ['data'], ['data'])
  const data = strict(input.data, ['academicYear', 'version', 'name', 'seatCategories'], ['academicYear', 'version', 'name', 'seatCategories'])
  if (!isInt(data.academicYear, 2000, 2200) || !isInt(data.version, 1) || !isText(data.name, 120) || !Array.isArray(data.seatCategories) || data.seatCategories.length < 1 || data.seatCategories.length > 100) throw invalid()
  const categories = data.seatCategories.map((raw) => {
    const c = strict(raw, ['category', 'allowedStudentCategories', 'requiredEligibilityGroups', 'requiresVerification'], ['category', 'allowedStudentCategories'])
    if (!isCode(c.category) || !Array.isArray(c.allowedStudentCategories) || c.allowedStudentCategories.length === 0 || !c.allowedStudentCategories.every(isCode)) throw invalid()
    if (c.requiredEligibilityGroups !== undefined && (!Array.isArray(c.requiredEligibilityGroups) || !c.requiredEligibilityGroups.every(isCode))) throw invalid()
    return {
      category: (c.category as string).toUpperCase(),
      allowedStudentCategories: (c.allowedStudentCategories as string[]).map((v) => v.toUpperCase()),
      requiredEligibilityGroups: ((c.requiredEligibilityGroups as string[]) ?? []).map((v) => v.toUpperCase()),
      requiresVerification: c.requiresVerification !== false,
    }
  })
  return transaction((db) => {
    requireAdmin(db, actor)
    need(!db.ruleSets.some((r) => r.academicYear === data.academicYear && r.version === data.version), 'DUPLICATE_RECORD', 'A unique student, round or seat record already exists')
    const rules = { _id: objectId(), academicYear: data.academicYear as number, version: data.version as number, name: (data.name as string).trim(), seatCategories: categories, createdBy: actor.id }
    db.ruleSets.push(rules)
    audit(db, actor, 'CONFIGURATION_CHANGED', { academicYear: rules.academicYear, summary: `Rule version ${rules.version} created` }, requestId)
    return rules
  })
}

async function configurePool(actor: Actor, body: unknown, requestId: string) {
  const input = strict(body, ['data'], ['data'])
  const data = strict(input.data, ['academicYear', 'college', 'branch', 'category', 'totalSeats'], ['academicYear', 'college', 'branch', 'category', 'totalSeats'])
  if (!isInt(data.academicYear, 2000, 2200) || !isId(data.college) || !isId(data.branch) || !isCode(data.category) || !isInt(data.totalSeats, 0)) throw invalid()
  return transaction((db) => {
    requireAdmin(db, actor)
    requireUnopenedYear(db, data.academicYear as number)
    const branch = get(db.branches, data.branch, 'Branch')
    const college = get(db.colleges, data.college, 'College')
    need(branch.college === college._id && branch.isActive && college.isActive, 'INVALID_CHOICE', 'Seat pool must reference an active college and its branch')
    const category = (data.category as string).toUpperCase()
    let pool = db.pools.find((p) => p.academicYear === data.academicYear && p.branch === branch._id && p.category === category)
    if (!pool) {
      pool = { _id: objectId(), academicYear: data.academicYear as number, college: college._id, branch: branch._id, category, totalSeats: 0, availableSeats: 0 }
      db.pools.push(pool)
    }
    pool.totalSeats = data.totalSeats as number
    pool.availableSeats = data.totalSeats as number
    audit(db, actor, 'CONFIGURATION_CHANGED', { academicYear: pool.academicYear, summary: 'Seat pool capacity configured' }, requestId)
    return { ...pool }
  })
}

async function createRound(actor: Actor, body: unknown, requestId: string) {
  const input = strict(body, ['data'], ['data'])
  const data = strict(input.data, ['academicYear', 'roundNumber', 'name', 'ruleSet', 'startDate', 'preferenceDeadline', 'endDate', 'allowUpgrade', 'allowRelease'],
    ['academicYear', 'roundNumber', 'name', 'ruleSet', 'startDate', 'preferenceDeadline', 'endDate'])
  if (!isInt(data.academicYear, 2000, 2200) || !isInt(data.roundNumber, 1) || !isText(data.name, 120) || !isId(data.ruleSet)
    || !isIsoDateTime(data.startDate) || !isIsoDateTime(data.preferenceDeadline) || !isIsoDateTime(data.endDate)) throw invalid()
  return transaction((db) => {
    requireAdmin(db, actor)
    const rules = get(db.ruleSets, data.ruleSet, 'RuleSet')
    need(rules.academicYear === data.academicYear, 'YEAR_MISMATCH', 'Rules must belong to the round academic year')
    const start = Date.parse(data.startDate as string)
    const deadline = Date.parse(data.preferenceDeadline as string)
    const end = Date.parse(data.endDate as string)
    if (!(start < deadline && deadline < end)) throw invalid()
    need(!db.rounds.some((r) => r.academicYear === data.academicYear && r.roundNumber === data.roundNumber), 'DUPLICATE_RECORD', 'A unique student, round or seat record already exists')
    const round: RoundDoc = {
      _id: objectId(), academicYear: data.academicYear as number, roundNumber: data.roundNumber as number, name: (data.name as string).trim(),
      ruleSet: rules._id, managedBy: actor.id, startDate: new Date(start).toISOString(), preferenceDeadline: new Date(deadline).toISOString(),
      endDate: new Date(end).toISOString(), status: 'DRAFT', allowUpgrade: data.allowUpgrade !== false, allowRelease: data.allowRelease !== false,
    }
    db.rounds.push(round)
    audit(db, actor, 'CONFIGURATION_CHANGED', { round: round._id, summary: 'Draft counselling round created' }, requestId)
    return { ...round }
  })
}

const NEXT: Partial<Record<RoundStatus, RoundStatus>> = { DRAFT: 'OPEN', OPEN: 'LOCKED', LOCKED: 'PROCESSING', PROCESSING: 'COMPLETED', COMPLETED: 'PUBLISHED' }

async function transition(actor: Actor, roundId: string, body: unknown, requestId: string) {
  const input = strict(body, ['status'], ['status'])
  if (!['OPEN', 'LOCKED', 'PROCESSING', 'COMPLETED', 'PUBLISHED'].includes(input.status as string)) throw invalid()
  return transaction((db) => {
    requireAdmin(db, actor)
    return applyTransition(db, actor, roundId, input.status as RoundStatus, requestId)
  })
}

function applyTransition(db: Db, actor: Actor | { type: 'SYSTEM' }, roundId: string, status: RoundStatus, requestId: string) {
  const round = get(db.rounds, roundId, 'Round')
  if (round.status === status) return { ...round }
  need(NEXT[round.status] === status, 'INVALID_TRANSITION', 'Round transitions must follow DRAFT → OPEN → LOCKED → PROCESSING → COMPLETED → PUBLISHED')
  const year = round.academicYear
  if (status === 'OPEN') {
    need(!db.rounds.some((r) => r.academicYear === year && r.roundNumber > round.roundNumber && r.status !== 'DRAFT'), 'LATER_ROUND_STARTED', 'A later round has already started')
    const rules = get(db.ruleSets, round.ruleSet, 'RuleSet')
    need(rules.academicYear === year, 'YEAR_MISMATCH', 'Rule set belongs to another academic year')
    if (round.roundNumber > 1) {
      const previous = db.rounds.find((r) => r.academicYear === year && r.roundNumber === round.roundNumber - 1)
      need(previous?.status === 'PUBLISHED', 'PREVIOUS_ROUND_OPEN', 'Previous round must be published and its decision window closed')
    }
    need(!db.rounds.some((r) => r.academicYear === year && r._id !== round._id && ['OPEN', 'LOCKED', 'PROCESSING', 'COMPLETED'].includes(r.status)), 'ROUND_ALREADY_OPEN', 'Another round is active')
  }
  if (status === 'COMPLETED' || status === 'PUBLISHED') {
    const processed = new Set(db.results.filter((r) => r.round === roundId && r.outcome !== 'FAILED').map((r) => r.student))
    const missing = db.students.some((s) => s.academicYear === year && s.status !== 'WITHDRAWN' && !processed.has(s._id))
    const failed = db.results.some((r) => r.round === roundId && r.outcome === 'FAILED')
    need(!missing && !failed, 'ROUND_INCOMPLETE', 'Every participating student must have a successful round outcome')
  }
  round.status = status
  if (status === 'PUBLISHED') round.publishedAt = new Date().toISOString()
  audit(db, actor, 'ROUND_STATUS_CHANGED', { round: roundId, summary: `Round changed to ${status}` }, requestId)
  return { ...round }
}

async function auditHistory(actor: Actor, query: MockRequest['query']) {
  const p = paging(query, ['academicYear'])
  const year = yearQuery(query?.academicYear, true)!
  const db = await getDb()
  requireAdmin(db, actor)
  const rounds = new Set(db.rounds.filter((r) => r.academicYear === year).map((r) => r._id))
  const students = new Set(db.students.filter((s) => s.academicYear === year).map((s) => s._id))
  const rows = db.audit
    .filter((e) => e.academicYear === year || (e.round && rounds.has(e.round)) || (e.student && students.has(e.student)))
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a._id.localeCompare(b._id))
  return pageOf(rows, p)
}

async function reconcile(actor: Actor, query: MockRequest['query']) {
  for (const key of Object.keys(query ?? {})) if (key !== 'academicYear') throw invalid()
  const year = yearQuery(query?.academicYear, true)!
  const db = await getDb()
  requireAdmin(db, actor)
  const pools = db.pools.filter((p) => p.academicYear === year)
  const allocations = db.allocations.filter((a) => a.academicYear === year && HOLDING.includes(a.status))
  const holdings = db.holdings.filter((h) => h.academicYear === year)
  const counts = new Map<string, number>()
  for (const a of allocations) counts.set(a.seatMatrix, (counts.get(a.seatMatrix) ?? 0) + 1)
  const issues: object[] = []
  const poolIds = new Set(pools.map((p) => p._id))
  for (const a of allocations) {
    if (!poolIds.has(a.seatMatrix)) issues.push({ type: 'MISSING_POOL', allocation: a._id })
    if (!holdings.some((h) => h.allocation === a._id && h.student === a.student)) issues.push({ type: 'MISSING_HOLDING', allocation: a._id })
  }
  for (const h of holdings) if (!allocations.some((a) => a._id === h.allocation && a.student === h.student)) issues.push({ type: 'INVALID_HOLDING', holding: h._id })
  const capacities = pools.map((pool) => {
    const held = counts.get(pool._id) ?? 0
    const expected = pool.totalSeats - held
    if (pool.availableSeats !== expected) issues.push({ type: 'CAPACITY_MISMATCH', pool: pool._id, expected, actual: pool.availableSeats })
    return { pool: pool._id, total: pool.totalSeats, available: pool.availableSeats, held }
  })
  return { consistent: issues.length === 0, capacities, issues }
}

// ---------- the automatic season (not part of E1's API) ----------
// In production the counselling backend advances rounds on its calendar and
// E2 allocates. While E1 runs locally, src/fallback/season.ts plays that part
// through these functions. Sample candidates are never acted for.

/** The scheduler's round transition: same rules as the admin route. */
export async function systemTransition(roundId: string, status: RoundStatus) {
  return transaction((db) => applyTransition(db, { type: 'SYSTEM' }, roundId, status, `season-${status.toLowerCase()}-${roundId.slice(-6)}`))
}

/**
 * Lists for every non-sample candidate when a round opens. Candidates rank
 * programmes by college standing and branch with personal noise; a candidate
 * floating for an upgrade lists only programmes above the seat they hold,
 * which stays as the last option.
 */
export async function fillSeasonLists(roundId: string) {
  return transaction((db) => {
    const round = get(db.rounds, roundId, 'Round')
    need(round.status === 'OPEN', 'PREFERENCE_WINDOW_CLOSED', 'Lists can only be filled while the round is OPEN')
    const offered = db.branches.filter((b) => db.pools.some((p) => p.branch === b._id && p.academicYear === round.academicYear))
    const collegeTier = new Map(db.colleges.map((c) => [c._id, SEAT_COLLEGES.indexOf(c.collegeCode)]))
    const branchTier = (b: { programCode: string }) => PROGRAMMES.findIndex(([code]) => code === b.programCode)
    const previous = db.rounds.find((r) => r.academicYear === round.academicYear && r.roundNumber === round.roundNumber - 1)
    const now = new Date().toISOString()
    let added = 0
    for (const student of db.students) {
      if (student.sample || student.academicYear !== round.academicYear || student.status === 'WITHDRAWN') continue
      if (db.preferences.some((p) => p.student === student._id && p.round === roundId)) continue
      const random = mulberry32(student.rank * 7919 + round.roundNumber * 104729)
      const { allocation: held } = heldSeat(db, student)
      let choices: { college: string; branch: string }[]
      if (held) {
        if (held.status !== 'UPGRADE_REQUESTED') continue
        const heldPool = get(db.pools, held.seatMatrix, 'SeatMatrix')
        const before = previous ? db.preferences.find((p) => p.student === student._id && p.round === previous._id) : undefined
        const above = (before?.choices ?? []).filter((c) => c.preferenceOrder < held.preferenceOrder && c.branch !== heldPool.branch)
        choices = [...above.map((c) => ({ college: c.college, branch: c.branch })), { college: heldPool.college, branch: heldPool.branch }]
      } else {
        if (random() > (round.roundNumber === 1 ? 0.94 : 0.8)) continue
        const taste = random() * 1.5
        const scored = offered.map((b) => ({ b, score: (collegeTier.get(b.college) ?? 12) * (0.8 + taste) + branchTier(b) * (1.6 - taste) + random() * 5 }))
        scored.sort((x, y) => x.score - y.score)
        choices = scored.slice(0, 6 + Math.floor(random() * 8)).map(({ b }) => ({ college: b.college, branch: b._id }))
      }
      db.preferences.push({
        _id: objectId(), student: student._id, round: roundId, academicYear: round.academicYear,
        choices: choices.map((c, i) => ({ college: c.college, branch: c.branch, preferenceOrder: i + 1 })),
        locked: true, submittedAt: now, lockedAt: now, __v: 0,
      })
      added++
    }
    return added
  })
}

/**
 * At the choice-filling deadline: saved lists are locked as they stand, and a
 * candidate floating for an upgrade keeps the seat they hold as their last
 * option (E1 needs it in the list to compare against).
 */
export async function closeChoiceFilling(roundId: string) {
  return transaction((db) => {
    get(db.rounds, roundId, 'Round')
    const now = new Date().toISOString()
    for (const list of db.preferences.filter((p) => p.round === roundId)) {
      const student = db.students.find((s) => s._id === list.student)
      if (!student) continue
      const { allocation: held } = heldSeat(db, student)
      if (held?.status === 'UPGRADE_REQUESTED') {
        const pool = get(db.pools, held.seatMatrix, 'SeatMatrix')
        if (!list.choices.some((c) => c.branch === pool.branch)) {
          list.choices.push({ _id: objectId(), college: pool.college, branch: pool.branch, preferenceOrder: list.choices.length + 1 })
        }
      }
      if (!list.locked) {
        list.locked = true
        list.lockedAt = now
        audit(db, { type: 'SYSTEM' }, 'PREFERENCES_LOCKED', { student: list.student, round: roundId, summary: 'Saved list locked at the deadline' }, `season-lock-${list._id.slice(-6)}`)
      }
    }
  })
}

/** Candidates (never the samples) answer their allotment the way real ones tend to. */
export async function simulateDecisions(roundId: string) {
  return transaction((db) => {
    const round = get(db.rounds, roundId, 'Round')
    for (const allocation of db.allocations.filter((a) => a.round === roundId && a.status === 'ALLOTTED')) {
      const student = db.students.find((s) => s._id === allocation.student)
      if (!student || student.sample) continue
      const u = mulberry32(student.rank * 31 + round.roundNumber)()
      let action: 'ACCEPT' | 'RELEASE' | 'REQUEST_UPGRADE' = 'ACCEPT'
      if (allocation.preferenceOrder > 1) {
        if (round.allowUpgrade) action = u < 0.45 ? 'ACCEPT' : u < 0.85 ? 'REQUEST_UPGRADE' : 'RELEASE'
        else action = u < 0.85 ? 'ACCEPT' : 'RELEASE'
      } else if (u > 0.95) action = 'RELEASE'
      if (action === 'RELEASE') {
        const pool = get(db.pools, allocation.seatMatrix, 'SeatMatrix')
        pool.availableSeats += 1
        db.holdings = db.holdings.filter((h) => h.allocation !== allocation._id)
        student.status = student.verificationStatus === 'VERIFIED' ? 'ELIGIBLE' : 'REGISTERED'
        allocation.status = 'RELEASED'
      } else if (action === 'REQUEST_UPGRADE') {
        allocation.status = 'UPGRADE_REQUESTED'
      } else {
        allocation.status = 'ACCEPTED'
        student.status = 'ACCEPTED'
      }
      const event = ({ ACCEPT: 'SEAT_ACCEPTED', RELEASE: 'SEAT_RELEASED', REQUEST_UPGRADE: 'UPGRADE_REQUESTED' } as const)[action]
      audit(db, { type: 'Student', id: student._id }, event, { student: student._id, round: roundId, allocation: allocation._id, summary: `Student action: ${action}` }, `season-decide-${allocation._id.slice(-6)}`)
    }
  })
}

export interface CutoffRow {
  round: number
  college: { _id: string; name: string; location: string; collegeCode: string }
  branch: { _id: string; name: string; programCode: string }
  category: string
  seats: number
  allotted: number
  openingRank: number
  closingRank: number
}

/** Opening and closing ranks per seat pool for each published round. */
export async function localCutoffs(academicYear: number): Promise<CutoffRow[]> {
  const db = await getDb()
  const rows: CutoffRow[] = []
  for (const round of db.rounds.filter((r) => r.academicYear === academicYear && r.status === 'PUBLISHED')) {
    const byPool = new Map<string, number[]>()
    for (const a of db.allocations.filter((x) => x.round === round._id)) {
      const list = byPool.get(a.seatMatrix) ?? []
      list.push(a.rankSnapshot)
      byPool.set(a.seatMatrix, list)
    }
    for (const [poolId, ranks] of byPool) {
      const pool = db.pools.find((p) => p._id === poolId)
      const college = pool && db.colleges.find((c) => c._id === pool.college)
      const branch = pool && db.branches.find((b) => b._id === pool.branch)
      if (!pool || !college || !branch) continue
      rows.push({
        round: round.roundNumber,
        college: { _id: college._id, name: college.name, location: college.location, collegeCode: college.collegeCode },
        branch: { _id: branch._id, name: branch.name, programCode: branch.programCode },
        category: pool.category,
        seats: pool.totalSeats,
        allotted: ranks.length,
        openingRank: Math.min(...ranks),
        closingRank: Math.max(...ranks),
      })
    }
  }
  return rows
}

/** Headline numbers for the public site. */
export async function localSeasonStats(academicYear: number) {
  const db = await getDb()
  const pools = db.pools.filter((p) => p.academicYear === academicYear)
  const active = db.rounds.find((r) => r.academicYear === academicYear && r.status === 'OPEN')
  return {
    candidates: db.students.filter((s) => s.academicYear === academicYear).length,
    verified: db.students.filter((s) => s.academicYear === academicYear && s.verificationStatus === 'VERIFIED').length,
    seats: pools.reduce((n, p) => n + p.totalSeats, 0),
    seatsHeld: db.holdings.filter((h) => h.academicYear === academicYear).length,
    listsLocked: active ? db.preferences.filter((p) => p.round === active._id && p.locked).length : null,
    accepted: db.allocations.filter((a) => a.academicYear === academicYear && a.status === 'ACCEPTED').length,
  }
}

/** A candidate's own profile (E1 has no /me route; used while E1 is local). */
export async function localCandidate(studentId: string) {
  const db = await getDb()
  const s = db.students.find((x) => x._id === studentId)
  return s ? strip(s) : null
}

/** Sample candidates for the sign-in page. */
export async function demoStudents() {
  const db = await getDb()
  return db.students
    .filter((s) => s.sample)
    .map((s) => ({ email: s.email, name: s.name, rank: s.rank, category: s.category, academicYear: s.academicYear, applicationNumber: s.applicationNumber }))
}

/** Read-only lookups for admin screens while E1 is local (E1 has no list-students route). */
export async function localStudents() {
  const db = await getDb()
  return db.students.map(strip)
}

export async function localRuleSets() {
  return (await getDb()).ruleSets
}

// ---------- router ----------

type Handler = (req: MockRequest, params: string[], actor?: Actor) => Promise<{ status?: number; body?: unknown } | unknown>
interface RouteDef {
  method: string
  pattern: RegExp
  auth?: 'any' | 'Student' | 'Admin'
  handler: Handler
}

const json = (body: unknown, status = 200) => ({ status, body, __raw: true })

const routes: RouteDef[] = [
  { method: 'GET', pattern: /^\/health\/live$/, handler: async () => json({ status: 'ok' }) },
  { method: 'GET', pattern: /^\/health\/ready$/, handler: async () => json({ status: 'ready' }) },
  { method: 'POST', pattern: /^\/api\/v1\/auth\/students\/login$/, handler: (r) => login('Student', r.body) },
  { method: 'POST', pattern: /^\/api\/v1\/auth\/admins\/login$/, handler: (r) => login('Admin', r.body) },
  { method: 'POST', pattern: /^\/api\/v1\/auth\/refresh$/, handler: (r) => refresh(r.body) },
  {
    method: 'POST', pattern: /^\/api\/v1\/auth\/logout$/, auth: 'any',
    handler: async (r) => {
      const db = await getDb()
      const { session } = await authenticate(db, r.token)
      session.revokedAt = Date.now()
      persist()
      return json(undefined, 204)
    },
  },
  { method: 'GET', pattern: /^\/api\/v1\/auth\/me$/, auth: 'any', handler: async (_r, _p, actor) => identity(await getDb(), actor!.type, actor!.id) },

  {
    method: 'GET', pattern: /^\/api\/v1\/colleges$/,
    handler: async (r) => {
      const p = paging(r.query, ['academicYear', 'type', 'location'])
      const year = yearQuery(r.query?.academicYear, false)
      const type = r.query?.type
      if (type !== undefined && type !== '' && !['GOVERNMENT', 'AIDED', 'PRIVATE'].includes(String(type))) throw invalid()
      const location = r.query?.location ? String(r.query.location) : undefined
      const db = await getDb()
      const rows = db.colleges.filter((c) => c.isActive && (!year || c.matrixListings.some((m) => m.academicYear === year)) && (!type || c.type === type) && (!location || c.location === location))
      return pageOf(rows, p)
    },
  },
  {
    method: 'GET', pattern: /^\/api\/v1\/colleges\/([^/]+)$/,
    handler: async (_r, [id]) => {
      const college = get((await getDb()).colleges, id, 'College')
      need(college.isActive, 'NOT_FOUND', 'College was not found', 404)
      return college
    },
  },
  {
    method: 'GET', pattern: /^\/api\/v1\/colleges\/([^/]+)\/branches$/,
    handler: async (r, [id]) => {
      const p = paging(r.query)
      const db = await getDb()
      const college = get(db.colleges, id, 'College')
      need(college.isActive, 'NOT_FOUND', 'College was not found', 404)
      return pageOf(db.branches.filter((b) => b.college === id && b.isActive).sort((a, b) => a.programCode.localeCompare(b.programCode)), p)
    },
  },
  {
    method: 'GET', pattern: /^\/api\/v1\/seat-pools$/,
    handler: async (r) => {
      const p = paging(r.query, ['academicYear', 'college', 'branch', 'category'])
      const year = yearQuery(r.query?.academicYear, true)
      const { college, branch, category } = r.query ?? {}
      if ((college && !isId(college)) || (branch && !isId(branch)) || (category && !isCode(category))) throw invalid()
      const db = await getDb()
      const rows = db.pools
        .filter((pool) => pool.academicYear === year && (!college || pool.college === college) && (!branch || pool.branch === branch) && (!category || pool.category === String(category).toUpperCase()))
        .sort((a, b) => a._id.localeCompare(b._id))
        .map((pool) => poolView(db, pool))
        .filter(Boolean)
      return pageOf(rows, p)
    },
  },
  {
    method: 'GET', pattern: /^\/api\/v1\/rounds$/,
    handler: async (r) => {
      const p = paging(r.query, ['academicYear'])
      const year = yearQuery(r.query?.academicYear, true)
      const db = await getDb()
      return pageOf(db.rounds.filter((x) => x.academicYear === year).sort((a, b) => a.roundNumber - b.roundNumber).map(publicRound), p)
    },
  },
  { method: 'GET', pattern: /^\/api\/v1\/rounds\/([^/]+)$/, handler: async (_r, [id]) => publicRound(get((await getDb()).rounds, id, 'Round')) },

  { method: 'GET', pattern: /^\/api\/v1\/me\/rounds\/([^/]+)\/preferences$/, auth: 'Student', handler: (_r, [id], a) => getPreferences(a!, id) },
  { method: 'PUT', pattern: /^\/api\/v1\/me\/rounds\/([^/]+)\/preferences$/, auth: 'Student', handler: (r, [id], a) => savePreferences(a!, id, r.body, r.requestId) },
  { method: 'POST', pattern: /^\/api\/v1\/me\/rounds\/([^/]+)\/preferences\/lock$/, auth: 'Student', handler: (r, [id], a) => lockPreferences(a!, id, r.requestId) },
  { method: 'GET', pattern: /^\/api\/v1\/me\/rounds\/([^/]+)\/result$/, auth: 'Student', handler: (_r, [id], a) => result(a!, a!.id, id) },
  { method: 'GET', pattern: /^\/api\/v1\/me\/allocations$/, auth: 'Student', handler: (r, _p, a) => history(a!, a!.id, r.query) },
  { method: 'POST', pattern: /^\/api\/v1\/me\/allocations\/([^/]+)\/decisions$/, auth: 'Student', handler: (r, [id], a) => decide(a!, id, r.body, r.requestId) },

  { method: 'POST', pattern: /^\/api\/v1\/admin\/students$/, auth: 'Admin', handler: async (r, _p, a) => json(await createStudent(a!, r.body, r.requestId), 201) },
  { method: 'PATCH', pattern: /^\/api\/v1\/admin\/students\/([^/]+)\/verification$/, auth: 'Admin', handler: (r, [id], a) => verifyStudent(a!, id, r.body, r.requestId) },
  { method: 'POST', pattern: /^\/api\/v1\/admin\/colleges$/, auth: 'Admin', handler: async (r, _p, a) => json(await createCollege(a!, r.body), 201) },
  { method: 'POST', pattern: /^\/api\/v1\/admin\/branches$/, auth: 'Admin', handler: async (r, _p, a) => json(await createBranch(a!, r.body), 201) },
  { method: 'POST', pattern: /^\/api\/v1\/admin\/rule-sets$/, auth: 'Admin', handler: async (r, _p, a) => json(await createRules(a!, r.body, r.requestId), 201) },
  { method: 'PUT', pattern: /^\/api\/v1\/admin\/seat-pools$/, auth: 'Admin', handler: (r, _p, a) => configurePool(a!, r.body, r.requestId) },
  { method: 'POST', pattern: /^\/api\/v1\/admin\/rounds$/, auth: 'Admin', handler: async (r, _p, a) => json(await createRound(a!, r.body, r.requestId), 201) },
  { method: 'PATCH', pattern: /^\/api\/v1\/admin\/rounds\/([^/]+)\/status$/, auth: 'Admin', handler: (r, [id], a) => transition(a!, id, r.body, r.requestId) },
  { method: 'GET', pattern: /^\/api\/v1\/admin\/students\/([^/]+)\/rounds\/([^/]+)\/result$/, auth: 'Admin', handler: (_r, [sid, rid], a) => result(a!, sid, rid) },
  { method: 'GET', pattern: /^\/api\/v1\/admin\/students\/([^/]+)\/allocations$/, auth: 'Admin', handler: (r, [sid], a) => history(a!, sid, r.query) },
  { method: 'GET', pattern: /^\/api\/v1\/admin\/audit-events$/, auth: 'Admin', handler: (r, _p, a) => auditHistory(a!, r.query) },
  { method: 'GET', pattern: /^\/api\/v1\/admin\/reconciliation$/, auth: 'Admin', handler: (r, _p, a) => reconcile(a!, r.query) },
]

export async function handleE1(req: MockRequest): Promise<RawResponse> {
  // A short, variable delay keeps loading states honest in the demo.
  await new Promise((resolve) => setTimeout(resolve, 60 + Math.random() * 140))
  try {
    const route = routes.find((r) => r.method === req.method && r.pattern.test(req.path))
    if (!route) throw new ServiceError('NOT_FOUND', 'Endpoint was not found', 404)
    const params = req.path.match(route.pattern)!.slice(1)
    for (const p of params) need(isId(p), 'INVALID_INPUT', 'Request fields do not match the API schema', 400)
    let actor: Actor | undefined
    if (route.auth) {
      const db = await getDb()
      actor = (await authenticate(db, req.token)).actor
      if (route.auth !== 'any') need(actor.type === route.auth, 'FORBIDDEN', 'This account cannot use this route', 403)
    }
    const out = await route.handler(req, params, actor)
    if (out && typeof out === 'object' && '__raw' in out) {
      const raw = out as unknown as { status: number; body: unknown }
      return { status: raw.status, body: raw.body, requestId: req.requestId }
    }
    return { status: 200, body: out, requestId: req.requestId }
  } catch (error) {
    if (error instanceof ServiceError) return { status: error.status, body: { error: { code: error.code, message: error.message, requestId: req.requestId } }, requestId: req.requestId }
    return { status: 500, body: { error: { code: 'INTERNAL_ERROR', message: 'Request failed', requestId: req.requestId } }, requestId: req.requestId }
  }
}

