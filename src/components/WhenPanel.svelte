<script lang="ts">
  // When an item is, in its card: a month of days, the time or the whole day, and folded rows for the repeat, the
  // exact moment inside the block, the reminders and the deadline. A change shows in the day at once; it is saved when the card
  // closes. There is no button to confirm: a click outside the panel closes it.
  //
  // A time is picked from a list every 15 minutes that opens under its field; the end's list says the length. On a
  // computer the field also takes a typed time: «930», «21.15», «9».

  import { blockMinutes, type Draft } from '../lib/actions';
  import {
    ALLDAY_PRESETS,
    convertRemind,
    leadText,
    MAX_LEAD_DAYS,
    remindLabel,
    reminders,
    remindSummary,
    sortRemind,
    TIMED_PRESETS,
  } from '../lib/remind';
  import { NEW_MIN } from '../lib/day';
  import type { Item, Series } from '../lib/model';
  import { describeRule, type Freq, type Rule } from '../lib/rrule';
  import { app } from '../lib/store.svelte';
  import { addDays, fmtDuration, fmtShort, fromMin, parseTime, toMin, weekday, WEEKDAYS } from '../lib/time';
  import { ui } from '../lib/ui.svelte';
  import DateGrid from './DateGrid.svelte';
  import Icon from './Icon.svelte';
  import TimeList from './TimeList.svelte';

  let { d = $bindable(), base, series }: { d: Draft; base: Item; series?: Series } = $props();

  const FIELDS = ['start', 'end'] as const;
  /** The time field whose list is open. */
  let list = $state<'start' | 'end' | null>(null);
  /** The unfolded row. */
  let fold = $state<'repeat' | 'at' | 'remind' | 'deadline' | null>(null);
  /** The repeat is set by its interval and weekdays, not by a ready choice. */
  let customRule = $state(false);

  const duration = $derived(!d.allDay && d.start && d.end ? blockMinutes(d.start, d.end) : 0);
  /** The first date of the repeat: the series' own for its occurrence. */
  const ruleFrom = $derived(base.occurrence && series ? series.from : d.date || app.today);

  // Ready repeats, by the item's date: «Каждую неделю (пн)», «Каждый месяц (21-го)».
  const presets = $derived.by(() => {
    const from = d.date || app.today;
    const wd = weekday(from);
    const all: { key: string; label: string; rule: Rule | null }[] = [
      { key: 'none', label: 'Не повторяется', rule: null },
      { key: 'day', label: 'Каждый день', rule: { freq: 'DAILY', interval: 1, byday: [] } },
      { key: 'week', label: `Каждую неделю (${WEEKDAYS[wd]})`, rule: { freq: 'WEEKLY', interval: 1, byday: [wd] } },
      { key: 'workdays', label: 'По будням (пн–пт)', rule: { freq: 'WEEKLY', interval: 1, byday: [0, 1, 2, 3, 4] } },
      { key: 'month', label: `Каждый месяц (${Number(from.slice(8))}-го)`, rule: { freq: 'MONTHLY', interval: 1, byday: [] } },
      { key: 'year', label: `Каждый год (${fmtShort(from)})`, rule: { freq: 'YEARLY', interval: 1, byday: [] } },
    ];
    // A series stays a series: it ends with «Закончить повтор здесь».
    return series ? all.slice(1) : all;
  });
  const sameRule = (a: Rule | null, b: Rule | null): boolean => {
    if (!a || !b) return a === b;
    const days = (r: Rule) => (r.freq === 'WEEKLY' && !r.byday.length ? [weekday(ruleFrom)] : r.byday).join();
    return a.freq === b.freq && a.interval === b.interval && days(a) === days(b);
  };
  const presetKey = $derived(customRule ? 'custom' : (presets.find((p) => sameRule(p.rule, d.rule))?.key ?? 'custom'));
  const repeatText = $derived.by(() => {
    if (!d.rule) return 'Нет';
    const text = presetKey === 'custom' ? describeRule(d.rule, ruleFrom) : (presets.find((p) => p.key === presetKey)?.label ?? '');
    return d.until ? `${text}, до ${fmtShort(d.until)}` : text;
  });

  const units: { f: Freq; label: string }[] = [
    { f: 'DAILY', label: 'дн.' },
    { f: 'WEEKLY', label: 'нед.' },
    { f: 'MONTHLY', label: 'мес.' },
    { f: 'YEARLY', label: 'г.' },
  ];

  function setDate(v: string) {
    if (!v) {
      d.date = '';
      d.rule = null;
      d.remind = '';
      return;
    }
    if (!d.date) d.allDay = true;
    d.date = v;
  }

  function setAllDay(v: boolean) {
    if (v !== d.allDay) d.remind = convertRemind(d.remind, v);
    d.allDay = v;
    list = null;
    if (!v && !d.start) {
      d.start = '09:00';
      d.end = fromMin(9 * 60 + NEW_MIN);
    }
  }

  /** A new start keeps the length of the block, and the moment inside it moves along. */
  function setStart(v: string) {
    const len = d.start && d.end ? blockMinutes(d.start, d.end) : NEW_MIN;
    if (d.at && d.start) d.at = fromMin(toMin(d.at) + toMin(v) - toMin(d.start));
    d.start = v;
    d.end = fromMin((toMin(v) + len) % 1440);
  }

  /** A typed time: applied when it is one, else the field shows the time it had. */
  function typed(e: Event, which: 'start' | 'end') {
    const el = e.currentTarget as HTMLInputElement;
    const t = parseTime(el.value);
    if (t && t !== d[which]) {
      if (which === 'start') setStart(t);
      else d.end = t;
    }
    el.value = d[which];
  }

  function setPreset(key: string) {
    if (key === 'custom') {
      customRule = true;
      if (!d.rule) d.rule = { freq: 'WEEKLY', interval: 1, byday: [weekday(d.date || app.today)] };
      return;
    }
    customRule = false;
    const p = presets.find((x) => x.key === key);
    d.rule = p?.rule ? structuredClone(p.rule) : null;
    if (!d.rule) d.until = '';
  }

  function setFreq(f: Freq) {
    if (!d.rule) return;
    d.rule = { freq: f, interval: d.rule.interval, byday: f === 'WEEKLY' ? (d.rule.byday.length ? d.rule.byday : [weekday(ruleFrom)]) : [] };
  }

  function toggleDay(i: number) {
    if (!d.rule) return;
    const days = d.rule.byday.length ? d.rule.byday : [weekday(ruleFrom)];
    const has = days.includes(i);
    if (has && days.length === 1) return;
    d.rule.byday = has ? days.filter((x) => x !== i) : [...days, i].sort((a, b) => a - b);
  }

  // Reminders: ready ones by the kind of item, and any other the item has; several at once.
  const remindList = $derived(reminders(d.remind));
  const remindOpts = $derived(sortRemind([...new Set([...(d.allDay ? ALLDAY_PRESETS : TIMED_PRESETS), ...remindList])]));
  /** The form for a reminder of one's own. */
  let custom = $state<{ n: number; unit: 'm' | 'h' | 'd'; time: string } | null>(null);
  const DAY_TIMES = Array.from({ length: 48 }, (_, k) => fromMin(k * 30));

  function toggleRemind(v: string) {
    d.remind = sortRemind(remindList.includes(v) ? remindList.filter((x) => x !== v) : [...remindList, v]).join(';');
  }

  function addCustom() {
    if (!custom) return;
    const n = Math.max(0, Math.round(custom.n));
    const v = d.allDay
      ? `${Math.min(n, MAX_LEAD_DAYS) ? `${Math.min(n, MAX_LEAD_DAYS)}d ` : ''}${custom.time}`
      : leadText(Math.min(n * (custom.unit === 'd' ? 1440 : custom.unit === 'h' ? 60 : 1), MAX_LEAD_DAYS * 1440));
    if (!remindList.includes(v)) d.remind = sortRemind([...remindList, v]).join(';');
    custom = null;
  }

  function unfold(f: 'repeat' | 'at' | 'remind' | 'deadline') {
    custom = null;
    fold = fold === f ? null : f;
    list = null;
  }

  /** A press anywhere else in the panel closes the open time list. */
  function down(e: PointerEvent) {
    if (list && !(e.target as HTMLElement).closest('[data-times]')) list = null;
  }
