<script lang="ts">
  // A faixa de carga de um dia: planejado × disponível, o que falta, de onde
  // vem e o que fazer. Usada no Hoje e na visão de dia.
  import type { Snippet } from 'svelte';
  import { minutesLabel } from '$services/capture';
  import type { DayFit } from '$services/capacity';
  import { noDurationLabel, type DayLoad } from '$services/dayLoad';
  import CapacityMeter from '$lib/ui/CapacityMeter.svelte';
  import FitBadge from '$lib/ui/FitBadge.svelte';
  let {
    load,
    fit,
    label = 'Carga do dia',
    actions,
  }: {
    load: DayLoad;
    fit: DayFit;
    label?: string;
    actions?: Snippet;
  } = $props();
  const started = $derived(load.done > 0 || load.recorded > 0);
  const against = $derived(
    fit.available === null
      ? ''
      : fit.available === 0
        ? 'num dia sem tempo'
        : `de ${minutesLabel(fit.available)}`,
  );
  const parts = $derived(
    [
      { name: 'Rotinas', part: load.routines },
      { name: 'Projetos', part: load.projects },
      { name: 'Avulsas', part: load.single },
    ].filter(({ part }) => part.count),
  );
</script>

<section class="capacity" aria-label={label}>
  <p class="capacity-head">
    <span class="capacity-total"
      ><strong>{load.count ? minutesLabel(load.total) : 'Nada'}</strong>
      {load.count && load.total >= 60
        ? 'planejadas'
        : load.count
          ? 'planejados'
          : 'planejado'}
      <span class="muted">{against}</span></span
    ><FitBadge {fit} />
  </p>
  <CapacityMeter
    planned={load.total}
    done={load.done}
    available={fit.available}
    reserve={fit.reserve}
  />
  <p class="capacity-line">
    {#if started}<span><strong>Falta {minutesLabel(load.pending)}</strong></span
      ><span>feito {minutesLabel(load.done)}</span>{#if load.recorded}<span
          >tempo registrado {minutesLabel(load.recorded)}</span
        >{/if}{/if}{#if parts.length > 1 || !started}{#each parts as { name, part } (name)}<span
          >{name} {minutesLabel(part.minutes)}</span
        >{/each}{/if}{#if fit.reserve}<span
        >reserva {minutesLabel(fit.reserve)}</span
      >{/if}
  </p>
  {#if load.noDuration || load.stalled}<p class="capacity-line">
      {#if load.noDuration}<span>{noDurationLabel(load.noDuration)}</span
        >{/if}{#if load.stalled}<span
          >{load.stalled === 1
            ? '1 parada fora da conta'
            : `${load.stalled} paradas fora da conta`}</span
        >{/if}
    </p>{/if}
  {#if actions}<div class="capacity-actions">{@render actions()}</div>{/if}
</section>

<style>
  .capacity {
    display: grid;
    gap: 4px;
    padding: 12px 0 10px;
  }
  .capacity-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 4px 12px;
    margin: 0;
  }
  .capacity-total {
    font-size: 0.95rem;
    color: var(--lmu-text, #eee9db);
  }
  .capacity-total strong {
    font-size: 1.35rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .muted {
    color: var(--lmu-muted, #a6b9a6);
  }
  .capacity-line {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 14px;
    margin: 0;
    color: var(--lmu-muted, #a6b9a6);
    font-size: 0.82rem;
    font-variant-numeric: tabular-nums;
  }
  .capacity-line:empty {
    display: none;
  }
  .capacity-line strong {
    color: var(--lmu-text, #eee9db);
    font-weight: 600;
  }
  .capacity-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 4px;
  }
</style>
