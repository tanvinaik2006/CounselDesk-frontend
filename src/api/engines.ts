import { useSyncExternalStore } from 'react'
import { config, engineMeta } from '../config'
import type { EngineId } from './types'

export type EngineMode = 'checking' | 'live' | 'fallback'

export interface EngineState {
  mode: EngineMode
  /** Why the engine is on the local fallback, in plain words. */
  reason?: string
  /** Seconds spent waiting on the current probe (cold-start feedback). */
  checkingSince?: number
  latencyMs?: number
  lastCheckedAt?: number
  /** Endpoints that answered 404/501 and are served locally while the engine stays live. */
  localEndpoints: string[]
}

interface Snapshot {
  demoMode: boolean
  engines: Record<EngineId, EngineState>
}

const DEMO_KEY = 'counseldesk.demoMode'
const ids: EngineId[] = ['e1', 'e2', 'e3']

function readDemo(): boolean {
  try {
    const stored = localStorage.getItem(DEMO_KEY)
    return stored === null ? config.demoModeDefault : stored === 'true'
  } catch {
    return config.demoModeDefault
  }
}

const initialEngine = (): EngineState => ({ mode: 'checking', localEndpoints: [], checkingSince: Date.now() })

let snapshot: Snapshot = {
  demoMode: readDemo(),
  engines: { e1: initialEngine(), e2: initialEngine(), e3: initialEngine() },
}
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((fn) => fn())

function setEngine(id: EngineId, patch: Partial<EngineState>) {
  snapshot = { ...snapshot, engines: { ...snapshot.engines, [id]: { ...snapshot.engines[id], ...patch } } }
  emit()
}

export const engineStore = {
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  },
  get: () => snapshot,
  setDemoMode(on: boolean) {
    try {
      localStorage.setItem(DEMO_KEY, String(on))
    } catch {
      /* private mode: keep it in memory */
    }
    snapshot = { ...snapshot, demoMode: on }
    emit()
    if (!on) ids.forEach((id) => void probe(id, true))
  },
  markFallback(id: EngineId, reason: string) {
    setEngine(id, { mode: 'fallback', reason, lastCheckedAt: Date.now(), checkingSince: undefined })
    if (!snapshot.demoMode) scheduleReprobe(id)
  },
  markEndpointLocal(id: EngineId, endpoint: string) {
    const list = snapshot.engines[id].localEndpoints
    if (!list.includes(endpoint)) setEngine(id, { localEndpoints: [...list, endpoint] })
  },
}

export function useEngines() {
  return useSyncExternalStore(engineStore.subscribe, engineStore.get, engineStore.get)
}

// ---------- health probing ----------

const inflight = new Map<EngineId, Promise<EngineMode>>()
const reprobeTimers = new Map<EngineId, ReturnType<typeof setTimeout>>()

function scheduleReprobe(id: EngineId) {
  clearTimeout(reprobeTimers.get(id))
  reprobeTimers.set(id, setTimeout(() => void probe(id, true), config.reprobeMs))
}

async function runProbe(id: EngineId): Promise<EngineMode> {
  const started = Date.now()
  if (snapshot.engines[id].mode !== 'live') setEngine(id, { mode: 'checking', checkingSince: started, reason: undefined })
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), config.coldStartTimeoutMs)
  try {
    const res = await fetch(config.baseUrl[id] + engineMeta[id].healthPath, { signal: controller.signal, cache: 'no-store' })
    const text = await res.text()
    let body: unknown = null
    try {
      body = JSON.parse(text)
    } catch {
      /* not JSON: treated below */
    }
    const ok =
      res.ok &&
      body !== null &&
      (id === 'e1'
        ? (body as { status?: string }).status === 'ready'
        : (body as { success?: boolean }).success === true)
    if (!ok) {
      const reason =
        res.status === 503
          ? 'Health check reports the service unavailable (503).'
          : body === null
            ? `Health check returned a non-JSON response (HTTP ${res.status}).`
            : `Health check failed (HTTP ${res.status}).`
      engineStore.markFallback(id, reason)
      return 'fallback'
    }
    setEngine(id, { mode: 'live', reason: undefined, latencyMs: Date.now() - started, lastCheckedAt: Date.now(), checkingSince: undefined })
    return 'live'
  } catch (error) {
    const aborted = (error as Error).name === 'AbortError'
    engineStore.markFallback(
      id,
      aborted
        ? `No answer within ${Math.round(config.coldStartTimeoutMs / 1000)} s. Render free-tier services can take up to a minute to wake.`
        : 'The engine could not be reached (network error or blocked cross-origin request).',
    )
    return 'fallback'
  } finally {
    clearTimeout(timer)
  }
}

/** Probe an engine once; concurrent callers share the same probe. */
export function probe(id: EngineId, force = false): Promise<EngineMode> {
  if (snapshot.demoMode) return Promise.resolve('fallback')
  const state = snapshot.engines[id]
  if (!force && state.mode !== 'checking' && state.lastCheckedAt) return Promise.resolve(state.mode)
  const existing = inflight.get(id)
  if (existing) return existing
  const promise = runProbe(id).finally(() => inflight.delete(id))
  inflight.set(id, promise)
  return promise
}

/** Resolve whether a call should go live, waiting out a cold start if one is in progress. */
export async function routeFor(id: EngineId): Promise<'live' | 'fallback'> {
  if (snapshot.demoMode) return 'fallback'
  const state = snapshot.engines[id]
  if (state.mode === 'live') return 'live'
  if (state.mode === 'fallback') return 'fallback'
  return (await probe(id)) === 'live' ? 'live' : 'fallback'
}

export function probeAll() {
  ids.forEach((id) => void probe(id))
}
