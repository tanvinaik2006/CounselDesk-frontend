import { useSyncExternalStore } from 'react'
import { ApiError } from './errors'
import { engineStore } from './engines'
import { LiveSessionLost, send, type EngineRequest, type Route, type Sent } from './transport'
import type { Account, LoginResponse } from './types'
import { shadowLogin } from '../fallback/e1'

export type Portal = 'student' | 'admin'

export interface Session {
  portal: Portal
  /** Which E1 issued the tokens; tokens only work there. */
  route: Route
  accessToken: string
  refreshToken: string
  accessExpiresAt: string
  refreshExpiresAt: string
  account: Account
  /** Set when a live session continued on the local replica after E1 dropped. */
  movedToFallback?: boolean
}

const key = (portal: Portal) => `counseldesk.session.${portal}`

function read(portal: Portal): Session | null {
  try {
    const raw = localStorage.getItem(key(portal))
    return raw ? (JSON.parse(raw) as Session) : null
  } catch {
    return null
  }
}

let sessions: Record<Portal, Session | null> = { student: read('student'), admin: read('admin') }
const listeners = new Set<() => void>()

function write(portal: Portal, session: Session | null) {
  sessions = { ...sessions, [portal]: session }
  try {
    if (session) localStorage.setItem(key(portal), JSON.stringify(session))
    else localStorage.removeItem(key(portal))
  } catch {
    /* memory only */
  }
  listeners.forEach((fn) => fn())
}

export const sessionStore = {
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  },
  get: () => sessions,
}

export function useSession(portal: Portal) {
  return useSyncExternalStore(sessionStore.subscribe, () => sessionStore.get()[portal], () => sessionStore.get()[portal])
}

function fromLogin(portal: Portal, route: Route, res: LoginResponse, movedToFallback = false): Session {
  return {
    portal, route, movedToFallback,
    accessToken: res.accessToken, refreshToken: res.refreshToken,
    accessExpiresAt: res.accessExpiresAt, refreshExpiresAt: res.refreshExpiresAt, account: res.account,
  }
}

export async function login(portal: Portal, body: { email: string; password: string; academicYear?: number }) {
  const path = portal === 'student' ? '/api/v1/auth/students/login' : '/api/v1/auth/admins/login'
  const res = await send<LoginResponse>('e1', { method: 'POST', path, body })
  const session = fromLogin(portal, res.route, res.data)
  write(portal, session)
  return session
}

export async function logout(portal: Portal) {
  const s = sessions[portal]
  write(portal, null)
  if (!s) return
  try {
    await send('e1', { method: 'POST', path: '/api/v1/auth/logout', token: s.accessToken }, { route: s.route })
  } catch {
    /* the local session is gone either way */
  }
}

// One refresh at a time per portal. E1 revokes the whole session when a
// consumed refresh token is reused, so concurrent 401s must share one call.
const refreshing: Record<Portal, Promise<Session> | null> = { student: null, admin: null }

function refresh(portal: Portal): Promise<Session> {
  const existing = refreshing[portal]
  if (existing) return existing
  const s = sessions[portal]
  if (!s) return Promise.reject(new ApiError('e1', 401, 'UNAUTHORIZED', 'Valid authentication is required'))
  const promise = (async () => {
    try {
      const res = await send<LoginResponse>('e1', { method: 'POST', path: '/api/v1/auth/refresh', body: { refreshToken: s.refreshToken } }, { route: s.route })
      const next = fromLogin(portal, s.route, res.data, s.movedToFallback)
      write(portal, next)
      return next
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) write(portal, null)
      throw error
    } finally {
      refreshing[portal] = null
    }
  })()
  refreshing[portal] = promise
  return promise
}

async function moveToFallback(portal: Portal, s: Session): Promise<Session> {
  const res = await shadowLogin(s.account)
  const next = fromLogin(portal, 'fallback', res, true)
  write(portal, next)
  return next
}

/** Send an authenticated E1 request for a portal's session. */
export async function authed<T>(portal: Portal, req: EngineRequest): Promise<Sent<T>> {
  let s = sessions[portal]
  if (!s) throw new ApiError('e1', 401, 'UNAUTHORIZED', 'Sign in to continue')
  if (s.route === 'live' && engineStore.get().demoMode) s = await moveToFallback(portal, s)
  if (Date.parse(s.accessExpiresAt) - Date.now() < 20_000) s = await refresh(portal)
  const attempt = async (session: Session) => {
    try {
      return await send<T>('e1', { ...req, token: session.accessToken }, { route: session.route })
    } catch (error) {
      if (error instanceof LiveSessionLost) {
        const moved = await moveToFallback(portal, session)
        return send<T>('e1', { ...req, token: moved.accessToken }, { route: 'fallback' })
      }
      throw error
    }
  }
  try {
    return await attempt(s)
  } catch (error) {
    if (error instanceof ApiError && error.status === 401 && error.code === 'UNAUTHORIZED') {
      const next = await refresh(portal)
      return attempt(next)
    }
    throw error
  }
}
