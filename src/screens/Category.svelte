<script lang="ts">
  // One category as a list: what has no date yet, what is planned, its repeats and what is done.
  // The work calendar shows its meetings instead: the coming ones and the past ones, only to look at.

  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import { addToList, blockMinutes, setStatus } from '../lib/actions';
  import { categoryName, virtualItem, WORK_CALENDAR, type Item, type Series } from '../lib/model';
  import { describeRule, occursOn } from '../lib/rrule';
  import { app } from '../lib/store.svelte';
  import { addDays, fmtDuration, fmtShort, isoWeek, mondayOf } from '../lib/time';
  import { ui } from '../lib/ui.svelte';

  let { id }: { id: string } = $props();

  const m = $derived(app.model);
  const cat = $derived(m.catById.get(id));
  const work = $derived(id === WORK_CALENDAR);
  const list = $derived(m.undated.filter((i) => i.category === id && i.status === ''));
  // Planned: not done yet, from two months back (older ones are history nobody marked).
  const planned = $derived(
    work
      ? m.work.filter((i) => i.date >= app.today)
      : m.dated
          .filter((i) => i.category === id && i.status === '' && i.date >= addDays(app.today, -60))
          .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)),
  );
  const series = $derived(m.series.filter((s) => s.category === id && (!s.until || s.until >= app.today)));
  // Done; for the work calendar, the meetings that were and that I went to.
  const done = $derived(
    (work
      ? m.work.filter((i) => i.date < app.today && i.work === 'accepted')
      : m.dated.filter((i) => i.category === id && i.status === 'done')
    ).sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start)),
  );
  let shown = $state(30);
  let draft = $state('');

  // Hours done this week and over the last 30 days: how much time the category takes.
  const hours = $derived.by(() => {
    const monday = mondayOf(app.today);
    const monthAgo = addDays(app.today, -29);
    let week = 0;
    let month = 0;
    for (const i of done) {
      if (i.date < monthAgo) break;
      const min = blockMinutes(i.start, i.end);
      month += min;
      if (i.date >= monday) week += min;
    }
    return { week, month };
  });

  function add(e: SubmitEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    addToList(draft, id);
    draft = '';
  }

  /** The series' next occurrence from today: its row, or the one shown from the rule. */
  function openNext(s: Series) {
    if (!s.rule) return;
    let d = s.from > app.today ? s.from : app.today;
    for (let n = 0; n < 800; n++, d = addDays(d, 1)) {
      if (s.until && d > s.until) break;
      if (!occursOn(s.rule, s.from, s.until, d)) continue;
      const row = m.overrides.get(`${s.id}|${d}`);
      if (row?.status === 'cancelled') continue;
      ui.openItem(row ?? virtualItem(s, d));
      return;
    }
    ui.flash('У повтора больше нет экземпляров');
  }

  function when(i: Item): string {
    const day = i.date === app.today ? 'сегодня' : fmtShort(i.date);
    if (i.start) return `${day}, ${i.start}–${i.end}`;
    return i.days > 1 ? `${day} – ${fmtShort(addDays(i.date, i.days - 1))}` : day;
  }

  /** The line under a title: when, and what else matters about it. */
  function meta(i: Item): string {
    const out = [when(i)];
    if (i.moved) out.push(`отложено ${i.moved}`);
    if (i.status === 'done' && i.plan === 'none') out.push('вне плана');
    if (i.work === 'maybe') out.push('возможно');
    if (i.work === 'invited') out.push('без ответа');
    return out.join(' · ');
  }
</script>

