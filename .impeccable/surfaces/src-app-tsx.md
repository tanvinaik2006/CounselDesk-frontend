---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: []
---

# CounselDesk app shell (all routes)

Scope: whole app (public catalogue + health, student portal, admin control center). Mode: operate. Build path: code-led.
Audience: evaluators watching a demo; student and admin personas. Desktop first, daytime lab / counselling-centre light, so light ground.
Constraints: user-pinned palette Canvas #FBFBF8, Mist #DBE3E9, Cornflower #6AA6DA, Pear #E1E5AC, Black #000000. No neon, no glow.

## Direction contract

THESIS: A counselling office's carbonless triplicate form turned into a working console. Each portal is a different copy of the same form, and every committed action leaves a numbered carbon receipt. Refuses the slate-and-blue SaaS dashboard.

OWN-WORLD: Canvas ground for public pages; Pear owns the student shell (rail + page header band); Mist owns the admin shell. Black ink for text and primary buttons; Cornflower for selection, progress fill and focus, always under black text; links in derived cornflower-ink #2C6496. 1px ruled hairlines (raised from the design-annual plate grid), square-ish 6px corners, fields as ruled boxes. State as marks in fixed cells: filled = holds, hollow = pending, struck = released/cancelled (raised from the centre-rail reference setting). One workhorse sans (Public Sans), tabular numerals; mono only for IDs and serials.

STORY: Visitor sees which engines are live, browses colleges and seat pools; a student builds, saves and locks a ranked list, then reads a published result and decides; an admin advances a round, starts E2, watches rank-ordered progress, audits and reconciles, and runs E3 what-ifs.

FIRST VIEWPORT: Left rail (portal copy colour) with nav and the engine status strip (E1/E2/E3 LIVE or LOCAL FALLBACK); top band naming the copy ("Student copy", "Office copy") and academic year; main work area leads with the task data table, never a hero metric.

FORM: grounded candidate 7 of 7 (carbonless triplicate counselling challan), seed:3a0a7e83fedab4db. Palette pinned by user ("inculcate these colors too in the palette").

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"

Signature move: the carbon receipt, a numbered slip printed under each committed action (save, lock, decide, round transition) carrying the E1 request ID, time and actor.
