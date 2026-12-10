import { Link, useSearchParams } from 'react-router-dom'
import { catalogue } from '../../api/clients'
import { ErrorNotice, PageHeader, Pager, Section, SeatBar, SkeletonRows, Table, Td, Th } from '../../components/ui'
import { config } from '../../config'
import { fmt } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'

const categories = ['OPEN', 'OBC', 'SC', 'ST', 'EWS']

export function SeatPools() {
  const [params, setParams] = useSearchParams()
  const page = Number(params.get('page') ?? 1) || 1
  const category = params.get('category') ?? ''
  const list = useAsync(() => catalogue.seatPools({ academicYear: config.academicYear, page, limit: 50, category: category || undefined }), [page, category], { pollMs: 15_000 })
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    if (key !== 'page') next.delete('page')
    setParams(next, { replace: true })
  }
  const rows = list.data?.data.items ?? []

  return (
    <>
      <PageHeader
        title="Seat pools"
        description={`Every college, branch and category pool for ${fmt.year(config.academicYear)}, with live vacancies. Seats leave a pool when a round allots them and return when a student releases one.`}
      />
      <Section flush>
        <div className="flex flex-wrap items-center gap-2 border-b border-rule p-4" role="group" aria-label="Filter by category">
          {['', ...categories].map((c) => (
            <button
              key={c || 'all'}
              type="button"
              aria-pressed={category === c}
              onClick={() => set('category', c)}
              className={category === c ? 'rounded-md bg-ink px-3 py-1.5 text-xs font-bold text-canvas' : 'rounded-md border border-rule-strong bg-paper px-3 py-1.5 text-xs font-bold text-ink-2 hover:border-ink hover:text-ink'}
            >
              {c || 'All categories'}
            </button>
          ))}
          <span className="ml-auto text-xs text-ink-3">Refreshes every 15 s</span>
        </div>
        {list.error ? (
          <div className="p-4"><ErrorNotice error={list.error} onRetry={list.reload} /></div>
        ) : (
          <>
            <Table caption="Seat pools">
              <thead>
                <tr>
                  <Th>College</Th>
                  <Th>Programme</Th>
                  <Th>Category</Th>
                  <Th align="right">Seats open</Th>
                </tr>
              </thead>
              <tbody>
                {!list.data ? (
                  <SkeletonRows rows={8} cols={4} />
                ) : rows.length === 0 ? (
                  <tr><Td colSpan={4} className="py-6 text-ink-2">No seat pools are configured for this filter. The counselling office sets them from the office copy.</Td></tr>
                ) : (
                  rows.map((p) => (
                    <tr key={p._id} className="hover:bg-canvas">
                      <Td className="font-semibold"><Link className="hover:underline" to={`/colleges/${p.college._id}`}>{p.college.name}</Link></Td>
                      <Td>{p.branch.name} <span className="font-mono text-xs text-ink-3">{p.branch.programCode}</span></Td>
                      <Td className="font-mono text-xs">{p.category}</Td>
                      <Td align="right"><div className="ml-auto max-w-56"><SeatBar available={p.availableSeats} total={p.totalSeats} /></div></Td>
                    </tr>
                  ))
                )}
              </tbody>
            </Table>
            {list.data && <Pager page={page} hasMore={list.data.data.hasMore} loading={list.loading} onPage={(p) => set('page', String(p))} label="Seat pool pages" />}
          </>
        )}
      </Section>
    </>
  )
}
