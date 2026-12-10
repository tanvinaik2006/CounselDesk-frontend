import { useState } from 'react'
import { admin, allPages, catalogue } from '../../api/clients'
import type { AuditAction } from '../../api/types'
import { ErrorNotice, PageHeader, Pager, Section, SkeletonRows, Table, Td, Th, type Tone, StatusMark } from '../../components/ui'
import { config } from '../../config'
import { fmt } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'

const actionTone: Partial<Record<AuditAction, Tone>> = {
  SEAT_ACCEPTED: 'ok', ALLOCATION_CREATED: 'ok', SEAT_UPGRADED: 'info', UPGRADE_REQUESTED: 'warn', SEAT_RELEASED: 'neutral',
  ROUND_STATUS_CHANGED: 'info', PREFERENCES_LOCKED: 'ok', CONFIGURATION_CHANGED: 'neutral', VERIFICATION_CHANGED: 'warn',
}

export function Audit() {
  const [page, setPage] = useState(1)
  const [filter, setFilter] = useState('')
  const [requestId, setRequestId] = useState('')
  const list = useAsync(() => admin.audit({ academicYear: config.academicYear, page, limit: 100 }), [page])
  const rounds = useAsync(() => allPages((p) => catalogue.rounds({ academicYear: config.academicYear, page: p, limit: 100 })), [])
  const roundName = (id?: string) => (id ? rounds.data?.find((r) => r._id === id)?.name ?? fmt.shortId(id) : '—')
  const rows = (list.data?.data.items ?? []).filter((e) => (!filter || e.action === filter) && (!requestId || e.requestId.includes(requestId.trim())))

  return (
    <>
      <PageHeader title="Audit trail" description={`Every recorded change for ${fmt.year(config.academicYear)}, oldest first. The serial number on a carbon receipt is the request ID here.`} />
      <Section flush>
        <div className="flex flex-wrap items-end gap-3 border-b border-rule p-4">
          <div>
            <label className="label" htmlFor="action">Action</label>
            <select id="action" className="field w-56" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">All actions</option>
              {Object.keys(actionTone).concat(['PREFERENCES_SAVED', 'ROUND_RESULT_RECORDED', 'STUDENT_CREATED']).sort().map((a) => <option key={a} value={a}>{fmt.enumLabel(a)}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="rid">Request ID</label>
            <input id="rid" className="field w-64 font-mono" placeholder="Paste a receipt number" value={requestId} onChange={(e) => setRequestId(e.target.value)} />
          </div>
          <p className="pb-2 text-xs text-ink-3">Filters apply to this page of 100 events.</p>
        </div>
        {list.error ? (
          <div className="p-4"><ErrorNotice error={list.error} onRetry={list.reload} /></div>
        ) : (
          <>
            <Table caption="Audit events">
              <thead><tr><Th>When</Th><Th>Action</Th><Th>Actor</Th><Th>Round</Th><Th>Summary</Th><Th>Request</Th></tr></thead>
              <tbody>
                {!list.data ? (
                  <SkeletonRows rows={8} cols={6} />
                ) : rows.length === 0 ? (
                  <tr><Td colSpan={6} className="py-6 text-ink-2">{list.data.data.items.length ? 'No event on this page matches the filters.' : 'Nothing recorded yet. Saving preferences, moving a round or registering a student adds an event.'}</Td></tr>
                ) : (
                  rows.map((e) => (
                    <tr key={e._id}>
                      <Td className="text-xs whitespace-nowrap">{fmt.dateTime(e.occurredAt)}</Td>
                      <Td><StatusMark tone={actionTone[e.action] ?? 'neutral'}>{fmt.enumLabel(e.action)}</StatusMark></Td>
                      <Td className="text-xs">{e.actorType}{e.actor ? <span className="block font-mono text-ink-3">{fmt.shortId(e.actor)}</span> : null}</Td>
                      <Td className="text-xs">{roundName(e.round)}</Td>
                      <Td>{e.summary}</Td>
                      <Td className="font-mono text-2xs text-ink-3">{e.requestId}</Td>
                    </tr>
                  ))
                )}
              </tbody>
            </Table>
            {list.data && <Pager page={page} hasMore={list.data.data.hasMore} onPage={setPage} loading={list.loading} label="Audit pages" />}
          </>
        )}
      </Section>
    </>
  )
}
