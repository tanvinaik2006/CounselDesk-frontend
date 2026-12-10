# CounselDesk — Engineering Seat Allocation Portal

The frontend for the CounselDesk counselling system. It runs on three engines:

| Engine | What it owns | Default target |
|---|---|---|
| **E1** DBMS engine (`dbms-engine`) | Accounts, catalogue, preference lists, rounds, decisions, audit | `http://localhost:10000` |
| **E2** OS concurrency engine | Round orchestration: bounded queue, worker pool, commits in rank order | `https://os-engine-mini-project.onrender.com` |
| **E3** DSA allocation engine | Deterministic allocation planner and what-if simulation | `https://dsa-engine.onrender.com` |

Stack: React 19, TypeScript, Tailwind CSS v4, Vite, React Router.

## Run it

```bash
npm install
cp .env.example .env.local   # optional
npm run dev                  # http://localhost:5173
npm run build && npm run preview
```

If an engine base URL is left empty, calls go through the Vite dev proxy (`/proxy/e1|e2|e3`). E3 sends no CORS headers, and E1 only allows listed origins, so the proxy is what makes live calls work in development. For a production build, either serve the app behind an equivalent reverse proxy or set `VITE_E*_BASE_URL` to origins that allow the app.

**Security:** the app only calls public, student and admin endpoints. `INTERNAL_API_TOKEN` and other worker secrets are never read, bundled or sent. Anything prefixed `VITE_` ends up in the browser, so never put a secret in one.

## Live first, local fallback

Each engine is used live while it answers. The header shows its state as **Live**, **Waking…** or **Local fallback**.

- Render free instances can take 45–60 s to cold-start. A health probe waits up to 65 s and shows a counter on the overview.
- A call falls back to a local replica when the network fails, the call times out, the body is not JSON, or the engine returns 5xx or 501. It also falls back on a route-level 404 (endpoint missing). A domain 404 such as "student not found" is shown as a normal error.
- If a whole engine is down it is marked fallback and re-probed every 45 s. If only one endpoint fails, only that endpoint goes local.
- **Demo mode** (switch on the overview, the login pages and the portal rail) sends every engine local.

The replicas follow each engine's contract and keep realistic state in `localStorage`:

- **E1:** seed matching `seed-counselling`. It has the 229 official colleges and 2 synthetic colleges × 3 branches × 5 categories × 5 seats. Rounds move DRAFT → OPEN → LOCKED → PROCESSING → COMPLETED → PUBLISHED. Lists use versions and locking. Every decision is audited. Calendar windows are not enforced locally (status rules are), so a full demo runs in minutes.
- **E2:** processes PROCESSING students in rank order against the local E1. It enforces the same busy, ordering and done rules as the real engine, and supports cancel and resume. If E1 is live, E2 runs E2's synthetic fake workload instead, because the real link needs the worker secret.
- **E3:** a TypeScript port of the planner covering validation, merit order (rank, then older first), roster eligibility, first-fit by preference and single-pass upgrades.

To reset the local data, clear the site's `localStorage`.

### Demo accounts (local E1 only)

| Portal | Sign-in | Password |
|---|---|---|
| Counselling office | `demo.admin@counseldesk.example.test` | `demo-admin-2026` |
| Student | any persona on the student sign-in page (e.g. Aarav Sharma, rank 1) | `demo-student-2026` |

These accounts exist only in the local replica. On a live E1, use accounts created by its seed script.

## A three-minute demo

1. Turn on **Demo mode**. Sign in to the **Counselling office** and open Round 1 under **Rounds**.
2. In another tab, sign in as a student. Rank some programmes, save, then lock the list.
3. Back in the office, click **Add synthetic lists** so the round has a realistic field. Move the round to LOCKED and then PROCESSING.
4. Go to **Orchestration** and start round 1. Watch the commit tape fill in rank order. When it is COMPLETED, publish the round.
5. As the student, open the result and accept, release or request an upgrade. Each action prints a receipt carrying the E1 request ID.
6. Check **Audit log** and **Reconciliation** for the trail. Then use **Simulator** to replay the E3 fixtures, including the upgrade-chain scenario.

## Layout

```
src/
  api/          transport, engine status, sessions, typed clients, errors
  fallback/     local replicas of E1, E2, E3 (+ seed data)
  components/   UI kit, status marks, engine board, layouts
  pages/        public/, student/, admin/, Login
  lib/          formatting, async hook, catalogue index, E3 context builder
```

Design notes are in [DESIGN.md](DESIGN.md); product context is in [PRODUCT.md](PRODUCT.md).
