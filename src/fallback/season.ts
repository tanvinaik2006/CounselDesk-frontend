// The automatic counselling season, while E1 runs on the local replica.
//
// Nobody presses "allocate". In production the counselling backend moves each
// round along its calendar and E2 allocates in rank order. When E1 is local,
// this scheduler plays the backend's part against the replicas, using the
// same E1 rules and the same E2 worker loop:
//
//   start date        → round OPEN, other candidates submit their lists
//   choice deadline   → saved lists lock, round LOCKED → PROCESSING
//   PROCESSING        → E2 allocates every candidate in rank order
//   E2 COMPLETED      → round COMPLETED → PUBLISHED, other candidates decide
//   decision window   → closes when the next round opens
//
// Only one browser tab drives the season; the others follow its writes.
import { engineStore } from '../api/engines'
import { config } from '../config'
import { getDb, resetDb, transaction } from './db'
import { closeChoiceFilling, fillSeasonLists, simulateDecisions, systemTransition } from './e1'
import { localRound, resetE2, startLocalRound } from './e2'

const LEADER_KEY = 'counseldesk.season.leader'
const tabId = Math.random().toString(36).slice(2)

function isLeader(): boolean {
  try {
    const now = Date.now()
    const raw = localStorage.getItem(LEADER_KEY)
    const current = raw ? (JSON.parse(raw) as { id: string; at: number }) : null
    if (!current || current.id === tabId || now - current.at > 4000) {
      localStorage.setItem(LEADER_KEY, JSON.stringify({ id: tabId, at: now }))
      return true
    }
    return false
  } catch {
    return true
  }
}

export function e1IsLocal() {
  const s = engineStore.get()
  return s.demoMode || s.engines.e1.mode === 'fallback'
}

let stepping = false
async function step() {
  if (stepping || !e1IsLocal() || !isLeader()) return
  stepping = true
  try {
    await advance()
  } catch (error) {
    console.warn('[season]', error)
  } finally {
    stepping = false
  }
}

async function advance() {
  const db = await getDb()
  const now = Date.now()
  const rounds = db.rounds.filter((r) => r.academicYear === config.academicYear).sort((a, b) => a.roundNumber - b.roundNumber)
  for (const round of rounds) {
    switch (round.status) {
      case 'PUBLISHED':
        continue
      case 'DRAFT': {
        const previous = rounds.find((r) => r.roundNumber === round.roundNumber - 1)
        if (previous && (previous.status !== 'PUBLISHED' || now < Date.parse(previous.endDate))) return
        if (now < Date.parse(round.startDate)) return
        await systemTransition(round._id, 'OPEN')
        await fillSeasonLists(round._id)
        return
      }
      case 'OPEN':
        if (now < Date.parse(round.preferenceDeadline)) return
        await closeChoiceFilling(round._id)
        await systemTransition(round._id, 'LOCKED')
        return
      case 'LOCKED':
        await systemTransition(round._id, 'PROCESSING')
        return
      case 'PROCESSING': {
        const run = localRound(round.roundNumber)
        if (run.e1RoundId && run.e1RoundId !== round._id) {
          resetE2() // left over from an earlier season
          return
        }
        if (run.status.state === 'COMPLETED') await systemTransition(round._id, 'COMPLETED')
        else if (run.status.state !== 'RUNNING') await startLocalRound(round.roundNumber)
        return
      }
      case 'COMPLETED':
        await systemTransition(round._id, 'PUBLISHED')
        await simulateDecisions(round._id)
        return
      default:
        return
    }
  }
}

let timer: ReturnType<typeof setInterval> | undefined
export function startSeason() {
  if (timer) return
  timer = setInterval(() => void step(), 1000)
  void step()
}

/**
 * Practice season only: bring the next scheduled moment (deadline, window
 * close or opening) forward to now, shifting the rest of the calendar with it.
 */
export async function skipAhead() {
  await transaction((db) => {
    const now = Date.now()
    const rounds = db.rounds.filter((r) => r.academicYear === config.academicYear).sort((a, b) => a.roundNumber - b.roundNumber)
    const open = rounds.find((r) => r.status === 'OPEN')
    const busy = rounds.some((r) => ['LOCKED', 'PROCESSING', 'COMPLETED'].includes(r.status))
    let target: number | null = null
    if (open) target = Date.parse(open.preferenceDeadline)
    else if (!busy) {
      const next = rounds.find((r) => r.status === 'DRAFT')
      const last = [...rounds].reverse().find((r) => r.status === 'PUBLISHED')
      if (next) target = last && Date.parse(last.endDate) > now ? Date.parse(last.endDate) : Date.parse(next.startDate)
      else if (last) target = Date.parse(last.endDate)
    }
    if (target === null || target <= now) return
    const delta = target - now
    for (const r of rounds) {
      for (const key of ['startDate', 'preferenceDeadline', 'endDate'] as const) {
        const at = Date.parse(r[key])
        if (at >= target) r[key] = new Date(at - delta).toISOString()
      }
    }
  })
  void step()
}

/** Practice season only: start again from round 1 with fresh data. */
export async function restartSeason() {
  resetE2()
  await resetDb()
  try {
    localStorage.removeItem('counseldesk.session.student')
  } catch {
    /* ignore */
  }
  location.assign('/')
}
