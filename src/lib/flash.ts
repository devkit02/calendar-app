// «Сегодня» shows where today is: its column lights up and fades out, its date pulses.

/** Once the day is drawn: after a change of week the router redraws it a few frames later. */
export async function whenShown(date: string): Promise<void> {
  for (let i = 0; i < 30 && !document.querySelector(`[data-flash="${date}"]`); i++) {
    await new Promise((r) => requestAnimationFrame(r));
  }
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Light up the day's column (every element marked data-flash with it) and pulse its date (data-day-num). */
export function flashDay(date: string) {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-flash="${date}"]`)) {
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    const glow = document.createElement('div');
    glow.className = 'day-flash';
    el.append(glow);
    glow
      .animate([{ opacity: 0 }, { opacity: 1, offset: 0.18 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }], {
        duration: reduced() ? 900 : 1400,
        easing: 'ease-out',
      })
      .finished.finally(() => glow.remove());
  }
  if (reduced()) return;
  for (const el of document.querySelectorAll<HTMLElement>(`[data-day-num="${date}"]`)) {
    el.animate(
      [
        { transform: 'scale(1)', boxShadow: '0 0 0 0 color-mix(in srgb, var(--now) 55%, transparent)' },
        { transform: 'scale(1.18)', boxShadow: '0 0 0 6px color-mix(in srgb, var(--now) 25%, transparent)', offset: 0.35 },
        { transform: 'scale(1)', boxShadow: '0 0 0 12px transparent' },
      ],
      { duration: 700, easing: 'ease-out' },
    );
  }
}
