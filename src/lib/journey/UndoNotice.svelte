<script lang="ts">
  // "X foi para amanhã. [Desfazer]": o aviso das telas que mudam o plano. O
  // botão só aparece enquanto o aviso é o da própria mudança.
  import { tick } from 'svelte';
  import { undoReplan } from '$services/replan';
  import Button from '$lib/ui/Button.svelte';
  import type { PlanUndo } from './planUndo';
  let {
    notice = $bindable(''),
    undo = $bindable(null),
    onerror,
    onundone,
    class: className = 'journey-save-status',
  }: {
    notice?: string;
    undo?: PlanUndo | null;
    onerror: (text: string) => void;
    onundone?: () => void;
    class?: string;
  } = $props();
  let busy = $state(false),
    line = $state<HTMLElement>();
  const active = $derived(!!undo && undo.text === notice);
  async function back() {
    if (!undo || busy) return;
    busy = true;
    try {
      await (undo.back ? undo.back() : undoReplan(undo.id));
      undo = null;
      notice = 'Mudança desfeita. O plano voltou ao que era.';
      onundone?.();
      // O botão some: o foco fica na frase que diz o que aconteceu.
      await tick();
      line?.focus({ preventScroll: true });
    } catch (cause) {
      undo = null;
      notice = '';
      onerror(
        cause instanceof Error ? cause.message : 'Não foi possível desfazer.',
      );
    } finally {
      busy = false;
    }
  }
</script>

<!-- O botão fica fora da região lida: o leitor de tela anuncia só a frase. -->
<div class={`${notice ? className : 'empty'} undo-notice`}>
  <p bind:this={line} role="status" tabindex="-1">{notice}</p>
  {#if active}<Button variant="quiet" size="s" disabled={busy} onclick={back}
      >Desfazer</Button
    >{/if}
</div>

<style>
  .undo-notice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 8px;
  }
  .undo-notice.empty {
    display: none;
  }
  p {
    min-height: 0;
    margin: 0;
    color: inherit;
    outline: none;
  }
</style>
