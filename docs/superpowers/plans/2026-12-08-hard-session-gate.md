# GC-49 Hard-Session Spacing and Reset Day Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cap intensity at `moderate` when yesterday was an impact day, and make the 3-day hard spacing an explicit config value.

**Architecture:** One pure rule in `src/plan/recommend/ceiling.ts`. The impact-day set is extracted from `impactStreak` into a shared helper, so the new reset rule and the existing streak use the same definition. Only the ceiling changes; no UI, DB or migration work.

**Tech Stack:** TypeScript, Jest (`ts-jest`), existing `ceilingFor` pure function.

**Spec:** `docs/superpowers/specs/2026-12-08-hard-session-gate-design.md`

## Global Constraints

- Every rule only lowers the ceiling. Never raise it.
- Impact day = `kind === 'run'`, `cadence` a number, `cadence > CEILING_CONFIG.impactCadenceSpm` (145 spm). Unchanged from GC-48.
- Hard spacing: hard is allowed only when the latest hard session is at least `CEILING_CONFIG.hardSpacingDays` (3) days ago. Existing behaviour (0-1 days easy, 2 days moderate) is unchanged.
- Verify with `npm run verify` before claiming done.

## Review Focus

1. Yesterday was an impact day, but today is also a logged impact day: the reset rule still applies to yesterday. The streak rule must not double-count or drop it.
2. Impact yesterday with no cadence or a non-run activity: no reset cap.
3. Hard session exactly 3 days ago and no impact yesterday: `hard` stays allowed (boundary).
4. Hard session 2 days ago with impact yesterday: result is `moderate` and both causes appear.
5. Impact yesterday plus `ready` readiness and no other rule: `moderate` with cause `impact day yesterday` and evidence for that day.

---

### Task 1: Reset-day rule and explicit hard spacing

**Files:**

- Modify: `src/plan/recommend/ceiling.ts` (`CEILING_CONFIG`, `ceilingFor`, `impactStreak`, new `impactDays` helper)
- Test: `src/plan/recommend/__tests__/ceiling.test.ts` (new `describe('ceilingFor reset day')`)

**Interfaces:**

- Consumes: `CeilingInput`, `RecentSession`, `CEILING_CONFIG` (existing, exported).
- Produces:
  - `CEILING_CONFIG.hardSpacingDays: 3` (new key).
  - `function impactDays(recent: RecentSession[]): Set<string>` (module-private, used by `impactStreak` and the reset rule).
  - `ceilingFor` returns, when the rule applies, `causes` containing `'impact day yesterday'` and a `reasons` entry `ev('impact_cadence', yesterday, yesterday, cadence, 'spm', 1)`.

- [ ] **Step 1: Write the failing tests**

Add to `src/plan/recommend/__tests__/ceiling.test.ts`:

```ts
describe('ceilingFor reset day after impact', () => {
  const YESTERDAY = '2030-03-09';
  const run = (date: string, cadence: number | null): RecentSession => ({
    date,
    intensity: 'moderate',
    kind: 'run',
    cadence,
  });

  it('impact yesterday caps hard at moderate with a cause and evidence', () => {
    const c = ceilingFor(base({ recent: [run(YESTERDAY, 160)] }));
    expect(c.max).toBe('moderate');
    expect(c.causes).toContain('impact day yesterday');
    expect(c.reasons).toContainEqual(
      expect.objectContaining({ metric: 'impact_cadence', from: YESTERDAY, value: 160 })
    );
  });

  it('impact two days ago does not cap hard', () => {
    const c = ceilingFor(base({ recent: [run('2030-03-08', 160)] }));
    expect(c.max).toBe('hard');
  });

  it('a non-run or cadence-less session yesterday does not cap', () => {
    expect(
      ceilingFor(
        base({ recent: [{ date: YESTERDAY, intensity: 'moderate', kind: 'other', cadence: 160 }] })
      ).max
    ).toBe('hard');
    expect(ceilingFor(base({ recent: [run(YESTERDAY, null)] })).max).toBe('hard');
  });

  it('a run at or below the threshold yesterday does not cap', () => {
    expect(ceilingFor(base({ recent: [run(YESTERDAY, 145)] })).max).toBe('hard');
  });

  it('impact yesterday and today keeps the reset cap and does not flush', () => {
    const c = ceilingFor(base({ recent: [run(YESTERDAY, 160), run(ASOF, 160)] }));
    expect(c.max).toBe('moderate');
    expect(c.impactFlush).toBe(false);
  });

  it('hard exactly 3 days ago with no impact yesterday stays allowed', () => {
    const c = ceilingFor(
      base({ recent: [{ date: '2030-03-07', intensity: 'hard', kind: 'run', cadence: 150 }] })
    );
    expect(c.max).toBe('hard');
  });

  it('hard 2 days ago plus impact yesterday: moderate with both causes', () => {
    const c = ceilingFor(
      base({
        recent: [
          { date: '2030-03-08', intensity: 'hard', kind: 'other', cadence: null },
          run(YESTERDAY, 160),
        ],
      })
    );
    expect(c.max).toBe('moderate');
    expect(c.causes).toEqual(
      expect.arrayContaining(['hard session in the last 48 h', 'impact day yesterday'])
    );
  });
});

describe('CEILING_CONFIG hard spacing', () => {
  it('hardSpacingDays is 3', () => {
    expect(CEILING_CONFIG.hardSpacingDays).toBe(3);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx jest src/plan/recommend/__tests__/ceiling.test.ts`
Expected: FAIL. The reset-day cases return `hard` (no rule yet), and `hardSpacingDays` is undefined.

- [ ] **Step 3: Implement in `src/plan/recommend/ceiling.ts`**

- Add `hardSpacingDays: 3` to `CEILING_CONFIG` with a doc comment: a hard session at least this many days ago is needed before `hard`.
- Extract `impactDays(recent): Set<string>` from the set-building code in `impactStreak`. `impactStreak` uses it unchanged in behaviour.
- In `ceilingFor`, after the impact-flush block, add the reset rule: if `impactDays(input.recent)` has `addDays(asOf, -1)`, then `max = lower(max, 'moderate')`, push cause `'impact day yesterday'`, and push `ev('impact_cadence', yesterday, yesterday, cadence, 'spm', 1)` where `cadence` is that day's cadence (take the max cadence among that day's qualifying runs).
- Use `CEILING_CONFIG.hardSpacingDays` in place of the implicit `hardModerateDays + 1` window. Keep the existing 0-1 / 2-day split behaviour exactly as today.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx jest src/plan/recommend/__tests__/ceiling.test.ts`
Expected: PASS, all tests including the pre-existing ones.

- [ ] **Step 5: Run the full gate**

Run: `npm run verify`
Expected: exit 0. Report the result verbatim.

- [ ] **Step 6: Commit**

```bash
git add src/plan/recommend/ceiling.ts src/plan/recommend/__tests__/ceiling.test.ts
git commit -m "feat(plan): gc-49 reset day after impact and explicit hard spacing"
```
