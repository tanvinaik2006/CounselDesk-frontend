import { PageHeader, SkeletonBlock } from '../../components/ui'
import { cn, fmt } from '../../lib/format'
import { countdown, useStage } from '../../lib/season'
import { roundSteps } from './Home'

const stepNotes: Record<string, string> = {
  'Choice filling opens': 'Sign in and start adding colleges and programmes to your list.',
  'Choice filling closes': 'Lock your list before this time. A saved list is locked for you at the deadline; an unsaved draft is not considered.',
  'Seat allotment': 'Runs automatically as soon as choice filling closes. Results are published when every candidate has been considered.',
  'Decision window closes': 'Accept and freeze, float for an upgrade, or surrender your seat before this time.',
}

export function Schedule() {
  const { rounds, stage, now } = useStage()
  return (
    <>
      <PageHeader
        title="Counselling schedule"
        description="Every round follows the same four steps. Times are shown in your local time zone; each step happens automatically at the time listed."
      />
      {!rounds.data ? (
        <SkeletonBlock lines={8} />
      ) : (
        <div className="space-y-6">
          {rounds.data.map((round) => {
            const current = stage?.round?._id === round._id
            return (
              <section key={round._id} className={cn('overflow-hidden rounded-lg border bg-paper', current ? 'border-ink/60' : 'border-rule')}>
                <div className={cn('flex flex-wrap items-baseline justify-between gap-2 border-b px-5 py-3', current ? 'border-ink/20 bg-mist' : 'border-rule')}>
                  <h2 className="font-bold">{round.name}</h2>
                  <p className="text-xs text-ink-2">
                    {round.allowUpgrade ? 'Upgrades allowed into the next round' : 'Final round: no further upgrades'}
                    {current && stage?.until && <> · <b className="tabular-nums">{countdown(stage.until, now)}</b> to the next step</>}
                  </p>
                </div>
                <ol>
                  {roundSteps(round, now).map((step) => (
                    <li key={step.label} className="grid gap-1 border-b border-rule px-5 py-3 last:border-b-0 sm:grid-cols-[14rem_12rem_1fr] sm:gap-4">
                      <span className="flex items-center gap-2 text-sm font-semibold">
                        <span aria-hidden className={cn('size-3 shrink-0 rounded-[2px] border', step.state === 'done' ? 'border-ink bg-ink' : step.state === 'now' ? 'border-cornflower-ink bg-cornflower' : 'border-ink/40')} />
                        {step.label}
                        <span className="sr-only">({step.state === 'done' ? 'done' : step.state === 'now' ? 'in progress' : 'upcoming'})</span>
                      </span>
                      <span className="text-sm tabular-nums text-ink-2">{fmt.dateTime(step.at)}</span>
                      <span className="text-sm text-ink-2">{stepNotes[step.label]}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )
          })}
          <section className="rounded-lg border border-rule bg-paper p-5">
            <h2 className="font-bold">After you accept a seat</h2>
            <p className="mt-1 max-w-2xl text-sm text-ink-2">
              Download your allotment letter and report to the college with your original documents: rank card, qualifying exam marks card, category certificate if you were allotted a reserved seat, and identity proof.
            </p>
          </section>
        </div>
      )}
    </>
  )
}
