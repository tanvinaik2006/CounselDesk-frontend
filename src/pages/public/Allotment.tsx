import { Link } from 'react-router-dom'
import { e2 } from '../../api/clients'
import { useEngines } from '../../api/engines'
import type { E2Result, E2RoundStatus, Round } from '../../api/types'
import { PageHeader, Progress, SkeletonBlock } from '../../components/ui'
import { localResults } from '../../fallback/e2'
import { cn, fmt } from '../../lib/format'
import { useAllotmentProgress, useStage } from '../../lib/season'
import { useAsync } from '../../lib/useAsync'

export function Allotment() {
  const { rounds } = useStage()
  return (
    <>
      <PageHeader
        title="Seat allotment"
        description="Allotment starts by itself when choice filling closes. Candidates are taken one at a time in rank order; each gets the highest choice on their locked list that still has a seat they are eligible for. Nobody allots seats by hand."
      />
      {!rounds.data ? (
        <SkeletonBlock lines={6} />
      ) : (
        <div className="space-y-5">
          {rounds.data.map((round) => <RoundRun key={round._id} round={round} />)}
        </div>
      )}
      <p className="mt-6 text-sm text-ink-2">
        Want to see the rules on a small example? Try the <Link to="/how-it-works/simulator" className="link">allotment simulator</Link>.
      </p>
    </>
  )
}

function RoundRun({ round }: { round: Round }) {
  const running = ['LOCKED', 'PROCESSING', 'COMPLETED'].includes(round.status)
  const progress = useAllotmentProgress(round.roundNumber, running)
  const p = progress.data
  const state = round.status === 'PUBLISHED' ? 'Results published' : running ? 'Allotment in progress' : round.status === 'OPEN' ? 'Choice filling open' : 'Not started'
  return (
    <section className={cn('rounded-lg border bg-paper', running ? 'border-cornflower-ink/50' : 'border-rule')}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule px-5 py-3">
        <h2 className="font-bold">{round.name}</h2>
        <span className={cn('text-sm font-semibold', running ? 'text-cornflower-ink' : round.status === 'PUBLISHED' ? 'text-ok' : 'text-ink-3')}>{state}</span>
      </div>
      <div className="space-y-4 px-5 py-4">
        {!p || p.state === 'NOT_STARTED' ? (
          <p className="text-sm text-ink-2">
            {round.status === 'OPEN'
              ? `Allotment begins when choice filling closes at ${fmt.dateTime(round.preferenceDeadline)}.`
              : round.status === 'DRAFT'
                ? `Choice filling opens ${fmt.dateTime(round.startDate)}.`
                : running ? 'Preparing the merit list…' : 'No allotment record for this round.'}
          </p>
        ) : (
          <>
            <Progress value={p.processed} max={Math.max(p.total, 1)} label={`${fmt.n(p.processed)} of ${fmt.n(p.total)} candidates considered`} tone={p.state === 'FAILED' ? 'bad' : 'info'} />
            <dl className="grid grid-cols-3 gap-4 text-sm sm:max-w-md">
              <div><dt className="text-xs text-ink-3">Seat allotted</dt><dd className="text-lg font-bold tabular-nums">{fmt.n(p.allotted)}</dd></div>
              <div><dt className="text-xs text-ink-3">No seat this round</dt><dd className="text-lg font-bold tabular-nums">{fmt.n(p.unallocated)}</dd></div>
              <div><dt className="text-xs text-ink-3">Still to consider</dt><dd className="text-lg font-bold tabular-nums">{fmt.n(Math.max(0, p.total - p.processed))}</dd></div>
            </dl>
            <RankTape round={round.roundNumber} status={p} live={running} />
          </>
        )}
      </div>
    </section>
  )
}

/** One cell per candidate in merit order: filled = seat allotted, hollow = no seat. */
function RankTape({ round, status, live }: { round: number; status: E2RoundStatus; live: boolean }) {
  const { demoMode, engines } = useEngines()
  const local = demoMode || engines.e1.mode === 'fallback'
  const tape = useAsync<E2Result[]>(
    async () => {
      if (local) return [...localResults(round)]
      const out: E2Result[] = []
      for (let offset = 0; offset < status.processed && offset < 5000; offset += 500) {
        const page = (await e2.results(round, offset, 500)).data
        out.push(...page)
        if (page.length < 500) break
      }
      return out
    },
    [round, local, status.state],
    { pollMs: live ? 1000 : 0 },
  )
  const cells = tape.data ?? []
  if (!cells.length) return null
  const remaining = Math.max(0, status.total - cells.length)
  return (
    <figure>
      <div className="flex flex-wrap gap-[3px]" role="img" aria-label={`${cells.length} candidates considered in rank order; ${status.allotted} allotted`}>
        {cells.map((r, i) => (
          <span key={i} className={cn('size-[7px] rounded-[1px]', r.outcome === 'ALLOTTED' ? 'bg-ink' : r.outcome === 'FAILED' ? 'bg-bad' : 'border border-ink/35')} />
        ))}
        {Array.from({ length: Math.min(remaining, 3000) }, (_, i) => (
          <span key={`r${i}`} className="size-[7px] rounded-[1px] bg-ink/[0.06]" />
        ))}
      </div>
      <figcaption className="mt-2 flex flex-wrap gap-4 text-xs text-ink-3">
        <span className="inline-flex items-center gap-1.5"><span className="size-[7px] bg-ink" /> Seat allotted</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-[7px] border border-ink/35" /> No seat available on their list</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-[7px] bg-ink/[0.06]" /> Waiting</span>
        <span>Rank 1 is the first cell.</span>
      </figcaption>
    </figure>
  )
}
