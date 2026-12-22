<script lang="ts">
  // Objetivos (lote 6D-4): uma tabela com o que você fez, quanto andou e o que
  // mudou, lado a lado e sem misturar. A criação rápida fica no topo.
  import { tick } from 'svelte';
  import { goto } from '$app/navigation';
  import type { JourneySnapshot } from '$services/journeyQuery';
  import ListHeading from '$lib/journey/ListHeading.svelte';
  import Button from '$lib/ui/Button.svelte';
  import ContextMenu from '$lib/ui/ContextMenu.svelte';
  import Icon from '$lib/ui/Icon.svelte';
  import { shortDate } from '$lib/journey/projectText';
  import AssessmentForm from './AssessmentForm.svelte';
  import ObjectiveForm from './ObjectiveForm.svelte';
  import {
    objectives,
    saveObjective,
    storeError,
    updateObjective,
  } from './store';
  import {
    createObjective,
    objectiveView,
    formatMinutes,
    STATUS_LABEL,
    WINDOW_DAYS,
    assessmentLabel,
  } from './objectives';
  let {
    snapshot,
    today,
    focusKeys,
    plannedTodayTaskIds,
  }: {
    snapshot: JourneySnapshot;
    today: string;
    focusKeys: string[];
    plannedTodayTaskIds: Set<number>;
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
  const uid = $props.id();
  async function cancel() {
    creating = false;
    await tick();
    document.getElementById(`${uid}-new`)?.focus();
  }
  let assessing = $state(''),
    notice = $state('');
  /** Fecha a ficha e devolve o foco ao ⋯ da linha que a abriu. */
  async function closeAssessment(id: string) {
    assessing = '';
    await tick();
    document
      .querySelector<HTMLElement>(
        `[data-objective="${CSS.escape(id)}"] .context-trigger`,
      )
      ?.focus();
  }
  async function setStatus(id: string, status: 'ativo' | 'pausado') {
    const ok = await updateObjective(id, (o) => ({ ...o, status }));
    notice = ok
      ? status === 'ativo'
        ? 'Objetivo reativado.'
        : 'Objetivo pausado. Projetos e rotinas continuam como estão.'
      : '';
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
  const progressLines = (view: ReturnType<typeof objectiveView>) => [
    ...view.progress.projects.map((row) => ({
      name: row.name,
      text: row.missions.total
        ? `${row.missions.done} de ${row.missions.total} atividades`
        : 'sem atividades finitas',
    })),
    ...view.progress.routines.map((row) => ({
      name: row.name,
      text: row.opportunities
        ? `${row.done} de ${row.opportunities} vezes`
        : 'sem ocasiões ainda',
    })),
    ...view.progress.tasks.map((row) => ({
      name: row.title,
      text: row.repeats
        ? `${row.completions} ${row.completions === 1 ? 'vez' : 'vezes'}`
        : row.done
          ? 'concluída'
          : 'em aberto',
    })),
  ];
  const TONE: Record<string, string> = { avancou: 'up', alcancado: 'up' };
</script>

{#snippet summary()}<span
    >{open.length === 1 ? '1 em aberto' : `${open.length} em aberto`}</span
  >{#if closed.length}<span
      >{closed.length === 1
        ? '1 encerrado'
        : `${closed.length} encerrados`}</span
    >{/if}{/snippet}
{#snippet actions()}{#if !creating && open.length}<Button
      id={`${uid}-new`}
      size="m"
      onclick={() => (creating = true)}
      ><Icon name="plus" size={18} />Novo objetivo</Button
    >{/if}{/snippet}
<section class="objectives">
  <ListHeading
    title="Objetivos"
    sub={open.length || closed.length ? summary : undefined}
    {actions}
  />
  {#if $storeError}<p role="alert" class="journey-error">
      {$storeError}
    </p>{/if}
  <p role="status" class="journey-save-status">{notice}</p>

  {#if creating || !open.length}<div
      class="create"
      class:welcome={!open.length && !creating}
    >
      {#if !open.length && !creating}
        <div class="intro">
          <h2>O que você quer alcançar?</h2>
          <p>
            Dê um nome ao resultado que quer alcançar ou manter. Depois, conecte
            os projetos e as rotinas que ajudam a chegar lá.
          </p>
        </div>
      {/if}
      <ObjectiveForm
        compact
        focusName={creating}
        areas={snapshot.areas}
        onsubmit={create}
      />
      {#if creating}<Button
          class="cancel"
          size="s"
          variant="quiet"
          onclick={cancel}>Cancelar</Button
        >{/if}
    </div>{/if}

  {#if open.length}<div class="table">
      <div class="columns" aria-hidden="true">
        <span>Objetivo</span><span>O que você fez, {WINDOW_DAYS} dias</span
        ><span>Quanto andou</span><span>O que mudou</span><span></span>
      </div>
      <ul>
        {#each open as { objective, view } (objective.id)}{@const lines =
            progressLines(view)}{@const latest = view.result.latest}
          <li data-objective={objective.id}>
            <div class="name">
              <h2>
                <a href={`/evolucao?objetivo=${objective.id}`}
                  >{objective.name}</a
                >
              </h2>
              <p class="support parts">
                <span>{areaOf(objective.areaId)?.nome ?? 'Sem área'}</span
                >{#if inFocus(objective.areaId)}<span class="focus"
                    >em foco</span
                  >{/if}{#if objective.status === 'pausado'}<span>pausado</span
                  >{/if}{#if objective.deadline}<span
                    >até {shortDate(objective.deadline, today)}</span
                  >{/if}
              </p>
            </div>
            <div class="fact">
              <span class="field">O que você fez, {WINDOW_DAYS} dias</span>
              <p>
                {#if view.effort.completions || view.effort.minutes}{view.effort
                    .completions}
                  {view.effort.completions === 1
                    ? 'conclusão'
                    : 'conclusões'}{#if view.effort.minutes}<span
                      class="support block"
                      >{formatMinutes(view.effort.minutes)} medidas</span
                    >{/if}{:else}<span class="support">nada registrado</span
                  >{/if}
              </p>
            </div>
            <div class="fact">
              <span class="field">Quanto andou</span>
              <p>
                {#each lines.slice(0, 2) as line, index (index)}<span
                    class="block">{line.name}: {line.text}</span
                  >{:else}<span class="support">nada vinculado ainda</span
                  >{/each}{#if lines.length > 2}<span class="support block"
                    >e mais {lines.length - 2}</span
                  >{/if}
              </p>
            </div>
            <div class="fact">
              <span class="field">O que mudou</span>
              <p>
                {#if latest}<strong class={TONE[latest.assessment ?? ''] ?? ''}
                    >{assessmentLabel(latest.assessment)}</strong
                  >{#if view.result.value != null && view.result.indicator?.kind === 'quantitativo'}{` · ${view.result.value}${view.result.indicator.target != null ? ` de ${view.result.indicator.target}` : ''} ${view.result.indicator.unit}`}{/if}<span
                    class="support block"
                    >em {shortDate(latest.date, today)}</span
                  >{:else}<span class="support">sem avaliação</span>{/if}
              </p>
            </div>
            <ContextMenu label={`Mais ações para ${objective.name}`}
              ><a href={`/evolucao?objetivo=${objective.id}`}>Abrir objetivo</a
              ><Button
                variant="quiet"
                onclick={() => (assessing = objective.id)}
                >Avaliar resultado</Button
              >{#if objective.status === 'ativo'}<Button
                  variant="quiet"
                  onclick={() => setStatus(objective.id, 'pausado')}
                  >Pausar objetivo</Button
                >{:else}<Button
                  variant="quiet"
                  onclick={() => setStatus(objective.id, 'ativo')}
                  >Reativar objetivo</Button
                >{/if}</ContextMenu
            >
            {#if assessing === objective.id}<div class="assess">
                <AssessmentForm
                  {objective}
                  {today}
                  onsaved={() => {
                    notice = 'Avaliação registrada.';
                    void closeAssessment(objective.id);
                  }}
                  oncancel={() => closeAssessment(objective.id)}
                />
              </div>{/if}
          </li>{/each}
      </ul>
    </div>{/if}
  {#if closed.length}<button
      type="button"
      class="closed-toggle"
      aria-expanded={showClosed}
      onclick={() => (showClosed = !showClosed)}
      >{showClosed ? 'Esconder' : 'Ver'} encerrados ({closed.length})</button
    >
    {#if showClosed}<ul class="closed">
        {#each closed as { objective } (objective.id)}<li>
            <a href={`/evolucao?objetivo=${objective.id}`}>{objective.name}</a>
            <span class="support">{STATUS_LABEL[objective.status]}</span>
          </li>{/each}
      </ul>{/if}{/if}
</section>

<style>
  .objectives {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    container: objectives / inline-size;
  }
  .objectives > :global(.list-heading) {
    margin-bottom: 0;
  }
  .objectives:has(.welcome) > :global(.list-heading) {
    background: none;
    border: 0;
  }
  .create {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    padding: 16px;
    border: 1px solid var(--lmu-line);
    border-radius: 12px;
    background: var(--lmu-surface);
  }
  .welcome {
    padding: clamp(1.25rem, 3.5cqi, 2.75rem);
    border-radius: 18px;
    background: linear-gradient(125deg, var(--lmu-surface), var(--lmu-bg));
    position: relative;
    isolation: isolate;
  }
  .welcome::before {
    content: '';
    position: absolute;
    z-index: -1;
    inset: 0 0 0 42%;
    height: min(100%, 24rem);
    background: url('/art/ui/sidebar-map.webp') 70% top / cover;
    mask-image: linear-gradient(90deg, transparent, #000 60%);
    border-radius: inherit;
  }
  .welcome:has(:global(.objective-details))::before {
    mask-image:
      linear-gradient(90deg, transparent, #000 60%),
      linear-gradient(#000 36%, transparent 83%);
    mask-composite: intersect;
  }
  .intro {
    max-width: min(56%, 32rem);
  }
  .intro h2 {
    font: 600 clamp(1.875rem, 3.5cqi, 2.75rem)/1.12 var(--lmu-display);
    text-wrap: balance;
    color: var(--lmu-heading, var(--lmu-text));
  }
  .intro p {
    line-height: 1.5;
    margin: 10px 0;
    text-wrap: pretty;
    color: var(--lmu-text);
  }
  .welcome :global(.objective-name-row) {
    width: min(65%, 39rem);
  }
  :global(html[data-game-layer='desligada']) .welcome::before {
    display: none;
  }
  :global(html[data-game-layer='desligada']) .welcome {
    padding-block: 1.5rem;
  }
  :global(html[data-game-layer='desligada']) .intro {
    max-width: 36rem;
  }
  .create > :global(.cancel) {
    justify-self: start;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .columns,
  .table li {
    display: grid;
    grid-template-columns:
      minmax(0, 1.5fr) minmax(0, 0.9fr) minmax(0, 1.7fr)
      minmax(0, 1.1fr) 36px;
    gap: 0 18px;
  }
  .columns {
    padding: 10px 14px;
    border-radius: 10px 10px 0 0;
    background: var(--lmu-surface);
    font-weight: 600;
    border-bottom: 1px solid var(--lmu-line);
    font-size: 0.75rem;
    color: var(--lmu-muted);
  }
  .table li {
    align-items: start;
    padding: 14px;
    border-bottom: 1px solid var(--lmu-line);
  }
  .table li:is(:hover, :focus-within) {
    background: var(--lmu-surface);
  }
  .name,
  .fact {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  h2 {
    margin: 0;
    font: 600 1rem/1.4 var(--lmu-font);
  }
  h2 a,
  .closed a {
    color: var(--lmu-text);
    text-decoration: none;
  }
  h2 a:hover,
  .closed a:hover {
    color: var(--lmu-action);
    text-decoration: underline;
  }
  .fact p {
    margin: 0;
    font-size: 0.9375rem;
    line-height: 1.45;
    font-variant-numeric: tabular-nums;
  }
  .support {
    margin: 0;
    font-size: 0.8125rem;
    line-height: 1.45;
    color: var(--lmu-muted);
  }
  .block {
    display: block;
  }
  .parts > span:not(:first-child)::before {
    content: '· ';
    color: var(--lmu-muted);
  }
  .parts > span:not(:last-child) {
    margin-right: 0.35em;
  }
  .focus,
  .up {
    color: var(--lmu-positive);
  }
  .assess {
    grid-column: 1 / -1;
    margin-top: 10px;
  }
  .closed-toggle {
    justify-self: start;
    min-height: 40px;
    padding: 6px 4px;
    border: 0;
    background: none;
    color: var(--lmu-muted);
    font: 600 0.875rem var(--lmu-font);
    cursor: pointer;
  }
  .closed-toggle:hover {
    color: var(--lmu-text);
  }
  .closed li {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 16px;
    align-items: baseline;
    justify-content: space-between;
    padding: 8px 4px;
    border-bottom: 1px solid var(--lmu-raised);
  }
  .field {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  @container objectives (max-width: 46rem) {
    .columns {
      display: none;
    }
    .table ul {
      display: grid;
      gap: 12px;
    }
    .welcome {
      padding: clamp(5rem, 30cqi, 11rem) 16px 10px;
    }
    .welcome::before,
    .welcome:has(:global(.objective-details))::before {
      inset: 0 0 auto;
      height: clamp(7rem, 40cqi, 14rem);
      mask-image: linear-gradient(#000 25%, transparent 94%);
    }
    .welcome :global(.objective-name-row) {
      width: 100%;
      flex-direction: column;
      align-items: stretch;
    }
    .intro {
      max-width: 32rem;
    }
    .intro p {
      font-size: 0.9375rem;
      margin-bottom: 2px;
    }
    .table li {
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 6px 8px;
      padding: 14px;
      background: var(--lmu-surface);
      border: 1px solid var(--lmu-line);
      border-radius: 12px;
    }
    .fact {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr);
      border-top: 1px solid var(--lmu-line);
      padding-top: 6px;
      gap: 8px;
      grid-column: 1 / -1;
    }
    .fact p {
      font-size: 0.8125rem;
    }
    .field {
      position: static;
      width: auto;
      height: auto;
      clip-path: none;
      font-size: 0.8125rem;
      line-height: 1.45;
      white-space: normal;
      color: var(--lmu-muted);
    }
    .table li > :global(.context-trigger) {
      grid-column: 2;
      grid-row: 1;
    }
  }
  @container objectives (max-width: 20rem) {
    .fact {
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
    }
  }
  @media (max-width: 760px), (pointer: coarse) {
    .closed-toggle {
      min-height: 44px;
    }
    .table :global(.context-trigger) {
      min-width: 44px;
      min-height: 44px;
    }
  }
</style>
