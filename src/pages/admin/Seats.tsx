import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { e2, student } from '../../api/clients'
import { describeError, isApiError } from '../../api/errors'
import { useSession } from '../../api/session'
import type { DecisionAction } from '../../api/types'
import { Button, Field, Notice, PageHeader, Receipt, Section, type ReceiptData } from '../../components/ui'
import { fakePools } from '../../fallback/e2'
import { useEngines } from '../../api/engines'

type Outcome = { kind: 'ok'; text: string } | { kind: 'routed'; op: 'release' | 'upgrade' } | { kind: 'error'; error: unknown }

export function Seats() {
  const { demoMode, engines } = useEngines()
  const e2Local = demoMode || engines.e2.mode === 'fallback'
  const [release, setRelease] = useState({ studentId: 'S00001', round: 1, poolId: 'CS' })
  const [upgrade, setUpgrade] = useState({ studentId: 'S00001', round: 1, oldPool: 'CS', newPool: 'EE' })
  const [busy, setBusy] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)

  async function run(op: 'release' | 'upgrade', e: FormEvent) {
    e.preventDefault()
    setBusy(op)
    setOutcome(null)
    try {
      if (op === 'release') {
        const res = await e2.release({ ...release, round: Number(release.round) })
        setOutcome({ kind: 'ok', text: res.data.released ? `Released ${release.poolId} for ${release.studentId}.` : 'Nothing was released.' })
      } else {
        const res = await e2.upgrade({ ...upgrade, round: Number(upgrade.round) })
        setOutcome({ kind: 'ok', text: res.data.upgraded ? `Upgraded ${upgrade.studentId} from ${upgrade.oldPool} to ${upgrade.newPool}.` : `No upgrade: ${upgrade.newPool} had no free seat or ${upgrade.studentId} does not hold ${upgrade.oldPool}. The old seat is kept.` })
      }
    } catch (error) {
      if (isApiError(error) && error.status === 501) setOutcome({ kind: 'routed', op })
      else setOutcome({ kind: 'error', error })
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <PageHeader
        title="Seat operations"
        description="Direct release and upgrade on E2, which takes the seat-pool locks in a fixed order so two opposite upgrades can never deadlock. In live mode E2 answers 501 and students decide through E1 instead."
      />
      <div className="space-y-5">
        {outcome?.kind === 'ok' && <Notice tone="ok" title={outcome.text} />}
        {outcome?.kind === 'error' && <Notice tone="bad" title={describeError(outcome.error).title} />}
        {outcome?.kind === 'routed' && <RoutedToE1 op={outcome.op} />}
        <div className="grid gap-5 lg:grid-cols-2">
          <Section title="Release a seat" description="POST /api/v1/seats/release">
            <form className="grid gap-3 sm:grid-cols-3" onSubmit={(e) => run('release', e)}>
              <Field label="Student">{(id) => <input id={id} className="field font-mono" value={release.studentId} onChange={(e) => setRelease({ ...release, studentId: e.target.value })} required />}</Field>
              <Field label="Round">{(id) => <input id={id} className="field" type="number" min={1} value={release.round} onChange={(e) => setRelease({ ...release, round: Number(e.target.value) })} required />}</Field>
              <Field label="Pool">{(id) => <input id={id} className="field font-mono" value={release.poolId} onChange={(e) => setRelease({ ...release, poolId: e.target.value })} required />}</Field>
              <div className="sm:col-span-3"><Button type="submit" variant="primary" loading={busy === 'release'}>Release</Button></div>
            </form>
          </Section>
          <Section title="Upgrade a seat" description="POST /api/v1/seats/upgrade">
            <form className="grid gap-3 sm:grid-cols-4" onSubmit={(e) => run('upgrade', e)}>
              <Field label="Student">{(id) => <input id={id} className="field font-mono" value={upgrade.studentId} onChange={(e) => setUpgrade({ ...upgrade, studentId: e.target.value })} required />}</Field>
              <Field label="Round">{(id) => <input id={id} className="field" type="number" min={1} value={upgrade.round} onChange={(e) => setUpgrade({ ...upgrade, round: Number(e.target.value) })} required />}</Field>
              <Field label="From pool">{(id) => <input id={id} className="field font-mono" value={upgrade.oldPool} onChange={(e) => setUpgrade({ ...upgrade, oldPool: e.target.value })} required />}</Field>
              <Field label="To pool">{(id) => <input id={id} className="field font-mono" value={upgrade.newPool} onChange={(e) => setUpgrade({ ...upgrade, newPool: e.target.value })} required />}</Field>
              <div className="sm:col-span-4"><Button type="submit" variant="primary" loading={busy === 'upgrade'}>Upgrade</Button></div>
            </form>
          </Section>
        </div>
        {e2Local && (
          <Section title="Synthetic pools on the local E2" description="E2 fake-mode capacities. Run round 1 first so students hold seats.">
            <div className="flex flex-wrap gap-6 text-sm">
              {fakePools().map((p) => (
                <div key={p.id}>
                  <p className="font-mono text-xs text-ink-3">{p.id}</p>
                  <p className="text-md font-bold tabular-nums">{p.free} <span className="text-sm font-normal text-ink-3">free of {p.capacity}</span></p>
                </div>
              ))}
            </div>
          </Section>
        )}
      </div>
    </>
  )
}

/** E2 live mode returns 501: the same intent goes to E1's student decision endpoint. */
function RoutedToE1({ op }: { op: 'release' | 'upgrade' }) {
  const studentSession = useSession('student')
  const [allocationId, setAllocationId] = useState('')
  const [roundId, setRoundId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [receipt, setReceipt] = useState<ReceiptData | null>(null)
  const action: DecisionAction = op === 'release' ? 'RELEASE' : 'REQUEST_UPGRADE'

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = await student.decide(allocationId.trim(), roundId.trim(), action)
      setReceipt({ title: `${action} recorded on E1`, requestId: res.requestId, at: Date.now(), route: res.route, lines: [['Allocation', res.data._id], ['Status now', res.data.status]] })
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title="E2 is in live mode: this goes through E1" description={`E2 answered 501 UNSUPPORTED_OPERATION. Seat ${op === 'release' ? 'releases' : 'upgrades'} are a student decision: POST /api/v1/me/allocations/:allocationId/decisions with action ${action}.`}>
      {!studentSession ? (
        <p className="text-sm text-ink-2">
          E1 only accepts decisions from the student who holds the seat. <Link className="link" to="/student/login">Sign in as the student</Link> in this browser, then submit here or from their result page.
        </p>
      ) : (
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label="Allocation ID">{(id) => <input id={id} className="field font-mono" value={allocationId} onChange={(e) => setAllocationId(e.target.value)} required pattern="[a-fA-F0-9]{24}" />}</Field>
          <Field label="Round ID">{(id) => <input id={id} className="field font-mono" value={roundId} onChange={(e) => setRoundId(e.target.value)} required pattern="[a-fA-F0-9]{24}" />}</Field>
          <Button type="submit" variant="primary" loading={busy}>Submit as {studentSession.account.name}</Button>
          {error ? <p className="text-sm text-bad sm:col-span-3">{describeError(error).title}</p> : null}
          {receipt && <div className="sm:col-span-3"><Receipt data={receipt} /></div>}
        </form>
      )}
    </Section>
  )
}
