'use client';

import type { ReactNode } from 'react';

export type IconName =
  | 'menu'
  | 'search'
  | 'qr'
  | 'scan'
  | 'list'
  | 'card'
  | 'home'
  | 'users'
  | 'store'
  | 'chart'
  | 'plus'
  | 'minus'
  | 'bell'
  | 'check'
  | 'x'
  | 'end'
  | 'fw'
  | 'bk'
  | 'dn'
  | 'clock'
  | 'trash'
  | 'ban'
  | 'print'
  | 'share'
  | 'pause'
  | 'play'
  | 'box'
  | 'gear'
  | 'tv'
  | 'edit'
  | 'cam'
  | 'up'
  | 'down'
  | 'bag'
  | 'out'
  | 'mail'
  | 'moon'
  | 'globe'
  | 'vol'
  | 'vib'
  | 'torch'
  | 'copy'
  | 'star'
  | 'help'
  | 'door'
  | 'more'
  | 'ticket'
  | 'tag'
  | 'coin'
  | 'pin'
  | 'tel'
  | 'wifi'
  | 'warn'
  | 'filt'
  | 'ref'
  | 'spin'
  | 'goog'
  | 'pal';

export type FilledIconName = 'home' | 'scan' | 'store' | 'chart' | 'ticket' | 'bag';

const OUTLINE_PATHS: Record<Exclude<IconName, 'goog'>, ReactNode> = {
  menu: <path d="M4 7h16M4 12h16M4 17h10" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </>
  ),
  qr: (
    <>
      <rect x="4" y="4" width="6" height="6" rx="1.2" />
      <rect x="14" y="4" width="6" height="6" rx="1.2" />
      <rect x="4" y="14" width="6" height="6" rx="1.2" />
      <path d="M14 14h2.5v2.5M20 14v6h-6v-1.5" />
    </>
  ),
  scan: (
    <path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15M4 12h16" />
  ),
  list: (
    <>
      <rect x="4" y="4" width="16" height="4.5" rx="1.5" />
      <rect x="4" y="10.5" width="16" height="4.5" rx="1.5" />
      <rect x="4" y="16.5" width="16" height="3.5" rx="1.5" />
    </>
  ),
  card: (
    <>
      <rect x="5" y="4" width="14" height="12" rx="3" />
      <path d="M8 20h8" />
    </>
  ),
  home: <path d="M4 11.5 12 4.5l8 7V20h-5.5v-5h-5v5H4z" />,
  users: (
    <>
      <circle cx="8.5" cy="8" r="3.2" />
      <path d="M2.5 19c.4-3.4 2.7-5 6-5s5.6 1.6 6 5" />
      <path d="M15.5 5.2a3.2 3.2 0 0 1 0 5.6M17.5 14.3c2.2.5 3.7 2 4 4.7" />
    </>
  ),
  store: (
    <path d="M4 9.5 5.5 4h13L20 9.5a2.7 2.7 0 0 1-5.3.5 2.7 2.7 0 0 1-5.4 0A2.7 2.7 0 0 1 4 9.5zM5.5 13v7h13v-7" />
  ),
  chart: <path d="M5 20v-7M12 20V5M19 20v-11" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  bell: (
    <>
      <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
      <path d="M10 21h4" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  x: <path d="m6 6 12 12M18 6 6 18" />,
  end: (
    <>
      <path d="M9 7 4.5 11.5 9 16" />
      <path d="M5 11.5h9a5 5 0 0 1 5 5V18" />
    </>
  ),
  fw: <path className="fl" d="m9 5 7 7-7 7" />,
  bk: <path className="fl" d="m15 5-7 7 7 7" />,
  dn: <path d="m6 9 6 6 6-6" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  trash: <path d="M5 7h14M9 7V4.5h6V7M7 7l1 13h8l1-13" />,
  ban: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="m6.5 6.5 11 11" />
    </>
  ),
  print: (
    <>
      <path d="M7 9V4h10v5M7 17H4V9.5h16V17h-3" />
      <path d="M7 14h10v6H7z" />
    </>
  ),
  share: (
    <>
      <path d="M12 15V4M8 7.5 12 3.5l4 4" />
      <path d="M5 12v7.5h14V12" />
    </>
  ),
  pause: <path d="M8 5v14M16 5v14" />,
  play: <path d="M7 4.5 19 12 7 19.5z" />,
  box: <path d="M4 8h16v11.5H4zM3 4.5h18V8H3zM9.5 12h5" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" />
    </>
  ),
  tv: (
    <>
      <rect x="3" y="5" width="18" height="12" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </>
  ),
  edit: <path d="M5 19l1-4L16 5l3 3L9 18z" />,
  cam: (
    <>
      <path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z" />
      <circle cx="12" cy="13" r="3.4" />
    </>
  ),
  up: <path d="M12 16V5M7.5 9 12 4.5 16.5 9M5 19.5h14" />,
  down: <path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 19.5h14" />,
  bag: <path d="M5.5 8h13l1 12h-15zM9 10V7a3 3 0 0 1 6 0v3" />,
  out: <path d="M14 4H5v16h9M10 12h10M16.5 8.5 20 12l-3.5 3.5" />,
  mail: (
    <>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
      <path d="m4 7 8 6 8-6" />
    </>
  ),
  moon: <path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M4 12h16M12 4c3 2.5 3 13.5 0 16M12 4c-3 2.5-3 13.5 0 16" />
    </>
  ),
  vol: (
    <>
      <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />
      <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />
    </>
  ),
  vib: (
    <>
      <rect x="8" y="4" width="8" height="16" rx="2" />
      <path d="M4.5 9v6M19.5 9v6" />
    </>
  ),
  torch: <path d="M13 3 6 13.5h5L10 21l8-11h-5.5z" />,
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V4H4v12h4" />
    </>
  ),
  star: (
    <path d="m12 4 2.4 5.2 5.6.7-4.1 3.9 1.1 5.7-5-2.8-5 2.8 1.1-5.7L4 9.9l5.6-.7z" />
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M9.7 9.7c.2-1.3 1.1-2 2.4-2 1.4 0 2.4.8 2.4 2.1 0 1.7-2.5 1.8-2.5 3.7M12 16.3v.2" />
    </>
  ),
  door: <path d="M6 20V4h9v16M3.5 20h17M15 6h3.5v14M12 12v.5" />,
  more: <path d="M5 12h.1M12 12h.1M19 12h.1" strokeWidth={3.5} />,
  ticket: (
    <>
      <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h15A1.5 1.5 0 0 1 21 7.5V10a2 2 0 0 0 0 4v2.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5V14a2 2 0 0 0 0-4z" />
      <path d="M14 9.5v5" />
    </>
  ),
  tag: (
    <>
      <path d="M4 4h8l8 8-8 8-8-8z" />
      <path d="M8.5 8.5v.1" strokeWidth={3} />
    </>
  ),
  coin: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M14.5 9.5c-.5-1-1.4-1.3-2.5-1.3-1.4 0-2.5.6-2.5 1.9 0 2.6 5.2 1.1 5.2 3.9 0 1.3-1.2 1.9-2.7 1.9-1.3 0-2.3-.5-2.7-1.5M12 6.5v11" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s6.5-6 6.5-11a6.5 6.5 0 0 0-13 0c0 5 6.5 11 6.5 11z" />
      <circle cx="12" cy="10" r="2.3" />
    </>
  ),
  tel: (
    <path d="M6 4h3l1.5 4.5L8.5 10a12 12 0 0 0 5.5 5.5l1.5-2L20 15v3c0 1.2-.9 2-2 2C11 20 4 13 4 6c0-1.1.8-2 2-2z" />
  ),
  wifi: <path d="M3.5 9.5a12.5 12.5 0 0 1 17 0M6.5 13a8 8 0 0 1 11 0M9.5 16.3a3.7 3.7 0 0 1 5 0M12 19.5v.1" />,
  warn: (
    <>
      <path d="M12 4 21 19.5H3z" />
      <path d="M12 10v4.5M12 17v.1" />
    </>
  ),
  filt: <path d="M4 7h16M7 12h10M10 17h4" />,
  ref: (
    <>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.3-5.4" />
      <path d="M19.8 3.5v4h-4" />
    </>
  ),
  spin: <path d="M12 4a8 8 0 1 1-8 8" />,
  pal: (
    <>
      <path d="M12 4a8 8 0 0 0 0 16c1.5 0 1.8-1 1.3-2-.6-1.2.2-2.5 1.6-2.5H17a3 3 0 0 0 3-3C20 7.5 16.4 4 12 4z" />
      <path d="M8 11v.1M11 7.8v.1M15 8.5v.1" strokeWidth={2.8} />
    </>
  ),
};

