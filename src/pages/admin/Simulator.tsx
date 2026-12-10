import { ChevronDown, ChevronRight, Play } from 'lucide-react'
import { Fragment, useMemo, useState } from 'react'
import { catalogue, e3 } from '../../api/clients'
import { useEngines } from '../../api/engines'
import { describeError } from '../../api/errors'
import type { E3Context, E3Decision, E3Result } from '../../api/types'
import { E3OutcomeMark, reasonText } from '../../components/status'
import { Button, Field, Notice, PageHeader, Section, StatusMark, Table, Td, Th } from '../../components/ui'
import { config } from '../../config'
import { explainEligibility } from '../../fallback/e3core'
import { contextFromLocalE1, fixtureScenarios } from '../../lib/e3context'
import { cn, fmt } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'

type Mode = 'stateless' | 'round'

export function Simulator() {
  const { demoMode, engines } = useEngines()
  const e1Local = demoMode || engines.e1.mode === 'fallback'
  const [source, setSource] = useState(fixtureScenarios[2]?.id ?? fixtureScenarios[0].id)
  const [text, setText] = useState(() => JSON.stringify((fixtureScenarios[2] ?? fixtureScenarios[0]).context, null, 2))
  const [mode, setMode] = useState<Mode>('stateless')
  const [roundN, setRoundN] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [parseError, setParseError] = useState<string | null>(null)
  const [result, setResult] = useState<{ result: E3Result; context: E3Context; route: string; via: string } | null>(null)
  const rounds = useAsync(() => catalogue.rounds({ academicYear: config.academicYear, limit: 100 }).then((r) => r.data.items), [], { enabled: e1Local })

  async function pick(id: string) {
    setSource(id)
    setError(null)
    const fixture = fixtureScenarios.find((s) => s.id === id)
    if (fixture) return setText(JSON.stringify(fixture.context, null, 2))
    try {
      setText(JSON.stringify(await contextFromLocalE1(id.replace('e1:', '')), null, 2))
    } catch (err) {
      setError(err)
    }
  }

  async function run() {
    setParseError(null)
    setError(null)
    let context: E3Context
    try {
      context = JSON.parse(text) as E3Context
    } catch (err) {
      setParseError((err as Error).message)
      return
    }
    setBusy(true)
    try {
      if (mode === 'stateless') {
        const res = await e3.allocate(context)
        setResult({ result: res.data, context, route: res.route, via: 'POST /api/v1/allocate' })
      } else {
        const loaded = await e3.loadContext(roundN, context)
        const items: E3Decision[] = []
        for (let offset = 0; offset < loaded.data.counters.candidates; offset += 1000) {
          const page = await e3.results(roundN, offset, 1000)
          items.push(...page.data.items)
        }
        setResult({
          result: { roundId: loaded.data.roundId, academicYear: context.academicYear, ruleSetId: loaded.data.ruleSetId, ruleSetVersion: loaded.data.ruleSetVersion, snapshotId: loaded.data.snapshotId, decisions: items, seatPools: [], counters: loaded.data.counters },
          context,
          route: loaded.route,
          via: `PUT /api/v1/rounds/${roundN}/context → GET results (${loaded.data.jobs} jobs for E2)`,
        })
      }
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const fixture = fixtureScenarios.find((s) => s.id === source)
  const err = error ? describeError(error) : null

  return (
    <>
      <PageHeader
        title="Allocation simulator"
        description="E3 is deterministic: the same snapshot always gives the same seats. Feed it a scenario and see merit order, quota eligibility and upgrade chains. Nothing here changes E1."
      />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <Section title="Snapshot" className="self-start">
          <div className="space-y-4">
            <Field label="Scenario">
              {(id) => (
                <select id={id} className="field" value={source} onChange={(e) => void pick(e.target.value)}>
                  <optgroup label="E3 fixtures (not KEA policy)">
                    {fixtureScenarios.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </optgroup>
                  {e1Local && rounds.data && (
                    <optgroup label="From the local E1 replica">
                      {rounds.data.map((r) => <option key={r._id} value={`e1:${r._id}`}>{r.name} ({r.status.toLowerCase()})</option>)}
                    </optgroup>
                  )}
                </select>
              )}
            </Field>
            {fixture && <p className="text-xs text-ink-3">{fixture.description}</p>}
            {!fixture && <p className="text-xs text-ink-3">Built from the replica’s students, locked lists, holdings and open seats. Unverified students count as OPEN.</p>}
            <Field label="Context JSON" error={parseError ?? undefined}>
              {(id) => <textarea id={id} className="field h-80 resize-y font-mono text-xs leading-5" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />}
            </Field>
            <fieldset>
              <legend className="label">Run as</legend>
              <div className="space-y-2 text-sm">
                <label className="flex items-start gap-2"><input type="radio" name="mode" className="mt-1 accent-ink" checked={mode === 'stateless'} onChange={() => setMode('stateless')} /><span><span className="font-semibold">Stateless what-if</span><span className="block text-xs text-ink-3">One call, nothing stored.</span></span></label>
                <label className="flex items-start gap-2"><input type="radio" name="mode" className="mt-1 accent-ink" checked={mode === 'round'} onChange={() => setMode('round')} /><span><span className="font-semibold">Load as an E2 round plan</span><span className="block text-xs text-ink-3">Stores the plan E2 reads proposals from.</span></span></label>
                {mode === 'round' && (
                  <select aria-label="Round" className="field ml-6 w-32" value={roundN} onChange={(e) => setRoundN(Number(e.target.value))}>
                    {[1, 2, 3].map((n) => <option key={n} value={n}>Round {n}</option>)}
                  </select>
                )}
              </div>
            </fieldset>
            <Button variant="primary" icon={<Play className="size-4" />} loading={busy} onClick={run} className="w-full">Allocate</Button>
          </div>
        </Section>

        <div className="min-w-0 space-y-5">
          {err && (
            <Notice tone="bad" title={err.title}>
              {err.code && <span className="font-mono text-xs">{err.code}</span>} E3 checks the whole snapshot before any seat moves, so nothing was allocated.
            </Notice>
          )}
          {!result ? (
            <div className="rounded-lg border border-dashed border-rule-strong p-8 text-sm text-ink-2">
              <p className="text-md font-semibold text-ink">Run a snapshot to see decisions here.</p>
              <p className="mt-1">The upgrade-chain fixture is a good first run: one student’s upgrade frees a seat that the next student upgrades into.</p>
            </div>
          ) : (
            <Outcome data={result} />
          )}
        </div>
      </div>
    </>
  )
}

function Outcome({ data }: { data: { result: E3Result; context: E3Context; route: string; via: string } }) {
  const { result, context } = data
  const [open, setOpen] = useState<string | null>(null)
  const candidates = useMemo(() => new Map(context.candidates.map((c) => [c.id, c])), [context])
  const chains = useMemo(() => upgradeChains(result.decisions), [result])
  const before = useMemo(() => new Map(context.seatPools.map((p) => [p.id, p.availableSeats])), [context])
  const c = result.counters

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-3">
        <span>{data.via} · {data.route === 'live' ? 'live E3' : 'local E3 replica'}</span>
        <span>Rule set {result.ruleSetId} v{result.ruleSetVersion}{result.snapshotId ? ` · snapshot ${result.snapshotId}` : ''}</span>
      </div>
      <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-rule bg-rule sm:grid-cols-6">
        {([
          ['Candidates', c.candidates],
          ['Allotted', c.byOutcome.ALLOTTED],
          ['Upgraded', c.byOutcome.UPGRADED],
          ['Retained', c.byOutcome.RETAINED],
          ['Unallocated', c.byOutcome.UNALLOCATED],
          ['Skipped', c.byOutcome.SKIPPED],
        ] as const).map(([label, value]) => (
          <div key={label} className="bg-paper px-3 py-2.5">
            <dt className="text-2xs font-semibold text-ink-3 uppercase">{label}</dt>
            <dd className="text-lg font-bold tabular-nums">{fmt.n(value)}</dd>
          </div>
        ))}
      </dl>

      {chains.length > 0 && (
        <Section title="Upgrade chains" description="A seat freed by an upgrade only reaches candidates later in merit order, in the same single pass.">
          <ol className="space-y-3">
            {chains.map((chain, i) => (
              <li key={i} className="flex flex-wrap items-center gap-1.5 text-sm">
                {chain.map((step, j) => (
                  <Fragment key={j}>
                    {j > 0 && <span aria-hidden className="text-ink-3">→</span>}
                    <span className={cn('rounded-md border px-2 py-1', step.kind === 'UPGRADED' ? 'border-cornflower bg-cornflower-50' : 'border-ink/30 bg-pear-50')}>
                      <span className="font-semibold">{step.candidate}</span>{' '}
                      <span className="text-ink-2">{step.kind === 'UPGRADED' ? `moves ${step.from} → ${step.to}` : `takes ${step.to}`}</span>
                    </span>
                  </Fragment>
                ))}
              </li>
            ))}
          </ol>
        </Section>
      )}

      <Section title="Decisions in merit order" description="Rank first; equal ranks go to the older candidate. Open a row to see which seat codes the candidate qualified for." flush>
        <Table caption="Decisions">
          <thead>
            <tr><Th /><Th align="right">#</Th><Th>Candidate</Th><Th align="right">Rank</Th><Th>Outcome</Th><Th>Seat</Th><Th>Reason</Th></tr>
          </thead>
          <tbody>
            {result.decisions.slice(0, 500).map((d, i) => {
              const cand = candidates.get(d.candidateId)
              const isOpen = open === d.candidateId
              const eligibility = isOpen && cand ? explainEligibility(cand.facts, context.ruleSet.roster) : null
              return (
                <Fragment key={d.candidateId}>
                  <tr className={cn('cursor-pointer hover:bg-canvas', isOpen && 'bg-canvas')} onClick={() => setOpen(isOpen ? null : d.candidateId)}>
                    <Td className="w-8">
                      <button type="button" aria-expanded={isOpen} aria-label={`Eligibility for ${d.candidateId}`} className="rounded p-0.5 text-ink-3">
                        {isOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                      </button>
                    </Td>
                    <Td align="right" className="text-ink-3 tabular-nums">{i + 1}</Td>
                    <Td className="font-mono text-xs">{d.candidateId.length > 12 ? fmt.shortId(d.candidateId) : d.candidateId}</Td>
                    <Td align="right" className="tabular-nums">{d.rank}</Td>
                    <Td><E3OutcomeMark outcome={d.outcome} /></Td>
                    <Td className="text-xs whitespace-nowrap">
                      {d.seat ? <><span className="font-semibold">{d.seat.collegeId.length > 12 ? fmt.shortId(d.seat.collegeId) : d.seat.collegeId}/{d.seat.branchId.length > 12 ? fmt.shortId(d.seat.branchId) : d.seat.branchId}</span> <span className="font-mono">{d.seat.seatCode}</span>{d.seat.preferenceIndex !== null && <span className="block text-ink-3">choice {d.seat.preferenceIndex + 1}</span>}</> : '—'}
                      {d.previousSeat && d.outcome === 'UPGRADED' && <span className="block text-ink-3">from {d.previousSeat.seatCode} at choice {(d.previousSeat.preferenceIndex ?? 0) + 1}</span>}
                    </Td>
                    <Td className="text-xs">
                      <span className="font-mono">{d.reason}</span>
                      <span className="block text-ink-3">{reasonText[d.reason]}</span>
                    </Td>
                  </tr>
                  {isOpen && cand && (
                    <tr className="bg-canvas">
                      <Td colSpan={7}>
                        <div className="grid gap-3 py-1 md:grid-cols-2">
                          <div className="text-xs">
                            <p className="font-semibold text-ink">Facts</p>
                            <p className="mt-1 text-ink-2">
                              Category {cand.facts.verticalCategory} · {cand.facts.rural ? 'rural' : 'urban'} · {cand.facts.kannadaMedium ? 'Kannada medium' : 'other medium'}
                              {cand.facts.region ? ` · region ${cand.facts.region}` : ''}{cand.facts.specialClaims.length ? ` · claims ${cand.facts.specialClaims.join(', ')}` : ''}
                            </p>
                            <p className="mt-1 text-ink-2">{cand.preferences.length} preferences, {cand.preferencesLocked ? 'locked' : 'not locked'}{cand.currentHolding ? `; holds ${cand.currentHolding.poolId}${cand.currentHolding.upgradeRequested ? ', wants an upgrade' : ''}` : ''}</p>
                          </div>
                          <div className="flex flex-wrap content-start gap-x-4 gap-y-1.5">
                            {context.ruleSet.roster.map((entry) => {
                              const ok = eligibility?.codes.includes(entry.code)
                              const failed = eligibility?.rejected.find((r) => r.code === entry.code)?.failed
                              return (
                                <StatusMark key={entry.code} tone={ok ? 'ok' : 'neutral'} fill={ok ? 'filled' : 'struck'} className="normal-case">
                                  {entry.code}{failed ? ` (needs ${failed.join(', ')})` : ''}
                                </StatusMark>
                              )
                            })}
                          </div>
                        </div>
                      </Td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </Table>
        {result.decisions.length > 500 && <p className="px-3 py-2.5 text-xs text-ink-3">Showing the first 500 of {fmt.n(result.decisions.length)} decisions.</p>}
      </Section>

      {result.seatPools.length > 0 && (
        <Section title="Seat pools after the round" flush>
          <Table caption="Seat pools after allocation">
            <thead><tr><Th>Pool</Th><Th>Seat code</Th><Th align="right">Open before</Th><Th align="right">Open after</Th><Th align="right">Total</Th></tr></thead>
            <tbody>
              {result.seatPools.slice(0, 200).map((p) => (
                <tr key={p.id}>
                  <Td className="font-mono text-xs">{p.id.length > 16 ? fmt.shortId(p.id) : p.id}</Td>
                  <Td className="font-mono text-xs">{p.seatCode}</Td>
                  <Td align="right" className="tabular-nums">{before.get(p.id) ?? '—'}</Td>
                  <Td align="right" className={cn('font-semibold tabular-nums', p.availableSeats === 0 && 'text-bad')}>{p.availableSeats}</Td>
                  <Td align="right" className="tabular-nums">{p.totalSeats}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Section>
      )}
    </>
  )
}

interface ChainStep {
  candidate: string
  kind: 'UPGRADED' | 'ALLOTTED'
  from?: string
  to: string
}

/** Follow freed seats: an upgrade releases a pool that a later decision takes. */
function upgradeChains(decisions: E3Decision[]): ChainStep[][] {
  const short = (id: string) => (id.length > 12 ? fmt.shortId(id) : id)
  const used = new Set<number>()
  const chains: ChainStep[][] = []
  decisions.forEach((d, i) => {
    if (d.outcome !== 'UPGRADED' || used.has(i)) return
    const chain: ChainStep[] = [{ candidate: short(d.candidateId), kind: 'UPGRADED', from: short(d.previousSeat!.poolId), to: short(d.seat!.poolId) }]
    used.add(i)
    let freed = d.previousSeat!.poolId
    for (let j = i + 1; j < decisions.length; j++) {
      const next = decisions[j]
      if (used.has(j) || !next.seat || next.seat.poolId !== freed || (next.outcome !== 'UPGRADED' && next.outcome !== 'ALLOTTED')) continue
      used.add(j)
      if (next.outcome === 'UPGRADED') {
        chain.push({ candidate: short(next.candidateId), kind: 'UPGRADED', from: short(next.previousSeat!.poolId), to: short(next.seat.poolId) })
        freed = next.previousSeat!.poolId
      } else {
        chain.push({ candidate: short(next.candidateId), kind: 'ALLOTTED', to: short(next.seat.poolId) })
        break
      }
    }
    chains.push(chain)
  })
  return chains
}
