import { Plus, X } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { admin, allPages, catalogue } from '../../api/clients'
import { Button, ErrorNotice, Field, PageHeader, Receipt, Section, type ReceiptData } from '../../components/ui'
import { config } from '../../config'
import { invalidateCatalogue } from '../../lib/catalogueIndex'
import { cn } from '../../lib/format'
import { remember } from '../../lib/known'
import { useAsync } from '../../lib/useAsync'

type Tab = 'college' | 'branch' | 'rules' | 'pool'
const tabs: { id: Tab; label: string }[] = [
  { id: 'college', label: 'College' },
  { id: 'branch', label: 'Branch' },
  { id: 'rules', label: 'Rule set' },
  { id: 'pool', label: 'Seat pool' },
]

/** Shared submit plumbing: busy flag, error, and a carbon receipt on success. */
function useSubmit() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [receipt, setReceipt] = useState<ReceiptData | null>(null)
  async function run(fn: () => Promise<ReceiptData>) {
    setBusy(true)
    setError(null)
    try {
      setReceipt(await fn())
      invalidateCatalogue()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, receipt, run, clear: () => setReceipt(null) }
}

function Footer({ busy, label, error, receipt, clear }: { busy: boolean; label: string; error: unknown; receipt: ReceiptData | null; clear: () => void }) {
  return (
    <div className="space-y-3 sm:col-span-full">
      {error ? <ErrorNotice error={error} /> : null}
      <Button type="submit" variant="primary" loading={busy}>{label}</Button>
      {receipt && <Receipt data={receipt} onDismiss={clear} />}
    </div>
  )
}

export function AdminCatalogue() {
  const [tab, setTab] = useState<Tab>('college')
  return (
    <>
      <PageHeader title="Catalogue setup" description="Colleges, programmes, category rules and seat capacities on E1. Capacities and rules freeze once a round of the year opens; later changes need a new rule-set version." />
      <div role="tablist" aria-label="Catalogue records" className="mb-5 inline-flex rounded-md border border-rule-strong bg-paper p-0.5">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn('rounded-[5px] px-3.5 py-1.5 text-sm font-semibold', tab === t.id ? 'bg-ink text-canvas' : 'text-ink-2 hover:text-ink')}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === 'college' && <CollegeForm />}
        {tab === 'branch' && <BranchForm />}
        {tab === 'rules' && <RulesForm />}
        {tab === 'pool' && <PoolForm />}
      </div>
    </>
  )
}

function CollegeForm() {
  const s = useSubmit()
  const [f, setF] = useState({ collegeCode: '', name: '', location: '', type: 'GOVERNMENT', state: 'Karnataka', website: '' })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void s.run(async () => {
      const res = await admin.createCollege({
        collegeCode: f.collegeCode.trim().toUpperCase(), name: f.name.trim(), location: f.location.trim(), type: f.type,
        ...(f.state.trim() ? { state: f.state.trim() } : {}), ...(f.website.trim() ? { website: f.website.trim() } : {}),
      })
      return { title: 'College created', requestId: res.requestId, at: Date.now(), route: res.route, lines: [['Name', res.data.name], ['Code', res.data.collegeCode], ['ID', res.data._id], ['Type', res.data.type]] }
    })
  }
  return (
    <Section title="New college" description="POST /api/v1/admin/colleges">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="College code" hint="Letters, digits, _ and -">{(id) => <input id={id} className="field font-mono uppercase" value={f.collegeCode} onChange={(e) => setF({ ...f, collegeCode: e.target.value })} required maxLength={40} />}</Field>
        <Field label="Name" className="lg:col-span-2">{(id) => <input id={id} className="field" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required maxLength={300} />}</Field>
        <Field label="Location">{(id) => <input id={id} className="field" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} required maxLength={200} />}</Field>
        <Field label="Type">{(id) => <select id={id} className="field" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option>GOVERNMENT</option><option>AIDED</option><option>PRIVATE</option></select>}</Field>
        <Field label="State">{(id) => <input id={id} className="field" value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })} maxLength={80} />}</Field>
        <Field label="Website" className="lg:col-span-3">{(id) => <input id={id} className="field" type="url" placeholder="https://" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} />}</Field>
        <Footer busy={s.busy} label="Create college" error={s.error} receipt={s.receipt} clear={s.clear} />
      </form>
    </Section>
  )
}

/** College picker: E1's public list, all pages. */
function useColleges() {
  return useAsync(() => allPages((page) => catalogue.colleges({ page, limit: 100 })), [])
}

