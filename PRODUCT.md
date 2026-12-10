# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React + TypeScript + Tailwind CSS on Vite (user-specified).

## Users

- **Evaluators and faculty** reviewing a college mini-project demo: they watch both portals run end to end and judge correctness and polish.
- **Students** (demo personas) in an engineering seat-allocation (KCET-style) counselling cycle: browse colleges and seat pools, build and lock an ordered preference list, read published round results, and accept, release or request an upgrade on an allotted seat.
- **Counselling administrators** (demo personas): manage students, verification, colleges, branches, rule sets and seat pools, move rounds through their lifecycle, start, watch and cancel allocation runs, and audit and reconcile seat counts.

Primary device: desktop for every role (labs and counselling centres). Mobile must work but is secondary.

## Product Purpose

CounselDesk is the web front end (E4) for a three-engine seat allocation system: E1 (DBMS, auth, catalogue, preferences, decisions, audit), E2 (Go worker pool that runs allocation rounds concurrently in strict rank order) and E3 (deterministic allocation planner and what-if simulator). Success for the demo: every student and admin journey completes without a broken screen, whether each engine is live or replaced by the local fallback, and an evaluator can see the concurrency and allocation mechanics at work.

## Positioning

The interface makes merit-order allocation visible: rank order, quota eligibility, seat-pool vacancies and upgrade chains are shown as they are decided, not just as final outcomes. Each engine's live or fallback state is always disclosed.

## Operating Context

Demonstrated live to evaluators, often against Render free-tier services that sleep and take 30 to 60 s to wake. E3 sends no CORS headers. Synthetic seed data only (250 students, synthetic colleges, 6 branches, 30 category pools, three rounds); the 229 official Karnataka colleges are imported without branches or capacities.

## Capabilities and Constraints

- Round lifecycle: DRAFT → OPEN → LOCKED → PROCESSING → COMPLETED → PUBLISHED (plus FAILED).
- Allocation statuses: ALLOTTED, ACCEPTED, UPGRADE_REQUESTED, RELEASED, UPGRADED, CANCELLED. Result outcomes: ALLOTTED, UNALLOCATED, FAILED.
- E3 outcomes: ALLOTTED, UPGRADED, RETAINED, UNALLOCATED, SKIPPED, with stable reason codes shown to students as is.
- Never ship the internal worker token in the frontend.
- Demo / fallback mode must reproduce each engine's contract locally when the live service is unreachable.

## Brand Commitments

Name "CounselDesk" only. No logo or colours supplied. The user explicitly rejects generic AI looks: no neon colours, no glowing orbs.

## Evidence on Hand

No real student data, testimonials or metrics. All demo data is synthetic and must be labelled as such.

## Product Principles

1. Show the mechanism: rank order, eligibility and vacancy are visible, never hidden behind a final verdict.
2. Never a broken screen: every engine call has a loading, error and fallback state.
3. Honest status: always disclose whether data is live or local fallback.
4. Calm under waiting: cold starts and long rounds are explained, not spun.
