import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { catalogue, student } from '../../api/clients'
import { isApiError } from '../../api/errors'
import { useSession } from '../../api/session'
import type { PreferenceList, Round } from '../../api/types'
import { AllocationStatusMark, LifecycleStrip, RoundStatusMark } from '../../components/status'
import { ErrorNotice, PageHeader, Section, SkeletonRows, StatusMark, Table, Td, Th } from '../../components/ui'
import { config } from '../../config'
import { useCatalogueIndex } from '../../lib/catalogueIndex'
import { fmt } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'

async function loadRounds(year: number) {
  const rounds = (await catalogue.rounds({ academicYear: year, limit: 100 })).data.items
  const lists = await Promise.all(
    rounds.map(async (r): Promise<PreferenceList | null | 'error'> => {
      if (r.status === 'DRAFT') return null
      try {
        return (await student.preferences(r._id)).data
      } catch (error) {
        return isApiError(error) && error.status === 404 ? null : 'error'
      }
    }),
  )
  return rounds.map((round, i) => ({ round, list: lists[i] }))
}

function nextStep(round: Round, list: PreferenceList | null | 'error') {
  if (round.status === 'OPEN') {
    if (list && list !== 'error' && list.locked) return { label: 'View locked list', to: `/student/rounds/${round._id}/preferences` }
    return { label: list && list !== 'error' ? 'Continue your list' : 'Build your list', to: `/student/rounds/${round._id}/preferences`, primary: true }
  }
  if (round.status === 'PUBLISHED') return { label: 'Result and decision', to: `/student/rounds/${round._id}/result`, primary: true }
  if (round.status === 'DRAFT') return null
  return { label: 'View your list', to: `/student/rounds/${round._id}/preferences` }
}

export function StudentHome() {
  const session = useSession('student')!
  const year = session.account.academicYear ?? config.academicYear
  const rounds = useAsync(() => loadRounds(year), [year, session.route])
  const history = useAsync(() => student.allocations({ limit: 100 }), [session.route])
  const index = useCatalogueIndex(year)
  const held = history.data?.data.items.filter((a) => ['ALLOTTED', 'ACCEPTED', 'UPGRADE_REQUESTED'].includes(a.status)).at(-1)
  const heldPool = held ? index.data?.poolById.get(held.seatMatrix) : undefined

  return (
    <>
      <PageHeader title={`Hello, ${session.account.name.split(' ')[0]}`} description={`Application ${session.account.applicationNumber} · counselling for ${fmt.year(year)}`} />

      <div className="mb-6 grid gap-4 md:grid-cols-[1fr_1fr]">
        <div className="rounded-lg border border-ink/15 bg-pear-50 p-4">
          <p className="text-xs font-semibold text-pear-ink">Seat you hold</p>
          {history.error ? (
            <p className="mt-1 text-sm text-ink-2">Could not load your allocations.</p>
          ) : !history.data ? (
            <div className="skeleton mt-2 h-5 w-2/3 rounded" />
          ) : held ? (
            <div className="mt-1">
              <p className="text-lg font-bold">{heldPool ? `${heldPool.branch.name}, ${heldPool.college.name}` : 'Allotted seat'}</p>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-sm">
                <AllocationStatusMark status={held.status} />
                {heldPool && <span className="font-mono text-xs">{heldPool.category}</span>}
                <span className="text-pear-ink">Preference {held.preferenceOrder}</span>
              </div>
            </div>
          ) : (
            <p className="mt-1 text-md font-semibold">No seat yet</p>
          )}
        </div>
        <div className="rounded-lg border border-rule bg-paper p-4 text-sm text-ink-2">
          <p className="font-semibold text-ink">How a round works for you</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>While a round is open, rank programmes and save. Saving again is fine.</li>
            <li>Lock the list before the deadline. Locked lists are what allocation reads.</li>
            <li>When results are published, accept, release, or ask to be upgraded.</li>
          </ol>
        </div>
      </div>

      <Section title="Your rounds" flush>
        {rounds.error ? (
          <div className="p-4"><ErrorNotice error={rounds.error} onRetry={rounds.reload} /></div>
        ) : (
          <Table caption="Rounds">
            <thead>
              <tr>
                <Th>Round</Th>
                <Th>Status</Th>
                <Th>Lifecycle</Th>
                <Th>Your list</Th>
                <Th>Deadline</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {!rounds.data ? (
                <SkeletonRows rows={3} cols={6} />
              ) : rounds.data.length === 0 ? (
                <tr><Td colSpan={6} className="py-6 text-ink-2">No rounds have been scheduled yet. Check back once the counselling office opens round 1.</Td></tr>
              ) : (
                rounds.data.map(({ round, list }) => {
                  const step = nextStep(round, list)
                  return (
                    <tr key={round._id}>
                      <Td className="font-semibold">{round.name}</Td>
                      <Td><RoundStatusMark status={round.status} /></Td>
                      <Td><LifecycleStrip status={round.status} /></Td>
                      <Td>
                        {list === 'error' ? (
                          <span className="text-bad">Could not load</span>
                        ) : list ? (
                          <StatusMark tone={list.locked ? 'ok' : 'info'} fill={list.locked ? 'filled' : 'hollow'}>
                            {list.locked ? 'Locked' : 'Draft'} · {list.choices.length}
                          </StatusMark>
                        ) : (
                          <span className="text-ink-3">{round.status === 'DRAFT' ? 'Not open yet' : 'None'}</span>
                        )}
                      </Td>
                      <Td className="whitespace-nowrap">{fmt.dateTime(round.preferenceDeadline)}</Td>
                      <Td align="right">
                        {step && (
                          <Link to={step.to} className={step.primary ? 'inline-flex items-center gap-1 rounded-md bg-ink px-3 py-1.5 text-xs font-semibold text-canvas hover:bg-ink-2' : 'inline-flex items-center gap-1 text-xs font-semibold text-cornflower-ink hover:underline'}>
                            {step.label} <ArrowRight aria-hidden className="size-3.5" />
                          </Link>
                        )}
                      </Td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </Table>
        )}
      </Section>
    </>
  )
}
