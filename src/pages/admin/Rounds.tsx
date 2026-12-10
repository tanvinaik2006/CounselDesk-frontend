import { ArrowRight, Plus, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { admin, catalogue, e2 } from '../../api/clients'
import { useEngines } from '../../api/engines'
import { describeError } from '../../api/errors'
import type { Round, RoundStatus } from '../../api/types'
import { E2StateMark, LifecycleStrip, RoundStatusMark } from '../../components/status'
import { Button, ErrorNotice, Field, Notice, PageHeader, Progress, Receipt, Section, SkeletonRows, Table, Td, Th, type ReceiptData } from '../../components/ui'
import { config } from '../../config'
import { fillSyntheticPreferences, localRuleSets } from '../../fallback/e1'
import { invalidateCatalogue } from '../../lib/catalogueIndex'
import { fmt } from '../../lib/format'
import { isoToLocal, localToIso, readKnown } from '../../lib/known'
import { useAsync } from '../../lib/useAsync'

const next: Partial<Record<RoundStatus, RoundStatus>> = { DRAFT: 'OPEN', OPEN: 'LOCKED', LOCKED: 'PROCESSING', PROCESSING: 'COMPLETED', COMPLETED: 'PUBLISHED' }
const hint: Partial<Record<RoundStatus, string>> = {
  DRAFT: 'Opens the preference window. Only one round can be active, and the previous round must be published.',
  OPEN: 'Closes editing. Live E1 allows this only after the preference deadline.',
  LOCKED: 'Hands the round to the allocation workers. Start it on E2 next.',
  PROCESSING: 'Needs a successful outcome for every participating student.',
  COMPLETED: 'Students see results and can accept, release or request upgrades.',
}

export function AdminRounds() {
  const year = config.academicYear
  const { demoMode, engines } = useEngines()
  const e1Local = demoMode || engines.e1.mode === 'fallback'
  const rounds = useAsync(() => catalogue.rounds({ academicYear: year, limit: 100 }).then((r) => r.data.items), [year])
  const runs = useAsync(() => e2.rounds().then((r) => r.data), [], { pollMs: 4000 })
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<{ roundId: string; error: unknown } | null>(null)
  const [receipt, setReceipt] = useState<ReceiptData | null>(null)
  const [filled, setFilled] = useState<string | null>(null)
  const [showCreate, setShowCreate] = useState(false)

  async function advance(round: Round) {
    const status = next[round.status]
    if (!status) return
    setBusy(round._id)
    setError(null)
    try {
      const res = await admin.transition(round._id, status)
      rounds.setData((list) => (list ?? []).map((r) => (r._id === round._id ? { ...r, ...res.data } : r)))
      invalidateCatalogue()
      setReceipt({
        title: `${round.name} moved to ${status}`,
        requestId: res.requestId,
        at: Date.now(),
        route: res.route,
        lines: [
          ['From', round.status],
          ['To', res.data.status],
          ['Round', round.name],
          ['Published', res.data.publishedAt ? fmt.time(res.data.publishedAt) : '—'],
        ],
      })
    } catch (err) {
      setError({ roundId: round._id, error: err })
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <PageHeader
        title="Rounds"
        description={`Lifecycle for ${fmt.year(year)} on E1. A round moves one step at a time; allocation runs on E2 while it is PROCESSING.`}
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setShowCreate((s) => !s)}>{showCreate ? 'Close form' : 'New round'}</Button>}
      />
      <div className="space-y-5">
        {showCreate && <CreateRound onCreated={(r) => { rounds.setData((list) => [...(list ?? []), r].sort((a, b) => a.roundNumber - b.roundNumber)); setShowCreate(false) }} e1Local={e1Local} />}
        {receipt && <Receipt data={receipt} onDismiss={() => setReceipt(null)} />}
        <Section flush>
          {rounds.error ? (
            <div className="p-4"><ErrorNotice error={rounds.error} onRetry={rounds.reload} /></div>
          ) : (
            <Table caption="Rounds">
              <thead>
                <tr>
                  <Th>Round</Th>
                  <Th>Status</Th>
                  <Th>Lifecycle</Th>
                  <Th>Allocation run (E2)</Th>
                  <Th>Window</Th>
                  <Th align="right">Next step</Th>
                </tr>
              </thead>
              <tbody>
                {!rounds.data ? (
                  <SkeletonRows rows={3} cols={6} />
                ) : rounds.data.length === 0 ? (
                  <tr><Td colSpan={6} className="py-6 text-ink-2">No rounds yet for {fmt.year(year)}. Create a rule set first, then a round.</Td></tr>
                ) : (
                  rounds.data.map((r) => {
                    const run = runs.data?.find((x) => x.round === r.roundNumber)
                    const to = next[r.status]
                    const rowError = error?.roundId === r._id ? describeError(error.error) : null
                    return (
                      <tr key={r._id} className="align-top">
                        <Td className="font-semibold">
                          {r.name}
                          <span className="block text-xs font-normal text-ink-3">{r.allowUpgrade ? 'Upgrades on' : 'No upgrades'} · {r.allowRelease ? 'Releases on' : 'No releases'}</span>
                        </Td>
                        <Td><RoundStatusMark status={r.status} /></Td>
                        <Td><LifecycleStrip status={r.status} /></Td>
                        <Td className="min-w-44">
                          {run ? (
                            <div className="space-y-1.5">
                              <E2StateMark state={run.state} />
                              {run.state !== 'NOT_STARTED' && <Progress value={run.processed} max={run.total} label={`Round ${r.roundNumber} progress`} />}
                              {run.state !== 'NOT_STARTED' && <p className="text-xs text-ink-3">{run.processed}/{run.total} processed</p>}
                            </div>
                          ) : (
                            <span className="text-xs text-ink-3">—</span>
                          )}
                        </Td>
                        <Td className="text-xs whitespace-nowrap text-ink-2">
                          {fmt.dateTime(r.startDate)}
                          <span className="block">deadline {fmt.dateTime(r.preferenceDeadline)}</span>
                          <span className="block">ends {fmt.dateTime(r.endDate)}</span>
                        </Td>
                        <Td align="right" className="max-w-72">
                          {to ? (
                            <div className="flex flex-col items-end gap-1.5">
                              <Button size="sm" variant={to === 'PUBLISHED' || to === 'OPEN' ? 'primary' : 'secondary'} loading={busy === r._id} disabled={busy !== null} onClick={() => advance(r)}>
                                Move to {to.toLowerCase()}
                              </Button>
                              <p className="text-right text-xs text-ink-3">{hint[r.status]}</p>
                              {r.status === 'PROCESSING' && (
                                <Link to="/admin/orchestration" className="inline-flex items-center gap-1 text-xs font-semibold text-cornflower-ink hover:underline">
                                  Run it on E2 <ArrowRight className="size-3.5" aria-hidden />
                                </Link>
                              )}
                              {r.status === 'OPEN' && e1Local && (
                                <Button
                                  size="sm"
                                  variant="quiet"
                                  icon={<Users className="size-3.5" />}
                                  onClick={async () => {
                                    try {
                                      const n = await fillSyntheticPreferences(r._id)
                                      setFilled(`${n} synthetic students now have locked lists for ${r.name}.`)
                                    } catch (err) {
                                      setError({ roundId: r._id, error: err })
                                    }
                                  }}
                                >
                                  Add synthetic lists
                                </Button>
                              )}
                              {rowError && <p className="text-right text-xs text-bad">{rowError.title}</p>}
                            </div>
                          ) : (
                            <span className="text-xs text-ink-3">{r.status === 'PUBLISHED' ? 'Published; decisions open until the window ends' : '—'}</span>
                          )}
                        </Td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </Table>
          )}
        </Section>
        {filled && <Notice tone="ok" title={filled}>Local demo data, labelled synthetic: so the allocation run has real competition for seats.</Notice>}
        {e1Local && (
          <p className="text-xs text-ink-3">
            E1 is on the local replica: status rules are enforced but calendar windows are not, so a full three-round demo can run in minutes.
          </p>
        )}
      </div>
    </>
  )
}

function CreateRound({ onCreated, e1Local }: { onCreated: (r: Round) => void; e1Local: boolean }) {
  const now = new Date()
  const [form, setForm] = useState({
    roundNumber: 4,
    name: 'Round 4',
    ruleSet: readKnown('ruleSets')[0]?.id ?? '',
    startDate: isoToLocal(new Date(now.getTime() - 60_000)),
    preferenceDeadline: isoToLocal(new Date(now.getTime() + 86_400_000)),
    endDate: isoToLocal(new Date(now.getTime() + 3 * 86_400_000)),
    allowUpgrade: true,
    allowRelease: true,
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const localRules = useAsync(() => localRuleSets(), [], { enabled: e1Local })
  const known = [...readKnown('ruleSets'), ...(localRules.data ?? []).map((r) => ({ id: r._id, label: `v${r.version} · ${r.name}` }))]

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = await admin.createRound({
        academicYear: config.academicYear,
        roundNumber: Number(form.roundNumber),
        name: form.name.trim(),
        ruleSet: form.ruleSet.trim(),
        startDate: localToIso(form.startDate),
        preferenceDeadline: localToIso(form.preferenceDeadline),
        endDate: localToIso(form.endDate),
        allowUpgrade: form.allowUpgrade,
        allowRelease: form.allowRelease,
      })
      onCreated(res.data)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }
  const set = (k: keyof typeof form) => (e: { target: { value: string; checked?: boolean; type?: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))

  return (
    <Section title="New draft round" description="Dates must run start < preference deadline < end. The round starts as DRAFT.">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Round number">{(id) => <input id={id} className="field" type="number" min={1} value={form.roundNumber} onChange={set('roundNumber')} required />}</Field>
        <Field label="Name">{(id) => <input id={id} className="field" value={form.name} onChange={set('name')} required maxLength={120} />}</Field>
        <Field label="Rule set ID" className="sm:col-span-2" hint="E1 has no rule-set list; IDs you create here are remembered.">
          {(id) => (
            <>
              <input id={id} className="field font-mono" list="known-rules" value={form.ruleSet} onChange={set('ruleSet')} required pattern="[a-fA-F0-9]{24}" placeholder="24-character ObjectId" />
              <datalist id="known-rules">{known.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</datalist>
            </>
          )}
        </Field>
        <Field label="Opens">{(id) => <input id={id} className="field" type="datetime-local" value={form.startDate} onChange={set('startDate')} required />}</Field>
        <Field label="Preference deadline">{(id) => <input id={id} className="field" type="datetime-local" value={form.preferenceDeadline} onChange={set('preferenceDeadline')} required />}</Field>
        <Field label="Decision window ends">{(id) => <input id={id} className="field" type="datetime-local" value={form.endDate} onChange={set('endDate')} required />}</Field>
        <div className="flex flex-col justify-end gap-2 pb-1 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-ink" checked={form.allowUpgrade} onChange={set('allowUpgrade')} /> Allow upgrades</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-ink" checked={form.allowRelease} onChange={set('allowRelease')} /> Allow releases</label>
        </div>
        {error ? <ErrorNotice error={error} className="sm:col-span-2 lg:col-span-4" /> : null}
        <div className="sm:col-span-2 lg:col-span-4">
          <Button type="submit" variant="primary" loading={busy}>Create draft round</Button>
        </div>
      </form>
    </Section>
  )
}

