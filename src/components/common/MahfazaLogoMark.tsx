import { useId } from 'react';

interface MahfazaLogoMarkProps {
  className?: string;
  size?: number;
  title?: string;
}

/**
 * Official Mahfaza.co Koçluk Brand Emblem
 * Diagonal deep-teal (#0B6E75) to vibrant emerald (#14B881) squircle with centered geometric white "M".
 */
export function MahfazaLogoMark({
  className = 'w-9 h-9',
  size,
  title = 'Mahfaza.co Koçluk',
}: MahfazaLogoMarkProps) {
  const gradientId = useId();

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      role="img"
      aria-label={title}
      className={className}
    >
      <defs>
        <linearGradient
          id={gradientId}
          x1="4"
          y1="60"
          x2="60"
          y2="4"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#0B6E75" />
          <stop offset="100%" stopColor="#14B881" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="14" fill={`url(#${gradientId})`} />
      <path
        d="M16 47V17H23.5L32 31.2L40.5 17H48V47H41.2V28.4L34.1 39.8H29.9L22.8 28.4V47H16Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}
