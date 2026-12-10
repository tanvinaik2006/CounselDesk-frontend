import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { catalogue, student } from '../../api/clients'
import { describeError, isApiError } from '../../api/errors'
import { useSession } from '../../api/session'
import type { Allocation, DecisionAction } from '../../api/types'
import { AllocationStatusMark, OutcomeMark, RoundStatusMark } from '../../components/status'
import { Button, ErrorNotice, KeyValues, Notice, PageHeader, Receipt, Section, SkeletonBlock, type ReceiptData } from '../../components/ui'
import { config } from '../../config'
import { invalidateCatalogue, useCatalogueIndex } from '../../lib/catalogueIndex'
import { cn, fmt } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'

const HOLDING = ['ALLOTTED', 'ACCEPTED', 'UPGRADE_REQUESTED']

const actions: { action: DecisionAction; title: string; body: string; confirm?: string }[] = [
  { action: 'ACCEPT', title: 'Accept this seat', body: 'Keep the seat and stop here. You will not be considered for upgrades in later rounds.' },
  { action: 'REQUEST_UPGRADE', title: 'Keep it and ask for an upgrade', body: 'You hold this seat while later rounds look for a higher choice on your list. If none frees up, you keep this one.' },
  { action: 'RELEASE', title: 'Release this seat', body: 'Give the seat back now so someone else can take it. You stay in counselling but no longer hold a seat.', confirm: 'Release the seat? It goes back to the pool immediately.' },
]

export function Result() {
  const { roundId = '' } = useParams()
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
        title: { ACCEPT: 'Seat accepted', RELEASE: 'Seat released', REQUEST_UPGRADE: 'Upgrade requested' }[action],
        requestId: res.requestId,
        at: Date.now(),
        route: res.route,
        lines: [
          ['Seat', pool ? `${pool.branch.programCode}, ${pool.college.name}` : fmt.shortId(current.seatMatrix)],
          ['Category', pool?.category ?? '—'],
          ['Allocation', fmt.shortId(res.data._id)],
          ['Status now', fmt.enumLabel(res.data.status)],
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
  const canDecide = round.data?.status === 'PUBLISHED' && current && HOLDING.includes(current.status)
  const err = error ? describeError(error) : null

  return (
    <>
      <Link to="/student" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Your rounds
      </Link>
      <PageHeader
        title={round.data ? `${round.data.name} result` : 'Result'}
        description={round.data && <span className="inline-flex flex-wrap items-center gap-3"><RoundStatusMark status={round.data.status} /> Decision window closes {fmt.dateTime(round.data.endDate)}</span>}
      />
      {unpublished ? (
        <Notice tone="neutral" title="Results for this round are not published yet.">The counselling office publishes them after every student has been processed.</Notice>
      ) : notFound ? (
        <Notice tone="neutral" title="No result recorded for you in this round.">If you locked a list, your result appears once the round is processed and published.</Notice>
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
                <p className="mt-2 text-xl font-bold">{pool ? pool.branch.name : 'Allotted seat'}</p>
                <p className="text-md text-ink-2">{pool ? `${pool.college.name}, ${pool.college.location}` : fmt.shortId(current.seatMatrix)}</p>
                <KeyValues
                  className="mt-4 max-w-lg"
                  items={[
                    ['Category pool', <span className="font-mono text-xs">{pool?.category ?? '—'}</span>],
                    ['Your preference', `Choice ${current.preferenceOrder}`],
                    ['Rank at allocation', fmt.n(current.rankSnapshot)],
                    ['Seat status', <AllocationStatusMark status={current.status} />],
                    ['Why', result.data.reason],
                  ]}
                />
              </>
            ) : (
              <>
                <p className="mt-2 text-lg font-bold">{result.data.outcome === 'FAILED' ? 'Processing failed for you in this round' : 'No seat this round'}</p>
                <p className="mt-1 text-sm text-ink-2">{result.data.reason}. {result.data.outcome === 'UNALLOCATED' && 'You can take part in the next round with a new list.'}</p>
              </>
            )}
          </div>

          {current && HOLDING.includes(current.status) && (
            <Section title="Your decision" description={canDecide ? 'Choose one. You can change from accept or upgrade until the window closes; a release is final.' : 'Decisions open once this round is published.'}>
              {err && <Notice tone="bad" title={err.title} className="mb-4">{err.detail}</Notice>}
              <div className="grid gap-3 md:grid-cols-3">
                {actions.map((a) => {
                  const disabled = !canDecide || (a.action === 'REQUEST_UPGRADE' && !round.data!.allowUpgrade) || (a.action === 'RELEASE' && !round.data!.allowRelease)
                  const isCurrent = (a.action === 'ACCEPT' && current.status === 'ACCEPTED') || (a.action === 'REQUEST_UPGRADE' && current.status === 'UPGRADE_REQUESTED')
                  return (
                    <div key={a.action} className={cn('flex flex-col rounded-md border p-4', isCurrent ? 'border-ink bg-cornflower-50' : 'border-rule bg-paper')}>
                      <p className="text-sm font-bold">{a.title}</p>
                      <p className="mt-1 flex-1 text-sm text-ink-2">{a.body}</p>
                      {a.action === 'REQUEST_UPGRADE' && !round.data!.allowUpgrade && <p className="mt-2 text-xs text-ink-3">Upgrades are not offered in this round.</p>}
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        {isCurrent ? (
                          <span className="text-xs font-bold text-cornflower-ink">Your current choice</span>
                        ) : confirming === a.action ? (
                          <>
                            <p className="w-full text-xs font-semibold text-bad">{a.confirm}</p>
                            <Button size="sm" variant="danger" loading={busy === a.action} onClick={() => decide(a.action)}>Yes, release</Button>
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
                            {a.title.split(' ')[0] === 'Keep' ? 'Request upgrade' : a.title.split(' ')[0]}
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
            <Notice tone="neutral" title={`This seat is ${fmt.enumLabel(current.status).toLowerCase()}.`}>See your allocation history for every seat you have held.</Notice>
          )}
        </div>
      )}
    </>
  )
}
