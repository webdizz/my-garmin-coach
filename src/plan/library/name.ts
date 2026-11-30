import type { DurationBucket } from './classify';
import type { Template } from './library';

/** Only families `sportFamily` can emit (see sport.ts). Anything else gets the generic formatter. */
const FAMILY_LABEL: Readonly<Record<string, string>> = {
  run: 'Run',
  ride: 'Ride',
  swim: 'Swim',
  strength: 'Strength',
  walk: 'Walk',
  mobility: 'Mobility',
  other: 'Other',
};

const INTENSITY_LABEL = { easy: 'Easy', moderate: 'Moderate', hard: 'Hard' } as const;

/** "Short" and "Long" get a word, "medium" stays bare. Reads as "Short easy run · 25 min". */
const BUCKET_LABEL: Readonly<Record<DurationBucket, string>> = {
  short: 'Short',
  medium: '',
  long: 'Long',
};

/** Raw family key as a label, e.g. `open_water` -> `Open water`. */
function familyName(family: string): string {
  return FAMILY_LABEL[family] ?? family.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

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
  const family = familyName(t.family).toLowerCase();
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
  const base = new Map(templates.map((t) => [t.key, baseLabel(t)]));
  const countOf = (texts: Map<string, string>) => {
    const counts = new Map<string, number>();
    for (const text of texts.values()) counts.set(text, (counts.get(text) ?? 0) + 1);
    return counts;
  };

  const withTe = new Map<string, string>();
  const baseCounts = countOf(base);
  for (const t of templates) {
    const text = base.get(t.key) ?? '';
    const needsTe = (baseCounts.get(text) ?? 0) > 1 && t.teLabel !== null;
    withTe.set(t.key, needsTe ? `${text} (${teLabelWords(t.teLabel as string)})` : text);
  }

  const teCounts = countOf(withTe);
  const seen = new Map<string, number>();
  const result = new Map<string, string>();
  for (const t of templates) {
    const text = withTe.get(t.key) ?? '';
    if ((teCounts.get(text) ?? 0) <= 1) {
      result.set(t.key, text);
      continue;
    }
    const n = (seen.get(text) ?? 0) + 1;
    seen.set(text, n);
    result.set(t.key, n === 1 ? text : `${text} #${n}`);
  }
  return result;
}
