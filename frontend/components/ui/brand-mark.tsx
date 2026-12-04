/**
 * Original mark: a shield containing three linked nodes, meaning a registered chain of records.
 * Decorative only (aria-hidden); the product name next to it carries the meaning.
 */
export function BrandMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false" className={className}>
      <defs>
        <linearGradient id="brand-grad" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#1e3a66" />
          <stop offset="1" stopColor="#7c5cf6" />
        </linearGradient>
      </defs>
      <path
        d="M16 2.5 27 6.6v8.4c0 6.6-4.6 12.2-11 14.5C9.6 27.2 5 21.6 5 15V6.6L16 2.5Z"
        fill="url(#brand-grad)"
      />
      <path d="M11.5 12.5 16 20l4.5-7.5" fill="none" stroke="#ffffff" strokeWidth="1.6" strokeLinejoin="round" strokeOpacity="0.9" />
      <circle cx="11.5" cy="12.5" r="2.1" fill="#ffffff" />
      <circle cx="16" cy="20" r="2.1" fill="#ffffff" />
      <circle cx="20.5" cy="12.5" r="2.1" fill="#ffffff" />
    </svg>
  );
}
