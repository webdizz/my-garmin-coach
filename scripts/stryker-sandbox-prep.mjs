// Runs inside Stryker's sandbox copy (buildCommand), never in the real repo.
// perTest coverage needs Stryker's wrapped Jest environments, but per-file
// `@jest-environment` docblocks override config. Rewrite them in the sandbox only.
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

if (!process.cwd().includes('.stryker-tmp')) {
  console.error('stryker-sandbox-prep: refusing to run outside the Stryker sandbox');
  process.exit(1);
}

const MAP = { node: 'node', jsdom: 'jsdom' };
let changed = 0;
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.test\.tsx?$/.test(name)) {
      const src = readFileSync(p, 'utf8');
      const out = src.replace(
        /@jest-environment (node|jsdom)\b/,
        (_, e) => `@jest-environment @stryker-mutator/jest-runner/jest-env/${MAP[e]}`
      );
      if (out !== src) {
        writeFileSync(p, out);
        changed++;
      }
    }
  }
};
walk('src');
console.log(`stryker-sandbox-prep: rewrote ${changed} test docblock(s)`);
