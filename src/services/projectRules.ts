import type { Task, ActivityEvent, HeroProject } from './db';

export type ProjectDifficultyKey =
  'none' | 'facil' | 'media' | 'dificil' | 'expert';

export function getProjectBaseXp(tasks: Task[]): number {
  return tasks
    .filter((task) => !task.archived)
    .reduce((sum, task) => sum + task.xp, 0);
}

export function getProjectDifficultyInfoForTasks(tasks: Task[]) {
  const totalTasks = tasks.filter((task) => !task.archived).length;
  const average = totalTasks ? getProjectBaseXp(tasks) / totalTasks : 0;
  const difficultyKey: ProjectDifficultyKey = !totalTasks
    ? 'none'
    : average <= 50
      ? 'facil'
      : average <= 100
        ? 'media'
        : average <= 150
          ? 'dificil'
          : 'expert';
  const bonusXpFraction = totalTasks ? 0.1 : 0;
  return {
    totalTasks,
    difficultyKey,
    bonusXpFraction,
    bonusXpPercent: Math.round(bonusXpFraction * 100),
  };
}
export function projectRewardTasks(
  tasks: Task[],
  events: ActivityEvent[],
): Task[] {
  const first = new Map<number, ActivityEvent>();
  for (const event of [...events].sort((a, b) => a.sequence - b.sequence))
    if (
      event.taskId &&
      ['task', 'review'].includes(event.kind) &&
      event.executionComplete !== false &&
      !event.reversedAt &&
      !first.has(event.taskId)
    )
      first.set(event.taskId, event);
  return tasks.map((task) => ({
    ...task,
    xp: task.completed ? (first.get(task.id!)?.baseXp ?? task.xp) : task.xp,
  }));
}
export function projectProgress(project: HeroProject, tasks: Task[]) {
  const active = tasks.filter((task) => !task.archived);
  if (!project.stages?.length)
    return {
      value: active.filter((task) => task.completed).length,
      max: Math.max(active.length, 1),
      label: 'Missões concluídas',
    };
  const groups = [
    ...project.stages.map((stage) => stage.id),
    ...(active.some((task) => !task.projectStageId) ? [''] : []),
  ];
  const completed = groups.filter((id) => {
    const rows = active.filter((task) => (task.projectStageId ?? '') === id);
    return rows.length > 0 && rows.every((task) => task.completed);
  });
  return {
    value: completed.length,
    max: groups.length,
    label: 'Etapas concluídas',
  };
}

/** Projetos abertos; "ativo" é o aberto que não está pausado. */
export const OPEN_PROJECT: HeroProject['status'][] = [
  'em_andamento',
  'planejando',
  'pausado',
];
export const isOpenProject = (project: HeroProject) =>
  OPEN_PROJECT.includes(project.status);
export const isActiveProject = (project: HeroProject) =>
  isOpenProject(project) && project.status !== 'pausado';

/** A ordem da pessoa; projeto ainda sem lugar entra no fim, o mais novo por último. */
export const sortProjects = (projects: HeroProject[]) =>
  [...projects].sort(
    (a, b) =>
      (a.rank ?? Infinity) - (b.rank ?? Infinity) || (a.id ?? 0) - (b.id ?? 0),
  ) as HeroProject[];

/**
 * Nova ordem dos projetos abertos depois de mudar a de alguns (`ids`). Os que
 * não estão em `ids` (pausados, ou criados em outra aba) ficam onde estavam.
 */
export function mergeOrder(projects: HeroProject[], ids: number[]): number[] {
  const current = sortProjects(projects.filter(isOpenProject)).map(
    (project) => project.id!,
  );
  const moving = ids.filter(
    (id, index) => current.includes(id) && ids.indexOf(id) === index,
  );
  const slots = new Set(moving);
  let at = 0;
  return current.map((id) => (slots.has(id) ? moving[at++] : id));
}

/**
 * A próxima ação de um projeto: a primeira atividade que dá para fazer, na
 * ordem das etapas. Fica de fora o que está feito, o que a pessoa deixou para
 * "Algum dia", o que espera algo de fora e o ritmo (rotina, repetição e
 * revisão), que já tem o seu dia.
 * Única regra para a central, a Evolução, o objetivo e a página do projeto.
 */
