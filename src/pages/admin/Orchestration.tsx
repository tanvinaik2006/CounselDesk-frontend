import type { ReactNode } from 'react'
import { Play, Square } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { catalogue, e2 } from '../../api/clients'
import { useEngines } from '../../api/engines'
import { describeError } from '../../api/errors'
import type { E2Result, E2RoundStatus } from '../../api/types'
import { E2StateMark, OutcomeMark, RoundStatusMark } from '../../components/status'
import { Button, ErrorNotice, Notice, PageHeader, Progress, Section, SkeletonBlock, SkeletonRows, Table, Td, Th } from '../../components/ui'
import { config } from '../../config'
import { workloadOf } from '../../fallback/e2'
import { localStudents } from '../../fallback/e1'
import { invalidateCatalogue, useCatalogueIndex } from '../../lib/catalogueIndex'
import { cn, fmt } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'

const PAGE = 100

export function Orchestration() {
  const { demoMode, engines } = useEngines()
  const e2Local = demoMode || engines.e2.mode === 'fallback'
  const e1Local = demoMode || engines.e1.mode === 'fallback'
  const [anyRunning, setAnyRunning] = useState(false)
  const runs = useAsync(() => e2.rounds().then((r) => r.data), [], { pollMs: anyRunning ? 900 : 5000 })
  const e1Rounds = useAsync(() => catalogue.rounds({ academicYear: config.academicYear, limit: 100 }).then((r) => r.data.items), [], { pollMs: 8000 })
  const failed = useAsync(() => e2.failed().then((r) => r.data), [], { pollMs: anyRunning ? 2000 : 8000 })
  const [selected, setSelected] = useState(1)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    const running = runs.data?.some((r) => r.state === 'RUNNING') ?? false
    setAnyRunning(running)
    if (!running) invalidateCatalogue()
  }, [runs.data])

  async function act(kind: 'start' | 'cancel', n: number) {
    setBusy(`${kind}-${n}`)
    setError(null)
    try {
      const res = kind === 'start' ? await e2.start(n) : await e2.cancel(n)
      runs.setData((list) => (list ?? []).map((r) => (r.round === n ? res.data : r)))
      setSelected(n)
      setAnyRunning(res.data.state === 'RUNNING')
    } catch (err) {
      setError(err)
    } finally {
      setBusy(null)
    }
  }

  const err = error ? describeError(error) : null
  return (
    <>
      <PageHeader
        title="Allocation runs"
        description="E2 runs a round with a bounded job queue and a fixed worker pool, then commits results strictly in rank order. Start a round once its E1 status is PROCESSING."
      />
      <div className="space-y-5">
        {err && <Notice tone="bad" title={err.title}>{err.code && <span className="font-mono text-xs">{err.code}</span>}</Notice>}
        {runs.error ? (
          <ErrorNotice error={runs.error} onRetry={runs.reload} />
        ) : !runs.data ? (
          <SkeletonBlock lines={4} />
        ) : (
          <div className="grid gap-4 lg:grid-cols-3">
            {runs.data.map((run) => {
              const e1 = e1Rounds.data?.find((r) => r.roundNumber === run.round)
              const work = e2Local ? workloadOf(run.round) : null
              return (
                <RunPanel
                  key={run.round}
                  run={run}
                  selected={selected === run.round}
                  onSelect={() => setSelected(run.round)}
                  e1Status={e1 ? <RoundStatusMark status={e1.status} /> : <span className="text-xs text-ink-3">No E1 round {run.round}</span>}
                  workload={work ? (work.workload === 'linked' ? 'Linked to the local E1 replica: real students, real seat pools' : 'Synthetic workload (E2 fake mode: 250 students, pools CS/EE/ME/CE)') : undefined}
                  onStart={() => act('start', run.round)}
                  onCancel={() => act('cancel', run.round)}
                  busy={busy}
                />
              )
            })}
          </div>
        )}
        {e2Local && !e1Local && (
          <Notice tone="warn" title="E2 is local but E1 is live.">
            The local E2 cannot reach live E1 (that needs the worker secret, which never ships to the browser), so it runs E2’s synthetic workload instead.
          </Notice>
        )}
        {!e2Local && (
          <p className="text-xs text-ink-3">
            Live E2 decides its own workload: in fake mode it allocates 250 synthetic students; in live mode it pulls PROCESSING students from E1 with the worker secret.
          </p>
        )}

        <CommitTape round={selected} run={runs.data?.find((r) => r.round === selected)} />
        <Results round={selected} run={runs.data?.find((r) => r.round === selected)} e1Local={e1Local} />

        <Section title="Failed jobs" description="Students whose processing still failed after E2’s retries with exponential backoff." flush>
          {failed.error ? (
            <div className="p-4"><ErrorNotice error={failed.error} onRetry={failed.reload} /></div>
          ) : (
            <Table caption="Failed jobs">
              <thead>
                <tr><Th>Student</Th><Th align="right">Round</Th><Th align="right">Attempts</Th><Th>Error</Th></tr>
              </thead>
              <tbody>
                {!failed.data ? (
                  <SkeletonRows rows={2} cols={4} />
                ) : failed.data.length === 0 ? (
                  <tr><Td colSpan={4} className="py-5 text-ink-2">No failed jobs. Every processed student committed.</Td></tr>
                ) : (
                  failed.data.map((f, i) => (
                    <tr key={`${f.studentId}-${f.round}-${i}`}>
                      <Td className="font-mono text-xs">{f.studentId}</Td>
                      <Td align="right">{f.round}</Td>
                      <Td align="right">{f.attempts}</Td>
                      <Td className="text-bad">{f.error}</Td>
                    </tr>
                  ))
                )}
              </tbody>
            </Table>
          )}
        </Section>
      </div>
    </>
  )
}

