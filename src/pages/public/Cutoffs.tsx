import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useEngines } from '../../api/engines'
import { EmptyState, Field, PageHeader, SkeletonRows, Table, Td, Th } from '../../components/ui'
import { config } from '../../config'
import { localCutoffs } from '../../fallback/e1'
import { fmt } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { CATEGORIES } from './SeatMatrix'

export function Cutoffs() {
  const { demoMode, engines } = useEngines()
  const local = demoMode || engines.e1.mode === 'fallback'
  const data = useAsync(() => localCutoffs(config.academicYear), [local], { enabled: local, pollMs: 5000 })
  const rounds = [...new Set((data.data ?? []).map((r) => r.round))].sort()
  const [round, setRound] = useState<number | null>(null)
  const [category, setCategory] = useState('OPEN')
  const [query, setQuery] = useState('')
  const shown = round ?? rounds.at(-1) ?? null

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (data.data ?? [])
      .filter((r) => r.round === shown && (category === 'ALL' || r.category === category) && (!q || `${r.college.name} ${r.college.location} ${r.branch.name} ${r.branch.programCode}`.toLowerCase().includes(q)))
      .sort((a, b) => a.closingRank - b.closingRank)
  }, [data.data, shown, category, query])

  return (
    <>
      <PageHeader
        title="Opening and closing ranks"
        description="For each programme and category, the best and the last rank that got a seat in a round. Use them to judge where your rank is likely to land; they change every year and every round."
      />
      {!local ? (
        <EmptyState title="Ranks are published after each round">The counselling authority publishes opening and closing ranks once a round’s results are out. Check back after the first round.</EmptyState>
      ) : !data.data ? (
        <div className="rounded-lg border border-rule bg-paper"><Table caption="Loading"><tbody><SkeletonRows rows={6} cols={6} /></tbody></Table></div>
      ) : rounds.length === 0 ? (
        <EmptyState title="No round has been published yet">Opening and closing ranks appear here as soon as the first round’s results are out. See the <Link to="/schedule" className="link">schedule</Link>.</EmptyState>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-4">
            <Field label="Round">
              {(id) => (
                <select id={id} className="field w-36" value={shown ?? ''} onChange={(e) => setRound(Number(e.target.value))}>
                  {rounds.map((r) => <option key={r} value={r}>Round {r}</option>)}
                </select>
              )}
            </Field>
            <Field label="Category">
              {(id) => (
                <select id={id} className="field w-36" value={category} onChange={(e) => setCategory(e.target.value)}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  <option value="ALL">All categories</option>
                </select>
              )}
            </Field>
            <label className="relative block w-full sm:w-72">
              <span className="sr-only">Search</span>
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-3" />
              <input className="field pl-8" placeholder="College or programme" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
          </div>
          <div className="overflow-hidden rounded-lg border border-rule bg-paper">
            <Table caption="Opening and closing ranks">
              <thead>
                <tr><Th>College</Th><Th>Programme</Th><Th>Category</Th><Th align="right">Seats allotted</Th><Th align="right">Opening rank</Th><Th align="right">Closing rank</Th></tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr><Td colSpan={6} className="py-6 text-ink-2">No seats were allotted for this selection in round {shown}.</Td></tr>
                ) : (
                  rows.map((r) => (
                    <tr key={`${r.branch._id}-${r.category}`}>
                      <Td><Link to={`/colleges/${r.college._id}`} className="font-semibold hover:underline">{fmt.college(r.college)}</Link></Td>
                      <Td>{r.branch.name} <span className="font-mono text-xs text-ink-3">{r.branch.programCode}</span></Td>
                      <Td className="font-mono text-xs">{r.category}</Td>
                      <Td align="right" className="tabular-nums">{r.allotted}<span className="text-ink-3">/{r.seats}</span></Td>
                      <Td align="right" className="tabular-nums">{fmt.n(r.openingRank)}</Td>
                      <Td align="right" className="font-bold tabular-nums">{fmt.n(r.closingRank)}</Td>
                    </tr>
                  ))
                )}
              </tbody>
            </Table>
          </div>
          <p className="mt-3 text-xs text-ink-3">Seats allotted counts every seat given out in that round, including upgrades. Practice-season ranks are illustrative.</p>
        </>
      )}
    </>
  )
}
