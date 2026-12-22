<script lang="ts">
  // "Sua semana" no Hoje (lote 6D-2): os próximos 7 dias em barras, com a
  // mesma conta da Semana. Cada dia abre a própria página.
  import { addCalendarDays } from '$services/calendar';
  import { minutesLabel } from '$services/capture';
  import { dayPlansQuery, type DayPlan } from '$services/dayLoads';
  import CapacityMeter from '$lib/ui/CapacityMeter.svelte';
  let { today }: { today: string } = $props();
  const NAMES = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  let plans = $state.raw<DayPlan[]>([]);
  $effect(() => {
    const sub = dayPlansQuery(today, 7).subscribe({
      next: (value) => (plans = value),
      // Sem a carga, os dias continuam como caminho para a Semana.
      error: () => (plans = []),
    });
    return () => sub.unsubscribe();
  });
  const days = $derived(
    Array.from({ length: 7 }, (_, index) => {
      const date = addCalendarDays(today, index);
      const plan = plans.find((item) => item.date === date);
      return {
        date,
        plan,
        name: index
          ? `${NAMES[new Date(`${date}T12:00:00Z`).getUTCDay()]} ${Number(date.slice(8))}`
          : 'Hoje',
      };
    }),
  );
  const scale = $derived(
    Math.max(
      60,
      ...plans.map((day) => Math.max(day.load.total, day.fit.available ?? 0)),
    ),
  );
  const said = ({ load, fit }: DayPlan) =>
    fit.over
      ? `+${minutesLabel(fit.over)}`
      : fit.available === null
        ? load.count
          ? minutesLabel(load.total)
          : 'livre'
        : fit.available === 0
          ? 'sem tempo'
          : 'cabe';
</script>

<section class="week-panel" aria-labelledby="week-panel-title">
  <h2 id="week-panel-title">Sua semana</h2>
  <a class="all" href="/missoes?view=agenda">Abrir a Semana</a>
  <ul>
    {#each days as { date, plan, name } (date)}<li>
        <a href={`/missoes?view=agenda&mode=day&date=${date}`}
          ><span>{name}</span><CapacityMeter
            planned={plan?.load.total ?? 0}
            done={plan?.load.done ?? 0}
            available={plan?.fit.available ?? null}
            reserve={plan?.fit.reserve ?? 0}
            {scale}
            thin
          /><span class="said" class:over={!!plan?.fit.over}
            >{plan ? said(plan) : '…'}{#if plan?.fit.over}<span class="sr">
                além do tempo</span
              >{/if}</span
          ></a
        >
      </li>{/each}
  </ul>
</section>

<style>
  .week-panel {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: baseline;
    align-content: start;
    gap: 8px 12px;
    background: var(--lmu-surface);
    padding: 16px;
    border: 1px solid var(--lmu-line);
    border-radius: 16px;
    min-width: 0;
  }
  h2 {
    margin: 0;
    font: 650 1.5rem/1.15 var(--lmu-display);
    color: var(--lmu-text);
  }
  .all {
    padding: 6px 0;
    font-weight: 550;
    font-size: 0.8125rem;
    color: var(--lmu-positive);
  }
  ul {
    grid-column: 1 / -1;
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li a {
    display: grid;
    grid-template-columns: 3.2rem minmax(0, 1fr) minmax(4rem, auto);
    align-items: center;
    gap: 8px;
    min-height: 2.25rem;
    padding: 0 7px;
    border-radius: 7px;
    color: var(--lmu-text);
    font-size: 0.8125rem;
    text-decoration: none;
  }
  li:first-child a {
    background: #72dbc013;
    color: #a3efda;
    font-weight: 640;
  }
  li a:hover {
    background: var(--lmu-raised);
  }
  .said {
    color: var(--lmu-muted);
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .said.over {
    color: var(--lmu-over, #f08e80);
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  @media (max-width: 760px) {
    li a {
      min-height: 2.75rem;
    }
    .all {
      padding: 10px 0;
    }
  }
</style>
