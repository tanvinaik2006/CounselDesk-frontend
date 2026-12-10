# DESIGN.md — CounselDesk

Direction: **Triplicate form.** CounselDesk is a public counselling website with a candidate portal, designed like a carbonless counselling challan. The public site is on Canvas, the candidate's copy is Pear, and calendars and reference panels are Mist. Every committed action prints an acknowledgement slip. The engines stay behind the scenes: they appear only on the service status page and in a short "behind the scenes" note. Mode: Operate (portal) and Read (information pages), desktop first.

## Palette (pinned by the product owner)

| Token | Hex | Role |
|---|---|---|
| `canvas` | `#FBFBF8` | Page ground, public copy |
| `mist` | `#DBE3E9` | Calendars, reference panels, seat matrix college rows |
| `pear` | `#E1E5AC` | The candidate's copy: candidate band, held seat, sample candidates |
| `cornflower` | `#6AA6DA` | Selection, progress, focus ring. Always paired with black text, never used for body text |
| `ink` | `#000000` | Text, primary buttons |

Supporting tokens:
- `paper` `#FFFFFF`
- Neutrals: `ink-2` `#3D4046`, `ink-3` `#5E636B`
- Rules: `rule` `#D9DBD3`, `rule-strong` `#A6AAA1`
- Tints: `mist-50`, `pear-50`, `cornflower-50`
- Readable inks: `mist-ink` `#344350`, `pear-ink` `#474C1C`
- Links: `cornflower-ink` `#285F8F` (cornflower itself fails contrast as text)
- States: `ok` `#2B7A4B`, `warn` `#8F5C0A`, `bad` `#AD3622`, each with a `-50` tint

No gradients, glows or neon.

## Type

Public Sans Variable for everything, with tabular numbers wherever figures line up. Monospace is used only for IDs, codes and request IDs. Scale (`2xs` to `2xl`) is defined in `src/index.css`. Headings are bold and tight; labels are uppercase only in table heads and the "copy" eyebrow.

## Marks, not pills

A state is a small square mark in a fixed cell, followed by its label:

- **filled:** holds or is done (ALLOTTED, OPEN, ACCEPTED)
- **hollow:** waits (DRAFT, NOT STARTED)
- **struck:** spent (RELEASED, CANCELLED)

The colour comes from the state tone, so it is never the only signal. `LifecycleStrip` shows six cells for the round lifecycle: black for passed steps, cornflower for the current one.

## Surfaces

- Cards are 1px `rule` hairlines on white with `radius-lg`. There are no shadows, except `shadow-slip` on receipts.
- Tables are dense: uppercase 2xs heads, hairline rows, numbers right-aligned.
- Site shell: a Canvas header with counselling navigation and one black call to action ("Candidate login" or "My counselling"), and a paper footer with a quiet service-status dot.
- Candidate area: a full-width Pear band with the candidate's name, application number and tabbed sections.
- Practice season: a slim black bar across the top showing the next milestone, a countdown and "Skip ahead".

## Signature elements

- **Acknowledgement slip:** printed after every committed action (save, lock, decide). Its acknowledgement number is the request ID that E1 records in its audit trail.
- **Rank tape** (Allotment): one 7px cell per candidate in merit order. Filled means a seat was allotted, hollow means none, faint means waiting.
- **Stage hero** (Home): the season's current stage in the page's largest type, with a countdown to the next automatic step.
- **Progress tracker** (Dashboard): six cells from Registered to Report to college. Black for done, Cornflower for the current step.
- **Upgrade chain** (Simulator): bordered steps showing how a freed seat moves down the merit order.
- **Allotment letter:** a printable document; site chrome is hidden in print.

## Interaction

- Two-step confirmation for irreversible actions (lock choices, surrender seat).
- Language is counselling language: choice filling, lock, allotment, freeze, float, surrender, cutoffs. Engine names never appear in candidate flows.
- Version conflicts reload the list and say why.
- Focus is a 2px cornflower ring. Motion is limited to the receipt slip-in and skeleton shimmer, and both are disabled under `prefers-reduced-motion`.
