// Shapes mirror the engines' real responses. E1 returns Mongo documents
// directly (ObjectIds as 24-hex strings, dates as ISO strings).

export type EngineId = 'e1' | 'e2' | 'e3'

// ---------- E1 ----------
export type RoundStatus = 'DRAFT' | 'OPEN' | 'LOCKED' | 'PROCESSING' | 'COMPLETED' | 'PUBLISHED' | 'FAILED'
export type CollegeType = 'GOVERNMENT' | 'AIDED' | 'PRIVATE'
export type VerificationStatus = 'PENDING' | 'VERIFIED' | 'REJECTED'
export type StudentStatus = 'REGISTERED' | 'ELIGIBLE' | 'ALLOTTED' | 'ACCEPTED' | 'WITHDRAWN'
export type AllocationStatus = 'ALLOTTED' | 'ACCEPTED' | 'UPGRADE_REQUESTED' | 'RELEASED' | 'UPGRADED' | 'CANCELLED'
export type ResultOutcome = 'ALLOTTED' | 'UNALLOCATED' | 'FAILED'
export type DecisionAction = 'ACCEPT' | 'RELEASE' | 'REQUEST_UPGRADE'
export type AdminRole = 'SUPER_ADMIN' | 'COUNSELLING_ADMIN' | 'AUDITOR'

export interface Page<T> {
  items: T[]
  page: number
  limit: number
  hasMore: boolean
}

export interface MatrixListing {
  entryId: string
  sourceId: string
  academicYear: number
  annexure: string
  serialNumber: number
  pdfPage: number
}

export interface College {
  _id: string
  collegeCode: string
  name: string
  location: string
  type: CollegeType
  address?: string
  state?: string
  institutionKind?: string
  autonomous?: boolean
  minorityInstitution?: boolean
  womenOnly?: boolean
  website?: string
  matrixListings: MatrixListing[]
  isActive: boolean
  createdAt?: string
  updatedAt?: string
}

export interface Branch {
  _id: string
  college: string
  name: string
  programCode: string
  programType: string
  department: string
  durationYears: number
  isActive: boolean
}

export interface SeatPool {
  _id: string
  academicYear: number
  college: College
  branch: Branch
  category: string
  totalSeats: number
  availableSeats: number
}

export interface Round {
  _id: string
  academicYear: number
  roundNumber: number
  name: string
  startDate: string
  preferenceDeadline: string
  endDate: string
  status: RoundStatus
  allowUpgrade: boolean
  allowRelease: boolean
  publishedAt?: string
  ruleSet?: string
}

export interface PreferenceChoice {
  _id?: string
  college: string
  branch: string
  preferenceOrder: number
}

export interface PreferenceList {
  _id: string
  student: string
  round: string
  academicYear: number
  choices: PreferenceChoice[]
  locked: boolean
  submittedAt?: string
  lockedAt?: string
  __v: number
}

export interface Allocation {
  _id: string
  student: string
  round: string
  academicYear: number
  seatMatrix: string
  preference: string
  preferenceOrder: number
  rankSnapshot: number
  status: AllocationStatus
  previousAllocation?: string
  allocatedAt: string
}

export interface RoundResult {
  _id: string
  student: string
  round: string
  academicYear: number
  outcome: ResultOutcome
  allocation?: Allocation
  reason: string
  processedAt: string
}

export interface Account {
  id: string
  name: string
  email: string
  type: 'Student' | 'Admin'
  role?: AdminRole
  academicYear?: number
  applicationNumber?: string
}

export interface LoginResponse {
  accessToken: string
  refreshToken: string
  tokenType: 'Bearer'
  accessExpiresAt: string
  refreshExpiresAt: string
  account: Account
}

export interface Student {
  _id: string
  applicationNumber: string
  academicYear: number
  name: string
  email: string
  dateOfBirth: string
  rank: number
  category: string
  eligibilityGroups: string[]
  verificationStatus: VerificationStatus
  status: StudentStatus
}

export interface SeatCategoryRule {
  category: string
  allowedStudentCategories: string[]
  requiredEligibilityGroups: string[]
  requiresVerification: boolean
}

export interface RuleSet {
  _id: string
  academicYear: number
  version: number
  name: string
  seatCategories: SeatCategoryRule[]
}

