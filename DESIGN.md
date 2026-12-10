# DESIGN.md — CounselDesk

Direction: **Triplicate form.** CounselDesk is designed like a carbonless counselling challan. Each audience gets its own copy in its own paper colour, and every committed action prints a receipt. Mode: Operate, desktop first.

## Palette (pinned by the product owner)

| Token | Hex | Role |
|---|---|---|
| `canvas` | `#FBFBF8` | Page ground, public copy |
| `mist` | `#DBE3E9` | Office copy (admin shell) |
| `pear` | `#E1E5AC` | Student copy (student shell) |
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
- Portal shell: a coloured rail (Pear or Mist) holding nav, engine strip, demo switch and account, plus a thin tinted band with the year and session route. The content column scrolls on its own.
- The demo banner is a black bar across the top whenever demo mode is on.

## Signature elements

- **Carbon receipt:** printed after every committed action (save, lock, decide, transition). It carries the E1 request ID as its serial number, a timestamp, and whether a live engine or a local replica served it.
- **Commit tape** (Orchestration): one cell per E2 commit, in commit order, filled by outcome.
- **Upgrade chain** (Simulator): bordered steps showing how a freed seat moves down merit order.

## Interaction

- Two-step confirmation for irreversible actions (lock list, release seat).
- Version conflicts reload the list and say why.
- Focus is a 2px cornflower ring. Motion is limited to the receipt slip-in and skeleton shimmer, and both are disabled under `prefers-reduced-motion`.
