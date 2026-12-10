// Stryker ignorer plugin: skips mutants that only change presentation (JSX attribute
// strings such as className, and strings passed to class-name helpers). Tests do not
// assert on Tailwind classes, so those mutants survive or burn time without signal.
import { PluginKind, declareClassPlugin } from '@stryker-mutator/api/plugin';

const CLASS_HELPERS = new Set(['cn', 'clsx', 'classNames', 'cva', 'twMerge']);

class PresentationIgnorer {
  shouldIgnore(path) {
    for (let p = path; p; p = p.parentPath) {
      if (p.node.type === 'JSXAttribute') return 'JSX attribute (presentation only)';
      if (
        p.node.type === 'CallExpression' &&
        p.node.callee.type === 'Identifier' &&
        CLASS_HELPERS.has(p.node.callee.name)
      ) {
        return 'class-name helper (presentation only)';
      }
      if (p.node.type === 'Program') break;
    }
    return undefined;
  }
}

export const strykerPlugins = [
  declareClassPlugin(PluginKind.Ignore, 'presentation', PresentationIgnorer),
];
