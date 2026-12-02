import React from 'react';

export type HeraldicIconKind =
  | 'castle'
  | 'battle'
  | 'scroll'
  | 'banner'
  | 'sound'
  | 'mute'
  | 'map'
  | 'zoom-in'
  | 'zoom-out'
  | 'center'
  | 'reset'
  | 'fullscreen'
  | 'victory'
  | 'eliminated';

export const HeraldicIcon: React.FC<{ kind: HeraldicIconKind; size?: number; className?: string }> = ({
  kind,
  size = 24,
  className = '',
}) => {
  const paths: Record<HeraldicIconKind, React.ReactNode> = {
    castle: (
      <>
        <path d="M5 42V20H13V12H20V22H28V8H36V20H43V42Z" />
        <path d="M19 42V33Q24 27 29 33V42M10 20V16M40 20V16" />
      </>
    ),
    battle: (
      <>
        <path d="M9 39L34 14M14 9L39 34M7 34L14 41M34 7L41 14" />
        <path d="M30 10L38 8 40 16M10 30L8 38 16 40" />
      </>
    ),
    scroll: (
      <>
        <path d="M12 8H38V37Q34 43 29 38H12Z" />
        <path d="M12 8Q6 8 6 14T12 20M17 18H32M17 24H32M17 30H28" />
      </>
    ),
    banner: (
      <>
        <path d="M12 44V6M13 9Q29 4 41 10V29Q28 23 13 29" />
        <path d="M18 14L25 19 34 13 31 25H20Z" />
      </>
    ),
    sound: (
      <>
        <path d="M7 29H15L25 38V10L15 19H7Z" />
        <path d="M31 18Q37 24 31 30M36 13Q46 24 36 35" />
      </>
    ),
    mute: (
      <>
        <path d="M7 29H15L25 38V10L15 19H7Z" />
        <path d="M32 18L42 30M42 18L32 30" />
      </>
    ),
    map: (
      <>
        <path d="M5 12L16 7 30 12 43 7V37L31 42 17 37 5 42Z" />
        <path d="M16 7L17 37M30 12L31 42" />
      </>
    ),
    'zoom-in': (
      <>
        <circle cx="21" cy="21" r="13" />
        <path d="M31 31L43 43M21 14V28M14 21H28" />
      </>
    ),
    'zoom-out': (
      <>
        <circle cx="21" cy="21" r="13" />
        <path d="M31 31L43 43M14 21H28" />
      </>
    ),
    center: (
      <>
        <circle cx="24" cy="24" r="13" />
        <circle cx="24" cy="24" r="4" />
        <path d="M24 4V11M24 37V44M4 24H11M37 24H44" />
      </>
    ),
    reset: (
      <>
        <path d="M11 14Q17 6 28 7 41 9 43 22T34 40Q22 47 11 38" />
        <path d="M6 8V18H16" />
      </>
    ),
    fullscreen: (
      <>
        <path d="M6 18V6H18M30 6H42V18M42 30V42H30M18 42H6V30" />
      </>
    ),
    victory: (
      <>
        <path d="M10 10H38V22Q38 34 24 37 10 34 10 22Z" />
        <path d="M10 14H4Q4 26 13 27M38 14H44Q44 26 35 27M24 37V44M15 44H33" />
      </>
    ),
    eliminated: (
      <>
        <path d="M9 9L39 39M39 9L9 39" />
        <path d="M24 5L42 12V25Q42 39 24 45 6 39 6 25V12Z" />
      </>
    ),
  };
  return (
    <svg
      className={`heraldic-icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[kind]}
    </svg>
  );
};
