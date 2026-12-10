// Local replica of E1's data, persisted in localStorage. A practice season:
// the 229 official colleges, twelve of which carry this year's seats across
// 66 programmes, one rule set, three rounds on a compressed calendar and 1,500
// candidates. Candidates and seat numbers are illustrative, not KEA data.
import officialColleges from './data/official-colleges.json'
import type {
  Allocation, AuditEvent, Branch, College, PreferenceList, Round, RoundResult, RuleSet, Student,
} from '../api/types'

export const SEED_CATEGORIES = ['OPEN', 'OBC', 'SC', 'ST', 'EWS'] as const
export const DEMO_STUDENT_PASSWORD = 'demo-student-2026'
export const DEMO_ADMIN_EMAIL = 'authority@counseldesk.example'
export const DEMO_ADMIN_PASSWORD = 'demo-admin-2026'

export interface PoolDoc {
  _id: string
  academicYear: number
  college: string
  branch: string
  category: string
  totalSeats: number
  availableSeats: number
}

export interface StudentDoc extends Student {
  passwordDigest: string
  /** A sample candidate offered on the sign-in page; the season never acts for them. */
  sample?: boolean
}

export interface AdminDoc {
  _id: string
  name: string
  email: string
  role: 'SUPER_ADMIN' | 'COUNSELLING_ADMIN' | 'AUDITOR'
  status: 'ACTIVE' | 'SUSPENDED'
  passwordDigest: string
}

export interface RoundDoc extends Round {
  ruleSet: string
  managedBy: string
}

export interface ResultDoc extends Omit<RoundResult, 'allocation'> {
  allocation?: string
}

export interface HoldingDoc {
  _id: string
  student: string
  academicYear: number
  allocation: string
}

export interface SessionDoc {
  id: string
  accountType: 'Student' | 'Admin'
  account: string
  accessHash: string
  accessExpiresAt: number
  expiresAt: number
  revokedAt?: number
  /** refresh token digest -> consumed? */
  refresh: Record<string, boolean>
}

export interface Db {
  version: 1
  seededAt: string
  colleges: College[]
  branches: Branch[]
  pools: PoolDoc[]
  ruleSets: RuleSet[]
  rounds: RoundDoc[]
  students: StudentDoc[]
  admins: AdminDoc[]
  preferences: PreferenceList[]
  allocations: Allocation[]
  holdings: HoldingDoc[]
  results: ResultDoc[]
  audit: AuditEvent[]
  sessions: SessionDoc[]
}

const KEY = 'counseldesk.fallback.e1.v3'

// ---------- ids and digests ----------

let counter = Math.floor(Math.random() * 0xffffff)
export function objectId(): string {
  const time = Math.floor(Date.now() / 1000).toString(16).padStart(8, '0')
  const random = Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => b.toString(16).padStart(2, '0')).join('')
  counter = (counter + 1) % 0xffffff
  return time + random + counter.toString(16).padStart(6, '0')
}

