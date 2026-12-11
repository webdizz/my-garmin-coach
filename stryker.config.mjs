// Mutation testing. Part of `npm run verify` (break threshold below fails the run). Slow, by design:
// it is the test-quality gate, not just a coverage number.
// Targets the places where a silent wrong value would hurt: parsers and unit
// conversions (grams/kg, seconds/ms, Portuguese-locale values) plus retry/slot math.
// Add parser and conversion modules to `mutate` as they land in src/.
import { availableParallelism } from 'node:os';

// Workers scale with the machine: one per core, capped at 10 (the most measured stable).
// Stryker gives half to TypeScript checkers and half to Jest runners; the checkers are the
// bottleneck, so every extra pair counts. On a 10-core / 32 GB Mac, 13 files / 1228 mutants:
// concurrency 8 took 6m54s, 10 took 4m50s, same score.
// Override with STRYKER_CONCURRENCY=<n>.
const override = Number.parseInt(process.env.STRYKER_CONCURRENCY ?? '', 10);
const concurrency =
  Number.isInteger(override) && override > 0
    ? override
    : Math.max(1, Math.min(10, availableParallelism()));

const config = {
  testRunner: 'jest',
  jest: {
    projectType: 'custom',
    configFile: 'jest.stryker.config.mjs',
    enableFindRelatedTests: true,
  },
  coverageAnalysis: 'perTest',
  buildCommand: 'node scripts/stryker-sandbox-prep.mjs',
  plugins: [
    '@stryker-mutator/jest-runner',
    '@stryker-mutator/typescript-checker',
    './scripts/stryker-ignorer.mjs',
  ],
  ignorers: ['presentation'],
  checkers: ['typescript'],
  tsconfigFile: 'tsconfig.json',
  mutate: [
    'src/**/*.ts',
    // TSX: only files that carry branching logic (10+ branch points). Presentational TSX is covered
    // by behaviour tests, not mutation. Keep this list short; move logic into .ts instead of adding here.
    'src/you/actions.tsx',
    'src/app/plan/plan-body.tsx',
    'src/app/trends/trends-body.tsx',
    'src/app/today-body.tsx',
    'src/app/you/you-body.tsx',
    'src/components/trend-chart.tsx',
    '!src/**/__tests__/**',
    '!src/**/*.test.{ts,tsx}',
    '!src/**/*.d.ts',
    // Declarative column/table definitions: verified by db:check (drizzle drift), no logic to mutate.
    '!src/db/schema.ts',
    '!src/db/auth-schema.ts',
  ],
  reporters: ['clear-text', 'progress', 'html'],
  htmlReporter: { fileName: 'reports/mutation/index.html' },
  // Calibrated on a full run at 96.89% (7,094 mutants, 54 min): break at 96 leaves 0.89 points of
  // margin; high/low keep the report colours meaningful at this level.
  thresholds: { high: 98, low: 95, break: 96 },
  concurrency,
  incremental: true,
  incrementalFile: '.stryker-cache/incremental.json',
  tempDirName: '.stryker-tmp',
  // Keep the sandbox to what tests need: faster copy, and no secrets or personal health data
  // (.env, data/, fixtures/) left behind in .stryker-tmp when a run is interrupted.
  ignorePatterns: [
    '/.env*',
    '/data',
    '/fixtures',
    '/coverage',
    '/docs',
    '/graphify-out',
    '/research_notes',
    '/public',
    '/.next',
    '/.ai-run',
    '/.claude',
    '/.pi',
    '/.superpowers',
    '/.unipi',
    '/.unipi-workspace.json',
    '/.stryker-cache',
    '/.stryker-test-files.json',
  ],
  ignoreStatic: false,
};

export default config;
