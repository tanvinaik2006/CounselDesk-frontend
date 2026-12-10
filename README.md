# CounselDesk — Engineering Seat Allocation Portal

CounselDesk is the public counselling website and candidate portal for undergraduate engineering admissions. Candidates fill and lock their choices. When choice filling closes, seats are allotted automatically in rank order, results are published, and each candidate accepts and freezes, floats for an upgrade, or surrenders the seat. No officer allots seats by hand.

Three backend engines do the work:

| Engine | Role in the portal | Default target |
|---|---|---|
| **E1** DBMS engine (`dbms-engine`) | Records service: candidates, colleges, seat matrix, choice lists, decisions, audit trail | `http://localhost:10000` |
| **E2** OS concurrency engine | Allotment service: works through the merit list with a worker pool and commits strictly in rank order | `https://os-engine-mini-project.onrender.com` |
| **E3** DSA allocation engine | Planning service: deterministic allotment behind the public simulator | `https://dsa-engine.onrender.com` |

Stack: React 19, TypeScript, Tailwind CSS v4, Vite, React Router.

## Run it

```bash
npm install
cp .env.example .env.local   # optional
npm run dev                  # http://localhost:5173
npm run build && npm run preview
```

If an engine base URL is left empty, calls go through the Vite dev proxy (`/proxy/e1|e2|e3`). On Vercel, `vercel.json` rewrites `/proxy/e2` and `/proxy/e3` the same way. E3 sends no CORS headers and E1 only accepts listed origins, so the proxy is what makes live calls work.

**Security:** the portal only calls public and student endpoints. `INTERNAL_API_TOKEN` and other worker secrets are never read, bundled or sent.

## What's on the site

- **Public pages:**
  - **Home:** the current stage with a countdown, the counselling calendar, live allotment progress while a round runs, key numbers and notices.
  - **Schedule, Colleges, Seat matrix** (open/total seats by category).
  - **Cutoffs:** opening and closing ranks per round.
  - **Allotment:** a live rank tape, one cell per candidate in merit order.
  - **How it works, Simulator** (E3), **FAQ** and **Service status**.
- **Candidate portal (`/candidate`):**
  - **Dashboard:** a six-step progress tracker and "what to do now".
  - **Choice filling:** reorder by dragging or arrows, versioned saves, lock. A floater's current seat is kept as their last option.
  - **Allotment & decision:** accept and freeze, accept and float, or surrender.
  - **Allotment letter:** printable.
  - **History.**

## Automatic allotment

The portal never asks anyone to press "allocate". Each round runs on its calendar:

1. **Start date:** choice filling opens.
2. **Choice-filling deadline:** saved lists lock and the round moves to allotment.
3. **Allotment:** E2 works through every candidate in rank order. Each candidate gets the first programme on their locked list that still has a seat they are eligible for.
4. **When E2 finishes:** the round is completed and published.
5. **Decision window:** candidates freeze, float or surrender. When it closes, the next round opens.

With live engines, the counselling backend drives this calendar and the portal reflects it. A browser cannot advance rounds itself without admin credentials or the worker secret.

## Standby copies and the practice season

Each engine is used live while it answers. The footer and `/status` show each one's state.

- **Fallback:** a call falls back to a local standby copy when the network fails, the call times out, the body is not JSON, the engine returns 5xx or 501, or the endpoint itself is missing (route-level 404). Render cold starts (45–60 s) are waited out for up to 65 s.
- **Practice season:** when E1 is on standby, or the practice-season switch on `/status` is on, the whole season runs in the browser (`src/fallback/season.ts`). One tab drives it.
  - **Calendar:** three rounds with 10-minute choice filling and an 8-minute decision window.
  - **Colleges and seats:** twelve real participating colleges carry illustrative seats (66 programmes, 858 seats).
  - **Candidates:** 1,500 candidates fill lists and make decisions the way real ones tend to. Sample candidates are offered on the sign-in page.
  - **Engines:** the scheduler uses the same E1 rules and the same E2 worker loop as the replicas.
- **Controls:**
  - **Skip ahead** in the black practice-season bar brings the next deadline forward.
  - **Start a new season** (on `/status`) resets everything.
  - State is stored gzipped in `localStorage`.

Sample candidate password: `demo-student-2026`.

## Layout

```
src/
  api/          transport, engine status, sessions, typed clients, errors
  fallback/     standby copies of E1, E2, E3, the automatic season, seed data
  components/   site shell, UI kit, status marks, service board
  pages/        public/, candidate/
  lib/          season stage and countdowns, candidate hook, catalogue index, formatting
```

Design notes are in [DESIGN.md](DESIGN.md); product context is in [PRODUCT.md](PRODUCT.md).
