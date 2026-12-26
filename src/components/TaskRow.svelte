<script lang="ts">
  // A task in a list: the mark, the title, and on the right what matters about it — sub-tasks done, the category,
  // the repeat sign, when, the deadline. A task with sub-tasks folds them in and out with the arrow.
  // A tap opens its card, a right click its menu. In «Просрочено» two buttons sort it out at once: it didn't happen,
  // or put it elsewhere.

  import { isDetached, setStatus } from '../lib/actions';
  import { removeOne } from '../lib/menu';
  import { colorOf, categoryName, type Item } from '../lib/model';
  import { app } from '../lib/store.svelte';
  import { addDays, fmtShort } from '../lib/time';
  import { ui } from '../lib/ui.svelte';
  import { flip, isOpen } from '../lib/folds.svelte';
  import Icon from './Icon.svelte';
  import TaskRow from './TaskRow.svelte';

  let {
    item,
    when = 'date',
    showCat = false,
    nest = false,
    review = false,
    depth = 0,
  }: {
    item: Item;
    /** What the right side says about the time: the date and time, the time only, or nothing. */
    when?: 'date' | 'time' | 'none';
    showCat?: boolean;
    /** Sub-tasks are shown under the task. */
    nest?: boolean;
    review?: boolean;
    depth?: number;
  } = $props();

  const m = $derived(app.model);
  const kids = $derived(item.id ? (m.children.get(item.id) ?? []) : []);
  const openKids = $derived(kids.filter((k) => k.status === '').sort((a, b) => (a.date || '9').localeCompare(b.date || '9')));
  const doneKids = $derived(kids.filter((k) => k.status === 'done'));
  const key = $derived(`kids:${item.id}`);
  const open = $derived(nest && kids.length > 0 && isOpen(key));
  const done = $derived(item.status === 'done');
  // At the top level a sub-task stands without its task: the task's name says where it belongs.
  const parent = $derived(depth === 0 && item.parent ? m.byId.get(item.parent) : undefined);

  const time = $derived(item.start ? (item.end && item.end !== item.start ? `${item.start}–${item.end}` : item.start) : '');
  const whenText = $derived.by(() => {
    if (when === 'none' || !item.date) return '';
    if (when === 'time') return time;
    const day = item.date === app.today ? 'Сегодня' : item.date === addDays(app.today, 1) ? 'Завтра' : fmtShort(item.date);
    return time ? `${day}, ${item.start}` : day;
  });

  let rowEl = $state<HTMLElement>();

  function toggle() {
    if (item.work) return;
    setStatus(item, done ? '' : 'done');
  }

  function menu(e: MouseEvent) {
    if (item.work) return;
    e.preventDefault();
    ui.menu = { item, x: e.clientX, y: e.clientY };
  }

  function moveMenu(e: MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    ui.menu = { item, x: r.right, y: r.bottom + 4 };
  }

</script>