export type AuditAction =
  | 'PREFERENCES_SAVED' | 'PREFERENCES_LOCKED' | 'ALLOCATION_CREATED' | 'SEAT_ACCEPTED' | 'SEAT_RELEASED'
  | 'SEAT_UPGRADED' | 'UPGRADE_REQUESTED' | 'ROUND_RESULT_RECORDED' | 'STUDENT_CREATED' | 'ROUND_STATUS_CHANGED'
  | 'CONFIGURATION_CHANGED' | 'VERIFICATION_CHANGED'

export interface AuditEvent {
  _id: string
  action: AuditAction
  academicYear?: number
  actorType: 'Student' | 'Admin' | 'SYSTEM'
  actor?: string
  student?: string
  round?: string
  allocation?: string
  requestId: string
  summary: string
  occurredAt: string
}

export interface ReconciliationIssue {
  type: 'MISSING_POOL' | 'MISSING_HOLDING' | 'INVALID_HOLDING' | 'CAPACITY_MISMATCH'
  allocation?: string
  holding?: string
  pool?: string
  expected?: number
  actual?: number
}

export interface Reconciliation {
  consistent: boolean
  capacities: { pool: string; total: number; available: number; held: number }[]
  issues: ReconciliationIssue[]
}

// ---------- E2 ----------
export type E2State = 'NOT_STARTED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED'

export interface E2RoundStatus {
  round: number
  state: E2State
  total: number
  processed: number
  allotted: number
  unallocated: number
  failed: number
  queueDepth: number
  error?: string
}

export interface E2Result {
  studentId: string
  outcome: ResultOutcome
  poolId?: string
}

export interface E2FailedJob {
  studentId: string
  round: number
  attempts: number
  error: string
}

// ---------- E3 ----------
export type E3Outcome = 'ALLOTTED' | 'UPGRADED' | 'RETAINED' | 'UNALLOCATED' | 'SKIPPED'

export interface E3Facts {
  verticalCategory: string
  rural: boolean
  kannadaMedium: boolean
  govtEligible: boolean
  region: string | null
  specialClaims: string[]
}

export interface E3Candidate {
  id: string
  rank: number
  dateOfBirth?: string
  status: 'ACTIVE' | 'WITHDRAWN'
  facts: E3Facts
  preferencesLocked: boolean
  preferences: { collegeId: string; branchId: string }[]
  currentHolding: null | { poolId: string; upgradeRequested: boolean }
}

export interface E3Pool {
  id: string
  collegeId: string
  branchId: string
  seatCode: string
  totalSeats: number
  availableSeats: number
}

export interface E3RosterEntry {
  code: string
  requires: Partial<{
    verticalCategory: string[]
    region: string[]
    specialClaims: string[]
    rural: boolean
    kannadaMedium: boolean
    govtEligible: boolean
  }>
}

export interface E3Context {
  roundId: string
  academicYear: string
  snapshotId?: string
  ruleSet: { id: string; version: string; strategy: 'ORDERED_FIRST_FIT'; inventoryMode: 'DISJOINT_POOLS'; roster: E3RosterEntry[] }
  seatPools: E3Pool[]
  candidates: E3Candidate[]
}

export interface E3Seat {
  poolId: string
  collegeId: string
  branchId: string
  seatCode: string
  preferenceIndex: number | null
  rosterPosition: number
}

export interface E3Decision {
  candidateId: string
  rank: number
  outcome: E3Outcome
  reason: string
  seat: E3Seat | null
  previousSeat: E3Seat | null
}

export interface E3Result {
  roundId: string
  academicYear: string
  ruleSetId: string
  ruleSetVersion: string
  snapshotId: string | null
  decisions: E3Decision[]
  seatPools: E3Pool[]
  counters: {
    candidates: number
    byOutcome: Record<E3Outcome, number>
    seatsConsumed: number
    seatsReleased: number
  }
}

export interface E3RoundSummary {
  round: number
  roundId: string
  snapshotId: string | null
  ruleSetId: string
  ruleSetVersion: string
  jobs: number
  counters: E3Result['counters']
}

export interface E3ResultsPage {
  total: number
  offset: number
  limit: number
  items: E3Decision[]
}
