<script lang="ts">
  // Prévia de objetivos: seção de Evolução entre "Focos atuais" e "Projetos".
  import { tick } from 'svelte';
  import { goto } from '$app/navigation';
  import type { JourneySnapshot } from '$services/journeyQuery';
  import ObjectiveForm from './ObjectiveForm.svelte';
  import { objectives, saveObjective, storeError } from './store';
  import {
    createObjective,
    objectiveView,
    formatMinutes,
    STATUS_LABEL,
    assessmentLabel,
  } from './objectives';
  let {
    snapshot,
    today,
    focusKeys,
    plannedTodayTaskIds,
    own = false,
  }: {
    snapshot: JourneySnapshot;
    today: string;
    focusKeys: string[];
    plannedTodayTaskIds: Set<number>;
    /** Na página própria, o título da tela já diz "Objetivos". */
    own?: boolean;
  } = $props();
  let creating = $state(false),
    showClosed = $state(false);
  const areaOf = (id: number | null | undefined) =>
    id == null ? null : snapshot.areas.find((area) => area.id === id);
  const inFocus = (id: number | null | undefined) => {
    const domain = areaOf(id)?.domain;
    return !!domain && focusKeys.includes(domain);
  };
  const rows = $derived(
    $objectives
      .map((objective) => ({
        objective,
        view: objectiveView(
          objective,
          { ...snapshot, plannedTodayTaskIds },
          today,
        ),
      }))
      .sort(
        (a, b) =>
          Number(inFocus(b.objective.areaId)) -
            Number(inFocus(a.objective.areaId)) ||
          a.objective.createdAt.localeCompare(b.objective.createdAt),
      ),
  );
  const open = $derived(
    rows.filter((row) => ['ativo', 'pausado'].includes(row.objective.status)),
  );
  const closed = $derived(
    rows.filter((row) => !['ativo', 'pausado'].includes(row.objective.status)),
  );
  let newButton = $state<HTMLButtonElement>();
  async function cancel() {
    creating = false;
    await tick();
    newButton?.focus();
  }
  let saving = $state(false);
  async function create(value: Parameters<typeof createObjective>[0]) {
    if (saving) return;
    saving = true;
    const objective = createObjective(
      value,
      new Date().toISOString(),
      crypto.randomUUID(),
    );
    const id = await saveObjective(objective);
    saving = false;
    if (!id) return;
    creating = false;
    void goto(`/evolucao?objetivo=${id}`);
  }
  // Contagens com o nome do vínculo; sem porcentagem e sem misturar
  // atividades concluídas com etapas ou com resultado.
  const progressLine = (view: ReturnType<typeof objectiveView>) => {
    const parts = [
      ...view.progress.projects.map(
        (row) =>
          `${row.name}: ${row.missions.total ? `${row.missions.done} de ${row.missions.total} atividades concluídas` : 'sem atividades finitas'}`,
      ),
      ...view.progress.routines.map(
        (row) =>
          `${row.name}: ${row.opportunities ? `${row.done} de ${row.opportunities} vezes` : 'sem ocasiões ainda'}`,
      ),
    ];
    return parts.length ? parts.join(' · ') : 'Nada vinculado ainda';
  };
</script>