function RunPanel({ run, selected, onSelect, e1Status, workload, onStart, onCancel, busy }: {
  run: E2RoundStatus
  selected: boolean
  onSelect: () => void
  e1Status: ReactNode
  workload?: string
  onStart: () => void
  onCancel: () => void
  busy: string | null
}) {
  const running = run.state === 'RUNNING'
  const canStart = run.state === 'NOT_STARTED' || run.state === 'CANCELLED' || run.state === 'FAILED'
  return (
    <div className={cn('flex flex-col rounded-lg border bg-paper transition-colors', selected ? 'border-ink' : 'border-rule')}>
      <button type="button" onClick={onSelect} aria-pressed={selected} className="flex items-center justify-between gap-3 border-b border-rule px-4 py-3 text-left">
        <span className="text-md font-bold">Round {run.round}</span>
        <E2StateMark state={run.state} />
      </button>
      <div className="flex-1 space-y-3 px-4 py-3.5">
        <div>
          <div className="mb-1.5 flex items-baseline justify-between text-sm">
            <span className="font-semibold tabular-nums">{fmt.n(run.processed)} <span className="font-normal text-ink-3">of {fmt.n(run.total)}</span></span>
            <span className="text-xs text-ink-3">{fmt.pct(run.processed, run.total)}%</span>
          </div>
          <Progress value={run.processed} max={run.total} label={`Round ${run.round} processed`} tone={run.state === 'FAILED' ? 'bad' : run.state === 'COMPLETED' ? 'ok' : 'info'} />
        </div>
        <dl className="grid grid-cols-4 gap-2 text-center">
          {[
            ['Allotted', run.allotted, 'text-ok'],
            ['Unalloc.', run.unallocated, 'text-ink'],
            ['Failed', run.failed, run.failed ? 'text-bad' : 'text-ink'],
            ['Queue', run.queueDepth, 'text-cornflower-ink'],
          ].map(([label, value, tone]) => (
            <div key={label as string} className="rounded-md bg-canvas py-1.5">
              <dt className="text-2xs font-semibold text-ink-3 uppercase">{label}</dt>
              <dd className={cn('text-md font-bold tabular-nums', tone as string)}>{value}</dd>
            </div>
          ))}
        </dl>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-ink-3">E1 status</span>
          {e1Status}
        </div>
        {workload && <p className="text-xs text-ink-3">{workload}</p>}
        {run.error && <p className="text-xs text-bad">{run.error}</p>}
      </div>
      <div className="flex gap-2 border-t border-rule px-4 py-3">
        {canStart && (
          <Button size="sm" variant="primary" icon={<Play className="size-3.5" />} loading={busy === `start-${run.round}`} disabled={busy !== null} onClick={onStart}>
            {run.state === 'NOT_STARTED' ? 'Start round' : 'Resume'}
          </Button>
        )}
        {running && (
          <Button size="sm" variant="danger" icon={<Square className="size-3.5" />} loading={busy === `cancel-${run.round}`} disabled={busy !== null} onClick={onCancel}>
            Cancel
          </Button>
        )}
        {run.state === 'COMPLETED' && <span className="py-1 text-xs font-semibold text-ok">All jobs committed. Move the E1 round to COMPLETED.</span>}
      </div>
    </div>
  )
}

