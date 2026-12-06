# Charting performance and bundle size: ECharts, Recharts, uPlot (as of 2026-12-05)

Scope: one time series of ~365 daily HRV points on a 430px-wide phone viewport, in a Next.js App Router (React 19, TypeScript) PWA. Touch interaction is out of scope.

Method notes:

- npm registry data was read with `npm view` on 2026-12-05.
- Bundle sizes were measured locally: each library was installed into a scratch directory (echarts 6.1.0, echarts-for-react 3.1.0, recharts 3.11.3, uplot 1.6.32, react 19.3.1) and a minimal line-chart entry was bundled with esbuild 0.25.12 (`--minify`, ESM, browser platform, react and react-dom external). Sizes are gzip -9 and brotli q11. This is not a Next/SWC/Turbopack build, so expect a few percent of difference in the real app.
- Bundlephobia returned HTTP 429 on all four lookups, so it is not used. Its figures are unverified in this run.
- Repo metadata came from the GitHub API through `gh`. Benchmark numbers come from the libraries' own READMEs or from competitor-run benchmarks, and each is labelled as such.

## Key Question 1: Current versions and bundle size

### Takeaway

uPlot is by far the smallest (about 23 KB gzip for a line chart). Recharts is about 123 KB gzip, and ECharts is about 170 KB gzip with the modular tree-shaken build and about 379 KB gzip for the full build. The echarts-for-react wrapper adds about 3 KB gzip on top of the modular ECharts core.

### Cited Findings

- Versions and latest publish dates (npm registry, read 2026-12-05):
  - `echarts` 6.1.0, published 2026-05-19 (6.1.0-rc.1 on 2026-05-12, rc.2 on 2026-05-13) — npm registry (`npm view echarts time`)
  - `echarts-for-react` 3.1.0, published 2026-11-17; previous 3.0.5 on 2025-11-06 — npm registry (`npm view echarts-for-react time`, dist-tags latest 3.1.0, beta 3.0.4)
  - `recharts` 3.11.3, published 2026-11-29; 3.11.0 on 2026-11-17, 3.11.1 on 2026-11-23, 3.11.2 on 2026-11-27 — npm registry
  - `uplot` 1.6.32, published 2025-03-14; previous 1.6.31 on 2024-09-28 — npm registry
- Measured minified size, line chart entry only (esbuild 0.25.12, React external, 2026-12-05):

  | Entry                                                                                  | Raw minified | gzip -9   | brotli q11 |
  | -------------------------------------------------------------------------------------- | ------------ | --------- | ---------- |
  | ECharts, modular (`echarts/core` + LineChart + Grid + Tooltip + CanvasRenderer)        | 501,921 B    | 170,638 B | 145,871 B  |
  | echarts-for-react `lib/core` wrapper + the same modular ECharts core                   | 512,286 B    | 173,982 B | 148,963 B  |
  | ECharts, full (`import * as echarts from 'echarts'`)                                   | 1,133,863 B  | 379,400 B | 309,490 B  |
  | Recharts (LineChart, Line, XAxis, YAxis, ResponsiveContainer, Tooltip; react external) | 425,290 B    | 123,164 B | 103,889 B  |
  | uPlot (default import, ESM)                                                            | 52,010 B     | 23,044 B  | 20,865 B   |

