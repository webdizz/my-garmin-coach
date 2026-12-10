import { EXPLORE_CATALOG, type ExploreEntry } from '../explore';
import type { PhasePart } from '../phases';

const PART_ORDER: PhasePart[] = ['warmup', 'main', 'cooldown'];

// Pins every built-in explore idea. Each field is written out, so a changed label, duration,
// family or phase shows up here and not only in the screen.
const CATALOG: ExploreEntry[] = [
  {
    key: 'run-strides',
    family: 'run',
    kind: 'strides',
    intensity: 'easy',
    durationS: 30 * 60,
    label: 'Easy run with strides',
    why: 'Short relaxed accelerations keep leg speed without much load.',
    phases: [
      { part: 'warmup', durationS: 10 * 60, detail: 'Easy jog' },
      {
        part: 'main',
        durationS: 15 * 60,
        detail: 'Easy run with 6x20 s strides, walk back between',
      },
      { part: 'cooldown', durationS: 5 * 60, detail: 'Easy jog to a walk' },
    ],
  },
  {
    key: 'run-hills',
    family: 'run',
    kind: 'hills',
    intensity: 'hard',
    durationS: 40 * 60,
    label: 'Hill repeats',
    why: 'Short uphill efforts build strength and power.',
    phases: [
      { part: 'warmup', durationS: 12 * 60, detail: 'Easy jog and drills' },
      { part: 'main', durationS: 18 * 60, detail: '6-8x60 s hard uphill, jog down to recover' },
      { part: 'cooldown', durationS: 10 * 60, detail: 'Easy jog on the flat' },
    ],
  },
  {
    key: 'run-long-easy',
    family: 'run',
    kind: 'long easy',
    intensity: 'easy',
    durationS: 60 * 60,
    label: 'Long easy run',
    why: 'Steady aerobic time at a conversational pace.',
    phases: [
      { part: 'warmup', durationS: 10 * 60, detail: 'Easy jog, build to conversational' },
      { part: 'main', durationS: 45 * 60, detail: 'Steady conversational pace' },
      { part: 'cooldown', durationS: 5 * 60, detail: 'Walk' },
    ],
  },
  {
    key: 'run-tempo',
    family: 'run',
    kind: 'tempo',
    intensity: 'moderate',
    durationS: 45 * 60,
    label: 'Tempo run',
    why: 'Comfortably hard pace for a sustained block.',
    phases: [
      { part: 'warmup', durationS: 12 * 60, detail: 'Easy jog with 3 strides' },
      { part: 'main', durationS: 20 * 60, detail: 'Comfortably hard, steady pace' },
      { part: 'cooldown', durationS: 13 * 60, detail: 'Easy jog' },
    ],
  },
  {
    key: 'swim-drills',
    family: 'swim',
    kind: 'drills',
    intensity: 'easy',
    durationS: 35 * 60,
    label: 'Technique drills',
    why: 'Focus on stroke form at low effort.',
    phases: [
      { part: 'warmup', durationS: 8 * 60, detail: 'Easy mixed strokes' },
      {
        part: 'main',
        durationS: 20 * 60,
        detail: 'Catch-up and side-kick drills, rest as needed',
      },
      { part: 'cooldown', durationS: 7 * 60, detail: 'Easy backstroke' },
    ],
  },
  {
    key: 'swim-pull',
    family: 'swim',
    kind: 'pull set',
    intensity: 'moderate',
    durationS: 40 * 60,
    label: 'Pull set',
    why: 'Upper-body and catch work with a steady effort.',
    phases: [
      { part: 'warmup', durationS: 8 * 60, detail: 'Easy freestyle' },
      { part: 'main', durationS: 25 * 60, detail: 'Pull buoy freestyle at a steady effort' },
      { part: 'cooldown', durationS: 7 * 60, detail: 'Easy backstroke' },
    ],
  },
  {
    key: 'swim-css',
    family: 'swim',
    kind: 'CSS intervals',
    intensity: 'hard',
    durationS: 45 * 60,
    label: 'Threshold intervals',
    why: 'Repeated efforts near threshold pace.',
    phases: [
      { part: 'warmup', durationS: 10 * 60, detail: 'Easy freestyle with a few build lengths' },
      { part: 'main', durationS: 25 * 60, detail: '8x100 m at threshold pace, 15 s rest' },
      { part: 'cooldown', durationS: 10 * 60, detail: 'Easy backstroke' },
    ],
  },
  {
    key: 'swim-free',
    family: 'swim',
    kind: 'freestyle and backstroke',
    intensity: 'moderate',
    durationS: 45 * 60,
    label: 'Pool swim (Natação Livre)',
    why: 'The water takes the load off the joints.',
    phases: [
      { part: 'warmup', durationS: 8 * 60, detail: 'Easy backstroke and freestyle' },
      {
        part: 'main',
        durationS: 30 * 60,
        detail: 'Freestyle and backstroke, 1,000-1,400 m in total, zero breaststroke kick',
      },
      { part: 'cooldown', durationS: 7 * 60, detail: 'Easy backstroke' },
    ],
  },
  {
    key: 'ride-cadence',
    family: 'ride',
    kind: 'cadence drills',
    intensity: 'easy',
    durationS: 45 * 60,
    label: 'Cadence drills',
    why: 'Higher cadence at easy resistance, good for form.',
    phases: [
      { part: 'warmup', durationS: 10 * 60, detail: 'Easy spin' },
      {
        part: 'main',
        durationS: 25 * 60,
        detail: '5x3 min at 100+ rpm, light gear, 2 min easy between',
      },
      { part: 'cooldown', durationS: 10 * 60, detail: 'Easy spin' },
    ],
  },
  {
    key: 'ride-sweet-spot',
    family: 'ride',
    kind: 'sweet spot',
    intensity: 'moderate',
    durationS: 60 * 60,
    label: 'Sweet spot ride',
    why: 'Just below threshold, sustainable for a long block.',
    phases: [
      { part: 'warmup', durationS: 15 * 60, detail: 'Easy spin, build gradually' },
      {
        part: 'main',
        durationS: 35 * 60,
        detail: '2x15 min just below threshold, 5 min easy between',
      },
      { part: 'cooldown', durationS: 10 * 60, detail: 'Easy spin' },
    ],
  },
  {
    key: 'ride-vo2',
    family: 'ride',
    kind: 'vo2 intervals',
    intensity: 'hard',
    durationS: 50 * 60,
    label: 'VO2 intervals',
    why: 'Short hard efforts with full recovery between.',
    phases: [
      { part: 'warmup', durationS: 15 * 60, detail: 'Easy spin with 3 short openers' },
      { part: 'main', durationS: 25 * 60, detail: '5x3 min hard, 2 min easy spin between' },
      { part: 'cooldown', durationS: 10 * 60, detail: 'Easy spin' },
    ],
  },
  {
    key: 'strength-full-body',
    family: 'strength',
    kind: 'full body',
    intensity: 'moderate',
    durationS: 50 * 60,
    label: 'Full-body strength',
    why: 'Compound lifts across the main muscle groups.',
    phases: [
      { part: 'warmup', durationS: 10 * 60, detail: 'Mobility and light warm-up sets' },
      { part: 'main', durationS: 35 * 60, detail: 'Compound lifts, 3x8 each, 2 reps in reserve' },
      { part: 'cooldown', durationS: 5 * 60, detail: 'Easy stretching' },
    ],
  },
  {
    key: 'strength-core',
    family: 'strength',
    kind: 'core and push-ups',
    intensity: 'easy',
    flush: true,
    durationS: 20 * 60,
    label: 'Core, push-ups and 90/90 unload',
    why: 'Trunk and upper-body work with no impact, then a floor unload.',
    phases: [
      { part: 'warmup', durationS: 3 * 60, detail: '4x15 s stomach vacuums' },
      {
        part: 'main',
        durationS: 7 * 60,
        detail: '3x10 slow dead bugs, 3 sets of push-ups stopping 2 reps short of failure',
      },
      { part: 'cooldown', durationS: 10 * 60, detail: '90/90 floor decompression' },
    ],
  },
  {
    key: 'mobility-flow',
    family: 'mobility',
    kind: 'mobility flow',
    intensity: 'easy',
    durationS: 20 * 60,
    label: 'Mobility flow',
    why: 'Gentle range-of-motion work for recovery.',
    phases: [
      { part: 'warmup', durationS: 5 * 60, detail: 'Joint circles, head to toe' },
      { part: 'main', durationS: 12 * 60, detail: 'Slow flow through hips, spine and shoulders' },
      { part: 'cooldown', durationS: 3 * 60, detail: 'Easy breathing lying down' },
    ],
  },
  {
    key: 'mobility-breath',
    family: 'mobility',
    kind: 'breathwork',
    intensity: 'easy',
    durationS: 15 * 60,
    label: 'Breathwork',
    why: 'Slow breathing to settle the nervous system.',
    phases: [
      { part: 'warmup', durationS: 2 * 60, detail: 'Settle in, natural breathing' },
      { part: 'main', durationS: 10 * 60, detail: 'Slow breathing, longer exhale than inhale' },
      { part: 'cooldown', durationS: 3 * 60, detail: 'Sit quietly' },
    ],
  },
  {
    key: 'walk-brisk',
    family: 'walk',
    kind: 'zone 2 walk',
    intensity: 'easy',
    flush: true,
    durationS: 40 * 60,
    label: 'Zone 2 brisk walk',
    why: 'Low-impact aerobic time at an easy heart rate.',
    phases: [
      { part: 'warmup', durationS: 5 * 60, detail: 'Easy walk, build to HR 108 bpm' },
      {
        part: 'main',
        durationS: 27 * 60,
        detail: 'Flat route at HR 108-118 bpm, cadence under 145 spm',
      },
      { part: 'cooldown', durationS: 8 * 60, detail: '90/90 floor decompression' },
    ],
  },
  {
    key: 'walk-hills',
    family: 'walk',
    kind: 'hill walk',
    intensity: 'moderate',
    durationS: 60 * 60,
    label: 'Hill walk',
    why: 'Uphill walking adds effort without impact.',
    phases: [
      { part: 'warmup', durationS: 10 * 60, detail: 'Easy walk on the flat' },
      { part: 'main', durationS: 40 * 60, detail: 'Steady uphill walking, easy on the way down' },
      { part: 'cooldown', durationS: 10 * 60, detail: 'Easy walk on the flat' },
    ],
  },
];

describe('EXPLORE_CATALOG', () => {
  it('lists the built-in ideas with exact fields, in a fixed order', () => {
    expect(EXPLORE_CATALOG).toEqual(CATALOG);
  });

  it('only walk-brisk and strength-core are flush entries', () => {
    const flush = EXPLORE_CATALOG.filter((e) => e.flush).map((e) => e.key);
    expect(flush.sort()).toEqual(['strength-core', 'walk-brisk']);
  });

  it('every entry has warm-up, main and cool-down in order, summing to its duration', () => {
    for (const entry of EXPLORE_CATALOG) {
      expect(entry.phases.map((p) => p.part)).toEqual(PART_ORDER);
      for (const phase of entry.phases) expect(phase.durationS).toBeGreaterThan(0);
      const total = entry.phases.reduce((sum, p) => sum + p.durationS, 0);
      expect(total).toBe(entry.durationS);
    }
  });
});
