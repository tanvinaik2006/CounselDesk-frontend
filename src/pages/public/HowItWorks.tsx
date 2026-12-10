import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/ui'

const rules: [string, string][] = [
  ['Merit order', 'Candidates are considered one at a time, best rank first. If two candidates share a rank, the older one goes first. A candidate never loses a seat to someone with a worse rank.'],
  ['Your list decides', 'For each candidate, the system walks down their locked list and gives them the first programme that still has a seat they are eligible for. Choices further down are only reached if every choice above is full.'],
  ['Categories', 'Every programme’s seats are split into pools: general merit (open to everyone) and reserved pools for OBC, EWS, SC and ST. A reserved candidate is tried for a general merit seat first, then their own category pool. Reserved pools need a verified category.'],
  ['One pass per round', 'A round runs once over the whole merit list. A seat freed by an upgrade in that pass can only go to candidates who come later in rank order.'],
  ['Upgrades', 'If you float, your seat stays safe while the next round looks only at choices you ranked above it. If one opens up, you move and your old seat is released to others; if not, you keep it.'],
  ['Nothing by hand', 'Once choice filling closes, allotment runs automatically and results are published when every candidate has been considered. No officer picks or edits seats.'],
]

const decisions: [string, string][] = [
  ['Accept and freeze', 'You are happy with the seat. You stop taking part in later rounds and can download your allotment letter.'],
  ['Accept and float', 'You keep the seat but want something higher on your list. You take part in the next round for better choices only.'],
  ['Surrender', 'You give the seat back. It goes to someone else in the next round, and you can still fill choices then.'],
]

export function HowItWorks() {
  return (
    <>
      <PageHeader title="How seats are allotted" description="The rules are the same for every candidate and are applied automatically. Here is what happens to your list." />
      <div className="grid gap-px overflow-hidden rounded-lg border border-rule bg-rule md:grid-cols-2">
        {rules.map(([title, body], i) => (
          <section key={title} className="bg-paper p-5">
            <p className="text-xs font-bold text-ink-3 tabular-nums">{String(i + 1).padStart(2, '0')}</p>
            <h2 className="mt-1 font-bold">{title}</h2>
            <p className="mt-1 text-sm text-ink-2">{body}</p>
          </section>
        ))}
      </div>

      <section className="mt-10">
        <h2 className="text-lg font-bold">After your allotment</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {decisions.map(([title, body]) => (
            <div key={title} className="rounded-lg border border-ink/15 bg-pear-50 p-4">
              <p className="font-semibold">{title}</p>
              <p className="mt-1 text-sm text-ink-2">{body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-10 grid gap-6 rounded-lg border border-ink/15 bg-mist p-6 md:grid-cols-[1fr_auto] md:items-center">
        <div>
          <h2 className="text-lg font-bold">Try it on a small example</h2>
          <p className="mt-1 max-w-2xl text-sm text-mist-ink">The simulator runs the same allotment rules on a handful of candidates, so you can see merit order, category eligibility and upgrade chains step by step.</p>
        </div>
        <Link to="/how-it-works/simulator" className="inline-flex items-center gap-1.5 justify-self-start rounded-md bg-ink px-4 py-2.5 text-sm font-semibold text-canvas hover:bg-ink-2">Open the simulator <ArrowRight className="size-4" aria-hidden /></Link>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-bold">Behind the scenes</h2>
        <p className="mt-1 max-w-3xl text-sm text-ink-2">Three services run counselling. The records service keeps candidates, colleges, seats, choice lists and every decision, with a full audit trail. The allotment service works through the merit list with a pool of workers and commits results strictly in rank order. The planning service computes the same allotment deterministically, which is what powers the simulator. You can check them on the <Link to="/status" className="link">service status</Link> page.</p>
      </section>
    </>
  )
}
