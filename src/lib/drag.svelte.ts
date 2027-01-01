// Dragging on the day and the week: moving and stretching blocks, drawing a new one, putting a list item
// into time, or taking a block back into a list.
//
// With a mouse a drag starts once the pointer moves; a click without moving is a tap.
// With a finger a drag starts after holding still for a moment, so that a plain swipe still scrolls;
// while dragging, the page doesn't scroll (touchmove is cancelled).
//
// A finger stretches a block by knobs, not by its edges: a short block has no edge to hit. Holding a block selects it
// (as in the iPhone's Calendar): a knob on its top edge at the left, one on its bottom edge at the right. The block
// and its knobs then move at once, without a hold: the body moves it, a knob stretches it. It stays selected after
// a drop; a press anywhere else only takes the selection away, and its tap does nothing.
//
// Where the pointer is comes from the elements under it: a day column carries data-day, an all-day cell
// data-allday, a list data-list. The minute is the pointer's height within the column, on the column's scale
// (data-ppm, scale.ts): hidden hours are thin bands.
//
// A block past midnight is two pieces: till 24:00 on its day and the tail from 0:00 on the next one. A press on
// either gets the whole block in the minutes of that piece's column: the end after 1440, or the start before 0.
// So stretching or moving one piece keeps the other, and the tail stretches by its bottom edge. The preview is
// always on the block's own day, its end after 1440 when it goes past midnight.

import { moveItem } from './actions';
import { itemKey, type Item } from './model';
import { NEW_MIN } from './day';
import { ui } from './ui.svelte';
import { askMove } from './menu';
import { currentScale } from './scale';
import { addDays, fromMin } from './time';

/** resize moves the end of a block, resize-start its start. */
export type DragMode = 'move' | 'resize' | 'resize-start' | 'create' | 'place';

export interface Preview {
  date: string;
  start: number;
  end: number;
  allDay: boolean;
}

export interface PressSpec {
  mode: DragMode;
  item?: Item;
  /** The block in the minutes of the column pressed, for move and resize: past midnight, the end is after 1440
   *  or (on the tail) the start before 0. */
  date?: string;
  start?: number;
  end?: number;
  onTap?: () => void;
  /** What scrolls under the drag: an element, or the page when absent. */
  scroller?: HTMLElement | null;
  /** A finger drags at once, without the hold: a selected block and its knobs. */
  immediate?: boolean;
}

const SNAP = 15;
const HOLD_MS = 380;
/** How far a finger may drift while it holds, px: more is a scroll. */
const HOLD_SLOP = 10;

function snap(min: number): number {
  return Math.round(min / SNAP) * SNAP;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** A time in the minutes of a column, on that column's day: one that begins before 0 is on the day before. */
function onOwnDay(date: string, start: number, end: number): Preview {
  return start < 0
    ? { date: addDays(date, -1), start: start + 1440, end: end + 1440, allDay: false }
    : { date, start, end, allDay: false };
}

interface Hit {
  kind: 'time' | 'allday' | 'list';
  date: string;
  min: number;
}

function hitAt(x: number, y: number): Hit | null {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-day],[data-allday],[data-list]');
  if (!el) return null;
  if (el.dataset.list !== undefined) return { kind: 'list', date: '', min: 0 };
  if (el.dataset.allday) return { kind: 'allday', date: el.dataset.allday, min: 0 };
  const r = el.getBoundingClientRect();
  const min = Math.max(0, Math.min(1440, currentScale(Number(el.dataset.ppm) || 1).min(y - r.top)));
  return { kind: 'time', date: el.dataset.day!, min };
}

class Drag {
  /** What is being dragged, once the drag has started. */
  active = $state<{ mode: DragMode; item?: Item } | null>(null);
  /** Where it would land. */
  preview = $state<Preview | null>(null);
  overList = $state(false);
  /** Where the pointer is: a label follows it while the drag is over no day. */
  pointer = $state<{ x: number; y: number } | null>(null);
  /** The block selected by a finger's hold, by itemKey: it shows the knobs that stretch it. */
  selected = $state<string | null>(null);
  /** A finger is on a selected block or a knob: the page doesn't scroll under it. */
  held = false;
  /** The press that is starting took the selection away: its tap does nothing. */
  private dismissed = false;

