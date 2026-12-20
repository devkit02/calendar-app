<script lang="ts">
  // A meeting of the work calendar, only to look at: it is changed in Google, and the script brings the change here.

  import { blockMinutes } from '../lib/actions';
  import { colorOf, categoryName, WORK_CALENDAR, type Item } from '../lib/model';
  import { app } from '../lib/store.svelte';
  import { addDays, deviceTz, fmtDuration, fmtShort, fmtWeekdayDay } from '../lib/time';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';
  import Sheet from './Sheet.svelte';

  let { item }: { item: Item } = $props();

  const ANSWERS = { accepted: 'Да', maybe: 'Возможно', invited: 'Без ответа' };
  const duration = $derived(blockMinutes(item.start, item.end));
</script>

<Sheet title="Встреча" onclose={() => ui.close()}>
  <h2 class="title">{item.title}</h2>
  <div class="cat" style:--c={colorOf(app.model, WORK_CALENDAR)}><span class="dot"></span>{categoryName(app.model, WORK_CALENDAR)}</div>

  <div class="card group">
    <div class="row">
      <Icon name="calendar" size={19} />
      <span class="name">{fmtWeekdayDay(item.date, app.today)}</span>
    </div>
    <div class="row">
      <Icon name="clock" size={19} />
      {#if item.start}
        <span class="name">{item.start === item.end ? item.start : `${item.start}–${item.end}`}</span>
        {#if duration}<span class="value">{fmtDuration(duration)}{#if item.end < item.start}, до следующего дня{/if}</span>{/if}
      {:else if item.days > 1}
        <span class="name">Весь день, {item.days} дн.</span>
        <span class="value">до {fmtShort(addDays(item.date, item.days - 1))}</span>
      {:else}
        <span class="name">Весь день</span>
      {/if}
    </div>
    {#if item.tz && item.start && item.tz !== deviceTz()}
      <div class="row">
        <span class="ic"></span>
        <span class="name">Часовой пояс</span>
        <span class="value">{item.tz}</span>
      </div>
    {/if}
    {#if item.work}
      <div class="row">
        <Icon name="check" size={19} />
        <span class="name">Ответ</span>
        <span class="value">{ANSWERS[item.work]}</span>
      </div>
    {/if}
  </div>
  <p class="hint">Встреча из рабочего Google Календаря. Изменить её можно только там: сюда изменение придёт через минуту-две.</p>
</Sheet>

<style>
  .title {
    font-size: 22px;
    font-weight: 700;
    margin: 6px 2px 10px;
    overflow-wrap: anywhere;
  }
  .cat {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin: 0 0 14px;
    padding: 5px 11px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--c) 22%, var(--surface));
    font-size: 14px;
  }
  .dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--c);
  }
  .group {
    overflow: hidden;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 48px;
    padding: 6px 14px;
    border-bottom: 1px solid var(--line);
  }
  .row:last-child {
    border-bottom: none;
  }
  .row :global(svg) {
    color: var(--text-2);
    flex: none;
  }
  .ic {
    width: 19px;
    flex: none;
  }
  .name {
    flex: 1;
    font-size: 16px;
  }
  .value {
    color: var(--text-2);
    font-size: 15px;
  }
  .hint {
    font-size: 13px;
    color: var(--text-2);
    margin: 10px 4px;
  }
</style>
