// Interface state: the open sheet, the planning tray, the item waiting for a slot, toasts.

import type { Category, Item } from './model';
import type { Slot } from './actions';
import { primeKeyboard } from './keyboard';

export type SheetState =
  | { kind: 'item'; item: Item }
  /** A meeting of the work calendar: it is only shown. */
  | { kind: 'work'; item: Item }
  /** A new item: at a slot, or into a list (date empty). */
  | { kind: 'new'; slot: Slot; category?: string; parent?: string }
  | { kind: 'category'; category: Category | null };

const PANEL_KEY = 'calendar.panel';

class UI {
  sheet = $state<SheetState | null>(null);
  toast = $state<string | null>(null);
  /** The planning tray on the phone, the side panel on a computer. */
  planning = $state(localStorage.getItem(PANEL_KEY) === '1');
  /** The list the tray shows. */
  planCategory = $state('inbox');
  /** A list item picked in the tray on the phone: the next tap on the day puts it there. */
  armed = $state<Item | null>(null);
  /** A computer screen: the week. Narrower: the day. */
  wide = $state(false);
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const mq = window.matchMedia('(min-width: 900px)');
    this.wide = mq.matches;
    mq.addEventListener('change', () => (this.wide = mq.matches));
  }

  openItem(item: Item): void {
    this.sheet = item.work ? { kind: 'work', item } : { kind: 'item', item };
  }

  /** Call in the tap itself: the title field gets the keyboard on iOS only then. */
  openNew(slot: Slot, category?: string, parent?: string): void {
    primeKeyboard();
    this.sheet = { kind: 'new', slot, category, parent };
  }

  close(): void {
    this.sheet = null;
  }

  setPlanning(on: boolean): void {
    this.planning = on;
    if (!on) this.armed = null;
    localStorage.setItem(PANEL_KEY, on ? '1' : '0');
  }

  flash(msg: string): void {
    this.toast = msg;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => (this.toast = null), 2600);
  }
}

export const ui = new UI();
