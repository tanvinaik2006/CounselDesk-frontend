import { Search } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { admin, catalogue } from '../../api/clients'
import { useEngines } from '../../api/engines'
import { isApiError } from '../../api/errors'
import type { RoundResult, VerificationStatus } from '../../api/types'
import { AllocationStatusMark, OutcomeMark } from '../../components/status'
import { Button, ErrorNotice, Field, PageHeader, Receipt, Section, StatusMark, Table, Td, Th, type ReceiptData } from '../../components/ui'
import { config } from '../../config'
import { localStudents } from '../../fallback/e1'
import { useCatalogueIndex } from '../../lib/catalogueIndex'
import { fmt } from '../../lib/format'
import { readKnown, remember } from '../../lib/known'
import { useAsync } from '../../lib/useAsync'

const verificationTone = { VERIFIED: 'ok', PENDING: 'warn', REJECTED: 'bad' } as const

export function AdminStudents() {
  const { demoMode, engines } = useEngines()
  const e1Local = demoMode || engines.e1.mode === 'fallback'
  const [selected, setSelected] = useState('')
  const [version, setVersion] = useState(0)

  return (
    <>
      <PageHeader title="Students" description="Register students, record document verification, and look up any student’s results. Eligibility freezes once the year’s first round opens." />
      <div className="space-y-5">
        <div className="grid gap-5 xl:grid-cols-2">
          <CreateStudent onCreated={(id) => { setSelected(id); setVersion((v) => v + 1) }} />
          <VerifyStudent studentId={selected} onStudent={setSelected} onDone={() => setVersion((v) => v + 1)} />
        </div>
        <Lookup studentId={selected} onStudent={setSelected} version={version} />
        {e1Local && <LocalRoster onPick={setSelected} version={version} />}
      </div>
    </>
  )
}