<div class="row" class:done class:sub={depth > 0} bind:this={rowEl} oncontextmenu={menu} role="listitem">
  {#if nest && depth === 0 && kids.length}
    <button class="fold" class:open aria-label={open ? 'Свернуть подзадачи' : 'Показать подзадачи'} onclick={() => flip(key)}><Icon name="right" size={14} stroke={2.4} /></button>
  {/if}
  {#if item.work}
    <span class="mark work" style:--c={colorOf(m, item.category)}><Icon name="calendar" size={14} /></span>
  {:else}
    <button class="mark" class:on={done} style:--c={colorOf(m, item.category)} aria-label={done ? 'Снять отметку' : 'Отметить сделанным'} onclick={toggle}>
      {#if done}<Icon name="check" size={11} stroke={3.2} />{/if}
    </button>
  {/if}
  <button class="main" onclick={() => ui.openItem(item, rowEl)}>
    <span class="title">{item.title}</span>
    <span class="meta">
      {#if parent}<span class="parent"><Icon name="sub" size={13} />{parent.title}</span>{/if}
      {#if kids.length}<span class="kids" title="Подзадачи"><Icon name="list" size={13} />{doneKids.length}/{kids.length}</span>{/if}
      {#if item.note.trim()}<span class="ico has-note" title="Есть описание"><Icon name="note" size={13} /></span>{/if}
      {#each item.tags as t (t)}<span class="tag"><b>#</b>{t}</span>{/each}
      {#if showCat}<span class="cat" title={categoryName(m, item.category)}><span class="dot" style:--c={colorOf(m, item.category)}></span><span class="cat-name">{categoryName(m, item.category)}</span></span>{/if}
      {#if item.series && !isDetached(m, item)}<span class="ico"><Icon name="loop" size={13} stroke={2.2} /></span>{/if}
      {#if whenText}<span class="when" class:past={item.date < app.today}>{whenText}</span>{/if}
      {#if item.deadline}<span class="deadline" class:late={!done && item.deadline < app.today} title="Срок"><Icon name="flag" size={12} />{fmtShort(item.deadline)}</span>{/if}
    </span>
  </button>
  {#if review}
    <button class="act" title="Не было — убрать" aria-label="Не было — убрать" onclick={() => removeOne(item)}><Icon name="x" size={16} /></button>
    <button class="act move" title="Перенести" aria-label="Перенести" onclick={moveMenu}><Icon name="more" size={18} /></button>
  {/if}
</div>
{#if open}
  {#each [...openKids, ...doneKids] as k (k.id)}
    <TaskRow item={k} when="date" depth={1} />
  {/each}
{/if}

<style>
  .row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    padding: 0 10px 0 12px;
    border-bottom: 1px solid var(--line);
  }
  .row.sub {
    padding-left: 40px;
  }
  .row:hover {
    background: color-mix(in srgb, var(--text) 4%, transparent);
  }
  /* In the margin left of the mark: tasks with and without sub-tasks keep their marks in one line. */
  .fold {
    position: absolute;
    left: -18px;
    top: 50%;
    width: 18px;
    height: 24px;
    margin-top: -12px;
    display: grid;
    place-items: center;
    color: var(--text-3);
    transition: transform 0.15s ease;
  }
  .fold.open {
    transform: rotate(90deg);
  }
  .mark {
    flex: none;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    border: 1.6px solid var(--c, var(--text-3));
    display: grid;
    place-items: center;
    color: var(--on-accent);
  }
  .mark.on {
    background: var(--c, var(--text-3));
    opacity: 0.55;
  }
  .mark.work {
    border: none;
    color: var(--c);
  }
  .main {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    align-self: stretch;
    text-align: left;
    color: var(--text);
  }
  .title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 15px;
  }
  .done .title {
    color: var(--text-3);
    text-decoration: line-through;
  }
  .meta {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 55%;
    color: var(--text-3);
    font-size: 12.5px;
    white-space: nowrap;
  }
  .meta > span {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }
  .parent,
  .cat {
    min-width: 0;
    max-width: 130px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .cat .dot {
    flex: none;
    width: 7px;
    height: 7px;
    margin-right: 2px;
    border-radius: 50%;
    background: var(--c);
  }
  .kids {
    font-variant-numeric: tabular-nums;
  }
  /* When and the deadline as small pills: blue ahead, grey behind, amber for a missed deadline. */
  .when,
  .deadline {
    padding: 1px 7px;
    border-radius: 6px;
    font-variant-numeric: tabular-nums;
    font-weight: 550;
  }
  .when {
    background: var(--accent-soft);
    color: var(--accent);
  }
  .when.past,
  .done .when {
    background: color-mix(in srgb, var(--text) 6%, transparent);
    color: var(--text-2);
  }
  .deadline {
    background: color-mix(in srgb, var(--text) 6%, transparent);
    color: var(--text-2);
  }
  .deadline.late {
    background: var(--warn-soft);
    color: var(--warn);
  }
  .tag {
    max-width: 140px;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--text-2);
  }
  .tag b {
    color: var(--text-3);
    font-weight: 500;
  }
  .act {
    flex: none;
    width: 30px;
    height: 30px;
    border-radius: 8px;
    display: grid;
    place-items: center;
    color: var(--text-3);
  }
  .act:hover {
    background: var(--surface-3);
    color: var(--text);
  }
  /* With a mouse the buttons that sort a task out show on the row under it. */
  @media (hover: hover) {
    .act {
      opacity: 0;
    }
    .row:hover .act,
    .act:focus-visible {
      opacity: 1;
    }
  }
  /* On the phone the category is its dot. */
  @media (max-width: 899px) {
    .meta {
      max-width: 50%;
    }
    /* On the phone the card moves it: a tap on the row. */
    .cat-name,
    .parent,
    .has-note,
    .tag,
    .move {
      display: none;
    }
  }
</style>
