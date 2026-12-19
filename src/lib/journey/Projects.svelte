<script lang="ts">
  // Projetos (Fase 4, lote 4A; lista densa desde o 6D-4): a central para
  // comparar e decidir. A ordem é da pessoa; prazo, esforço, tempo e progresso
  // aparecem separados.
  import { onMount, tick } from 'svelte';
  import { guardUpdates } from './guardUpdates';
  import { journeyQuery, type JourneySnapshot } from '$services/journeyQuery';
  import type { DayPlan } from '$services/dayLoads';
  import type { HeroProject } from '$services/db';
  import type { BoardProject } from '$services/projectBoard';
  import {
    changeProjectStatus,
    saveProjectOrder,
  } from '$services/projectService';
  import { finiteActivities, isActivityDone } from '$services/projectRules';
  import { dateKey } from '$services/rewardService';
  import { dayLabel, minutesLabel, sentence } from '$services/capture';
  import { replanTask } from '$services/replan';
  import { objectives } from '$lib/objectives/store';
  import { boardOf, watchPlans } from './projectBoardData';
  import { effortLabel, plural, resumedText, shortDate } from './projectText';
  import { newPlanId, type PlanUndo } from './planUndo';
  import {
    isDropped,
    resumeProject,
    setResumeOn,
    undoProjectChange,
  } from '$services/projectCycle';
  import ListHeading from './ListHeading.svelte';
  import ProjectDrop from './ProjectDrop.svelte';
  import ProjectForm from './ProjectForm.svelte';
  import ProjectOverview from './ProjectOverview.svelte';
  import ProjectPause from './ProjectPause.svelte';
  import ProjectRow from './ProjectRow.svelte';
  import UndoNotice from './UndoNotice.svelte';
  import ApprovedIcon from '$lib/ui/ApprovedIcon.svelte';
  import Button from '$lib/ui/Button.svelte';
  import ContextMenu from '$lib/ui/ContextMenu.svelte';
  import Dialog from '$lib/ui/Dialog.svelte';
  import Field from '$lib/ui/Field.svelte';
  import Icon from '$lib/ui/Icon.svelte';

  type View = 'active' | 'paused' | 'closed';
  /** Com poucos projetos a busca só ocuparia espaço. */
  const SEARCH_FROM = 8;
  let data = $state.raw<JourneySnapshot>(),
    plans = $state.raw<DayPlan[]>(),
    today = $state(dateKey());
  let view = $state<View>('active'),
    search = $state(''),
    ordering = $state(false),
    expanded = $state<number | null>(null),
    error = $state(''),
    notice = $state(''),
    undo = $state<PlanUndo | null>(null),
    orderUndo = $state<{ ids: number[]; text: string } | null>(null),
    busy = $state(false),
    formOpen = $state(false),
    archiveOpen = $state(false),
    dragId = $state<number | null>(null),
    dropAt = $state<number | null>(null);
  let selected = $state.raw<HeroProject>(),
    pausing = $state.raw<HeroProject>(),
    dropping = $state.raw<HeroProject>();
  let list = $state<HTMLElement>();
  guardUpdates(() => !data || busy);
  onMount(() => {
    const sub = journeyQuery().subscribe({
      next: (value) => {
        data = value;
        today = dateKey();
      },
      error: () => {
        error = 'Não foi possível ler seus projetos.';
      },
    });
    return () => sub.unsubscribe();
  });
  $effect(() => watchPlans(today, (value) => (plans = value)));

  const board = $derived(data && plans ? boardOf(data, plans, today) : null);
  const matches = (project: HeroProject) =>
    project.name
      .toLocaleLowerCase('pt-BR')
      .includes(search.trim().toLocaleLowerCase('pt-BR'));
  const active = $derived(
    board?.active.filter((row) => matches(row.project)) ?? [],
  );
  const paused = $derived(
    board?.paused.filter((row) => matches(row.project)) ?? [],
  );
  const stamp = (project: HeroProject) =>
    new Date(
      project.closedAt ??
        (isDropped(project) ? project.outcome?.at : undefined) ??
        project.updatedAt ??
        project.createdAt,
    ).getTime();
  const closedAll = $derived(
    data?.projects
      .filter((project) => ['concluido', 'arquivado'].includes(project.status))
      .sort((a, b) => stamp(b) - stamp(a)) ?? [],
  );
  const closed = $derived(closedAll.filter(matches));
  const doneOf = (id: number) => {
    const finite = finiteActivities(
      data?.tasks.filter((task) => task.projectId === id) ?? [],
    );
    return {
      done: finite.filter(isActivityDone).length,
      total: finite.length,
    };
  };
  const scale = $derived(
    Math.max(1, ...(board?.active.map((row) => row.effort.total) ?? [])),
  );
  const tabs = $derived<{ key: View; label: string; count: number }[]>([
    { key: 'active', label: 'Ativos', count: board?.active.length ?? 0 },
    { key: 'paused', label: 'Pausados', count: board?.paused.length ?? 0 },
    { key: 'closed', label: 'Encerrados', count: closedAll.length },
  ]);
  const movable = $derived(
    view === 'active' && !search.trim() && (board?.active.length ?? 0) > 1,
  );

  function say(text: string) {
    error = '';
    undo = null;
    orderUndo = null;
    notice = text;
  }
  function fail(cause: unknown, fallback: string) {
    notice = '';
    error = cause instanceof Error ? cause.message : fallback;
  }
  /** Uma ação por vez; o erro aparece na tela e nada fica pela metade. */
  async function run(action: () => Promise<void>, fallback: string) {
    if (busy) return;
    busy = true;
    try {
      await action();
    } catch (cause) {
      fail(cause, fallback);
    } finally {
      busy = false;
    }
  }
  const reorder = (ids: number[], text: string, undoable = true) =>
    run(async () => {
      const before = await saveProjectOrder(ids);
      say(text);
      if (undoable) orderUndo = { ids: before, text };
    }, 'Não foi possível mudar a ordem. Nada foi alterado.');
  async function moveTo(
    row: BoardProject,
    to: number,
    control?: 'up' | 'down',
  ) {
    const ids = board!.active.map((item) => item.id);
    const from = ids.indexOf(row.id);
    const target = Math.max(0, Math.min(ids.length - 1, to));
    if (busy || from < 0 || from === target) return;
    ids.splice(target, 0, ...ids.splice(from, 1));
    await reorder(ids, `“${row.project.name}” agora é o ${target + 1}º.`);
    if (!control) return;
    // A linha mudou de lugar: o foco acompanha, na seta que ainda serve.
    for (let i = 0; i < 40 && board?.active[target]?.id !== row.id; i++)
      await new Promise((done) => setTimeout(done, 25));
    await tick();
    const [up, down] = ['up', 'down'].map((key) =>
      list?.querySelector<HTMLButtonElement>(
        `[data-project="${row.id}"] [data-move="${key}"]`,
      ),
    );
    const [same, other] = control === 'up' ? [up, down] : [down, up];
    (same && !same.disabled ? same : other)?.focus();
  }
  function dragOver(event: DragEvent, row: BoardProject) {
    if (dragId === null) return;
    event.preventDefault();
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const below = event.clientY > box.top + box.height / 2;
    dropAt = row.position - (below ? 0 : 1);
  }
  function endDrag() {
    dragId = null;
    dropAt = null;
  }
  function drop(event: DragEvent) {
    event.preventDefault();
    const row = board?.active.find((item) => item.id === dragId);
    const at = dropAt;
    endDrag();
    if (row && at !== null) void moveTo(row, at >= row.position ? at - 1 : at);
  }
  const dropMark = (row: BoardProject) =>
    dragId === null || dropAt === null
      ? null
      : dropAt === row.position - 1
        ? ('before' as const)
        : dropAt === row.position && row.position === active.length
          ? ('after' as const)
          : null;
  const place = (row: BoardProject, day: string) =>
    run(async () => {
      const id = newPlanId();
      await replanTask(row.next!.taskId, day, id);
      const text =
        day === today
          ? `“${row.next!.title}” está no dia de hoje.`
          : sentence(`“${row.next!.title}” foi para ${dayLabel(day, today)}`);
      say(text);
      undo = { id, text };
    }, 'Não foi possível planejar. Nada foi alterado.');
  const archive = (project: HeroProject) =>
    run(async () => {
      archiveOpen = false;
      await changeProjectStatus(project.id!, 'arquivado');
      say(
        'Projeto arquivado. Missões, histórico e recompensas foram preservados.',
      );
    }, 'Não foi possível atualizar o projeto.');
  function changed(value: PlanUndo) {
    say(value.text);
    undo = value;
  }
  const resume = (project: HeroProject) =>
    run(async () => {
      const id = newPlanId();
      const change = await resumeProject(project.id!, id);
      changed({
        id,
        text: `“${project.name}”: ${resumedText(change).toLocaleLowerCase('pt-BR')}`,
        back: () => undoProjectChange(id),
      });
    }, 'Não foi possível retomar o projeto.');
  const due = $derived(
    (board?.paused ?? []).filter(
      ({ project }) =>
        project.pause?.resumeOn && project.pause.resumeOn <= today,
    ),
  );
  const forget = (project: HeroProject) =>
    run(async () => {
      await setResumeOn(project.id!, null);
      say(`“${project.name}” continua pausado, sem lembrete.`);
    }, 'Não foi possível tirar o lembrete.');
  function askArchive(project: HeroProject) {
    selected = project;
    archiveOpen = true;
  }
  function edit(project?: HeroProject) {
    selected = project;
    formOpen = true;
  }
