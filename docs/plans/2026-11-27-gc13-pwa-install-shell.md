# GC-13 rescoped: PWA install shell

## Why this plan exists

GC-13 ("App shell: PWA, bottom tab nav, offline state") was assumed implemented. It is not —
one of its seven items is. Audit against the working tree:

| GC-13 item                                   | State                          | Evidence                                                                                                                                                                                                                                     |
| -------------------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bottom tab nav (Today/Plan/Trends/Coach/You) | **done**                       | `src/components/tab-nav.tsx`, mounted in `src/app/layout.tsx`. 4 of 5 enabled; Coach disabled because `/coach` does not exist (GC-21/GC-32)                                                                                                  |
| Web manifest                                 | missing                        | no `src/app/manifest.ts`, no `public/manifest.json`                                                                                                                                                                                          |
| Icons                                        | missing                        | only `src/app/favicon.ico` plus five **unused** Next scaffold SVGs in `public/` (0 references in `src/` or `docs/`)                                                                                                                          |
| Installable on iPhone                        | missing                        | no `appleWebApp` viewport export in `layout.tsx`, no manifest                                                                                                                                                                                |
| Safe-area handling                           | **half done, silently broken** | CSS is already correct — `Screen` uses `pt-[max(1.75rem,env(safe-area-inset-top))]`, `TabNav` uses `pb-[max(0.5rem,env(safe-area-inset-bottom))]` — but nothing sets `viewport-fit=cover`, so both `env()` values resolve to **0** on iPhone |
| Offline read of last synced data             | missing                        | no service worker; `experimental.useOffline` not enabled                                                                                                                                                                                     |
| Skeleton / empty / error states              | missing                        | zero `loading.tsx`, `error.tsx`, `not-found.tsx` under `src/app`; no skeleton or empty-state component in `src/components/`                                                                                                                  |

### Blocker nobody had noted

`src/proxy.ts` matcher is `['/((?!_next/static|_next/image|favicon.ico).*)']` and
`src/auth/gate.ts` `isPublicPath` allows only `/login`, `/enroll`, `/api/auth/`.
So `/manifest.webmanifest` and every icon PNG are **gated**: an anonymous browser fetch gets a
307 to `/login`. The app can never install, even once the manifest exists. This must be fixed in
the same change.

### Decisions taken with the user

1. **Split.** Shell work now; offline + loading states later.
2. **Offline deferred.** Every screen currently renders static mock data from `src/mock/screens.ts`
   with no async boundary — there is nothing to cache, retry, or show a skeleton for. Offline and
   skeleton/empty/error states only become meaningful after GC-29 (tables/repos) and GC-14/GC-16
   (real data screens). Note also that `experimental.useOffline` alone would _not_ satisfy the
   ticket: it retries failed requests, it does not serve cached data offline.
3. **Icons generated locally**, committed as PNGs, no new dependency.

## Board bookkeeping

Keep the `GC-n` convention instead of inventing `GC-13a/b`:

- **GC-13** — retitle to `PWA install shell: manifest, icons, viewport-fit, proxy allowlist` and
  replace the body with the scope below. Stays `todo`, priority medium.
- **New GC-37** — `Offline cache + skeleton/empty/error states`, created in `backlog`, with
  `link --after GC-29 GC-37` and a note explaining it was split out of GC-13 and why (mock-only
  screens; `useOffline` retries but does not cache; service-worker choice still open).
- Add a note to GC-13 recording the audit table above and the proxy blocker.

## Scope of GC-13 (this change)

### 1. Icons — generated once, committed

- New `src/app/icon.svg`: mark drawn in the existing palette (accent `#c4f24a` on `#0a0d10`,
  from `src/app/design-tokens.css`).
- New `scripts/generate-icons.mjs`: SVG → PNG. Uses `rsvg-convert` when on `PATH`, else falls back
  to `sharp` (already resolvable through Next.js), else exits with a clear message. Emits into
  `public/`:
  - `icon-192x192.png`, `icon-512x512.png`
  - `apple-touch-icon.png` (180×180)
  - `maskable-icon-512x512.png` (512 with ~20% safe-zone padding, Android maskable)
- **The PNGs are committed.** The script is a manual regeneration tool, never part of `build` or
  `verify` — `sharp` is a transitive dependency, not declared in `package.json`, and `rsvg-convert`
  is a system binary. Neither may become a CI requirement.
- Delete the five unused scaffold SVGs from `public/` (verified 0 references).

### 2. Manifest

New `src/app/manifest.ts` exporting `MetadataRoute.Manifest`:

- `name: 'Garmin Coach'`, `short_name: 'Coach'`, description matching the existing
  `metadata.description` in `layout.tsx`
- `start_url: '/'`, `scope: '/'`, `display: 'standalone'`, `orientation: 'portrait'`
- `background_color: '#0a0d10'` (`--color-bg`), `theme_color: '#0c1014'` (`--color-nav-bg`)
- `icons`: the four generated PNGs, with `purpose: 'maskable'` on the maskable one

Pure function, no request-time APIs, so it stays statically cached under the existing
`cacheComponents: true`.

### 3. Viewport and iOS meta — the actual safe-area fix

Add to `src/app/layout.tsx`:

```ts
export const viewport: Viewport = {
  viewportFit: 'cover',
  themeColor: '#0a0d10',
  appleWebApp: { capable: true, title: 'Coach', statusBarStyle: 'black-translucent' },
};
```

