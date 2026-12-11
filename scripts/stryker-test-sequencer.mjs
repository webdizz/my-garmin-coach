// Jest test sequencer used only by Stryker (jest.stryker.config.mjs).
//
// Stryker narrows each mutant run with `testNamePattern` (the tests that cover the mutant), but Jest
// still loads every candidate test file before it skips the non-matching tests. Module loading, not
// test time, dominates a mutant run here (page tests pull in React, jsdom, the DB layer).
//
// The full runs (Stryker's dry run, and static mutants) have no `testNamePattern`: there we record
// which file holds each test's full name. A mutant run then keeps only the files with a test that
// matches the pattern, using the same regex test Jest applies, so the tests that run are the same.
// No map yet, or nothing matches: the run is left as Jest planned it.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import Sequencer from '@jest/test-sequencer';

const MAP_FILE = new URL('../.stryker-test-files.json', import.meta.url);

let cachedMap;
const loadMap = () => {
  if (cachedMap === undefined && existsSync(MAP_FILE)) {
    cachedMap = JSON.parse(readFileSync(MAP_FILE, 'utf8'));
  }
  return cachedMap;
};

export default class StrykerTestSequencer extends Sequencer {
  constructor(options) {
    super(options);
    this.pattern = options.globalConfig.testNamePattern;
  }

  async sort(tests) {
    const sorted = await super.sort(tests);
    const map = this.pattern ? loadMap() : undefined;
    if (!map) return sorted;
    const re = new RegExp(this.pattern, 'i');
    const files = new Set();
    for (const [name, paths] of Object.entries(map)) {
      if (re.test(name)) for (const p of paths) files.add(p);
    }
    const kept = sorted.filter((t) => files.has(t.path));
    return kept.length > 0 ? kept : sorted;
  }

  cacheResults(tests, results) {
    if (this.pattern) return; // mutant run: skip the per-run duration cache write
    super.cacheResults(tests, results);
    const map = { ...loadMap() };
    for (const file of results.testResults) {
      for (const t of file.testResults) {
        const paths = new Set(map[t.fullName] ?? []);
        paths.add(file.testFilePath);
        map[t.fullName] = [...paths];
      }
    }
    writeFileSync(MAP_FILE, JSON.stringify(map));
    cachedMap = map;
  }
}
