// Where a minute of the day is drawn. The hours outside the visible window (ui.hours, 8:00–24:00 by default) shrink
// into a thin band at the top and the bottom; while the window is being edited, all 24 hours are drawn evenly.

import { ui } from './ui.svelte';

/** How tall a hidden stretch of the day is drawn, px. */
export const BAND = 16;

export interface Scale {
  /** Pixels from the top of the day to a minute. */
  y(min: number): number;
  /** The minute at a height, the inverse of y. */
  min(y: number): number;
  height: number;
  /** The visible window in minutes; 0 and 1440 when nothing is hidden. */
  from: number;
  to: number;
}

export function makeScale(ppm: number, from: number, to: number): Scale {
  const top = from > 0 ? BAND : 0;
  const mid = (to - from) * ppm;
  const bottom = to < 1440 ? BAND : 0;
  return {
    from,
    to,
    height: top + mid + bottom,
    y(m) {
      if (m <= from) return from > 0 ? (m / from) * BAND : 0;
      if (m <= to) return top + (m - from) * ppm;
      return top + mid + ((m - to) / (1440 - to)) * BAND;
    },
    min(y) {
      if (y <= top) return top ? (Math.max(0, y) / top) * from : from;
      if (y <= top + mid) return from + (y - top) / ppm;
      return bottom ? Math.min(1440, to + ((y - top - mid) / bottom) * (1440 - to)) : to;
    },
  };
}

/** The scale the time strips use now, for a given number of pixels per minute. */
export function currentScale(ppm: number): Scale {
  return ui.editingHours ? makeScale(ppm, 0, 1440) : makeScale(ppm, ui.hours.from, ui.hours.to);
}

/** 8, 8:30, 24: a time of day on the scale, without zero minutes. */
export function fmtHour(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}:${String(m).padStart(2, '0')}` : String(h);
}