<section class="objectives" aria-labelledby="objectives-title">
  <div class="objectives-head">
    <h2 id="objectives-title">{own ? 'Em andamento' : 'Objetivos'}</h2>
    <span class="objectives-muted">{open.length}</span>
    {#if !creating && open.length}<button
        type="button"
        class="objectives-button"
        bind:this={newButton}
        onclick={() => (creating = true)}>Novo objetivo</button
      >{/if}
  </div>
  {#if $storeError}<p role="alert" class="journey-error">
      {$storeError}
    </p>{/if}

  {#if creating || !open.length}<div class="objectives-create">
      {#if !open.length && !creating}<p class="objectives-intro">
          Objetivo é o resultado que você quer alcançar ou manter. Só o nome é
          obrigatório; projetos e rotinas podem servir a ele depois, e o que não
          tem objetivo continua igual.
        </p>{/if}
      <ObjectiveForm
        compact
        focusName={creating}
        areas={snapshot.areas}
        onsubmit={create}
      />
      {#if creating}<button
          type="button"
          class="objectives-quiet"
          onclick={cancel}>Cancelar</button
        >{/if}
    </div>{/if}

  {#if open.length}<ul class="objectives-list">
      {#each open as { objective, view } (objective.id)}<li
          class="objectives-row"
        >
          <div class="objectives-name">
            <a href={`/evolucao?objetivo=${objective.id}`}>{objective.name}</a>
            <span class="objectives-tags objectives-muted"
              >{areaOf(objective.areaId)?.nome ??
                'Sem área'}{#if inFocus(objective.areaId)}<span
                  class="objectives-tag objectives-focus">Em foco</span
                >{/if}{#if objective.status === 'pausado'}<span
                  class="objectives-tag">Pausado</span
                >{/if}{#if objective.deadline}<span
                  >até {objective.deadline.split('-').reverse().join('/')}</span
                >{/if}</span
            >
          </div>
          <dl class="objectives-numbers">
            <div>
              <dt>Esforço · 30 dias</dt>
              <dd>
                {view.effort.completions}
                {view.effort.completions === 1
                  ? 'conclusão'
                  : 'conclusões'}{view.effort.minutes
                  ? ` · ${formatMinutes(view.effort.minutes)}`
                  : ''}
              </dd>
            </div>
            <div>
              <dt>Progresso</dt>
              <dd>{progressLine(view)}</dd>
            </div>
            <div>
              <dt>Resultado</dt>
              <dd>
                {#if view.result.latest}{assessmentLabel(
                    view.result.latest.assessment,
                  )}{view.result.value != null &&
                  view.result.indicator?.kind === 'quantitativo'
                    ? ` · ${view.result.value}${view.result.indicator.target != null ? ` de ${view.result.indicator.target}` : ''} ${view.result.indicator.unit}`
                    : ''}{:else}<span class="objectives-muted"
                    >Sem avaliação</span
                  >{/if}
              </dd>
            </div>
          </dl>
        </li>{/each}
    </ul>{/if}
  {#if closed.length}<button
      type="button"
      class="objectives-quiet"
      aria-expanded={showClosed}
      onclick={() => (showClosed = !showClosed)}
      >{showClosed ? 'Esconder' : 'Ver'} encerrados ({closed.length})</button
    >
    {#if showClosed}<ul class="objectives-list">
        {#each closed as { objective } (objective.id)}<li
            class="objectives-row objectives-closed"
          >
            <a href={`/evolucao?objetivo=${objective.id}`}>{objective.name}</a>
            <span class="objectives-muted"
              >{STATUS_LABEL[objective.status]}</span
            >
          </li>{/each}
      </ul>{/if}{/if}
</section>

<style>
  .objectives {
    display: grid;
    gap: 12px;
  }
  .objectives-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 6px 12px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--lmu-line);
  }
  .objectives-head h2 {
    margin: 0;
    font: 500 1.75rem var(--lmu-display);
    color: #f1ead6;
  }
  .objectives-head .objectives-button {
    margin-left: auto;
  }
  .objectives-muted {
    color: var(--lmu-muted);
  }
  .objectives-intro {
    margin: 0;
    max-width: 720px;
    font-size: 0.9375rem;
    color: #c9d3cc;
  }
  .objectives-create {
    display: grid;
    gap: 10px;
    padding: 16px 18px;
    border: 1px solid var(--lmu-line);
    border-radius: 10px;
    background: var(--lmu-surface);
  }
  .objectives-button {
    display: inline-flex;
    align-items: center;
    min-height: 40px;
    padding: 6px 14px;
    border: 1px solid var(--lmu-control-line, var(--lmu-border));
    border-radius: 6px;
    background: var(--lmu-surface);
    color: var(--lmu-text);
    font: 600 0.875rem var(--lmu-font);
    cursor: pointer;
  }
  .objectives-button:hover {
    background: var(--lmu-raised);
  }
  .objectives-quiet {
    justify-self: start;
    min-height: 40px;
    padding: 6px 0;
    border: 0;
    background: none;
    color: var(--lmu-muted);
    font: 600 0.875rem var(--lmu-font);
    cursor: pointer;
  }
  .objectives-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .objectives-row {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 2.4fr);
    gap: 16px;
    align-items: center;
    min-height: 64px;
    padding: 10px 4px;
    border-bottom: 1px solid var(--lmu-raised);
  }
  .objectives-closed {
    display: flex;
    justify-content: space-between;
    min-height: 44px;
  }
  .objectives-name {
    display: grid;
    gap: 4px;
    min-width: 0;
  }
  .objectives-name a,
  .objectives-closed a {
    font-weight: 600;
    color: var(--lmu-text);
    text-decoration: none;
  }
  .objectives-name a:hover,
  .objectives-closed a:hover {
    color: var(--lmu-action);
    text-decoration: underline;
  }
  .objectives-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    font-size: 0.8125rem;
  }
  .objectives-tag {
    padding: 0 6px;
    border: 1px solid var(--lmu-line);
    border-radius: 4px;
    font-size: 0.75rem;
    font-weight: 600;
  }
  .objectives-focus {
    color: #9fd6c8;
    border-color: #7bc4b155;
  }
  .objectives-numbers {
    display: grid;
    grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr) minmax(0, 1fr);
    gap: 16px;
    margin: 0;
  }
  .objectives-numbers dt {
    font-size: 0.75rem;
    color: var(--lmu-muted);
  }
  .objectives-numbers dd {
    margin: 2px 0 0;
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 760px) {
    .objectives-head h2 {
      font: 600 1.0625rem var(--lmu-font);
      color: var(--lmu-text);
    }
    .objectives-row {
      grid-template-columns: minmax(0, 1fr);
      gap: 8px;
    }
    .objectives-numbers {
      grid-template-columns: minmax(0, 1fr);
      gap: 4px;
    }
    .objectives-numbers > div {
      display: flex;
      justify-content: space-between;
      gap: 12px;
    }
    .objectives-numbers dt {
      flex: none;
    }
    .objectives-numbers dd {
      min-width: 0;
      margin: 0;
      text-align: right;
      overflow-wrap: anywhere;
    }
    .objectives-button {
      min-height: 44px;
    }
  }
</style>
