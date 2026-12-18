import type { TurningType } from '../../types/rc';

export interface HkRoadArrowIconProps {
  turns: TurningType[];
  height?: number;
  className?: string;
  title?: string;
}

type CanonicalTurnKey = 'S' | 'L' | 'R' | 'LR' | 'SR' | 'LS' | 'LSR';

function toCanonicalKey(turns: TurningType[]): CanonicalTurnKey {
  const set = new Set(turns);
  const hasL = set.has('L');
  const hasS = set.has('S');
  const hasR = set.has('R');
  if (hasL && hasS && hasR) return 'LSR';
  if (hasL && hasR) return 'LR';
  if (hasL && hasS) return 'LS';
  if (hasS && hasR) return 'SR';
  if (hasL) return 'L';
  if (hasR) return 'R';
  return 'S';
}

// Hong Kong TC 509 standard regulatory road-marking arrows (1017 / 1019 / 1021 / 1023 / 1025 / 1027 / 1029)
const STRAIGHT_1017_PATH =
  'M 16 2 L 20.8 17.5 L 17.8 17.5 L 18.6 40 L 13.4 40 L 14.2 17.5 L 11.2 17.5 Z';
const LEFT_1019_PATH =
  'M 18.8 40 L 19.4 18.2 Q 19.4 14.2 15.2 14.2 L 15.2 20.5 L 8.0 11.5 L 15.2 2.5 L 15.2 9.0 Q 23.0 9.0 23.0 16.2 L 24.0 40 Z';
const LEFT_RIGHT_1023_PATH =
  'M 13.4 40 L 14.2 18.8 Q 14.2 14.5 10.6 14.5 L 10.6 20.5 L 4.2 11.8 L 10.6 2.5 L 10.6 9.0 Q 14.6 9.0 16 12.2 Q 17.4 9.0 21.4 9.0 L 21.4 2.5 L 27.8 11.8 L 21.4 20.5 L 21.4 14.5 Q 17.8 14.5 17.8 18.8 L 18.6 40 Z';
const STRAIGHT_RIGHT_1025_PATH =
  'M 11.5 2 L 16.0 17.0 L 13.2 17.0 L 13.3 21.4 Q 15.8 20.2 19.4 20.4 L 19.4 16.2 L 25.2 22.8 L 19.4 29.4 L 19.4 25.0 Q 14.8 25.0 13.7 29.4 L 14.0 40 L 9.0 40 L 9.8 17.0 L 7.0 17.0 Z';
const ALL_THREE_1029_PATH =
  'M 16 2 L 20.5 16.5 L 17.7 16.5 L 17.8 21.2 Q 19.8 20.0 22.2 20.2 L 22.2 16.4 L 27.6 22.6 L 22.2 28.8 L 22.2 24.8 Q 18.6 24.8 18.0 29.0 L 18.5 40 L 13.5 40 L 14.0 29.0 Q 13.4 24.8 9.8 24.8 L 9.8 28.8 L 4.4 22.6 L 9.8 16.4 L 9.8 20.2 Q 12.2 20.0 14.2 21.2 L 14.3 16.5 L 11.5 16.5 Z';

export function HkRoadArrowIcon({
  turns,
  height = 24,
  className,
  title,
}: HkRoadArrowIconProps) {
  const key = toCanonicalKey(turns);
  const width = Math.max(8, Math.round(height * (32 / 42)));

  let path = STRAIGHT_1017_PATH;
  let mirror = false;

  if (key === 'L') {
    path = LEFT_1019_PATH;
  } else if (key === 'R') {
    path = LEFT_1019_PATH;
    mirror = true;
  } else if (key === 'LR') {
    path = LEFT_RIGHT_1023_PATH;
  } else if (key === 'SR') {
    path = STRAIGHT_RIGHT_1025_PATH;
  } else if (key === 'LS') {
    path = STRAIGHT_RIGHT_1025_PATH;
    mirror = true;
  } else if (key === 'LSR') {
    path = ALL_THREE_1029_PATH;
  }

  return (
    <svg
      viewBox="0 0 32 42"
      width={width}
      height={height}
      fill="currentColor"
      className={className}
      style={{ display: 'block', flexShrink: 0 }}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      <path d={path} transform={mirror ? 'translate(32 0) scale(-1 1)' : undefined} />
    </svg>
  );
}