function CollegeSelect({ value, onChange, id }: { value: string; onChange: (v: string) => void; id: string }) {
  const colleges = useColleges()
  return (
    <select id={id} className="field" value={value} onChange={(e) => onChange(e.target.value)} required disabled={!colleges.data}>
      <option value="">{colleges.data ? 'Choose a college' : 'Loading colleges…'}</option>
      {colleges.data?.map((c) => <option key={c._id} value={c._id}>{c.name} ({c.location})</option>)}
    </select>
  )
}

function BranchForm() {
  const s = useSubmit()
  const [f, setF] = useState({ college: '', name: '', programCode: '', programType: 'BE', department: '', durationYears: 4 })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void s.run(async () => {
      const res = await admin.createBranch({ ...f, programCode: f.programCode.trim().toUpperCase(), name: f.name.trim(), department: (f.department || f.name).trim(), durationYears: Number(f.durationYears) })
      return { title: 'Branch created', requestId: res.requestId, at: Date.now(), route: res.route, lines: [['Programme', `${res.data.programCode} · ${res.data.name}`], ['ID', res.data._id], ['College', res.data.college], ['Duration', `${res.data.durationYears} years`]] }
    })
  }
  return (
    <Section title="New branch (programme)" description="POST /api/v1/admin/branches">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="College" className="lg:col-span-3">{(id) => <CollegeSelect id={id} value={f.college} onChange={(college) => setF({ ...f, college })} />}</Field>
        <Field label="Programme name">{(id) => <input id={id} className="field" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required maxLength={120} />}</Field>
        <Field label="Programme code">{(id) => <input id={id} className="field font-mono uppercase" value={f.programCode} onChange={(e) => setF({ ...f, programCode: e.target.value })} required maxLength={40} />}</Field>
        <Field label="Programme type">{(id) => <input id={id} className="field" value={f.programType} onChange={(e) => setF({ ...f, programType: e.target.value })} required maxLength={40} />}</Field>
        <Field label="Department" hint="Defaults to the programme name">{(id) => <input id={id} className="field" value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })} maxLength={120} />}</Field>
        <Field label="Duration (years)">{(id) => <input id={id} className="field" type="number" min={1} max={8} value={f.durationYears} onChange={(e) => setF({ ...f, durationYears: Number(e.target.value) })} required />}</Field>
        <Footer busy={s.busy} label="Create branch" error={s.error} receipt={s.receipt} clear={s.clear} />
      </form>
    </Section>
  )
}

interface RuleRow {
  category: string
  allowed: string
  groups: string
  requiresVerification: boolean
}
const codes = (text: string) => text.split(/[\s,]+/).map((v) => v.trim().toUpperCase()).filter(Boolean)

