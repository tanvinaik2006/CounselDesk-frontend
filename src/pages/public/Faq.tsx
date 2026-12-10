import { PageHeader } from '../../components/ui'

const faqs: [string, string][] = [
  ['How many choices can I add?', 'As many as you like. Only the order matters: you are given the first choice on your list that still has a seat for you when your rank comes up. Adding more choices never hurts a choice above it.'],
  ['What if I forget to lock my list?', 'A saved list is locked for you when choice filling closes. Changes that you have not saved are not considered, so save before the deadline.'],
  ['Can I change my list after locking?', 'No. A locked list is final for that round. You can fill a new list in the next round if you take part in it.'],
  ['I belong to a reserved category. Which seat do I get?', 'You are tried for a general merit seat first and then for your category’s seats in the same programme, before moving to your next choice. Reserved seats need your category to be verified.'],
  ['What does “float” mean?', 'You accept the seat but want to try for a higher choice in the next round. Your seat is kept for you; you only move if a choice you ranked above it opens up.'],
  ['What happens if I do nothing after my allotment?', 'Your seat is held, but you are not considered for an upgrade. Record a decision before the window closes so the authority knows your intent.'],
  ['I was not allotted a seat. What now?', 'Fill choices again in the next round. Seats surrendered or freed by upgrades are offered then. The cutoffs page shows where ranks closed.'],
  ['Who decides the allotment?', 'Nobody by hand. Allotment runs automatically when choice filling closes, using only ranks, categories and locked lists, and every step is recorded.'],
]

export function Faq() {
  return (
    <>
      <PageHeader title="Frequently asked questions" />
      <div className="max-w-3xl divide-y divide-rule rounded-lg border border-rule bg-paper">
        {faqs.map(([q, a]) => (
          <details key={q} className="group px-5 py-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
              {q}
              <span aria-hidden className="text-lg leading-none text-ink-3 group-open:rotate-45">+</span>
            </summary>
            <p className="mt-2 text-sm text-ink-2">{a}</p>
          </details>
        ))}
      </div>
    </>
  )
}