/** The last committed jobs, in commit order: each cell is one student, left to right by rank. */
function CommitTape({ round, run }: { round: number; run?: E2RoundStatus }) {
  const count = 80
  const offset = Math.max(0, (run?.processed ?? 0) - count)
  const started = run && run.state !== 'NOT_STARTED'
  const tape = useAsync(() => e2.results(round, offset, count).then((r) => r.data), [round, offset, run?.state], { enabled: !!started })
  if (!started) return null
  const items = tape.data ?? []
  return (
    <Section title={`Commit order, round ${round}`} description={`The last ${Math.min(count, run!.processed)} commits. Workers prepare jobs in parallel; the sequencer releases them one at a time in rank order.`}>
      <div className="flex flex-wrap gap-1" aria-label="Committed jobs in order">
        {items.map((r, i) => (
          <span
            key={`${r.studentId}-${i}`}
            title={`#${offset + i + 1} ${r.studentId}: ${r.outcome}${r.poolId ? ` → ${r.poolId}` : ''}`}
            className={cn(
              'size-3.5 rounded-[3px] border',
              r.outcome === 'ALLOTTED' ? 'border-ink bg-ink' : r.outcome === 'FAILED' ? 'border-bad bg-bad-50' : 'border-ink/60 bg-paper',
              i === items.length - 1 && run!.state === 'RUNNING' && 'ring-2 ring-cornflower ring-offset-1',
            )}
          />
        ))}
      </div>
      <p className="mt-3 flex flex-wrap gap-4 text-xs text-ink-3">
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-[3px] bg-ink" /> Allotted</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-[3px] border border-ink/60" /> Unallocated</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-[3px] border border-bad bg-bad-50" /> Failed</span>
      </p>
    </Section>
  )
}

function Results({ round, run, e1Local }: { round: number; run?: E2RoundStatus; e1Local: boolean }) {
  const [offset, setOffset] = useState(0)
  useEffect(() => setOffset(0), [round])
  const started = run && run.state !== 'NOT_STARTED'
  const page = useAsync(() => e2.results(round, offset, PAGE).then((r) => r.data), [round, offset, run?.processed && Math.floor(run.processed / 25), run?.state], { enabled: !!started })
  const index = useCatalogueIndex(config.academicYear)
  const students = useAsync(() => localStudents(), [], { enabled: e1Local })
  const names = useMemo(() => new Map((students.data ?? []).map((s) => [s._id, s])), [students.data])

  return (
    <Section title={`Results, round ${round}`} description="Paginated from E2 in commit order, 100 per page." flush>
      {!started ? (
        <p className="p-4 text-sm text-ink-2">Round {round} has not been started on E2.</p>
      ) : page.error ? (
        <div className="p-4"><ErrorNotice error={page.error} onRetry={page.reload} /></div>
      ) : (
        <>
          <Table caption={`Round ${round} results`}>
            <thead>
              <tr><Th align="right">#</Th><Th>Student</Th><Th>Outcome</Th><Th>Seat pool</Th></tr>
            </thead>
            <tbody>
              {!page.data ? (
                <SkeletonRows rows={6} cols={4} />
              ) : page.data.length === 0 ? (
                <tr><Td colSpan={4} className="py-5 text-ink-2">No results on this page yet.</Td></tr>
              ) : (
                page.data.map((r: E2Result, i) => {
                  const s = names.get(r.studentId)
                  const pool = r.poolId ? index.data?.poolById.get(r.poolId) : undefined
                  return (
                    <tr key={`${r.studentId}-${i}`}>
                      <Td align="right" className="text-ink-3 tabular-nums">{offset + i + 1}</Td>
                      <Td>{s ? <>{s.name} <span className="text-xs text-ink-3">rank {s.rank} · {s.category}</span></> : <span className="font-mono text-xs">{r.studentId}</span>}</Td>
                      <Td><OutcomeMark outcome={r.outcome} /></Td>
                      <Td>{pool ? <>{pool.branch.programCode}, {pool.college.name} <span className="font-mono text-xs">{pool.category}</span></> : <span className="font-mono text-xs">{r.poolId ?? '—'}</span>}</Td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </Table>
          <nav className="flex items-center justify-between px-3 py-2.5 text-sm" aria-label="Result pages">
            <span className="text-ink-3">Rows {offset + 1}–{offset + (page.data?.length ?? 0)} of {fmt.n(run!.processed)} committed</span>
            <div className="flex gap-2">
              <Button size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Previous</Button>
              <Button size="sm" disabled={(page.data?.length ?? 0) < PAGE} onClick={() => setOffset(offset + PAGE)}>Next</Button>
            </div>
          </nav>
        </>
      )}
    </Section>
  )
}
