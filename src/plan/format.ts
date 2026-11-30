import { INTENSITIES, type Intensity } from '@/db/schema';

/** Intensity as the form uses it: '' means "not set". */
export type FormIntensity = Intensity | '';

export const INTENSITY_LABEL: Record<Intensity, string> = {
  easy: 'Easy',
  moderate: 'Moderate',
  hard: 'Hard',
};

export const INTENSITY_OPTIONS: readonly Intensity[] = INTENSITIES;

/** Parses a value from a select; anything that is not a known intensity becomes "not set". */
export function parseFormIntensity(value: string): FormIntensity {
  return (INTENSITIES as readonly string[]).includes(value) ? (value as Intensity) : '';
}
