import { RotateCw } from 'lucide-react'
import { admin } from '../../api/clients'
import { Button, ErrorNotice, Notice, PageHeader, Section, SeatBar, SkeletonRows, StatusMark, Table, Td, Th } from '../../components/ui'
import { config } from '../../config'
import { useCatalogueIndex } from '../../lib/catalogueIndex'
import { fmt } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'

export function Reconciliation() {
  const report = useAsync(() => admin.reconciliation(config.academicYear).then((r) => r.data), [])
  const index = useCatalogueIndex(config.academicYear)
  const totals = report.data?.capacities.reduce((acc, c) => ({ total: acc.total + c.total, available: acc.available + c.available, held: acc.held + c.held }), { total: 0, available: 0, held: 0 })

  return (
    <>
      <PageHeader
        title="Seat reconciliation"
        description="A read-only check, taken as one snapshot: for every pool, open seats must equal total seats minus seats currently held, and every held allocation must have a matching holding."
        actions={<Button icon={<RotateCw className="size-4" />} loading={report.loading} onClick={() => { report.reload(); index.reload() }}>Run again</Button>}
      />
      <div className="space-y-5">
        {report.error ? (
          <ErrorNotice error={report.error} onRetry={report.reload} />
        ) : report.data ? (
          report.data.consistent ? (
            <Notice tone="ok" title="Every seat is accounted for.">
              {fmt.n(totals!.held)} held + {fmt.n(totals!.available)} open = {fmt.n(totals!.total)} seats across {report.data.capacities.length} pools.
            </Notice>
          ) : (
            <Notice tone="bad" title={`${report.data.issues.length} inconsistenc${report.data.issues.length === 1 ? 'y' : 'ies'} found.`}>Review the issues below before publishing any round.</Notice>
          )
        ) : null}

        {report.data && report.data.issues.length > 0 && (
          <Section title="Issues" flush>
            <Table caption="Reconciliation issues">
              <thead><tr><Th>Type</Th><Th>Record</Th><Th align="right">Expected open</Th><Th align="right">Actual open</Th></tr></thead>
              <tbody>
                {report.data.issues.map((issue, i) => (
                  <tr key={i}>
                    <Td><StatusMark tone="bad" fill="struck">{fmt.enumLabel(issue.type)}</StatusMark></Td>
                    <Td className="font-mono text-xs">{issue.pool ?? issue.allocation ?? issue.holding}</Td>
                    <Td align="right">{issue.expected ?? '—'}</Td>
                    <Td align="right">{issue.actual ?? '—'}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Section>
        )}

        <Section title="Pools" flush>
          <Table caption="Pool capacities">
            <thead><tr><Th>Pool</Th><Th>Category</Th><Th align="right">Held</Th><Th align="right">Open</Th><Th align="right">Total</Th><Th>Check</Th></tr></thead>
            <tbody>
              {!report.data ? (
                <SkeletonRows rows={8} cols={6} />
              ) : report.data.capacities.length === 0 ? (
                <tr><Td colSpan={6} className="py-6 text-ink-2">No seat pools for {fmt.year(config.academicYear)}.</Td></tr>
              ) : (
                report.data.capacities.map((c) => {
                  const pool = index.data?.poolById.get(c.pool)
                  const ok = c.available === c.total - c.held
                  return (
                    <tr key={c.pool}>
                      <Td>{pool ? <>{pool.branch.name}<span className="block text-xs text-ink-3">{pool.college.name}</span></> : <span className="font-mono text-xs">{c.pool}</span>}</Td>
                      <Td className="font-mono text-xs">{pool?.category ?? '—'}</Td>
                      <Td align="right" className="tabular-nums">{c.held}</Td>
                      <Td align="right"><div className="ml-auto max-w-48"><SeatBar available={c.available} total={c.total} /></div></Td>
                      <Td align="right" className="tabular-nums">{c.total}</Td>
                      <Td>{ok ? <StatusMark tone="ok">Balanced</StatusMark> : <StatusMark tone="bad" fill="struck">Mismatch</StatusMark>}</Td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </Table>
        </Section>
      </div>
    </>
  )
}
