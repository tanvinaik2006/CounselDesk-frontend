import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { catalogue } from '../../api/clients'
import { DemoModeSwitch, EngineBoard } from '../../components/engines'
import { LifecycleStrip, RoundStatusMark } from '../../components/status'
import { ErrorNotice, Section, SkeletonRows, Table, Td, Th } from '../../components/ui'
import { config } from '../../config'
import { fmt } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'

export function Overview() {
  const year = config.academicYear
  const rounds = useAsync(() => catalogue.rounds({ academicYear: year, limit: 100 }), [year])
  const pools = useAsync(() => catalogue.seatPools({ academicYear: year, limit: 100 }), [year])
  const seats = pools.data?.data.items.reduce((acc, p) => ({ total: acc.total + p.totalSeats, available: acc.available + p.availableSeats }), { total: 0, available: 0 })

  return (
    <div className="space-y-8">
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.015em]">Engineering seat allocation, {fmt.year(year)}</h1>
          <p className="mt-2 max-w-2xl text-md text-ink-2">
            Students rank colleges and branches, rounds allot seats strictly in merit order, and every seat decision is recorded. Three engines do the work; this page shows which of them are answering right now.
          </p>
          <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3 text-sm">
            <div>
              <dt className="text-ink-3">Rounds this year</dt>
              <dd className="text-lg font-bold">{rounds.data ? rounds.data.data.items.length : '—'}</dd>
            </div>
            <div>
              <dt className="text-ink-3">Seats open now</dt>
              <dd className="text-lg font-bold tabular-nums">{seats ? `${fmt.n(seats.available)} of ${fmt.n(seats.total)}` : '—'}</dd>
            </div>
            <div>
              <dt className="text-ink-3">Seat pools</dt>
              <dd className="text-lg font-bold">{pools.data ? `${pools.data.data.items.length}${pools.data.data.hasMore ? '+' : ''}` : '—'}</dd>
            </div>
          </dl>
        </div>
        <div className="grid content-start gap-3">
          <Link to="/student" className="group flex items-center justify-between rounded-lg border border-ink/20 bg-pear px-4 py-3.5 hover:border-ink">
            <span>
              <span className="block text-sm font-bold">Student portal</span>
              <span className="block text-xs text-pear-ink">Preferences, results and seat decisions</span>
            </span>
            <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
          <Link to="/admin" className="group flex items-center justify-between rounded-lg border border-ink/20 bg-mist px-4 py-3.5 hover:border-ink">
            <span>
              <span className="block text-sm font-bold">Counselling office</span>
              <span className="block text-xs text-mist-ink">Rounds, live allocation runs, audit</span>
            </span>
            <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>

      <Section title="Engine status" description="Each engine is used live when it answers. If it does not, the same contract runs locally in this browser." actions={<div className="w-56"><DemoModeSwitch /></div>} flush>
        <EngineBoard />
      </Section>

      <Section title="Round schedule" description="Public schedule from E1. Status moves DRAFT → OPEN → LOCKED → PROCESSING → COMPLETED → PUBLISHED." flush>
        {rounds.error ? (
          <div className="p-4"><ErrorNotice error={rounds.error} onRetry={rounds.reload} /></div>
        ) : (
          <Table caption="Round schedule">
            <thead>
              <tr>
                <Th>Round</Th>
                <Th>Status</Th>
                <Th>Lifecycle</Th>
                <Th>Opens</Th>
                <Th>Preference deadline</Th>
                <Th>Decision window ends</Th>
                <Th>Upgrades</Th>
              </tr>
            </thead>
            <tbody>
              {!rounds.data ? (
                <SkeletonRows rows={3} cols={7} />
              ) : rounds.data.data.items.length === 0 ? (
                <tr><Td colSpan={7} className="py-6 text-ink-2">No rounds are scheduled for {fmt.year(year)} yet. The counselling office creates them.</Td></tr>
              ) : (
                rounds.data.data.items.map((r) => (
                  <tr key={r._id}>
                    <Td className="font-semibold">{r.name}</Td>
                    <Td><RoundStatusMark status={r.status} /></Td>
                    <Td><LifecycleStrip status={r.status} /></Td>
                    <Td className="whitespace-nowrap">{fmt.dateTime(r.startDate)}</Td>
                    <Td className="whitespace-nowrap">{fmt.dateTime(r.preferenceDeadline)}</Td>
                    <Td className="whitespace-nowrap">{fmt.dateTime(r.endDate)}</Td>
                    <Td>{r.allowUpgrade ? 'Allowed' : 'Not offered'}</Td>
                  </tr>
                ))
              )}
            </tbody>
          </Table>
        )}
      </Section>
    </div>
  )
}
