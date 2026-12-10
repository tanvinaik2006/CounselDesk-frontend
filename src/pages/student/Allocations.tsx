import { useState } from 'react'
import { catalogue, student } from '../../api/clients'
import { useSession } from '../../api/session'
import { AllocationStatusMark } from '../../components/status'
import { ErrorNotice, PageHeader, Pager, Section, SkeletonRows, Table, Td, Th } from '../../components/ui'
import { config } from '../../config'
import { useCatalogueIndex } from '../../lib/catalogueIndex'
import { fmt } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'

export function Allocations() {
  const session = useSession('student')!
  const year = session.account.academicYear ?? config.academicYear
  const [page, setPage] = useState(1)
  const list = useAsync(() => student.allocations({ page, limit: 25 }), [page, session.route])
  const rounds = useAsync(() => catalogue.rounds({ academicYear: year, limit: 100 }), [year])
  const index = useCatalogueIndex(year)
  const roundName = (id: string) => rounds.data?.data.items.find((r) => r._id === id)?.name ?? fmt.shortId(id)

  return (
    <>
      <PageHeader title="Allocation history" description="Every seat you have been allotted in a published round, oldest first. An upgrade replaces the earlier seat, which shows as upgraded away." />
      <Section flush>
        {list.error ? (
          <div className="p-4"><ErrorNotice error={list.error} onRetry={list.reload} /></div>
        ) : (
          <>
            <Table caption="Allocation history">
              <thead>
                <tr>
                  <Th>Round</Th>
                  <Th>Seat</Th>
                  <Th>Category</Th>
                  <Th align="right">Choice</Th>
                  <Th align="right">Rank</Th>
                  <Th>Status</Th>
                  <Th>Allotted</Th>
                </tr>
              </thead>
              <tbody>
                {!list.data ? (
                  <SkeletonRows rows={3} cols={7} />
                ) : list.data.data.items.length === 0 ? (
                  <tr><Td colSpan={7} className="py-6 text-ink-2">No seats yet. Allotments appear here once a round you took part in is published.</Td></tr>
                ) : (
                  list.data.data.items.map((a) => {
                    const pool = index.data?.poolById.get(a.seatMatrix)
                    return (
                      <tr key={a._id}>
                        <Td className="font-semibold">{roundName(a.round)}</Td>
                        <Td>{pool ? <>{pool.branch.name}<span className="block text-xs text-ink-3">{pool.college.name}</span></> : fmt.shortId(a.seatMatrix)}</Td>
                        <Td className="font-mono text-xs">{pool?.category ?? '—'}</Td>
                        <Td align="right">{a.preferenceOrder}</Td>
                        <Td align="right">{fmt.n(a.rankSnapshot)}</Td>
                        <Td><AllocationStatusMark status={a.status} /></Td>
                        <Td className="whitespace-nowrap">{fmt.dateTime(a.allocatedAt)}</Td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </Table>
            {list.data && (page > 1 || list.data.data.hasMore) && <Pager page={page} hasMore={list.data.data.hasMore} onPage={setPage} loading={list.loading} />}
          </>
        )}
      </Section>
    </>
  )
}
