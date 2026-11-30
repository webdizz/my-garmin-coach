import type { Intensity } from '@/db/schema';

export const INTENSITY_LABEL: Record<Intensity | 'rest', string> = {
  easy: 'Easy',
  moderate: 'Moderate',
  hard: 'Hard',
  rest: 'Rest',
};
