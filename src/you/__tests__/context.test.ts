/** @jest-environment node */
import { createTestDb } from '@/db/testing';
import { settingsRepo } from '@/db/repos/settings';
import { InputError } from '@/db/input-error';
import { CONTEXT_MAX_LENGTH } from '../context-limits';
import { parseContext, saveContext } from '../context';

describe('parseContext', () => {
  it('rejects anything that is not a JSON string', () => {
    expect(() => parseContext(undefined)).toThrow(new InputError('context must be a string'));
    expect(() => parseContext(null)).toThrow(new InputError('context must be a string'));
    expect(() => parseContext(42)).toThrow(new InputError('context must be a string'));
    expect(() => parseContext(['a'])).toThrow(new InputError('context must be a string'));
    expect(() => parseContext({ text: 'a' })).toThrow(new InputError('context must be a string'));
  });

  it('returns null for an empty or whitespace-only string (clear)', () => {
    expect(parseContext('')).toBeNull();
    expect(parseContext('   \n\t  ')).toBeNull();
  });

  it('accepts exactly the cap and rejects one character more', () => {
    expect(CONTEXT_MAX_LENGTH).toBe(4000);
    const atCap = 'a'.repeat(CONTEXT_MAX_LENGTH);
    expect(parseContext(atCap)).toBe(atCap);
    expect(() => parseContext(`${atCap}a`)).toThrow(
      new InputError('context must be at most 4000 characters')
    );
  });

  it('measures the cap after trimming', () => {
    const atCap = 'b'.repeat(CONTEXT_MAX_LENGTH);
    expect(parseContext(`   ${atCap}  `)).toBe(atCap);
  });

  it('trims leading and trailing whitespace only', () => {
    expect(parseContext('  hello  ')).toBe('hello');
  });

  it('keeps interior newlines verbatim', () => {
    expect(parseContext('  line one\nline two\n\nline three  ')).toBe(
      'line one\nline two\n\nline three'
    );
  });

  it('does not echo the submitted text in the error message', () => {
    const secret = 'my private knee history';
    expect(() => parseContext(['x', secret])).toThrow(InputError);
    try {
      parseContext('z'.repeat(CONTEXT_MAX_LENGTH + 1) + secret);
      throw new Error('expected parseContext to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(InputError);
      expect((err as Error).message).not.toContain(secret);
      expect((err as Error).message).not.toContain('zzz');
    }
  });
});

describe('saveContext', () => {
  it('stores the value under you.context, and deletes it when cleared', async () => {
    const db = await createTestDb();
    const settings = settingsRepo(db);

    await saveContext(db, 'Training for a half marathon.');
    expect(await settings.get('you.context')).toBe('Training for a half marathon.');

    await saveContext(db, null);
    expect(await settings.get('you.context')).toBeUndefined();
  });
});
