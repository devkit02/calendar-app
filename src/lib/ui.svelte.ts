// Interface state: the open sheet, the context menu, a question, the planning tray, the item waiting for a slot, toasts.

import type { Category, Item } from './model';
import type { Slot } from './actions';
import type { Preview } from './day';
import { primeKeyboard } from './keyboard';

/** How long «Вернуть» stays on screen, ms. */
export const UNDO_MS = 6000;

/** A question with buttons over everything, e.g. which occurrences of a series to delete. */
export interface Dialog {
  text: string;
  note?: string;
  /** Where the pointer was, on a computer: the question opens right there, not in the middle of the screen. */
  at?: Point;
  buttons: { label: string; danger?: boolean; run: () => void }[];
}

/** Where on the screen something is, e.g. the block a card opens beside. */
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Toast {
  text: string;
  /** «Вернуть»: takes the action back while it hasn't been sent. */
  undo?: () => void;
}

export type SheetState =
  /** An item in its card, beside what was tapped (anchor). A meeting of the work calendar is only shown. */
  | { kind: 'item'; item: Item; anchor?: Rect }
  /** A new item at a slot: its card stands beside the new block. From a list's «+» (again): beside the button, and
   * Enter saves the item and clears the card for the next one. */
  | { kind: 'new'; slot: Slot; category?: string; parent?: string; anchor?: Rect; again?: boolean }
  | { kind: 'category'; category: Category | null }
  /** A tag: rename it or take it off everything. */
  | { kind: 'tag'; tag: string };

const PANEL_KEY = 'calendar.panel';
const HOURS_KEY = 'calendar.hours';

/** The hours the time strips show in full, in minutes: the rest shrinks into a thin band. Kept per device. */
function loadHours(): { from: number; to: number } {
  try {
    const h = JSON.parse(localStorage.getItem(HOURS_KEY) ?? '');
    if (h.from >= 0 && h.to <= 1440 && h.to - h.from >= 60) return { from: h.from, to: h.to };
  } catch {
    // Nothing saved yet.
  }
  return { from: 8 * 60, to: 24 * 60 };
}

class UI {
  sheet = $state<SheetState | null>(null);
  /** The new item while its quick card is open: drawn in the day at its time, or as a chip of the all-day row for
   * its days, with the title as it is typed. */
  ghost = $state<{ date: string; start: string; end: string; allDay: boolean; days: number; title: string; category: string } | null>(null);
  /** The item of the open card as the card has it: the day shows it so before it is saved. */
  preview = $state<Preview | null>(null);
  toast = $state<Toast | null>(null);
  dialog = $state<Dialog | null>(null);
  /** The context menu of a block: right click on a computer. */
  menu = $state<{ item: Item; x: number; y: number } | null>(null);
  /** The planning tray on the phone, the side panel on a computer. */
  planning = $state(localStorage.getItem(PANEL_KEY) === '1');
  /** The list the tray shows. */
  planCategory = $state('inbox');
  /** A list item picked in the tray on the phone: the next tap on the day puts it there. */
  armed = $state<Item | null>(null);
  hours = $state(loadHours());
  /** The visible hours are being chosen: the strips show the whole day with two handles. */
  editingHours = $state(false);
  /** A computer screen: the week. Narrower: the day. */
  wide = $state(false);
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const mq = window.matchMedia('(min-width: 900px)');
    this.wide = mq.matches;
    mq.addEventListener('change', () => (this.wide = mq.matches));
  }

  /** from: the element tapped, or where it was; the card opens beside it on a computer. */
  openItem(item: Item, from?: Element | Rect | null): void {
    const r = from instanceof Element ? from.getBoundingClientRect() : from;
    this.sheet = { kind: 'item', item, anchor: r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : undefined };
  }

  /** Call in the tap itself: the title field gets the keyboard on iOS only then. */
  openNew(slot: Slot, category?: string, parent?: string): void {
    primeKeyboard();
    this.sheet = { kind: 'new', slot, category, parent };
  }

  /** A new item without a date in a list, from its «+». Call in the tap itself, as openNew. */
  compose(category: string, from: Element): void {
    primeKeyboard();
    const r = from.getBoundingClientRect();
    this.sheet = { kind: 'new', slot: { date: '', start: '', end: '' }, category, anchor: { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, again: true };
  }

  close(): void {
    this.sheet = null;
  }

  setPlanning(on: boolean): void {
    this.planning = on;
    if (!on) this.armed = null;
    localStorage.setItem(PANEL_KEY, on ? '1' : '0');
  }

  setHours(from: number, to: number): void {
    this.hours = { from, to };
    localStorage.setItem(HOURS_KEY, JSON.stringify(this.hours));
  }

  flash(text: string, undo?: () => void): void {
    this.toast = { text, undo };
    clearTimeout(this.timer);
    this.timer = setTimeout(() => (this.toast = null), undo ? UNDO_MS : 2600);
  }

  hideToast(): void {
    clearTimeout(this.timer);
    this.toast = null;
  }
}

export const ui = new UI();

/** A press that only closed a card: the click and the right click it is about to make do nothing. The next press
 *  ends this, in case the press became a scroll and made no click. */
export function swallowClick(): void {
  const stop = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    done();
  };
  const done = () => {
    window.removeEventListener('click', stop, true);
    window.removeEventListener('contextmenu', stop, true);
    window.removeEventListener('pointerdown', done, true);
  };
  window.addEventListener('click', stop, true);
  window.addEventListener('contextmenu', stop, true);
  // Added while the press that calls this is being dispatched on the window: it doesn't run for that press.
  window.addEventListener('pointerdown', done, true);
}