  private spec: PressSpec | null = null;
  private id = -1;
  private touch = false;
  private x0 = 0;
  private y0 = 0;
  private x = 0;
  private y = 0;
  private grab = 0;
  private anchor = 0;
  private holdTimer: ReturnType<typeof setTimeout> | undefined;
  private raf = 0;

  /** Every press, before the elements get it: one outside the selected block and its knobs takes the selection away. */
  pressAnywhere(e: PointerEvent): void {
    this.dismissed = false;
    if (this.selected && !(e.target as Element | null)?.closest?.('[data-sel]')) {
      this.selected = null;
      this.dismissed = true;
    }
  }

  press(e: PointerEvent, spec: PressSpec): void {
    if (e.button !== 0) return;
    // A press whose release never came (the browser took the gesture): forget it.
    if (this.spec) this.end();
    if (this.dismissed) spec = { ...spec, onTap: undefined };
    this.dismissed = false;
    this.spec = spec;
    this.id = e.pointerId;
    this.touch = e.pointerType !== 'mouse';
    this.x0 = this.x = e.clientX;
    this.y0 = this.y = e.clientY;
    const hit = hitAt(e.clientX, e.clientY);
    const at = hit?.kind === 'time' ? hit.min : 0;
    this.grab = spec.start !== undefined ? at - spec.start : 0;
    this.anchor = snap(at);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onCancel);
    window.addEventListener('keydown', this.onKey);
    this.held = this.touch && !!spec.immediate;
    // A finger drags after a hold; drawing a new block with a finger is a tap instead.
    if (this.touch && !spec.immediate && spec.mode !== 'create' && !this.tapOnly())
      this.holdTimer = setTimeout(() => this.start(), HOLD_MS);
  }

  /** A press on what can't be moved (a meeting of the work calendar, the tail of yesterday's block) is only a tap. */
  private tapOnly(): boolean {
    return this.spec?.mode === 'move' && !this.spec.item;
  }

  private start(): void {
    const s = this.spec;
    if (!s) return;
    this.active = { mode: s.mode, item: s.item };
    document.documentElement.classList.add('dragging');
    // The hold selects the block: the knobs are there once it is dropped, or at once if the finger lets go.
    if (this.touch && !s.immediate && s.mode === 'move' && s.item) this.selected = itemKey(s.item);
    if (!s.immediate) navigator.vibrate?.(8);
    this.update();
    this.raf = requestAnimationFrame(this.edgeScroll);
  }

  private onMove = (e: PointerEvent) => {
    if (e.pointerId !== this.id) return;
    this.x = e.clientX;
    this.y = e.clientY;
    const dist = Math.hypot(this.x - this.x0, this.y - this.y0);
    if (!this.active) {
      if (this.touch && !this.spec?.immediate) {
        // Moving before the hold: the finger scrolls.
        if (dist > HOLD_SLOP) this.end();
      } else if (dist > 4) {
        if (this.tapOnly()) this.end();
        else this.start();
      }
      return;
    }
    this.update();
  };

  private onUp = (e: PointerEvent) => {
    if (e.pointerId !== this.id) return;
    const s = this.spec;
    if (!this.active) {
      this.end();
      s?.onTap?.();
      return;
    }
    this.drop();
    this.end();
  };

  private onCancel = (e: PointerEvent) => {
    if (e.pointerId === this.id) this.end();
  };

  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') this.end();
  };

  private update(): void {
    const s = this.spec;
    if (!s) return;
    this.pointer = { x: this.x, y: this.y };
    const hit = hitAt(this.x, this.y);
    this.overList = hit?.kind === 'list' && (s.mode === 'move' || s.mode === 'place');
    if (!hit || hit.kind === 'list') {
      this.preview = null;
      return;
    }
    if (hit.kind === 'allday') {
      this.preview = s.mode === 'move' || s.mode === 'place' ? { date: hit.date, start: 0, end: 0, allDay: true } : null;
      return;
    }
    // An all-day or undated item gets the length of a new block.
    const len = s.start !== undefined && s.end !== undefined ? Math.max(SNAP, s.end - s.start) : NEW_MIN;
    switch (s.mode) {
      case 'move': {
        // Past midnight either way, as long as a quarter of an hour stays in the column under the pointer.
        const start = clamp(snap(hit.min - this.grab), SNAP - len, 1440 - SNAP);
        this.preview = onOwnDay(hit.date, start, start + len);
        break;
      }
      case 'place': {
        const start = Math.max(0, Math.min(1440 - SNAP, snap(hit.min - len / 2)));
        this.preview = { date: hit.date, start, end: start + len, allDay: false };
        break;
      }
      case 'resize-start': {
        // The end stays, past midnight too; the start stays on the block's day, and the block shorter than a day.
        const end = s.end ?? 1440;
        const start = clamp(snap(hit.min), Math.max(0, end - 1440 + SNAP), Math.min(end, 1440) - SNAP);
        this.preview = onOwnDay(s.date ?? hit.date, start, end);
        break;
      }
      case 'resize': {
        // The end within this column. The bottom of a block that goes on past midnight is at 24:00: held there,
        // the end after midnight stays.
        const start = s.start ?? 0;
        const at = snap(hit.min);
        const end = at >= 1440 && (s.end ?? 0) > 1440 ? s.end! : clamp(at, start + SNAP, Math.min(1440, start + 1440 - SNAP));
        this.preview = onOwnDay(s.date ?? hit.date, start, end);
        break;
      }
      case 'create': {
        const date = s.date ?? hit.date;
        const a = this.anchor;
        const b = snap(hit.min);
        this.preview = { date, start: Math.min(a, b), end: Math.max(Math.max(a, b), Math.min(a, b) + SNAP), allDay: false };
        break;
      }
    }
  }

  private drop(): void {
    const s = this.spec;
    const p = this.preview;
    if (!s) return;
    if (this.overList && s.item) {
      if (s.item.series) ui.flash('Повтор не убрать в список: его экземпляр можно только удалить.');
      else if (s.item.date) moveItem(s.item, { date: '', start: '', end: '' });
      return;
    }
    if (!p) return;
    if (s.mode === 'create') {
      ui.openNew({ date: p.date, start: fromMin(p.start), end: fromMin(p.end) });
      return;
    }
    if (!s.item) return;
    if (p.allDay) moveItem(s.item, { date: p.date, start: '', end: '', days: s.item.start ? 1 : s.item.days });
    else if (s.mode === 'place') moveItem(s.item, { date: p.date, start: fromMin(p.start), end: fromMin(p.end) });
    else askMove(s.item, { date: p.date, start: fromMin(p.start), end: fromMin(p.end) }, this.pointer ?? undefined);
    if (s.mode === 'place') ui.armed = null;
  }

  /** Near the top or bottom edge, the view scrolls by itself. */
  private edgeScroll = () => {
    if (!this.active) return;
    const s = this.spec;
    const el = s?.scroller;
    const top = el ? el.getBoundingClientRect().top : 150;
    const bottom = el ? el.getBoundingClientRect().bottom : window.innerHeight - 90;
    let dy = 0;
    if (this.y < top + 40) dy = -Math.min(16, (top + 40 - this.y) / 2);
    else if (this.y > bottom - 40) dy = Math.min(16, (this.y - bottom + 40) / 2);
    if (dy) {
      if (el) el.scrollTop += dy;
      else window.scrollBy(0, dy);
      this.update();
    }
    this.raf = requestAnimationFrame(this.edgeScroll);
  };

  private end(): void {
    clearTimeout(this.holdTimer);
    cancelAnimationFrame(this.raf);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onCancel);
    window.removeEventListener('keydown', this.onKey);
    document.documentElement.classList.remove('dragging');
    this.spec = null;
    this.id = -1;
    this.held = false;
    this.active = null;
    this.preview = null;
    this.overList = false;
    this.pointer = null;
  }
}

export const drag = new Drag();

// While a block is dragged the page doesn't scroll under the finger. iOS Safari lets a touchmove listener stop
// the scroll only if a listener that isn't passive was there before the touch began: one added on the press
// itself is too late there, and the page scrolls away with the block. So this one stays on the window for good.
window.addEventListener(
  'touchmove',
  (e) => {
    if ((drag.active || drag.held) && e.cancelable) e.preventDefault();
  },
  { passive: false },
);

window.addEventListener('pointerdown', (e) => drag.pressAnywhere(e), true);
