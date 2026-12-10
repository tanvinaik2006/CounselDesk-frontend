import { ArrowDown, ArrowUp, Copy, GripVertical, Lock, Plus, Search, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { Allocation, Round } from '../../api/types'
import { useCandidate } from '../../lib/candidate'
import { countdown, useNow } from '../../lib/season'
import { catalogue, student } from '../../api/clients'
import { describeError, isApiError } from '../../api/errors'
import { useSession } from '../../api/session'
import type { PreferenceList } from '../../api/types'
import { Button, EmptyState, ErrorNotice, Notice, PageHeader, Receipt, Section, SkeletonBlock, StatusMark, type ReceiptData } from '../../components/ui'
import { config } from '../../config'
import { invalidateCatalogue, useCatalogueIndex } from '../../lib/catalogueIndex'
import { cn, fmt } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'

type Choice = { college: string; branch: string }

async function loadList(roundId: string): Promise<PreferenceList | null> {
  try {
    return (await student.preferences(roundId)).data
  } catch (error) {
    if (isApiError(error) && error.status === 404 && error.code === 'NOT_FOUND') return null
    throw error
  }
}

const categoryOrder = ['OPEN', 'OBC', 'EWS', 'SC', 'ST']

/** Choice filling for the open round, or a read-only view of the latest list. */
export function Choices() {
  const { roundId: param } = useParams()
  const { rounds, stage, held } = useCandidate()
  if (!rounds.data || !stage) return <SkeletonBlock lines={6} />
  const open = rounds.data.find((r) => r.status === 'OPEN')
  const latest = [...rounds.data].reverse().find((r) => r.status !== 'DRAFT')
  const round = (param && rounds.data.find((r) => r._id === param)) || open || latest
  if (!round) {
    const first = rounds.data[0]
    return <EmptyState title="Choice filling has not opened yet">{first ? `${first.name} choice filling opens ${fmt.dateTime(first.startDate)}.` : 'The schedule has not been announced.'}</EmptyState>
  }
  const previous = rounds.data.find((r) => r.roundNumber === round.roundNumber - 1)
  return <ChoiceList key={round._id} roundId={round._id} previous={previous} held={held} others={rounds.data.filter((r) => r._id !== round._id && r.status !== 'DRAFT')} />
}

function ChoiceList({ roundId, previous, held, others }: { roundId: string; previous?: Round; held?: Allocation; others: Round[] }) {
  const session = useSession('student')!
  const now = useNow(1000)
  const year = session.account.academicYear ?? config.academicYear
  const round = useAsync(() => catalogue.round(roundId).then((r) => r.data), [roundId])
  const server = useAsync(() => loadList(roundId), [roundId, session.route])
  const index = useCatalogueIndex(year)

  const [draft, setDraft] = useState<Choice[]>([])
  const [dirty, setDirty] = useState(false)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<'save' | 'lock' | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [confirmLock, setConfirmLock] = useState(false)
  const [receipt, setReceipt] = useState<ReceiptData | null>(null)
  const [dragIndex, setDragIndex] = useState<number | null>(null)

  useEffect(() => {
    if (server.data !== undefined && !dirty) setDraft((server.data?.choices ?? []).map((c) => ({ college: c.college, branch: c.branch })))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [server.data])

  const list = server.data ?? null
  const frozen = held?.status === 'ACCEPTED'
  const floating = held?.status === 'UPGRADE_REQUESTED'
  const editable = round.data?.status === 'OPEN' && !list?.locked && !frozen
  const heldPool = held ? index.data?.poolById.get(held.seatMatrix) : undefined
  const chosen = new Set(draft.map((c) => c.branch))
  const available = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (index.data?.offered ?? []).filter(
      (o) => !chosen.has(o.branch._id) && (!q || `${o.branch.name} ${o.branch.programCode} ${o.college.name} ${o.college.location}`.toLowerCase().includes(q)),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index.data, query, draft])

  const change = (next: Choice[]) => {
    setDraft(next)
    setDirty(true)
    setConfirmLock(false)
  }
  const move = (from: number, to: number) => {
    if (to < 0 || to >= draft.length || from === to) return
    const next = [...draft]
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    change(next)
  }

  async function copyPrevious() {
    if (!previous) return
    setError(null)
    try {
      const old = await loadList(previous._id)
      const heldBranch = held ? index.data?.poolById.get(held.seatMatrix)?.branch._id : undefined
      let choices = (old?.choices ?? []).map((c) => ({ college: c.college, branch: c.branch }))
      if (floating && heldBranch) {
        const cut = choices.findIndex((c) => c.branch === heldBranch)
        if (cut >= 0) choices = choices.slice(0, cut)
      }
      change(choices)
    } catch (err) {
      setError(err)
    }
  }

  async function save() {
    setBusy('save')
    setError(null)
    try {
      const res = await student.savePreferences(roundId, draft, list ? list.__v : undefined)
      server.setData(res.data)
      setDirty(false)
      setReceipt({
        title: 'Choices saved',
        requestId: res.requestId,
        at: Date.now(),
        route: res.route,
        lines: [
          ['Round', round.data?.name ?? '—'],
          ['Choices', String(res.data.choices.length)],
          ['Status', res.data.locked ? 'Locked' : 'Saved, not locked'],
          ['Deadline', fmt.dateTime(round.data?.preferenceDeadline)],
        ],
      })
    } catch (err) {
      setError(err)
    } finally {
      setBusy(null)
    }
  }

  async function lock() {
    setBusy('lock')
    setError(null)
    try {
      const res = await student.lock(roundId)
      server.setData(res.data)
      setConfirmLock(false)
      invalidateCatalogue()
      setReceipt({
        title: 'Choices locked',
        requestId: res.requestId,
        at: Date.now(),
        route: res.route,
        lines: [
          ['Round', round.data?.name ?? '—'],
          ['Choices', String(res.data.choices.length)],
          ['Locked at', fmt.time(res.data.lockedAt)],
          ['First choice', (() => { const b = index.data?.branchById.get(res.data.choices[0]?.branch); return b ? `${b.branch.programCode}, ${b.college.name}` : '—' })()],
        ],
      })
    } catch (err) {
      setError(err)
    } finally {
      setBusy(null)
    }
  }

  const err = error ? describeError(error) : null
  const loading = !round.data || server.data === undefined || !index.data

  return (
    <>
      <PageHeader
        title={round.data ? `Choice filling · ${round.data.name}` : 'Choice filling'}
        description={
          round.data && (
            <span className="inline-flex flex-wrap items-center gap-x-4 gap-y-1">
              {round.data.status === 'OPEN' ? (
                <span>Closes {fmt.dateTime(round.data.preferenceDeadline)} · <b className="text-ink tabular-nums">{countdown(round.data.preferenceDeadline, now)}</b> left</span>
              ) : (
                <span>Choice filling closed {fmt.dateTime(round.data.preferenceDeadline)}</span>
              )}
              {list?.locked && <StatusMark tone="ok">Locked {fmt.dateTime(list.lockedAt)}</StatusMark>}
              {others.length > 0 && (
                <span className="text-xs">Other rounds: {others.map((r, i) => <span key={r._id}>{i > 0 && ', '}<Link className="link" to={`/candidate/choices/${r._id}`}>{r.name}</Link></span>)}</span>
              )}
            </span>
          )
        }
      />

      {round.error || server.error || index.error ? (
        <ErrorNotice error={round.error ?? server.error ?? index.error} onRetry={() => { round.reload(); server.reload(); index.reload() }} />
      ) : loading ? (
        <SkeletonBlock lines={6} />
      ) : (
        <div className="space-y-5">
          {frozen && round.data!.status === 'OPEN' ? (
            <Notice tone="ok" title="You have accepted and frozen your seat.">You do not take part in this round. {heldPool ? `Your seat: ${heldPool.branch.name}, ${heldPool.college.name}.` : ''}</Notice>
          ) : !editable && (
            <Notice tone={list?.locked ? 'ok' : 'neutral'} title={list?.locked ? 'Your choices are locked.' : round.data!.status === 'DRAFT' ? 'This round has not opened yet.' : 'Choice filling for this round has closed.'}>
              {list?.locked ? 'Allotment uses exactly this order. It cannot change for this round.' : list ? 'You can view your list but not change it.' : 'You did not save choices for this round.'}
            </Notice>
          )}
          {editable && floating && heldPool && (
            <Notice tone="info" title="You are floating for an upgrade.">
              You hold {heldPool.branch.name}, {heldPool.college.name}. Add only programmes you would prefer over it. Your current seat is kept as your last option, and you keep it if nothing above opens up.
            </Notice>
          )}
          {editable && !list?.locked && <p className="text-sm text-ink-2">Save as often as you like. A saved list is locked for you when choice filling closes; unsaved changes are not considered.</p>}
          {err && (
            <Notice
              tone="bad"
              title={err.title}
              action={err.code === 'VERSION_CONFLICT' ? <Button size="sm" onClick={() => { setDirty(false); setError(null); server.reload() }}>Load latest list</Button> : undefined}
            >
              {err.code === 'VERSION_CONFLICT' ? 'Loading the latest list discards your unsaved changes here.' : err.detail}
            </Notice>
          )}
          {receipt && <Receipt data={receipt} onDismiss={() => setReceipt(null)} />}

          <div className={cn('grid items-start gap-5', editable && 'lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]')}>
            <Section
              title="Your choices"
              description={editable ? 'Your first choice at the top. Drag rows or use the arrows to reorder.' : undefined}
              actions={dirty && <StatusMark tone="warn" fill="hollow">Unsaved changes</StatusMark>}
              flush
            >
              {draft.length === 0 ? (
                <EmptyState
                  title="No choices yet"
                  action={editable && previous ? <Button size="sm" icon={<Copy className="size-3.5" />} onClick={copyPrevious}>Start from my {previous.name} list</Button> : undefined}
                >
                  {editable ? 'Add programmes from the list on the right. There is no limit; only the order matters.' : 'You did not save choices for this round.'}
                </EmptyState>
              ) : (
                <ol className="divide-y divide-rule">
                  {draft.map((choice, i) => {
                    const info = index.data!.branchById.get(choice.branch)
                    const seats = index.data!.offered.find((o) => o.branch._id === choice.branch)?.pools.reduce((n, p) => n + p.availableSeats, 0)
                    return (
                      <li
                        key={choice.branch}
                        draggable={editable}
                        onDragStart={() => setDragIndex(i)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => { if (dragIndex !== null) move(dragIndex, i); setDragIndex(null) }}
                        onDragEnd={() => setDragIndex(null)}
                        className={cn('flex items-center gap-3 px-3 py-2.5', dragIndex === i && 'bg-cornflower-50', editable && 'cursor-grab active:cursor-grabbing')}
                      >
                        {editable && <GripVertical aria-hidden className="size-4 shrink-0 text-ink-3" />}
                        <span className="grid size-7 shrink-0 place-items-center rounded-sm border border-ink/70 text-xs font-bold tabular-nums">{i + 1}</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">{info ? info.branch.name : 'Programme'} <span className="font-mono text-xs font-normal text-ink-3">{info?.branch.programCode}</span></p>
                          <p className="truncate text-xs text-ink-3">{info ? fmt.college(info.college) : choice.branch}</p>
                        </div>
                        {seats !== undefined && <span className="hidden text-xs text-ink-3 sm:block">{seats} open</span>}
                        {editable && (
                          <div className="flex shrink-0 items-center">
                            <button type="button" className="rounded p-1.5 text-ink-2 hover:bg-ink/5 hover:text-ink disabled:opacity-30" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={`Move choice ${i + 1} up`}><ArrowUp className="size-4" /></button>
                            <button type="button" className="rounded p-1.5 text-ink-2 hover:bg-ink/5 hover:text-ink disabled:opacity-30" onClick={() => move(i, i + 1)} disabled={i === draft.length - 1} aria-label={`Move choice ${i + 1} down`}><ArrowDown className="size-4" /></button>
                            <button type="button" className="rounded p-1.5 text-ink-2 hover:bg-bad-50 hover:text-bad" onClick={() => change(draft.filter((_, j) => j !== i))} aria-label={`Remove choice ${i + 1}`}><X className="size-4" /></button>
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ol>
              )}
              {editable && (
                <div className="flex flex-wrap items-center gap-2 border-t border-rule bg-canvas px-3 py-3">
                  <Button variant="primary" loading={busy === 'save'} disabled={!dirty || busy !== null} onClick={save}>
                    Save choices
                  </Button>
                  {dirty && (
                    <Button variant="quiet" disabled={busy !== null} onClick={() => { setDirty(false); setDraft((list?.choices ?? []).map((c) => ({ college: c.college, branch: c.branch }))) }}>
                      Discard changes
                    </Button>
                  )}
                  <div className="ml-auto flex items-center gap-2">
                    {confirmLock ? (
                      <>
                        <span className="text-xs font-semibold text-ink-2">Lock {draft.length} choices? This cannot be undone.</span>
                        <Button variant="primary" icon={<Lock className="size-3.5" />} loading={busy === 'lock'} onClick={lock}>Lock now</Button>
                        <Button variant="quiet" onClick={() => setConfirmLock(false)}>Cancel</Button>
                      </>
                    ) : (
                      <Button
                        icon={<Lock className="size-3.5" />}
                        disabled={!list || dirty || draft.length === 0 || busy !== null}
                        title={!list ? 'Save the list first' : dirty ? 'Save your changes first' : undefined}
                        onClick={() => setConfirmLock(true)}
                      >
                        Lock choices
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </Section>

            {editable && (
              <Section title="Add programmes" description={`${index.data!.offered.length} programmes with seats this year`} flush>
                <div className="border-b border-rule p-3">
                  <label className="relative block">
                    <span className="sr-only">Search programmes</span>
                    <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-3" />
                    <input className="field pl-8" placeholder="Search by programme, college or city" value={query} onChange={(e) => setQuery(e.target.value)} />
                  </label>
                </div>
                <ul className="max-h-[32rem] divide-y divide-rule overflow-y-auto">
                  {available.length === 0 ? (
                    <li className="px-4 py-6 text-sm text-ink-2">{query ? 'No programme matches that search.' : 'Every offered programme is already in your list.'}</li>
                  ) : (
                    available.map((o) => {
                      const open = o.pools.reduce((n, p) => n + p.availableSeats, 0)
                      return (
                        <li key={o.branch._id} className="flex items-center gap-3 px-3 py-2.5">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">{o.branch.name} <span className="font-mono text-xs font-normal text-ink-3">{o.branch.programCode}</span></p>
                            <p className="truncate text-xs text-ink-3">{o.college.name} · {open} open across {o.pools.map((p) => p.category).sort((a, b) => categoryOrder.indexOf(a) - categoryOrder.indexOf(b)).join(', ')}</p>
                          </div>
                          <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => change([...draft, { college: o.college._id, branch: o.branch._id }])}>
                            Add
                          </Button>
                        </li>
                      )
                    })
                  )}
                </ul>
              </Section>
            )}
          </div>
        </div>
      )}
    </>
  )
}
