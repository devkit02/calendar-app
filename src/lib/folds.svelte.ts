// What is folded on the Tasks screen, kept per device: sections, groups of categories, sub-tasks.
// The set holds what differs from its default: a section of what is done is folded until opened.

import { SvelteSet } from 'svelte/reactivity';

const KEY = 'calendar.folds';

function load(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export const flips = new SvelteSet<string>(load());

export function isOpen(key: string, byDefault = true): boolean {
  return byDefault !== flips.has(key);
}

export function flip(key: string): void {
  if (flips.has(key)) flips.delete(key);
  else flips.add(key);
  localStorage.setItem(KEY, JSON.stringify([...flips]));
}