`viewportFit: 'cover'` is the single line that makes the already-written safe-area CSS work.
Confirmed against this Next version: `node_modules/next/dist/esm/lib/metadata/metadata-elements.js`
line 34 emits `viewport-fit=cover`; `extra-types.d.ts` defines both `viewportFit` and `AppleWebApp`.

Zoom is deliberately **left enabled** (no `userScalable: false`, no `maximumScale: 1`) — disabling
it is an accessibility regression and the 430px layout does not need it.

### 4. Proxy allowlist

- `src/proxy.ts` `config.matcher`: extend the negative lookahead with the exact asset names —
  `manifest.webmanifest`, `icon-192x192.png`, `icon-512x512.png`, `maskable-icon-512x512.png`,
  `apple-touch-icon.png`. The matcher must stay a static
  literal; Next does not allow a computed one.
- `src/auth/gate.ts`: add the same paths to `PUBLIC_EXACT` via one exported constant, so the gate
  is still correct if the matcher is ever widened.

### 5. Tests

- `src/app/__tests__/manifest.test.ts` — `display: 'standalone'`, `start_url`, `scope`, colours
  match the design tokens, and **every `icons[].src` exists on disk in `public/`** with a size
  matching its filename. This is the test that catches "manifest points at an icon nobody generated".
- `src/app/__tests__/layout-viewport.test.ts` — `viewportFit === 'cover'`, `appleWebApp.capable`,
  `statusBarStyle`.
- `src/auth/__tests__/gate.test.ts` — extend the existing `it.each` public list with the new paths;
  keep them out of the gated list.
- `src/auth/__tests__/proxy.test.ts` — anonymous `/manifest.webmanifest` and `/icon-192x192.png`
  return 200; plus an **invariant test** importing `config` from `@/proxy` and asserting every path
  in the gate's static allowlist is excluded by the matcher regex. That invariant is what stops the
  two lists drifting apart and silently breaking install again.

### 6. Docs

- `docs/changes.md`: GC-13 entry — what landed, the `viewport-fit` gotcha (safe-area CSS existed but
  was inert), the proxy blocker, and why offline/loading states moved to GC-37.
- `docs/architecture.md`: update the PWA line to reflect that the install shell now exists.
- `AGENTS.md` "Current state" line: add GC-13.

## Out of scope (moved to GC-37)

Service worker / offline cache, `experimental.useOffline`, skeleton and empty and error states,
`loading.tsx` / `error.tsx` / `not-found.tsx`, and the Coach tab (GC-21/GC-32).

## Verification

1. `npm run verify` in full — format:check, lint, typecheck, test:ci, knip, arch, db:check, secrets,
   mutation. Report the result. Note: Stryker's `mutate` list is explicit and contains no app-shell
   files, so the 79% break threshold is unaffected; the global coverage floor (67/63/72/68) is met by
   the new tests above.
2. `npm run build && npm start`, then confirm anonymously (no session cookie):
   - `GET /manifest.webmanifest` → 200, valid JSON, icons resolve
   - `GET /icon-192x192.png`, `/icon-512x512.png`, `/apple-touch-icon.png` → 200
   - rendered HTML contains `viewport-fit=cover` and `mobile-web-app-capable`
   - Chrome DevTools → Application → Manifest shows no install-blocking warnings

### What cannot be verified yet, stated plainly

**"Installable on iPhone" cannot be proven end-to-end.** Add to Home Screen requires HTTPS, and
hosting/TLS is GC-27 (backlog). This change delivers everything install needs except the origin;
final confirmation happens after GC-27, on a real iPhone.

Second honest caveat: Next 16 emits the **standard** `mobile-web-app-capable` meta, not the
apple-prefixed one (verified — the string `apple-mobile-web-app-capable` does not appear anywhere
in `node_modules/next/dist/`). Current iOS understands the standard name, and older iOS falls back to
the manifest's `display: standalone`. If install misbehaves on the owner's iPhone, the fix is a
manually injected `apple-mobile-web-app-capable` meta — noted in `docs/changes.md` rather than
pre-emptively added.

## Files

- New: `src/app/manifest.ts`, `src/app/icon.svg`, `scripts/generate-icons.mjs`,
  `public/icon-192x192.png`, `public/icon-512x512.png`, `public/maskable-icon-512x512.png`,
  `public/apple-touch-icon.png`, `src/app/__tests__/manifest.test.ts`,
  `src/app/__tests__/layout-viewport.test.ts`
- Changed: `src/app/layout.tsx`, `src/proxy.ts`, `src/auth/gate.ts`,
  `src/auth/__tests__/gate.test.ts`, `src/auth/__tests__/proxy.test.ts`, `docs/changes.md`,
  `docs/architecture.md`, `AGENTS.md`
- Deleted: `public/file.svg`, `public/globe.svg`, `public/next.svg`, `public/vercel.svg`,
  `public/window.svg`

## Risks

- **Icon tooling is machine-local.** Mitigated by committing the PNGs and keeping the script out of
  `build`/`verify`.
- **Matcher and gate allowlists can drift.** Mitigated by the invariant test in `proxy.test.ts`.
- **`cacheComponents: true` interactions.** `manifest.ts` must stay free of request-time APIs or the
  build fails; it returns a literal object.
- **Scope creep back into offline.** The tab nav and screens are mock; resisting the urge to add a
  service worker now is the point of the split.
