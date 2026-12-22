<script lang="ts">
  import { countLabel } from '$lib/plural';
  import { gameLayer } from '$services/gameLayer';
  import { guardUpdates } from './guardUpdates';
  import { onMount } from 'svelte';
  import { journeyQuery, type JourneySnapshot } from '$services/journeyQuery';
  import { formatCalendar } from '$services/calendar';
  import {
    changeProjectStatus,
    closeProjectWithResult,
    type ClosureChoice,
  } from '$services/projectService';
  import {
    finiteActivities,
    isActivityDone,
    isContinuousContribution,
    isWaiting,
    milestonesOf,
    nextActivity,
    projectBonusBaseXp,
    projectClosurePlan,
    projectProgress,
  } from '$services/projectRules';
  import { calculateReward, dateKey } from '$services/rewardService';
  import { saveTaskDefinition } from '$services/taskDefinitionService';
  import type { HeroProject, HeroProjectStatus, Task } from '$services/db';
  import ProjectForm from './ProjectForm.svelte';
  import {
    isDropped,
    resumeProject,
    setResumeOn,
    setWaiting,
    undoProjectChange,
  } from '$services/projectCycle';
  import { objectives } from '$lib/objectives/store';
  import ProjectDrop from './ProjectDrop.svelte';
  import ProjectOutcome from './ProjectOutcome.svelte';
  import ProjectPause from './ProjectPause.svelte';
  import WaitingDialog from './WaitingDialog.svelte';
  import ObjectiveLink from '$lib/objectives/ObjectiveLink.svelte';
  import PlaceTask from '$lib/objectives/PlaceTask.svelte';
  import QuickCreate from './QuickCreate.svelte';
  import UndoNotice from './UndoNotice.svelte';
  import { newPlanId, type PlanUndo } from './planUndo';
  import { hasDuration } from '$services/dayLoad';
  import type { DayPlan } from '$services/dayLoads';
  import { boardOf, watchPlans } from './projectBoardData';
  import {
    effortLabel,
    milestoneText,
    resumedText,
    waitingText,
  } from './projectText';
  import ProjectAccount from './ProjectAccount.svelte';
  import ProjectFit from './ProjectFit.svelte';
  import ProjectSwitch from './ProjectSwitch.svelte';
  import { minutesLabel } from '$services/capture';
  import Button from '$lib/ui/Button.svelte';
  import ContextMenu from '$lib/ui/ContextMenu.svelte';
  import Card from '$lib/ui/Card.svelte';
  import Icon from '$lib/ui/Icon.svelte';
  import ListHeading from './ListHeading.svelte';
  import SidePanel from '$lib/ui/SidePanel.svelte';
  import Dialog from '$lib/ui/Dialog.svelte';
  let { id }: { id: number | null } = $props();
  let data = $state.raw<JourneySnapshot>();
  let edit = $state(false),
    create = $state(false),
    associate = $state(false),
    error = $state(''),
    notice = $state(''),
    undo = $state<PlanUndo | null>(null),
    busy = $state(false),
    stageId = $state(''),
    taskId = $state(''),
    closing = $state(false),
    result = $state(''),
    learned = $state(''),
    pausing = $state.raw<HeroProject>(),
    dropping = $state.raw<HeroProject>(),
    waitingTask = $state.raw<Task>(),
    closeRequest = $state(''),
    choices = $state<Record<string, ClosureChoice>>({});
  guardUpdates(() => !data || busy);
  onMount(() => {
    const sub = journeyQuery().subscribe({
      next: (value) => {
        data = value;
        today = dateKey();
      },
      error: () => {
        error = 'Não foi possível ler este projeto.';
      },
    });
    return () => sub.unsubscribe();
  });
  const project = $derived(data?.projects.find((item) => item.id === id));
  const tasks = $derived(
    data?.tasks.filter((task) => task.projectId === id && !task.archived) ?? [],
  );
  // §8.4: só atividades finitas contam para concluir; rotinas contribuem à parte.
  const finite = $derived(finiteActivities(tasks));
  const continuous = $derived(tasks.filter(isContinuousContribution));
  const done = $derived(finite.filter(isActivityDone).length);
  const groups = $derived([
    ...(project?.stages ?? []),
    { id: '', title: project?.stages?.length ? 'Sem etapa' : 'Missões' },
  ]);
  const progress = $derived(
    project
      ? projectProgress(project, finite)
      : { value: 0, max: 1, label: 'Missões concluídas' },
  );
  const bonusEvent = $derived(
    data?.events.find(
      (event) => event.id === project?.rewardEventId && !event.reversedAt,
    ),
  );
  const ordered = $derived(
    groups.flatMap((group) =>
      tasks.filter((task) => (task.projectStageId ?? '') === group.id),
    ),
  );
  // O próximo passo é uma atividade finita que dá para fazer; rotina é ritmo, só
  // entra quando não há outra (mesma regra da central, da Evolução e do objetivo).
  const nextFinite = $derived(project ? nextActivity(project, tasks) : null);
  const next = $derived(
    nextFinite ??
      ordered.find((task) => !task.completed && isContinuousContribution(task)),
  );
  // A mesma leitura da central: o que falta, os dias e o tempo livre batem.
  let today = $state(dateKey()),
    plans = $state.raw<DayPlan[]>();
  $effect(() => watchPlans(today, (value) => (plans = value)));
  const board = $derived(data && plans ? boardOf(data, plans, today) : null);
  const row = $derived(
    board?.active.find((item) => item.id === id) ??
      board?.paused.find((item) => item.id === id),
  );
  const marks = $derived(project ? milestonesOf(project, tasks) : []);
  const objective = $derived(
    $objectives.find((item) => id !== null && item.projectIds.includes(id)),
  );
  function changed(value: PlanUndo) {
    error = '';
    notice = value.text;
    undo = value;
  }
  async function run(action: () => Promise<void>, fallback: string) {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await action();
    } catch (cause) {
      notice = '';
      error = cause instanceof Error ? cause.message : fallback;
    } finally {
      busy = false;
    }
  }
  const resume = () =>
    run(async () => {
      const key = newPlanId();
      const change = await resumeProject(id!, key);
      changed({
        id: key,
        text: resumedText(change),
        back: () => undoProjectChange(key),
      });
    }, 'Não foi possível retomar.');
  const arrived = (task: Task) =>
    run(async () => {
      const before = await setWaiting(task.id!, null);
      changed({
        id: newPlanId(),
        text: `“${task.title}” não espera mais nada.`,
        back: () => setWaiting(task.id!, before),
      });
    }, 'Não foi possível atualizar.');
  const remind = (value: string) =>
    run(async () => {
      await setResumeOn(id!, value || null);
      undo = null;
      notice = value ? 'Lembrete guardado.' : 'Lembrete retirado.';
    }, 'Não foi possível guardar o lembrete.');
  const onToday = (task: Task) =>
    !!data?.plannedToday.some((row) => row.taskId === task.id);
  const openProject = $derived(
    !!project && !['arquivado', 'concluido'].includes(project.status),
  );
  /** Só quando o projeto não está em andamento. */
  const situation = $derived(
    project?.status === 'concluido'
      ? 'concluído'
      : isDropped(project)
        ? 'deixado de lado'
        : project?.status === 'arquivado'
          ? 'arquivado'
          : project?.status === 'pausado'
            ? 'pausado'
            : '',
  );
  function placed(text: string, id: string) {
    error = '';
    notice = text;
    undo = { id, text };
  }
  function placeFailed(text: string) {
    notice = '';
    error = text;
  }
  const bonus = $derived.by(() => {
    if (!data?.profile || !finite.length) return null;
    const base = projectBonusBaseXp(
      finite,
      data.events,
      data.mods.projectBonusExtraFraction,
    );
    return base
      ? calculateReward(base, data.profile, data.mods, data.buffs, 'project')
      : null;
  });
  const canClose = $derived(
    !!project &&
      !project.rewardGranted &&
      ['planejando', 'em_andamento', 'pausado'].includes(project.status),
  );
  const closurePlan = $derived(
    data && project
      ? projectClosurePlan(
          data.tasks.filter((task) => task.projectId === project.id),
          data.routines,
          data.events,
          data.mods.projectBonusExtraFraction,
        )
      : null,
  );
  const closureReward = $derived(
    data?.profile && closurePlan?.bonusBaseXp
      ? calculateReward(
          closurePlan.bonusBaseXp,
          data.profile,
          data.mods,
          data.buffs,
          'project',
        )
      : null,
  );
  const closureArchived = $derived(
    project
      ? (data?.tasks.filter(
          (task) =>
            task.archived &&
            task.projectId === project.id &&
            task.archivedByClosure ===
              `${project.id}:${project.rewardRevision ?? 0}`,
        ).length ?? 0)
      : 0,
  );
  const plural = (count: number, one: string, many: string) =>
    `${count} ${count === 1 ? one : many}`;
  const progressText = $derived(
    `${done} de ${plural(finite.length, 'atividade concluída', 'atividades concluídas')}`,
  );
  // A barra conta etapas quando elas existem: o texto diz o mesmo número.
  const stageText = $derived(
    project?.stages?.length
      ? `${progress.value} de ${plural(progress.max, 'etapa', 'etapas')}`
      : '',
  );
  const closedText = $derived.by(() => {
    if (isDropped(project))
      return closureArchived
        ? `${plural(closureArchived, 'atividade arquivada volta', 'atividades arquivadas voltam')} se você retomar o projeto.`
        : '';
    if (project?.status !== 'concluido' || project.closure !== 'result')
      return '';
    const when = project.closedAt
      ? ` em ${formatCalendar(dateKey(new Date(project.closedAt)))}`
      : '';
    const archived = !closureArchived
      ? ''
      : closureArchived === 1
        ? ' 1 atividade pendente foi arquivada e volta se você reabrir o projeto.'
        : ` ${closureArchived} atividades pendentes foram arquivadas e voltam se você reabrir o projeto.`;
    return `Encerrado com resultado alcançado${when}.${archived} Reabrir não reativa rotinas encerradas junto com o projeto.`;
  });
  const pendingText = $derived.by(() => {
    const count = closurePlan?.pending.length ?? 0;
    if (!count) return 'Não há atividades pendentes para arquivar.';
    const reward = $gameLayer === 'desligada' ? '' : ' nem premiada';
    return count === 1
      ? `1 atividade pendente será arquivada sem ser concluída${reward}. Ela volta se você reabrir o projeto.`
      : `${count} atividades pendentes serão arquivadas sem ser concluídas${reward ? `${reward}s` : ''}. Elas voltam se você reabrir o projeto.`;
  });
  function openClosure() {
    closeRequest = crypto.randomUUID();
    choices = Object.fromEntries(
      (closurePlan?.links ?? []).map((link) => [link.key, 'keep' as const]),
    );
    error = '';
    result = learned = '';
    closing = true;
  }
  async function closeWithResult(event: SubmitEvent) {
    event.preventDefault();
    if (!id || busy) return;
    busy = true;
    error = '';
    try {
      await closeProjectWithResult(id, {
        requestId: closeRequest,
        choices: $state.snapshot(choices),
        result,
        learned,
      });
      closing = false;
      notice = 'Projeto encerrado com resultado alcançado.';
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível encerrar.';
    } finally {
      busy = false;
    }
  }
  async function status(value: HeroProjectStatus) {
    if (!id || busy) return;
    busy = true;
    error = '';
    try {
      await changeProjectStatus(id, value);
      notice = 'Projeto atualizado.';
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível atualizar.';
    } finally {
      busy = false;
    }
  }
  async function link(event: SubmitEvent) {
    event.preventDefault();
    if (!taskId || !project || !data) return;
    busy = true;
    error = '';
    try {
      const task = data.tasks.find((item) => item.id === Number(taskId));
      if (!task) throw new Error('Escolha uma missão disponível.');
      await saveTaskDefinition({
        editId: task.id,
        expectedRevision: task.definitionRevision ?? 0,
        requestId: crypto.randomUUID(),
        title: task.title,
        steps: task.subtasks,
        description: task.description ?? '',
        effort: task.effort,
        areaId: task.areaId,
        projectId: project.id,
        projectStageId: stageId || null,
      });
      associate = false;
      notice = 'Missão associada ao projeto.';
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível associar.';
    } finally {
      busy = false;
    }
  }
  /**
   * As concluídas de uma etapa ficam recolhidas quando já são muitas, para a
   * página mostrar primeiro o que falta (PRD-036).
   */
  const foldable = (rows: Task[]) => {
    const done = finiteActivities(rows).filter(isActivityDone);
    return done.length > 3 ? done : [];
  };
