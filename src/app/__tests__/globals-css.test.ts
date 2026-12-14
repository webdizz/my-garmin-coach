import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The selected feeling pill is styled only by CSS, so the stylesheet itself is the contract here.
const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');

/** The declarations of the first rule whose selector list contains `selector`. */
function declarationsFor(selector: string): string {
  const rules = css.match(/[^{}]+\{[^{}]*\}/g) ?? [];
  const rule = rules.find((r) => r.slice(0, r.indexOf('{')).includes(selector));
  return rule ?? '';
}

describe('globals.css selected pill', () => {
  it('accents a pressed .btn (the selected feeling) with the primary colour', () => {
    const rule = declarationsFor(".btn[aria-pressed='true']");
    expect(rule).toContain('background-color: var(--color-accent)');
    expect(rule).toContain('border-color: var(--color-accent)');
  });

  it('shares that accent with the primary button, so both read as the active choice', () => {
    expect(declarationsFor('.btn-primary')).toBe(declarationsFor(".btn[aria-pressed='true']"));
  });
});
