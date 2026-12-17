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
    { id: '', title: 'Sem etapa' },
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
  const whenText = (task: Task) =>
    onToday(task)
      ? 'no dia de hoje'
      : task.plannedDate
        ? `em ${formatCalendar(task.plannedDate)}`
        : task.someday
          ? 'em Algum dia'
          : 'sem dia';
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
    `${done} de ${plural(finite.length, 'atividade concluída', 'atividades concluídas')}.` +
      (continuous.length
        ? ` ${plural(continuous.length, 'rotina contribui', 'rotinas contribuem')} de forma contínua, sem contar aqui nem bloquear a conclusão.`
        : ''),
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
  >{:else}<header class="journey-heading">
    <div>
      <p class="lmu-eyebrow">
        {project.status === 'concluido'
          ? 'Projeto concluído'
          : project.status === 'arquivado'
            ? isDropped(project)
              ? 'Deixado de lado'
              : 'Projeto arquivado'
            : project.status === 'pausado'
              ? 'Projeto pausado'
              : 'Uma direção em construção'}
      </p>
      <h1>{project.name}</h1>
      <p>{formatCalendar(project.targetDate)}</p>
      {#if project.id !== undefined}<ObjectiveLink
          kind="project"
          target={project.id}
        />{/if}
    </div>
    <Button
      variant="secondary"
      onclick={() => {
        edit = true;
      }}>Editar projeto</Button
    >
  </header>
  <Card class="journey-stack"
    ><h2>O que quero alcançar</h2>
    <p style="white-space:pre-wrap">
      {project.vision ||
        'Acrescente um objetivo para reconhecer sua próxima conquista.'}
    </p>
    <p class="lmu-muted">
      {progressText}
    </p>
    <progress
      value={progress.value}
      max={progress.max}
      aria-label={progress.label}
    ></progress>{#if project.stages?.length}<p
        class="lmu-muted progress-caption"
      >
        Na barra: {progress.value} de {progress.max} etapas completas.
      </p>{/if}{#if openProject && row?.effort.total}<div
        class="project-effort"
      >
        <div class="project-effort-head">
          <p>Falta fazer <strong>{effortLabel(row)}</strong></p>
          {#if project.status !== 'pausado'}<ProjectFit fit={row.fit} />{/if}
        </div>
        <ProjectAccount
          {row}
          {today}
          progress={false}
          fits={project.status !== 'pausado'}
        />
        <p class="lmu-hint">Rotinas ficam fora desta conta.</p>
      </div>{/if}{#if next}<a
        class="lmu-button lmu-button--primary"
        href={`/missao/${next.id}`}
        >Continuar: {next.title}<Icon name="arrow" size={18} /></a
      >{/if}{#if nextFinite?.id !== undefined && !['arquivado', 'concluido'].includes(project.status)}<div
        class="project-next-plan"
      >
        <span class="lmu-hint"
          >{data.plannedToday.some((row) => row.taskId === nextFinite.id)
            ? 'Já está no dia de hoje.'
            : nextFinite.plannedDate
              ? `Planejada para ${formatCalendar(nextFinite.plannedDate)}.`
              : 'Ainda sem dia.'}</span
        ><PlaceTask
          taskId={nextFinite.id}
          title={nextFinite.title}
          tasks={data.tasks}
          today={dateKey()}
          when={data.plannedToday.some((row) => row.taskId === nextFinite.id)
            ? 'today'
            : null}
          onplaced={placed}
          onfail={placeFailed}
        />
      </div>{/if}
    {#if openProject && project.stages?.length}<p class="lmu-hint">
        Etapas vazias mantêm o projeto em aberto. Você pode associar missões ou
        remover etapas sem uso.
      </p>{/if}
    <div class="journey-actions project-actions">
      {#if project.status === 'arquivado'}<Button
          variant="secondary"
          disabled={busy}
          onclick={() => status('em_andamento')}
          >{isDropped(project)
            ? 'Retomar projeto'
            : 'Restaurar projeto'}</Button
        >{:else if project.rewardGranted || project.status === 'concluido'}<Button
          variant="secondary"
          disabled={busy}
          onclick={() => status('em_andamento')}
          >{$gameLayer === 'desligada' || !project.rewardGranted
            ? 'Reabrir projeto'
            : 'Reabrir e estornar bônus'}</Button
        >{:else}<Button
          variant="secondary"
          disabled={busy}
          onclick={() =>
            project.status === 'pausado' ? resume() : (pausing = project)}
          >{project.status === 'pausado'
            ? 'Retomar projeto'
            : 'Pausar projeto'}</Button
        >{#if finite.length && done === finite.length && progress.value === progress.max}<Button
            disabled={busy}
            onclick={() => status('concluido')}>Concluir projeto</Button
          >{/if}{#if canClose}<Button
            variant="secondary"
            disabled={busy}
            onclick={openClosure}>Encerrar com resultado alcançado</Button
          >{/if}<Button
          variant="quiet"
          disabled={busy}
          onclick={() => (dropping = project)}>Deixar de lado</Button
        >{/if}
    </div>
    {#if project.status === 'pausado'}<label class="resume-on lmu-field"
        >Lembrar de retomar em<input
          type="date"
          value={project.pause?.resumeOn ?? ''}
          disabled={busy}
          onchange={(event) => remind(event.currentTarget.value)}
        /></label
      >{/if}
    {#if project.status === 'concluido' || isDropped(project)}<ProjectOutcome
        {project}
        {objective}
      />{/if}
    {#if closedText}<p class="lmu-hint">{closedText}</p>{/if}
    {#if bonusEvent}<p class="journey-status" data-game="xp">
        Recibo do projeto: +{bonusEvent.reward.xp} XP · +{bonusEvent.reward
          .gold} Ouro · +{bonusEvent.reward.food} Comida.
      </p>{/if}
    {#if bonus}<p class="lmu-hint" data-game="xp">
        {project.rewardGranted
          ? 'Bônus já registrado.'
          : 'Prévia do próximo bônus:'}
        {#if !project.rewardGranted}+{bonus.xp} XP · +{bonus.gold} Ouro · +{bonus.food}
          Comida.{/if} Base de 10% do XP das atividades, acrescida do equipamento
        de projeto. Rotinas ficam fora, pois já rendem a cada vez. Dividir em mais
        tarefas não aumenta esse percentual.
      </p>{/if}{#if project.rewardGranted}<p class="lmu-hint" data-game="xp">
        Reabrir estorna somente o bônus do projeto; o que dele já foi gasto vira
        débito, compensado pelos próximos ganhos. Recompensas das missões e suas
        notas são preservadas.
      </p>{/if}</Card
  >
  {#snippet mission(task: Task)}{@const repeats =
      isContinuousContribution(task)}{@const doneTask = isActivityDone(task)}
    <li class="journey-task compact" class:done={doneTask && !repeats}>
      <div class="project-task-text">
        <a href={`/missao/${task.id}`}>{task.title}</a>
        <p class="journey-task-meta">
          {#if task.reviewEnabled}{task.completed
              ? 'Primeira conclusão registrada'
              : 'Próximo passo disponível'} · revisão recorrente{:else if repeats}Rotina,
            contribui sem bloquear a conclusão{:else if doneTask}Primeira
            conclusão registrada{:else}{hasDuration(task)
              ? minutesLabel(task.estimatedMinutes!)
              : 'sem duração, conta 15 min'} · {whenText(task)}{task.id ===
            nextFinite?.id
              ? ' · próximo passo'
              : ''}{/if}
        </p>
        {#if isWaiting(task)}<p class="journey-task-meta waits">
            {waitingText(task.waiting!, today)}<button
              type="button"
              disabled={busy}
              onclick={() => arrived(task)}>Já chegou</button
            >
          </p>{/if}
      </div>
      {#if openProject && !repeats && !doneTask && !task.reviewEnabled}<div
          class="project-task-plan"
        >
          {#if task.id !== nextFinite?.id}<PlaceTask
              taskId={task.id!}
              title={task.title}
              tasks={data?.tasks ?? []}
              today={dateKey()}
              when={onToday(task) ? 'today' : null}
              onplaced={placed}
              onfail={placeFailed}
            />{/if}<ContextMenu label={`Mais ações para ${task.title}`}
            ><a href={`/missao/${task.id}`}>Abrir missão</a><Button
              variant="quiet"
              onclick={() => (waitingTask = task)}
              >{isWaiting(task) ? 'Mudar a espera…' : 'Esperando por…'}</Button
            ></ContextMenu
          >
        </div>{/if}
    </li>{/snippet}
  <div class="journey-section-heading">
    <h2>Etapas e missões</h2>
    {#if project.status !== 'arquivado'}<Button
        variant="secondary"
        onclick={() => {
          stageId = '';
          create = true;
        }}>Nova missão</Button
      >{/if}
  </div>
  {#each groups as group (group.id)}{@const rows = tasks.filter(
      (task) => (task.projectStageId ?? '') === group.id,
    )}{@const stageFinite = finiteActivities(rows)}{@const folded =
      foldable(rows)}{#if group.id || rows.length}<Card class="project-stage"
        ><div class="journey-section-heading">
          <h3>{group.title}</h3>
          <span class="lmu-hint"
            >{rows.length && !stageFinite.length
              ? 'só rotina'
              : `${stageFinite.filter(isActivityDone).length}/${stageFinite.length}`}</span
          >
        </div>
        {#each marks.filter((mark) => mark.stageId === group.id) as mark (mark.stageId)}<p
            class="stage-mark"
          >
            {milestoneText(mark, today)}{mark.done ? ' · pronto' : ''}
          </p>{/each}
        <ul class="lmu-list">
          {#each rows.filter((task) => !folded.includes(task)) as task (task.id)}{@render mission(
              task,
            )}{/each}
        </ul>
        {#if folded.length}<details class="stage-done">
            <summary
              >{countLabel(folded.length, 'concluída', 'concluídas')}</summary
            >
            <ul class="lmu-list">
              {#each folded as task (task.id)}{@render mission(task)}{/each}
            </ul>
          </details>{/if}
        {#if project.status !== 'arquivado'}<Button
            variant="quiet"
            onclick={() => {
              stageId = group.id;
              create = true;
            }}>Adicionar missão nesta etapa</Button
          >{/if}</Card
      >{/if}{/each}{#if project.status !== 'arquivado'}<div
      class="journey-actions"
    >
      <Button
        variant="secondary"
        onclick={() => {
          taskId = '';
          stageId = '';
          associate = true;
        }}>Associar missão existente</Button
      ><a class="journey-link" href={`/missoes?projectId=${project.id}`}
        >Ver todas no quadro de missões</a
      >
    </div>{/if}<ProjectForm bind:open={edit} {project} /><ProjectPause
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
  .project-effort {
    display: grid;
    gap: 14px;
    padding: 14px 0;
    border-block: 1px solid var(--lmu-line);
  }
  .project-effort-head {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 20px;
    align-items: baseline;
  }
  .project-effort-head p {
    margin: 0;
  }
  .project-effort-head strong {
    font-size: 1.25rem;
    font-variant-numeric: tabular-nums;
  }
  /* Lista densa: título e situação à esquerda, o dia à direita. */
  .journey-task.compact {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 16px;
    padding: 8px 0;
  }
  @media (max-width: 480px) {
    .project-actions :global(.lmu-button) {
      flex: 1 1 100%;
    }
  }
  .project-task-plan {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .stage-done summary {
    display: flex;
    align-items: center;
    min-height: 44px;
    color: #e1be7c;
    cursor: pointer;
  }
  .stage-mark {
    margin: 0 0 4px;
    font-size: 0.875rem;
    color: #e7d3a4;
    overflow-wrap: anywhere;
  }
  .waits {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 12px;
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
  .resume-on {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    font-size: 0.9375rem;
  }
  .resume-on input {
    max-width: 12rem;
  }
  @media (pointer: coarse) {
    .waits button {
      min-height: 44px;
    }
  }
  .project-task-text {
    flex: 1 1 16rem;
    min-width: 0;
  }
  .compact a {
    min-height: 0;
    font-weight: 600;
    text-decoration: none;
  }
  .compact a:hover {
    text-decoration: underline;
  }
  .compact .journey-task-meta {
    margin: 2px 0 0;
  }
  .compact.done a {
    color: var(--lmu-muted);
    font-weight: 400;
  }
  .progress-caption {
    margin: 4px 0 0;
    font-size: 0.82rem;
  }
  .project-next-plan {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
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
