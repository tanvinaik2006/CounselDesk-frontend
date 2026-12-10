import { FastForward, LogOut, Menu, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useEngines } from '../api/engines'
import { logout, useSession } from '../api/session'
import { config } from '../config'
import { restartSeason, skipAhead } from '../fallback/season'
import { cn, fmt } from '../lib/format'
import { countdown, useStage, type Stage } from '../lib/season'

export function Wordmark({ className }: { className?: string }) {
  return (
    <Link to="/" className={cn('group inline-flex items-center gap-2.5 rounded-sm', className)} aria-label="CounselDesk home">
      <svg aria-hidden viewBox="0 0 32 32" className="size-8 shrink-0">
        <rect x="3" y="7" width="22" height="20" rx="3" fill="#DBE3E9" stroke="#000" strokeWidth="1.5" />
        <rect x="7" y="4" width="22" height="20" rx="3" fill="#E1E5AC" stroke="#000" strokeWidth="1.5" />
        <path d="M11 11h14M11 15h14M11 19h8" stroke="#000" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      <span className="leading-tight">
        <span className="block text-md font-bold tracking-[-0.01em]">CounselDesk</span>
        <span className="block text-2xs font-semibold text-ink-3">Engineering admissions {fmt.year(config.academicYear)}</span>
      </span>
    </Link>
  )
}

/** What happens next in the season, in a few words. */
export function nextMoment(stage: Stage) {
  switch (stage.kind) {
    case 'CHOICE_FILLING': return `${stage.round!.name} choice filling closes`
    case 'ALLOTMENT': return `${stage.round!.name} allotment in progress`
    case 'DECISIONS': return stage.next ? `${stage.round!.name} decisions close` : 'Decision window closes'
    case 'BETWEEN':
    case 'UPCOMING': return `${stage.round!.name} opens`
    default: return 'Counselling concluded'
  }
}

function SeasonBar() {
  const { demoMode, engines } = useEngines()
  const local = demoMode || engines.e1.mode === 'fallback'
  const { stage, now } = useStage()
  const [busy, setBusy] = useState(false)
  if (!local || !stage) return null
  const left = countdown(stage.until, now)
  return (
    <div className="bg-ink text-canvas print:hidden">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-1.5 text-xs sm:px-6">
        <span className="font-bold">Practice season</span>
        <span className="text-canvas/75">Sample candidates and seats, running on a compressed calendar.</span>
        <span className="ml-auto inline-flex items-center gap-3">
          <span className="tabular-nums">
            {nextMoment(stage)}{left && stage.kind !== 'ALLOTMENT' ? <> in <b>{left}</b></> : null}
          </span>
          {stage.kind === 'CONCLUDED' ? (
            <button type="button" className="rounded-sm border border-canvas/40 px-2 py-0.5 font-semibold hover:bg-canvas/10" onClick={() => void restartSeason()}>
              Start a new season
            </button>
          ) : stage.kind !== 'ALLOTMENT' ? (
            <button
              type="button"
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-sm border border-canvas/40 px-2 py-0.5 font-semibold hover:bg-canvas/10 disabled:opacity-50"
              onClick={async () => { setBusy(true); try { await skipAhead() } finally { setBusy(false) } }}
            >
              <FastForward className="size-3" aria-hidden /> Skip ahead
            </button>
          ) : null}
        </span>
      </div>
    </div>
  )
}

const siteNav = [
  { to: '/', label: 'Home', end: true },
  { to: '/schedule', label: 'Schedule' },
  { to: '/colleges', label: 'Colleges' },
  { to: '/seat-matrix', label: 'Seat matrix' },
  { to: '/cutoffs', label: 'Cutoffs' },
  { to: '/allotment', label: 'Allotment' },
  { to: '/how-it-works', label: 'How it works' },
  { to: '/faq', label: 'FAQ' },
]

function Header() {
  const session = useSession('student')
  const [open, setOpen] = useState(false)
  const location = useLocation()
  useEffect(() => {
    setOpen(false)
  }, [location.pathname])
  const cta = session
    ? { to: '/candidate', label: 'My counselling' }
    : { to: '/candidate/login', label: 'Candidate login' }
  return (
    <header className="border-b border-rule bg-canvas print:hidden">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Wordmark />
        <nav aria-label="Main" className="ml-2 hidden items-center gap-0.5 lg:flex">
          {siteNav.map((item) => (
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
        <Link to={cta.to} className="ml-auto hidden rounded-md bg-ink px-3.5 py-2 text-sm font-semibold text-canvas hover:bg-ink-2 lg:block">{cta.label}</Link>
        <button type="button" className="ml-auto rounded-md p-2 lg:hidden" aria-expanded={open} aria-label="Menu" onClick={() => setOpen((o) => !o)}>
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>
      {open && (
        <nav aria-label="Main" className="grid gap-1 border-t border-rule px-4 py-3 lg:hidden">
          {siteNav.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cn('rounded-md px-2.5 py-2 text-sm font-semibold', isActive ? 'bg-mist' : 'text-ink-2')}>
              {item.label}
            </NavLink>
          ))}
          <Link to={cta.to} className="mt-1 rounded-md bg-ink px-3 py-2 text-center text-sm font-semibold text-canvas">{cta.label}</Link>
        </nav>
      )}
    </header>
  )
}

