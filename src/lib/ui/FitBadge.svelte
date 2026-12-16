<script lang="ts">
  // Estado do dia em palavras. O símbolo e o texto dizem tudo; a cor repete.
  import { fitLabel, type DayFit } from '$services/capacity';
  let { fit, small = false }: { fit: DayFit; small?: boolean } = $props();
  const text = $derived(fitLabel(fit));
</script>

{#if text}<span class={`fit ${fit.state}`} class:small
    >{#if fit.state === 'over'}<span aria-hidden="true">▲</span
      >{/if}{text}</span
  >{/if}

<style>
  .fit {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 9px;
    border: 1px solid var(--lmu-line, #3b5047);
    border-radius: 999px;
    color: var(--lmu-text, #eee9db);
    font-size: 0.85rem;
    line-height: 1.35;
  }
  .small {
    padding: 0;
    border: 0;
    border-radius: 0;
    font-size: 0.75rem;
  }
  .reserve {
    border-style: dashed;
    border-color: var(--lmu-control-line, #70868b);
  }
  .over {
    border-color: var(--lmu-danger, #ffb4a9);
    color: var(--lmu-danger, #ffb4a9);
    font-weight: 600;
  }
</style>
