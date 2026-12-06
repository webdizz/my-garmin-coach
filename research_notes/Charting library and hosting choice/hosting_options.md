# Hosting options for a single-user Next.js PWA

Research date: 2026-12-05. Scope: (a) home machine exposed through Tailscale, (b) managed platforms.
Facts are cited to sources fetched on this date. Anything not verified is marked **[unverified]**.
No recommendation is made. Trade-offs and facts only.

## Summary table

| Concern                 | (a) Home machine + Tailscale                                                                                                                                             | (b) Managed platform                                                                                                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cost (fixed)            | Hardware once, plus power. Tailscale Personal plan is listed as free (unlimited devices, up to 6 users).                                                                 | Vercel Hobby $0, Pro $20/mo. Fly.io shared-cpu-1x 256MB $2.19/mo + volume $0.15/GB-mo. Railway Hobby $5/mo, Pro $20/mo. Render cron job from $1/mo minimum.                                                       |
| SQLite file persistence | Native local disk (APFS). Backups are your job.                                                                                                                          | Vercel functions: no persistence (only `/tmp`, up to 500 MB, ephemeral). Railway: volumes (max 500 MB Free, 5 GB Hobby, 1000 GB Pro). Fly: volumes ($0.15/GB-mo). Render: persistent disks on paid services only. |
| Scheduled daily sync    | Runs only while the machine is awake and online. Scheduler is your job (launchd/cron) **[unverified, not researched]**.                                                  | Vercel Hobby cron: once per day, per-hour precision (±59 min). Vercel Pro: per minute. Render cron cannot use a disk. Fly scheduled machines and Railway cron **[unverified]**.                                   |
| HTTPS                   | Tailscale-issued Let's Encrypt cert for `machine.tailnet.ts.net` (Serve and Funnel). Renewal details: see below.                                                         | Platform-managed TLS on the provider's domain.                                                                                                                                                                    |
| iPhone access           | Tailnet-only: device must be a tailnet member (Tailscale app on iPhone is the usual way; the Serve doc does not state this, see gaps). Public: Funnel, no client needed. | Any browser, public URL.                                                                                                                                                                                          |
| Passkeys (WebAuthn)     | Works with the exact `*.ts.net` hostname as RP ID (see Passkeys section). Hostname must stay stable.                                                                     | Works with the platform domain or a custom domain. Custom domain needed for a stable RP ID.                                                                                                                       |
| Uptime                  | Bound by home power, ISP, sleep settings, and hardware. No SLA.                                                                                                          | Provider SLA-free on hobby/free tiers; cold starts and sleeping on some tiers **[unverified per platform]**.                                                                                                      |
| Public exposure         | None with Serve (tailnet only). Public endpoint if Funnel is enabled.                                                                                                    | Public HTTPS endpoint by default.                                                                                                                                                                                 |
| Operational effort      | OS updates, sleep config, backups, cert renewal checks, Mac/mini uptime, ISP changes.                                                                                    | Deploys, env vars, volume backups, plan limits, billing.                                                                                                                                                          |

## 1. Home machine + Tailscale

### 1.1 Tailscale Serve (tailnet-only)

