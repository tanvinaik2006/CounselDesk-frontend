import { ArrowRight, Building2, Calculator, Grid3x3, TrendingUp } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useEngines } from '../../api/engines'
import { useSession } from '../../api/session'
import type { Round } from '../../api/types'
import { Progress, SkeletonBlock } from '../../components/ui'
import { config } from '../../config'
import { localSeasonStats } from '../../fallback/e1'
import { useCatalogueIndex } from '../../lib/catalogueIndex'
import { cn, fmt } from '../../lib/format'
import { countdown, useAllotmentProgress, useStage, type Stage } from '../../lib/season'
import { useAsync } from '../../lib/useAsync'

export function Home() {
  const { stage, rounds, now } = useStage()
  const session = useSession('student')
  return (
    <div className="space-y-12">
      <section className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
        <div className="flex flex-col justify-between rounded-lg border border-ink/15 bg-paper p-6 sm:p-8">
          {!stage ? (
            <SkeletonBlock lines={5} />
          ) : (
            <>
              <div>
                <p className="text-2xs font-bold tracking-[0.12em] text-ink-3 uppercase">Engineering admissions {fmt.year(config.academicYear)}</p>
                <h1 className="mt-3 max-w-xl text-2xl leading-tight font-bold tracking-[-0.02em] text-balance sm:text-[2.5rem]">{stage.title}</h1>
                <p className="mt-3 max-w-xl text-md text-ink-2">{stage.detail}</p>
              </div>
              <div className="mt-10 flex flex-wrap items-end justify-between gap-6 border-t border-rule pt-6">
                <StageCountdown stage={stage} now={now} />
                <div className="flex flex-wrap gap-2">
                  <PrimaryAction stage={stage} signedIn={!!session} />
                  <Link to="/schedule" className="inline-flex items-center rounded-md border border-ink/25 px-4 py-2.5 text-sm font-semibold hover:bg-ink/5">Full schedule</Link>
                </div>
              </div>
            </>
          )}
        </div>
        <RoundCalendar rounds={rounds.data} stage={stage} now={now} />
      </section>

      {stage?.kind === 'ALLOTMENT' && <LiveAllotment round={stage.round!} />}

      <KeyNumbers />

      <section>
        <h2 className="text-lg font-bold">How counselling works</h2>
        <ol className="mt-4 grid gap-px overflow-hidden rounded-lg border border-rule bg-rule sm:grid-cols-2 lg:grid-cols-5">
          {[
            ['Verify', 'Your rank, category and documents are verified before counselling. Reserved seats need a verified category.'],
            ['Fill choices', 'List colleges and programmes in the order you want them. There is no limit; order is everything.'],
            ['Lock', 'Lock your list before the deadline. A saved list is locked automatically when the deadline passes.'],
            ['Allotment', 'Every candidate is considered once, in rank order, against the seats still open. No one acts by hand.'],
            ['Decide & report', 'Accept and freeze, float for an upgrade in the next round, or surrender. Then report to your college.'],
          ].map(([title, body], i) => (
            <li key={title} className="bg-paper p-4">
              <span className="grid size-7 place-items-center rounded-sm border border-ink/70 text-xs font-bold tabular-nums">{i + 1}</span>
              <p className="mt-3 font-semibold">{title}</p>
              <p className="mt-1 text-sm text-ink-2">{body}</p>
            </li>
          ))}
        </ol>
        <Link to="/how-it-works" className="link mt-3 inline-flex items-center gap-1 text-sm font-semibold">How seats are allotted <ArrowRight className="size-3.5" aria-hidden /></Link>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Notices rounds={rounds.data} />
        <section>
          <h2 className="text-lg font-bold">Plan your choices</h2>
          <div className="mt-4 grid gap-3">
            {[
              { to: '/colleges', icon: Building2, title: 'Participating colleges', body: 'Government, aided and private institutions in this year’s counselling.' },
              { to: '/seat-matrix', icon: Grid3x3, title: 'Seat matrix', body: 'Seats in every programme by category, with how many are still open.' },
              { to: '/cutoffs', icon: TrendingUp, title: 'Opening and closing ranks', body: 'The rank range that got a seat in each programme, round by round.' },
              { to: '/how-it-works/simulator', icon: Calculator, title: 'Allotment simulator', body: 'Try the allotment rules on a small example before you fill your own list.' },
            ].map(({ to, icon: Icon, title, body }) => (
              <Link key={to} to={to} className="group flex items-start gap-3 rounded-lg border border-rule bg-paper p-4 hover:border-ink/40">
                <Icon className="mt-0.5 size-5 shrink-0 text-ink-2" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{title}</span>
                  <span className="block text-sm text-ink-2">{body}</span>
                </span>
                <ArrowRight className="mt-0.5 size-4 shrink-0 text-ink-3 group-hover:text-ink" aria-hidden />
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}

function StageCountdown({ stage, now }: { stage: Stage; now: number }) {
  const left = countdown(stage.until, now)
  if (!left || !stage.until) return <div />
  const label = { CHOICE_FILLING: 'Choice filling closes in', DECISIONS: 'Decision window closes in', BETWEEN: 'Opens in', UPCOMING: 'Opens in' }[stage.kind as string] ?? 'Ends in'
  return (
    <div>
      <p className="text-xs font-semibold text-ink-3">{label}</p>
      <p className="text-[2rem] leading-none font-bold tabular-nums">{left}</p>
      <p className="mt-1 text-xs text-ink-3">{fmt.dateTime(stage.until)}</p>
    </div>
  )
}

function PrimaryAction({ stage, signedIn }: { stage: Stage; signedIn: boolean }) {
  const base = 'inline-flex items-center gap-1.5 rounded-md bg-ink px-4 py-2.5 text-sm font-semibold text-canvas hover:bg-ink-2'
  const to = (path: string) => (signedIn ? path : `/candidate/login?next=${encodeURIComponent(path)}`)
  if (stage.kind === 'CHOICE_FILLING') return <Link className={base} to={to('/candidate/choices')}>Fill your choices <ArrowRight className="size-4" aria-hidden /></Link>
  if (stage.kind === 'DECISIONS') return <Link className={base} to={to('/candidate/allotment')}>See your allotment <ArrowRight className="size-4" aria-hidden /></Link>
  if (stage.kind === 'ALLOTMENT') return <Link className={base} to="/allotment">Watch allotment <ArrowRight className="size-4" aria-hidden /></Link>
  if (stage.kind === 'CONCLUDED') return <Link className={base} to={to('/candidate/letter')}>Allotment letter <ArrowRight className="size-4" aria-hidden /></Link>
  return <Link className={base} to={signedIn ? '/candidate' : '/candidate/login'}>{signedIn ? 'My counselling' : 'Candidate login'} <ArrowRight className="size-4" aria-hidden /></Link>
}

type Step = { label: string; at: string; state: 'done' | 'now' | 'later' }

export function roundSteps(round: Round, now: number): Step[] {
  const s = round.status
  const filling: Step['state'] = s === 'DRAFT' ? 'later' : s === 'OPEN' ? 'now' : 'done'
  const allotment: Step['state'] = ['LOCKED', 'PROCESSING', 'COMPLETED'].includes(s) ? 'now' : s === 'PUBLISHED' ? 'done' : 'later'
  const decisions: Step['state'] = s !== 'PUBLISHED' ? 'later' : Date.parse(round.endDate) > now ? 'now' : 'done'
  return [
    { label: 'Choice filling opens', at: round.startDate, state: filling === 'later' ? 'later' : 'done' },
    { label: 'Choice filling closes', at: round.preferenceDeadline, state: filling },
    { label: 'Seat allotment', at: round.preferenceDeadline, state: allotment },
    { label: 'Decision window closes', at: round.endDate, state: decisions },
  ]
}

function RoundCalendar({ rounds, stage, now }: { rounds?: Round[]; stage: Stage | null; now: number }) {
  return (
    <section className="rounded-lg border border-ink/15 bg-mist p-5" aria-labelledby="calendar-h">
      <div className="flex items-baseline justify-between">
        <h2 id="calendar-h" className="font-bold">Counselling calendar</h2>
        <Link to="/schedule" className="text-xs font-semibold text-mist-ink hover:text-ink">Details</Link>
      </div>
      {!rounds ? (
        <div className="mt-4"><SkeletonBlock lines={6} /></div>
      ) : (
        <ol className="mt-4 space-y-4">
          {rounds.map((round) => {
            const current = stage?.round?._id === round._id
            return (
              <li key={round._id} className={cn('rounded-md border bg-paper/70 p-3', current ? 'border-ink/60' : 'border-ink/10')}>
                <p className="flex items-center justify-between text-sm font-bold">
                  {round.name}
                  {current && <span className="rounded-sm bg-cornflower px-1.5 py-0.5 text-2xs font-bold text-ink">NOW</span>}
                </p>
                <ul className="mt-2 space-y-1">
                  {roundSteps(round, now).map((step) => (
                    <li key={step.label} className="flex items-center gap-2 text-xs">
                      <span aria-hidden className={cn('size-2.5 shrink-0 rounded-[2px] border', step.state === 'done' ? 'border-ink bg-ink' : step.state === 'now' ? 'border-cornflower-ink bg-cornflower' : 'border-ink/40')} />
                      <span className={cn('flex-1', step.state === 'later' ? 'text-ink-3' : 'text-ink')}>{step.label}</span>
                      <span className="text-ink-3 tabular-nums">{fmt.dateTime(step.at)}</span>
                    </li>
                  ))}
                </ul>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

function LiveAllotment({ round }: { round: Round }) {
  const progress = useAllotmentProgress(round.roundNumber, true)
  const p = progress.data
  return (
    <section className="rounded-lg border border-cornflower-ink/40 bg-cornflower-50 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-bold">{round.name} allotment is running</h2>
        <Link to="/allotment" className="link text-sm font-semibold">Follow it live</Link>
      </div>
      {p && p.total > 0 ? (
        <div className="mt-3 space-y-2">
          <Progress value={p.processed} max={p.total} label={`${fmt.n(p.processed)} of ${fmt.n(p.total)} candidates considered`} />
          <p className="text-sm text-ink-2">{fmt.n(p.allotted)} seats allotted so far, in rank order.</p>
        </div>
      ) : (
        <p className="mt-2 text-sm text-ink-2">Preparing the merit list…</p>
      )}
    </section>
  )
}

function KeyNumbers() {
  const { demoMode, engines } = useEngines()
  const local = demoMode || engines.e1.mode === 'fallback'
  const index = useCatalogueIndex(config.academicYear)
  const stats = useAsync(() => localSeasonStats(config.academicYear), [local], { enabled: local, pollMs: 4000 })
  const pools = index.data?.pools ?? []
  const colleges = new Set(pools.map((p) => p.college._id)).size
  const seats = pools.reduce((n, p) => n + p.totalSeats, 0)
  const open = pools.reduce((n, p) => n + p.availableSeats, 0)
  const items: [string, string][] = [
    ['Colleges offering seats', index.data ? fmt.n(colleges) : '—'],
    ['Programmes', index.data ? fmt.n(index.data.offered.length) : '—'],
    ['Seats in the matrix', index.data ? fmt.n(seats) : '—'],
    ['Seats open now', index.data ? fmt.n(open) : '—'],
  ]
  if (local && stats.data) items.push(['Candidates registered', fmt.n(stats.data.candidates)])
  return (
    <section aria-label="Key numbers">
      <dl className={cn('grid gap-px overflow-hidden rounded-lg border border-rule bg-rule', items.length === 5 ? 'grid-cols-2 sm:grid-cols-5' : 'grid-cols-2 sm:grid-cols-4')}>
        {items.map(([label, value]) => (
          <div key={label} className="bg-paper px-4 py-3">
            <dt className="text-xs text-ink-3">{label}</dt>
            <dd className="mt-0.5 text-xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function Notices({ rounds }: { rounds?: Round[] }) {
  const items: { at: string; title: string; body: string; to?: string }[] = []
  for (const r of rounds ?? []) {
    if (r.status === 'PUBLISHED') {
      items.push({ at: r.publishedAt ?? r.preferenceDeadline, title: `${r.name} seat allotment results published`, body: 'Sign in to see your allotment and record your decision before the window closes.', to: '/candidate/allotment' })
      items.push({ at: r.publishedAt ?? r.preferenceDeadline, title: `${r.name} opening and closing ranks`, body: 'The rank range for every programme and category is now available.', to: '/cutoffs' })
    }
    if (r.status !== 'DRAFT') items.push({ at: r.startDate, title: `${r.name} choice filling opened`, body: `Choices must be locked by ${fmt.dateTime(r.preferenceDeadline)}.`, to: '/candidate/choices' })
  }
  items.sort((a, b) => b.at.localeCompare(a.at))
  items.push({ at: '', title: 'Seat matrix for the year notified', body: 'Seats are divided into category pools. Reserved seats need a verified category certificate.', to: '/seat-matrix' })
  return (
    <section>
      <h2 className="text-lg font-bold">Notices</h2>
      <ul className="mt-4 divide-y divide-rule rounded-lg border border-rule bg-paper">
        {items.slice(0, 6).map((n, i) => (
          <li key={i} className="flex gap-4 p-4">
            <span className="w-24 shrink-0 text-xs text-ink-3 tabular-nums">{n.at ? fmt.dateTime(n.at) : 'Notified'}</span>
            <span className="min-w-0">
              {n.to ? <Link to={n.to} className="font-semibold hover:underline">{n.title}</Link> : <span className="font-semibold">{n.title}</span>}
              <span className="mt-0.5 block text-sm text-ink-2">{n.body}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
