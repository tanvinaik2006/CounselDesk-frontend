import { useEffect, useState } from 'react'
import { catalogue, e2 } from '../api/clients'
import { useEngines } from '../api/engines'
import type { E2RoundStatus, Round } from '../api/types'
import { config } from '../config'
import { localRound } from '../fallback/e2'
import { useAsync } from './useAsync'

export type StageKind = 'UPCOMING' | 'CHOICE_FILLING' | 'ALLOTMENT' | 'DECISIONS' | 'BETWEEN' | 'CONCLUDED'

export interface Stage {
  kind: StageKind
  /** The round the stage belongs to. */
  round?: Round
  /** The round that comes after it, if any. */
  next?: Round
  /** When the stage ends, if it has a scheduled end. */
  until?: string
  title: string
  detail: string
}

const byNumber = (a: Round, b: Round) => a.roundNumber - b.roundNumber

/** Where the counselling season stands, from the public round calendar. */
export function stageOf(all: Round[], now = Date.now()): Stage {
  const rounds = [...all].sort(byNumber)
  const nextAfter = (r: Round) => rounds.find((x) => x.roundNumber === r.roundNumber + 1)
  const active = rounds.find((r) => ['OPEN', 'LOCKED', 'PROCESSING', 'COMPLETED'].includes(r.status))
  if (active?.status === 'OPEN') {
    return { kind: 'CHOICE_FILLING', round: active, next: nextAfter(active), until: active.preferenceDeadline, title: `${active.name}: choice filling is open`, detail: 'Add colleges and programmes in the order you want them, then lock your list before the deadline. Saved lists are locked automatically when the deadline passes.' }
  }
  if (active) {
    return { kind: 'ALLOTMENT', round: active, next: nextAfter(active), title: `${active.name}: seats are being allotted`, detail: 'Choice filling has closed. Every candidate is being considered in rank order; results are published as soon as allotment finishes.' }
  }
  const last = [...rounds].reverse().find((r) => r.status === 'PUBLISHED')
  const upcoming = rounds.find((r) => r.status === 'DRAFT')
  if (last && Date.parse(last.endDate) > now) {
    return { kind: 'DECISIONS', round: last, next: upcoming, until: last.endDate, title: `${last.name} results are out`, detail: upcoming ? `Candidates with a seat can accept it, float for an upgrade in ${upcoming.name}, or surrender it before the window closes.` : 'Candidates with a seat can accept or surrender it before the window closes.' }
  }
  if (upcoming) {
    return last
      ? { kind: 'BETWEEN', round: upcoming, until: upcoming.startDate, title: `${upcoming.name} opens soon`, detail: `${last.name} decisions are closed. Choice filling for ${upcoming.name} opens at the time shown.` }
      : { kind: 'UPCOMING', round: upcoming, until: upcoming.startDate, title: 'Counselling opens soon', detail: `Choice filling for ${upcoming.name} opens at the time shown.` }
  }
  return { kind: 'CONCLUDED', round: last, title: 'Counselling has concluded', detail: 'All rounds are complete. Candidates who accepted a seat report to their college with the allotment letter.' }
}

/** A clock that re-renders every `ms`. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

export function countdown(until: string | undefined, now: number) {
  if (!until) return null
  const ms = Math.max(0, Date.parse(until) - now)
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (d > 0) return `${d}d ${h}h ${m}m`
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`
  return `${m}:${String(sec).padStart(2, '0')}`
}

/** The round calendar, kept fresh while the season moves. */
export function useRounds() {
  const { demoMode, engines } = useEngines()
  const local = demoMode || engines.e1.mode === 'fallback'
  const state = useAsync(
    () => catalogue.rounds({ academicYear: config.academicYear, limit: 100 }).then((r) => r.data.items.sort(byNumber)),
    [local],
    { pollMs: local ? 2000 : 15000 },
  )
  return state
}

export function useStage() {
  const rounds = useRounds()
  const now = useNow(1000)
  return { rounds, stage: rounds.data ? stageOf(rounds.data, now) : null, now }
}

/** Allotment progress for a round, from whichever E2 is allocating it. */
export function useAllotmentProgress(roundNumber: number | undefined, active: boolean) {
  const { demoMode, engines } = useEngines()
  const local = demoMode || engines.e1.mode === 'fallback'
  return useAsync<E2RoundStatus | null>(
    async () => {
      if (!roundNumber) return null
      if (local) return localRound(roundNumber).status
      return (await e2.round(roundNumber)).data
    },
    [roundNumber, local],
    { pollMs: active ? 1000 : 0, enabled: !!roundNumber },
  )
}
