// Objetivos na forma das telas (Fase 2b). Funções puras sobre a leitura do
// banco, para testar a separação esforço/progresso/resultado; quem lê e grava
// é ./store, pelo objectiveService.
import type { HeroProject, Task } from '$services/db';
import type {
  ExecutionRecord,
  Occurrence,
  Routine,
} from '$services/productivityTypes';
import type { PlanVersion } from '$services/productivityTypes';
import { weekGoal } from '$services/frequency';
import { addCalendarDays } from '$services/calendar';
import {
  finiteActivities,
  isActivityDone,
  isContinuousContribution,
} from '$services/projectRules';

export type ObjectiveStatus = 'ativo' | 'pausado' | 'alcancado' | 'encerrado';
export type Indicator =
  | {
      kind: 'quantitativo';
      unit: string;
      start?: number | null;
      target?: number | null;
    }
  | { kind: 'qualitativo' };
export type Assessment = 'alcancado' | 'avancou' | 'igual' | 'recuou';
export type ObjectiveEntry = {
  id: string;
  date: string;
  assessment: Assessment | null;
  value?: number | null;
  note?: string;
  /** Ajuste decidido na avaliação (próximo passo, mudança de plano). */
  adjustment?: string;
};
export type Objective = {
  id: string;
  name: string;
  status: ObjectiveStatus;
  /** Contínuo (ex.: "dormir melhor") ou finito (tem um ponto de chegada). */
  horizon?: 'continuo' | 'finito' | null;
  areaId?: number | null;
  reason?: string;
  expected?: string;
  criterion?: string;
  deadline?: string | null;
  indicator?: Indicator | null;
  projectIds: number[];
  routineIds: string[];
  /** Missões avulsas; as de projeto ou rotina servem pelo vínculo deles. */
  taskIds: number[];
  entries: ObjectiveEntry[];
  createdAt: string;
  updatedAt: string;
};

export const ASSESSMENTS: { value: Assessment; label: string }[] = [
  { value: 'avancou', label: 'Avançou' },
  { value: 'igual', label: 'Sem mudança' },
  { value: 'recuou', label: 'Recuou' },
  { value: 'alcancado', label: 'Alcançado' },
];
export const assessmentLabel = (value: Assessment | null) =>
  ASSESSMENTS.find((row) => row.value === value)?.label ?? 'Só anotação';

export const STATUS_LABEL: Record<ObjectiveStatus, string> = {
  ativo: 'Ativo',
  pausado: 'Pausado',
  alcancado: 'Alcançado',
  encerrado: 'Encerrado sem alcançar',
};

export function createObjective(
  input: Partial<Objective> & { name: string },
  now: string,
  id: string,
): Objective {
  const name = input.name.trim();
  if (!name) throw new Error('Dê um nome ao objetivo.');
  return {
    status: 'ativo',
    projectIds: [],
    routineIds: [],
    taskIds: [],
    entries: [],
    ...input,
    name,
    id,
    createdAt: now,
    updatedAt: now,
  };
}

const toggle = <T>(list: T[], value: T, on: boolean) =>
  on
    ? list.includes(value)
      ? list
      : [...list, value]
    : list.filter((item) => item !== value);

export const linkProject = (
  o: Objective,
  id: number,
  on = true,
): Objective => ({
  ...o,
  projectIds: toggle(o.projectIds, id, on),
});
export const linkRoutine = (
  o: Objective,
  id: string,
  on = true,
): Objective => ({
  ...o,
  routineIds: toggle(o.routineIds, id, on),
});

export const linkTask = (o: Objective, id: number, on = true): Objective => ({
  ...o,
  taskIds: toggle(o.taskIds, id, on),
});

/** Missão que pode servir direto a um objetivo: avulsa e ainda em aberto. */
export const linkableTask = (task: Task) =>
  task.id !== undefined &&
  !task.archived &&
  !task.projectId &&
  !task.routineId &&
  (isContinuousContribution(task) || !isActivityDone(task));

export type ObjectiveInput = {
  tasks: Task[];
  occurrences: Occurrence[];
  executionRecords: ExecutionRecord[];
  projects: HeroProject[];
  routines: Routine[];
  /** Missões já no dia de hoje (mesma regra de "Pôr no dia"). */
  plannedTodayTaskIds?: Set<number>;
  /** Regras por data; sem elas a meta usa a regra atual. */
  versions?: PlanVersion[];
};

