import type { Db } from '../db/client';
import { InputError } from '../db/input-error';
import { settingsRepo } from '../db/repos/settings';
import { CONTEXT_MAX_LENGTH } from './context-limits';

/**
 * Parses the free-text context the You screen sends. Empty or whitespace-only clears it (`null`).
 * Throws `InputError` naming the field only, never the submitted text (it is personal data).
 */
export function parseContext(value: unknown): string | null {
  if (typeof value !== 'string') throw new InputError('context must be a string');
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > CONTEXT_MAX_LENGTH) {
    throw new InputError(`context must be at most ${CONTEXT_MAX_LENGTH} characters`);
  }
  return trimmed;
}

/** Stores the context, or deletes the setting when `value` is `null`. */
export async function saveContext(db: Db, value: string | null): Promise<void> {
  const settings = settingsRepo(db);
  if (value === null) {
    await settings.delete('you.context');
    return;
  }
  await settings.set('you.context', value);
}
