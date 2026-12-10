import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { Round } from '../../api/types'
import { useCandidate } from '../../lib/candidate'
import { countdown, useNow } from '../../lib/season'
import { catalogue, student } from '../../api/clients'
import { describeError, isApiError } from '../../api/errors'
import { useSession } from '../../api/session'
import type { Allocation, DecisionAction } from '../../api/types'
import { OutcomeMark } from '../../components/status'
import { Button, EmptyState, ErrorNotice, KeyValues, Notice, PageHeader, Receipt, Section, SkeletonBlock, type ReceiptData } from '../../components/ui'
import { config } from '../../config'
import { invalidateCatalogue, useCatalogueIndex } from '../../lib/catalogueIndex'
import { cn, fmt } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'

const HOLDING = ['ALLOTTED', 'ACCEPTED', 'UPGRADE_REQUESTED']

const actions: { action: DecisionAction; title: string; button: string; body: string; confirm?: string }[] = [
  { action: 'ACCEPT', title: 'Accept and freeze', button: 'Accept and freeze', body: 'You are happy with this seat. You stop taking part in later rounds and can download your allotment letter.' },
  { action: 'REQUEST_UPGRADE', title: 'Accept and float', button: 'Float for upgrade', body: 'You keep this seat but want a higher choice. In the next round you are considered only for programmes you rank above it; if none opens up, you keep this one.' },
  { action: 'RELEASE', title: 'Surrender', button: 'Surrender seat', body: 'You give the seat back now so another candidate can have it. You can still fill choices in the next round.', confirm: 'Surrender this seat? It goes to other candidates immediately and cannot be taken back.' },
]

/** The latest published round's result, or one chosen from the URL. */
export function AllotmentDecisionPage() {
  const { roundId: param } = useParams()
  const { rounds, stage } = useCandidate()
  if (!rounds.data || !stage) return <SkeletonBlock lines={6} />
  const published = rounds.data.filter((r) => r.status === 'PUBLISHED')
  const round = (param && published.find((r) => r._id === param)) || published.at(-1)
  if (!round) {
    return (
      <>
        <PageHeader title="Allotment & decision" />
        <EmptyState title={stage.kind === 'ALLOTMENT' ? 'Allotment is running now' : 'No results yet'}>
          {stage.kind === 'ALLOTMENT' ? 'Your result appears here as soon as it is published.' : 'Results appear here after the first round’s allotment. See the schedule for dates.'}
        </EmptyState>
      </>
    )
  }
  return <Result key={round._id} roundId={round._id} others={published.filter((r) => r._id !== round._id)} />
}

