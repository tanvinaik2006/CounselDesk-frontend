// Local replica of E1's data, persisted in localStorage. Seeded exactly like
// E1's `npm run seed:counselling`: 229 official colleges (no programmes),
// two synthetic colleges with three branches each, five category pools of
// five seats per branch (150 seats), one rule set, three DRAFT rounds and
// 250 synthetic students. All of it is synthetic demo data.
import officialColleges from './data/official-colleges.json'
import type {
  Allocation, AuditEvent, Branch, College, PreferenceList, Round, RoundResult, RuleSet, Student,
} from '../api/types'

export const SEED_CATEGORIES = ['OPEN', 'OBC', 'SC', 'ST', 'EWS'] as const
export const DEMO_STUDENT_PASSWORD = 'demo-student-2026'
export const DEMO_ADMIN_EMAIL = 'demo.admin@counseldesk.example.test'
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

const KEY = 'counseldesk.fallback.e1.v1'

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

const firstNames = ['Aarav', 'Aditi', 'Arjun', 'Ananya', 'Dev', 'Diya', 'Ishaan', 'Isha', 'Kabir', 'Kavya', 'Krish', 'Meera', 'Neel', 'Nisha', 'Pranav', 'Priya', 'Rohan', 'Riya', 'Sahil', 'Sana', 'Shaurya', 'Shreya', 'Tanay', 'Tara', 'Vihaan', 'Vidya', 'Yash', 'Zoya', 'Aditya', 'Avni']
const lastNames = ['Sharma', 'Patel', 'Rao', 'Naik', 'Iyer', 'Shah', 'Reddy', 'Joshi', 'Verma', 'Nair']

async function seed(): Promise<Db> {
  const academicYear = 2026
  const now = new Date()
  const iso = now.toISOString()
  const studentDigest = await digest(DEMO_STUDENT_PASSWORD)
  const adminDigest = await digest(DEMO_ADMIN_PASSWORD)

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
  for (let n = 1; n <= 2; n++) {
    const college: College = {
      _id: objectId(),
      collegeCode: `SYNTH_COLLEGE_${n}`,
      name: `Synthetic Engineering College ${n}`,
      location: `Demo City ${n}`,
      type: n === 1 ? 'GOVERNMENT' : 'PRIVATE',
      matrixListings: [],
      isActive: true,
      createdAt: iso,
      updatedAt: iso,
    }
    colleges.push(college)
    for (const [programCode, name] of [['CSE', 'Computer Science'], ['ECE', 'Electronics'], ['ME', 'Mechanical Engineering']]) {
      const branch: Branch = { _id: objectId(), college: college._id, name, programCode, programType: 'BE', department: name, durationYears: 4, isActive: true }
      branches.push(branch)
      for (const category of SEED_CATEGORIES) {
        pools.push({ _id: objectId(), academicYear, college: college._id, branch: branch._id, category, totalSeats: 5, availableSeats: 5 })
      }
    }
  }
  colleges.sort((a, b) => a.name.localeCompare(b.name))

  const admin: AdminDoc = { _id: objectId(), name: 'Synthetic Counselling Administrator', email: DEMO_ADMIN_EMAIL, role: 'COUNSELLING_ADMIN', status: 'ACTIVE', passwordDigest: adminDigest }
  const rules: RuleSet = {
    _id: objectId(),
    academicYear,
    version: 1,
    name: 'Synthetic counselling rules',
    seatCategories: SEED_CATEGORIES.map((category) => ({
      category,
      allowedStudentCategories: category === 'OPEN' ? [...SEED_CATEGORIES] : [category],
      requiredEligibilityGroups: category === 'OPEN' ? [] : ['DEMO_LOCAL'],
      requiresVerification: category !== 'OPEN',
    })),
  }
  const day = 86_400_000
  const rounds: RoundDoc[] = [1, 2, 3].map((roundNumber) => {
    const offset = (roundNumber - 1) * 4 * day
    return {
      _id: objectId(),
      academicYear,
      roundNumber,
      name: `Round ${roundNumber}`,
      ruleSet: rules._id,
      managedBy: admin._id,
      startDate: new Date(now.getTime() + offset).toISOString(),
      preferenceDeadline: new Date(now.getTime() + offset + day).toISOString(),
      endDate: new Date(now.getTime() + offset + 3 * day).toISOString(),
      status: 'DRAFT',
      allowUpgrade: roundNumber < 3,
      allowRelease: true,
    }
  })

  const students: StudentDoc[] = []
  for (let index = 0; index < 250; index++) {
    const number = String(index + 1).padStart(4, '0')
    const bucket = Math.floor(index / SEED_CATEGORIES.length) % 10
    const verificationStatus = bucket < 8 ? 'VERIFIED' : bucket === 8 ? 'PENDING' : 'REJECTED'
    students.push({
      _id: objectId(),
      applicationNumber: `SYNTH${academicYear}-${number}`,
      academicYear,
      name: `${firstNames[index % firstNames.length]} ${lastNames[Math.floor(index / firstNames.length) % lastNames.length]}`,
      dateOfBirth: new Date(Date.UTC(academicYear - 18 - (index % 3), index % 12, (index % 28) + 1)).toISOString(),
      email: `student.${academicYear}.${number}@counseldesk.example.test`,
      passwordDigest: studentDigest,
      rank: index + 1,
      category: SEED_CATEGORIES[index % SEED_CATEGORIES.length],
      eligibilityGroups: verificationStatus === 'VERIFIED' ? ['DEMO_LOCAL'] : [],
      verificationStatus,
      status: verificationStatus === 'VERIFIED' ? 'ELIGIBLE' : 'REGISTERED',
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

function load(): Db | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Db
    return parsed.version === 1 ? parsed : null
  } catch {
    return null
  }
}

export async function getDb(): Promise<Db> {
  if (db) return db
  loading ??= (async () => {
    db = load() ?? (await seed())
    persistNow()
    return db
  })()
  return loading
}

function persistNow() {
  if (!db) return
  try {
    localStorage.setItem(KEY, JSON.stringify(db))
  } catch {
    /* storage full or blocked: the replica keeps working in memory */
  }
}

/** Call after every mutation; writes are batched. */
export function persist() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(persistNow, 150)
  listeners.forEach((fn) => fn())
}

export function onDbChange(fn: () => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export async function resetDb() {
  clearTimeout(saveTimer)
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
  db = await seed()
  loading = Promise.resolve(db)
  persistNow()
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
