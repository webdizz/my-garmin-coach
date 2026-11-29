/** Baseline brand mark: today's trace lifting off a dashed personal baseline. 32-unit grid. */
export function BaselineMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="#11161b" />
      <path
        d="M6 21.5h20"
        stroke="#5a6875"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="2.5 3"
      />
      <path
        d="M6 19.5 11.5 19.5 15 15 18.5 18 22.5 11.5"
        fill="none"
        stroke="#c4f24a"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="23.5" cy="10.5" r="3" fill="#c4f24a" />
    </svg>
  );
}