function Result({ roundId, others }: { roundId: string; others: Round[] }) {
  const now = useNow(1000)
  const session = useSession('student')!
  const year = session.account.academicYear ?? config.academicYear
  const round = useAsync(() => catalogue.round(roundId).then((r) => r.data), [roundId])
  const result = useAsync(() => student.result(roundId).then((r) => r.data), [roundId, session.route])
  const index = useCatalogueIndex(year)
  const [allocation, setAllocation] = useState<Allocation | null>(null)
  const [busy, setBusy] = useState<DecisionAction | null>(null)
  const [confirming, setConfirming] = useState<DecisionAction | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [receipt, setReceipt] = useState<ReceiptData | null>(null)

  const current = allocation ?? result.data?.allocation ?? null
  const pool = current ? index.data?.poolById.get(current.seatMatrix) : undefined

  async function decide(action: DecisionAction) {
    if (!current) return
    setBusy(action)
    setError(null)
    try {
      const res = await student.decide(current._id, roundId, action)
      setAllocation(res.data)
      setConfirming(null)
      invalidateCatalogue()
      index.reload()
      setReceipt({
        title: { ACCEPT: 'Seat accepted and frozen', RELEASE: 'Seat surrendered', REQUEST_UPGRADE: 'Seat accepted, floating for upgrade' }[action],
        requestId: res.requestId,
        at: Date.now(),
        route: res.route,
        lines: [
          ['Seat', pool ? `${pool.branch.programCode}, ${pool.college.name}` : fmt.shortId(current.seatMatrix)],
          ['Category', pool?.category ?? '—'],
          ['College', pool?.college.name ?? '—'],
          ['Decision', { ACCEPT: 'Freeze', RELEASE: 'Surrender', REQUEST_UPGRADE: 'Float' }[action]],
        ],
      })
    } catch (err) {
      setError(err)
    } finally {
      setBusy(null)
    }
  }

  const unpublished = isApiError(result.error) && result.error.code === 'RESULT_UNPUBLISHED'
  const notFound = isApiError(result.error) && result.error.status === 404
  const canDecide = round.data?.status === 'PUBLISHED' && Date.parse(round.data.endDate) > now && current && HOLDING.includes(current.status)
  const err = error ? describeError(error) : null

  return (
    <>
      <PageHeader
        title={round.data ? `Allotment & decision · ${round.data.name}` : 'Allotment & decision'}
        description={round.data && (
          <span className="inline-flex flex-wrap items-center gap-x-4 gap-y-1">
            {Date.parse(round.data.endDate) > now
              ? <span>Decision window closes {fmt.dateTime(round.data.endDate)} · <b className="text-ink tabular-nums">{countdown(round.data.endDate, now)}</b> left</span>
              : <span>Decision window closed {fmt.dateTime(round.data.endDate)}</span>}
            {others.length > 0 && <span className="text-xs">Earlier results: {others.map((r, i) => <span key={r._id}>{i > 0 && ', '}<Link className="link" to={`/candidate/allotment/${r._id}`}>{r.name}</Link></span>)}</span>}
          </span>
        )}
      />
      {unpublished ? (
        <Notice tone="neutral" title="Results for this round are not published yet.">They are published automatically once every candidate has been considered.</Notice>
      ) : notFound ? (
        <Notice tone="neutral" title="No result recorded for you in this round.">You did not take part in this round.</Notice>
      ) : result.error || round.error ? (
        <ErrorNotice error={result.error ?? round.error} onRetry={() => { result.reload(); round.reload() }} />
      ) : !result.data || !round.data ? (
        <SkeletonBlock lines={5} />
      ) : (
        <div className="space-y-5">
          {receipt && <Receipt data={receipt} onDismiss={() => setReceipt(null)} />}
          <div className={cn('rounded-lg border p-5', result.data.outcome === 'ALLOTTED' ? 'border-ink/20 bg-pear-50' : 'border-rule bg-paper')}>
            <OutcomeMark outcome={result.data.outcome} />
            {result.data.outcome === 'ALLOTTED' && current ? (
              <>
                <p className="mt-1 text-xs font-semibold text-pear-ink">{current.round === roundId ? 'You have been allotted' : 'You keep your seat from an earlier round'}</p>
                <p className="mt-1 text-xl font-bold">{pool ? pool.branch.name : 'Allotted seat'}</p>
                <p className="text-md text-ink-2">{pool ? fmt.college(pool.college) : fmt.shortId(current.seatMatrix)}</p>
                <KeyValues
                  className="mt-4 max-w-lg"
                  items={[
                    ['Seat category', pool ? (pool.category === 'OPEN' ? 'General merit' : pool.category) : '—'],
                    ['Your choice number', String(current.preferenceOrder)],
                    ['Your rank', fmt.n(current.rankSnapshot)],
                    ['Decision', { ALLOTTED: 'Not recorded yet', ACCEPTED: 'Accepted and frozen', UPGRADE_REQUESTED: 'Floating for upgrade', RELEASED: 'Surrendered', UPGRADED: 'Upgraded to a better seat', CANCELLED: 'Cancelled' }[current.status]],
                  ]}
                />
              </>
            ) : (
              <>
                <p className="mt-2 text-lg font-bold">No seat this round</p>
                <p className="mt-1 text-sm text-ink-2">None of your choices had a seat left that you were eligible for when your rank came up. You can fill choices again in the next round; the <Link to="/cutoffs" className="link">closing ranks</Link> show where each programme filled.</p>
              </>
            )}
          </div>

          {current && HOLDING.includes(current.status) && (
            <Section title="Your decision" description={canDecide ? 'Choose one before the window closes. You can switch between freeze and float until then; a surrender is final.' : 'The decision window for this round has closed.'}>
              {err && <Notice tone="bad" title={err.title} className="mb-4">{err.detail}</Notice>}
              <div className="grid gap-3 md:grid-cols-3">
                {actions.map((a) => {
                  const disabled = !canDecide || (a.action === 'REQUEST_UPGRADE' && !round.data!.allowUpgrade) || (a.action === 'RELEASE' && !round.data!.allowRelease)
                  const isCurrent = (a.action === 'ACCEPT' && current.status === 'ACCEPTED') || (a.action === 'REQUEST_UPGRADE' && current.status === 'UPGRADE_REQUESTED')
                  return (
                    <div key={a.action} className={cn('flex flex-col rounded-md border p-4', isCurrent ? 'border-ink bg-cornflower-50' : 'border-rule bg-paper')}>
                      <p className="text-sm font-bold">{a.title}</p>
                      <p className="mt-1 flex-1 text-sm text-ink-2">{a.body}</p>
                      {a.action === 'REQUEST_UPGRADE' && !round.data!.allowUpgrade && <p className="mt-2 text-xs text-ink-3">This is the final round, so there is nothing to float into.</p>}
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        {isCurrent ? (
                          <span className="text-xs font-bold text-cornflower-ink">Your current choice</span>
                        ) : confirming === a.action ? (
                          <>
                            <p className="w-full text-xs font-semibold text-bad">{a.confirm}</p>
                            <Button size="sm" variant="danger" loading={busy === a.action} onClick={() => decide(a.action)}>Yes, surrender</Button>
                            <Button size="sm" variant="quiet" onClick={() => setConfirming(null)}>Keep seat</Button>
                          </>
                        ) : (
                          <Button
                            size="sm"
                            variant={a.action === 'RELEASE' ? 'danger' : a.action === 'ACCEPT' ? 'primary' : 'secondary'}
                            disabled={disabled || busy !== null}
                            loading={busy === a.action}
                            onClick={() => (a.confirm ? setConfirming(a.action) : decide(a.action))}
                          >
                            {a.button}
                          </Button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </Section>
          )}
          {current && !HOLDING.includes(current.status) && (
            <Notice tone="neutral" title={current.status === 'UPGRADED' ? 'You moved to a better seat in a later round.' : `This seat was ${current.status === 'RELEASED' ? 'surrendered' : 'cancelled'}.`}>See <Link to="/candidate/history" className="link">your history</Link> for every seat you have held.</Notice>
          )}
        </div>
      )}
    </>
  )
}
