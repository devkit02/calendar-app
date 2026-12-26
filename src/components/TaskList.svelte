<script lang="ts">
  // One list of the Tasks screen: a smart one, a category or a tag. For a tag, at the top what the tag took; below, the
  // sections. The round «+» adds a task to the inbox or the category. A task with sub-tasks shows them under it in a
  // category's list; smart lists show each task on its own.

  import { blockMinutes } from '../lib/actions';
  import { flip, isOpen } from '../lib/folds.svelte';
  import { sections, SMART, type ListRef, type Section } from '../lib/lists';
  import { categoryName, INBOX, virtualItem, WORK_CALENDAR, type Series } from '../lib/model';
  import { describeRule, occursOn } from '../lib/rrule';
  import { app } from '../lib/store.svelte';
  import { addDays, fmtDuration, fmtRelDay, fmtShort, isoWeek, mondayOf } from '../lib/time';
  import { ui } from '../lib/ui.svelte';
  import AddFab from './AddFab.svelte';
  import Header from './Header.svelte';
  import Icon, { type IconName } from './Icon.svelte';
  import TagSummary from './TagSummary.svelte';
  import TaskRow from './TaskRow.svelte';

  let { list }: { list: ListRef } = $props();

  const m = $derived(app.model);
  const smart = $derived('smart' in list ? list.smart : null);
  const tag = $derived('tag' in list ? list.tag : null);
  const catId = $derived('cat' in list ? list.cat : smart === 'inbox' ? INBOX : null);
  const cat = $derived(catId ? m.catById.get(catId) : undefined);
  const work = $derived(catId === WORK_CALENDAR);
  const title = $derived(
    smart ? SMART.find((s) => s.id === smart)!.name : tag ? `#${tag}` : (cat?.name ?? categoryName(m, catId ?? '')),
  );
  const all = $derived(sections(m, list, app.today, app.now));
  const shown = $derived(all.filter((s) => s.items.length || s.series?.length));
  const listKey = $derived(smart ?? (tag ? `tag:${tag}` : `cat:${catId}`));
  /** Smart lists of days: the time is in the section, the category beside each task. */
  const byDay = $derived(smart === 'review' || smart === 'done');
  const nest = $derived(!!catId);
  // Sub-tasks shown under their task are not shown again on their own.
  const listed = $derived(new Set(all.flatMap((s) => s.items.map((i) => i.id)).filter(Boolean)));

  let limit = $state(30);

  // Hours done in the category this week and over 30 days: how much time it takes.
  const hours = $derived.by(() => {
    if (!catId) return null;
    const monday = mondayOf(app.today);
    const monthAgo = addDays(app.today, -29);
    let week = 0;
    let month = 0;
    // For the work calendar: the meetings that were and that I went to.
    for (const i of all.find((s) => s.key === 'done' || s.key === 'past')?.items ?? []) {
      if (i.date < monthAgo) break;
      const min = blockMinutes(i.start, i.end);
      month += min;
      if (i.date >= monday) week += min;
    }
    return month ? { week, month } : null;
  });

  function sectionTitle(s: Section): string {
    if (s.date) return fmtRelDay(s.date, app.today);
    return s.title;
  }

  const sectionKey = (s: Section) => `sec:${listKey}:${s.key}`;

  /** The repeat's next occurrence from today: its row, or the one shown from the rule. */
  function openNext(s: Series, from: Element) {
    if (!s.rule) return;
    let d = s.from > app.today ? s.from : app.today;
    for (let n = 0; n < 800; n++, d = addDays(d, 1)) {
      if (s.until && d > s.until) break;
      if (!occursOn(s.rule, s.from, s.until, d)) continue;
      const row = m.overrides.get(`${s.id}|${d}`);
      if (row?.status === 'cancelled') continue;
      ui.openItem(row ?? virtualItem(s, d), from);
      return;
    }
    ui.flash('У повтора больше нет экземпляров');
  }

  const empty: { icon: IconName; text: string; sub: string } = $derived(
    smart === 'review'
      ? { icon: 'done', text: 'Ничего не просрочено', sub: 'Прошедшие записи отмечены, перенесены или убраны.' }
      : smart === 'done'
        ? { icon: 'done', text: 'Пока ничего не отмечено', sub: '' }
        : catId === INBOX
          ? { icon: 'inbox', text: 'Инбокс пуст', sub: 'Сюда попадает всё, что записано на бегу.' }
          : tag
            ? { icon: 'tag', text: 'Записей с тегом нет', sub: 'Тег ставится в карточке записи или в меню по правому клику.' }
            : { icon: 'checkbox', text: 'Задач нет', sub: '' },
  );
