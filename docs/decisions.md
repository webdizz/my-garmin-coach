# Decision log

Format: **Decision** / **Why** / **Status**.

## D1. Web (PWA) over native iOS for now

- **Why:** native SwiftUI needs a paid Apple developer account ($99/yr), and free sideloaded builds expire
  after 7 days. A PWA on iOS 16.4+ covers the need as a home-screen app. Data comes from Garmin, not
  the phone, so HealthKit is not required.
- **Status:** accepted. Capacitor wrap remains an option later.

## D2. Next.js (TypeScript) as the app framework

- **Why:** UI and API routes in one project, mature ecosystem, good PWA story. User asked about it
  directly and it fits.
- **Status:** accepted, pending scaffold.

## D3. Garmin Personal API over unofficial login libraries

- **Why:** official, pull-only, personal key, no username/password in the app. Covers sleep, HRV, weight,
  activities and FIT files according to the Swagger page.
- **Verified (GC-2, 2026-11-23):** auth, base URL, sleep, HRV, resting HR, VO2max, weight/BMI, HR zones,
  activities (with training effect and load), body battery, stress and FIT download all work. See
  `docs/garmin-api.md`.
- **Risk:** history is about 1 year, so sync and store locally from day one. Rate limits undocumented.
  No endpoint found for training status or training readiness. Body composition is null for manual weight entries.
- **Fallback:** `python-garminconnect` / `garth` (unofficial, login-based) if the Personal API is missing
  a needed metric.
- **Status:** accepted. **GO**, with the gaps above. Revisit the fallback only if training status becomes a
  must-have.

## D4. Agent layer: open

Candidates under evaluation:

- **Vercel AI SDK:** mature, provider-agnostic, but the user finds its API custom rather than standard.
- **`@earendil-works/pi-agent-core` + `pi-ai`:** embeddable agent runtime with tool execution and event
  streaming. Built on a unified multi-provider LLM layer. Less common in web apps; check maturity.
- **`@anthropic-ai/claude-agent-sdk`:** Anthropic's agent SDK. Tied to Claude.
- **Standard protocols** the user prefers: A2A (agent-to-agent), AG-UI (agent-to-UI event streams),
  A2UI (declarative agent-generated UI).
- **Status:** open. Decide after a small spike: one tool (`get_metrics`) wired to real data.

## D5. A2UI as candidate for rich agent UI

- **Why:** declarative JSON-schema UI from agents, no arbitrary code execution, has a React renderer.
- **Caveats:** `@a2ui/react` latest is `0.15.0`, which is pre-1.0 even though the spec page is labelled v1.0.
  Expect breaking changes. Renderer maturity must be checked.
- **Status:** candidate, deferred. Revisit once key capabilities (charts, sync, basic chat) exist.

## D6. Build key capabilities before UI design

- **Why:** user preference. Start with data sync, storage and a few metric tools; then design the UI.
- **Status:** accepted.

## D7. Single-user login before any data screen

- **Why:** the app holds health data and a Garmin personal key. Even on a private host it needs an
  authentication gate. The Garmin key stays on the server and is never sent to the browser.
- **Shape (mockup):** unlock with Face ID (passkey) as the default, password as fallback. Auto-lock after
  5 min. Banners for Garmin key expiring (≤ 14 days) and expired.
- **Status (GC-7, implemented):** passkey only (Face ID), no password. Better Auth + `@better-auth/passkey` on Drizzle. Recovery and new devices use a CLI-minted one-time enrollment link (`npm run auth:enroll`). Superseded text follows: passkey + password fallback is the proposed method, to be confirmed.

## D8. Coach threads are flexible, not tied to a plan week

- **Why:** a week key was a convenience, not a need. Threads stay free-form so the user can start one for any question.
  Older context collapses to a summary the coach carries forward. Full history is not replayed.
- **Rules:** no week key on `coach_thread`. The Weeks and This/Last week segments are date-range queries over
  message activity. The Monday summary is an optional thread the user or a job starts, not a forced rollover.
  Supersedes the earlier one-thread-per-plan-week rule (GC-32).
- **Status:** accepted.

## D9. Questions go to the current week's thread

- **Why:** a question such as "why is my HRV low?" belongs to the current context. History is fetched by tool
  when needed, so no new thread is required.
- **Status:** accepted.

## D10. Past weeks are attached explicitly, never silently

- **Why:** the user decides when older context is worth its token cost.
- **Shape:** "Attach" adds a past week to the next message only, as summary, full thread or metrics only.
  The token cost is shown before sending. A "Context" view lists exactly what is sent.
- **Status:** accepted.

## D11. Suggested plan changes need confirmation

- **Why:** the user owns the plan. A suggested change needs the user's confirmation before it is applied.
  Nothing changes silently.
- **Weather:** it no longer yields swap suggestions; it is an input to today's options (D13).
- **Today:** nothing in the app creates a suggested change, from recovery or anything else. The repository
  methods and the read-only "Suggested changes" list on Plan remain.
- **Status:** accepted.

## D12. Database: async SQLite (libsql/turso) + Drizzle + ULID

