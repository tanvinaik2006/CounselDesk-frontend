import { LogOut, Menu, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useEngines } from '../api/engines'
import { logout, useSession, type Portal } from '../api/session'
import { config } from '../config'
import { cn, fmt } from '../lib/format'
import { DemoModeSwitch, EngineStrip } from './engines'

export function Wordmark({ className }: { className?: string }) {
  return (
    <Link to="/" className={cn('group inline-flex items-center gap-2 rounded-sm', className)} aria-label="CounselDesk home">
      <svg aria-hidden viewBox="0 0 32 32" className="size-7">
        <rect x="3" y="7" width="22" height="20" rx="3" fill="#DBE3E9" stroke="#000" strokeWidth="1.5" />
        <rect x="7" y="4" width="22" height="20" rx="3" fill="#E1E5AC" stroke="#000" strokeWidth="1.5" />
        <path d="M11 11h14M11 15h14M11 19h8" stroke="#000" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      <span className="text-md font-bold tracking-[-0.01em]">CounselDesk</span>
    </Link>
  )
}

function DemoBanner() {
  const { demoMode } = useEngines()
  if (!demoMode) return null
  return (
    <div className="border-b border-ink bg-ink px-4 py-1.5 text-center text-xs font-semibold text-canvas">
      Demo mode: every engine runs locally in this browser with synthetic data. Turn it off to use the live engines.
    </div>
  )
}

// ---------- public ----------

const publicNav = [
  { to: '/', label: 'Overview', end: true },
  { to: '/colleges', label: 'Colleges' },
  { to: '/seat-pools', label: 'Seat pools' },
]

export function PublicLayout() {
  const [open, setOpen] = useState(false)
  const location = useLocation()
  useEffect(() => setOpen(false), [location.pathname])
  return (
    <div className="min-h-dvh bg-canvas">
      <DemoBanner />
      <header className="border-b border-rule bg-canvas">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Wordmark />
          <nav aria-label="Public" className="hidden items-center gap-1 md:flex">
            {publicNav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => cn('rounded-md px-2.5 py-1.5 text-sm font-semibold', isActive ? 'bg-mist text-ink' : 'text-ink-2 hover:bg-ink/5 hover:text-ink')}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto hidden items-center gap-5 md:flex">
            <EngineStrip compact />
            <span className="h-5 w-px bg-rule" aria-hidden />
            <Link to="/student" className="text-sm font-semibold text-ink-2 hover:text-ink">Student portal</Link>
            <Link to="/admin" className="rounded-md bg-ink px-3 py-1.5 text-sm font-semibold text-canvas hover:bg-ink-2">Counselling office</Link>
          </div>
          <button type="button" className="ml-auto rounded-md p-2 md:hidden" aria-expanded={open} aria-label="Menu" onClick={() => setOpen((o) => !o)}>
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
        {open && (
          <div className="space-y-3 border-t border-rule px-4 py-3 md:hidden">
            <nav aria-label="Public" className="grid gap-1">
              {publicNav.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cn('rounded-md px-2.5 py-2 text-sm font-semibold', isActive ? 'bg-mist' : 'text-ink-2')}>
                  {item.label}
                </NavLink>
              ))}
              <Link to="/student" className="rounded-md px-2.5 py-2 text-sm font-semibold text-ink-2">Student portal</Link>
              <Link to="/admin" className="rounded-md px-2.5 py-2 text-sm font-semibold text-ink-2">Counselling office</Link>
            </nav>
            <EngineStrip compact />
          </div>
        )}
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <Outlet />
      </main>
      <footer className="mx-auto max-w-6xl px-4 pb-10 text-xs text-ink-3 sm:px-6">
        Academic year {fmt.year(config.academicYear)}. Student, college and allocation data in this demo is synthetic.
      </footer>
    </div>
  )
}

// ---------- portals ----------

export interface NavItem {
  to: string
  label: string
  icon: ReactNode
  end?: boolean
}

const copyLabel: Record<Portal, string> = { student: 'Student copy', admin: 'Office copy' }

export function PortalLayout({ portal, nav }: { portal: Portal; nav: NavItem[] }) {
  const session = useSession(portal)
  const [open, setOpen] = useState(false)
  const location = useLocation()
  useEffect(() => {
    setOpen(false)
    document.querySelector('[data-scroll-root]')?.scrollTo({ top: 0 })
  }, [location.pathname])
  if (!session) return <Navigate to={`/${portal}/login`} replace state={{ from: location.pathname }} />
  const ground = portal === 'student' ? 'bg-pear' : 'bg-mist'
  const inkSoft = portal === 'student' ? 'text-pear-ink' : 'text-mist-ink'
  const active = portal === 'student' ? 'bg-paper/80 text-ink ring-1 ring-ink/15' : 'bg-paper/85 text-ink ring-1 ring-ink/15'

  const rail = (
    <>
      <div className="px-4 pt-4 pb-3">
        <Wordmark />
        <p className={cn('mt-3 text-2xs font-bold tracking-[0.12em] uppercase', inkSoft)}>{copyLabel[portal]}</p>
      </div>
      <nav aria-label={portal === 'student' ? 'Student portal' : 'Counselling office'} className="grid gap-0.5 px-2">
        {nav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => cn('flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-semibold transition-colors', isActive ? active : cn(inkSoft, 'hover:bg-paper/45 hover:text-ink'))}
          >
            <span aria-hidden className="[&>svg]:size-4">{item.icon}</span>
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto space-y-4 px-4 pt-6 pb-4">
        <div className="rounded-md border border-ink/15 bg-paper/60 p-3">
          <EngineStrip />
        </div>
        <div className="rounded-md border border-ink/15 bg-paper/60 p-3">
          <DemoModeSwitch />
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-ink/15 pt-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{session.account.name}</p>
            <p className={cn('truncate text-xs', inkSoft)}>{portal === 'student' ? session.account.applicationNumber : fmt.enumLabel(session.account.role ?? 'ADMIN')}</p>
          </div>
          <button
            type="button"
            onClick={() => void logout(portal)}
            className={cn('rounded-md p-2 hover:bg-paper/60 hover:text-ink', inkSoft)}
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </>
  )

  return (
    <div className="min-h-dvh bg-canvas lg:flex lg:h-dvh lg:flex-col">
      <DemoBanner />
      <div className="lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[15.5rem_1fr]">
        <aside className={cn('hidden min-h-0 flex-col overflow-y-auto border-r border-ink/15 lg:flex', ground)}>{rail}</aside>
        <div className={cn('flex items-center justify-between border-b border-ink/15 px-4 py-2.5 lg:hidden', ground)}>
          <Wordmark />
          <button type="button" className="rounded-md p-2" aria-expanded={open} aria-label="Menu" onClick={() => setOpen((o) => !o)}>
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
        {open && <div className={cn('flex flex-col border-b border-ink/15 lg:hidden', ground)}>{rail}</div>}
        <div data-scroll-root className="min-w-0 lg:overflow-y-auto">
          <div className={cn('border-b border-ink/10', portal === 'student' ? 'bg-pear-50' : 'bg-mist-50')}>
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs sm:px-8">
              <span className={cn('font-semibold', inkSoft)}>
                {copyLabel[portal]} · Academic year {fmt.year(config.academicYear)}
                {session.route === 'fallback' && ' · Signed in on the local E1 replica'}
                {session.movedToFallback && ' (moved there when live E1 stopped answering)'}
              </span>
              <Link to="/" className={cn('font-semibold hover:text-ink', inkSoft)}>Public catalogue</Link>
            </div>
          </div>
          <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  )
}
