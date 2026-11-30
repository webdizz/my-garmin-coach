import { EXPLORE_CATALOG } from './recommend/explore';

/**
 * True when `sessionType` is an option id a pick can store: `rest`, an explore key, or a template
 * key (`family|intensity|bucket|teLabel`). Manual sessions from before GC-41 store free text, so
 * they fail this check. Pick replacement, unpick, pick lookup and matching only touch rows that pass.
 */
const TEMPLATE_KEY = /^[^|]+\|(easy|moderate|hard)\|[^|]+\|[^|]+$/;
const EXPLORE_KEYS = new Set(EXPLORE_CATALOG.map((e) => e.key));

export function isPickOptionId(sessionType: string | null): boolean {
  if (sessionType === null) return false;
  return sessionType === 'rest' || EXPLORE_KEYS.has(sessionType) || TEMPLATE_KEY.test(sessionType);
}
