<script lang="ts">
  // A question with a few answers over everything; «Отмена», Escape or a tap outside closes it without an answer.

  import { onMount } from 'svelte';
  import { ui, type Dialog } from '../lib/ui.svelte';

  let { dialog }: { dialog: Dialog } = $props();

  function close() {
    ui.dialog = null;
  }

  function answer(run: () => void) {
    close();
    run();
  }

  onMount(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
</script>

<div class="overlay" role="presentation" onclick={(e) => e.target === e.currentTarget && close()}>
  <div class="box" role="dialog" aria-modal="true" aria-label={dialog.text}>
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
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
</style>