</script>

{#snippet more(project: HeroProject)}<ContextMenu
    label={`Mais ações para ${project.name}`}
    ><a href={`/projetos/${project.id}`}>Abrir projeto</a><Button
      variant="quiet"
      onclick={() => edit(project)}>Editar projeto</Button
    >{#if project.status === 'concluido'}<Button
        variant="quiet"
        onclick={() => askArchive(project)}>Arquivar</Button
      >{:else}<Button variant="quiet" onclick={() => (dropping = project)}
        >Deixar de lado…</Button
      >{/if}</ContextMenu
  >{/snippet}

<svelte:head><title>Projetos · Level Me Up</title></svelte:head>
{#snippet summary()}{#if board}<span
      >{plural(board.active.length, 'ativo', 'ativos')}</span
    >{#if board.summary.effort.total}<span
        >falta fazer {minutesLabel(board.summary.effort.total)}</span
      >{/if}{#if board.summary.effort.undated}<span
        >{minutesLabel(board.summary.effort.undated)} sem dia</span
      >{/if}{/if}{/snippet}
{#snippet headActions()}<Button size="m" onclick={() => edit()}
    ><Icon name="plus" size={18} />Novo projeto</Button
  >{/snippet}
<div class="projects">
  <ListHeading
    title="Projetos"
    sub={board?.active.length ? summary : undefined}
    actions={headActions}
  />
  {#if error}<p role="alert" class="journey-error">{error}</p>{/if}
  {#if !data || !board}<p>Abrindo seus projetos…</p>
  {:else if !data.projects.length}
    <section class="first">
      <ApprovedIcon name="projetos_navegacao" size={48} />
      <div>
        <h2>O que você quer construir?</h2>
        <p>
          Projeto é o que leva mais de um dia. Basta um nome para começar;
          etapas, prazo e durações entram quando ajudarem.
        </p>
        <Button variant="secondary" onclick={() => edit()}
          >Criar meu primeiro projeto</Button
        >
      </div>
    </section>
  {:else}
    {#if board.active.length}<ProjectOverview {board} />{/if}

    {#each due as row (row.id)}<div class="due">
        <p>
          Você queria retomar <a href={`/projetos/${row.id}`}
            >{row.project.name}</a
          >
          {row.project.pause!.resumeOn === today
            ? 'hoje'
            : `em ${shortDate(row.project.pause!.resumeOn!, today)}`}.
        </p>
        <div class="due-tools">
          <Button
            variant="secondary"
            size="s"
            disabled={busy}
            aria-label={`Retomar ${row.project.name}`}
            onclick={() => resume(row.project)}>Retomar</Button
          ><Button
            variant="quiet"
            size="s"
            disabled={busy}
            aria-label={`Agora não: ${row.project.name}`}
            onclick={() => forget(row.project)}>Agora não</Button
          >
        </div>
      </div>{/each}

    <div class="bar">
      <div class="tabs" role="group" aria-label="Quais projetos mostrar">
        {#each tabs as tab (tab.key)}<button
            type="button"
            aria-pressed={view === tab.key}
            onclick={() => {
              view = tab.key;
              ordering = false;
            }}>{tab.label} <span>{tab.count}</span></button
          >{/each}
      </div>
      {#if data.projects.length >= SEARCH_FROM}<div class="search">
          <Field
            label="Buscar projeto"
            type="search"
            bind:value={search}
            placeholder="Buscar projeto"
          />
        </div>{/if}
      {#if movable}<button
          type="button"
          class="order-toggle"
          aria-pressed={ordering}
          onclick={() => (ordering = !ordering)}
          >{ordering ? 'Pronto' : 'Mudar a ordem'}</button
        >{/if}
    </div>

    <div class="notice" class:shown={!!notice}>
      <UndoNotice
        bind:notice
        bind:undo
        onerror={(text) => (error = text)}
      />{#if orderUndo && orderUndo.text === notice}<Button
          variant="quiet"
          size="s"
          disabled={busy}
          onclick={() =>
            reorder(orderUndo!.ids, 'A ordem voltou ao que era.', false)}
          >Desfazer ordem</Button
        >{/if}
    </div>

    {#if view === 'active'}
      {#if active.length}<div class="columns" class:ordering aria-hidden="true">
          <span></span><span>Projeto</span><span>Próxima ação</span><span
            >Falta fazer <span class="keys"
              ><i class="dated"></i>com dia <i></i>sem dia</span
            ></span
          ><span>Prazo</span><span></span>
        </div>
        <ol class="rows" bind:this={list}>
          {#each active as row (row.id)}<ProjectRow
              {row}
              {scale}
              {today}
              {movable}
              {ordering}
              {busy}
              last={row.position === board.active.length}
              task={data.tasks.find((task) => task.id === row.next?.taskId)}
              objective={$objectives.find((item) =>
                item.projectIds.includes(row.id),
              )}
              expanded={expanded === row.id}
              dragging={dragId === row.id}
              drop={dropMark(row)}
              onmove={(to, control) => moveTo(row, to, control)}
              ontoggle={() => (expanded = expanded === row.id ? null : row.id)}
              onplace={(day) => place(row, day)}
              onedit={() => edit(row.project)}
              onpause={() => (pausing = row.project)}
              ondropproject={() => (dropping = row.project)}
              ondragstart={(event) => {
                dragId = row.id;
                event.dataTransfer?.setData('text/plain', row.project.name);
                if (event.dataTransfer)
                  event.dataTransfer.effectAllowed = 'move';
              }}
              ondragend={endDrag}
              ondragover={(event) => dragOver(event, row)}
              ondrop={drop}
            />{/each}
        </ol>
      {:else}<p class="none">
          {search.trim()
            ? 'Nenhum projeto ativo com esse nome.'
            : 'Nenhum projeto ativo agora.'}
        </p>{/if}
    {:else if view === 'paused'}
      {#if paused.length}<ul class="simple">
          {#each paused as row (row.id)}<li>
              <div>
                <h2><a href={`/projetos/${row.id}`}>{row.project.name}</a></h2>
                <p>
                  <span>{row.areaName}</span>{#if row.activities.total}<span
                      >{row.activities.done} de {plural(
                        row.activities.total,
                        'atividade feita',
                        'atividades feitas',
                      )}</span
                    >{/if}{#if row.effort.total}<span
                      >falta {effortLabel(row)}</span
                    >{/if}{#if row.deadline}<span
                      >prazo {shortDate(row.deadline, today)}</span
                    >{/if}{#if row.project.pause?.resumeOn}<span
                      >retomar em {shortDate(
                        row.project.pause.resumeOn,
                        today,
                      )}</span
                    >{/if}
                </p>
              </div>
              <div class="simple-tools">
                <Button
                  variant="secondary"
                  size="s"
                  disabled={busy}
                  aria-label={`Retomar ${row.project.name}`}
                  onclick={() => resume(row.project)}>Retomar</Button
                >{@render more(row.project)}
              </div>
            </li>{/each}
        </ul>{:else}<p class="none">
          {search.trim()
            ? 'Nenhum projeto pausado com esse nome.'
            : 'Nenhum projeto pausado. Você pausa na página do projeto.'}
        </p>{/if}
    {:else if closed.length}<ul class="simple">
        {#each closed as project (project.id)}{@const count = doneOf(
            project.id!,
          )}
          <li>
            <div>
              <h2><a href={`/projetos/${project.id}`}>{project.name}</a></h2>
              <p>
                <span
                  >{project.status === 'concluido'
                    ? 'Concluído'
                    : isDropped(project)
                      ? 'Deixado de lado'
                      : 'Arquivado'} em
                  {shortDate(dateKey(new Date(stamp(project))), today)}</span
                >{#if count.total}<span
                    >{count.done} de {plural(
                      count.total,
                      'atividade feita',
                      'atividades feitas',
                    )}</span
                  >{/if}
              </p>
              {#if project.outcome?.reason || project.outcome?.result}<p
                  class="told"
                >
                  {isDropped(project)
                    ? project.outcome.reason
                    : project.outcome.result}
                </p>{/if}
            </div>
            {#if project.status !== 'arquivado'}{@render more(project)}{/if}
          </li>{/each}
      </ul>{:else}<p class="none">
        {search.trim()
          ? 'Nenhum projeto encerrado com esse nome.'
          : 'Projeto concluído ou arquivado aparece aqui.'}
      </p>{/if}
  {/if}
</div>

<ProjectForm
  bind:open={formOpen}
  project={selected}
  onSaved={() => say('Projeto salvo neste navegador.')}
/><ProjectPause
  bind:project={pausing}
  {today}
  ondone={changed}
/>{#if data}<ProjectDrop
    bind:project={dropping}
    {data}
    ondone={say}
  />{/if}<Dialog
  bind:open={archiveOpen}
  dismissible={!busy}
  title="Arquivar projeto?"
  description="O projeto sai da lista principal. Suas missões, vínculos, histórico e recompensas continuam guardados; você pode restaurá-lo depois."
  ><div class="journey-actions">
    <Button variant="quiet" onclick={() => (archiveOpen = false)}
      >Cancelar</Button
    ><Button
      variant="secondary"
      loading={busy}
      onclick={() => selected && archive(selected)}>Arquivar projeto</Button
    >
  </div></Dialog
>

<style>
  .projects {
    --project-grid: 26px minmax(0, 1.5fr) minmax(0, 1.35fr) minmax(0, 0.85fr)
      minmax(0, 1.05fr) 72px;
    display: grid;
    gap: 10px;
    container: projects / inline-size;
    max-width: 1240px;
    padding: 0 0 40px;
    color: var(--lmu-text);
  }
  .projects > :global(.list-heading) {
    margin-bottom: 0;
  }
  .first {
    display: flex;
    gap: 16px;
    align-items: center;
    padding: 18px 20px;
    border: 1px solid var(--lmu-line);
    border-radius: 10px;
    background: var(--lmu-surface);
  }
  .first h2 {
    margin: 0;
    font: 500 1.5rem/1.2 var(--lmu-display);
    color: #f1ead6;
  }
  .first p {
    margin: 6px 0 12px;
    max-width: 60ch;
    color: #c9d3cc;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    align-items: center;
  }
  .tabs {
    display: flex;
    gap: 4px;
  }
  .tabs button,
  .order-toggle {
    min-height: 36px;
    padding: 4px 10px;
    border: 0;
    border-bottom: 2px solid transparent;
    background: none;
    color: #c9d3cc;
    font: 600 0.9375rem var(--lmu-font);
    cursor: pointer;
  }
  .tabs span {
    margin-left: 2px;
    color: var(--lmu-muted);
    font-weight: 400;
    font-variant-numeric: tabular-nums;
  }
  .tabs button[aria-pressed='true'] {
    border-bottom-color: var(--lmu-action);
    color: var(--lmu-text);
  }
  .tabs button:hover,
  .order-toggle:hover {
    color: var(--lmu-action);
  }
  .order-toggle {
    font-size: 0.875rem;
  }
  .search {
    flex: 0 1 240px;
    margin-left: auto;
  }
  .search :global(input) {
    min-height: 36px;
    padding-block: 4px;
  }
  .search :global(label) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .notice {
    display: none;
    flex-wrap: wrap;
    gap: 4px 12px;
    align-items: center;
  }
  .notice.shown {
    display: flex;
  }
  .notice :global(.journey-save-status) {
    margin: 0;
  }
  .due {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 8px;
    align-items: center;
    padding: 2px 10px;
    border: 1px solid var(--lmu-line);
    border-radius: 8px;
  }
  .due p {
    flex: 1 1 14rem;
    margin: 0;
    overflow-wrap: anywhere;
  }
  .due-tools {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  .due a {
    color: var(--lmu-text);
  }
  .simple .told {
    display: -webkit-box;
    overflow: hidden;
    max-width: 68ch;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow-wrap: anywhere;
  }
  .columns {
    display: grid;
    grid-template-columns: var(--project-grid);
    align-items: end;
    gap: 0 18px;
    padding: 0 4px 5px;
    border-bottom: 1px solid var(--lmu-line);
    font-size: 0.75rem;
    color: var(--lmu-muted);
  }
  .columns.ordering {
    display: none;
  }
  .keys {
    white-space: nowrap;
  }
  .keys i {
    display: inline-block;
    width: 8px;
    height: 8px;
    margin: 0 4px 0 6px;
    border-radius: 2px;
    background: #4d655e;
  }
  .keys .dated {
    background: var(--lmu-positive);
  }
  .rows,
  .simple {
    list-style: none;
    margin: -10px 0 0;
    padding: 0;
  }
  .simple {
    margin: 0;
    border-top: 1px solid var(--lmu-line);
  }
  .simple li {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    align-items: center;
    justify-content: space-between;
    padding: 8px 4px;
    border-bottom: 1px solid var(--lmu-raised);
  }
  .simple h2 {
    margin: 0;
    font: 600 1rem/1.35 var(--lmu-font);
    overflow-wrap: anywhere;
  }
  .simple a {
    color: var(--lmu-text);
    text-decoration: none;
  }
  .simple a:hover {
    color: var(--lmu-action);
    text-decoration: underline;
  }
  .simple p {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 14px;
    margin: 2px 0 0;
    font-size: 0.8125rem;
    color: var(--lmu-muted);
    font-variant-numeric: tabular-nums;
  }
  .simple-tools {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  .none {
    margin: 0;
    padding: 24px 8px;
    color: var(--lmu-muted);
  }
  @media (max-width: 900px) {
    .projects {
      padding: 4px 0 32px;
    }
  }
  /* Na lista estreita cada projeto traz os próprios rótulos. */
  @container projects (max-width: 46rem) {
    .columns {
      display: none;
    }
    .rows {
      margin: 0;
      border-top: 1px solid var(--lmu-line);
    }
    .bar {
      gap: 4px 12px;
    }
    .tabs button {
      padding: 6px 8px;
    }
    .order-toggle {
      padding: 6px 0;
    }
    .search {
      flex: 1 1 10rem;
      margin-left: 0;
    }
    .first {
      align-items: flex-start;
    }
  }
  @media (max-width: 760px), (pointer: coarse) {
    .tabs button,
    .order-toggle,
    .search :global(input) {
      min-height: 44px;
    }
  }
</style>