<Header title={cat?.name ?? categoryName(m, id)} back="#/cats">
  {#snippet actions()}
    {#if cat}
      <button class="icon-btn" aria-label="Изменить категорию" onclick={() => (ui.sheet = { kind: 'category', category: cat })}><Icon name="edit" size={19} /></button>
    {/if}
  {/snippet}
</Header>

<div class="page" style:--c={cat?.color ?? '#9E9E9E'}>
  {#if done.length}
    <p class="stats muted">Неделя {isoWeek(app.today)}: {fmtDuration(hours.week)} · 30 дней: {fmtDuration(hours.month)}</p>
  {/if}

  {#if work}
    <p class="stats muted">Встречи из рабочего Google Календаря: их меняют там, здесь они только для просмотра.</p>
  {:else}
  <div class="section-title">Без даты{#if list.length} · {list.length}{/if}</div>
  <div class="card list">
    {#each list as i (i.id)}
      <div class="row">
        <button class="tick" aria-label="Отметить сделанным" onclick={() => setStatus(i, 'done')}></button>
        <button class="main" onclick={() => ui.openItem(i)}>
          <span class="title">{i.title}</span>
          {#if i.deadline || m.children.get(i.id)?.length || i.parent}
            <span class="meta">
              {#if i.parent}{m.byId.get(i.parent)?.title ?? ''}{/if}
              {#if m.children.get(i.id)?.length}подпунктов: {m.children.get(i.id)?.length}{/if}
              {#if i.deadline}<span class:late={i.deadline < app.today}>до {fmtShort(i.deadline)}</span>{/if}
            </span>
          {/if}
        </button>
      </div>
    {/each}
    <form class="row" onsubmit={add}>
      <Icon name="plus" size={18} />
      <input class="add" bind:value={draft} placeholder="Новая запись" enterkeyhint="done" />
    </form>
  </div>
  {/if}

  {#if planned.length}
    <div class="section-title">{work ? 'Впереди' : 'Запланировано'} · {planned.length}</div>
    <div class="card list">
      {#each planned as i (i.id)}
        <div class="row">
          {#if work}
            <span class="wdot" class:tentative={i.work !== 'accepted'}></span>
          {:else}
            <button class="tick" aria-label="Отметить сделанным" onclick={() => setStatus(i, 'done')}></button>
          {/if}
          <button class="main" onclick={() => ui.openItem(i)}>
            <span class="title">{i.title}</span>
            <span class="meta" class:late={!work && i.date < app.today}>{meta(i)}</span>
          </button>
        </div>
      {/each}
    </div>
  {/if}

  {#if series.length}
    <div class="section-title">Повторы · {series.length}</div>
    <div class="card list">
      {#each series as s (s.id)}
        <button class="row main" onclick={() => openNext(s)}>
          <Icon name="repeat" size={17} />
          <span class="col">
            <span class="title">{s.title}</span>
            <span class="meta">{s.rule ? describeRule(s.rule, s.from) : s.ruleText}{#if s.start}, {s.start}–{s.end}{/if}{#if s.from > app.today}, с {fmtShort(s.from)}{/if}</span>
          </span>
        </button>
      {/each}
    </div>
  {/if}

  {#if done.length}
    <div class="section-title">{work ? 'Прошли' : 'Сделано'} · {done.length}</div>
    <div class="card list">
      {#each done.slice(0, shown) as i (i.id)}
        <button class="row main" onclick={() => ui.openItem(i)}>
          {#if work}<span class="wdot"></span>{:else}<span class="tick on"><Icon name="check" size={12} stroke={3} /></span>{/if}
          <span class="col">
            <span class="title">{i.title}</span>
            <span class="meta">{meta(i)}</span>
          </span>
        </button>
      {/each}
    </div>
    {#if done.length > shown}
      <button class="btn wide more" onclick={() => (shown += 50)}>Показать ещё</button>
    {/if}
  {/if}
</div>

<style>
  .page {
    max-width: 720px;
    margin: 0 auto;
    padding: 0 16px 24px;
  }
  .icon-btn {
    width: 40px;
    height: 40px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--surface);
    box-shadow: var(--shadow);
    color: var(--accent);
  }
  .stats {
    margin: 4px 4px 0;
    font-size: 14px;
  }
  .list {
    overflow: hidden;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 50px;
    padding: 6px 14px;
    border-bottom: 1px solid var(--line);
    text-align: left;
    color: var(--text);
  }
  .row:last-child {
    border-bottom: none;
  }
  .row :global(svg) {
    color: var(--text-3);
    flex: none;
  }
  .main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    text-align: left;
  }
  .row.main {
    flex-direction: row;
  }
  .col {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .title {
    font-size: 16px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .meta {
    font-size: 13px;
    color: var(--text-2);
    display: flex;
    gap: 8px;
  }
  .late {
    color: var(--neg);
  }
  .tick {
    width: 22px;
    height: 22px;
    flex: none;
    border-radius: 50%;
    border: 2px solid var(--c);
    display: grid;
    place-items: center;
    color: #fff;
    position: relative;
  }
  .tick::after {
    content: '';
    position: absolute;
    inset: -10px;
  }
  /* A meeting: a dot where an item has its circle, outlined while not accepted. */
  .wdot {
    width: 22px;
    height: 22px;
    flex: none;
    display: grid;
    place-items: center;
  }
  .wdot::before {
    content: '';
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--c);
  }
  .wdot.tentative::before {
    background: none;
    border: 2px dashed var(--c);
  }
  .tick.on {
    background: var(--c);
  }
  .tick.on :global(svg) {
    color: #fff;
  }
  .add {
    flex: 1;
    border: none;
    background: none;
    outline: none;
    font-size: 16px;
    padding: 8px 0;
  }
  .more {
    margin-top: 10px;
  }
</style>
