import { ArrowLeft } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { catalogue } from '../../api/clients'
import { ErrorNotice, KeyValues, PageHeader, Section, SeatBar, SkeletonBlock, Table, Td, Th } from '../../components/ui'
import { config } from '../../config'
import { fmt } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'

export function CollegeDetail() {
  const { collegeId = '' } = useParams()
  const data = useAsync(async () => {
    const [college, branches, pools] = await Promise.all([
      catalogue.college(collegeId),
      catalogue.branches(collegeId, { limit: 100 }),
      catalogue.seatPools({ academicYear: config.academicYear, college: collegeId, limit: 100 }),
    ])
    return { college: college.data, branches: branches.data.items, pools: pools.data.items }
  }, [collegeId])

  return (
    <>
      <Link to="/colleges" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> All colleges
      </Link>
      {data.error ? (
        <ErrorNotice error={data.error} onRetry={data.reload} />
      ) : !data.data ? (
        <SkeletonBlock lines={4} />
      ) : (
        <>
          <PageHeader title={data.data.college.name} description={[data.data.college.location, data.data.college.address].filter(Boolean).join(' · ')} />
          <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
            <Section title="Institution">
              <KeyValues
                items={[
                  ['Type', fmt.enumLabel(data.data.college.type)],
                  ['Kind', data.data.college.institutionKind ? fmt.enumLabel(data.data.college.institutionKind) : '—'],
                  ['State', data.data.college.state ?? '—'],
                  ['Code', <span className="font-mono text-xs">{data.data.college.collegeCode}</span>],
                  ['Matrix listings', data.data.college.matrixListings.length ? data.data.college.matrixListings.map((m) => `${m.annexure}-${m.serialNumber} (p. ${m.pdfPage})`).join(', ') : 'None'],
                ]}
              />
            </Section>
            <Section title={`Programmes and seats, ${fmt.year(config.academicYear)}`} flush>
              {data.data.branches.length === 0 ? (
                <p className="p-4 text-sm text-ink-2">
                  E1 holds no programmes for this college yet. Official programmes, quotas and capacities have not been imported; only the synthetic demo colleges carry seats.
                </p>
              ) : (
                <Table caption="Programmes">
                  <thead>
                    <tr>
                      <Th>Programme</Th>
                      <Th>Category</Th>
                      <Th align="right">Seats open</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.data.branches.flatMap((b) => {
                      const pools = data.data!.pools.filter((p) => p.branch._id === b._id)
                      if (!pools.length)
                        return [
                          <tr key={b._id}>
                            <Td className="font-semibold">{b.name} <span className="font-mono text-xs text-ink-3">{b.programCode}</span></Td>
                            <Td colSpan={2} className="text-ink-3">No seat pool this year</Td>
                          </tr>,
                        ]
                      return pools.map((p, i) => (
                        <tr key={p._id}>
                          <Td className="font-semibold">{i === 0 ? <>{b.name} <span className="font-mono text-xs text-ink-3">{b.programCode}</span></> : null}</Td>
                          <Td className="font-mono text-xs">{p.category}</Td>
                          <Td align="right"><div className="ml-auto max-w-56"><SeatBar available={p.availableSeats} total={p.totalSeats} /></div></Td>
                        </tr>
                      ))
                    })}
                  </tbody>
                </Table>
              )}
            </Section>
          </div>
        </>
      )}
    </>
  )
}
