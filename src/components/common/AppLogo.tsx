import React, { useId } from 'react';

interface AppLogoProps {
  className?: string;
  monochrome?: boolean;
}

export const AppLogo: React.FC<AppLogoProps> = ({
  className = 'w-10 h-10',
  monochrome = false,
}) => {
  const rawId = useId().replace(/:/g, '');
  const bgId = `posBg_${rawId}`;
  const emId = `posEm_${rawId}`;
  const stId = `posSt_${rawId}`;
  const amId = `posAm_${rawId}`;

  if (monochrome) {
    return (
      <svg
        viewBox="0 0 512 512"
        className={className}
        aria-hidden="true"
        fill="none"
      >
        <path
          d="M256 76 L412 166 L412 346 L256 436 L100 346 L100 166 Z"
          stroke="currentColor"
          strokeWidth="26"
          strokeLinejoin="round"
        />
        <rect
          x="174"
          y="162"
          width="164"
          height="188"
          rx="24"
          stroke="currentColor"
          strokeWidth="22"
        />
        <path
          d="M214 218 L240 244 L298 192"
          stroke="currentColor"
          strokeWidth="22"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="200" y="274" width="32" height="18" rx="4" fill="currentColor" />
        <rect x="242" y="274" width="32" height="18" rx="4" fill="currentColor" />
        <rect x="284" y="274" width="32" height="18" rx="4" fill="currentColor" />
        <rect x="200" y="304" width="32" height="18" rx="4" fill="currentColor" />
        <rect x="242" y="304" width="32" height="18" rx="4" fill="currentColor" />
        <rect x="284" y="304" width="32" height="18" rx="4" fill="currentColor" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 512 512"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#142d6e" />
          <stop offset="55%" stopColor="#0b1a42" />
          <stop offset="100%" stopColor="#060f26" />
        </linearGradient>
        <linearGradient id={emId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="50%" stopColor="#10b981" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
        <linearGradient id={stId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </linearGradient>
        <linearGradient id={amId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
      </defs>

      <rect x="16" y="16" width="480" height="480" rx="112" fill={`url(#${bgId})`} />
      <rect
        x="20"
        y="20"
        width="472"
        height="472"
        rx="108"
        fill="none"
        stroke={`url(#${emId})`}
        strokeOpacity="0.65"
        strokeWidth="6"
      />

      <path
        d="M256 84 L405 170 L405 342 L256 428 L107 342 L107 170 Z"
        fill="#0f2354"
        stroke={`url(#${stId})`}
        strokeWidth="18"
        strokeLinejoin="round"
      />
      <path
        d="M256 112 L381 184 L381 328 L256 400 L131 328 L131 184 Z"
        fill="#0a1738"
        stroke="#10b981"
        strokeOpacity="0.6"
        strokeWidth="4"
        strokeLinejoin="round"
      />

      <rect x="170" y="162" width="172" height="188" rx="26" fill={`url(#${stId})`} />
      <rect x="190" y="182" width="132" height="66" rx="12" fill="#08122e" />
      <path
        d="M214 216 L236 236 L278 194"
        fill="none"
        stroke={`url(#${emId})`}
        strokeWidth="13"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="300" cy="202" r="8" fill={`url(#${amId})`} />

      <rect x="192" y="266" width="36" height="22" rx="6" fill="#0f2354" fillOpacity="0.88" />
      <rect x="238" y="266" width="36" height="22" rx="6" fill="#0f2354" fillOpacity="0.88" />
      <rect x="284" y="266" width="36" height="22" rx="6" fill={`url(#${emId})`} />

      <rect x="192" y="300" width="36" height="22" rx="6" fill="#0f2354" fillOpacity="0.88" />
      <rect x="238" y="300" width="36" height="22" rx="6" fill="#0f2354" fillOpacity="0.88" />
      <rect x="284" y="300" width="36" height="22" rx="6" fill={`url(#${amId})`} />

      <g transform="translate(364, 118)">
        <circle cx="0" cy="0" r="46" fill={`url(#${emId})`} stroke="#08122e" strokeWidth="8" />
        <path
          d="M-16 16 L4 -4 C2 -11 5 -18 11 -22 C16 -25 22 -24 26 -21 L17 -12 L22 -7 L31 -16 C34 -11 33 -5 29 0 C25 6 18 9 11 7 L-9 27 C-12 30 -17 30 -20 27 C-23 24 -23 19 -20 16 Z"
          fill="#ffffff"
          transform="translate(-4.5, -2.5) scale(0.92)"
        />
      </g>
    </svg>
  );
};