const FILLED_PATHS: Record<FilledIconName, ReactNode> = {
  home: <path d="M3 11.2 12 3.5l9 7.7V21h-7v-5.5h-4V21H3z" />,
  scan: (
    <path
      fillRule="evenodd"
      d="M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zm1 4v3h2V9h1V7zm7 0v2h1v1h2V7zM6.5 11.2v1.6h11v-1.6zM7 14v3h3v-2H9v-1zm8 0v1h-1v2h3v-3z"
    />
  ),
  store: (
    <path d="M5.2 3h13.6L21 9.3a3 3 0 0 1-5 2.2 3 3 0 0 1-4 0 3 3 0 0 1-4 0 3 3 0 0 1-5-2.2zM4.5 14h15v7h-15z" />
  ),
  chart: <path d="M3 12h4.5v9H3zM9.8 3h4.5v18H9.8zM16.5 8H21v13h-4.5z" />,
  ticket: (
    <path
      fillRule="evenodd"
      d="M2.5 7.5A2.5 2.5 0 0 1 5 5h14a2.5 2.5 0 0 1 2.5 2.5V10a2 2 0 0 0 0 4v2.5A2.5 2.5 0 0 1 19 19H5a2.5 2.5 0 0 1-2.5-2.5V14a2 2 0 0 0 0-4zM13.5 9v6H15V9z"
    />
  ),
  bag: (
    <path d="M9 8V7a3 3 0 0 1 6 0v1h3.7l1.3 13H4L5.3 8zm1.8 0h2.4V7a1.2 1.2 0 0 0-2.4 0z" />
  ),
};

export interface IconProps {
  name: IconName;
  filled?: boolean;
  className?: string;
}

export function Icon({ name, filled = false, className = '' }: IconProps) {
  if (name === 'goog') {
    return (
      <svg
        className={`i goo${className ? ` ${className}` : ''}`}
        viewBox="0 0 48 48"
        aria-hidden="true"
      >
        <path
          fill="#EA4335"
          d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.2 5.5-4.8 7.2l7.7 6C44.4 38 47 31.9 47 24.6z"
        />
        <path
          fill="#FBBC05"
          d="M10.5 28.6a14.5 14.5 0 0 1 0-9.2l-8-6.2a24 24 0 0 0 0 21.6z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-4.9 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-8 6.2C6.5 42.6 14.6 48 24 48z"
        />
      </svg>
    );
  }

  const useFilled = filled && name in FILLED_PATHS;
  const content = useFilled
    ? FILLED_PATHS[name as FilledIconName]
    : OUTLINE_PATHS[name];

  return (
    <svg
      className={`i${useFilled ? ' f' : ''}${className ? ` ${className}` : ''}`}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      {content}
    </svg>
  );
}