function StudentIdInput({ value, onChange, id }: { value: string; onChange: (v: string) => void; id: string }) {
  const known = readKnown('students')
  return (
    <>
      <input id={id} className="field font-mono" list={`${id}-known`} value={value} onChange={(e) => onChange(e.target.value.trim())} required pattern="[a-fA-F0-9]{24}" placeholder="24-character student ID" />
      <datalist id={`${id}-known`}>{known.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</datalist>
    </>
  )
}

function CreateStudent({ onCreated }: { onCreated: (id: string) => void }) {
  const [f, setF] = useState({ applicationNumber: '', name: '', email: '', dateOfBirth: '2008-06-15', rank: '', category: 'OPEN', password: '', verificationStatus: 'PENDING' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [receipt, setReceipt] = useState<ReceiptData | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = await admin.createStudent(
        { applicationNumber: f.applicationNumber.trim().toUpperCase(), academicYear: config.academicYear, name: f.name.trim(), email: f.email.trim(), dateOfBirth: f.dateOfBirth, rank: Number(f.rank), category: f.category.trim().toUpperCase(), verificationStatus: f.verificationStatus },
        f.password,
      )
      remember('students', { id: res.data._id, label: `${res.data.name} · rank ${res.data.rank}` })
      setReceipt({ title: 'Student registered', requestId: res.requestId, at: Date.now(), route: res.route, lines: [['Name', res.data.name], ['Rank', String(res.data.rank)], ['ID', res.data._id], ['Verification', res.data.verificationStatus]] })
      onCreated(res.data._id)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Section title="Register a student" description="POST /api/v1/admin/students. The student signs in with this email and password.">
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Application number">{(id) => <input id={id} className="field font-mono uppercase" value={f.applicationNumber} onChange={(e) => setF({ ...f, applicationNumber: e.target.value })} required />}</Field>
        <Field label="Full name">{(id) => <input id={id} className="field" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required maxLength={120} />}</Field>
        <Field label="Email">{(id) => <input id={id} className="field" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />}</Field>
        <Field label="Date of birth">{(id) => <input id={id} className="field" type="date" value={f.dateOfBirth} onChange={(e) => setF({ ...f, dateOfBirth: e.target.value })} required />}</Field>
        <Field label="Merit rank">{(id) => <input id={id} className="field" type="number" min={1} value={f.rank} onChange={(e) => setF({ ...f, rank: e.target.value })} required />}</Field>
        <Field label="Category">{(id) => <input id={id} className="field font-mono uppercase" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} required />}</Field>
        <Field label="Initial password" hint="10 to 72 characters">{(id) => <input id={id} className="field" type="password" autoComplete="new-password" minLength={10} maxLength={72} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />}</Field>
        <Field label="Verification">{(id) => <select id={id} className="field" value={f.verificationStatus} onChange={(e) => setF({ ...f, verificationStatus: e.target.value })}><option>PENDING</option><option>VERIFIED</option><option>REJECTED</option></select>}</Field>
        <div className="space-y-3 sm:col-span-2">
          {error ? <ErrorNotice error={error} /> : null}
          <Button type="submit" variant="primary" loading={busy}>Register student</Button>
          {receipt && <Receipt data={receipt} onDismiss={() => setReceipt(null)} />}
        </div>
      </form>
    </Section>
  )
}

function VerifyStudent({ studentId, onStudent, onDone }: { studentId: string; onStudent: (id: string) => void; onDone: () => void }) {
  const [status, setStatus] = useState<VerificationStatus>('VERIFIED')
  const [groups, setGroups] = useState('DEMO_LOCAL')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [receipt, setReceipt] = useState<ReceiptData | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = await admin.verifyStudent(studentId, status, groups.split(/[\s,]+/).map((g) => g.trim().toUpperCase()).filter(Boolean))
      setReceipt({ title: 'Verification recorded', requestId: res.requestId, at: Date.now(), route: res.route, lines: [['Student', res.data.name], ['Verification', res.data.verificationStatus], ['Status', res.data.status], ['Groups', res.data.eligibilityGroups.join(', ') || 'None']] })
      onDone()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Section title="Record verification" description="PATCH …/students/:id/verification. Verified students become ELIGIBLE.">
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Student ID" className="sm:col-span-2">{(id) => <StudentIdInput id={id} value={studentId} onChange={onStudent} />}</Field>
        <Field label="Verification">{(id) => <select id={id} className="field" value={status} onChange={(e) => setStatus(e.target.value as VerificationStatus)}><option>VERIFIED</option><option>PENDING</option><option>REJECTED</option></select>}</Field>
        <Field label="Eligibility groups" hint="Comma separated codes, e.g. DEMO_LOCAL">{(id) => <input id={id} className="field font-mono uppercase" value={groups} onChange={(e) => setGroups(e.target.value)} />}</Field>
        <div className="space-y-3 sm:col-span-2">
          {error ? <ErrorNotice error={error} /> : null}
          <Button type="submit" variant="primary" loading={busy} disabled={!studentId}>Save verification</Button>
          {receipt && <Receipt data={receipt} onDismiss={() => setReceipt(null)} />}
        </div>
      </form>
    </Section>
  )
}