- Serve is for tailnet members. Public access is directed to Funnel. Access control rules also apply to Serve. Source: [Tailscale Serve KB](https://tailscale.com/kb/1312/serve) (fetched 2026-12-05).
- Serve requires HTTPS certificates enabled on the tailnet. The CLI prompts to enable them. Same source.
- Names are of the form `device-name.tailnet-name.ts.net`. Same source.
- Port support: the page shows proxying a local port (example 3000) and does not list a supported port range. Same source.
- A single port cannot be used for Serve and Funnel at the same time. Same source.
- Whether the accessing device must run the Tailscale app: **not stated on the Serve page**. Inference: a tailnet-only URL is reachable only by tailnet nodes, so the iPhone must be a tailnet node (Tailscale iOS app). **[unverified against a Tailscale source]**.

### 1.2 Tailscale Funnel (public)

- Funnel exposes a local service to the public internet. Source: [Funnel KB](https://tailscale.com/kb/1223/funnel) and [Funnel docs](https://tailscale.com/docs/features/tailscale-funnel) (last validated Jan 20, 2026, per the docs page).
- Allowed ports: 443, 8443, 10000 only. Both sources.
- Requirements: Tailscale v1.38.3 or later; MagicDNS; HTTPS certificates; an ACL `nodeAttrs` entry with `funnel`. By default, `autogroup:member` may use Funnel. Owners/admins can restrict it. KB source.
- Status: "Tailscale Funnel is currently in beta" (docs page). Disabled by default.
- Bandwidth: "subject to non-configurable bandwidth limits". No figures published on the page.
- Plan availability: docs page says "available for all plans". The pricing page text did not confirm the Personal plan row (see 1.5). **Conflict/uncertainty: treat Funnel on the free Personal plan as likely but unconfirmed.**
- macOS: the docs page says Funnel on macOS needs an open-source variant of the app, and also says Funnel works only if Tailscale was installed from the App Store or as a Standalone system extension. The page does not reconcile these two statements. Check on the actual machine.
- iOS: no iOS statement on the Funnel page. Funnel works only on platforms that can run the Tailscale CLI (the server host, not the iPhone). Inference: the iPhone needs no client for public Funnel access.
- Open WebUI guide (secondary source) warns that Funnel exposes the service to the whole internet and recommends enabling app authentication first: [Open WebUI Tailscale HTTPS guide](https://docs.openwebui.com/reference/https/tailscale).

### 1.3 HTTPS certificates and MagicDNS

- Certificates come from Let's Encrypt via `tailscale cert`; DNS-01 challenge with a TXT record; keys stay on the machine. Source: [Enabling HTTPS KB](https://tailscale.com/kb/1153/enabling-https) (fetched 2026-12-05).
- MagicDNS must be enabled. HTTPS Certificates must be enabled in the DNS admin page. Same source.
- Certificate Transparency: the FQDN of each device that gets a cert is published in the public CT ledger. "Do not enable the HTTPS feature if any of your machine names contain sensitive information." Same source.
- Certificates expire after 90 days. With `tailscale cert`, you renew them yourself; integrations such as Caddy renew automatically. Same source. **Whether Tailscale Serve/Funnel renew automatically was not stated on the fetched page [unverified].**
- Rate limits: repeated requests can force a wait of about 34 hours. Same source.
- No bare hostnames over HTTPS: `https://machine-name` does not work; use the full `*.ts.net` name. Same source.
- Disabling HTTPS breaks existing HTTPS links, and certs are not revoked. Same source.

### 1.4 Passkeys (WebAuthn) on a `*.ts.net` origin

- RP ID rules (from [web.dev RP ID guide](https://web.dev/articles/webauthn-rp-id), fetched 2026-12-05, quoting the spec-derived rule):
  - RP ID "can be the exact current hostname or a broader parent domain, provided it is an eTLD+1 or higher."
  - "You cannot use IP addresses and Public Suffixes (eTLDs) as an RP ID."
  - Ports are excluded from the RP ID.
  - `http://localhost` is an exception to the HTTPS requirement; `localhost` is a valid RP ID.
  - "To use a credential, the origin of the authentication request must match that RP ID."
- Consequence for a tailnet origin such as `https://<machine>.<tailnet>.ts.net`:
  - The exact hostname is a valid RP ID. The origin matches it. This is allowed by the rules above.
  - A broader RP ID (for example the tailnet domain itself) is allowed only if `ts.net` is not a public suffix. **Not verified**: I could not confirm whether `ts.net` is on the Public Suffix List. The search and PSL lookup did not return a Tailscale entry.
  - Passkeys are bound to the RP ID. Changing the machine name, tailnet name, or moving to another hostname will not match existing passkeys (inference from "origin must match RP ID"). Enroll passkeys on the final hostname.
  - Funnel vs Serve: the same hostname is used either way, so enrolling on a tailnet hostname and later switching to a public Funnel URL does not change the RP ID; both would be the `ts.net` hostname [inference].
  - Tailscale's own [passkey docs](https://tailscale.com/docs/integrations/identity/passkeys) cover Tailscale login, not app RP IDs. No Tailscale source confirmed how `ts.net` hosts behave as RP IDs. **Mark: not verified by a Tailscale source.**
- Passkeys on iPhone (Safari, iCloud Keychain) and their behaviour on a tailnet hostname: **not researched**.

### 1.5 Tailscale plans and prices

- Source: [Tailscale pricing](https://tailscale.com/pricing), fetched 2026-12-05; page shows only "© 2026 Tailscale Inc." (no last-updated date).
- Personal (free): unlimited user devices; up to 6 users. Funnel shown as a feature in the comparison table, but the availability marks did not come through in the fetched text. Serve not mentioned.
- Standard: $8 per user per month. Premium: $18 per user per month. Enterprise: custom.

### 1.6 Service worker

- Service workers require a secure context. Tailscale HTTPS certs give a valid `https://` origin, so the usual PWA install and service-worker path applies. **Inference only; no Tailscale or MDN source fetched on this point [unverified].**

### 1.7 Home machine: uptime and sleep

- Sleep: a Mac mini that sleeps stops serving, so tailnet access and the daily sync both fail. Commonly cited fixes: System Settings → Energy → "Prevent automatic sleeping when the display is off" and "Wake for network access"; `sudo pmset -c sleep 0` on AC power. Diagnose with `pmset -g assertions`. Some users report hibernation (safe sleep) despite pmset changes. Sources (community, not vendor): [HomeTechOps guide](https://hometechops.com/mac/mac-mini-keeps-going-to-sleep); [MacRumors thread](https://forums.macrumors.com/threads/important-why-wont-my-mac-mini-stay-on-24-7.2423074); [Apple Discussions](https://discussions.apple.com/thread/250821644). Apple's own sleep support page could not be confirmed as current.
- Power outage, ISP outage, and hardware failure: **no data gathered**. No UPS, ISP, or uptime figures were researched.
- Backups: Time Machine or equivalent for the SQLite file **[unverified, not researched]**.

## 2. Managed platforms

### 2.1 Vercel

- Pricing: [Vercel pricing](https://vercel.com/pricing), fetched 2026-12-05. Hobby $0/mo. Pro $20/mo per developer seat, with a $20 included credit across resources. Hobby is "limited to the usage caps". Whether Hobby is non-commercial only was **not shown** on the page [unverified].
- Limits: [Vercel limits](https://vercel.com/docs/limits) (last_updated 2026-09-16). Hobby vs Pro: proxied request timeout 120 s both; disk size 64 GB listed in the table (meaning not described on the page [unverified as persistent storage]); runtime logs stored 1 h (Hobby), 1 day (Pro); Build step 45 min.
- Function duration: [Vercel Functions limits](https://vercel.com/docs/functions/limitations) (last_updated 2026-08-24). Hobby 300 s default and max. Pro 300 s default, 800 s max, 1800 s extended max in beta. Memory: Hobby 2 GB / 1 vCPU; Pro/Enterprise up to 4 GB / 2 vCPU. Concurrency scales automatically.
- Filesystem: [Vercel runtimes](https://vercel.com/docs/functions/runtimes) via search summary: functions get a read-only filesystem with writable `/tmp` up to 500 MB; `/tmp` does not persist across invocations and is not shared between instances. Writes outside `/tmp` fail (EROFS). **So a SQLite file cannot persist inside a function.** (Source confirmed through search summary and a community thread; the runtimes page was not fetched in full.)
- Persistent storage: the limits page mentions "Drive filesystem" rate limits (Hobby 10 reads/min, Pro 30 reads/min) and "Sandbox" limits. What "Drives" are and whether they are a persistent disk was **not verified**. Treat as a lead to check, not a fact.
- Cron: [Vercel cron usage](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing) (last_updated 2026-07-15). Cron jobs are a legacy feature, to be migrated to "Schedules". Hobby: once per day, per-hour precision (±59 min), and "Vercel cannot assure a timely cron job invocation". Pro: once per minute, per-minute precision. 100 cron jobs per project on all plans. Cron jobs invoke functions, so function limits apply. A daily sync that runs under 300 s fits Hobby limits in principle; a long sync may not (inference).
- Scheduled cron on Vercel invokes an HTTP route. The job cannot write to a local DB file on Vercel. So any SQLite-based design on Vercel implies an external DB, not the local file in the spec. **Constraint for the owner's requirement.**
- Git-linked Hobby teams: Hobby cannot connect to Git organizations (limits page). Relevant if the repo is under an org.

### 2.2 Fly.io

- Pricing: [Fly.io pricing](https://docs.fly.io/about/pricing) (redirect from fly.io; page shows no date). shared-cpu-1x 256 MB: $2.19/mo, billed by the second while running. Volume (persistent disk): $0.15/GB-mo, billed while provisioned, including when detached or attached to a stopped machine. Dedicated IPv4: $2/mo (optional; shared IPv4 and IPv6 are free). Free plan: $1 credit without a card; $5/mo usage once a card is added. Every plan: first 10 GB snapshot storage/mo and first 10 single-hostname SSL certs.
- Persistence: volumes are persistent and attach to a Machine. Volumes are tied to a single machine/region (general Fly knowledge; **[unverified in this session]**).
- Scheduled work: Fly "scheduled machines" docs were not retrieved (redirect not followed). **[unverified]**.
- Public HTTPS by default on `*.fly.dev`.

### 2.3 Railway

- Pricing: [Railway pricing](https://railway.com/pricing), fetched 2026-12-05. Free: $0/mo, $5/mo usage credit, volume max 500 MB. Hobby: $5/mo, $5/mo credit, volume max 5 GB. Pro: $20/mo, $20/mo credit, volume max 1000 GB. Usage rates same across plans: volumes about $0.15/GB-mo; memory about $10/GB-mo; CPU about $20/vCPU-mo (per-second rates on the page).
- Cron/scheduled jobs: **not mentioned on the pricing page** [unverified; check Railway docs].
- Persistence: volumes supported on all plans. Free plan max 500 MB is small for a growing SQLite file.

### 2.4 Render

- Persistent disks: [Render disks docs](https://render.com/docs/disks), fetched 2026-12-05. Disks attach only to paid web services, private services, and background workers. Cron job services cannot have a disk. Services with a disk cannot scale beyond one instance. Disk price per GB-mo: **not on the fetched page [unverified]**. Free tier disk support is implied unsupported ("paid" qualifier) but not stated.
- Cron: [Render cron docs](https://render.com/docs/cronjobs), fetched 2026-12-05. Billed per second of active run time, with a minimum of $1/mo per cron job service. Cron jobs "can't provision or access a persistent disk". So a Render design would have the web service own the SQLite disk and a cron job call it over HTTP (inference, not stated on the page).
- Free web services spin down when idle: **not verified on fetched pages [unverified]**.

### 2.5 Other platforms (not researched)

Requested as "similar": not fetched in this session. No figures given for them.

## 3. Garmin Connect Developer Program: hosting and storage terms

- Program page [developer.garmin.com/gc-developer-program](https://developer.garmin.com/gc-developer-program/): fetched content was empty. **Not verified.**
- Health API page: returned HTTP 404 on fetch. **Not verified.**
- Agreement template: [Garmin Connect Developer Program Agreement PDF](https://developerportal.garmin.com/sites/default/files/Garmin%20Connect%20Developer%20Program%20Agreement.pdf). Fetched as binary; text was compressed and not readable with the tools available. Only metadata was read: title "GARMIN CONNECT DEVELEOPER PROGRAM TEMPLATE AGREEMENT", 14 pages, file dates 2023-10-04. **No clause on data location, hosting, retention, or rate limits could be read.** To verify: run `pdftotext -layout` locally on the PDF (pdftotext was not installed in this session) and search for "Licensee Data", "Process", "store", "locat", "Personal".
- Search summary (secondary sources, [Garmin agreement copy on www8.garmin.com](https://www8.garmin.com/en-US/GARMINCONNECTDEVELOPERPROGRAMAGREEMENT/GARMINCONNECTDEVELOPERPROGRAMAGREEMENT_EN.pdf)): definitions of "Licensee Data" and "Processing" include storage. One version limits use of API data to "internal business purposes" needed to display it in the application. Two copies of the agreement differ in wording; which is current is not established.
- [Notebookcheck report](https://notebookcheck.net/Garmin-cuts-data-access-Developers-begin-shutting-down-smartwatch-apps.1424010.0.html) (secondary, not verified against the agreement): reports revised terms that prohibit forwarding Garmin Connect API data through the developer's own interfaces. **If accurate, this matters for an app that shows data to the owner through its own UI; the owner should read the current agreement.** Not verified.
- No hosting-location, data-residency, or host-country clause was found. Absence is **not** evidence that none exists.
- Rate limits and personal-key scope: not verified in this session.

## 4. Security exposure

| Option                      | Exposure                                                                                                                                                                                                                                                                      |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home + Serve (tailnet-only) | No public listener from Tailscale Serve. Reachable only by tailnet members, subject to Tailscale ACLs. Attack surface: the tailnet identity, the devices on it, and the home machine itself (OS patching, local accounts). Home IP is not exposed through Serve.              |
| Home + Funnel (public)      | Public HTTPS endpoint reachable from the internet. Only the app's own auth (passkey gate) stands between it and the internet. Funnel is beta. Machine names are published via certificate transparency.                                                                       |
| Managed platform            | Public HTTPS endpoint by default. App auth is the only gate unless the platform offers an access layer (not researched). Secrets live in the provider's environment-variable store. Provider compromise or account takeover is a risk; the data copy lives with the provider. |
| All options                 | The Garmin personal key and LLM API key must be kept out of the repo (see AGENTS.md rules). Health data in a managed platform's database is third-party hosted.                                                                                                               |

## 5. Data persistence for the SQLite file: summary

- Home: local disk, under your control. Backup strategy is yours.
- Vercel: no persistent local file. External DB required [per constraints above].
- Railway: volume, max 500 MB Free, 5 GB Hobby, 1000 GB Pro.
- Fly.io: volume at $0.15/GB-mo, one machine per volume (general knowledge, [unverified here]).
- Render: persistent disk on paid web service only; no multi-instance; cron cannot use the disk.

## 6. Gaps and items to verify

1. Whether Funnel is included on Tailscale's free Personal plan (pricing table marks not readable).
2. Whether `ts.net` is on the Public Suffix List (affects broader RP IDs only).
3. Whether a tailnet-only iPhone must run the Tailscale app: not stated on the Serve page.
4. Service worker and iOS Safari passkey behaviour on a `*.ts.net` origin: not tested.
5. Garmin agreement clauses on storage, hosting, retention, internal-use limits, and rate limits: not readable. Run `pdftotext` locally on the agreement PDF; check the Notebookcheck report against the current text.
6. Garmin program and health API pages: empty / 404 on fetch.
7. Fly.io scheduled machines and volume details: docs redirect not followed.
8. Railway cron support: not on the pricing page.
9. Render disk price and free-web-service spin-down behaviour: not on fetched pages.
10. Vercel "Drives": unknown whether persistent; not verified.
11. Vercel Hobby commercial-use terms: not on the pricing page.
12. Home uptime (power, ISP, UPS), backup tooling, launchd scheduling: not researched.
13. Anthropic LLM API cost and rate limits: not researched; they apply equally to every option.
14. Other platforms named (Render-like alternatives beyond the four above): not researched.

## Sources (fetched 2026-12-05 unless noted)

- Tailscale Serve: https://tailscale.com/kb/1312/serve
- Tailscale Funnel KB: https://tailscale.com/kb/1223/funnel
- Tailscale Funnel docs: https://tailscale.com/docs/features/tailscale-funnel
- Tailscale HTTPS certificates: https://tailscale.com/kb/1153/enabling-https
- Tailscale pricing: https://tailscale.com/pricing
- Tailscale passkeys docs: https://tailscale.com/docs/integrations/identity/passkeys
- WebAuthn spec (not readable at the relevant section): https://www.w3.org/TR/webauthn-3/
- web.dev RP ID guide: https://web.dev/articles/webauthn-rp-id
- Open WebUI Tailscale guide (secondary): https://docs.openwebui.com/reference/https/tailscale
- Vercel pricing: https://vercel.com/pricing
- Vercel limits (last_updated 2026-09-16): https://vercel.com/docs/limits
- Vercel Functions limits (last_updated 2026-08-24): https://vercel.com/docs/functions/limitations
- Vercel cron usage (last_updated 2026-07-15): https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing
- Fly.io pricing: https://docs.fly.io/about/pricing
- Railway pricing: https://railway.com/pricing
- Render disks: https://render.com/docs/disks
- Render cron jobs: https://render.com/docs/cronjobs
- Garmin agreement PDF: https://developerportal.garmin.com/sites/default/files/Garmin%20Connect%20Developer%20Program%20Agreement.pdf
- Garmin agreement copy (search result): https://www8.garmin.com/en-US/GARMINCONNECTDEVELOPERPROGRAMAGREEMENT/GARMINCONNECTDEVELOPERPROGRAMAGREEMENT_EN.pdf
- Notebookcheck (secondary): https://notebookcheck.net/Garmin-cuts-data-access-Developers-begin-shutting-down-smartwatch-apps.1424010.0.html
- Mac sleep guides (community): https://hometechops.com/mac/mac-mini-keeps-going-to-sleep ; https://forums.macrumors.com/threads/important-why-wont-my-mac-mini-stay-on-24-7.2423074