- **Async driver:** `@libsql/client` (libsql.org) instead of `better-sqlite3`. Preserves the Node.js event loop; queries run on a thread pool. Supports local mode (dev) and Turso cloud (prod/backup).
- **Why async:** better-sqlite3 blocks the event loop while queries run. For small queries (ms) it's negligible, but bulk Garmin backfill, FTS5 reindexing, and multi-year aggregations would stall requests. Async avoids that cost.
- **ORM:** Drizzle. Schema and migrations are dialect-agnostic; switching to Postgres later means changing `sqliteTable` → `pgTable` and regenerating migrations, but no code rewrites.
- **IDs:** ULID (monotonic factory) instead of UUIDs. Smaller (26 chars vs 36), sortable by creation time, native TypeScript support (`ulid` package v3+). Store as `text(26)` with `$defaultFn(() => ulid())`.
- **FTS5:** SQLite native for chat/notes search. Upgrade to `pgvector` + embeddings later if needed.
- **Status:** accepted. Implements GC-6 (DB foundation).

## D13. Plan proposes today's options from the user's own workouts

- **Shape:** rules set the intensity ceiling and the user's own workout library (built from past
  activities) supplies sessions. A static explore catalog adds one option per day, preferring a new one,
  and Rest is always offered.
- **Why:** the Personal API lists no workout library, schedule, calendar or suggestion endpoint, and picking
  is easier than typing on a phone.
- **Picks:** a decision log only. They never create or change activities and never feed the rules. The week
  strip shows real Garmin activities.
- **Weather:** an input to the options, not a forecast UI.
- **Later:** an LLM may be added, bounded by the rules. Not built.
- **Status:** accepted.

## D14. Charting library: uPlot (superseded for trends by Recharts, GC-18)

- **Why (GC-4):** the charts were trend overviews (one year of daily values), not touch-driven exploration. uPlot was
  the smallest option (about 23 KB gzipped, against about 123 KB for Recharts and about 171 KB for modular ECharts;
  local esbuild measurement, not a Next build) and draws on canvas. Its cursor is mouse-only, so tap-to-read
  values was not supported. Recharts was the fallback if tap readouts became a requirement.
- **Superseded (GC-18):** the trends screen now needs tap-to-read values, which was the trigger D14 named for
  Recharts. uPlot is removed; Recharts 3.11.3 is the library for the trends charts (`src/components/trend-chart.tsx`).
  The size estimate above no longer applies to the shipped bundle; see the measurement below.
- **Measured first-load JS of `/trends` (GC-18, `next build`, gzip):** main 197.5 KB (uPlot); current branch
  287.0 KB (Recharts). Difference about 89.5 KB gzipped. Method: sum of the gzipped client chunks the route loads
  (polyfill, root chunks, route chunk group and client references). The Turbopack build output prints no
  First Load JS column, so the figure is computed from `.next`, not copied from the table. Not measured on an iPhone.
- **Caveats (uPlot, GC-4):** last release 1.6.32 (March 2025). The API is imperative and touch zoom is a plugin.
- **Status:** superseded for trends by GC-18 (Recharts added in commit 5f72b1e; uPlot removed in commit a5f7156).
  Research: `reports/Charting library and hosting choice.md`.

## D15. Hosting: EU VPS with a public IP and HTTPS

- **Why:** a cheap EU VPS keeps the SQLite file on a persistent disk, so the daily sync cron and the local-file
  design work unchanged. It avoids depending on a home machine staying awake. Vercel cannot keep a SQLite file.
- **Shape:** public IP, HTTPS through a reverse proxy (Caddy or certbot with a systemd renewal timer), a domain
  name for the certificate and the passkey RP ID, firewall open only on 80/443 and key-only SSH, Next.js bound to
  localhost, off-box SQLite backups with a tested restore. Passkey enrolment waits until the domain is fixed.
- **Risks:** the passkey gate is the only barrier to the internet. Budget VPS providers offer weaker uptime and no
  managed backups. The provider's location, company jurisdiction and data-processing terms are unconfirmed.
- **Status:** provisional. Provider (HostHatch planned) to be confirmed. The Garmin developer agreement is still
  unread and could still rule out this hosting for health data.

## Open questions

1. Which agent layer? (D4)
2. ~~Hosting: home machine + Tailscale, or managed platform?~~ Provisionally resolved in D15: EU VPS with a public IP.
3. ~~Charting library: ECharts, Recharts or uPlot?~~ Resolved in D14: uPlot for now.
   3a. Garmin developer agreement: does it allow storing and hosting this data outside the owner's own machine? (blocks D15)
4. Is the Personal API sufficient for body composition and FIT parsing?
5. Which LLM provider(s), and what data-sharing policy is acceptable for health data?
6. ~~Login method~~ Resolved in GC-7: passkey only, CLI enrollment for recovery.
7. ~~Readiness score on Today: use Garmin's own training readiness, or compute one from HRV, sleep and RHR?~~ Resolved in GC-12: compute our own (weighted HRV, resting HR, sleep and load ratio, with every input returned). Garmin's training readiness endpoint returns 404.
8. ~~Weather source and forecast horizon for the plan~~ Resolved in GC-15: Open-Meteo daily forecast for today and tomorrow, stored in `weather_day`, fetched 1 h before each sync slot, judged against `weather.limits` (no rain, 3-28 °C). Location is a user setting on the You screen. Places are found by name through Open-Meteo geocoding (no key), with manual coordinates kept as a fallback.
9. Monday summary: generated automatically at 07:00, or on demand?
10. Per-message and per-week token budget for the coach. Is there a hard cap?
11. Chat search: SQLite full-text search, or embeddings later?
