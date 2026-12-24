<script lang="ts">
  // Times to pick from, every 15 minutes, opened under a time field. Without start: the whole day. With start only: the
  // ends after it, with the length («1 ч 30 мин»), on round the clock. With start and end: the moments inside the block,
  // with how far from its start («+30 мин»). The picked time is ticked and in sight when the list opens.

  import { onMount } from 'svelte';
  import { fmtDuration, fromMin, toMin } from '../lib/time';
  import Icon from './Icon.svelte';

  let { value, start, end, onpick }: { value: string; start?: string; end?: string; onpick: (time: string) => void } = $props();

  const STEP = 15;
  const items = $derived.by(() => {
    if (!start) return Array.from({ length: 1440 / STEP }, (_, k) => ({ time: fromMin(k * STEP), note: '' }));
    const s = toMin(start);
    if (!end) return Array.from({ length: 1440 / STEP - 1 }, (_, k) => ({ time: fromMin(s + (k + 1) * STEP), note: fmtDuration((k + 1) * STEP) }));
    const len = (toMin(end) - s + 1440) % 1440 || 0;
    return Array.from({ length: Math.floor(len / STEP) + 1 }, (_, k) => ({ time: fromMin(s + k * STEP), note: k ? `+${fmtDuration(k * STEP)}` : 'начало' }));
  });

  let box = $state<HTMLElement>();

  onMount(() => {
    // The picked time, or the first one after it, or nine in the morning on an empty field.
    const want = value || (start ?? '09:00');
    const rows = [...(box?.querySelectorAll<HTMLElement>('[data-time]') ?? [])];
    const hit = rows.find((r) => r.dataset.time === want) ?? rows.find((r) => (r.dataset.time ?? '') >= want) ?? rows[0];
    if (box && hit) box.scrollTop = hit.offsetTop - box.clientHeight / 2 + hit.offsetHeight / 2;
  });
</script>

<div class="list" bind:this={box} role="listbox">
  {#each items as it (it.time)}
    <button class="row" class:on={it.time === value} data-time={it.time} role="option" aria-selected={it.time === value} onclick={() => onpick(it.time)}>
      <span class="time">{it.time}</span>
      {#if it.note}<span class="note">{it.note}</span>{/if}
      <span class="tick">{#if it.time === value}<Icon name="check" size={14} stroke={2.6} />{/if}</span>
    </button>
  {/each}
</div>

<style>
  .list {
    position: relative;
    max-height: 196px;
    overflow-y: auto;
    margin: 2px 0 6px;
    padding: 4px;
    border-radius: 10px;
    background: var(--surface-2);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    height: 32px;
    padding: 0 8px;
    border-radius: 7px;
    color: var(--text);
    font-size: 14px;
    font-variant-numeric: tabular-nums;
  }
  .row:hover {
    background: var(--surface-3);
  }
  .row.on {
    color: var(--accent);
    font-weight: 650;
  }
  .time {
    flex: 1;
    text-align: left;
  }
  .note {
    text-align: right;
    color: var(--text-3);
    font-size: 13px;
    font-weight: 450;
  }
  .tick {
    width: 16px;
    display: grid;
    place-items: center;
  }
</style>
