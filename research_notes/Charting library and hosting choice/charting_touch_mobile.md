# Charting touch and mobile behaviour: ECharts, Recharts, uPlot

Scope: one-year daily series (about 365 points) in a chart about 430 px wide, on iPhone Safari and home-screen PWA. Bundle size and rendering performance are excluded (another researcher covers them).

Method and limits: web search and fetch only. No device testing was possible, so nothing here is observed on an iPhone. Where a claim comes only from a search snippet or a third-party mirror, it is marked as such. Issue dates are as shown on GitHub. Library versions were not pinned; the current release of each library was not checked, so behaviour may have changed after the sources were read. Nothing found is dated later than late November 2026.

## Key Question 1: Do tap or drag tooltips work out of the box on touch?

### Takeaway

ECharts is the only one of the three with a documented touch-specific mechanism (pointer snapping on mobile, on by default). Recharts shows tooltips on hover and click, and its touch behaviour has a history of iOS breakage. uPlot has a cursor model driven by mouse listeners and no touch mode in its option types, so touch inspection needs a plugin or custom handling.

### Cited Findings

**ECharts**

- Coarse-pointer snapping is enabled by default for mobile charts and disabled for non-mobile charts. `useCoarsePointer` in `init` forces it on or off. The snap search radius defaults to 44 px (`pointerSize`). Feature introduced in 5.4.0. Snapping is not applied to series with `large: true` (bar and scatter). — [ECharts handbook: Intelligent Pointer Snapping](https://echarts.apache.org/handbook/en/how-to/interaction/coarse-pointer)
- The handbook page covers only snapping. It does not describe touch tooltip or axisPointer behaviour. — same source
- Historical ECharts touch issues (titles from a translated issue index, so approximate): #4384 "ECharts 3.0 throws an error on iOS when touch events fire" (closed Nov 2016); #10241 chart touch events stop firing after swiping on iOS mini-program (closed Apr 2019); #10902 laggy left/right chart drag on Apple phones (closed Aug 2019). — [apache/echarts issues search](https://github.com/apache/echarts/issues?q=is%3Aissue+iOS+touch)
- #5497 "On mobile, the page top flickers and jitters when swiping on a chart" (closed Sep 2022). Relevant to scroll-versus-chart conflicts. — same search; title only, body not read.

**Recharts**

- Tooltip props: `active` (always shown once an index is set), `trigger` (`hover` default, or `click`: "the Tooltip shows after clicking and stays active"), `cursor`, `portal`, `allowEscapeViewBox`. The page does not mention touch, touchscreens or mobile. — [Recharts Tooltip API](https://recharts.github.io/en-US/api/Tooltip)
- Recharts #444 "Tooltip not working on Area chart - mobile touch events" (opened Jan 2017, closed Oct 16 2019). A commenter reported Android worked and iOS did not. The only workaround reported was adding an `onClick` handler, and the thread does not say why it works. The closing change is not stated. — [recharts #444](https://github.com/recharts/recharts/issues/444)
- Recharts #8290 (opened around 23 Nov 2026, closed as completed 27 Nov 2026). In 3.11.0 an AreaChart tooltip stayed hidden after one emulated tap in Chromium Headless Shell; 3.10.1 showed it. The reporter suspected a synthetic `mousemove` then `mouseleave` from the tap, linked to PR #7884 (in 3.11.0). Fix linked as PR #8303; commit 3a7d28d is dated 28 Nov 2026, a day after closing (discrepancy not explained). Not iOS: emulated Android-style touch in Chromium. — [recharts #8290](https://github.com/recharts/recharts/issues/8290)
- Tap-to-inspect in Recharts therefore depends on mouse-compatibility events that browsers synthesise from taps. This is the mechanism that broke in #8290 and was the iOS problem in #444.

**uPlot**

- Cursor option types have no `touch` setting. `cursor.bind` lists only mouse listeners (`mousedown`, `mouseup`, `click`, `dblclick`, `mousemove`, `mouseleave`, `mouseenter`). `cursor.move` is documented as firing on "debounced mousemove events". — [uPlot.d.ts](https://raw.githubusercontent.com/leeoniya/uPlot/master/dist/uPlot.d.ts)
- `cursor.points.size` and `cursor.points.bbox` set hover point size in CSS px. This is the only documented control over hit-target size found. — same source
- The README says there is "No built-in drag scrolling/panning due to ambiguous native zoom/selection behavior." Touch is pointed to the plugin/hooks API (zoom-wheel and zoom-touch demos). — [uPlot README](https://github.com/leeoniya/uPlot/blob/master/README.md)
- I did not find whether uPlot's cursor uses Pointer Events internally. The d.ts lists mouse listener factories only. Unverified.

### Inferences

- ECharts is the only one with a documented mobile tooltip default. Its snapping targets small-target touch problems, not the whole tooltip interaction; a finger-drag inspection UX still needs checking on a device.
- Recharts' tap-to-tooltip depends on synthesised mouse events, which is why its touch behaviour changes between versions and browsers. For iOS, the only evidence is #444 (2017), which is old and unresolved in the record.
- uPlot needs custom touch code for tap-and-drag inspect (its own cursor is mouse-driven), and the maintainer's stance (see KQ2) is that touch is a plugin concern.

### Gaps

- No ECharts issue found about tooltip-on-iOS in 2024–2026. Absence of evidence, not proof of correctness.
- Whether Recharts 3.x shows a tooltip on a real iPhone tap was not verified; #8290 is an emulation report.
- Whether uPlot's built-in cursor responds to touch-generated mouse events on iOS was not verified.

## Key Question 2: Pinch-zoom, pan, and data-zoom or brush range selection on touch

### Takeaway

ECharts has built-in `dataZoom` (inside and slider) with touch-drag support documented, but the official text found covers touch only for `zoomLock`, and one issue (#16103) reports touchscreen zoom not working. Recharts has a Brush range selector and no pinch zoom found in its docs. uPlot has built-in drag-to-zoom (mouse-driven) and explicitly leaves touch pan and pinch to a plugin.

### Cited Findings

**ECharts**

- `inside` dataZoom defaults: `zoomOnMouseWheel: true`, `moveOnMouseMove: true`, `moveOnMouseWheel: false`, `preventDefaultMouseMove: true`, `throttle: 100` ms ("otherwise it might be not smooth when dragging"; set `0` to improve). — [ECharts option.dataZoom-inside](https://echarts.apache.org/en/llms-documents/option-parts/option.dataZoom-inside.md)
- `inside` `zoomLock`: "only the translation (by mouse drag or touch drag) is available but zoom is not." This is the only touch-specific sentence on that page. — same source
- Slider `handleSize` (px or percent, default 100% of the component width), `brushSelect` (default true since v5.0.0), `showDetail` (default true). The slider page says nothing else about touch; it notes `zoomLock` for touch drag. — [ECharts option.dataZoom-slider](https://echarts.apache.org/en/llms-documents/option-parts/option.dataZoom-slider.md)
- An older ECharts guide, quoted in a search snippet only, says a second `inside` component is needed to zoom with the mouse wheel or with two fingers on mobile. I could not fetch the current official tutorial page to confirm this. Unverified for the current version.
- apache/echarts #16103 "zoom / datazoom in touchscreen" (opened 24 Nov 2021, ECharts 5.2.2): on a Windows touchscreen the zoom area could not be changed by touch, though it worked on phones and tablets. Maintainer: "I'm afraid we don't have the specifc device to do the test." Labelled `mobile`. Closed as not planned on 6 Dec 2023 by the stale bot. No fix. — [apache/echarts #16103](https://github.com/apache/echarts/issues/16103)
- apache/echarts #16144 "[Bug] moveOnMouseWheel don't work" (opened 30 Nov 2021). State not confirmed. Not touch-specific; listed for completeness.

**Recharts**

- The Brush component is documented in the Recharts issue tracker as a range selector. Recharts #2510 "Brush component support for mobile devices (small touchscreen)" (opened 29 Mar 2021) says the traveller handles are "too small to be used correctly from a touchscreen." Closed 9 Apr 2021 with the suggestion to use a larger `travellerWidth` on mobile; the author said "no one needs an overlay." No pinch-zoom found in the Recharts docs or issue search. — [recharts #2510](https://github.com/recharts/recharts/issues/2510)
- The Brush docs page itself was not fetched in this session. Its touch behaviour beyond the issue thread is unverified.

**uPlot**

- Built-in drag-to-zoom via `cursor.drag` (mouse). Options: `x`, `y` (dragging axes), `dist` (minimum drag distance), `uni` (unidirectional limit), `setRange` (callback to adjust or cancel the new range), and `click` (suppress post-drag clicks). — [uPlot.d.ts](https://raw.githubusercontent.com/leeoniya/uPlot/master/dist/uPlot.d.ts); `setRange` behaviour also in [uPlot docs search snippet](https://github.com/leeoniya/uPlot/blob/master/docs/README.md)
- README: no built-in touch pan. Touch zoom is a plugin: the "zoom-touch" demo is referenced in the README.
- uPlot #13 "figure out what to do for touch events" (opened 10 Oct 2019, closed 11 Jan 2020). The maintainer wrote a zoom-touch demo as a plugin. His statement at closing: "there's still a bit of unfinished handling for 1-touch panning, but 2-touch pinch/pan works pretty well." Labelled `plugin`; no core implementation. — [uPlot #13](https://github.com/leeoniya/uPlot/issues/13)
- uPlot #478 "Touch zoom plugin: touch outside issue" (opened 23 Mar 2021, still open). Pinching with two fingers starting outside the `.u-over` area jumps the zoom to maximum. Maintainer: "there is nothing here that is uPlot specific, it just requires writing more vanilla js code." Not fixed in the record. Platform not named. — [uPlot #478](https://github.com/leeoniya/uPlot/issues/478)
- uPlot #286 "Zoom touch demo throws error" (closed 14 Aug 2020) and #318 "cursor.drag.setScale: true + cursor.drag.setSelect: false could imply panning mode" (open since 28 Sep 2020). Titles only; bodies not read.

### Inferences

- For a 365-point daily series at 430 px, each pixel covers about one day. Pinch-zoom or a range slider is needed to inspect a single month. None of the three gives a ready-made iPhone-tested mobile range UX; ECharts comes closest because its slider and inside zoom are built in, with `handleSize` and `zoomLock` settings for tuning touch.
- ECharts' slider handle size is a direct lever for the small-target problem seen in Recharts #2510.
- uPlot would need its touch-zoom plugin (demo-grade, with open issues) for pinch, so the work moves to the app.

### Gaps

- Official ECharts tutorial on touch zoom (two-finger wheel equivalent) was not reached. The claim about a second `inside` component is from a snippet of an older guide.
- Whether ECharts `inside` pinch works in iOS Safari specifically: not verified.
- Recharts Brush docs and its touch handling beyond #2510: not verified.
- uPlot zoom-touch plugin's current code and iOS status: not verified.

## Key Question 3: Known iOS Safari and standalone-PWA issues

### Takeaway

No iOS Safari issue specific to any of the three libraries is in the record for 2024–2026. The older library-specific touch issues are listed under KQ1 and KQ2. The shared platform issues (viewport height in standalone mode, canvas size limits) are documented at the WebKit level and matter for all three. Most of the platform detail below comes from search snippets; the WebKit bug pages were not fetched.

### Cited Findings

**Library-level (iOS or touch)**

- ECharts #4384 (iOS touch error, 2016), #10241 (iOS touch events stop after swipe, 2019), #10902 (laggy drag on Apple phones, 2019), #5497 (page top flicker on swipe, 2022). All closed; the titles are from a translated index. — [apache/echarts issues search](https://github.com/apache/echarts/issues?q=is%3Aissue+iOS+touch)
- Recharts #444 (Area tooltip not on iOS touch, 2017–2019). — [recharts #444](https://github.com/recharts/recharts/issues/444)
- Recharts #8290 (tap tooltip, emulated, Nov 2026). — [recharts #8290](https://github.com/recharts/recharts/issues/8290)
- uPlot #587 "Incorrect x-axis scaling of the timeline chart on mobile devices" (opened 29 Sep 2021, closed 2 Oct 2021). Touch-only misalignment of the x value. Reporter's suspicion: `devicePixelRatio` was not handled (values 1.5 and 2 broke, 1 worked). Fixed in commit 4f799db, which uses raw `cursor.left` for the x position. This is a demo-code fix, not a library change; it matters for any high-DPR phone where a value is read from pixel coordinates. — [uPlot #587](https://github.com/leeoniya/uPlot/issues/587)

**Platform (WebKit)**

- iOS canvas area limit: 4096×4096 (16,777,216 px) for years. Raised to 8192×8192 (67,108,864 px) in WebKit bug 271002, reported 14 Mar 2024, committed 15 Mar 2024 (revision 276145@main). — [WebKit bug 271002](https://bugs.webkit.org/show_bug.cgi?id=271002)
- Inference: for a 430 px wide chart on a 3× device, the canvas is about 1290 px wide. At 300 px high (900 device px), the area is about 1.16 million pixels, far below even the old 16.8 M limit. The canvas area limit is not a practical risk for this chart. The calculation is mine.
- Standalone PWA viewport height: several WebKit reports (search snippets only, bugs 316008, 237961, 254868, 176205; Apple Developer forum thread 735055) describe `100vh`, `-webkit-fill-available` and `window.innerHeight` being wrong in standalone mode, tied to `viewport-fit=cover` and to the status-bar meta tag. One write-up says `innerHeight`, `visualViewport.height` and `100dvh` shrink after the keyboard appears in standalone PWAs and stay that way until re-measured. Current status not verified; one report says it was fine on iOS 18.2. — [WebKit search snippet](https://bugs.webkit.org/show_bug.cgi?id=316008); [Apple forum 735055](https://developer.apple.com/forums/thread/735055); [DEV write-up](https://dev.to/cederhook/fixing-the-ios-standalone-pwa-keyboard-bug-that-shrinks-your-viewport-for-good-63d)
- Relevance: for the chart container, use a measured height (a ResizeObserver on the container) rather than `100vh`, so the chart is not sized from a viewport value that iOS standalone mode may report wrongly.

### Inferences

- The touch-specific bugs in these libraries are mostly old or demo-level. The live risks for a home-screen PWA are at the platform level: viewport height, touch-to-mouse event mapping, and scroll versus chart drag.
- No documented iOS-specific `touch-action` or scroll-blocking advice was found for any of the three libraries. The default `throttle: 100` in ECharts inside zoom (set to `0` for smoother drag) is a documented setting that may matter on iOS, but this was not tested.

### Gaps

- WebKit 100vh and standalone bug pages: status and dates taken from snippets; bug pages not read.
- No iOS-specific issue found for uPlot's touch plugin, or for Recharts touch beyond #444 and #8290.
- `touch-action` and `overscroll-behavior` guidance for chart containers on iOS: not searched for in this session. Needs a device test.
- iOS 26 behaviour: not checked.

## Key Question 4: Responsive resizing (ResizeObserver, container sizing, orientation)

### Takeaway

All three need the app to resize them. Recharts has the most automatic path (ResponsiveContainer uses ResizeObserver on its parent). ECharts documents ResizeObserver plus `chart.resize()` as the recommended approach. uPlot has `setSize()` and no documented auto-observe; its own docs refer to window resize only for cursor rectangle caching.

### Cited Findings

**ECharts**

- The handbook says changing a container's size through JS or CSS does not fire the window `resize` event, and suggests ResizeObserver for that case. `chart.resize()` with no arguments fits the container; explicit `{width, height}` overrides it. — [ECharts Chart Container and Size](https://echarts.apache.org/handbook/en/concepts/chart-size/)
- Community pattern (third-party mirror, not official): ResizeObserver on the container calling `chart.resize()`, with window-resize fallback. — [ECharts responsive mirror](https://www.mintlify.com/apache/echarts/guides/responsive-design) (unofficial)

**Recharts**

- `ResponsiveContainer` "uses the ResizeObserver API to monitor changes to the size of its parent element." Props: `width` and `height` (number or percent, default "100%"), `aspect` (height = width / aspect), `minWidth` (default 0), `debounce` (default 0), `initialDimension` (default -1 × -1). The parent must have a size. — [Recharts ResponsiveContainer](https://recharts.github.io/en-US/api/ResponsiveContainer/)

**uPlot**

- `setSize({width, height})` sets plot-area plus axes size (excluding title and legend). Repeated `setSize` calls with the same values are no-ops. — [uPlot.d.ts](https://raw.githubusercontent.com/leeoniya/uPlot/master/dist/uPlot.d.ts); [uPlot docs](https://github.com/leeoniya/uPlot/blob/master/docs/README.md)
- The docs say `u.syncRect()` caches the plot rectangle and is "invalidated on scroll and window resize" (cursor-enabled charts). I did not find an automatic container observer in the README, docs or typings. The app must call `setSize` on resize. Unverified for the latest version.

### Inferences

- Orientation change on iPhone produces a window resize and a new container size. Any of the three libraries needs a ResizeObserver (or equivalent) in the app to follow it. ECharts and uPlot need explicit calls; Recharts handles it inside the React tree.
- For a 430 px chart, the `aspect` (Recharts) or a fixed container height (all three) keeps the plot stable across orientation changes, avoiding layout jumps on iOS where viewport height changes (see KQ3).
- uPlot's `setSize` is cheap to call and is designed for this; the sync rectangle cache invalidation on scroll is relevant to mobile scrolling.

### Gaps

- Whether ECharts `resize()` triggers a full redraw on iOS during orientation changes: not verified.
- uPlot automatic resize: not found in docs or typings; not confirmed absent.
- No device test of orientation changes.

## Key Question 5: Accessibility relevant to a mobile-first UI (keyboard, screen reader, touch targets)

### Takeaway

ECharts has the most documented accessibility features (opt-in ARIA labels and decal patterns, from v5). Recharts' tooltips are hover-driven with no documented keyboard model in the API docs; a GitHub discussion describes `accessibilityLayer` arrow-key navigation conflicting with VoiceOver. uPlot has no documented accessibility features in the files read. For touch targets, ECharts is the only one with a documented minimum target size (44 px snap radius), and uPlot exposes hover-point size.

### Cited Findings

**ECharts**

- ARIA: `aria.show` (or `aria.enabled` in newer docs) turns on generated `aria-label` text and decal patterns. Since v5, `aria` must be imported manually ("Without this import, setting `aria.show: true` will not work properly."). Decal patterns give a non-colour cue. Keyboard and touch are not mentioned on the ARIA page. — [ECharts Web Accessibility](https://echarts.apache.org/handbook/en/best-practices/aria)
- `useCoarsePointer` / `pointerSize` (44 px default) for touch targets. — [coarse-pointer handbook](https://echarts.apache.org/handbook/en/how-to/interaction/coarse-pointer)

**Recharts**

- Tooltip `isAnimationActive` `"auto"` respects `prefers-reduced-motion`. — [Recharts Tooltip API](https://recharts.github.io/en-US/api/Tooltip/)
- Recharts discussion #4662 "How to maintain keyboard navigability of data points when voiceover is enabled?": with `accessibilityLayer`, arrow keys reach data points, but on macOS VoiceOver the axes take over navigation. Recharts attaches a keydown listener to the chart. Maintainer wiki was started. — [recharts #4662](https://github.com/recharts/recharts/discussions/4662) (search snippet; not fetched in full)
- A third-party write-up (ustwo) says Recharts lacked accessibility support in 2023 and tooltips appeared on hover only; the team built a focusable overlay for an accessible bar chart. Snippet only. — [ustwo accessible barchart](https://engineering.ustwo.com/articles/creating-an-accessible-barchart/)

**uPlot**

- No keyboard, ARIA or screen-reader feature was found in the README, docs or typings read. Hover-point size (`cursor.points.size`, `bbox`) is the only target-related option. — [uPlot.d.ts](https://raw.githubusercontent.com/leeoniya/uPlot/master/dist/uPlot.d.ts)

**Standards context (my knowledge, not verified in this session)**

- WCAG 2.2 target size: 2.5.8 (AA) requires at least 24×24 CSS px, with exceptions; 2.5.5 (AAA) requires 44×44. ECharts' 44 px snap radius is a search radius, not a minimum target size, so it does not by itself meet either criterion.

### Inferences

- A daily-series chart's data points are too dense for per-point touch targets at 430 px (365 points about 1 px apart). Accessibility for this chart is best delivered by a text summary or a table alongside it, not by making each point a target. This applies to all three libraries.
- ECharts' opt-in aria labels can give a screen reader a summary of the series; the other two have no equivalent documented in the sources read.

### Gaps

- Recharts `accessibilityLayer` behaviour on iOS VoiceOver: not verified.
- ECharts aria behaviour with VoiceOver on iOS: not verified.
- uPlot accessibility: nothing found; not confirmed absent.
- Current WCAG wording was taken from memory, not re-read.

## Summary table (sources-based, not device-tested)

| Aspect                    | ECharts                                                               | Recharts                                                                                                            | uPlot                                           |
| ------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Touch tooltip default     | Coarse-pointer snapping on by default on mobile (documented, 5.4+)    | Hover or click; tap depends on synthesised mouse events; iOS issue #444 (old), tap issue #8290 (emulated, Nov 2026) | Mouse-driven cursor, no touch option in typings |
| Pinch zoom                | Not confirmed in official text found; inside zoom documented for drag | Not found                                                                                                           | Plugin only (zoom-touch demo, #13, #478 open)   |
| Range selector            | Built-in slider and inside dataZoom                                   | Built-in Brush; touch handles small (#2510, closed with larger traveller suggestion)                                | Drag-to-zoom (mouse); touch via plugin          |
| Resize                    | Docs recommend ResizeObserver + `chart.resize()`                      | ResponsiveContainer on ResizeObserver                                                                               | `setSize()`; no automatic observer found        |
| Keyboard or ARIA          | Opt-in ARIA labels and decal (v5+)                                    | accessibilityLayer discussed (VoiceOver conflict)                                                                   | Nothing found                                   |
| iOS-specific known issues | Old (2016–2022), closed, mostly not reproduced                        | #444 (2017–2019), #8290 (emulated, Nov 2026)                                                                        | #587 (devicePixelRatio, fixed 2021)             |

## Platform issues (all libraries)

- Canvas area limit on iOS raised to 8192×8192 in March 2024 (WebKit 271002). Not a risk at this chart size.
- Standalone PWA viewport height (`100vh`, innerHeight, keyboard shrink) has long-standing WebKit reports; status unverified. Use measured container height.
- devicePixelRatio handling bugs show up in pixel-to-value code (uPlot #587), so any custom touch handler that reads pixel coordinates must scale for DPR.

## Items not verified

- Current library versions (ECharts, Recharts, uPlot) as of December 2026. Recharts 3.11.0 and ECharts 5.x are the versions named in the sources.
- Any on-device iOS Safari or home-screen behaviour of any of the three.
- Official ECharts dataZoom tutorial, Recharts Brush docs, uPlot zoom-touch demo code.
- WebKit bug pages for viewport height (only snippets read).
- `touch-action` and scroll-blocking advice for each library on iOS.

## Recommended next steps for the decision (not a recommendation of a library)

1. Build a 365-point test page in each library, deploy it to a phone, and test in Safari and home-screen mode: tap, drag, orientation change, keyboard open.
2. Check ECharts `throttle: 0` and `handleSize` on device, and whether the `inside` zoom pinch works.
3. Check Recharts Brush on device with a larger `travellerWidth`.
4. Check whether uPlot's cursor responds to iOS taps without the zoom-touch plugin.
