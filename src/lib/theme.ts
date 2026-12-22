// The colour theme: as the system has it, or always light or dark. Kept per device. index.html applies the saved
// choice before the first paint, so the page doesn't flash in the other theme.

export type Theme = 'system' | 'light' | 'dark';

const KEY = 'calendar.theme';
const BG = { light: '#f2f2f7', dark: '#000000' };
const media = matchMedia('(prefers-color-scheme: dark)');

export function loadTheme(): Theme {
  const t = localStorage.getItem(KEY);
  return t === 'light' || t === 'dark' ? t : 'system';
}

export function applyTheme(t: Theme): void {
  const dark = t === 'dark' || (t === 'system' && media.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  // The status bar's colour: by the system's theme, or the chosen one for both.
  for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const forDark = m.media.includes('dark');
    m.content = t === 'system' ? BG[forDark ? 'dark' : 'light'] : BG[dark ? 'dark' : 'light'];
  }
}

export function saveTheme(t: Theme): void {
  if (t === 'system') localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, t);
  applyTheme(t);
}

// The system switching between light and dark, for example by the time of day.
media.addEventListener('change', () => applyTheme(loadTheme()));
