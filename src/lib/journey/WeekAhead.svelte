<script lang="ts">
  // A próxima semana na revisão (Fase 5, lote 5B): a mesma conta da Semana.
  import type { WeekAhead } from '$services/reviewDirection';
  import { minutesLabel } from '$services/capture';
  import { addCalendarDays } from '$services/calendar';
  import { noDurationLabel, plannedLabel } from '$services/dayLoad';
  import { countLabel } from '$lib/plural';
  let { ahead, today }: { ahead: WeekAhead; today: string } = $props();
  const WEEKDAYS = 'dom. seg. ter. qua. qui. sex. sáb.'.split(' ');
  /** "hoje", "amanhã" ou "sáb. 19": curto, sem vírgula dentro da lista. */
  const day = (date: string) =>
    date === today
      ? 'hoje'
      : date === addCalendarDays(today, 1)
        ? 'amanhã'
        : `${WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()]} ${Number(date.slice(8))}`;
  const notes = $derived(
    [
      noDurationLabel(ahead.noDuration),
      ahead.available !== null && ahead.unknownDays
        ? `${countLabel(ahead.unknownDays, 'dia', 'dias')} sem tempo informado`
        : '',
    ].filter(Boolean),
  );
</script>

<section aria-labelledby="week-ahead-title">
  <h2 id="week-ahead-title">
    {ahead.from === today ? 'De hoje a sábado' : 'De domingo a sábado'}
  </h2>
  <p>
    <strong>{plannedLabel(ahead.planned)}</strong>{ahead.available === null ||
    ahead.unknownDays
      ? ''
      : `, de ${minutesLabel(ahead.available)} que você informou`}
  </p>
  {#if ahead.available !== null && ahead.unknownDays}<p>
      Nos dias com tempo informado: {minutesLabel(ahead.plannedKnown)} de {minutesLabel(
        ahead.available,
      )}.
    </p>{/if}
  {#if ahead.over.length}<p>
      Passa do tempo: {ahead.over
        .map((item) => `${day(item.date)} (${minutesLabel(item.minutes)})`)
        .join(', ')}.
    </p>{/if}
  {#if notes.length}<p class="quiet">{notes.join(' · ')}</p>{/if}
  {#if ahead.available === null}<p class="quiet">
      Informe seu tempo por dia na Semana para saber se cabe.
    </p>{/if}
  <a href="/missoes?view=agenda">Abrir a Semana</a>
</section>

<style>
  section {
    display: grid;
    gap: 6px;
    justify-items: start;
    padding: 14px 16px;
    border: 1px solid var(--lmu-line);
    border-radius: 10px;
    background: var(--lmu-surface);
  }
  h2 {
    margin: 0;
    font-size: 1rem;
  }
  p {
    margin: 0;
    overflow-wrap: anywhere;
  }
  strong {
    font-size: 1.25rem;
  }
  .quiet {
    font-size: 0.82rem;
    color: var(--lmu-muted);
  }
  a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--lmu-text);
  }
</style>