export const WINDOW_DAYS = 30;

function nextTask(project: HeroProject, tasks: Task[]) {
  const order = new Map(
    (project.stages ?? []).map((stage, index) => [stage.id, index]),
  );
  const rank = (task: Task) =>
    task.projectStageId && order.has(task.projectStageId)
      ? order.get(task.projectStageId)!
      : order.size;
  // Próxima ação é avulsa: missões de rotina e recorrentes já têm o seu dia.
  return (
    tasks
      .filter((task) => !task.completed && !task.routineId && !task.recurrence)
      .sort((a, b) => rank(a) - rank(b) || (a.id ?? 0) - (b.id ?? 0))[0] ?? null
  );
}

/**
 * Esforço, progresso e resultado de um objetivo, sempre separados:
 * - esforço: o que foi feito nos vínculos (conclusões e tempo medido), 30 dias;
 * - progresso: avanço estrutural dos vínculos (etapas/missões dos projetos e
 *   frequência das rotinas), que não prova o resultado;
 * - resultado: só o que a pessoa registra sobre o critério ou o indicador.
 */
export function objectiveView(
  objective: Objective,
  input: ObjectiveInput,
  today: string,
) {
  const from = addCalendarDays(today, 1 - WINDOW_DAYS);
  const projectIds = new Set(objective.projectIds);
  const routineIds = new Set(objective.routineIds);
  const taskById = new Map(input.tasks.map((task) => [task.id, task]));
  // Uma missão que entrou depois num projeto ou rotina serve pelo vínculo
  // dele; o vínculo direto deixa de contar para não somar em dois objetivos.
  const direct = objective.taskIds
    .map((id) => taskById.get(id))
    .filter(
      (task): task is Task => !!task && !task.projectId && !task.routineId,
    );
  const directIds = new Set(direct.map((task) => task.id));
  const linked = (row: Occurrence) => {
    const task = taskById.get(row.taskId);
    const project = row.projectId ?? task?.projectId ?? null;
    const routine = row.routineId ?? task?.routineId ?? null;
    return (
      directIds.has(row.taskId) ||
      (project != null && projectIds.has(project)) ||
      (routine != null && routineIds.has(routine))
    );
  };
  // Esforço de um conjunto de ocorrências: conclusões (não desfeitas) e
  // tempo medido nos últimos 30 dias.
  const effortOf = (rows: Occurrence[]) => {
    const ids = new Set(rows.map((row) => row.id));
    const completed = rows.filter(
      (row) =>
        row.status === 'completed' &&
        row.value !== 0 &&
        !!row.completedLocalDate &&
        row.completedLocalDate >= from &&
        row.completedLocalDate <= today,
    );
    const records = input.executionRecords.filter(
      (record) =>
        !record.correction &&
        ids.has(record.occurrenceId) &&
        record.localDate >= from &&
        record.localDate <= today,
    );
    return {
      completions: completed.length,
      minutes: records.reduce(
        (sum, record) => sum + Math.max(0, record.minutes ?? 0),
        0,
      ),
      days: new Set([
        ...completed.map((row) => row.completedLocalDate!),
        ...records.map((record) => record.localDate),
      ]).size,
      measured: records.some((record) => (record.minutes ?? 0) > 0),
    };
  };
  const projectOf = (row: Occurrence) =>
    row.projectId ?? taskById.get(row.taskId)?.projectId ?? null;
  const effort = effortOf(input.occurrences.filter(linked));

  const projects = objective.projectIds
    .map((id) => input.projects.find((project) => project.id === id))
    .filter((project): project is HeroProject => !!project)
    .map((project) => {
      const tasks = input.tasks.filter(
        (task) => task.projectId === project.id && !task.archived,
      );
      const next = nextTask(project, tasks);
      // Mesma contagem da página do projeto (§8.4): só atividades finitas;
      // rotinas e recorrências contribuem com esforço, não com conclusão.
      const finite = finiteActivities(tasks);
      const missions = {
        done: finite.filter(isActivityDone).length,
        total: finite.length,
      };
      // Mesma regra de projectProgress: uma etapa só conta como concluída
      // quando tem missões e todas estão concluídas; etapa vazia não conta.
      // Aqui só as etapas nomeadas; missões sem etapa aparecem à parte.
      const stageList = project.stages ?? [];
      const stages = stageList.length
        ? {
            done: stageList.filter((stage) => {
              const rows = finite.filter(
                (task) => task.projectStageId === stage.id,
              );
              return rows.length > 0 && rows.every(isActivityDone);
            }).length,
            total: stageList.length,
            empty: stageList.filter(
              (stage) =>
                !tasks.some((task) => task.projectStageId === stage.id),
            ).length,
            unstaged: tasks.filter(
              (task) =>
                !task.projectStageId ||
                !stageList.some((stage) => stage.id === task.projectStageId),
            ).length,
          }
        : null;
      return {
        id: project.id!,
        name: project.name,
        status: project.status,
        expected: project.vision?.trim() || null,
        effort: effortOf(
          input.occurrences.filter((row) => projectOf(row) === project.id),
        ),
        missions,
        stages,
        next: next ? { taskId: next.id!, title: next.title } : null,
        when: next
          ? input.plannedTodayTaskIds?.has(next.id!)
            ? ('today' as const)
            : (next.plannedDate ?? null)
          : null,
      };
    });

  const routines = objective.routineIds
    .map((id) => input.routines.find((routine) => routine.id === id))
    .filter((routine): routine is Routine => !!routine)
    .map((routine) => {
      // Frequência nas últimas 4 semanas, pela agenda da rotina (ocasiões que
      // já passaram, mais as de hoje se concluídas): uma ocasião perdida pode
      // nem ter virado ocorrência. Dispensadas não contam como ocasião.
      // Limite da prévia: pausas antigas da rotina não são descontadas.
      const start = addCalendarDays(today, -27);
      const rows = input.occurrences.filter(
        (row) =>
          row.routineId === routine.id &&
          !row.supersededBy &&
          row.originDate >= start &&
          row.originDate <= today,
      );
      const key = (row: Occurrence) => `${row.taskId}|${row.originDate}`;
      const done = new Set(
        rows.filter((row) => row.status === 'completed').map(key),
      );
      const excused = new Set(
        rows.filter((row) => row.status === 'excused').map(key),
      );
      let opportunities = 0;
      for (let day = start; day <= today; day = addCalendarDays(day, 1)) {
        if (routine.startDate && day < routine.startDate) continue;
        const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
        for (const entry of routine.entries ?? []) {
          if (!(entry.days ?? routine.days).includes(weekday)) continue;
          const id = `${entry.taskId}|${day}`;
          if (excused.has(id)) continue;
          if (day < today || done.has(id)) opportunities++;
        }
      }
      return {
        id: routine.id,
        name: routine.name,
        status: routine.status,
        done: done.size,
        opportunities: Math.max(opportunities, done.size),
      };
    });

  const tasks = direct.map((task) => ({
    id: task.id!,
    title: task.title,
    archived: !!task.archived,
    /** Repetição avulsa: contribui sempre, não conclui. */
    repeats: isContinuousContribution(task),
    done: !isContinuousContribution(task) && isActivityDone(task),
    completions: effortOf(
      input.occurrences.filter((row) => row.taskId === task.id),
    ).completions,
    /** Meta semanal: esforço desta semana, nunca resultado. */
    goal: weekGoal(task, today, input.occurrences, input.versions ?? [], today),
    when: input.plannedTodayTaskIds?.has(task.id!)
      ? ('today' as const)
      : (task.plannedDate ?? null),
  }));

  const entries = [...objective.entries].sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  const latest = entries[0] ?? null;
  const latestValue =
    entries.find((entry) => entry.value != null)?.value ?? null;
  const indicator = objective.indicator ?? null;
  return {
    effort,
    progress: { projects, routines, tasks },
    result: {
      criterion: objective.criterion?.trim() || null,
      indicator,
      latest,
      value:
        indicator?.kind === 'quantitativo'
          ? (latestValue ?? indicator.start ?? null)
          : null,
      entries,
    },
    hasLinks: projects.length + routines.length + tasks.length > 0,
  };
}

export const formatMinutes = (value: number) => {
  const minutes = Math.round(value);
  const h = Math.floor(minutes / 60),
    m = minutes % 60;
  return h ? `${h}h${m ? ` ${m}min` : ''}` : `${m} min`;
};