</script>

<svelte:head
  ><title>{project?.name ?? 'Projeto'} · Level Me Up</title></svelte:head
><ProjectSwitch {id} active={board?.active ?? []} />{#if error}<p
    role="alert"
    class="journey-error"
  >
    {error}
  </p>{/if}
<UndoNotice bind:notice bind:undo onerror={(text) => (error = text)} />
{#if !data}<p>Abrindo projeto…</p>{:else if !project}<Card
    ><h1>Projeto não encontrado</h1>
    <p class="lmu-muted">Ele não está disponível neste navegador.</p></Card
  >{:else}{#snippet summary()}{#if situation}<span
        ><strong>{situation}</strong></span
      >{/if}<span>{progressText}</span>{#if stageText}<span>{stageText}</span
      >{/if}{#if project.targetDate}<span
        >até <span>{formatCalendar(project.targetDate)}</span></span
      >{:else}<span>sem prazo</span>{/if}{/snippet}
  {#snippet endings()}{#if canClose}<Button
        variant="quiet"
        disabled={busy}
        onclick={openClosure}>Encerrar com resultado alcançado</Button
      >{/if}<Button
      variant="quiet"
      disabled={busy}
      onclick={() => (dropping = project)}>Deixar de lado</Button
    >{/snippet}
  {#snippet headActions()}{#if project.status === 'arquivado'}<Button
        size="s"
        variant="secondary"
        disabled={busy}
        onclick={() => status('em_andamento')}
        >{isDropped(project) ? 'Retomar projeto' : 'Restaurar projeto'}</Button
      >{:else if project.rewardGranted || project.status === 'concluido'}<Button
        size="s"
        variant="secondary"
        disabled={busy}
        onclick={() => status('em_andamento')}
        >{$gameLayer === 'desligada' || !project.rewardGranted
          ? 'Reabrir projeto'
          : 'Reabrir e estornar bônus'}</Button
      >{:else}{#if finite.length && done === finite.length && progress.value === progress.max}<Button
          size="s"
          disabled={busy}
          onclick={() => status('concluido')}>Concluir projeto</Button
        >{/if}{#if project.status === 'pausado'}<Button
          size="s"
          disabled={busy}
          onclick={resume}>Retomar projeto</Button
        ><ContextMenu label="Encerrar o projeto" text="Encerrar ▾"
          >{@render endings()}</ContextMenu
        >{:else}<ContextMenu
          label="Pausar ou encerrar o projeto"
          text="Pausar ou encerrar ▾"
          ><Button
            variant="quiet"
            disabled={busy}
            onclick={() => (pausing = project)}>Pausar projeto</Button
          >{@render endings()}</ContextMenu
        >{/if}{/if}<Button
      size="s"
      variant="secondary"
      onclick={() => {
        edit = true;
      }}>Editar projeto</Button
    >{/snippet}
  <ListHeading
    title={project.name}
    sub={summary}
    actions={headActions}
    back={{ href: '/projetos', label: 'Projetos' }}
  />
  <progress
    class="advance"
    value={progress.value}
    max={progress.max}
    aria-label={progress.label}
    title={`${progress.label}: ${progress.value} de ${progress.max}`}
  ></progress>
  {#snippet mission(task: Task)}{@const repeats =
      isContinuousContribution(task)}{@const doneTask =
      isActivityDone(task)}{@const finished =
      doneTask && !repeats}{@const isNext = openProject && task.id === next?.id}
    <li class="item" class:done={finished} class:next={isNext}>
      <span class="mark" aria-hidden="true"
        >{#if finished}<Icon name="check" size={15} />{:else}·{/if}</span
      >
      <div class="copy">
        <a href={`/missao/${task.id}`}>{task.title}</a>
        {#if isNext}<small class="now">próxima ação</small>{/if}
        {#if task.reviewEnabled}<small
            >{task.completed ? 'concluída uma vez' : 'próximo passo disponível'}
            · revisão recorrente</small
          >{:else if repeats}<small
            >rotina, contribui sem bloquear a conclusão</small
          >{:else if doneTask}<small>concluída</small
          >{:else if task.someday && !task.plannedDate && !onToday(task)}<small
            >em Algum dia</small
          >{/if}
        {#if isWaiting(task)}<span class="waits"
            >{waitingText(task.waiting!, today)}<button
              type="button"
              disabled={busy}
              onclick={() => arrived(task)}>Já chegou</button
            ></span
          >{/if}
      </div>
      {#if !repeats && !doneTask && !task.reviewEnabled}<span class="time"
          >{#if hasDuration(task)}{minutesLabel(
              task.estimatedMinutes!,
            )}{:else}<span title="Sem duração: conta 15 min">15 min*</span
            >{/if}</span
        >{/if}
      {#if openProject && !doneTask}<div class="plan">
          {#if !repeats && !task.reviewEnabled}<PlaceTask
              compact
              taskId={task.id!}
              title={task.title}
              tasks={data?.tasks ?? []}
              {today}
              when={onToday(task) ? 'today' : null}
              onplaced={placed}
              onfail={placeFailed}
            />{/if}{#if isNext}<a
              class="lmu-button lmu-button--primary lmu-button--s"
              href={`/missao/${task.id}`}
              aria-label={`Continuar: ${task.title}`}>Continuar</a
            >{/if}{#if !repeats && !task.reviewEnabled}<ContextMenu
              label={`Mais ações para ${task.title}`}
              ><a href={`/missao/${task.id}`}>Abrir missão</a><Button
                variant="quiet"
                onclick={() => (waitingTask = task)}
                >{isWaiting(task)
                  ? 'Mudar a espera…'
                  : 'Esperando por…'}</Button
              ></ContextMenu
            >{/if}
        </div>{/if}
    </li>{/snippet}
  <div class="columns">
    <div class="stages">
      {#if project.status === 'concluido' || isDropped(project) || closedText}<div
          class="kept"
        >
          {#if closedText}<p>{closedText}</p>{/if}
          {#if project.status === 'concluido' || isDropped(project)}<ProjectOutcome
              {project}
              {objective}
            />{/if}
        </div>{/if}
      {#each groups as group (group.id)}{@const rows = tasks.filter(
          (task) => (task.projectStageId ?? '') === group.id,
        )}{@const stageFinite = finiteActivities(rows)}{@const folded =
          foldable(
            rows,
          )}{#if group.id || rows.length || !project.stages?.length}<section
            class="stage"
          >
            <div class="stage-head">
              <h2>{group.title}</h2>
              <span class="count"
                >{rows.length && !stageFinite.length
                  ? 'só rotina'
                  : `${stageFinite.filter(isActivityDone).length} de ${stageFinite.length}`}</span
              >
              {#each marks.filter((mark) => mark.stageId === group.id) as mark (mark.stageId)}<span
                  class="stage-mark"
                  >{milestoneText(mark, today)}{mark.done
                    ? ' · pronto'
                    : ''}</span
                >{/each}
              {#if project.status !== 'arquivado'}<Button
                  class="add"
                  size="s"
                  variant="quiet"
                  aria-label={group.id
                    ? `Nova missão em ${group.title}`
                    : undefined}
                  onclick={() => {
                    stageId = group.id;
                    create = true;
                  }}>Nova missão</Button
                >{/if}
            </div>
            {#if rows.length}<ul>
                {#each rows.filter((task) => !folded.includes(task)) as task (task.id)}{@render mission(
                    task,
                  )}{/each}
              </ul>{:else}<p class="empty">
                {group.id && openProject
                  ? 'Nenhuma missão ainda. Etapa vazia mantém o projeto em aberto.'
                  : 'Nenhuma missão ainda.'}
              </p>{/if}
            {#if folded.length}<details class="stage-done lmu-fold">
                <summary
                  >{countLabel(
                    folded.length,
                    'concluída',
                    'concluídas',
                  )}</summary
                >
                <ul>
                  {#each folded as task (task.id)}{@render mission(task)}{/each}
                </ul>
              </details>{/if}
          </section>{/if}{/each}
      {#if project.status !== 'arquivado'}<div class="more">
          <Button
            size="s"
            variant="quiet"
            onclick={() => {
              taskId = '';
              stageId = '';
              associate = true;
            }}>Associar missão existente</Button
          ><Button
            size="s"
            variant="quiet"
            onclick={() => {
              edit = true;
            }}>Nova etapa</Button
          ><a href={`/missoes?projectId=${project.id}`}>Ver em Missões</a>
        </div>{/if}
    </div>
    <aside aria-label="Sobre o projeto">
      {#if openProject && row?.effort.total}<SidePanel
          title={project.targetDate && project.status !== 'pausado'
            ? 'Cabe até o prazo?'
            : 'O que falta'}
        >
          {#if project.status !== 'pausado'}<ProjectFit fit={row.fit} />{/if}
          <p>Falta fazer <strong>{effortLabel(row)}</strong></p>
          <details class="account lmu-fold">
            <summary>Ver a conta</summary>
            <ProjectAccount
              {row}
              {today}
              progress={false}
              fits={project.status !== 'pausado'}
            />
            <p class="lmu-hint">Rotinas ficam fora desta conta.</p>
          </details>
        </SidePanel>{/if}
      {#if project.status === 'pausado'}<SidePanel title="Retomar"
          ><label class="resume-on"
            >Lembrar de retomar em<input
              type="date"
              value={project.pause?.resumeOn ?? ''}
              disabled={busy}
              onchange={(event) => remind(event.currentTarget.value)}
            /></label
          ></SidePanel
        >{/if}
      <SidePanel title="O que quero alcançar"
        ><p class="vision" class:quiet={!project.vision}>
          {project.vision ||
            'Acrescente um objetivo para reconhecer sua próxima conquista.'}
        </p></SidePanel
      >
      {#if project.id !== undefined}<SidePanel title="Objetivo"
          ><ObjectiveLink kind="project" target={project.id} /></SidePanel
        >{/if}
      {#if bonusEvent || bonus || project.rewardGranted}<div data-game="xp">
          <SidePanel title="Bônus do projeto">
            {#if bonusEvent}<p>
                Recibo: +{bonusEvent.reward.xp} XP<span data-game="loot">
                  · +{bonusEvent.reward.gold} Ouro · +{bonusEvent.reward.food}
                  Comida</span
                >.
              </p>{:else if bonus && !project.rewardGranted}<p>
                Ao concluir: +{bonus.xp} XP<span data-game="loot">
                  · +{bonus.gold} Ouro · +{bonus.food} Comida</span
                >.
              </p>{/if}
            <details class="account lmu-fold">
              <summary>Como é calculado</summary>
              <p class="lmu-hint">
                Base de 10% do XP das atividades, acrescida do equipamento de
                projeto. Rotinas ficam fora, pois já rendem a cada vez. Dividir
                em mais tarefas não aumenta esse percentual.
              </p>
              {#if project.rewardGranted}<p class="lmu-hint">
                  Reabrir estorna somente o bônus do projeto; o que dele já foi
                  gasto vira débito, compensado pelos próximos ganhos.
                  Recompensas das missões e suas notas são preservadas.
                </p>{/if}
            </details>
          </SidePanel>
        </div>{/if}
      {#if continuous.length}<p class="lmu-hint">
          {plural(continuous.length, 'rotina contribui', 'rotinas contribuem')} de
          forma contínua, sem contar no progresso nem bloquear a conclusão.
        </p>{/if}
    </aside>
  </div>
  <ProjectForm bind:open={edit} {project} /><ProjectPause
    bind:project={pausing}
    {today}
    ondone={changed}
  /><ProjectDrop
    bind:project={dropping}
    {data}
    ondone={(text) => {
      error = '';
      undo = null;
      notice = text;
    }}
  /><WaitingDialog
    bind:task={waitingTask}
    {today}
    ondone={changed}
  /><QuickCreate
    bind:open={create}
    snapshot={data}
    defaultProjectId={project.id}
    defaultStageId={stageId || null}
    defaultAreaId={project.areaId ?? undefined}
    defaultPlannedDate=""
  /><Dialog bind:open={associate} dismissible={!busy} title="Associar missão"
    ><form onsubmit={link}>
      <label class="journey-label"
        >Missão disponível<select bind:value={taskId} required
          ><option value="">Escolher missão</option
          >{#each data.tasks.filter((task) => !task.archived && !task.completed && task.projectId !== project.id) as task (task.id)}<option
              value={String(task.id)}>{task.title}</option
            >{/each}</select
        ></label
      ><label class="journey-label"
        >Etapa<select bind:value={stageId}
          ><option value="">Sem etapa</option
          >{#each project.stages ?? [] as group (group.id)}<option
              value={group.id}>{group.title}</option
            >{/each}</select
        ></label
      >
      <p class="lmu-hint">
        Se o projeto já foi concluído, associar uma missão reabre o trabalho e
        estorna seu bônus anterior.
      </p>
      {#if error}<p role="alert">{error}</p>{/if}
      <footer>
        <Button
          variant="quiet"
          onclick={() => {
            associate = false;
          }}>Cancelar</Button
        ><Button type="submit" loading={busy}>Associar missão</Button>
      </footer>
    </form></Dialog
  ><Dialog
    bind:open={closing}
    dismissible={!busy}
    title="Encerrar com resultado alcançado"
    ><form onsubmit={closeWithResult} class="journey-stack">
      <p>
        Use quando o resultado que você buscava já foi alcançado, mesmo com
        atividades por fazer. O projeto passa a concluído.
      </p>
      <p>{pendingText}</p>
      <p class="lmu-hint" data-game="xp">
        {#if closureReward}Bônus previsto, só sobre {plural(
            closurePlan?.done.length ?? 0,
            'atividade feita',
            'atividades feitas',
          )}: +{closureReward.xp} XP<span data-game="loot">
            · +{closureReward.gold} Ouro · +{closureReward.food} Comida</span
          >.{:else}Sem bônus: nenhuma atividade foi concluída.{/if}
      </p>
      {#if closurePlan?.links.length}<fieldset class="project-closure-links">
          <legend>Rotinas e recorrências ligadas</legend>
          {#each closurePlan.links as link (link.key)}<div
              class="project-closure-link"
              role="radiogroup"
              aria-label={link.title}
            >
              <strong>{link.title}</strong><label
                ><input
                  type="radio"
                  name={link.key}
                  value="keep"
                  bind:group={choices[link.key]}
                />Manter ativa</label
              ><label
                ><input
                  type="radio"
                  name={link.key}
                  value="close"
                  bind:group={choices[link.key]}
                />Encerrar junto</label
              >
            </div>{/each}
          <p class="lmu-hint">
            Encerrar junto pausa a rotina inteira, ou arquiva a missão
            recorrente. Reabrir o projeto não reativa o que for encerrado aqui.
          </p>
        </fieldset>{/if}
      <label class="journey-label"
        >O que resultou (opcional)<textarea
          bind:value={result}
          rows="2"
          maxlength="2000"
        ></textarea></label
      ><label class="journey-label"
        >O que aprendi (opcional)<textarea
          bind:value={learned}
          rows="2"
          maxlength="2000"
        ></textarea></label
      >
      {#if error}<p role="alert">{error}</p>{/if}
      <footer>
        <Button
          variant="quiet"
          onclick={() => {
            closing = false;
          }}>Cancelar</Button
        ><Button type="submit" loading={busy}>Encerrar projeto</Button>
      </footer>
    </form></Dialog
  >{/if}

<style>
  .advance {
    display: block;
    width: 100%;
    height: 7px;
    margin: -2px 0 16px;
    border: 0;
    border-radius: 3px;
    background: var(--lmu-raised);
    appearance: none;
  }
  .advance::-webkit-progress-bar {
    border-radius: 3px;
    background: var(--lmu-raised);
  }
  .advance::-webkit-progress-value {
    border-radius: 3px;
    background: var(--lmu-positive);
  }
  .advance::-moz-progress-bar {
    border-radius: 3px;
    background: var(--lmu-positive);
  }
  .columns {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(15rem, 19rem);
    gap: 16px 28px;
    align-items: start;
  }
  .stages,
  aside {
    display: grid;
    gap: 12px;
    align-content: start;
    min-width: 0;
  }
  .kept {
    display: grid;
    gap: 6px;
    padding: 10px 14px;
    border: 1px solid var(--lmu-line);
    border-radius: 8px;
    background: var(--lmu-surface);
  }
  .kept > p {
    margin: 0;
    font-size: 0.9375rem;
  }
  .stage {
    min-width: 0;
    border: 1px solid var(--lmu-line);
    border-radius: 12px;
    padding: 6px clamp(10px, 1.5vw, 18px) 8px;
    background: color-mix(in srgb, var(--lmu-bg), var(--lmu-surface) 60%);
  }
  .stage-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 10px;
    min-height: 44px;
    padding-bottom: 4px;
    border-bottom: 1px solid var(--lmu-line);
  }
  .stage-head h2 {
    margin: 0;
    font: 600 1.375rem/1.2 var(--lmu-display);
    color: var(--lmu-text);
    overflow-wrap: anywhere;
  }
  .stage-head :global(.add) {
    margin-left: auto;
  }
  .count {
    font-size: 0.8125rem;
    color: var(--lmu-positive);
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }
  .stage-mark {
    font-size: 0.8125rem;
    color: #e7d3a4;
    overflow-wrap: anywhere;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .item {
    display: grid;
    grid-template-columns: 18px minmax(0, 1fr) auto auto;
    gap: 0 10px;
    align-items: center;
    min-height: 45px;
    padding: 3px 0 3px 4px;
    border-bottom: 1px solid var(--lmu-raised);
  }
  .item:last-child {
    border-bottom: 0;
  }
  .item:is(:focus-within, :hover) {
    background: var(--lmu-raised);
  }
  .item.next {
    background: color-mix(in srgb, var(--lmu-action) 7%, var(--lmu-surface));
    border-radius: 0 8px 8px 0;
    margin-block: 4px;
    box-shadow: inset 3px 0 var(--lmu-action);
    padding-left: 10px;
  }
  .mark {
    display: grid;
    place-items: center;
    color: var(--lmu-muted);
  }
  .done .mark {
    color: var(--lmu-positive);
  }
  .copy {
    display: flex;
    flex-wrap: wrap;
    gap: 0 10px;
    align-items: baseline;
    min-width: 0;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  .copy > a {
    color: var(--lmu-text);
    text-decoration: none;
  }
  .copy > a:hover {
    color: var(--lmu-action);
    text-decoration: underline;
  }
  .next .copy > a {
    font-weight: 600;
  }
  .done .copy > a {
    color: var(--lmu-muted);
  }
  small,
  .time {
    font-size: 0.8125rem;
    color: var(--lmu-muted);
  }
  small.now {
    color: var(--lmu-action);
    font-weight: 600;
  }
  .time {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .plan {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    justify-content: flex-end;
    grid-column: 4;
    min-width: 0;
  }
  .empty {
    margin: 0;
    padding: 14px 4px;
    font-size: 0.9375rem;
    color: var(--lmu-muted);
  }
  .stage-done summary {
    display: flex;
    align-items: center;
    min-height: 40px;
    padding-left: 4px;
    font-size: 0.875rem;
    color: #e1be7c;
    cursor: pointer;
  }
  .waits {
    display: flex;
    flex: 1 1 100%;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 12px;
    font-size: 0.8125rem;
    color: #dcd0ee;
  }
  .waits button {
    min-height: 28px;
    padding: 0;
    border: 0;
    background: none;
    color: #9fd6c8;
    font: 600 0.8125rem var(--lmu-font);
    cursor: pointer;
  }
  .waits button:hover {
    text-decoration: underline;
  }
  .more {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 8px;
    align-items: center;
  }
  .more a {
    padding: 0 12px;
    font-size: 0.875rem;
    color: #d6e2db;
  }
  .vision {
    white-space: pre-wrap;
  }
  .quiet {
    color: var(--lmu-muted);
  }
  .account summary {
    min-height: 32px;
    display: flex;
    align-items: center;
    font-size: 0.875rem;
    color: #d6e2db;
    cursor: pointer;
  }
  .account[open] {
    display: grid;
    gap: 8px;
  }
  .resume-on {
    display: grid;
    gap: 6px;
    font-size: 0.875rem;
  }
  .resume-on input {
    width: 100%;
    max-width: 12rem;
    min-height: 40px;
    padding: 4px 10px;
    color: var(--lmu-text);
    background: var(--lmu-bg);
    border: 1px solid var(--lmu-border);
    border-radius: 6px;
    font: inherit;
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
    .item {
      grid-template-columns: 18px minmax(0, 1fr) auto;
      padding-block: 6px;
    }
    .plan {
      grid-column: 2 / -1;
      justify-content: flex-start;
    }
    .more a {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
    }
  }
  @media (max-width: 760px), (pointer: coarse) {
    .waits button,
    .account summary,
    .stage-done summary,
    .resume-on input {
      min-height: 44px;
    }
    .item :global(.context-trigger) {
      min-width: 44px;
      min-height: 44px;
    }
  }
  .project-closure-links {
    border: 1px solid var(--lmu-line);
    border-radius: 10px;
    display: grid;
    gap: 0.75rem;
    margin: 0;
    padding: 0.75rem 1rem;
  }
  .project-closure-link {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
  }
  .project-closure-link strong {
    flex: 1 1 100%;
  }
  .project-closure-link label {
    align-items: center;
    display: inline-flex;
    gap: 0.35rem;
    min-height: 44px;
  }
</style>
