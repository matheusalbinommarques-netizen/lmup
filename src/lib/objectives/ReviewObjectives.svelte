<script lang="ts">
  import { tick } from 'svelte';
  // Revisão semanal › Objetivos (opcional): o esforço registrado, a última
  // avaliação e o próximo passo de cada objetivo ativo. Avaliar e replanejar
  // aqui gravam o mesmo que na página do objetivo; ignorar não grava nada.
  import type { JourneySnapshot } from '$services/journeyQuery';
  import Button from '$lib/ui/Button.svelte';
  import AssessmentForm from './AssessmentForm.svelte';
  import PlaceTask from './PlaceTask.svelte';
  import UndoNotice from '$lib/journey/UndoNotice.svelte';
  import type { PlanUndo } from '$lib/journey/planUndo';
  import { objectives } from './store';
  import {
    assessmentLabel,
    formatMinutes,
    objectiveView,
    type Assessment,
  } from './objectives';
  const uid = $props.id();
  let { snapshot, today }: { snapshot: JourneySnapshot; today: string } =
    $props();
  let assessing = $state<string | null>(null),
    notice = $state(''),
    undo = $state<PlanUndo | null>(null),
    error = $state('');
  const plannedTodayTaskIds = $derived(
    new Set(snapshot.plannedToday.map((row) => row.taskId)),
  );
  const rows = $derived(
    $objectives
      .filter((objective) => objective.status === 'ativo')
      .map((objective) => {
        const view = objectiveView(
          objective,
          { ...snapshot, plannedTodayTaskIds },
          today,
        );
        // O próximo passo: do primeiro projeto que tiver um, ou a primeira
        // missão avulsa pendente vinculada.
        const project = view.progress.projects.find((row) => row.next);
        const task = view.progress.tasks.find(
          (row) => !row.done && !row.repeats && !row.archived,
        );
        const next = project
          ? { ...project.next!, when: project.when, from: project.name }
          : task
            ? {
                taskId: task.id,
                title: task.title,
                when: task.when,
                from: null,
              }
            : null;
        return { objective, view, next };
      }),
  );
  const short = (day: string) => day.split('-').reverse().slice(0, 2).join('/');
  /** Fecha a ficha e devolve o foco ao botão que a abriu. */
  async function close(id: string) {
    assessing = null;
    await tick();
    document.getElementById(`${uid}-${id}`)?.focus();
  }
  function saved(id: string, name: string, assessment: Assessment | null) {
    void close(id);
    error = '';
    notice =
      assessment === 'alcancado'
        ? `Avaliação de "${name}" registrada. Para encerrar, abra o objetivo e marque como alcançado.`
        : `Avaliação de "${name}" registrada.`;
  }
</script>

{#if rows.length}<section
    class="review-objectives"
    aria-labelledby="review-objectives-title"
  >
    <h2 id="review-objectives-title">Objetivos</h2>
    <p class="review-objectives-hint">
      Fazer não é o mesmo que chegar lá. Se quiser, registre como está o
      resultado e ajuste o próximo passo.
    </p>
    {#if error}<p class="review-objectives-error" role="alert">{error}</p>{/if}
    <UndoNotice
      class="review-objectives-notice"
      bind:notice
      bind:undo
      onerror={(text) => (error = text)}
    />
    <ul>
      {#each rows as { objective, view, next } (objective.id)}<li>
          <div class="review-objective-head">
            <a href={`/evolucao?objetivo=${objective.id}`}>{objective.name}</a>
            {#if assessing !== objective.id}<Button
                id={`${uid}-${objective.id}`}
                size="s"
                variant="secondary"
                aria-label={`Avaliar resultado: ${objective.name}`}
                onclick={() => {
                  notice = '';
                  assessing = objective.id;
                }}>Avaliar resultado</Button
              >{/if}
          </div>
          <dl>
            <div>
              <dt>Esforço · 30 dias</dt>
              <dd>
                {#if view.effort.completions || view.effort.minutes}{view.effort
                    .completions}
                  {view.effort.completions === 1
                    ? 'conclusão'
                    : 'conclusões'}{view.effort.minutes
                    ? ` · ${formatMinutes(view.effort.minutes)} medidas`
                    : ''}{:else}nada registrado{/if}
              </dd>
            </div>
            <div>
              <dt>Resultado</dt>
              <dd>
                {#if view.result.latest}{assessmentLabel(
                    view.result.latest.assessment,
                  )} em {short(view.result.latest.date)}{:else}sem avaliação{/if}
              </dd>
            </div>
            <div class="review-objective-next">
              <dt>Próximo passo</dt>
              <dd>
                {#if next}<span
                    >{next.title}<small
                      >{next.when === 'today'
                        ? 'já está no dia de hoje'
                        : next.when
                          ? `planejado para ${short(next.when)}`
                          : 'sem dia'}{next.from
                        ? ` · ${next.from}`
                        : ''}</small
                    ></span
                  ><PlaceTask
                    taskId={next.taskId}
                    title={next.title}
                    tasks={snapshot.tasks}
                    {today}
                    when={next.when}
                    onplaced={(text, id) => {
                      error = '';
                      notice = text;
                      undo = { id, text };
                    }}
                    onfail={(text) => {
                      notice = '';
                      error = text;
                    }}
                  />{:else}nenhuma missão pendente vinculada{/if}
              </dd>
            </div>
          </dl>
          {#if assessing === objective.id}<AssessmentForm
              {objective}
              {today}
              title={`Avaliar: ${objective.name}`}
              onsaved={(assessment) =>
                saved(objective.id, objective.name, assessment)}
              oncancel={() => close(objective.id)}
            />{/if}
        </li>{/each}
    </ul>
  </section>{/if}

<style>
  .review-objectives {
    display: grid;
    gap: 10px;
    padding: 16px 20px;
    border: 1px solid var(--lmu-line);
    border-radius: 10px;
  }
  .review-objectives h2 {
    margin: 0;
    font: 500 1.5rem var(--lmu-display);
    color: #f1ead6;
  }
  .review-objectives p {
    margin: 0;
    font-size: 0.875rem;
  }
  .review-objectives-hint {
    color: var(--lmu-muted);
  }
  .review-objectives-error {
    color: var(--lmu-danger, #f2a7a7);
  }
  .review-objectives ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .review-objectives li {
    display: grid;
    gap: 10px;
    padding: 14px 0;
    border-top: 1px solid var(--lmu-line);
  }
  .review-objective-head {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    align-items: center;
    justify-content: space-between;
  }
  .review-objective-head a {
    font-weight: 600;
    color: var(--lmu-text);
    overflow-wrap: anywhere;
  }
  .review-objectives dl {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 2fr);
    gap: 10px 20px;
    margin: 0;
  }
  .review-objectives dt {
    font-size: 0.75rem;
    color: var(--lmu-muted);
  }
  .review-objectives dd {
    margin: 2px 0 0;
    font-size: 0.875rem;
  }
  .review-objective-next dd {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    align-items: center;
    justify-content: space-between;
  }
  .review-objective-next small {
    display: block;
    font-size: 0.75rem;
    color: var(--lmu-muted);
  }
  @media (max-width: 760px) {
    .review-objectives dl {
      grid-template-columns: minmax(0, 1fr);
    }
    .review-objectives :global(.lmu-button) {
      min-height: 44px;
    }
  }
</style>
