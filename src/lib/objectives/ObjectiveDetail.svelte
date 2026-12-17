<script lang="ts">
  // Página do objetivo (Evolução › ?objetivo=id).
  // Esforço, progresso e resultado ficam em colunas separadas e rotuladas.
  import type { JourneySnapshot } from '$services/journeyQuery';
  import ProjectForm from '$lib/journey/ProjectForm.svelte';
  import Button from '$lib/ui/Button.svelte';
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
    planejando: 'Planejando',
    em_andamento: 'Em andamento',
    concluido: 'Concluído',
    pausado: 'Pausado',
    arquivado: 'Arquivado',
  };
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
        ? 'Avaliação registrada. Se o resultado chegou, você pode marcar o objetivo como alcançado abaixo.'
        : 'Avaliação registrada.',
    );
  }
</script>

<a class="objective-back" href="/evolucao?view=objetivos">← Objetivos</a>
{#if !$objectivesReady}<p class="objective-muted">
    Carregando o objetivo…
  </p>{:else if !objective || !view}<div class="objective-missing">
    <h1>Objetivo não encontrado</h1>
    <p>Ele pode ter sido excluído ou arquivado em outra aba.</p>
  </div>{:else}
  <article class="objective" aria-labelledby={`${uid}-title`}>
    <header class="objective-head">
      <div class="objective-head-copy">
        <p class="objective-eyebrow">
          Objetivo · {STATUS_LABEL[objective.status]}{#if focused}<span
              class="objective-tag objective-focus">Área em foco</span
            >{/if}
        </p>
        <h1 id={`${uid}-title`}>{objective.name}</h1>
        <p class="objective-meta">
          <span>{area?.nome ?? 'Sem área'}</span>
          {#if objective.horizon}<span
              >{objective.horizon === 'continuo'
                ? 'Contínuo'
                : 'Com ponto de chegada'}</span
            >{/if}
          {#if objective.deadline}<span>Prazo {full(objective.deadline)}</span
            >{/if}
        </p>
      </div>
      <Button variant="secondary" onclick={() => (editing = true)}
        >Editar objetivo</Button
      >
    </header>
    {#if objective.reason || objective.expected || objective.criterion}<dl
        class="objective-why"
      >
        {#if objective.reason}<div>
            <dt>Por que importa</dt>
            <dd>{objective.reason}</dd>
          </div>{/if}
        {#if objective.expected}<div>
            <dt>Resultado esperado</dt>
            <dd>{objective.expected}</dd>
          </div>{/if}
        {#if objective.criterion}<div>
            <dt>Como vou saber</dt>
            <dd>{objective.criterion}</dd>
          </div>{/if}
      </dl>{:else}<p class="objective-hint">
        Sem motivo nem critério ainda. <button
          type="button"
          class="objective-inline"
          onclick={() => (editing = true)}>Acrescentar</button
        > quando quiser; ajuda a avaliar o resultado depois.
      </p>{/if}

    {#if error}<p role="alert" class="journey-error">{error}</p>{/if}
    <UndoNotice bind:notice bind:undo onerror={(text) => (error = text)} />

    <section class="objective-status" aria-labelledby={`${uid}-status`}>
      <h2 id={`${uid}-status`} class="sr-only">Como está</h2>
      <div class="objective-col">
        <h3>Esforço <span>últimos {WINDOW_DAYS} dias</span></h3>
        {#if view.effort.completions || view.effort.minutes}<p
            class="objective-big"
          >
            {view.effort.completions}
            {view.effort.completions === 1 ? 'conclusão' : 'conclusões'}
          </p>
          <p>
            {view.effort.minutes
              ? `${formatMinutes(view.effort.minutes)} medidas`
              : 'Sem tempo medido'} · em {view.effort.days}
            {view.effort.days === 1 ? 'dia' : 'dias'}
          </p>{:else}<p class="objective-big objective-dim">Nada ainda</p>
          <p>
            {view.hasLinks
              ? 'Nenhuma conclusão nos vínculos nestes 30 dias.'
              : 'Aparece quando um projeto, rotina ou missão servir a este objetivo.'}
          </p>{/if}
        <p class="objective-explain">
          O que você fez no que está vinculado. Tempo só onde houve cronômetro.
        </p>
      </div>
      <div class="objective-col">
        <h3>Progresso <span>dos vínculos</span></h3>
        {#if view.hasLinks}<ul class="objective-progress">
            {#each view.progress.projects as row (row.id)}<li>
                <span>{row.name}</span><strong
                  >{row.missions.total
                    ? `${row.missions.done} de ${row.missions.total} atividades concluídas`
                    : 'sem atividades finitas'}</strong
                >
                {#if row.stages}<span class="objective-progress-sub"
                    >{row.stages.done} de {row.stages.total} etapas concluídas</span
                  >{/if}
              </li>{/each}
            {#each view.progress.routines as row (row.id)}<li>
                <span>{row.name}</span><strong
                  >{row.opportunities
                    ? `${row.done} de ${row.opportunities} vezes`
                    : 'sem ocasiões ainda'}</strong
                >
                <span class="objective-progress-sub">últimas 4 semanas</span>
              </li>{/each}
            {#each view.progress.tasks as row (row.id)}<li>
                <span>{row.title}</span><strong
                  >{row.repeats
                    ? `${row.completions} ${row.completions === 1 ? 'vez' : 'vezes'} em 30 dias`
                    : row.done
                      ? 'concluída'
                      : 'em aberto'}</strong
                >
              </li>{/each}
          </ul>{:else}<p class="objective-big objective-dim">
            Sem vínculos
          </p>{/if}
        <p class="objective-explain">
          Atividades finitas e etapas dos projetos; frequência das rotinas. Uma
          etapa conta quando todas as atividades finitas dela estão concluídas.
          Avançar o plano não prova o resultado.
        </p>
      </div>
      <div class="objective-col">
        <h3>Resultado <span>o que você avaliou</span></h3>
        {#if view.result.indicator?.kind === 'quantitativo' && view.result.value != null}<p
            class="objective-big"
          >
            {view.result.value}{view.result.indicator.target != null
              ? ` de ${view.result.indicator.target}`
              : ''}<span class="objective-unit"
              >{view.result.indicator.unit}</span
            >
          </p>{:else if view.result.latest}<p class="objective-big">
            {assessmentLabel(view.result.latest.assessment)}
          </p>{:else}<p class="objective-big objective-dim">
            Sem avaliação
          </p>{/if}
        {#if view.result.latest}<p>
            Última avaliação em {short(view.result.latest.date)}
          </p>{/if}
        <p class="objective-explain">
          {view.result.criterion
            ? `Critério: ${view.result.criterion.replace(/[.\s]+$/, '')}.`
            : 'Só muda quando você registra. O app não deduz resultado do esforço.'}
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

    <section class="objective-links" aria-labelledby={`${uid}-links`}>
      <div class="objective-section-head">
        <h2 id={`${uid}-links`}>O que serve a este objetivo</h2>
      </div>
      <h3 class="objective-subhead">Projetos</h3>
      {#if view.progress.projects.length}<ul class="objective-rows">
          {#each view.progress.projects as row (row.id)}<li
              class="objective-project"
            >
              <div class="objective-project-head">
                <div class="objective-row-name">
                  <a href={`/projetos/${row.id}`}>{row.name}</a>
                  <span class="objective-muted"
                    >{PROJECT_STATUS[row.status] ?? row.status}</span
                  >
                </div>
                <div class="objective-row-actions">
                  {#if row.next}<PlaceTask
                      taskId={row.next.taskId}
                      title={row.next.title}
                      tasks={snapshot.tasks}
                      {today}
                      when={row.when}
                      onplaced={placed}
                      onfail={placeFailed}
                    />{:else}<a
                      class="objective-small-link"
                      href={`/projetos/${row.id}`}>Criar missão</a
                    >{/if}
                  <button
                    type="button"
                    class="objective-unlink"
                    aria-label={`Desvincular ${row.name}`}
                    onclick={() => {
                      void act(
                        updateObjective(id, (o) =>
                          linkProject(o, row.id, false),
                        ),
                        `"${row.name}" não serve mais a este objetivo.`,
                      );
                    }}>Desvincular</button
                  >
                </div>
              </div>
              <p class="objective-expected">
                {#if row.expected}<span class="objective-label"
                    >Resultado que quero alcançar</span
                  >
                  {row.expected}{:else}<span class="objective-muted"
                    >Sem resultado esperado escrito.</span
                  >
                  <a class="objective-small-link" href={`/projetos/${row.id}`}
                    >Escrever no projeto</a
                  >{/if}
              </p>
              <dl class="objective-facts">
                <div>
                  <dt>Esforço · 30 dias</dt>
                  <dd>
                    {#if row.effort.completions || row.effort.minutes}{row
                        .effort.completions}
                      {row.effort.completions === 1
                        ? 'conclusão'
                        : 'conclusões'}{row.effort.minutes
                        ? ` · ${formatMinutes(row.effort.minutes)} medidas`
                        : ''}{:else}<span class="objective-muted"
                        >nada registrado</span
                      >{/if}
                  </dd>
                </div>
                <div>
                  <dt>Atividades finitas</dt>
                  <dd>
                    {#if row.missions.total}{row.missions.done} de {row.missions
                        .total} concluídas{:else}<span class="objective-muted"
                        >nenhuma ainda</span
                      >{/if}
                  </dd>
                </div>
                {#if row.stages}<div>
                    <dt>Etapas</dt>
                    <dd>
                      {row.stages.done} de {row.stages.total} concluídas
                      <span class="objective-fact-note"
                        >Conta quando todas as atividades finitas da etapa estão
                        concluídas{row.stages.empty
                          ? `; ${row.stages.empty} ${row.stages.empty === 1 ? 'etapa ainda sem missão' : 'etapas ainda sem missão'}`
                          : ''}{row.stages.unstaged
                          ? `; ${row.stages.unstaged} ${row.stages.unstaged === 1 ? 'missão sem etapa' : 'missões sem etapa'} fora desta conta`
                          : ''}.</span
                      >
                    </dd>
                  </div>{/if}
                <div>
                  <dt>Próxima ação</dt>
                  <dd>
                    {#if row.next}{row.next.title}<span
                        class="objective-fact-note"
                        >{row.when === 'today'
                          ? 'já está no dia de hoje'
                          : row.when
                            ? `planejada para ${short(row.when)}`
                            : 'sem dia'}</span
                      >{:else}<span class="objective-muted"
                        >{row.missions.total
                          ? 'todas concluídas'
                          : 'nenhuma missão ainda'}</span
                      >{/if}
                  </dd>
                </div>
              </dl>
            </li>{/each}
        </ul>{/if}
      <div class="objective-linker">
        {#if freeProjects.length}<div class="objective-field">
            <label class="sr-only" for={`${uid}-project`}
              >Projeto existente</label
            ><select id={`${uid}-project`} bind:value={linkingProject}>
              <option value="">Vincular projeto existente…</option>
              {#each freeProjects as project (project.id)}<option
                  value={String(project.id)}>{project.name}</option
                >{/each}
            </select>
          </div>
          <Button
            size="s"
            variant="secondary"
            disabled={!linkingProject}
            onclick={addProject}>Vincular</Button
          >{/if}
        <Button
          size="s"
          variant="quiet"
          onclick={() => (projectFormOpen = true)}
          >+ Criar projeto para este objetivo</Button
        >
      </div>

      <h3 class="objective-subhead">Rotinas</h3>
      {#if view.progress.routines.length}<ul class="objective-rows">
          {#each view.progress.routines as row (row.id)}<li
              class="objective-row objective-row--routine"
            >
              <div class="objective-row-name">
                <a href="/missoes?view=routines">{row.name}</a>
                <span class="objective-muted"
                  >{row.status === 'active'
                    ? 'Ativa'
                    : row.status === 'paused'
                      ? 'Pausada'
                      : 'Arquivada'}</span
                >
              </div>
              <div class="objective-row-next">
                <span class="objective-muted objective-small"
                  >Últimas 4 semanas</span
                >
                <span
                  >{row.opportunities
                    ? `${row.done} de ${row.opportunities} vezes`
                    : 'Sem ocasiões ainda'}</span
                >
              </div>
              <div class="objective-row-actions">
                <button
                  type="button"
                  class="objective-unlink"
                  aria-label={`Desvincular ${row.name}`}
                  onclick={() => {
                    void act(
                      updateObjective(id, (o) => linkRoutine(o, row.id, false)),
                      `Rotina "${row.name}" não serve mais a este objetivo.`,
                    );
                  }}>Desvincular</button
                >
              </div>
            </li>{/each}
        </ul>{/if}
      <div class="objective-linker">
        {#if freeRoutines.length}<div class="objective-field">
            <label class="sr-only" for={`${uid}-routine`}
              >Rotina existente</label
            ><select id={`${uid}-routine`} bind:value={linkingRoutine}>
              <option value="">Vincular rotina…</option>
              {#each freeRoutines as routine (routine.id)}<option
                  value={routine.id}>{routine.name}</option
                >{/each}
            </select>
          </div>
          <Button
            size="s"
            variant="secondary"
            disabled={!linkingRoutine}
            onclick={addRoutine}>Vincular</Button
          >{:else}<span class="objective-muted objective-small"
            >Nenhuma outra rotina disponível. <a href="/missoes?view=routines"
              >Criar rotina em Missões</a
            ></span
          >{/if}
      </div>

      <h3 class="objective-subhead">Missões avulsas</h3>
      {#if view.progress.tasks.length}<ul class="objective-rows">
          {#each view.progress.tasks as row (row.id)}<li
              class="objective-row objective-row--task"
            >
              <div class="objective-row-name">
                <a href={`/missao/${row.id}`}>{row.title}</a>
                <span class="objective-muted"
                  >{row.archived
                    ? 'Arquivada'
                    : row.repeats
                      ? 'Repete'
                      : row.done
                        ? 'Concluída'
                        : 'Em aberto'}</span
                >
              </div>
              <div class="objective-row-next">
                {#if row.goal}<span class="objective-muted objective-small"
                    >Esforço nesta semana</span
                  ><span>{goalCount(row.goal)}</span>{:else if row.repeats}<span
                    class="objective-muted objective-small"
                    >Últimos 30 dias</span
                  ><span
                    >{row.completions}
                    {row.completions === 1 ? 'vez' : 'vezes'}</span
                  >{:else if !row.done && !row.archived}<span
                    class="objective-muted objective-small">Quando</span
                  ><span
                    >{row.when === 'today'
                      ? 'já está no dia de hoje'
                      : row.when
                        ? short(row.when)
                        : 'sem dia'}</span
                  >{/if}
              </div>
              <div class="objective-row-actions">
                {#if !row.repeats && !row.done && !row.archived}<PlaceTask
                    taskId={row.id}
                    title={row.title}
                    tasks={snapshot.tasks}
                    {today}
                    when={row.when}
                    onplaced={placed}
                    onfail={placeFailed}
                  />{/if}
                <button
                  type="button"
                  class="objective-unlink"
                  aria-label={`Desvincular ${row.title}`}
                  onclick={() => {
                    void act(
                      updateObjective(id, (o) => linkTask(o, row.id, false)),
                      `"${row.title}" não serve mais a este objetivo.`,
                    );
                  }}>Desvincular</button
                >
              </div>
            </li>{/each}
        </ul>{/if}
      <div class="objective-linker">
        {#if freeTasks.length}<div class="objective-field">
            <label class="sr-only" for={`${uid}-task`}>Missão avulsa</label
            ><select id={`${uid}-task`} bind:value={linkingTask}>
              <option value="">Vincular missão avulsa…</option>
              {#each freeTasks as task (task.id)}<option value={String(task.id)}
                  >{task.title}</option
                >{/each}
            </select>
          </div>
          <Button
            size="s"
            variant="secondary"
            disabled={!linkingTask}
            onclick={addTask}>Vincular</Button
          >{:else}<span class="objective-muted objective-small"
            >Nenhuma missão avulsa em aberto. As de projeto e de rotina já
            servem pelo vínculo deles.</span
          >{/if}
      </div>
    </section>

    <section class="objective-history" aria-labelledby={`${uid}-history`}>
      <div class="objective-section-head">
        <h2 id={`${uid}-history`}>Avaliações e ajustes</h2>
      </div>
      {#if view.result.entries.length}<ol class="objective-entries">
          {#each view.result.entries as entry (entry.id)}<li>
              <span class="objective-entry-date">{full(entry.date)}</span>
              <div>
                <strong
                  >{assessmentLabel(entry.assessment)}{entry.value != null &&
                  objective.indicator?.kind === 'quantitativo'
                    ? ` · ${entry.value} ${objective.indicator.unit}`
                    : ''}</strong
                >
                {#if entry.note}<p>{entry.note}</p>{/if}
                {#if entry.adjustment}<p class="objective-adjust">
                    <span>Ajuste:</span>
                    {entry.adjustment}
                  </p>{/if}
              </div>
            </li>{/each}
        </ol>{:else}<p class="objective-muted">
          Nenhuma avaliação ainda. Uma por semana ou por mês costuma bastar; não
          há cobrança.
        </p>{/if}
    </section>

    <footer class="objective-footer">
      {#if objective.status === 'ativo'}<Button
          variant="quiet"
          size="s"
          onclick={() => setStatus('pausado')}>Pausar objetivo</Button
        >{:else}<Button
          variant="quiet"
          size="s"
          onclick={() => setStatus('ativo')}>Reativar objetivo</Button
        >{/if}
      {#if objective.status !== 'alcancado'}<Button
          variant="quiet"
          size="s"
          onclick={() => setStatus('alcancado')}>Marcar como alcançado</Button
        >{/if}
      {#if objective.status !== 'encerrado'}<Button
          variant="quiet"
          size="s"
          onclick={() => setStatus('encerrado')}>Encerrar sem alcançar</Button
        >{/if}
      {#if confirmDelete}<Button
          variant="danger"
          size="s"
          onclick={async () => {
            if (await deleteObjective(id))
              void goto('/evolucao?view=objetivos');
            else error = $storeError;
          }}>Confirmar: excluir objetivo</Button
        ><Button
          variant="quiet"
          size="s"
          onclick={() => (confirmDelete = false)}>Manter</Button
        >{:else}<Button
          variant="quiet"
          size="s"
          onclick={() => (confirmDelete = true)}>Excluir</Button
        >{/if}
      <p class="objective-muted objective-small">
        Encerrar ou pausar não apaga vínculos nem histórico. Projetos e rotinas
        continuam como estão.
      </p>
    </footer>
  </article>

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
  /* D-12: controles na fonte de interface, nunca Cormorant pequeno. */
  .objective :global(.lmu-button.lmu-button) {
    font-family: var(--lmu-font);
    font-weight: 600;
  }
  .objective-back {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: #d6e2db;
    font-size: 0.875rem;
  }
  .objective {
    display: grid;
    gap: 24px;
  }
  .objective-head {
    display: flex;
    gap: 16px;
    align-items: flex-start;
    justify-content: space-between;
  }
  .objective-head-copy {
    display: grid;
    gap: 6px;
    min-width: 0;
  }
  .objective-eyebrow {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin: 0;
    font-size: 0.8125rem;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--lmu-muted);
  }
  .objective-head h1,
  .objective-missing h1 {
    margin: 0;
    font: 500 2.5rem/1.1 var(--lmu-display);
    color: #fff1d6;
    overflow-wrap: anywhere;
  }
  .objective-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin: 0;
    color: #c9d3cc;
    font-size: 0.9375rem;
  }
  .objective-tag {
    padding: 0 6px;
    border: 1px solid var(--lmu-line);
    border-radius: 4px;
    font-size: 0.75rem;
    letter-spacing: 0.04em;
  }
  .objective-focus {
    color: #9fd6c8;
    border-color: #7bc4b155;
  }
  .objective-why {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr));
    gap: 16px 32px;
    margin: 0;
    max-width: 960px;
  }
  .objective-why dt,
  .objective-col h3 {
    margin: 0;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--lmu-muted);
  }
  .objective-why dd {
    margin: 4px 0 0;
    color: var(--lmu-text);
  }
  .objective-hint,
  .objective-muted {
    color: var(--lmu-muted);
  }
  .objective-hint {
    margin: 0;
    font-size: 0.875rem;
  }
  .objective-inline {
    padding: 0;
    border: 0;
    background: none;
    color: var(--lmu-text);
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
  }
  .objective-small {
    font-size: 0.75rem;
  }
  .objective-status {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    border: 1px solid var(--lmu-line);
    border-radius: 10px;
    background: var(--lmu-surface);
  }
  .objective-col {
    display: grid;
    gap: 6px;
    align-content: start;
    padding: 18px 20px;
  }
  .objective-col + .objective-col {
    border-left: 1px solid var(--lmu-line);
  }
  .objective-col h3 span {
    font-weight: 400;
    letter-spacing: 0;
    text-transform: none;
  }
  .objective-col p {
    margin: 0;
    font-size: 0.875rem;
    color: #c9d3cc;
  }
  .objective-unit {
    margin-left: 0.3em;
    font-size: 0.55em;
    color: var(--lmu-muted, inherit);
  }
  .objective-col .objective-big {
    font-size: 1.5rem;
    font-weight: 600;
    color: var(--lmu-text);
    font-variant-numeric: tabular-nums;
  }
  .objective-col .objective-dim {
    color: var(--lmu-muted);
    font-weight: 400;
  }
  .objective-col .objective-explain {
    margin-top: 4px;
    font-size: 0.75rem;
    color: var(--lmu-muted);
  }
  .objective-col :global(.lmu-button) {
    justify-self: start;
    margin-top: 6px;
  }
  .objective-progress {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .objective-progress li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 2px 8px;
    font-size: 0.875rem;
  }
  .objective-progress-sub {
    grid-column: 1 / -1;
    font-size: 0.75rem;
    color: var(--lmu-muted);
  }
  .objective-project {
    display: grid;
    gap: 8px;
    padding: 12px 4px 14px;
    border-bottom: 1px solid var(--lmu-raised);
  }
  .objective-project-head {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    align-items: center;
    justify-content: space-between;
  }
  .objective-expected {
    margin: 0;
    max-width: 880px;
    font-size: 0.9375rem;
  }
  .objective-label {
    display: block;
    font-size: 0.75rem;
    color: var(--lmu-muted);
  }
  .objective-facts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
    gap: 10px 24px;
    margin: 0;
  }
  .objective-facts dt {
    font-size: 0.75rem;
    color: var(--lmu-muted);
  }
  .objective-facts dd {
    margin: 2px 0 0;
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;
  }
  .objective-fact-note {
    display: block;
    margin-top: 2px;
    font-size: 0.75rem;
    color: var(--lmu-muted);
  }
  .objective-progress strong {
    font-variant-numeric: tabular-nums;
  }
  .objective-section-head h2 {
    margin: 0;
    font: 500 1.5rem var(--lmu-display);
    color: #f1ead6;
  }
  .objective-field {
    display: grid;
    gap: 6px;
    min-width: 0;
    font-size: 0.875rem;
    font-weight: 600;
  }
  .objective-field select {
    width: 100%;
    min-width: 0;
    min-height: 40px;
    padding: 8px 12px;
    color: var(--lmu-text);
    background: var(--lmu-bg);
    border: 1px solid var(--lmu-border);
    border-radius: 8px;
    font: 400 0.9375rem var(--lmu-font);
  }
  .objective-footer {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .objective-links,
  .objective-history {
    display: grid;
    gap: 10px;
  }
  .objective-section-head {
    padding-bottom: 8px;
    border-bottom: 1px solid var(--lmu-line);
  }
  .objective-subhead {
    margin: 6px 0 0;
    font-size: 0.8125rem;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--lmu-muted);
  }
  .objective-rows {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .objective-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr) auto;
    gap: 16px;
    align-items: center;
    min-height: 64px;
    padding: 8px 4px;
    border-bottom: 1px solid var(--lmu-raised);
  }
  .objective-row-name,
  .objective-row-next {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .objective-row-name a {
    font-weight: 600;
    color: var(--lmu-text);
    text-decoration: none;
  }
  .objective-row-name a:hover {
    color: var(--lmu-action);
    text-decoration: underline;
  }
  .objective-row-next > span:nth-child(2) {
    font-size: 0.875rem;
  }
  .objective-row-name > span {
    font-size: 0.8125rem;
  }
  .objective-row-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
    justify-content: flex-end;
  }
  .objective-small-link {
    font-size: 0.875rem;
    color: #d6e2db;
  }
  .objective-unlink {
    min-height: 36px;
    padding: 0 4px;
    border: 0;
    background: none;
    color: var(--lmu-muted);
    font: 0.8125rem var(--lmu-font);
    cursor: pointer;
  }
  .objective-unlink:hover {
    color: var(--lmu-text);
    text-decoration: underline;
  }
  .objective-linker {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .objective-linker .objective-field {
    width: min(100%, 320px);
  }
  .objective-linker a {
    color: #d6e2db;
  }
  .objective-entries {
    display: grid;
    gap: 0;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .objective-entries li {
    display: grid;
    grid-template-columns: 96px minmax(0, 1fr);
    gap: 12px;
    padding: 10px 4px;
    border-bottom: 1px solid var(--lmu-raised);
  }
  .objective-entry-date {
    font-size: 0.8125rem;
    color: var(--lmu-muted);
    font-variant-numeric: tabular-nums;
  }
  .objective-entries p {
    margin: 4px 0 0;
    font-size: 0.875rem;
    color: #c9d3cc;
  }
  .objective-adjust span {
    font-weight: 600;
    color: var(--lmu-text);
  }
  .objective-footer {
    padding-top: 12px;
    border-top: 1px solid var(--lmu-line);
  }
  .objective-footer p {
    flex-basis: 100%;
    margin: 0;
  }
  @media (max-width: 760px) {
    .objective-head {
      flex-direction: column;
    }
    .objective-head h1 {
      font-size: 2rem;
    }
    .objective-status {
      grid-template-columns: minmax(0, 1fr);
    }
    .objective-col + .objective-col {
      border-left: 0;
      border-top: 1px solid var(--lmu-line);
    }
    .objective-row {
      grid-template-columns: minmax(0, 1fr);
      gap: 6px;
    }
    .objective-row-actions {
      justify-content: flex-start;
    }
    .objective-section-head h2 {
      font: 600 1.0625rem var(--lmu-font);
      color: var(--lmu-text);
    }
    .objective-entries li {
      grid-template-columns: minmax(0, 1fr);
      gap: 2px;
    }
    .objective-footer :global(.lmu-button),
    .objective-linker :global(.lmu-button) {
      min-height: 44px;
    }
  }
</style>
