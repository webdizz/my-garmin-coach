import type { DurationBucket } from './classify';
import type { Template } from './library';

const INTENSITY_LABEL = { easy: 'Easy', moderate: 'Moderate', hard: 'Hard' } as const;

/** "Short" and "Long" get a word, "medium" stays bare. Reads as "Short easy run · 25 min". */
const BUCKET_LABEL: Readonly<Record<DurationBucket, string>> = {
  short: 'Short',
  medium: '',
  long: 'Long',
};

/** Minutes rounded to the nearest 5, or hours with one decimal once over 90 min. */
export function formatDuration(seconds: number): string {
  const minutes = seconds / 60;
  if (minutes > 90) {
    const hours = Math.round((minutes / 60) * 10) / 10;
    return `${hours} h`;
  }
  return `${Math.round(minutes / 5) * 5} min`;
}

/** Garmin `AEROBIC_BASE` -> `aerobic base`. */
function teLabelWords(teLabel: string): string {
  return teLabel.replace(/_/g, ' ').toLowerCase();
}

/** Base label without the disambiguating suffix, e.g. "Short easy run · 25 min". */
function baseLabel(t: Template): string {
  const intensity = INTENSITY_LABEL[t.intensity];
  const bucketWord = BUCKET_LABEL[t.bucket];
  // Family keys are lower-case with `_` between words, e.g. `open_water` -> `open water`.
  const family = t.family.replace(/_/g, ' ').toLowerCase();
  const head = bucketWord
    ? `${bucketWord} ${intensity.toLowerCase()} ${family}`
    : `${intensity} ${family}`;
  return `${head.charAt(0).toUpperCase()}${head.slice(1)} · ${formatDuration(t.medianDurationS)}`;
}

/**
 * Human label for one template, e.g. "Easy run · 45 min". The duration is the median of the group.
 * Two templates can share this text, so use `templateLabels` when labelling a whole list.
 */
export function templateLabel(t: Template): string {
  return baseLabel(t);
}

/**
 * Labels for a whole library, keyed by `Template.key`, guaranteed unique within the list.
 * Collisions are resolved in two passes: first by adding the Garmin training-effect label
 * (e.g. "Easy run · 45 min (aerobic base)"), then by a numeric suffix if the texts still match.
 * Order of the input decides the numbering, so pass the list in the order it is shown.
 */
export function templateLabels(templates: readonly Template[]): Map<string, string> {
  const baseTexts = templates.map((t) => ({ key: t.key, teLabel: t.teLabel, text: baseLabel(t) }));
  const baseCounts = countOf(baseTexts.map((b) => b.text));
  const withTe = baseTexts.map((b) => {
    const needsTe = (baseCounts.get(b.text) ?? 0) > 1 && b.teLabel !== null;
    const text = needsTe ? `${b.text} (${teLabelWords(b.teLabel as string)})` : b.text;
    return { key: b.key, text };
  });

  // Numbering by first occurrence: a text seen once keeps its plain form, repeats get `#n`.
  const seen = new Map<string, number>();
  const result = new Map<string, string>();
  for (const { key, text } of withTe) {
    const n = (seen.get(text) ?? 0) + 1;
    seen.set(text, n);
    result.set(key, n === 1 ? text : `${text} #${n}`);
  }
  return result;
}

function countOf(texts: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const text of texts) counts.set(text, (counts.get(text) ?? 0) + 1);
  return counts;
}
