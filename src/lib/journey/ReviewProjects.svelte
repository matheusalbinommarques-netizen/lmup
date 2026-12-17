<script lang="ts">
  // Projetos na revisão (Fase 5, lote 5B): o que andou na semana revisada e,
  // com os mesmos motivos e ações da Evolução, o que merece atenção.
  import type { JourneySnapshot } from '$services/journeyQuery';
  import type { DayPlan } from '$services/dayLoads';
  import { projectsWeek, projectWeekText } from '$services/reviewDirection';
  import { boardOf, watchPlans } from './projectBoardData';
  import ProjectAttention from './ProjectAttention.svelte';
  let {
    data,
    today,
    week,
  }: { data: JourneySnapshot; today: string; week: string } = $props();
  let plans = $state.raw<DayPlan[]>();
  $effect(() => watchPlans(today, (value) => (plans = value)));
  const rows = $derived(
    plans ? projectsWeek(boardOf(data, plans, today), data, week) : [],
  );
  const moved = $derived(rows.filter((row) => row.count || row.minutes));
  const quiet = $derived(rows.filter((row) => !row.count && !row.minutes));
</script>

{#if rows.length}<section aria-labelledby="review-projects-title">
    <h2 id="review-projects-title">Projetos</h2>
    {#if moved.length}<ul>
        {#each moved as row (row.id)}<li>
            <a href={`/projetos/${row.id}`}>{row.name}</a>
            <span>{projectWeekText(row)}</span>
          </li>{/each}
      </ul>{/if}
    {#if quiet.length}<p>
        Sem registro na semana: {quiet.map((row) => row.name).join(', ')}.
      </p>{/if}
    <ProjectAttention {data} {today} />
  </section>{/if}

<style>
  section {
    display: grid;
    gap: 10px;
    padding: 16px 20px;
    border: 1px solid var(--lmu-line);
    border-radius: 10px;
  }
  h2 {
    margin: 0;
    font: 500 1.5rem var(--lmu-display);
    color: #f1ead6;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    gap: 2px;
    padding: 8px 0;
    border-top: 1px solid var(--lmu-line);
    overflow-wrap: anywhere;
  }
  a {
    font-weight: 600;
    color: var(--lmu-text);
  }
  span,
  p {
    margin: 0;
    font-size: 0.875rem;
    color: #c9d3cc;
  }
  p {
    color: var(--lmu-muted);
  }
</style>
