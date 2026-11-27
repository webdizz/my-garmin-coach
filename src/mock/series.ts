/**
 * Deterministic pseudo-random series for mock charts. Same seed, same numbers, so tests and
 * screenshots stay stable. Ported from the arithmetic in docs/mockup/index.html.
 */
export function series(
  n: number,
  base: number,
  amp: number,
  drift: number,
  seed: number
): number[] {
  const out: number[] = [];
  let s = seed;
  for (let i = 0; i < n; i++) {
    s = (s * 9301 + 49297) % 233280;
    out.push(base + (drift * i) / n + (s / 233280 - 0.5) * amp);
  }
  return out;
}
