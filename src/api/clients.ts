import { authed } from './session'
import { send } from './transport'
import type {
  Allocation, AuditEvent, Branch, College, DecisionAction, E2FailedJob, E2Result, E2RoundStatus, E3Context,
  E3Result, E3ResultsPage, E3RoundSummary, Page, PreferenceList, Reconciliation, Round, RoundResult, RuleSet,
  RoundStatus, SeatPool, Student,
} from './types'

type Paging = { page?: number; limit?: number }

// ---------- E1 public ----------
export const catalogue = {
  colleges: (q: Paging & { academicYear?: number; type?: string; location?: string } = {}) =>
    send<Page<College>>('e1', { method: 'GET', path: '/api/v1/colleges', query: q }),
  college: (id: string) => send<College>('e1', { method: 'GET', path: `/api/v1/colleges/${id}` }),
  branches: (collegeId: string, q: Paging = {}) =>
    send<Page<Branch>>('e1', { method: 'GET', path: `/api/v1/colleges/${collegeId}/branches`, query: q }),
  seatPools: (q: Paging & { academicYear: number; college?: string; branch?: string; category?: string }) =>
    send<Page<SeatPool>>('e1', { method: 'GET', path: '/api/v1/seat-pools', query: q }),
  rounds: (q: Paging & { academicYear: number }) => send<Page<Round>>('e1', { method: 'GET', path: '/api/v1/rounds', query: q }),
  round: (id: string) => send<Round>('e1', { method: 'GET', path: `/api/v1/rounds/${id}` }),
}

/** Walk every page of an E1 list (limit 100 per page). */
export async function allPages<T>(fetchPage: (page: number) => Promise<{ data: Page<T> }>, max = 50): Promise<T[]> {
  const out: T[] = []
  for (let page = 1; page <= max; page++) {
    const { data } = await fetchPage(page)
    out.push(...data.items)
    if (!data.hasMore) break
  }
  return out
}

// ---------- E1 student ----------
export const student = {
  preferences: (roundId: string) => authed<PreferenceList>('student', { method: 'GET', path: `/api/v1/me/rounds/${roundId}/preferences` }),
  savePreferences: (roundId: string, choices: { college: string; branch: string }[], expectedVersion?: number) =>
    authed<PreferenceList>('student', { method: 'PUT', path: `/api/v1/me/rounds/${roundId}/preferences`, body: expectedVersion === undefined ? { choices } : { choices, expectedVersion } }),
  lock: (roundId: string) => authed<PreferenceList>('student', { method: 'POST', path: `/api/v1/me/rounds/${roundId}/preferences/lock` }),
  result: (roundId: string) => authed<RoundResult>('student', { method: 'GET', path: `/api/v1/me/rounds/${roundId}/result` }),
  allocations: (q: Paging = {}) => authed<Page<Allocation>>('student', { method: 'GET', path: '/api/v1/me/allocations', query: q }),
  decide: (allocationId: string, roundId: string, action: DecisionAction) =>
    authed<Allocation>('student', { method: 'POST', path: `/api/v1/me/allocations/${allocationId}/decisions`, body: { roundId, action } }),
}

// ---------- E1 admin ----------
export const admin = {
  createStudent: (data: Record<string, unknown>, password: string) =>
    authed<Student>('admin', { method: 'POST', path: '/api/v1/admin/students', body: { data, password } }),
  verifyStudent: (studentId: string, verificationStatus: string, eligibilityGroups: string[]) =>
    authed<Student>('admin', { method: 'PATCH', path: `/api/v1/admin/students/${studentId}/verification`, body: { verificationStatus, eligibilityGroups } }),
  createCollege: (data: Record<string, unknown>) => authed<College>('admin', { method: 'POST', path: '/api/v1/admin/colleges', body: { data } }),
  createBranch: (data: Record<string, unknown>) => authed<Branch>('admin', { method: 'POST', path: '/api/v1/admin/branches', body: { data } }),
  createRuleSet: (data: Record<string, unknown>) => authed<RuleSet>('admin', { method: 'POST', path: '/api/v1/admin/rule-sets', body: { data } }),
  configurePool: (data: { academicYear: number; college: string; branch: string; category: string; totalSeats: number }) =>
    authed<Record<string, unknown>>('admin', { method: 'PUT', path: '/api/v1/admin/seat-pools', body: { data } }),
  createRound: (data: Record<string, unknown>) => authed<Round>('admin', { method: 'POST', path: '/api/v1/admin/rounds', body: { data } }),
  transition: (roundId: string, status: RoundStatus) =>
    authed<Round>('admin', { method: 'PATCH', path: `/api/v1/admin/rounds/${roundId}/status`, body: { status } }),
  studentResult: (studentId: string, roundId: string) =>
    authed<RoundResult>('admin', { method: 'GET', path: `/api/v1/admin/students/${studentId}/rounds/${roundId}/result` }),
  studentAllocations: (studentId: string, q: Paging = {}) =>
    authed<Page<Allocation>>('admin', { method: 'GET', path: `/api/v1/admin/students/${studentId}/allocations`, query: q }),
  audit: (q: Paging & { academicYear: number }) => authed<Page<AuditEvent>>('admin', { method: 'GET', path: '/api/v1/admin/audit-events', query: q }),
  reconciliation: (academicYear: number) =>
    authed<Reconciliation>('admin', { method: 'GET', path: '/api/v1/admin/reconciliation', query: { academicYear } }),
}

// ---------- E2 ----------
export const e2 = {
  rounds: () => send<E2RoundStatus[]>('e2', { method: 'GET', path: '/api/v1/rounds' }),
  round: (n: number) => send<E2RoundStatus>('e2', { method: 'GET', path: `/api/v1/rounds/${n}` }),
  start: (n: number) => send<E2RoundStatus>('e2', { method: 'POST', path: `/api/v1/rounds/${n}/start` }),
  cancel: (n: number) => send<E2RoundStatus>('e2', { method: 'POST', path: `/api/v1/rounds/${n}/cancel` }),
  results: (n: number, offset = 0, limit = 100) =>
    send<E2Result[]>('e2', { method: 'GET', path: `/api/v1/rounds/${n}/results`, query: { offset, limit } }),
  failed: () => send<E2FailedJob[]>('e2', { method: 'GET', path: '/api/v1/jobs/failed' }),
  release: (body: { studentId: string; round: number; poolId: string }) =>
    send<{ released: boolean }>('e2', { method: 'POST', path: '/api/v1/seats/release', body }, { passThrough501: true }),
  upgrade: (body: { studentId: string; round: number; oldPool: string; newPool: string }) =>
    send<{ upgraded: boolean }>('e2', { method: 'POST', path: '/api/v1/seats/upgrade', body }, { passThrough501: true }),
}

// ---------- E3 ----------
export const e3 = {
  allocate: (context: E3Context) => send<E3Result>('e3', { method: 'POST', path: '/api/v1/allocate', body: context }),
  loadContext: (n: number, context: E3Context) => send<E3RoundSummary>('e3', { method: 'PUT', path: `/api/v1/rounds/${n}/context`, body: context }),
  summary: (n: number) => send<E3RoundSummary>('e3', { method: 'GET', path: `/api/v1/rounds/${n}` }),
  results: (n: number, offset = 0, limit = 100) =>
    send<E3ResultsPage>('e3', { method: 'GET', path: `/api/v1/rounds/${n}/results`, query: { offset, limit } }),
  clear: (n: number) => send<{ round: number; cleared: boolean }>('e3', { method: 'DELETE', path: `/api/v1/rounds/${n}` }),
}
