<script lang="ts">
  import {
    reviewStatus,
    setSundayBlock,
    type WeeklyReviewState,
  } from '$services/weeklyReview';
  import { sentence } from '$services/capture';
  import Button from '$lib/ui/Button.svelte';

  // Linha da revisão semanal na Evolução (6D-4; era o cartão E3): disponível,
  // em dia ou nunca feita. Não conta dias de atraso nem acumula semanas.
  let { state: review, today }: { state?: WeeklyReviewState; today: string } =
    $props();
  const status = $derived(reviewStatus(review, today));
  const day = (date: string, weekday = false) =>
    new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR', {
      ...(weekday ? { weekday: 'long' as const } : {}),
      day: 'numeric',
      month: 'short',
    });
  // "Pôr no Dia aos domingos" (lote 6b): só a preferência; nada é criado.
  let busy = $state(false),
    error = $state('');
  async function toggleSundays(on: boolean) {
    busy = true;
    error = '';
    try {
      await setSundayBlock(on);
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível salvar.';
    } finally {
      busy = false;
    }
  }
  const localDay = (iso: string) => {
    const date = new Date(iso);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  };
</script>

<section
  class="review-card"
  class:available={status.kind === 'available'}
  class:never={status.kind === 'never'}
  aria-labelledby="weekly-review-title"
>
  <h3 id="weekly-review-title">Revisão semanal</h3>
  {#if status.kind === 'done'}
    <p>
      <span class="check" aria-hidden="true">✓</span>
      {sentence(
        `Revisão da semana feita em ${day(localDay(status.last!.doneAt!))}`,
      )}
      {sentence(`Próxima: a partir de ${day(status.nextFrom, true)}`)}
    </p>
    <a
      class="lmu-button lmu-button--secondary lmu-button--s"
      href="/revisao-semanal">Fazer agora</a
    >
  {:else if status.kind === 'available'}
    <p>
      {status.availableSince === today
        ? 'Disponível desde hoje.'
        : sentence(`Disponível desde ${day(status.availableSince, true)}`)}
      {sentence(`Última: ${day(localDay(status.last!.doneAt!), true)}`)}
    </p>
    <a
      class="lmu-button lmu-button--primary lmu-button--s"
      href="/revisao-semanal">Fazer a revisão</a
    >
    <span class="hint">Cerca de 5 min · 3 passos · pode pular qualquer um</span>
  {:else}
    <p>
      Uma vez por semana, cerca de 5 min: olhar a semana, a Roda e ajustar a
      próxima. Tudo opcional.
    </p>
    <span class="row">
      <a
        class="lmu-button lmu-button--secondary lmu-button--s"
        href="/revisao-semanal">Experimentar agora</a
      >
      {#if !review?.sundays}<Button
          variant="quiet"
          size="s"
          disabled={busy}
          onclick={() => toggleSundays(true)}>Pôr no Dia aos domingos</Button
        >{/if}
    </span>
  {/if}
  {#if review?.sundays}<p class="hint sundays">
      No Dia aos domingos, sem notificação.
      <Button
        variant="quiet"
        size="s"
        disabled={busy}
        onclick={() => toggleSundays(false)}>Tirar</Button
      >
    </p>{:else if status.kind !== 'never'}<Button
      variant="quiet"
      size="s"
      disabled={busy}
      onclick={() => toggleSundays(true)}>Pôr no Dia aos domingos</Button
    >{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
  .review-card {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    align-items: center;
    padding: 8px 4px;
    border-bottom: 1px solid var(--lmu-raised);
  }
  .review-card.available {
    background: #132528;
    box-shadow: inset 3px 0 var(--lmu-action);
    padding-left: 12px;
  }
  h3 {
    margin: 0;
    font: 600 1rem/1.4 var(--lmu-font);
  }
  p {
    flex: 1 1 16rem;
    margin: 0;
    font-size: 0.875rem;
    color: #c9d3cc;
  }
  .check {
    color: var(--lmu-positive);
    font-weight: 700;
  }
  .hint {
    font-size: 0.8125rem;
    color: var(--lmu-muted);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .sundays {
    display: flex;
    flex: 0 1 auto;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
  }
  .error {
    flex-basis: 100%;
    color: var(--lmu-danger);
  }
</style>
