import type { EngineId } from './api/types'

const env = import.meta.env

function base(value: string | undefined, proxy: string) {
  const trimmed = (value ?? '').trim().replace(/\/+$/, '')
  return trimmed || proxy
}

export const config = {
  baseUrl: {
    e1: base(env.VITE_E1_BASE_URL, '/proxy/e1'),
    e2: base(env.VITE_E2_BASE_URL, '/proxy/e2'),
    e3: base(env.VITE_E3_BASE_URL, '/proxy/e3'),
  } satisfies Record<EngineId, string>,
  academicYear: Number(env.VITE_ACADEMIC_YEAR) || 2026,
  demoModeDefault: env.VITE_DEMO_MODE === 'true',
  /** Render free tier can take 45-60 s to wake on the first request. */
  coldStartTimeoutMs: 65_000,
  requestTimeoutMs: 25_000,
  /** How long an unreachable engine stays on the local fallback before a re-probe. */
  reprobeMs: 45_000,
}

export const engineMeta: Record<EngineId, { name: string; short: string; role: string; healthPath: string }> = {
  e1: { name: 'Records service', short: 'E1', role: 'Candidates, colleges, seats, choice lists, decisions and the audit trail (DBMS engine)', healthPath: '/health/ready' },
  e2: { name: 'Allotment service', short: 'E2', role: 'Runs each round’s allotment in rank order with a worker pool (concurrency engine)', healthPath: '/health' },
  e3: { name: 'Planning service', short: 'E3', role: 'Deterministic allotment planning behind the simulator (DSA engine)', healthPath: '/health' },
}
