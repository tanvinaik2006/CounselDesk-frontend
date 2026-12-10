import { Printer } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button, EmptyState, SkeletonBlock } from '../../components/ui'
import { config } from '../../config'
import { useCandidate } from '../../lib/candidate'
import { useCatalogueIndex } from '../../lib/catalogueIndex'
import { fmt } from '../../lib/format'

export function Letter() {
  const { session, held, history, rounds, profile } = useCandidate()
  const index = useCatalogueIndex(config.academicYear)
  if (history.data === undefined || !index.data) return <SkeletonBlock lines={8} />
  if (!held) return <EmptyState title="No allotment letter yet">The letter is issued once you have been allotted a seat and recorded your decision.</EmptyState>
  if (held.status === 'ALLOTTED') {
    return (
      <EmptyState title="Record your decision first" action={<Link to="/candidate/allotment" className="link text-sm font-semibold">Go to allotment & decision</Link>}>
        Accept and freeze, or accept and float, to get your allotment letter.
      </EmptyState>
    )
  }
  const pool = index.data.poolById.get(held.seatMatrix)
  const round = rounds.data?.find((r) => r._id === held.round)
  const provisional = held.status === 'UPGRADE_REQUESTED'
  const a = session.account
  const rows: [string, string][] = [
    ['Candidate', a.name],
    ['Application number', a.applicationNumber ?? '—'],
    ['Rank', fmt.n(held.rankSnapshot)],
    ['Category', profile ? (profile.category === 'OPEN' ? 'General merit' : profile.category) : '—'],
    ['College', pool ? `${pool.college.name}` : '—'],
    ['College code', pool?.college.collegeCode ?? '—'],
    ['Programme', pool ? `${pool.branch.name} (${pool.branch.programCode})` : '—'],
    ['Seat category', pool ? (pool.category === 'OPEN' ? 'General merit' : pool.category) : '—'],
    ['Allotted in', round?.name ?? '—'],
    ['Choice number', String(held.preferenceOrder)],
    ['Allotted on', fmt.dateTime(held.allocatedAt)],
    ['Decision', provisional ? 'Accepted and floating for upgrade' : 'Accepted and frozen'],
  ]
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-sm text-ink-2">{provisional ? 'This letter is provisional while you float. It is replaced if you are upgraded.' : 'Print this letter and take it to the college with your original documents.'}</p>
        <Button icon={<Printer className="size-4" />} onClick={() => window.print()}>Print letter</Button>
      </div>
      <article className="mx-auto max-w-3xl rounded-lg border border-ink/30 bg-paper p-8 print:max-w-none print:rounded-none print:border-0 print:p-0">
        <header className="flex items-start justify-between gap-6 border-b-2 border-ink pb-4">
          <div>
            <p className="text-2xs font-bold tracking-[0.12em] text-ink-3 uppercase">Engineering admissions {fmt.year(config.academicYear)}</p>
            <h1 className="mt-1 text-xl font-bold">{provisional ? 'Provisional seat allotment letter' : 'Seat allotment letter'}</h1>
          </div>
          <div className="text-right text-xs text-ink-3">
            <p>Allotment no.</p>
            <p className="font-mono text-sm text-ink">{held._id.slice(-12).toUpperCase()}</p>
          </div>
        </header>
        <dl className="mt-6 grid gap-x-8 sm:grid-cols-2">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 border-b border-dotted border-rule-strong py-2 text-sm">
              <dt className="text-ink-3">{k}</dt>
              <dd className="text-right font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
        <section className="mt-8 text-sm text-ink-2">
          <h2 className="font-bold text-ink">Reporting instructions</h2>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>Report to the college in person with this letter.</li>
            <li>Bring originals and one copy of: rank card, qualifying examination marks card, date-of-birth proof and identity proof.</li>
            <li>If you were allotted a reserved seat, bring your category certificate.</li>
            <li>The seat is cancelled if the documents do not match the details on this letter.</li>
          </ol>
        </section>
        <footer className="mt-10 flex items-end justify-between gap-6 border-t border-rule pt-4 text-xs text-ink-3">
          <p>Issued electronically on {fmt.dateTime(new Date().toISOString())}. No signature is required.</p>
          <p className="font-semibold text-ink">CounselDesk</p>
        </footer>
      </article>
    </>
  )
}