- The uPlot README says "~50 KB min" (https://github.com/leeoniya/uPlot, README). That matches the measured raw minified ESM (52 KB). The gzip figure is measured here, not taken from the README.
- Recharts 3 declares `sideEffects: false` in package.json and depends on `@reduxjs/toolkit`, `immer`, `react-redux`, `es-toolkit` and `decimal.js-light` (npm package.json). The 123 KB figure includes these runtime dependencies.
- ECharts declares `sideEffects` for its `lib/` and `index*` entries and is `"type": "module"`. The 170 KB modular figure depends on `zrender` 6.1.0 (npm package.json). Tree-shaking helps less than the modular API suggests, because the `echarts/core` entry pulls in the renderer and the component registry.
- echarts-for-react 3.1.0 depends on `size-sensor`, `fast-deep-equal` and `tslib`. Its peer dependency is `echarts ^3 || ^4 || ^5 || ^6`, so it works with echarts 6.1.0. Its React peer is `react ^15 || >=16`, which includes React 19 (npm package.json). I did not check the React 19 peer range against an actual install in this run.
- Bundlephobia numbers: unverified (HTTP 429 on all four requests during this run).

### Inferences

- For a single-line chart, uPlot ships roughly 1/5 of the gzip bytes of Recharts and roughly 1/7 of the modular ECharts build.
- The 365-point dataset does not change the bundle size; only the chart library choice does.
- The gap in Recharts is mainly the Redux and immer runtime. That is fixed cost that the app pays once, so it matters less if the app already uses those packages.

### Gaps

- Next.js/SWC production bundle sizes were not measured. Route-level chunk sizes in the real app are unverified.
- ECharts' own docs on tree-shaking were not fetched in this run. The modular-import pattern used above follows the library's documented API, from memory.

## Key Question 2: Rendering approach and performance at ~365 points and frequent re-renders

### Takeaway

All three libraries can draw 365 points well within one frame, so the choice does not depend on point count at this size. uPlot draws on canvas and has the strongest published numbers. ECharts uses canvas by default. Recharts renders SVG, and its published numbers are weaker, although the weakness is mostly about per-point DOM elements, not single lines. No benchmark for exactly 365 points was found for any of the three libraries.

### Cited Findings

- uPlot: "fast, memory-efficient Canvas 2D-based chart" (https://github.com/leeoniya/uPlot, README). Its README claims 166,650 points in 25 ms cold start and about 100,000 points per ms after that (cited source: uPlot README, referencing its own bench pages). These numbers are self-reported by the uPlot author. Hardware is listed in the README, but this run did not check that the figures are current.
- uPlot README benchmark table (uPlot v1.6.24, self-published; table is in the README, cited above). Initial render time on the same benchmark: uPlot 34 ms (47.9 KB); ECharts v5.4.1 55 ms (1000 KB); Chart.js v4.2.1 38 ms (254 KB); dygraphs 90 ms; ApexCharts 685 ms; Plotly.js 310 ms; Highcharts is listed with "--- ms". Recharts is not in the table. The benchmark is run by a competitor and is about three years old (it reflects 2023 library versions).
- uPlot README: "it may begin to struggle beyond 100k in-view points." It also says updating 3,600 points at 60 fps uses 10% CPU and 12.3 MB RAM in one demo (uPlot README).
- Recharts README describes its SVG support as "Native SVG support, lightweight with minimal dependencies" (https://github.com/recharts/recharts, README). Recharts' performance guide says most apps do not need optimization and recommends stable props, memoized components and `dot={false}` for large line series (https://recharts.github.io/guide/performance, via search result, not fetched in full in this run).
- Secondary source (ApexCharts blog, a competitor with a stake in the result; see https://apexcharts.com/blog/javascript-chart-library-benchmark/, seen in search snippet only, not fetched): at 100,000 line points, Recharts measured 264 ms, against ApexCharts SVG and canvas renderers at lower values. At 20,000 scatter points, Recharts created 60,082 DOM elements (three per point), against 104 for the ApexCharts canvas renderer. The article's own numbers are unverified in this run.
- ECharts README: "based on zrender, which is a whole new lightweight canvas library" (https://github.com/apache/echarts, README). ECharts also has an SVG renderer option (not verified in this run; from memory of the ECharts `renderer` option).

### Inferences

- With 365 points, the initial draw cost is well under one frame for any of the three (inferred from the 34 ms cold-start figure at 166k points for uPlot, and the scaling figures above). This is an inference, not a measurement for these libraries at 365 points.
- Re-render cost matters more than first render in a React app. uPlot avoids React re-renders by design (it is an imperative API). Recharts re-renders through React and rebuilds its SVG tree when `data` identity changes, so `useMemo` on the data prop matters. ECharts uses `notMerge` and `lazyUpdate` options in echarts-for-react, which control whether option changes reapply the full chart (echarts-for-react README).
- For this app, a single line of 365 points means DOM size is not the bottleneck for Recharts. A line is one `<path>`, so the per-point DOM problem does not apply here. Recharts' "dot" markers would add one element per point, so `dot={false}` matters.

### Gaps

- No published benchmark at 365 points (or at similar small sizes) for any of the three libraries was found. This needs an in-app measurement, not a published number.
- No published benchmark for Recharts 3.x (the Redux-based rewrite) was found. The Recharts number above is from a competitor benchmark, against an older Recharts version.
- The uPlot benchmark table in its README is dated (v1.6.24), and the ECharts row is v5.4.1. Neither reflects ECharts 6.x or Recharts 3.x.

## Key Question 3: Maintenance

### Takeaway

ECharts (Apache) and Recharts are both actively maintained, with releases in 2026. uPlot has had no release since March 2025, although its repository had commits in December 2026. echarts-for-react has a release in November 2026 but is a small wrapper with a single main maintainer (unverified).

### Cited Findings

- ECharts: Apache-2.0, 67,874 stars, 1,480 open issues, last push 2026-12-05 (GitHub API via `gh`, read 2026-12-05). Latest release 6.1.0 (2026-05-19), with 6.0.0 on 2025-07-30 (GitHub releases API).
- Recharts: MIT, 27,886 stars, 483 open issues, last push 2026-12-05 (GitHub API). Releases v3.11.0 (2026-11-17), v3.11.1 (2026-11-23), v3.11.2 (2026-11-27), v3.11.3 (2026-11-29) (GitHub releases API). The release cadence in late 2026 is high, with four releases in about 12 days.
- uPlot: MIT, 10,701 stars, 137 open issues, last push 2026-12-04 (GitHub API). Latest release 1.6.32 (2025-03-14). Before that: 1.6.31 (2024-09-28), 1.6.30 and 1.6.29 (2024-01-29) (GitHub releases API). Gap since last release: about 21 months as of 2026-12-05.
- echarts-for-react: MIT, 5,013 stars, 44 open issues, last push 2026-11-17 (GitHub API). Releases v3.1.0 (2026-11-17), v3.0.5 (2025-11-06), v3.0.4 (2025-08-08), v3.0.3 (2025-03-05) (GitHub releases API). Bus factor and maintainer count: unverified.

### Inferences

- uPlot's low release cadence does not imply abandonment: its code is small and stable, and it has recent commits. The risk is a slow response to bugs or to new browser APIs. This is an inference.
- echarts-for-react is a thin wrapper over the ECharts API. If it stalls, the app can call ECharts directly in a `useEffect` (roughly 50 lines), so the dependency is low-risk.

### Gaps

- Open-issue trends (opened versus closed per month) were not measured. The open issue counts above are snapshots.
- uPlot maintainer activity over the last 12 months was not checked beyond the repository push date.

## Key Question 4: SSR, Next.js App Router, hydration, window dependencies

### Takeaway

All three need a client component. ECharts and echarts-for-react need `transpilePackages: ['echarts', 'zrender']` in the Next.js config (per the echarts-for-react README). uPlot and ECharts touch `window`/`document` when constructed, so both must be created inside `useEffect` or with a `typeof window` guard. Recharts' `ResponsiveContainer` depends on a measured parent size, which is the most common hydration and layout issue, but this run did not verify its current behaviour.

### Cited Findings

- echarts-for-react README: "For Next.js user, code transpilation is needed. For Next.js 13.1 or higher ... add `transpilePackages: ['echarts', 'zrender']` into `nextConfig`" (https://github.com/hustcc/echarts-for-react, README, read via `gh api`).
- echarts-for-react README: the lighter `echarts-for-react/lib/core` import path lets an app register only the chart types it uses (https://github.com/hustcc/echarts-for-react, README, read via `gh api`; the package also ships `lib/core.js`, verified locally at 229 lines).
- General Next.js App Router guidance (search snippets, not fetched in full): server components cannot access `window` or `document`, so chart components need `'use client'`. Using `next/dynamic` with `ssr: false` is only valid from a client component in the App Router (https://highcharts.com/blog/?p=29840, search snippet; https://sentry.io/answers/next-js-13-window-is-not-defined/, search snippet). These are general patterns, not checked against each library's own docs in this run.
- Recharts README: "NPM ... It pairs nicely with a CommonJS module bundler such as Webpack" (https://github.com/recharts/recharts, README). It does not describe App Router or SSR behaviour.

### Inferences

- A single `'use client'` chart wrapper per library is enough. The page can stay a server component and pass the 365-point array as props. Keep the data serialisable (plain numbers and ISO date strings) so the RSC payload stays small.
- uPlot and ECharts are safe to import from a server component file only if the module does not touch `window` at import time. The safest pattern is a `'use client'` wrapper that creates the chart inside `useEffect`. The project rule that `src/garmin`, `src/db` and `src/auth` cannot be imported from client modules applies to the data-fetching side, not to chart libraries.
- Recharts' SSR behaviour with `ResponsiveContainer` (it renders nothing or a placeholder until the parent width is known) is a common source of layout shift on phones. This is an inference from the library's design, not verified here.

### Gaps

- No verified issue or test case for echarts-for-react under React 19 and the App Router was found. The search did not return an echarts-for-react issue thread on this error.
- Recharts 3.x `ResponsiveContainer` SSR behaviour was not checked against its current source or docs.
- Hydration behaviour of uPlot with React 19 StrictMode was not checked.

## Key Question 5: Theming for a dark, data-dense UI

### Takeaway

ECharts has the richest theme system (JSON theme objects, `registerTheme`, per-series and per-axis styling). uPlot is fully configurable through its options object, but every colour, font and grid line is set in JavaScript because it draws on canvas. Recharts is the most CSS-friendly, because it renders SVG, but SVG presentation attributes do not accept CSS custom properties reliably, so colours usually go in `style` props.

### Cited Findings

- ECharts README: the library is "highly customizable" (https://github.com/apache/echarts, README). The theme and `textStyle` APIs were not fetched in this run.
- echarts-for-react README: the `theme` prop takes a registered theme name, and `opts` is passed to `echarts.init` (https://github.com/hustcc/echarts-for-react, README, read via `gh api`).
- Recharts README: "Native SVG support" (https://github.com/recharts/recharts, README). Styling through props and CSS classes is implied by SVG but not documented in the README.
- uPlot README: `~50 KB min`, MIT, canvas-based (https://github.com/leeoniya/uPlot, README). Theming options were not fetched.

### Inferences

- Canvas-based charts (ECharts default, uPlot) cannot read CSS custom properties directly, so the tokens in `src/app/design-tokens.css` need to be read with `getComputedStyle` and passed as literal colour strings, or defined once in a TS module that both the CSS and the chart import. This is an inference from how canvas works.
- Canvas fonts must be set as full CSS font strings (for example `"500 11px Inter, sans-serif"`). A web font must be loaded before the first draw or the chart uses the fallback. This is general canvas behaviour, not checked against ECharts or uPlot docs in this run.
- Recharts is the easiest to make match Tailwind and the design tokens, because its elements can take `className` and `style`. The trade-off is the SVG DOM size and the Redux-backed runtime.

### Gaps

- The ECharts theme API (`registerTheme`, `textStyle`, `backgroundColor`) and the uPlot `axes`/`grid`/`font` options were not checked against the current docs in this run.
- The exact behaviour of SVG `fill`/`stroke` presentation attributes with CSS variables in Recharts was not checked in a browser.

## Summary for the decision

| Criterion                                    | ECharts (+ echarts-for-react)                                | Recharts 3.11.3                                                | uPlot 1.6.32                                          |
| -------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------- | ----------------------------------------------------- |
| Gzip, one line chart (measured)              | 170.6 KB modular (174 KB with wrapper); 379 KB full          | 123 KB                                                         | 23 KB                                                 |
| Renderer                                     | Canvas (zrender)                                             | SVG                                                            | Canvas 2D                                             |
| Published perf (self-reported or competitor) | 55 ms cold start for 1 chart in uPlot's table (v5.4.1, 2023) | 264 ms for 100k line points (ApexCharts benchmark, unverified) | 34 ms cold start, 166k points in 25 ms (uPlot README) |
| Latest release                               | 6.1.0, 2026-05-19                                            | 3.11.3, 2026-11-29                                             | 1.6.32, 2025-03-14                                    |
| Maintenance signal                           | Apache, active push 2026-12-05                               | MIT, four releases in 12 days (Nov 2026)                       | No release in ~21 months; push 2026-12-04             |
| Next.js setup                                | `transpilePackages` required; client wrapper                 | Client wrapper; ResponsiveContainer caveat (unverified)        | Client wrapper; create in useEffect                   |
| Dark-theme ease                              | High (theme objects)                                         | High (CSS/style props)                                         | Medium (all options in JS)                            |

Overall: for a single 365-point line in a phone viewport, uPlot is the smallest and fastest option on published numbers. ECharts has the largest feature set and theme system, at about 7x the gzip size. Recharts is between them in size, the easiest to style with Tailwind, and the most reactive to React re-renders. No measurement at 365 points exists for any of the three, so this decision should be backed by an in-app test before it is final.

## Overall gaps

- No in-app measurement (Next.js build, real device, 365 HRV points) was taken. The table above is from a minimal bundle and published numbers.
- Bundlephobia figures are unverified (HTTP 429).
- The ApexCharts benchmark and the Recharts search snippets were not fetched in full. Their figures are labelled as secondary.
- Real-device (iPhone PWA) rendering and memory figures were not measured.
- Touch interaction is out of scope and was not researched.
