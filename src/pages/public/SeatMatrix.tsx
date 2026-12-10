import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorNotice, PageHeader, SkeletonRows, Table, Td, Th } from '../../components/ui'
import { config } from '../../config'
import { useCatalogueIndex } from '../../lib/catalogueIndex'
import { cn, fmt } from '../../lib/format'

export const CATEGORIES = ['OPEN', 'OBC', 'EWS', 'SC', 'ST']
export const categoryName: Record<string, string> = { OPEN: 'General merit', OBC: 'Other backward classes', EWS: 'Economically weaker sections', SC: 'Scheduled castes', ST: 'Scheduled tribes' }

export function SeatMatrix() {
  const index = useCatalogueIndex(config.academicYear)
  const [query, setQuery] = useState('')
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (index.data?.offered ?? []).filter((o) => !q || `${o.college.name} ${o.college.location} ${o.branch.name} ${o.branch.programCode}`.toLowerCase().includes(q))
  }, [index.data, query])
  const byCollege = useMemo(() => {
    const map = new Map<string, typeof rows>()
    for (const r of rows) map.set(r.college._id, [...(map.get(r.college._id) ?? []), r])
    return [...map.values()]
  }, [rows])
  const total = (index.data?.pools ?? []).reduce((n, p) => n + p.totalSeats, 0)
  const open = (index.data?.pools ?? []).reduce((n, p) => n + p.availableSeats, 0)

  return (
    <>
      <PageHeader
        title="Seat matrix"
        description={<>Seats in each programme, divided into category pools. Each cell shows seats still open out of the total; it updates as rounds are allotted and seats are surrendered.{index.data && <> <b className="text-ink">{fmt.n(open)}</b> of {fmt.n(total)} seats are open.</>}</>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <label className="relative block w-full sm:w-80">
          <span className="sr-only">Search the seat matrix</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-3" />
          <input className="field pl-8" placeholder="College, city or programme" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <p className="text-xs text-ink-3">
          {CATEGORIES.map((c) => <span key={c} className="mr-3"><b className="font-mono text-ink-2">{c}</b> {categoryName[c]}</span>)}
        </p>
      </div>
      {index.error ? (
        <ErrorNotice error={index.error} onRetry={index.reload} />
      ) : (
        <div className="overflow-hidden rounded-lg border border-rule bg-paper">
          <Table caption="Seat matrix">
            <thead>
              <tr>
                <Th>Programme</Th>
                {CATEGORIES.map((c) => <Th key={c} align="right">{c}</Th>)}
                <Th align="right">Total open</Th>
              </tr>
            </thead>
            <tbody>
              {!index.data ? (
                <SkeletonRows rows={8} cols={7} />
              ) : byCollege.length === 0 ? (
                <tr><Td colSpan={7} className="py-6 text-ink-2">No programme matches that search.</Td></tr>
              ) : (
                byCollege.map((group) => (
                  <CollegeRows key={group[0].college._id} group={group} />
                ))
              )}
            </tbody>
          </Table>
        </div>
      )}
    </>
  )
}

function CollegeRows({ group }: { group: NonNullable<ReturnType<typeof useCatalogueIndex>['data']>['offered'] }) {
  const college = group[0].college
  return (
    <>
      <tr className="bg-mist-50">
        <td colSpan={7} className="px-3 py-2">
          <Link to={`/colleges/${college._id}`} className="font-semibold hover:underline">{fmt.college(college)}</Link>
          <span className="ml-2 text-xs text-ink-3">{fmt.enumLabel(college.type)}</span>
        </td>
      </tr>
      {group.map((o) => {
        const open = o.pools.reduce((n, p) => n + p.availableSeats, 0)
        const total = o.pools.reduce((n, p) => n + p.totalSeats, 0)
        return (
          <tr key={o.branch._id}>
            <Td className="pl-6">{o.branch.name} <span className="font-mono text-xs text-ink-3">{o.branch.programCode}</span></Td>
            {CATEGORIES.map((c) => {
              const pool = o.pools.find((p) => p.category === c)
              return (
                <Td key={c} align="right" className="tabular-nums">
                  {pool ? <><span className={cn('font-semibold', pool.availableSeats === 0 && 'text-ink-3 line-through')}>{pool.availableSeats}</span><span className="text-ink-3">/{pool.totalSeats}</span></> : <span className="text-ink-3">—</span>}
                </Td>
              )
            })}
            <Td align="right" className="font-semibold tabular-nums">{open}<span className="font-normal text-ink-3">/{total}</span></Td>
          </tr>
        )
      })}
    </>
  )
}
