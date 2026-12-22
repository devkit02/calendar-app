<script lang="ts">
  // A question with a few answers over everything; «Отмена», Escape or a tap outside closes it without an answer.
  // On a computer a question asked at a point (the context menu, a dropped block) opens right there, beside the
  // block, so the mouse doesn't travel to the middle of the screen and back.

  import { onMount } from 'svelte';
  import { ui, type Dialog } from '../lib/ui.svelte';

  let { dialog }: { dialog: Dialog } = $props();

  const pop = $derived(!!dialog.at && ui.wide);
  let box = $state<HTMLElement>();
  let left = $state(0);
  let top = $state(0);

  /** Its top left corner a little up and left of the point, inside the window. */
  function place() {
    if (!pop || !box || !dialog.at) return;
    const { offsetWidth: w, offsetHeight: h } = box;
    left = Math.max(8, Math.min(dialog.at.x - 16, innerWidth - w - 8));
    top = Math.max(8, Math.min(dialog.at.y - 16, innerHeight - h - 8));
  }

  function close() {
    ui.dialog = null;
  }

  function answer(run: () => void) {
    close();
    run();
  }

  onMount(() => {
    place();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
</script>

<div class="overlay" class:pop role="presentation" onclick={(e) => e.target === e.currentTarget && close()}>
  <div class="box" bind:this={box} style:left={pop ? `${left}px` : undefined} style:top={pop ? `${top}px` : undefined} role="dialog" aria-modal="true" aria-label={dialog.text}>
    <p class="text">{dialog.text}</p>
    {#if dialog.note}<p class="note">{dialog.note}</p>{/if}
    <div class="buttons">
      {#each dialog.buttons as b (b.label)}
        <button class="btn" class:danger={b.danger} onclick={() => answer(b.run)}>{b.label}</button>
      {/each}
      <button class="btn cancel" onclick={close}>Отмена</button>
    </div>
  </div>
</div>

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 95;
    display: grid;
    place-items: center;
    padding: 20px;
    background: rgba(0, 0, 0, 0.35);
    animation: fade 0.15s ease;
  }
  .box {
    width: min(340px, 100%);
    padding: 18px 16px 14px;
    border-radius: 18px;
    background: var(--surface);
    box-shadow: var(--shadow-lg);
    text-align: center;
  }
  .text {
    margin: 0 0 4px;
    font-size: 17px;
    font-weight: 650;
  }
  .note {
    margin: 0 0 6px;
    font-size: 14px;
    color: var(--text-2);
  }
  .buttons {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 14px;
  }
  .btn {
    width: 100%;
    padding: 11px 14px;
    border-radius: 12px;
    background: var(--surface-3);
    color: var(--accent);
    font-size: 16px;
    font-weight: 600;
  }
  .btn.danger {
    color: var(--neg);
  }
  .btn.cancel {
    color: var(--text-2);
    background: none;
  }
  /* At a point: a card beside the block, the calendar stays in sight. */
  .overlay.pop {
    display: block;
    padding: 0;
    background: none;
    animation: none;
  }
  .pop .box {
    position: fixed;
    width: 280px;
    padding: 12px 10px 8px;
    border-radius: 14px;
    border: 1px solid var(--line-strong);
    text-align: left;
    animation: pop 0.12s ease-out;
  }
  .pop .text {
    padding: 0 4px;
    font-size: 15px;
  }
  .pop .note {
    padding: 0 4px;
    font-size: 13px;
  }
  .pop .buttons {
    gap: 2px;
    margin-top: 8px;
  }
  .pop .btn {
    padding: 8px 10px;
    border-radius: 8px;
    background: none;
    justify-content: flex-start;
    height: auto;
    text-align: left;
    font-size: 15px;
  }
  .pop .btn:hover {
    background: var(--surface-3);
  }
  @keyframes pop {
    from {
      opacity: 0;
      transform: scale(0.97);
    }
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
</style>
