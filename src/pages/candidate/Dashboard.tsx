import { ArrowRight, Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { student } from '../../api/clients'
import { isApiError } from '../../api/errors'
import type { Allocation, PreferenceList, Round, RoundResult } from '../../api/types'
import { Progress, SkeletonBlock } from '../../components/ui'
import { useCandidate } from '../../lib/candidate'
import { useCatalogueIndex } from '../../lib/catalogueIndex'
import { config } from '../../config'
import { cn, fmt } from '../../lib/format'
import { countdown, useAllotmentProgress, type Stage } from '../../lib/season'
import { useAsync } from '../../lib/useAsync'

async function listFor(round?: Round): Promise<PreferenceList | null> {
  if (!round || round.status === 'DRAFT') return null
  try {
    return (await student.preferences(round._id)).data
  } catch (error) {
    if (isApiError(error) && error.status === 404) return null
    throw error
  }
}

async function resultFor(round?: Round): Promise<RoundResult | null> {
  if (!round || round.status !== 'PUBLISHED') return null
  try {
    return (await student.result(round._id)).data
  } catch (error) {
    if (isApiError(error) && (error.status === 404 || error.status === 403)) return null
    throw error
  }
}

export function Dashboard() {
  const c = useCandidate()
  const { stage, now, rounds, held, profile } = c
  const latestPublished = [...(rounds.data ?? [])].reverse().find((r) => r.status === 'PUBLISHED')
  const listRound = stage && ['CHOICE_FILLING', 'ALLOTMENT'].includes(stage.kind) ? stage.round : undefined
  const list = useAsync(() => listFor(listRound), [listRound?._id, listRound?.status, c.session.route])
  const result = useAsync(() => resultFor(latestPublished), [latestPublished?._id, c.session.route])
  const index = useCatalogueIndex(config.academicYear)
  const pool = held ? index.data?.poolById.get(held.seatMatrix) : undefined

  if (!stage || c.history.data === undefined) return <SkeletonBlock lines={8} />

  const verified = profile ? profile.verificationStatus === 'VERIFIED' : true
  const steps: { label: string; done: boolean; now?: boolean; note: string }[] = [
    { label: 'Registered', done: true, note: c.session.account.applicationNumber ?? '' },
    { label: 'Documents verified', done: verified, now: !verified, note: profile ? fmt.enumLabel(profile.verificationStatus) : 'Verified' },
    { label: 'Choices locked', done: !!list.data?.locked || !!held || stage.kind === 'DECISIONS' || stage.kind === 'CONCLUDED', now: stage.kind === 'CHOICE_FILLING' && !list.data?.locked, note: stage.kind === 'CHOICE_FILLING' ? (list.data?.locked ? 'Locked' : list.data ? 'Saved, not locked' : 'Not started') : stage.round?.name ?? '' },
    { label: 'Seat allotted', done: !!held, now: stage.kind === 'ALLOTMENT', note: held ? `${stageRoundName(rounds.data, held.round)}` : stage.kind === 'ALLOTMENT' ? 'Running now' : 'Not yet' },
    { label: 'Decision recorded', done: held?.status === 'ACCEPTED' || held?.status === 'UPGRADE_REQUESTED', now: held?.status === 'ALLOTTED', note: held ? decisionLabel(held) : '—' },
    { label: 'Report to college', done: false, now: held?.status === 'ACCEPTED', note: held?.status === 'ACCEPTED' ? 'With your allotment letter' : 'After you freeze a seat' },
  ]

  return (
    <div className="space-y-6">
      <ol className="grid gap-px overflow-hidden rounded-lg border border-rule bg-rule sm:grid-cols-3 lg:grid-cols-6" aria-label="Your counselling progress">
        {steps.map((s, i) => (
          <li key={s.label} className={cn('bg-paper p-3', s.now && 'bg-cornflower-50')}>
            <span className={cn('grid size-6 place-items-center rounded-sm border text-xs font-bold', s.done ? 'border-ink bg-ink text-canvas' : s.now ? 'border-cornflower-ink bg-cornflower text-ink' : 'border-ink/40 text-ink-3')}>
              {s.done ? <Check className="size-3.5" aria-label="done" /> : i + 1}
            </span>
            <p className="mt-2 text-sm font-semibold">{s.label}</p>
            <p className="text-xs text-ink-3">{s.note}</p>
          </li>
        ))}
      </ol>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <NowCard stage={stage} now={now} list={list.data} result={result.data} held={held} seat={pool ? `${pool.branch.name}, ${pool.college.name}` : undefined} />
        <div className="space-y-4">
          <section className="rounded-lg border border-ink/15 bg-pear-50 p-4">
            <p className="text-xs font-semibold text-pear-ink">Seat you hold</p>
            {held ? (
              <>
                <p className="mt-1 font-bold">{pool?.branch.name ?? 'Allotted seat'}</p>
                <p className="text-sm text-ink-2">{pool ? fmt.college(pool.college) : ''}</p>
                <p className="mt-2 text-xs text-ink-2">{pool?.category === 'OPEN' ? 'General merit' : pool?.category} seat · choice {held.preferenceOrder} · {decisionLabel(held)}</p>
              </>
            ) : (
              <p className="mt-1 font-bold">No seat yet</p>
            )}
          </section>
          <section className="rounded-lg border border-rule bg-paper p-4">
            <p className="text-xs font-semibold text-ink-3">Your details</p>
            <dl className="mt-2 grid grid-cols-2 gap-y-2 text-sm">
              <dt className="text-ink-3">Rank</dt><dd className="font-semibold tabular-nums">{profile ? fmt.n(profile.rank) : held ? fmt.n(held.rankSnapshot) : '—'}</dd>
              <dt className="text-ink-3">Category</dt><dd className="font-semibold">{profile ? (profile.category === 'OPEN' ? 'General merit' : profile.category) : '—'}</dd>
              <dt className="text-ink-3">Verification</dt><dd className="font-semibold">{profile ? fmt.enumLabel(profile.verificationStatus) : '—'}</dd>
              <dt className="text-ink-3">Email</dt><dd className="truncate">{c.session.account.email}</dd>
            </dl>
            {profile && profile.category !== 'OPEN' && profile.verificationStatus !== 'VERIFIED' && (
              <p className="mt-3 text-xs text-warn">Your category is not verified, so you can only be allotted general merit seats.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

function stageRoundName(rounds: Round[] | undefined, id: string) {
  return rounds?.find((r) => r._id === id)?.name ?? 'Allotted'
}

function decisionLabel(a: Allocation) {
  return { ALLOTTED: 'Decision pending', ACCEPTED: 'Accepted and frozen', UPGRADE_REQUESTED: 'Floating for an upgrade', RELEASED: 'Surrendered', UPGRADED: 'Upgraded', CANCELLED: 'Cancelled' }[a.status]
}

function Action({ to, children }: { to: string; children: ReactNode }) {
  return <Link to={to} className="inline-flex items-center gap-1.5 rounded-md bg-ink px-4 py-2.5 text-sm font-semibold text-canvas hover:bg-ink-2">{children} <ArrowRight className="size-4" aria-hidden /></Link>
}

function NowCard({ stage, now, list, result, held, seat }: { stage: Stage; now: number; list?: PreferenceList | null; result?: RoundResult | null; held?: Allocation; seat?: string }) {
  const left = countdown(stage.until, now)
  const progress = useAllotmentProgress(stage.round?.roundNumber, stage.kind === 'ALLOTMENT')
  let title = stage.title
  let body: ReactNode = stage.detail
  let action: ReactNode = null
  const frozen = held?.status === 'ACCEPTED'

  if (stage.kind === 'CHOICE_FILLING') {
    if (frozen) { title = 'You have frozen your seat'; body = `You are not taking part in ${stage.round!.name}. Your seat at ${seat ?? 'your college'} is confirmed.`; action = <Action to="/candidate/letter">Allotment letter</Action> }
    else if (!list) { title = `Fill your choices for ${stage.round!.name}`; body = held?.status === 'UPGRADE_REQUESTED' ? 'You are floating. Add only programmes you would prefer over your current seat; your seat stays as your last option.' : 'Add colleges and programmes in the order you want them. You can save and come back before the deadline.'; action = <Action to="/candidate/choices">Start choice filling</Action> }
    else if (!list.locked) { title = 'Your choices are saved but not locked'; body = `You have ${list.choices.length} choices. Lock them when you are sure; a saved list is locked for you at the deadline.`; action = <Action to="/candidate/choices">Review and lock</Action> }
    else { title = 'Your choices are locked'; body = `${list.choices.length} choices are locked for ${stage.round!.name}. Allotment starts automatically when choice filling closes.`; action = <Link className="link text-sm font-semibold" to="/candidate/choices">View your locked list</Link> }
  } else if (stage.kind === 'ALLOTMENT') {
    const p = progress.data
    body = (
      <>
        <span>Candidates are being considered in rank order. Your result appears here as soon as it is published.</span>
        {p && p.total > 0 && <span className="mt-4 block"><Progress value={p.processed} max={p.total} label={`${fmt.n(p.processed)} of ${fmt.n(p.total)} candidates considered`} /></span>}
      </>
    )
  } else if (stage.kind === 'DECISIONS') {
    if (held?.status === 'ALLOTTED') { title = `You have been allotted a seat in ${stage.round!.name}`; body = `${seat ?? 'Your seat'}. Accept and freeze it, float for an upgrade, or surrender it before the window closes.`; action = <Action to="/candidate/allotment">Record your decision</Action> }
    else if (frozen) { title = 'Seat accepted and frozen'; body = `${seat ?? 'Your seat'} is yours. Download the allotment letter and report to the college.`; action = <Action to="/candidate/letter">Allotment letter</Action> }
    else if (held?.status === 'UPGRADE_REQUESTED') { title = 'You are floating for an upgrade'; body = `You keep ${seat ?? 'your seat'}. Fill choices in ${stage.next?.name ?? 'the next round'} with programmes you prefer over it.`; action = <Link className="link text-sm font-semibold" to="/candidate/allotment">Change your decision</Link> }
    else if (result?.outcome === 'UNALLOCATED') { title = `No seat in ${stage.round!.name}`; body = stage.next ? `Seats surrendered and freed by upgrades are offered in ${stage.next.name}. Check the closing ranks and fill choices when it opens.` : 'There are no further rounds this year.'; action = <Link className="link text-sm font-semibold" to="/cutoffs">See closing ranks</Link> }
    else { title = `${stage.round!.name} results are out`; action = <Action to="/candidate/allotment">See your result</Action> }
  } else if (stage.kind === 'CONCLUDED') {
    if (held) { title = frozen ? 'Your seat is confirmed' : 'Counselling has concluded'; body = `${seat ?? 'Your seat'}. Report to the college with your allotment letter and original documents.`; action = <Action to="/candidate/letter">Allotment letter</Action> }
    else { title = 'Counselling has concluded'; body = 'You were not allotted a seat this year.' }
  } else if (frozen) {
    title = 'Seat accepted and frozen'; body = `${seat ?? 'Your seat'} is confirmed. You will not take part in later rounds.`; action = <Action to="/candidate/letter">Allotment letter</Action>
  }

  return (
    <section className="flex flex-col rounded-lg border border-ink/20 bg-paper p-6">
      <p className="text-2xs font-bold tracking-[0.12em] text-ink-3 uppercase">What to do now</p>
      <h2 className="mt-2 text-xl font-bold text-balance">{title}</h2>
      <div className="mt-2 max-w-xl text-sm text-ink-2">{body}</div>
      <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
        {action ?? <span />}
        {left && stage.until && (
          <p className="text-right text-xs text-ink-3">
            {stage.kind === 'CHOICE_FILLING' ? 'Choice filling closes in' : stage.kind === 'DECISIONS' ? 'Decision window closes in' : 'Opens in'}
            <span className="block text-xl font-bold text-ink tabular-nums">{left}</span>
          </p>
        )}
      </div>
    </section>
  )
}
