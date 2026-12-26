/** Official Forest Garden Cozy Qalart Q emblem (clean vector, zero ghosting shadow). */
export function QalartLogo({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 320 320"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label="Qalart"
    >
      <rect width="320" height="320" rx="72" fill="#236B43" />
      <path
        d="M169.96 218.9 A84 84 0 1 1 218.2 178.4"
        fill="none"
        stroke="#CFEAD9"
        strokeWidth="34"
        strokeLinecap="butt"
      />
      <circle cx="149" cy="149" r="20.5" fill="#CFEAD9" />
      <rect x="167.4" y="167.9" width="34.2" height="34.2" rx="8" fill="#B8DDF5" />
      <polygon points="215.8,196.8 196.5,231.2 235.1,231.2" fill="#FDECA8" />
      <polygon
        points="271.6,253.55 261.15,272.2 240.25,272.2 229.8,253.55 240.25,234.9 261.15,234.9"
        fill="#F6B08E"
      />
    </svg>
  );
}