export function token(bytes: number): string {
  const raw = crypto.getRandomValues(new Uint8Array(bytes))
  return btoa(String.fromCharCode(...raw)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function digest(value: string): Promise<string> {
  const buffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('')
}

// ---------- seed ----------

/** Deterministic PRNG so every fresh season is the same. */
export function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Official colleges that carry this practice season's seats, most sought-after first. */
export const SEAT_COLLEGES = [
  'KA2026_C_086', 'KA2026_B_001', 'KA2026_B_007', 'KA2026_C_128', 'KA2026_B_008', 'KA2026_C_022',
  'KA2026_C_043', 'KA2026_B_003', 'KA2026_B_004', 'KA2026_A_017', 'KA2026_A_005', 'KA2026_B_002',
]

/** Programmes, most sought-after first. */
export const PROGRAMMES: [code: string, name: string][] = [
  ['CS', 'Computer Science and Engineering'],
  ['AI', 'Artificial Intelligence and Machine Learning'],
  ['IS', 'Information Science and Engineering'],
  ['EC', 'Electronics and Communication Engineering'],
  ['EE', 'Electrical and Electronics Engineering'],
  ['ME', 'Mechanical Engineering'],
  ['CV', 'Civil Engineering'],
]

/** Seats per programme in each category pool (13 per programme). */
const POOL_SEATS: Record<string, number> = { OPEN: 6, OBC: 3, EWS: 1, SC: 2, ST: 1 }

/** Practice season pacing: choice filling, then allocation, then the decision window. */
export const SEASON = { choiceFillingMs: 10 * 60_000, decisionWindowMs: 8 * 60_000 }

const firstNames = ['Aarav', 'Aditi', 'Arjun', 'Ananya', 'Bhavana', 'Chetan', 'Deepa', 'Dhruv', 'Gagan', 'Harini', 'Ishaan', 'Kavya', 'Karthik', 'Keerthana', 'Manoj', 'Meghana', 'Nikhil', 'Nithya', 'Pavan', 'Pooja', 'Prajwal', 'Rakshitha', 'Rohan', 'Sahana', 'Sandeep', 'Shreya', 'Sneha', 'Suhas', 'Tejas', 'Varsha', 'Vinay', 'Yashas', 'Ayesha', 'Imran', 'Joseph', 'Mary', 'Farhan', 'Spoorthi', 'Abhishek', 'Lavanya']
const lastNames = ['Gowda', 'Rao', 'Naik', 'Hegde', 'Shetty', 'Kulkarni', 'Patil', 'Reddy', 'Bhat', 'Iyer', 'Murthy', 'Desai', 'Joshi', 'Kumar', 'Pai', 'Nayak', 'Kamath', 'Prasad', 'Shenoy', 'Khan', 'D\'Souza', 'Hiremath']
const CATEGORY_SHARE: [string, number][] = [['OPEN', 0.45], ['OBC', 0.3], ['SC', 0.14], ['ST', 0.06], ['EWS', 0.05]]
/** Ranks of the sample candidates offered on the sign-in page. */
export const SAMPLE_RANKS = [14, 163, 412, 688, 1120]
const SAMPLE_CATEGORIES = ['OPEN', 'OBC', 'SC', 'OPEN', 'ST']
const CANDIDATES = 1500

async function seed(): Promise<Db> {
  const academicYear = 2026
  const now = Date.now()
  const iso = new Date(now).toISOString()
  const studentDigest = await digest(DEMO_STUDENT_PASSWORD)
  const adminDigest = await digest(DEMO_ADMIN_PASSWORD)
  const random = mulberry32(2026)

  const colleges: College[] = (officialColleges as Omit<College, '_id' | 'isActive'>[]).map((c) => ({
    ...c,
    _id: objectId(),
    matrixListings: c.matrixListings ?? [],
    isActive: true,
    createdAt: iso,
    updatedAt: iso,
  }))
  const branches: Branch[] = []
  const pools: PoolDoc[] = []
  SEAT_COLLEGES.forEach((code, tier) => {
    const college = colleges.find((c) => c.collegeCode === code)
    if (!college) return
    const offered = tier < 6 ? PROGRAMMES : PROGRAMMES.filter(([p]) => ['CS', 'EC', 'ME', 'CV'].includes(p))
    for (const [programCode, name] of offered) {
      const branch: Branch = { _id: objectId(), college: college._id, name, programCode, programType: 'BE', department: name, durationYears: 4, isActive: true }
      branches.push(branch)
      for (const category of SEED_CATEGORIES) {
        pools.push({ _id: objectId(), academicYear, college: college._id, branch: branch._id, category, totalSeats: POOL_SEATS[category], availableSeats: POOL_SEATS[category] })
      }
    }
  })
  colleges.sort((a, b) => a.name.localeCompare(b.name))

  const admin: AdminDoc = { _id: objectId(), name: 'Counselling Authority', email: DEMO_ADMIN_EMAIL, role: 'COUNSELLING_ADMIN', status: 'ACTIVE', passwordDigest: adminDigest }
  const rules: RuleSet = {
    _id: objectId(),
    academicYear,
    version: 1,
    name: 'Engineering counselling rules 2026',
    seatCategories: SEED_CATEGORIES.map((category) => ({
      category,
      allowedStudentCategories: category === 'OPEN' ? [...SEED_CATEGORIES] : [category],
      requiredEligibilityGroups: category === 'OPEN' ? [] : ['CATEGORY_VERIFIED'],
      requiresVerification: category !== 'OPEN',
    })),
  }

  // Round 1 opens straight away; each round is choice filling, a short
  // allocation run, then the decision window. The next round opens when the
  // previous decision window closes.
  const span = SEASON.choiceFillingMs + SEASON.decisionWindowMs
  const rounds: RoundDoc[] = [1, 2, 3].map((roundNumber) => {
    const start = now - 1000 + (roundNumber - 1) * span
    return {
      _id: objectId(),
      academicYear,
      roundNumber,
      name: roundNumber === 3 ? 'Extended round' : `Round ${roundNumber}`,
      ruleSet: rules._id,
      managedBy: admin._id,
      startDate: new Date(start).toISOString(),
      preferenceDeadline: new Date(start + SEASON.choiceFillingMs).toISOString(),
      endDate: new Date(start + span).toISOString(),
      status: 'DRAFT',
      allowUpgrade: roundNumber < 3,
      allowRelease: true,
    }
  })

  const students: StudentDoc[] = []
  for (let index = 0; index < CANDIDATES; index++) {
    const rank = index + 1
    const sample = SAMPLE_RANKS.indexOf(rank)
    let category = 'OPEN'
    let roll = random()
    for (const [code, share] of CATEGORY_SHARE) {
      if (roll < share) { category = code; break }
      roll -= share
    }
    const v = random()
    const verificationStatus = sample >= 0 || v < 0.93 ? 'VERIFIED' : v < 0.98 ? 'PENDING' : 'REJECTED'
    if (sample >= 0) category = SAMPLE_CATEGORIES[sample]
    const first = firstNames[Math.floor(random() * firstNames.length)]
    const last = lastNames[Math.floor(random() * lastNames.length)]
    const appNo = `CD26${String(100000 + ((index * 7919) % 900000)).padStart(6, '0')}`
    students.push({
      _id: objectId(),
      applicationNumber: appNo,
      academicYear,
      name: `${first} ${last}`,
      dateOfBirth: new Date(Date.UTC(academicYear - 18, Math.floor(random() * 12), 1 + Math.floor(random() * 28))).toISOString(),
      email: `${first}.${last}.${appNo.slice(-4)}`.toLowerCase().replace(/[^a-z0-9.]/g, '') + '@candidate.counseldesk.example',
      passwordDigest: studentDigest,
      rank,
      category,
      eligibilityGroups: verificationStatus === 'VERIFIED' && category !== 'OPEN' ? ['CATEGORY_VERIFIED'] : [],
      verificationStatus,
      status: verificationStatus === 'VERIFIED' ? 'ELIGIBLE' : 'REGISTERED',
      ...(sample >= 0 ? { sample: true } : {}),
    })
  }

  return {
    version: 1,
    seededAt: iso,
    colleges,
    branches,
    pools,
    ruleSets: [rules],
    rounds,
    students,
    admins: [admin],
    preferences: [],
    allocations: [],
    holdings: [],
    results: [],
    audit: [],
    sessions: [],
  }
}

// ---------- persistence ----------

let db: Db | null = null
let loading: Promise<Db> | null = null
let saveTimer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

/** Keep the stored audit trail bounded; a full season writes thousands of events. */
const AUDIT_KEPT = 3000

// The season outgrows localStorage's ~5 MB as plain JSON, so it is stored
// gzipped (about a fifth of the size) and base64-encoded.
async function encode(value: Db): Promise<string> {
  const stream = new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return 'gz:' + btoa(binary)
}

async function decode(raw: string): Promise<Db | null> {
  try {
    if (!raw.startsWith('gz:')) return null
    const bytes = Uint8Array.from(atob(raw.slice(3)), (c) => c.charCodeAt(0))
    const text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
    const parsed = JSON.parse(text) as Db
    return parsed.version === 1 ? parsed : null
  } catch {
    return null
  }
}

async function load(): Promise<Db | null> {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? await decode(raw) : null
  } catch {
    return null
  }
}

export async function getDb(): Promise<Db> {
  if (db) return db
  loading ??= (async () => {
    db = (await load()) ?? (await seed())
    void persistNow()
    return db
  })()
  return loading
}

let writing: Promise<void> = Promise.resolve()
let warned = false
function persistNow(): Promise<void> {
  if (!db) return writing
  if (db.audit.length > AUDIT_KEPT) db.audit = db.audit.slice(-AUDIT_KEPT)
  const snapshot = db
  writing = writing.then(async () => {
    try {
      localStorage.setItem(KEY, await encode(snapshot))
    } catch (error) {
      if (!warned) console.warn('[season] could not save the practice season; it keeps running in memory', error)
      warned = true
    }
  })
  return writing
}

/** Call after every mutation; writes are batched. */
export function persist() {
  // Throttled, not debounced: an allotment run writes every tick, and a
  // debounce would hold every write back until the run ends.
  saveTimer ??= setTimeout(() => {
    saveTimer = undefined
    void persistNow()
  }, 400)
  listeners.forEach((fn) => fn())
}

// Another tab changed the season: pick up its copy. Flush before leaving.
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    clearTimeout(saveTimer)
    saveTimer = undefined
    void persistNow()
  })
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY || !event.newValue) return
    void decode(event.newValue).then((next) => {
      if (!next) return
      db = next
      loading = Promise.resolve(next)
      listeners.forEach((fn) => fn())
    })
  })
}

export function onDbChange(fn: () => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export async function resetDb() {
  clearTimeout(saveTimer)
  saveTimer = undefined
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
  db = await seed()
  loading = Promise.resolve(db)
  await persistNow()
  listeners.forEach((fn) => fn())
}

/** Run a mutation as one unit: on error the store is restored, like E1's transactions. */
export async function transaction<T>(fn: (db: Db) => T | Promise<T>): Promise<T> {
  const current = await getDb()
  const before = structuredClone(current)
  try {
    const result = await fn(current)
    persist()
    return result
  } catch (error) {
    db = before
    loading = Promise.resolve(before)
    throw error
  }
}