function RulesForm() {
  const s = useSubmit()
  const [meta, setMeta] = useState({ version: 2, name: 'Counselling rules' })
  const [rows, setRows] = useState<RuleRow[]>([
    { category: 'OPEN', allowed: 'OPEN, OBC, SC, ST, EWS', groups: '', requiresVerification: false },
    { category: 'SC', allowed: 'SC', groups: 'DEMO_LOCAL', requiresVerification: true },
  ])
  const setRow = (i: number, patch: Partial<RuleRow>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void s.run(async () => {
      const res = await admin.createRuleSet({
        academicYear: config.academicYear, version: Number(meta.version), name: meta.name.trim(),
        seatCategories: rows.map((r) => ({ category: r.category.trim().toUpperCase(), allowedStudentCategories: codes(r.allowed), requiredEligibilityGroups: codes(r.groups), requiresVerification: r.requiresVerification })),
      })
      remember('ruleSets', { id: res.data._id, label: `v${res.data.version} · ${res.data.name}` })
      return { title: 'Rule set created', requestId: res.requestId, at: Date.now(), route: res.route, lines: [['Name', res.data.name], ['Version', String(res.data.version)], ['ID', res.data._id], ['Categories', res.data.seatCategories.map((c) => c.category).join(', ')]] }
    })
  }
  return (
    <Section title={`New rule set for ${config.academicYear}`} description="Seat categories in precedence order: a student is tried against them top to bottom.">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
          <Field label="Version">{(id) => <input id={id} className="field" type="number" min={1} value={meta.version} onChange={(e) => setMeta({ ...meta, version: Number(e.target.value) })} required />}</Field>
          <Field label="Name">{(id) => <input id={id} className="field" value={meta.name} onChange={(e) => setMeta({ ...meta, name: e.target.value })} required maxLength={120} />}</Field>
        </div>
        <div className="overflow-x-auto rounded-md border border-rule">
          <table className="w-full text-sm">
            <thead className="bg-canvas text-left text-2xs font-bold tracking-wider text-ink-3 uppercase">
              <tr><th className="px-3 py-2">#</th><th className="px-3 py-2">Seat category</th><th className="px-3 py-2">Student categories allowed</th><th className="px-3 py-2">Required groups</th><th className="px-3 py-2">Verified only</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-rule">
                  <td className="px-3 py-2 text-ink-3">{i + 1}</td>
                  <td className="px-3 py-2"><input aria-label={`Seat category ${i + 1}`} className="field w-28 font-mono uppercase" value={r.category} onChange={(e) => setRow(i, { category: e.target.value })} required /></td>
                  <td className="px-3 py-2"><input aria-label={`Allowed student categories ${i + 1}`} className="field min-w-48 font-mono uppercase" value={r.allowed} onChange={(e) => setRow(i, { allowed: e.target.value })} required /></td>
                  <td className="px-3 py-2"><input aria-label={`Required eligibility groups ${i + 1}`} className="field min-w-36 font-mono uppercase" value={r.groups} onChange={(e) => setRow(i, { groups: e.target.value })} /></td>
                  <td className="px-3 py-2"><input aria-label={`Requires verification ${i + 1}`} type="checkbox" className="size-4 accent-ink" checked={r.requiresVerification} onChange={(e) => setRow(i, { requiresVerification: e.target.checked })} /></td>
                  <td className="px-2 py-2"><button type="button" aria-label={`Remove category ${i + 1}`} className="rounded p-1.5 text-ink-3 hover:bg-bad-50 hover:text-bad disabled:opacity-30" disabled={rows.length === 1} onClick={() => setRows(rows.filter((_, j) => j !== i))}><X className="size-4" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Button icon={<Plus className="size-4" />} onClick={() => setRows([...rows, { category: '', allowed: '', groups: '', requiresVerification: true }])}>Add category</Button>
        <Footer busy={s.busy} label="Create rule set" error={s.error} receipt={s.receipt} clear={s.clear} />
      </form>
    </Section>
  )
}

function PoolForm() {
  const s = useSubmit()
  const [f, setF] = useState({ college: '', branch: '', category: 'OPEN', totalSeats: 5 })
  const branches = useAsync(() => (f.college ? catalogue.branches(f.college, { limit: 100 }).then((r) => r.data.items) : Promise.resolve([])), [f.college])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void s.run(async () => {
      const res = await admin.configurePool({ academicYear: config.academicYear, college: f.college, branch: f.branch, category: f.category.trim().toUpperCase(), totalSeats: Number(f.totalSeats) })
      const pool = res.data as { _id?: string; totalSeats?: number; availableSeats?: number; category?: string }
      return { title: 'Seat pool configured', requestId: res.requestId, at: Date.now(), route: res.route, lines: [['Category', pool.category ?? f.category], ['Total seats', String(pool.totalSeats)], ['Open', String(pool.availableSeats)], ['ID', pool._id ?? '—']] } as ReceiptData
    })
  }
  const note: ReactNode = 'Setting a capacity resets the open seats to the total. It is refused once a round this year has opened.'
  return (
    <Section title={`Seat pool for ${config.academicYear}`} description="PUT /api/v1/admin/seat-pools">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="College" className="sm:col-span-2">{(id) => <CollegeSelect id={id} value={f.college} onChange={(college) => setF({ ...f, college, branch: '' })} />}</Field>
        <Field label="Branch" className="sm:col-span-2">
          {(id) => (
            <select id={id} className="field" value={f.branch} onChange={(e) => setF({ ...f, branch: e.target.value })} required disabled={!f.college || !branches.data}>
              <option value="">{!f.college ? 'Choose a college first' : branches.data?.length === 0 ? 'This college has no branches' : 'Choose a branch'}</option>
              {branches.data?.map((b) => <option key={b._id} value={b._id}>{b.programCode} · {b.name}</option>)}
            </select>
          )}
        </Field>
        <Field label="Category">{(id) => <input id={id} className="field font-mono uppercase" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} required />}</Field>
        <Field label="Total seats">{(id) => <input id={id} className="field" type="number" min={0} value={f.totalSeats} onChange={(e) => setF({ ...f, totalSeats: Number(e.target.value) })} required />}</Field>
        <p className="self-end pb-2 text-xs text-ink-3 sm:col-span-2">{note}</p>
        <Footer busy={s.busy} label="Save seat pool" error={s.error} receipt={s.receipt} clear={s.clear} />
      </form>
    </Section>
  )
}