</script>

{#if !ui.wide}
  <Header title={title} back="#/cats">
    {#snippet actions()}
      {#if cat && !work}
        <button class="icon-btn" aria-label="Изменить категорию" onclick={() => (ui.sheet = { kind: 'category', category: cat })}><Icon name="edit" size={19} /></button>
      {:else if tag && m.tagged.has(tag)}
        <button class="icon-btn" aria-label="Изменить тег" onclick={() => tag && (ui.sheet = { kind: 'tag', tag })}><Icon name="edit" size={19} /></button>
      {/if}
    {/snippet}
  </Header>
{:else}
  <div class="toolbar titlebar">
    <h1>{title}</h1>
    {#if hours}<span class="stats">Неделя {isoWeek(app.today)}: {fmtDuration(hours.week)} · 30 дней: {fmtDuration(hours.month)}</span>{/if}
    <div class="spacer"></div>
    {#if cat && !work}
      <button class="tool" aria-label="Изменить категорию" title="Изменить категорию" onclick={() => (ui.sheet = { kind: 'category', category: cat })}><Icon name="edit" size={18} /></button>
    {:else if tag && m.tagged.has(tag)}
      <button class="tool" aria-label="Изменить тег" title="Переименовать или убрать тег" onclick={() => tag && (ui.sheet = { kind: 'tag', tag })}><Icon name="edit" size={18} /></button>
    {/if}
  </div>
{/if}

<div class="page">
  {#if hours && !ui.wide}<p class="stats phone">Неделя {isoWeek(app.today)}: {fmtDuration(hours.week)} · 30 дней: {fmtDuration(hours.month)}</p>{/if}
  {#if work}<p class="stats phone">Встречи из рабочего Google Календаря: их меняют там, здесь они только для просмотра.</p>{/if}

  {#if tag}<TagSummary {tag} />{/if}

  {#each shown as s, n (s.key)}
    {@const titled = !!sectionTitle(s)}
    {@const foldKey = titled && !s.date ? sectionKey(s) : ''}
    {@const isOpenNow = foldKey ? isOpen(foldKey, !s.folded) : true}
    {#if titled}
      <button class="sec" class:fold={!!foldKey} onclick={() => foldKey && flip(foldKey)}>
        {#if foldKey}<span class="chev" class:open={isOpenNow}><Icon name="right" size={13} stroke={2.6} /></span>{/if}
        <span class="sec-title" class:today={s.date === app.today}>{sectionTitle(s)}</span>
        <span class="count">{s.series ? s.series.length : s.items.length}</span>
      </button>
    {/if}
    {#if isOpenNow}
      <div class="rows" class:apart={!titled && n > 0} role="list">
        {#if s.series}
          {#each s.series as r (r.id)}
            <button class="srow" onclick={(e) => openNext(r, e.currentTarget)}>
              <Icon name="loop" size={16} stroke={2.2} />
              <span class="title">{r.title}</span>
              <span class="meta">{r.rule ? describeRule(r.rule, r.from) : r.ruleText}{#if r.start}, {r.start}{/if}{#if r.from > app.today}, с {fmtShort(r.from)}{/if}{#if r.until}, до {fmtShort(r.until)}{/if}</span>
            </button>
          {/each}
        {:else}
          {@const top = nest ? s.items.filter((i) => !(i.parent && listed.has(i.parent))) : s.items}
          {#each s.key === 'done' ? top.slice(0, limit) : top as i, n (i.id || `${i.series}|${i.occurrence}|${n}`)}
            <TaskRow
              item={i}
              {nest}
              when={byDay ? 'time' : 'date'}
              showCat={!catId}
              review={smart === 'review' || s.key === 'review'} />
          {/each}
          {#if s.key === 'done' && top.length > limit}
            <button class="more" onclick={() => (limit += 50)}>Показать ещё</button>
          {/if}
        {/if}
      </div>
    {/if}
  {:else}
    <div class="empty">
      <Icon name={empty.icon} size={36} stroke={1.6} />
      <p class="e-title">{empty.text}</p>
      {#if empty.sub}<p class="e-sub">{empty.sub}</p>{/if}
    </div>
  {/each}
</div>

{#if catId && !work}<AddFab category={catId} label={catId === INBOX ? 'Добавить в инбокс' : `Добавить в «${title}»`} />{/if}

<style>
  .toolbar {
    display: flex;
    align-items: baseline;
    gap: 12px;
    padding: 18px calc(24px + var(--wco-right)) 10px 24px;
  }
  h1 {
    margin: 0;
    font-size: 24px;
    font-weight: 750;
    letter-spacing: -0.02em;
  }
  .stats {
    color: var(--text-3);
    font-size: 13px;
  }
  .stats.phone {
    margin: 2px 4px 10px;
  }
  .spacer {
    flex: 1;
  }
  .tool,
  .icon-btn {
    width: 36px;
    height: 36px;
    border-radius: 10px;
    display: grid;
    place-items: center;
    align-self: center;
    color: var(--text-2);
  }
  .tool:hover {
    background: var(--surface-3);
  }
  .icon-btn {
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background: var(--surface);
    box-shadow: var(--shadow);
    color: var(--accent);
  }
  .page {
    max-width: 760px;
    padding: 0 24px 32px;
  }
  .rows.apart {
    margin-top: 18px;
  }
  .sec {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    margin-top: 16px;
    padding: 6px 2px 8px;
    color: var(--text);
    font-size: 14px;
    font-weight: 700;
    text-align: left;
  }
  .sec:not(.fold) {
    cursor: default;
  }
  .sec-title.today {
    color: var(--accent);
  }
  .chev {
    display: grid;
    color: var(--text-3);
    transition: transform 0.15s ease;
  }
  .chev.open {
    transform: rotate(90deg);
  }
  .count {
    color: var(--text-3);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  /* A section's rows on a white card with a thin rim, lines between them. */
  .rows {
    border-radius: 12px;
    background: var(--raised);
    box-shadow: 0 0 0 1px var(--line), 0 1px 3px rgba(0, 0, 0, 0.04);
  }
  .rows > :global(:first-child) {
    border-top-left-radius: 12px;
    border-top-right-radius: 12px;
  }
  .rows > :global(:last-child) {
    border-bottom: none;
    border-bottom-left-radius: 12px;
    border-bottom-right-radius: 12px;
  }
  .srow {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 44px;
    padding: 0 12px;
    border-bottom: 1px solid var(--line);
    text-align: left;
    color: var(--text);
  }
  .srow:hover {
    background: color-mix(in srgb, var(--text) 4%, transparent);
  }
  .srow :global(svg) {
    flex: none;
    color: var(--text-3);
  }
  .srow .title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 15px;
  }
  .srow .meta {
    flex: none;
    max-width: 55%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-3);
    font-size: 12.5px;
  }
  .more {
    width: 100%;
    height: 40px;
    color: var(--accent);
    font-weight: 600;
  }
  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 64px 16px;
    color: var(--text-3);
    text-align: center;
  }
  .e-title {
    margin: 8px 0 0;
    color: var(--text-2);
    font-size: 16px;
    font-weight: 600;
  }
  .e-sub {
    margin: 0;
    font-size: 14px;
  }
  @media (max-width: 899px) {
    .page {
      padding: 0 16px 24px;
    }
  }
</style>
