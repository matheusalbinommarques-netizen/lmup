<script lang="ts">
  // Ponto de partida depois de uma ausência (Fase 5, lote 5A). Diz o que há,
  // sem contar atraso, e oferece três começos.
  import type { Away } from '$services/comeback';
  import { countLabel } from '$lib/plural';
  import Button from '$lib/ui/Button.svelte';
  let {
    away,
    left,
    next,
    busy = false,
    onstart,
    ontidy,
    onlater,
  }: {
    away: Away;
    /** Quantas coisas de antes podem ser arrumadas. */
    left: number;
    next?: string;
    busy?: boolean;
    onstart: () => void;
    ontidy: () => void;
    onlater: () => void;
  } = $props();
</script>

<section class="comeback" aria-labelledby="comeback-title">
  <div class="text">
    <h2 id="comeback-title">Por onde recomeçar?</h2>
    <p>
      Seu último registro foi há {away.days} dias. {left
        ? `${countLabel(left, 'atividade de antes continua guardada', 'atividades de antes continuam guardadas')}; nada foi perdido nem descontado.`
        : 'Tudo continua guardado.'}
    </p>
  </div>
  <div class="actions">
    {#if next}<Button disabled={busy} onclick={onstart}
        >Começar com uma só</Button
      >{/if}{#if left}<Button
        variant={next ? 'secondary' : 'primary'}
        disabled={busy}
        onclick={ontidy}>Arrumar o que ficou ({left})</Button
      >{/if}<a class="lmu-button lmu-button--quiet" href="/revisao-semanal"
      >Revisar a semana</a
    ><Button variant="quiet" disabled={busy} onclick={onlater}>Agora não</Button
    >
  </div>
  {#if next}<p class="next">Começando por: {next}</p>{/if}
</section>

<style>
  .comeback {
    display: grid;
    gap: 12px;
    padding: 18px 20px;
    border: 1px solid var(--lmu-border);
    border-radius: 10px;
    background: var(--lmu-surface);
  }
  h2 {
    margin: 0;
    font: 500 1.5rem/1.2 var(--lmu-display);
    color: #f1ead6;
  }
  p {
    margin: 4px 0 0;
    color: #c9d3cc;
    overflow-wrap: anywhere;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .actions a {
    text-decoration: none;
  }
  .next {
    margin: 0;
    font-size: 0.875rem;
    color: var(--lmu-muted);
  }
</style>