function Footer() {
  const { demoMode, engines } = useEngines()
  const values = Object.values(engines)
  const checking = values.some((e) => e.mode === 'checking')
  const backup = demoMode || values.some((e) => e.mode === 'fallback')
  return (
    <footer className="mt-16 border-t border-rule bg-paper print:hidden">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 text-sm sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <div className="space-y-2">
          <Wordmark />
          <p className="text-xs text-ink-3">Common counselling for admission to undergraduate engineering programmes, {fmt.year(config.academicYear)}.</p>
        </div>
        <div>
          <p className="label">Candidates</p>
          <ul className="space-y-1.5 text-ink-2">
            <li><Link className="hover:text-ink" to="/candidate/login">Candidate login</Link></li>
            <li><Link className="hover:text-ink" to="/schedule">Counselling schedule</Link></li>
            <li><Link className="hover:text-ink" to="/how-it-works">How seats are allotted</Link></li>
            <li><Link className="hover:text-ink" to="/faq">Frequently asked questions</Link></li>
          </ul>
        </div>
        <div>
          <p className="label">Information</p>
          <ul className="space-y-1.5 text-ink-2">
            <li><Link className="hover:text-ink" to="/colleges">Participating colleges</Link></li>
            <li><Link className="hover:text-ink" to="/seat-matrix">Seat matrix</Link></li>
            <li><Link className="hover:text-ink" to="/cutoffs">Opening and closing ranks</Link></li>
            <li><Link className="hover:text-ink" to="/how-it-works/simulator">Allotment simulator</Link></li>
          </ul>
        </div>
        <div>
          <p className="label">Service</p>
          <Link to="/status" className="inline-flex items-center gap-2 text-ink-2 hover:text-ink">
            <span aria-hidden className={cn('size-2 rounded-full', checking ? 'bg-cornflower' : backup ? 'bg-warn' : 'bg-ok')} />
            {checking ? 'Connecting to services…' : demoMode ? 'Practice season' : backup ? 'Running on standby service' : 'All services running'}
          </Link>
          <p className="mt-2 text-xs text-ink-3">College names come from the official participating list. Candidates, seat numbers and ranks in the practice season are illustrative.</p>
        </div>
      </div>
    </footer>
  )
}

export function SiteLayout() {
  const location = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [location.pathname])
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip bg-canvas">
      <SeasonBar />
      <Header />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 print:p-0">
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}

// ---------- candidate area ----------

const candidateNav = [
  { to: '/candidate', label: 'Dashboard', end: true },
  { to: '/candidate/choices', label: 'Choice filling' },
  { to: '/candidate/allotment', label: 'Allotment & decision' },
  { to: '/candidate/letter', label: 'Allotment letter' },
  { to: '/candidate/history', label: 'History' },
]

export function CandidateLayout() {
  const session = useSession('student')
  const location = useLocation()
  if (!session) return <Navigate to="/candidate/login" replace state={{ from: location.pathname }} />
  const a = session.account
  return (
    <>
      <div className="-mt-8 mb-8 mx-[calc(50%-50vw)] border-b border-ink/15 bg-pear print:hidden">
       <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4 pt-6 pb-4">
          <div>
            <p className="text-2xs font-bold tracking-[0.12em] text-pear-ink uppercase">Candidate</p>
            <p className="mt-1 text-xl font-bold">{a.name}</p>
            <p className="text-sm text-pear-ink">Application {a.applicationNumber}</p>
          </div>
          <button
            type="button"
            onClick={() => void logout('student')}
            className="inline-flex items-center gap-1.5 rounded-md border border-ink/25 bg-paper/60 px-3 py-1.5 text-sm font-semibold hover:bg-paper"
          >
            <LogOut className="size-4" aria-hidden /> Sign out
          </button>
        </div>
        <nav aria-label="Candidate" className="-mb-px flex gap-1 overflow-x-auto">
          {candidateNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn('shrink-0 rounded-t-md border border-b-0 px-3.5 py-2 text-sm font-semibold', isActive ? 'border-ink/15 bg-canvas text-ink' : 'border-transparent text-pear-ink hover:text-ink')
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
       </div>
      </div>
      <Outlet />
    </>
  )
}
