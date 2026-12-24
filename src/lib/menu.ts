// What the context menu of a block does, and the questions about a series it shares with the item card and
// dragging: deleting, another category or another time of an occurrence apply to only it, or to it and the
// following ones. An occurrence already moved off its series' time is on its own: no question, only it changes.

import { deleteFollowing, deleteItem, draftOf, isDetached, moveItem, saveDraft, type Slot } from './actions';
import type { Item } from './model';
import { app } from './store.svelte';
import { ui, UNDO_MS, type Point } from './ui.svelte';

function deleted(opId: string): void {
  if (!opId) return;
  // The deletion waits to be sent while it can be taken back.
  app.hold(UNDO_MS);
  ui.flash('Удалено', () => {
    if (!app.discard(opId)) ui.flash('Уже отправлено: верните запись вручную');
  });
}

/** Remove one item at once, with «Вернуть»: an occurrence of a series goes alone. */
export function removeOne(i: Item): void {
  deleted(deleteItem(i));
}

export function askDelete(i: Item, at?: Point): void {
  if (!i.series || isDetached(app.model, i)) {
    deleted(deleteItem(i));
    return;
  }
  ui.dialog = {
    text: `Удалить повтор «${i.title}»?`,
    note: 'Отмеченные раньше экземпляры останутся.',
    at,
    buttons: [
      { label: 'Только этот', run: () => deleted(deleteItem(i)) },
      { label: 'Этот и все следующие', danger: true, run: () => deleted(deleteFollowing(i)) },
    ],
  };
}

/** A block dragged or stretched. An occurrence of a series that keeps its day asks whether its new time is for
 *  the following ones too; one moved to another day changes alone. */
export function askMove(i: Item, slot: Slot, at?: Point): void {
  if (!i.series || isDetached(app.model, i) || !i.start || !slot.start || slot.date !== i.date) {
    moveItem(i, slot);
    return;
  }
  if (slot.start === i.start && slot.end === i.end) return;
  const d = { ...draftOf(app.model, i), start: slot.start, end: slot.end };
  ui.dialog = {
    text: `Новое время повтора «${i.title}»: ${slot.start}–${slot.end}`,
    at,
    buttons: [
      { label: 'Только этот', run: () => moveItem(i, slot) },
      { label: 'Этот и следующие', run: () => saveDraft(i, d, 'following') },
    ],
  };
}

/** Another category; for an occurrence of a series, only it or the series from it on. */
export function askCategory(i: Item, category: string, at?: Point): void {
  const d = { ...draftOf(app.model, i), category };
  if (!i.series || isDetached(app.model, i)) {
    saveDraft(i, d, 'one');
    return;
  }
  ui.dialog = {
    text: `Сменить категорию повтора «${i.title}»?`,
    at,
    buttons: [
      { label: 'Только этот', run: () => saveDraft(i, d, 'one') },
      { label: 'Этот и следующие', run: () => saveDraft(i, d, 'following') },
    ],
  };
}

/** Other tags; for an occurrence of a series, only it or the series from it on. */
export function askTags(i: Item, tags: string[], at?: Point): void {
  const d = { ...draftOf(app.model, i), tags };
  if (!i.series || isDetached(app.model, i)) {
    saveDraft(i, d, 'one');
    return;
  }
  ui.dialog = {
    text: `Сменить теги повтора «${i.title}»?`,
    at,
    buttons: [
      { label: 'Только этот', run: () => saveDraft(i, d, 'one') },
      { label: 'Этот и следующие', run: () => saveDraft(i, d, 'following') },
    ],
  };
}