export type Milestone = {
  stageId: string;
  stage: string;
  date: string | null;
  deliverable: string;
  done: boolean;
};
/** Os marcos das etapas que existem; o de uma etapa removida é ignorado. */
export function milestonesOf(project: HeroProject, tasks: Task[]): Milestone[] {
  const finite = finiteActivities(
    tasks.filter((task) => task.projectId === project.id),
  );
  return (project.stages ?? []).flatMap((stage) => {
    const mark = project.milestones?.[stage.id];
    if (!mark?.date && !mark?.deliverable) return [];
    const rows = finite.filter((task) => task.projectStageId === stage.id);
    return {
      stageId: stage.id,
      stage: stage.title,
      date: mark.date ?? null,
      deliverable: mark.deliverable ?? '',
      done:
        project.status === 'concluido' ||
        (rows.length > 0 && rows.every(isActivityDone)),
    };
  });
}

/** Esperando algo de fora (lote 4B). */
export const isWaiting = (task: Task) =>
  !!task.waiting?.for && !isActivityDone(task);
export function nextActivity(project: HeroProject, tasks: Task[]): Task | null {
  const order = new Map(
    (project.stages ?? []).map((stage, index) => [stage.id, index]),
  );
  const rank = (task: Task) =>
    order.get(task.projectStageId ?? '') ?? order.size;
  return (
    finiteActivities(tasks)
      .filter(
        (task) => !isActivityDone(task) && !task.someday && !isWaiting(task),
      )
      .sort((a, b) => rank(a) - rank(b) || (a.id ?? 0) - (b.id ?? 0))[0] ?? null
  );
}

/** Rotina, recorrência ou revisão: contribui sempre, nunca conclui (§8.4.2). */
export function isContinuousContribution(task: Task): boolean {
  return !!task.recurrence || !!task.routineId || !!task.reviewEnabled;
}
/**
 * Atividades finitas do projeto (§8.4.2): missões não arquivadas sem
 * recorrência, rotina ou revisão. Única fonte para conclusão, bônus e estorno.
 */
export function finiteActivities(tasks: Task[]): Task[] {
  return tasks.filter(
    (task) => !task.archived && !isContinuousContribution(task),
  );
}
export function isActivityDone(task: Task): boolean {
  return !!task.completed || task.status === 'completed';
}
/**
 * XP-base do bônus (P2): 10% + equipamento sobre o XP do primeiro recibo de
 * cada atividade finita informada. Quem chama escolhe quais entram: todas na
 * conclusão automática, só as concluídas no encerramento por resultado.
 */
export function projectBonusBaseXp(
  finite: Task[],
  events: ActivityEvent[],
  extraFraction: number,
): number {
  const budget = projectRewardTasks(finite, events);
  return Math.floor(
    getProjectBaseXp(budget) *
      (getProjectDifficultyInfoForTasks(budget).bonusXpFraction +
        extraFraction),
  );
}
export type ClosureLink = {
  /** `routine:{id}` ou `task:{id}`; chave da escolha no encerramento. */
  key: string;
  kind: 'routine' | 'mission';
  title: string;
  routineId?: string;
  taskId?: number;
};
/**
 * Rotinas ativas e missões contínuas avulsas ligadas ao projeto, para a
 * escolha "Manter ativa" / "Encerrar junto" (P4). Rotinas já pausadas ou
 * arquivadas ficam de fora: não há o que encerrar.
 */
export function closureLinks(
  tasks: Task[],
  routines: { id: string; name: string; status: string }[],
): ClosureLink[] {
  const links: ClosureLink[] = [];
  for (const task of tasks) {
    if (task.archived || !isContinuousContribution(task)) continue;
    if (task.routineId) {
      const routine = routines.find((row) => row.id === task.routineId);
      if (
        routine?.status === 'active' &&
        !links.some((link) => link.routineId === routine.id)
      )
        links.push({
          key: `routine:${routine.id}`,
          kind: 'routine',
          title: routine.name,
          routineId: routine.id,
        });
      continue;
    }
    links.push({
      key: `task:${task.id}`,
      kind: 'mission',
      title: task.title,
      taskId: task.id,
    });
  }
  return links;
}
/**
 * O que "Encerrar com resultado alcançado" fará (P3/P4): finitas feitas
 * (base do bônus), pendentes que serão arquivadas e vínculos contínuos.
 * Mesma função para a prévia da tela e para o serviço.
 */
export function projectClosurePlan(
  tasks: Task[],
  routines: { id: string; name: string; status: string }[],
  events: ActivityEvent[],
  extraFraction: number,
) {
  const finite = finiteActivities(tasks);
  const done = finite.filter(isActivityDone);
  return {
    done,
    pending: finite.filter((task) => !isActivityDone(task)),
    links: closureLinks(tasks, routines),
    bonusBaseXp: projectBonusBaseXp(done, events, extraFraction),
  };
}