function Lookup({ studentId, onStudent, version }: { studentId: string; onStudent: (id: string) => void; version: number }) {
  const valid = /^[a-f0-9]{24}$/i.test(studentId)
  const index = useCatalogueIndex(config.academicYear)
  const data = useAsync(
    async () => {
      const rounds = (await catalogue.rounds({ academicYear: config.academicYear, limit: 100 })).data.items
      const [allocations, results] = await Promise.all([
        admin.studentAllocations(studentId, { limit: 100 }).then((r) => r.data.items),
        Promise.all(rounds.map((r) => admin.studentResult(studentId, r._id).then((x) => x.data).catch((err) => (isApiError(err) && err.status === 404 ? null : Promise.reject(err))))),
      ])
      return { rounds, allocations, results: results as (RoundResult | null)[] }
    },
    [studentId, version],
    { enabled: valid },
  )
  return (
    <Section title="Look up a student" description="Results include unpublished rounds, which only the office can see." flush>
      <form className="flex flex-wrap items-end gap-3 border-b border-rule p-4" onSubmit={(e) => { e.preventDefault(); data.reload() }}>
        <Field label="Student ID" className="w-80 max-w-full">{(id) => <StudentIdInput id={id} value={studentId} onChange={onStudent} />}</Field>
        <Button type="submit" icon={<Search className="size-4" />} disabled={!valid}>Look up</Button>
      </form>
      {!valid ? (
        <p className="p-4 text-sm text-ink-2">Enter a student ID, or pick one from the roster below when E1 is on the local replica.</p>
      ) : data.error ? (
        <div className="p-4"><ErrorNotice error={data.error} onRetry={data.reload} /></div>
      ) : !data.data ? (
        <p className="p-4 text-sm text-ink-3">Loading…</p>
      ) : (
        <Table caption="Student results by round">
          <thead><tr><Th>Round</Th><Th>Outcome</Th><Th>Seat</Th><Th>Seat status</Th><Th>Reason</Th></tr></thead>
          <tbody>
            {data.data.rounds.map((r, i) => {
              const res = data.data!.results[i]
              const alloc = res?.allocation ? data.data!.allocations.find((a) => a._id === res.allocation!._id) ?? res.allocation : undefined
              const pool = alloc ? index.data?.poolById.get(alloc.seatMatrix) : undefined
              return (
                <tr key={r._id}>
                  <Td className="font-semibold">{r.name}</Td>
                  <Td>{res ? <OutcomeMark outcome={res.outcome} /> : <span className="text-ink-3">Not processed</span>}</Td>
                  <Td>{pool ? `${pool.branch.programCode}, ${pool.college.name} (${pool.category})` : alloc ? fmt.shortId(alloc.seatMatrix) : '—'}</Td>
                  <Td>{alloc ? <AllocationStatusMark status={alloc.status} /> : '—'}</Td>
                  <Td className="text-ink-2">{res?.reason ?? '—'}</Td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      )}
    </Section>
  )
}

function LocalRoster({ onPick, version }: { onPick: (id: string) => void; version: number }) {
  const list = useAsync(() => localStudents(), [version])
  const [q, setQ] = useState('')
  const rows = useMemo(() => {
    const query = q.trim().toLowerCase()
    return (list.data ?? []).filter((s) => !query || `${s.name} ${s.email} ${s.applicationNumber} ${s.rank}`.toLowerCase().includes(query)).slice(0, 60)
  }, [list.data, q])
  return (
    <Section title="Roster on the local E1 replica" description="E1’s API has no list-students route; this roster is read straight from the local replica for the demo." flush>
      <div className="border-b border-rule p-3">
        <input className="field max-w-sm" placeholder="Filter by name, email, application or rank" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter roster" />
      </div>
      <Table caption="Local roster">
        <thead><tr><Th align="right">Rank</Th><Th>Name</Th><Th>Category</Th><Th>Verification</Th><Th>Status</Th><Th /></tr></thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s._id}>
              <Td align="right" className="tabular-nums">{s.rank}</Td>
              <Td>{s.name}<span className="block text-xs text-ink-3">{s.email}</span></Td>
              <Td className="font-mono text-xs">{s.category}</Td>
              <Td><StatusMark tone={verificationTone[s.verificationStatus]} fill={s.verificationStatus === 'VERIFIED' ? 'filled' : s.verificationStatus === 'PENDING' ? 'hollow' : 'struck'}>{s.verificationStatus}</StatusMark></Td>
              <Td className="text-xs">{fmt.enumLabel(s.status)}</Td>
              <Td align="right"><Button size="sm" variant="quiet" onClick={() => { onPick(s._id); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>Select</Button></Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Section>
  )
}
