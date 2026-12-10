import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { catalogue } from '../../api/clients'
import type { CollegeType } from '../../api/types'
import { ErrorNotice, PageHeader, Pager, Section, SkeletonRows, Table, Td, Th } from '../../components/ui'
import { config } from '../../config'
import { fmt } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'

export function Colleges() {
  const [params, setParams] = useSearchParams()
  const page = Number(params.get('page') ?? 1) || 1
  const type = (params.get('type') ?? '') as CollegeType | ''
  const listed = params.get('listed') === '1'
  const location = params.get('location') ?? ''
  const [locationDraft, setLocationDraft] = useState(location)
  const list = useAsync(
    () => catalogue.colleges({ page, limit: 50, type: type || undefined, location: location || undefined, academicYear: listed ? config.academicYear : undefined }),
    [page, type, listed, location],
  )
  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    if (!('page' in patch)) next.delete('page')
    setParams(next, { replace: true })
  }

  return (
    <>
      <PageHeader
        title="Colleges"
        description="Active institutions from E1: the 229 Karnataka listings transcribed from notification ED 101 TEC 2026, plus two synthetic demo colleges that carry this year’s programmes and seats."
      />
      <Section flush>
        <form
          className="flex flex-wrap items-end gap-3 border-b border-rule p-4"
          onSubmit={(e) => {
            e.preventDefault()
            update({ location: locationDraft.trim() })
          }}
        >
          <div>
            <label className="label" htmlFor="type">Type</label>
            <select id="type" className="field w-44" value={type} onChange={(e) => update({ type: e.target.value })}>
              <option value="">All types</option>
              <option value="GOVERNMENT">Government</option>
              <option value="AIDED">Aided</option>
              <option value="PRIVATE">Private</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="location">Location (exact)</label>
            <input id="location" className="field w-60" placeholder="e.g. Arasikere, Hassan" value={locationDraft} onChange={(e) => setLocationDraft(e.target.value)} />
          </div>
          <label className="flex h-9 items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-ink" checked={listed} onChange={(e) => update({ listed: e.target.checked ? '1' : '' })} />
            Listed in the {fmt.year(config.academicYear)} seat matrix
          </label>
          <button type="submit" className="sr-only">Apply</button>
          {(type || location || listed) && (
            <button type="button" className="link h-9 text-sm" onClick={() => { setLocationDraft(''); setParams({}, { replace: true }) }}>
              Clear filters
            </button>
          )}
        </form>
        {list.error ? (
          <div className="p-4"><ErrorNotice error={list.error} onRetry={list.reload} /></div>
        ) : (
          <>
            <Table caption="Colleges">
              <thead>
                <tr>
                  <Th>College</Th>
                  <Th>Location</Th>
                  <Th>Type</Th>
                  <Th>Kind</Th>
                  <Th>Code</Th>
                </tr>
              </thead>
              <tbody>
                {!list.data || (list.loading && !list.data) ? (
                  <SkeletonRows rows={10} cols={5} />
                ) : list.data.data.items.length === 0 ? (
                  <tr><Td colSpan={5} className="py-6 text-ink-2">No active college matches these filters. Location must match exactly as E1 stores it.</Td></tr>
                ) : (
                  list.data.data.items.map((c) => (
                    <tr key={c._id} className="hover:bg-canvas">
                      <Td className="font-semibold"><Link className="hover:underline" to={`/colleges/${c._id}`}>{c.name}</Link></Td>
                      <Td>
                        <button type="button" className="text-left hover:underline" onClick={() => { setLocationDraft(c.location); update({ location: c.location }) }} title="Filter by this location">
                          {c.location}
                        </button>
                      </Td>
                      <Td>{fmt.enumLabel(c.type)}</Td>
                      <Td className="text-ink-2">{c.institutionKind ? fmt.enumLabel(c.institutionKind) : '—'}</Td>
                      <Td className="font-mono text-xs text-ink-3">{c.collegeCode}</Td>
                    </tr>
                  ))
                )}
              </tbody>
            </Table>
            {list.data && <Pager page={page} hasMore={list.data.data.hasMore} loading={list.loading} onPage={(p) => update({ page: String(p) })} label="College pages" />}
          </>
        )}
      </Section>
      <p className="mt-3 text-xs text-ink-3">KA2026_* codes are internal seed identifiers, not official KEA college codes.</p>
    </>
  )
}
