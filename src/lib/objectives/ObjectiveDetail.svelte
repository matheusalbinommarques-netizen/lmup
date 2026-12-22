<script lang="ts">
  // Página do objetivo (/evolucao?objetivo=id, lista densa desde o 6D-4).
  // O que você fez, quanto andou e o que mudou ficam separados e rotulados.
  import type { JourneySnapshot } from '$services/journeyQuery';
  import ProjectForm from '$lib/journey/ProjectForm.svelte';
  import Button from '$lib/ui/Button.svelte';
  import ContextMenu from '$lib/ui/ContextMenu.svelte';
  import ListHeading from '$lib/journey/ListHeading.svelte';
  import SidePanel from '$lib/ui/SidePanel.svelte';
  import Dialog from '$lib/ui/Dialog.svelte';
  import ObjectiveForm from './ObjectiveForm.svelte';
  import AssessmentForm from './AssessmentForm.svelte';
  import PlaceTask from './PlaceTask.svelte';
  import { goalCount } from '$services/frequency';
  import UndoNotice from '$lib/journey/UndoNotice.svelte';
  import type { PlanUndo } from '$lib/journey/planUndo';
  import {
    objectives,
    objectivesReady,
    updateObjective,
    deleteObjective,
    storeError,
  } from './store';
  import {
    assessmentLabel,
    formatMinutes,
    linkProject,
    linkRoutine,
    linkTask,
    linkableTask,
    objectiveView,
    STATUS_LABEL,
    WINDOW_DAYS,
    type Assessment,
    type ObjectiveStatus,
  } from './objectives';
  import { tick } from 'svelte';
  import { goto } from '$app/navigation';
  const uid = $props.id();
  let {
    snapshot,
    today,
    focusKeys,
    plannedTodayTaskIds,
    id,
  }: {
    snapshot: JourneySnapshot;
    today: string;
    focusKeys: string[];
    plannedTodayTaskIds: Set<number>;
    id: string;
  } = $props();
  const objective = $derived($objectives.find((row) => row.id === id));
  const view = $derived(
    objective
      ? objectiveView(objective, { ...snapshot, plannedTodayTaskIds }, today)
      : null,
  );
  const area = $derived(
    objective?.areaId == null
      ? null
      : snapshot.areas.find((row) => row.id === objective.areaId),
  );
  const focused = $derived(!!area?.domain && focusKeys.includes(area.domain));
  let editing = $state(false),
    projectFormOpen = $state(false),
    linkingProject = $state(''),
    linkingRoutine = $state(''),
    linkingTask = $state(''),
    assessing = $state(false),
    confirmDelete = $state(false),
    notice = $state(''),
    error = $state('');
  const freeProjects = $derived(
    snapshot.projects.filter(
      (project) =>
        project.id !== undefined &&
        !['arquivado'].includes(project.status) &&
        !objective?.projectIds.includes(project.id),
    ),
  );
  const freeRoutines = $derived(
    snapshot.routines.filter(
      (routine) =>
        !routine.mergedInto &&
        routine.status !== 'archived' &&
        !objective?.routineIds.includes(routine.id),
    ),
  );
  const freeTasks = $derived(
    snapshot.tasks.filter(
      (task) => linkableTask(task) && !objective?.taskIds.includes(task.id!),
    ),
  );
  const short = (day: string) =>
    new Intl.DateTimeFormat('pt-BR', {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(`${day}T12:00:00Z`));
  const full = (day: string) => day.split('-').reverse().join('/');
  const PROJECT_STATUS: Record<string, string> = {
    concluido: 'concluído',
    pausado: 'pausado',
    arquivado: 'arquivado',
  };
  const count = (n: number, one: string, many: string) =>
    `${n} ${n === 1 ? one : many}`;
  const sum = (rows: number[]) => rows.reduce((total, n) => total + n, 0);
  // Quanto andou: atividades com fim somadas entre projetos e missões avulsas;
  // a frequência das rotinas fica numa linha própria.
  const advance = $derived.by(() => {
    if (!view) return null;
    const { projects, routines, tasks } = view.progress;
    const single = tasks.filter((row) => !row.repeats && !row.archived);
    const total =
      sum(projects.map((row) => row.missions.total)) + single.length;
    const done =
      sum(projects.map((row) => row.missions.done)) +
      single.filter((row) => row.done).length;
    const stages = projects.flatMap((row) => (row.stages ? [row.stages] : []));
    const chances = sum(routines.map((row) => row.opportunities));
    const times = sum(routines.map((row) => row.done));
    return {
      big: total
        ? `${done} de ${count(total, 'atividade', 'atividades')}`
        : chances
          ? `${times} de ${chances} vezes`
          : 'Só repetições',
      small: [
        total && stages.length
          ? `${sum(stages.map((row) => row.done))} de ${count(sum(stages.map((row) => row.total)), 'etapa', 'etapas')}`
          : '',
        chances
          ? total
            ? `rotinas em ${times} de ${chances} vezes, 4 semanas`
            : 'rotinas, últimas 4 semanas'
          : '',
      ]
        .filter(Boolean)
        .join(' · '),
    };
  });
  type Kind = 'project' | 'routine' | 'task';
  let linking = $state<Kind | ''>('');
  /** Abre a escolha logo abaixo e leva o foco até ela. */
  async function openLinker(kind: Kind) {
    linking = kind;
    await tick();
    document.getElementById(`${uid}-${kind}`)?.focus();
  }
  async function closeLinker() {
    linking = '';
    await tick();
    document
      .getElementById(`${uid}-link`)
      ?.querySelector<HTMLElement>('.context-trigger')
      ?.focus();
  }
  let undo = $state<PlanUndo | null>(null);
  function say(text: string) {
    notice = text;
    error = '';
  }
  function placed(text: string, undoId: string) {
    say(text);
    undo = { id: undoId, text };
  }
  /** Espera a gravação; só confirma o que foi guardado. */
  async function act(change: Promise<boolean>, text: string) {
    if (await change) say(text);
    else {
      notice = '';
      error = $storeError || 'Não foi possível guardar. Nada foi alterado.';
    }
  }
  function setStatus(status: ObjectiveStatus) {
    void act(
      updateObjective(id, (o) => ({ ...o, status })),
      `Objetivo: ${STATUS_LABEL[status].toLowerCase()}.`,
    );
  }
  function addProject() {
    if (!linkingProject) return;
    const projectId = Number(linkingProject);
    const name = snapshot.projects.find((row) => row.id === projectId)?.name;
    linkingProject = '';
    void closeLinker();
    void act(
      updateObjective(id, (o) => linkProject(o, projectId)),
      `"${name}" agora serve a este objetivo.`,
    );
  }
  function addRoutine() {
    if (!linkingRoutine) return;
    const routineId = linkingRoutine;
    const name = snapshot.routines.find((row) => row.id === routineId)?.name;
    linkingRoutine = '';
    void closeLinker();
    void act(
      updateObjective(id, (o) => linkRoutine(o, routineId)),
      `Rotina "${name}" agora serve a este objetivo.`,
    );
  }
  function addTask() {
    if (!linkingTask) return;
    const taskId = Number(linkingTask);
    const title = snapshot.tasks.find((row) => row.id === taskId)?.title;
    linkingTask = '';
    void closeLinker();
    void act(
      updateObjective(id, (o) => linkTask(o, taskId)),
      `"${title}" agora serve a este objetivo.`,
    );
  }
  function placeFailed(text: string) {
    notice = '';
    error = text;
  }
  /** Fecha a ficha e devolve o foco ao botão que a abriu. */
  async function closeAssessment() {
    assessing = false;
    await tick();
    document.getElementById(`${uid}-assess-open`)?.focus();
  }
  function assessed(assessment: Assessment | null) {
    void closeAssessment();
    say(
      assessment === 'alcancado'
        ? 'Avaliação registrada. Se o resultado chegou, você pode marcar o objetivo como alcançado em “Pausar ou encerrar”.'
        : 'Avaliação registrada.',
    );
  }
</script>

{#if !$objectivesReady}<p class="muted">
    Carregando o objetivo…
  </p>{:else if !objective || !view}<ListHeading
    title="Objetivo não encontrado"
    back={{ href: '/evolucao?view=objetivos', label: 'Objetivos' }}
  />
  <p>Ele pode ter sido excluído ou arquivado em outra aba.</p>{:else}
  {#snippet summary()}{#if objective.status !== 'ativo'}<span
        ><strong>{STATUS_LABEL[objective.status].toLowerCase()}</strong></span
      >{/if}<span>{area?.nome ?? 'Sem área'}</span>{#if focused}<span
        class="focus">área em foco</span
      >{/if}{#if objective.horizon}<span
        >{objective.horizon === 'continuo'
          ? 'contínuo'
          : 'com ponto de chegada'}</span
      >{/if}{#if objective.deadline}<span>até {full(objective.deadline)}</span
      >{/if}{/snippet}
  {#snippet headActions()}{#if objective.status !== 'ativo'}<Button
        size="s"
        variant="secondary"
        onclick={() => setStatus('ativo')}>Reativar objetivo</Button
      >{/if}<ContextMenu
      label={objective.status === 'ativo'
        ? 'Pausar ou encerrar o objetivo'
        : 'Mais ações do objetivo'}
      text={objective.status === 'ativo'
        ? 'Pausar ou encerrar ▾'
        : 'Mais ações ▾'}
      >{#if objective.status === 'ativo'}<Button
          variant="quiet"
          onclick={() => setStatus('pausado')}>Pausar objetivo</Button
        >{/if}{#if objective.status !== 'alcancado'}<Button
          variant="quiet"
          onclick={() => setStatus('alcancado')}>Marcar como alcançado</Button
        >{/if}{#if objective.status !== 'encerrado'}<Button
          variant="quiet"
          onclick={() => setStatus('encerrado')}>Encerrar sem alcançar</Button
        >{/if}<Button variant="danger" onclick={() => (confirmDelete = true)}
        >Excluir…</Button
      >
      <p class="menu-note">
        Encerrar ou pausar não apaga vínculos nem histórico. Projetos e rotinas
        continuam como estão.
      </p></ContextMenu
    ><Button size="s" variant="secondary" onclick={() => (editing = true)}
      >Editar objetivo</Button
    >{/snippet}
  <article class="objective">
    <ListHeading
      title={objective.name}
      back={{ href: '/evolucao?view=objetivos', label: 'Objetivos' }}
      sub={summary}
      actions={headActions}
    />
    {#if error}<p role="alert" class="journey-error">{error}</p>{/if}
    <UndoNotice bind:notice bind:undo onerror={(text) => (error = text)} />

    <section class="trio" aria-label="Como está">
      <div>
        <h2>O que você fez, {WINDOW_DAYS} dias</h2>
        {#if view.effort.completions || view.effort.minutes}<p class="big">
            {count(view.effort.completions, 'conclusão', 'conclusões')}
          </p>
          <p>
            {view.effort.minutes
              ? `${formatMinutes(view.effort.minutes)} medidas`
              : 'sem tempo medido'} · em {count(
              view.effort.days,
              'dia',
              'dias',
            )}
          </p>{:else}<p class="big dim">Nada ainda</p>
          <p>
            {view.hasLinks
              ? 'Nenhuma conclusão nos vínculos nestes 30 dias.'
              : 'Aparece quando um projeto, rotina ou missão servir a este objetivo.'}
          </p>{/if}
      </div>
      <div>
        <h2>Quanto andou</h2>
        {#if view.hasLinks && advance}<p class="big">{advance.big}</p>
          {#if advance.small}<p>{advance.small}</p>{/if}{:else}<p
            class="big dim"
          >
            Sem vínculos
          </p>{/if}
      </div>
      <div>
        <h2>O que mudou</h2>
        {#if view.result.indicator?.kind === 'quantitativo' && view.result.value != null}<p
            class="big"
          >
            {view.result.value}{view.result.indicator.target != null
              ? ` de ${view.result.indicator.target}`
              : ''} <small>{view.result.indicator.unit}</small>
          </p>{:else if view.result.latest}<p class="big">
            {assessmentLabel(view.result.latest.assessment)}
          </p>{:else}<p class="big dim">Sem avaliação</p>{/if}
        <p>
          {view.result.latest
            ? `${
                view.result.indicator?.kind === 'quantitativo' &&
                view.result.latest.assessment
                  ? `${assessmentLabel(view.result.latest.assessment)} em`
                  : 'em'
              } ${short(view.result.latest.date)}`
            : 'Só muda quando você registra.'}
        </p>
        {#if !assessing}<Button
            id={`${uid}-assess-open`}
            size="s"
            onclick={() => (assessing = true)}>Avaliar resultado</Button
          >{/if}
      </div>
    </section>
    {#if assessing}<AssessmentForm
        {objective}
        {today}
        onsaved={assessed}
        oncancel={closeAssessment}
      />{/if}

    <div class="columns">
      <div class="main">
        <section aria-labelledby={`${uid}-links`}>
          <div class="section-head" id={`${uid}-link`}>
            <h2 id={`${uid}-links`}>O que serve a este objetivo</h2>
            <ContextMenu label="Vincular algo a este objetivo" text="Vincular ▾"
              ><Button variant="quiet" onclick={() => openLinker('project')}
                >Projeto existente…</Button
              ><Button variant="quiet" onclick={() => (projectFormOpen = true)}
                >Criar projeto…</Button
              ><Button variant="quiet" onclick={() => openLinker('routine')}
                >Rotina…</Button
              ><Button variant="quiet" onclick={() => openLinker('task')}
                >Missão avulsa…</Button
              ></ContextMenu
            >
          </div>
          {#if linking}<div class="linker">
              {#if linking === 'project' && freeProjects.length}<label
                  class="sr-only"
                  for={`${uid}-project`}>Projeto existente</label
                ><select id={`${uid}-project`} bind:value={linkingProject}>
                  <option value="">Escolha um projeto…</option>
                  {#each freeProjects as project (project.id)}<option
                      value={String(project.id)}>{project.name}</option
                    >{/each}
                </select><Button
                  size="s"
                  disabled={!linkingProject}
                  onclick={addProject}>Vincular</Button
                >{:else if linking === 'routine' && freeRoutines.length}<label
                  class="sr-only"
                  for={`${uid}-routine`}>Rotina existente</label
                ><select id={`${uid}-routine`} bind:value={linkingRoutine}>
                  <option value="">Escolha uma rotina…</option>
                  {#each freeRoutines as routine (routine.id)}<option
                      value={routine.id}>{routine.name}</option
                    >{/each}
                </select><Button
                  size="s"
                  disabled={!linkingRoutine}
                  onclick={addRoutine}>Vincular</Button
                >{:else if linking === 'task' && freeTasks.length}<label
                  class="sr-only"
                  for={`${uid}-task`}>Missão avulsa</label
                ><select id={`${uid}-task`} bind:value={linkingTask}>
                  <option value="">Escolha uma missão…</option>
                  {#each freeTasks as task (task.id)}<option
                      value={String(task.id)}>{task.title}</option
                    >{/each}
                </select><Button
                  size="s"
                  disabled={!linkingTask}
                  onclick={addTask}>Vincular</Button
                >{:else}<p class="muted" id={`${uid}-${linking}`} tabindex="-1">
                  {#if linking === 'project'}Nenhum outro projeto disponível.{:else if linking === 'routine'}Nenhuma
                    outra rotina disponível. <a href="/missoes?view=routines"
                      >Criar em Rotinas</a
                    >{:else}Nenhuma missão avulsa em aberto. As de projeto e de
                    rotina já servem pelo vínculo deles.{/if}
                </p>{/if}<Button size="s" variant="quiet" onclick={closeLinker}
                >Cancelar</Button
              >
            </div>{/if}
          {#if view.hasLinks}<ul>
              {#each view.progress.projects as row (row.id)}<li
                  class="objective-row objective-row--project"
                >
                  <div class="copy">
                    <a href={`/projetos/${row.id}`}>{row.name}</a>
                    <p class="parts">
                      <span
                        >Projeto{PROJECT_STATUS[row.status]
                          ? ` ${PROJECT_STATUS[row.status]}`
                          : ''}</span
                      ><span
                        >{row.missions.total
                          ? `${row.missions.done} de ${count(row.missions.total, 'atividade', 'atividades')}`
                          : 'nenhuma atividade com fim'}</span
                      >{#if row.stages}<span
                          >{row.stages.done} de {count(
                            row.stages.total,
                            'etapa',
                            'etapas',
                          )}</span
                        >{/if}{#if row.effort.completions}<span
                          >{count(
                            row.effort.completions,
                            'conclusão',
                            'conclusões',
                          )} em 30 dias</span
                        >{/if}
                    </p>
                    {#if row.next}<p>
                        Próxima ação:
                        <a href={`/missao/${row.next.taskId}`}
                          >{row.next.title}</a
                        >
                      </p>{:else if row.status === 'em_andamento' || row.status === 'planejando'}<p
                      >
                        <a href={`/projetos/${row.id}`}
                          >{row.missions.total
                            ? 'Tudo feito: encerrar ou continuar'
                            : 'Criar a primeira missão'}</a
                        >
                      </p>{/if}
                  </div>
                  <div class="plan">
                    {#if row.next}<PlaceTask
                        compact
                        taskId={row.next.taskId}
                        title={row.next.title}
                        tasks={snapshot.tasks}
                        {today}
                        when={row.when}
                        onplaced={placed}
                        onfail={placeFailed}
                      />{/if}<ContextMenu label={`Mais ações para ${row.name}`}
                      ><a href={`/projetos/${row.id}`}>Abrir projeto</a><Button
                        variant="quiet"
                        aria-label={`Desvincular ${row.name}`}
                        onclick={() => {
                          void act(
                            updateObjective(id, (o) =>
                              linkProject(o, row.id, false),
                            ),
                            `"${row.name}" não serve mais a este objetivo.`,
                          );
                        }}>Desvincular</Button
                      ></ContextMenu
                    >
                  </div>
                </li>{/each}
              {#each view.progress.routines as row (row.id)}<li
                  class="objective-row objective-row--routine"
                >
                  <div class="copy">
                    <a href="/missoes?view=routines">{row.name}</a>
                    <p class="parts">
                      <span
                        >Rotina{row.status === 'active'
                          ? ''
                          : row.status === 'paused'
                            ? ' pausada'
                            : ' arquivada'}</span
                      ><span
                        >{row.opportunities
                          ? `${row.done} de ${row.opportunities} vezes em 4 semanas`
                          : 'sem ocasiões ainda'}</span
                      >
                    </p>
                  </div>
                  <div class="plan">
                    <ContextMenu label={`Mais ações para ${row.name}`}
                      ><a href="/missoes?view=routines">Abrir Rotinas</a><Button
                        variant="quiet"
                        aria-label={`Desvincular ${row.name}`}
                        onclick={() => {
                          void act(
                            updateObjective(id, (o) =>
                              linkRoutine(o, row.id, false),
                            ),
                            `Rotina "${row.name}" não serve mais a este objetivo.`,
                          );
                        }}>Desvincular</Button
                      ></ContextMenu
                    >
                  </div>
                </li>{/each}
              {#each view.progress.tasks as row (row.id)}<li
                  class="objective-row objective-row--task"
                >
                  <div class="copy">
                    <a href={`/missao/${row.id}`}>{row.title}</a>
                    <p class="parts">
                      <span
                        >Missão{row.archived
                          ? ' arquivada'
                          : row.repeats
                            ? ' que se repete'
                            : row.done
                              ? ' concluída'
                              : ''}</span
                      >{#if row.goal}<span
                          >nesta semana: {goalCount(row.goal)}</span
                        >{:else if row.repeats}<span
                          >{count(row.completions, 'vez', 'vezes')} em 30 dias</span
                        >{/if}
                    </p>
                  </div>
                  <div class="plan">
                    {#if !row.repeats && !row.done && !row.archived}<PlaceTask
                        compact
                        taskId={row.id}
                        title={row.title}
                        tasks={snapshot.tasks}
                        {today}
                        when={row.when}
                        onplaced={placed}
                        onfail={placeFailed}
                      />{/if}<ContextMenu label={`Mais ações para ${row.title}`}
                      ><a href={`/missao/${row.id}`}>Abrir missão</a><Button
                        variant="quiet"
                        aria-label={`Desvincular ${row.title}`}
                        onclick={() => {
                          void act(
                            updateObjective(id, (o) =>
                              linkTask(o, row.id, false),
                            ),
                            `"${row.title}" não serve mais a este objetivo.`,
                          );
                        }}>Desvincular</Button
                      ></ContextMenu
                    >
                  </div>
                </li>{/each}
            </ul>{:else}<p class="muted empty">
              Nada serve a este objetivo ainda. Vincule um projeto, uma rotina
              ou uma missão, ou deixe assim.
            </p>{/if}
        </section>

        <section class="objective-history" aria-labelledby={`${uid}-history`}>
          <div class="section-head">
            <h2 id={`${uid}-history`}>Avaliações e ajustes</h2>
            {#if view.result.entries.length}<span class="muted"
                >{view.result.entries.length}</span
              >{/if}
          </div>
          {#if view.result.entries.length}<ol>
              {#each view.result.entries as entry (entry.id)}<li>
                  <strong
                    >{assessmentLabel(entry.assessment)}{entry.value != null &&
                    objective.indicator?.kind === 'quantitativo'
                      ? ` · ${entry.value} ${objective.indicator.unit}`
                      : ''}</strong
                  ><span class="muted">{full(entry.date)}</span>
                  {#if entry.note}<p>{entry.note}</p>{/if}
                  {#if entry.adjustment}<p>
                      <strong>Ajuste:</strong>
                      {entry.adjustment}
                    </p>{/if}
                </li>{/each}
            </ol>{:else}<p class="muted empty">
              Nenhuma avaliação ainda. Uma por semana ou por mês costuma bastar;
              não há cobrança.
            </p>{/if}
        </section>
      </div>
      <aside aria-label="Sobre o objetivo">
        {#if objective.reason}<SidePanel title="Por que importa"
            ><p>{objective.reason}</p></SidePanel
          >{/if}
        {#if objective.expected}<SidePanel title="Resultado esperado"
            ><p>{objective.expected}</p></SidePanel
          >{/if}
        {#if objective.criterion}<SidePanel title="Como vou saber"
            ><p>{objective.criterion}</p></SidePanel
          >{/if}
        {#if !objective.reason && !objective.expected && !objective.criterion}<SidePanel
            title="Por que importa"
            ><p class="muted">
              Sem motivo nem critério ainda. <button
                type="button"
                class="inline"
                onclick={() => (editing = true)}>Acrescentar</button
              > quando quiser; ajuda a avaliar o resultado depois.
            </p></SidePanel
          >{/if}
        <details class="how lmu-fold">
          <summary>Como estes números são contados</summary>
          <p>
            <strong>O que você fez:</strong> conclusões no que está vinculado. Tempo
            só onde houve cronômetro.
          </p>
          <p>
            <strong>Quanto andou:</strong> atividades com fim e etapas dos projetos;
            frequência das rotinas. Uma etapa conta quando todas as atividades com
            fim dela estão concluídas. Avançar o plano não prova o resultado.
          </p>
          <p>
            <strong>O que mudou:</strong> só o que você avalia. O app não deduz resultado
            do esforço.
          </p>
        </details>
      </aside>
    </div>
  </article>

  <Dialog bind:open={confirmDelete} title="Excluir este objetivo?">
    <p>
      “{objective.name}” e suas avaliações sairão da jornada atual. Cópias e
      recuperações anteriores podem manter esses dados e trazê-los de volta se
      forem importadas. Projetos, rotinas e missões vinculados continuam como
      estão.
    </p>
    <footer>
      <Button variant="quiet" onclick={() => (confirmDelete = false)}
        >Manter</Button
      ><Button
        variant="danger"
        onclick={async () => {
          if (await deleteObjective(id)) void goto('/evolucao?view=objetivos');
          else {
            confirmDelete = false;
            error = $storeError;
          }
        }}>Excluir objetivo</Button
      >
    </footer>
  </Dialog>
  <Dialog bind:open={editing} title="Editar objetivo" wide>
    {#if editing}<ObjectiveForm
        areas={snapshot.areas}
        {objective}
        submitLabel="Salvar"
        onsubmit={(value) => {
          editing = false;
          void act(
            updateObjective(id, (o) => ({ ...o, ...value })),
            'Objetivo atualizado.',
          );
        }}
        oncancel={() => (editing = false)}
      />{/if}
  </Dialog>
  <ProjectForm
    bind:open={projectFormOpen}
    onSaved={(projectId) => {
      void act(
        updateObjective(id, (o) => linkProject(o, projectId)),
        'Projeto criado e vinculado a este objetivo.',
      );
    }}
  />
{/if}

<style>
  .objective {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }
  .objective > :global(.list-heading) {
    margin-bottom: 0;
  }
  .muted {
    font-size: 0.875rem;
    color: var(--lmu-muted);
  }
  .focus {
    color: #9fd6c8;
  }
  .menu-note {
    margin: 6px 8px 4px;
    font-size: 0.8125rem;
    line-height: 1.45;
    color: var(--lmu-muted);
  }
  .trio {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    border: 1px solid var(--lmu-line);
    border-radius: 14px;
    background: linear-gradient(
      120deg,
      var(--lmu-surface),
      color-mix(in srgb, var(--lmu-surface), var(--lmu-positive) 4%)
    );
  }
  .trio > div {
    display: grid;
    gap: 5px;
    align-content: start;
    justify-items: start;
    min-width: 0;
    padding: 16px 18px;
    overflow-wrap: anywhere;
  }
  .trio > div + div {
    border-left: 1px solid var(--lmu-line);
  }
  .trio h2 {
    margin: 0;
    font: 600 0.875rem/1.4 var(--lmu-font);
    color: var(--lmu-positive);
  }
  .trio > div:nth-child(2) h2 {
    color: var(--lmu-discovery);
  }
  .trio > div:last-child h2 {
    color: var(--lmu-text);
  }
  .trio p {
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.45;
    color: #c9d3cc;
  }
  .trio .big {
    font: 600 1.625rem/1.17 var(--lmu-display);
    color: var(--lmu-text);
    font-variant-numeric: tabular-nums;
  }
  .big small {
    font-family: var(--lmu-font);
    font-size: 0.875rem;
    font-weight: 400;
    color: var(--lmu-muted);
  }
  .trio .dim {
    font-size: 1.375rem;
    color: var(--lmu-muted);
  }
  .trio :global(.lmu-button) {
    margin-top: 6px;
  }
  .columns {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(15rem, 19rem);
    gap: 16px 28px;
    align-items: start;
  }
  .main,
  aside {
    display: grid;
    gap: 16px;
    align-content: start;
    min-width: 0;
  }
  aside {
    gap: 12px;
  }
  .section-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    min-height: 37px;
    border-bottom: 1px solid var(--lmu-line);
  }
  .section-head h2 {
    margin: 0;
    font: 600 1.375rem/1.25 var(--lmu-display);
    color: var(--lmu-text);
  }
  .section-head > :global(.context-trigger) {
    min-height: 36px;
    margin-left: auto;
    border-color: var(--lmu-control-line);
    background: var(--lmu-surface);
    color: var(--lmu-text);
    font-weight: 600;
  }
  .linker {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    padding: 8px 0;
    border-bottom: 1px solid var(--lmu-raised);
  }
  .linker select {
    flex: 1 1 14rem;
    min-width: 0;
    max-width: 24rem;
    min-height: 36px;
    padding: 4px 10px;
    color: var(--lmu-text);
    background: var(--lmu-bg);
    border: 1px solid var(--lmu-border);
    border-radius: 6px;
    font: 0.9375rem var(--lmu-font);
  }
  .linker p {
    margin: 0;
  }
  ul,
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .objective-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 4px 14px;
    align-items: center;
    padding: 12px 4px;
    border-bottom: 1px solid var(--lmu-line);
  }
  .objective-row:is(:focus-within, :hover) {
    background: var(--lmu-surface);
  }
  .copy {
    min-width: 0;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  .copy > a {
    font-weight: 600;
    color: var(--lmu-text);
    text-decoration: none;
  }
  .copy > a:hover {
    color: var(--lmu-action);
    text-decoration: underline;
  }
  .copy p {
    margin: 1px 0 0;
    font-size: 0.8125rem;
    color: var(--lmu-muted);
    font-variant-numeric: tabular-nums;
  }
  .copy p a {
    color: #c9d3cc;
  }
  .parts > span:not(:first-child)::before {
    content: '· ';
  }
  .parts > span:not(:last-child) {
    margin-right: 0.35em;
  }
  .plan {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    justify-content: flex-end;
  }
  .empty {
    margin: 0;
    padding: 14px 4px;
    line-height: 1.5;
  }
  .objective-history li {
    display: flex;
    flex-wrap: wrap;
    gap: 0 10px;
    align-items: baseline;
    position: relative;
    padding: 12px 4px 12px 18px;
    margin-left: 5px;
    border-inline-start: 1px solid var(--lmu-line);
    overflow-wrap: anywhere;
  }
  .objective-history li::before {
    content: '';
    width: 9px;
    height: 9px;
    position: absolute;
    left: -5px;
    top: calc(12px + 0.48rem);
    background: var(--lmu-positive);
    border-radius: 50%;
    box-shadow: 0 0 0 3px var(--lmu-bg);
  }
  .objective-history li p {
    flex: 1 1 100%;
    margin: 2px 0 0;
    font-size: 0.9375rem;
    line-height: 1.5;
    color: #c9d3cc;
  }
  .inline {
    padding: 0;
    border: 0;
    background: none;
    color: var(--lmu-text);
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
  }
  .how {
    font-size: 0.8125rem;
    line-height: 1.5;
    color: #c9d3cc;
  }
  .how summary {
    display: flex;
    align-items: center;
    min-height: 32px;
    color: #d6e2db;
    cursor: pointer;
  }
  .how p {
    margin: 4px 0 8px;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  @media (max-width: 1100px) {
    .columns {
      grid-template-columns: minmax(0, 1fr);
    }
    aside {
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr));
    }
  }
  @media (max-width: 760px) {
    .trio {
      grid-template-columns: minmax(0, 1fr);
    }
    .trio > div + div {
      border-top: 1px solid var(--lmu-line);
      border-left: 0;
    }
    .trio > div {
      padding: 12px 14px;
      gap: 2px;
    }
    /* O ⋯ fica na linha do nome; o dia, embaixo do texto. */
    .plan {
      display: contents;
    }
    .plan > :global(*) {
      grid-area: 2 / 1;
      justify-self: start;
    }
    .plan > :global(.context-trigger) {
      grid-area: 1 / 2;
      align-self: start;
    }
  }
  @media (max-width: 760px), (pointer: coarse) {
    .linker select,
    .how summary,
    .inline {
      min-height: 44px;
    }
    .plan :global(.context-trigger),
    .section-head > :global(.context-trigger) {
      min-width: 44px;
      min-height: 44px;
    }
  }
</style>
