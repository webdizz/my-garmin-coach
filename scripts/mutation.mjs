// Mutation runner. Modes:
//   node scripts/mutation.mjs            full run, incremental (cache in .stryker-cache)
//   node scripts/mutation.mjs --changed  only src files changed (staged + unstaged vs HEAD)
import { execFileSync, spawnSync } from 'node:child_process';

const changedMode = process.argv.includes('--changed');
const args = ['stryker', 'run'];

if (changedMode) {
  const git = (a) => {
    try {
      return execFileSync('git', a, { encoding: 'utf8' }).split('\n').filter(Boolean);
    } catch {
      return [];
    }
  };
  const files = new Set(git(['diff', '--name-only', '--diff-filter=d', 'HEAD']));
  const mutable = [...files].filter(
    (f) =>
      /^src\/.*\.tsx?$/.test(f) &&
      !/__tests__\/|\.test\.tsx?$|\.d\.ts$|src\/db\/(auth-)?schema\.ts$|src\/components\/mock-/.test(
        f
      )
  );
  if (mutable.length === 0) {
    console.log('mutation: no mutable source files changed, skipping');
    process.exit(0);
  }
  console.log(`mutation: ${mutable.length} changed file(s)`);
  args.push('--mutate', mutable.join(','));
}

const res = spawnSync('npx', args, { stdio: 'inherit' });
process.exit(res.status ?? 1);