</script>

<div class="when" role="presentation" onpointerdown={down}>
  <DateGrid value={d.date} onpick={setDate} />

  {#if d.date}
    <div class="sec">
      {#if !d.allDay}
        <div class="r" data-times>
          <span class="k">Время</span>
          {#each FIELDS as which (which)}
            {#if which === 'end'}<span class="dash">–</span>{/if}
            <input
              class="tf"
              class:on={list === which}
              value={d[which]}
              readonly={!ui.wide}
              inputmode="numeric"
              aria-label={which === 'start' ? 'Начало' : 'Конец'}
              onfocus={() => ((list = which), (fold = null))}
              onclick={() => (list = which)}
              onkeydown={(e) => e.key === 'Enter' && (typed(e, which), (list = null), e.currentTarget.blur())}
              onblur={(e) => typed(e, which)} />
          {/each}
        </div>
        {#if list}
          <div data-times>
            {#key list}
              {#if list === 'start'}
                <TimeList value={d.start} onpick={(t) => (setStart(t), (list = null))} />
              {:else}
                <TimeList value={d.end} start={d.start} onpick={(t) => ((d.end = t), (list = null))} />
              {/if}
            {/key}
          </div>
        {:else if duration}
          <div class="sub">{fmtDuration(duration)}{#if d.end < d.start}, до следующего дня{/if}</div>
        {/if}
      {:else}
        <div class="r">
          <span class="k">Дней</span>
          {#if d.days > 1}<span class="hint">до {fmtShort(addDays(d.date, d.days - 1))}</span>{/if}
          <div class="stepper">
            <button onclick={() => (d.days = Math.max(1, d.days - 1))} aria-label="Меньше">−</button>
            <span class="num">{d.days}</span>
            <button onclick={() => (d.days = d.days + 1)} aria-label="Больше">+</button>
          </div>
        </div>
      {/if}
      <label class="r">
        <span class="k">Весь день</span>
        <input type="checkbox" class="toggle" checked={d.allDay} onchange={(e) => setAllDay(e.currentTarget.checked)} />
      </label>
    </div>
  {/if}

  <div class="sec">
    {#if d.date}
      <button class="fold" class:open={fold === 'repeat'} onclick={() => unfold('repeat')}>
        <Icon name="repeat" size={16} /><span class="k">Повтор</span><span class="val" class:set={!!d.rule}>{repeatText}</span><span class="chev"><Icon name="down" size={14} /></span>
      </button>
      {#if fold === 'repeat'}
        <div class="inner">
          {#each presets as p (p.key)}
            <button class="opt" class:on={presetKey === p.key} onclick={() => setPreset(p.key)}>
              <span>{p.label}</span>{#if presetKey === p.key}<Icon name="check" size={15} stroke={2.6} />{/if}
            </button>
          {/each}
          <button class="opt" class:on={presetKey === 'custom'} onclick={() => setPreset('custom')}>
            <span>Другой…</span>{#if presetKey === 'custom'}<Icon name="check" size={15} stroke={2.6} />{/if}
          </button>
          {#if d.rule && presetKey === 'custom'}
            <div class="r">
              <span class="k">Каждые</span>
              <div class="stepper">
                <button onclick={() => d.rule && (d.rule.interval = Math.max(1, d.rule.interval - 1))} aria-label="Реже">−</button>
                <span class="num">{d.rule.interval}</span>
                <button onclick={() => d.rule && (d.rule.interval = d.rule.interval + 1)} aria-label="Чаще">+</button>
              </div>
              <select value={d.rule.freq} onchange={(e) => setFreq(e.currentTarget.value as Freq)} aria-label="Единица">
                {#each units as u (u.f)}<option value={u.f}>{u.label}</option>{/each}
              </select>
            </div>
            {#if d.rule.freq === 'WEEKLY'}
              <div class="days">
                {#each WEEKDAYS as w, i (w)}
                  <button class="wd" class:on={(d.rule.byday.length ? d.rule.byday : [weekday(ruleFrom)]).includes(i)} onclick={() => toggleDay(i)}>{w}</button>
                {/each}
              </div>
            {/if}
          {/if}
          {#if d.rule}
            <div class="r">
              <span class="k">Конец</span>
              <select value={d.until ? 'date' : 'never'} onchange={(e) => (d.until = e.currentTarget.value === 'date' ? addDays(d.date || app.today, 30) : '')}>
                <option value="never">Без конца</option>
                <option value="date">В дату</option>
              </select>
              {#if d.until}<input type="date" bind:value={d.until} aria-label="Последний день повтора" />{/if}
            </div>
          {/if}
        </div>
      {/if}

      {#if !d.allDay}
        <button class="fold" class:open={fold === 'at'} onclick={() => unfold('at')} title="Во сколько само событие внутри блока: приём, поезд, начало фильма">
          <Icon name="target" size={16} /><span class="k">Точно в</span><span class="val" class:set={!!d.at}>{d.at || 'Нет'}</span><span class="chev"><Icon name="down" size={14} /></span>
        </button>
        {#if fold === 'at'}
          <div class="inner">
            <p class="explain">Во сколько само событие внутри блока: приём у врача, поезд, начало фильма. На блоке это линия.</p>
            <TimeList value={d.at} start={d.start} end={d.end} onpick={(t) => ((d.at = t), (fold = null))} />
            {#if d.at}<button class="link" onclick={() => ((d.at = ''), (fold = null))}>Убрать</button>{/if}
          </div>
        {/if}
      {/if}
    {/if}

    {#if d.date}
      <button class="fold" class:open={fold === 'remind'} onclick={() => unfold('remind')}>
        <Icon name="bell" size={16} /><span class="k">Напоминание</span><span class="val" class:set={!!remindList.length}
          >{remindSummary(d.remind, d.allDay) || 'Нет'}</span
        ><span class="chev"><Icon name="down" size={14} /></span>
      </button>
      {#if fold === 'remind'}
        <div class="inner">
          {#each remindOpts as v (v)}
            <button class="opt" class:on={remindList.includes(v)} onclick={() => toggleRemind(v)}>
              <span>{remindLabel(v, d.allDay)}</span>{#if remindList.includes(v)}<Icon name="check" size={15} stroke={2.6} />{/if}
            </button>
          {/each}
          {#if custom}
            <div class="r custom">
              <span class="k">За</span>
              <input class="tf num" type="number" min="0" max={d.allDay ? MAX_LEAD_DAYS : 999} bind:value={custom.n} aria-label="Сколько" />
              {#if d.allDay}
                <span class="unit">дн. в</span>
                <select bind:value={custom.time} aria-label="Во сколько">
                  {#each DAY_TIMES as t (t)}<option value={t}>{t}</option>{/each}
                </select>
              {:else}
                <select bind:value={custom.unit} aria-label="Единица">
                  <option value="m">мин</option>
                  <option value="h">ч</option>
                  <option value="d">дн.</option>
                </select>
              {/if}
              <button class="add" onclick={addCustom} aria-label="Добавить" title="Добавить"><Icon name="plus" size={18} stroke={2.4} /></button>
            </div>
          {:else}
            <button class="opt" onclick={() => (custom = { n: d.allDay ? 3 : 10, unit: 'm', time: '09:00' })}><span>Другое…</span></button>
          {/if}
          <p class="explain">Приходят уведомлением на устройства, где они включены в настройках.</p>
        </div>
      {/if}
    {/if}

    <button class="fold" class:open={fold === 'deadline'} onclick={() => unfold('deadline')}>
      <Icon name="flag" size={16} /><span class="k">Срок</span><span class="val" class:set={!!d.deadline}>{d.deadline ? fmtShort(d.deadline) : 'Нет'}</span><span class="chev"><Icon name="down" size={14} /></span>
    </button>
    {#if fold === 'deadline'}
      <div class="inner">
        <DateGrid value={d.deadline} onpick={(v) => ((d.deadline = v), (fold = null))} />
        {#if d.deadline}<button class="link" onclick={() => ((d.deadline = ''), (fold = null))}>Убрать срок</button>{/if}
      </div>
    {/if}
  </div>

  {#if d.date && !series}
    <button class="clear" onclick={() => setDate('')}>Убрать дату</button>
  {/if}
</div>

<style>
  .when {
    display: flex;
    flex-direction: column;
  }
  .sec {
    display: flex;
    flex-direction: column;
    padding-top: 4px;
    margin-top: 4px;
    border-top: 1px solid var(--line);
  }
  .r {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 40px;
    padding: 0 4px;
  }
  .k {
    flex: 1 0 auto;
    font-size: 14.5px;
    text-align: left;
  }
  .tf {
    width: 68px;
    height: 32px;
    padding: 0 8px;
    border-radius: 8px;
    border: 1px solid var(--line-strong);
    background: var(--surface-2);
    color: var(--text);
    font: inherit;
    font-size: 14.5px;
    font-variant-numeric: tabular-nums;
    text-align: center;
    outline: none;
    cursor: pointer;
  }
  .tf.on,
  .tf:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }
  .dash {
    color: var(--text-3);
  }
  .sub {
    padding: 0 4px 4px;
    margin-top: -6px;
    text-align: right;
    color: var(--text-2);
    font-size: 12.5px;
  }
  .hint {
    color: var(--text-2);
    font-size: 13px;
  }
  .fold {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-height: 38px;
    padding: 0 6px;
    border-radius: 8px;
    color: var(--text);
  }
  .fold:hover {
    background: var(--surface-2);
  }
  .fold > :global(svg) {
    flex: none;
    color: var(--text-2);
  }
  .fold .k {
    flex: none;
  }
  .val {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: right;
    color: var(--text-3);
    font-size: 13.5px;
  }
  .val.set {
    color: var(--accent);
    font-weight: 600;
  }
  .chev {
    display: grid;
    color: var(--text-3);
    transition: transform 0.15s;
  }
  .fold.open .chev {
    transform: rotate(180deg);
  }
  .inner {
    display: flex;
    flex-direction: column;
    padding: 0 0 6px 6px;
  }
  .opt {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 32px;
    padding: 0 8px 0 24px;
    border-radius: 7px;
    color: var(--text);
    font-size: 14px;
    text-align: left;
  }
  .opt:hover {
    background: var(--surface-2);
  }
  .opt.on {
    color: var(--accent);
    font-weight: 600;
  }
  .explain {
    margin: 0 4px 2px;
    color: var(--text-2);
    font-size: 12.5px;
    line-height: 1.35;
  }
  .custom .k {
    flex: none;
  }
  .custom .tf.num {
    width: 52px;
    padding: 0 4px;
    cursor: text;
  }
  .unit {
    color: var(--text-2);
    font-size: 14px;
    white-space: nowrap;
  }
  .r.custom select {
    flex: none;
    min-width: 80px;
  }
  .add {
    display: grid;
    place-items: center;
    flex: none;
    margin-left: auto;
    width: 32px;
    height: 32px;
    border-radius: 8px;
    background: var(--accent);
    color: #fff;
    font-size: 14px;
    font-weight: 600;
  }
  .link {
    align-self: flex-start;
    padding: 4px;
    color: var(--accent);
    font-size: 14px;
    font-weight: 600;
  }
  .clear {
    margin-top: 6px;
    height: 34px;
    border-radius: 9px;
    border: 1px solid var(--line-strong);
    color: var(--text-2);
    font-size: 14px;
    font-weight: 550;
  }
  .clear:hover {
    background: var(--surface-2);
    color: var(--neg);
  }
  .r select,
  .r input[type='date'] {
    min-width: 0;
    height: 32px;
    padding: 0 8px;
    border-radius: 8px;
    border: 1px solid var(--line-strong);
    background: var(--surface-2);
    color: var(--text);
    font: inherit;
    font-size: 14px;
  }
  .toggle {
    appearance: none;
    flex: none;
    position: relative;
    width: 38px;
    height: 22px;
    border-radius: 11px;
    background: var(--surface-3);
    transition: background 0.15s;
    cursor: pointer;
  }
  .toggle::after {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
    transition: transform 0.15s;
  }
  .toggle:checked {
    background: var(--accent);
  }
  .toggle:checked::after {
    transform: translateX(16px);
  }
  .stepper {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .stepper button {
    width: 28px;
    height: 28px;
    border-radius: 7px;
    background: var(--surface-2);
    font-size: 17px;
  }
  .stepper .num {
    min-width: 24px;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .days {
    display: flex;
    gap: 3px;
    padding: 2px 4px 6px;
  }
  .wd {
    flex: 1;
    height: 30px;
    border-radius: 7px;
    background: var(--surface-2);
    font-size: 13px;
  }
  .wd.on {
    background: var(--accent);
    color: var(--on-accent);
  }
</style>
