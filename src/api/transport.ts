import { config } from '../config'
import { ApiError } from './errors'
import { engineStore, routeFor } from './engines'
import type { EngineId } from './types'
import { handleE1 } from '../fallback/e1'
import { handleE2 } from '../fallback/e2'
import { handleE3 } from '../fallback/e3'

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export interface EngineRequest {
  method: Method
  path: string
  query?: Record<string, string | number | undefined>
  body?: unknown
  token?: string
}

/** What an engine said, before envelope normalization. Mocks return the same thing. */
export interface RawResponse {
  status: number
  body: unknown
  requestId?: string
}

export interface MockRequest extends EngineRequest {
  requestId: string
}

export type Route = 'live' | 'fallback'

const mocks: Record<EngineId, (req: MockRequest) => Promise<RawResponse>> = { e1: handleE1, e2: handleE2, e3: handleE3 }

export function newRequestId() {
  const random = crypto.getRandomValues(new Uint8Array(6))
  return 'cd-' + Date.now().toString(36) + '-' + Array.from(random, (b) => b.toString(16).padStart(2, '0')).join('')
}

function queryString(query: EngineRequest['query']) {
  if (!query) return ''
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== '') params.set(key, String(value))
  const text = params.toString()
  return text ? `?${text}` : ''
}

/** Thrown internally when a live answer means "use the local copy instead". */
class FallbackSignal {
  readonly reason: string
  readonly scope: 'engine' | 'endpoint'
  constructor(reason: string, scope: 'engine' | 'endpoint') {
    this.reason = reason
    this.scope = scope
  }
}

function isEnvelope(body: unknown): body is { success: boolean; data: unknown; error: { code: string; message: string } | null } {
  return typeof body === 'object' && body !== null && 'success' in body
}

async function liveCall(engine: EngineId, req: EngineRequest, requestId: string, passThrough501 = false): Promise<RawResponse> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  // E2 and E3 only allow-list a few headers; E1 echoes the request id into its audit trail.
  if (engine === 'e1') headers['X-Request-Id'] = requestId
  if (req.body !== undefined) headers['Content-Type'] = 'application/json'
  if (req.token) headers.Authorization = `Bearer ${req.token}`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), config.requestTimeoutMs)
  let res: Response
  try {
    res = await fetch(config.baseUrl[engine] + req.path + queryString(req.query), {
      method: req.method,
      headers,
      body: req.body === undefined ? undefined : JSON.stringify(req.body),
      signal: controller.signal,
      cache: 'no-store',
    })
  } catch (error) {
    throw new FallbackSignal(
      (error as Error).name === 'AbortError'
        ? `A request took longer than ${config.requestTimeoutMs / 1000} s.`
        : 'A request could not reach the engine (network error or blocked cross-origin request).',
      'engine',
    )
  } finally {
    clearTimeout(timer)
  }
  const text = await res.text()
  let body: unknown = undefined
  if (text) {
    try {
      body = JSON.parse(text)
    } catch {
      throw new FallbackSignal(`The engine returned a non-JSON response (HTTP ${res.status}).`, res.status >= 500 ? 'engine' : 'endpoint')
    }
  }
  const echoed = res.headers.get('x-request-id') ?? undefined
  if (res.status >= 500 && res.status !== 501) throw new FallbackSignal(`The engine answered HTTP ${res.status}.`, 'engine')
  if (res.status === 501 && !passThrough501) throw new FallbackSignal('This endpoint is not implemented on the live engine (HTTP 501).', 'endpoint')
  if (res.status === 404) {
    // Only a missing route falls back; "record not found" is a real answer.
    const routeMissing =
      engine === 'e1'
        ? (body as { error?: { code?: string; message?: string } })?.error?.message === 'Endpoint was not found'
        : !isEnvelope(body) || body.error?.code === 'NOT_FOUND'
    if (routeMissing) throw new FallbackSignal('This endpoint does not exist on the live engine (HTTP 404).', 'endpoint')
  }
  return { status: res.status, body, requestId: echoed }
}

function normalize<T>(engine: EngineId, raw: RawResponse, requestId: string): T {
  const { status, body } = raw
  if (engine === 'e1') {
    if (status >= 200 && status < 300) return body as T
    const error = (body as { error?: { code?: string; message?: string; requestId?: string } } | undefined)?.error
    throw new ApiError(engine, status, error?.code ?? `HTTP_${status}`, error?.message ?? `Request failed (HTTP ${status})`, error?.requestId ?? raw.requestId ?? requestId)
  }
  if (isEnvelope(body)) {
    if (body.success && status < 400) return body.data as T
    throw new ApiError(engine, status, body.error?.code ?? `HTTP_${status}`, body.error?.message ?? `Request failed (HTTP ${status})`, requestId)
  }
  if (status >= 200 && status < 300) return body as T
  throw new ApiError(engine, status, `HTTP_${status}`, `Request failed (HTTP ${status})`, requestId)
}

export interface Sent<T> {
  data: T
  route: Route
  requestId: string
}

/**
 * Send a request to an engine. Goes live when the engine is reachable and
 * falls back to the local replica on network failure, timeout, 5xx, a
 * missing route (404) or 501. Pass `route` to pin a call (sessions do this).
 */
export async function send<T>(
  engine: EngineId,
  req: EngineRequest,
  options: { route?: Route; requestId?: string; passThrough501?: boolean } = {},
): Promise<Sent<T>> {
  const requestId = options.requestId ?? newRequestId()
  const route = options.route ?? (await routeFor(engine))
  if (route === 'live' && !engineStore.get().demoMode) {
    try {
      const raw = await liveCall(engine, req, requestId, options.passThrough501)
      return { data: normalize<T>(engine, raw, requestId), route: 'live', requestId: raw.requestId ?? requestId }
    } catch (error) {
      if (!(error instanceof FallbackSignal)) throw error
      if (error.scope === 'engine') engineStore.markFallback(engine, error.reason)
      else engineStore.markEndpointLocal(engine, `${req.method} ${req.path.replace(/[a-f0-9]{24}/gi, ':id').replace(/\/\d+(?=\/|$)/g, '/:n')}`)
      // A live session's token means nothing to the local replica: let the session layer re-route.
      if (options.route === 'live') throw new LiveSessionLost(engine, error.reason)
    }
  }
  const raw = await mocks[engine]({ ...req, requestId })
  return { data: normalize<T>(engine, raw, requestId), route: 'fallback', requestId: raw.requestId ?? requestId }
}

/** A call pinned to a live session lost its engine; the caller decides how to continue. */
export class LiveSessionLost extends Error {
  readonly engine: EngineId
  constructor(engine: EngineId, reason: string) {
    super(reason)
    this.engine = engine
  }
}
