/** Icônes au trait du design system (remplacent les emojis). */
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { colors } from '@theme';

const PATHS = {
  back: 'M15 5l-7 7 7 7',
  chevron: 'M9 5l7 7-7 7',
  down: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  check: 'M5 12l5 5 9-10',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4',
  pin: 'M12 21s7-6 7-11a7 7 0 10-14 0c0 5 7 11 7 11zM12 8a2 2 0 100 4 2 2 0 000-4z',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3 3 0 100 6 3 3 0 000-6z',
  image: 'M4 4h16v16H4zM4 18l5-5 4 4 3-3 4 4M9 8a1.5 1.5 0 100 3 1.5 1.5 0 000-3z',
  user: 'M12 4a4 4 0 100 8 4 4 0 000-8zM4 21c1-4 4-6 8-6s7 2 8 6',
  bag: 'M5 8h14l-1 13H6zM9 8a3 3 0 016 0',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19',
  cloud: 'M7 18h10a4 4 0 000-8 6 6 0 00-11.500 1.500A3.300 3.300 0 007 18z',
  cloudSun: 'M8 3v2M3 8h2M4.500 4.500L6 6M12.500 6.500A4 4 0 006 10M8 20h9a3.500 3.500 0 000-7 5 5 0 00-9.500 1A3 3 0 008 20z',
  rain: 'M7 15h10a4 4 0 000-8 6 6 0 00-11.500 1.500A3.300 3.300 0 007 15zM8 18l-1 3M12 18l-1 3M16 18l-1 3',
  storm: 'M7 14h10a4 4 0 000-8 6 6 0 00-11.500 1.500A3.300 3.300 0 007 14zM12 15l-2 4h4l-2 4',
  fog: 'M4 8h16M4 12h12M8 16h12M4 20h12',
  alert: 'M12 4L2.5 20h19zM12 10v4M12 17v.5',
  doc: 'M14 3H6v18h12V7zM14 3v4h4M9 12h6M9 16h6',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  store: 'M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9h16M10 20v-5h4v5',
  book: 'M4 5c3-1 6 0 8 2 2-2 5-3 8-2v14c-3-1-6 0-8 2-2-2-5-3-8-2zM12 7v14',
  gear: 'M12 9a3 3 0 100 6 3 3 0 000-6zM12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1',
} as const;

export type IconName = keyof typeof PATHS;

interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export const Icon: React.FC<IconProps> = ({
  name,
  size = 24,
  color = colors.text.primary,
  strokeWidth = 2,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d={PATHS[name]}
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

/** Code icône OpenWeather → icône du design system */
export function weatherIconName(code: string): IconName {
  if (code.includes('01')) return 'sun';
  if (code.includes('02')) return 'cloudSun';
  if (code.includes('09') || code.includes('10')) return 'rain';
  if (code.includes('11')) return 'storm';
  if (code.includes('50')) return 'fog';
  return 'cloud';
}
