import { db, type HeroProject, type Task } from './db';
import type {
  Occurrence,
  Routine,
  SavedMissionSession,
} from './productivityTypes';
import { calendarDate } from './calendar';
import { setTaskDay } from './inbox';
import { occurrenceId } from './occurrenceService';
import { closureMark } from './projectLifecycle';
import {
  closureLinks,
  finiteActivities,
  isActivityDone,
  isOpenProject,
  type ClosureLink,
} from './projectRules';
import { undoReplan } from './replan';
import { dateKey, progressTransaction } from './rewardService';
import { setRoutineStatus } from './routineService';
import { isOpenSession } from './sessionLifecycle';
import {
  previewTaskRemoval,
  removeTask,
  restoreArchivedTask,
} from './taskRemoval';

/**
 * Ciclo de vida do projeto (Fase 4, lote 4B; §8.6.3): pausar, retomar e deixar
 * de lado. Nada aqui conclui atividade, concede ou estorna recompensa.
 */

const OUTCOME_LIMIT = 2000;
export const isDropped = (
  project: Pick<HeroProject, 'status' | 'outcome'> | undefined,
) => project?.status === 'arquivado' && project.outcome?.kind === 'dropped';

type CycleSource = {
  tasks: Task[];
  routines: Pick<Routine, 'id' | 'name' | 'status'>[];
  occurrences: Occurrence[];
  sessions: SavedMissionSession[];
};
export type PausePlan = {
  /** Com dia e sem prazo próprio: é o que a pausa propõe mudar. */
  movable: Task[];
  /** Com prazo final: só mudam se a pessoa marcar. */
  withDeadline: Task[];
  /** Já começadas: o progresso prende a atividade ao dia dela. */
  started: Task[];
  /** Rotinas ligadas: só param se a pessoa marcar. */
  routines: ClosureLink[];
  /** Repetições avulsas: seguem a própria regra. */
  repeats: ClosureLink[];
};

/** O que a pausa encontra, sem mudar nada. A tela e o serviço usam a mesma. */
export function pausePlan(projectId: number, source: CycleSource): PausePlan {
  const tasks = source.tasks.filter((task) => task.projectId === projectId);
  const begun = (task: Task) => {
    const row = source.occurrences.find(
      (item) => item.id === occurrenceId(task, ''),
    );
    return (
      ['active', 'paused'].includes(task.executionState ?? '') ||
      (row?.value ?? 0) > 0 ||
      (!!row &&
        source.sessions.some(
          (session) =>
            isOpenSession(session) && session.occurrenceIds.includes(row.id),
        ))
    );
  };
  const dated = finiteActivities(tasks).filter(
    (task) => !isActivityDone(task) && !!task.plannedDate,
  );
  const started = dated.filter(begun);
  const free = dated.filter((task) => !started.includes(task));
  const links = closureLinks(tasks, source.routines);
  return {
    movable: free.filter((task) => !task.deadline),
    withDeadline: free.filter((task) => !!task.deadline),
    started,
    routines: links.filter((link) => link.kind === 'routine'),
    repeats: links.filter((link) => link.kind === 'mission'),
  };
}

/** Com bônus já pago o projeto está encerrado, qualquer que seja o estado. */
const isOpen = (project: HeroProject) =>
  isOpenProject(project) && !project.rewardGranted;
/** Para a tela de confirmação. */
export const readPausePlan = async (projectId: number) =>
  pausePlan(projectId, await readSource());
const readSource = async (): Promise<CycleSource> => ({
  tasks: await db.tasks.toArray(),
  routines: await db.routines.toArray(),
  occurrences: await db.occurrences.toArray(),
  sessions: await db.savedMissionSessions.toArray(),
});
const checkRequest = (requestId: string) => {
  // Sobra espaço para o sufixo de cada atividade.
  if (!/^[\w:-]{1,80}$/.test(requestId))
    throw new Error('Reabra a confirmação para tentar novamente.');
};
async function openProject(id: number) {
  const project = await db.projects.get(id);
  if (!project) throw new Error('O projeto não está mais disponível.');
  return project;
}
type Change = { tasks: string[]; routines: string[] };
const counts = (change: Change) => ({
  tasks: change.tasks.length,
  routines: change.routines.length,
});
async function record(
  requestId: string,
  action: string,
  before: HeroProject,
  change: Change,
) {
  await db.productivityAudit.add({
    id: requestId,
    entityId: `project:${before.id}`,
    action,
    recordedAt: new Date().toISOString(),
    before,
    after: change,
  });
}
async function repeated(requestId: string, action: string, id: number) {
  const prior = await db.productivityAudit.get(requestId);
  if (!prior) return null;
  if (prior.action !== action || prior.entityId !== `project:${id}`)
    throw new Error('Identificador de operação já utilizado.');
  return prior.after as Change;
}
async function routineTo(id: string, status: Routine['status']) {
  const routine = await db.routines.get(id);
  if (!routine || routine.status === status) return false;
  await setRoutineStatus(id, status, routine.revision);
  return true;
}

export type PauseInput = {
  requestId: string;
  /** Destino das atividades com dia; `keep` não mexe em nenhuma. */
  to: 'inbox' | 'someday' | 'keep';
  /** Atividades com prazo final que a pessoa marcou para também sair do dia. */
  withDeadline?: number[];
  /** Rotinas que a pessoa marcou para pausar junto. */
  routines?: string[];
  /** Só um lembrete: nada volta sozinho. */
  resumeOn?: string | null;
};

/**
 * Pausa o projeto e tira do dia só o que a pessoa confirmou. Guarda de onde
 * cada atividade saiu, para a retomada devolver exatamente isso.
 */
export async function pauseProject(id: number, input: PauseInput) {
  checkRequest(input.requestId);
  if (!['inbox', 'someday', 'keep'].includes(input.to))
    throw new Error('Escolha o destino das atividades.');
  const resumeOn = calendarDate(input.resumeOn ?? null);
  if (resumeOn && resumeOn <= dateKey())
    throw new Error('Escolha um dia futuro para o lembrete de retomar.');
  return progressTransaction(async () => {
    const prior = await repeated(input.requestId, 'project-pause', id);
    if (prior) return counts(prior);
    const project = await openProject(id);
    if (!isOpen(project) || project.status === 'pausado')
      throw new Error('Só um projeto ativo pode ser pausado.');
    const plan = pausePlan(id, await readSource());
    const extra = input.withDeadline ?? [];
    const routines = input.routines ?? [];
    if (
      extra.some((key) => !plan.withDeadline.some((task) => task.id === key)) ||
      routines.some(
        (key) => !plan.routines.some((row) => row.routineId === key),
      )
    )
      throw new Error(
        'O projeto mudou em outra aba. Reabra a confirmação para revisar.',
      );
    const to = input.to;
    const leaving =
      to === 'keep'
        ? []
        : [
            ...plan.movable,
            ...plan.withDeadline.filter((task) => extra.includes(task.id!)),
          ];
    const moved: NonNullable<HeroProject['pause']>['moved'] = [];
    const change: Change = { tasks: [], routines: [] };
    for (const task of leaving) {
      const key = `${input.requestId}:${task.id}`;
      await setTaskDay(task.id!, to as 'inbox' | 'someday', key);
      moved.push({
        taskId: task.id!,
        day: task.plannedDate!,
        to: to as 'inbox' | 'someday',
      });
      change.tasks.push(key);
    }
    for (const routine of routines)
      if (await routineTo(routine, 'paused')) change.routines.push(routine);
    const now = new Date();
    await db.projects.update(id, {
      status: 'pausado',
      pause: {
        at: now.toISOString(),
        resumeOn: resumeOn ?? null,
        moved,
        routines: change.routines,
      },
      updatedAt: now,
      revision: (project.revision ?? 0) + 1,
    });
    await record(input.requestId, 'project-pause', project, change);
    return counts(change);
  });
}

/** Muda ou apaga o lembrete de retomar. */
export async function setResumeOn(id: number, date: string | null) {
  const resumeOn = calendarDate(date) ?? null;
  await db.transaction('rw', db.projects, async () => {
    const project = await openProject(id);
    if (project.status !== 'pausado')
      throw new Error('Este projeto não está pausado.');
    await db.projects.update(id, {
      pause: {
        at: new Date().toISOString(),
        moved: [],
        ...project.pause,
        resumeOn,
      },
      revision: (project.revision ?? 0) + 1,
    });
  });
}

export type ResumePlan = {
  /** Voltam ao dia que tinham. */
  back: { task: Task; day: string }[];
  /** O dia já passou: ficam sem dia. */
  undated: Task[];
  routines: string[];
};
/**
 * O que a retomada devolve: só o que a pausa mudou e a pessoa não mexeu depois.
 * Concluída, arquivada, com outro dia ou em outro projeto fica como está.
 */
export function resumePlan(
  project: HeroProject,
  source: Pick<CycleSource, 'tasks' | 'routines'>,
  today: string,
): ResumePlan {
  const plan: ResumePlan = { back: [], undated: [], routines: [] };
  if (project.status !== 'pausado' || !project.pause) return plan;
  for (const move of project.pause.moved) {
    const task = source.tasks.find((row) => row.id === move.taskId);
    if (
      !task ||
      task.archived ||
      isActivityDone(task) ||
      task.projectId !== project.id ||
      task.recurrence ||
      task.plannedDate ||
      !!task.someday !== (move.to === 'someday')
    )
      continue;
    if (move.day >= today) plan.back.push({ task, day: move.day });
    else plan.undated.push(task);
  }
  plan.routines = (project.pause.routines ?? []).filter((id) =>
    source.routines.some((row) => row.id === id && row.status === 'paused'),
  );
  return plan;
}

export async function resumeProject(id: number, requestId: string) {
  checkRequest(requestId);
  return progressTransaction(async () => {
    const prior = await repeated(requestId, 'project-resume', id);
    if (prior) return counts(prior);
    const project = await openProject(id);
    if (project.status !== 'pausado')
      throw new Error('Este projeto não está pausado.');
    const source = await readSource();
    const plan = resumePlan(project, source, dateKey());
    const change: Change = { tasks: [], routines: [] };
    const started = (task: Task) =>
      (source.occurrences.find((row) => row.id === occurrenceId(task, ''))
        ?.value ?? 0) > 0;
    for (const { task, day } of [
      ...plan.back,
      ...plan.undated.map((task) => ({ task, day: null })),
    ]) {
      // Já está sem dia, ou ganhou progresso durante a pausa: nada a devolver.
      if ((!day && !task.someday) || started(task)) continue;
      const key = `${requestId}:${task.id}`;
      await setTaskDay(task.id!, day ? { day } : 'inbox', key);
      change.tasks.push(key);
    }
    for (const routine of plan.routines)
      if (await routineTo(routine, 'active')) change.routines.push(routine);
    await db.projects.update(id, {
      status: 'em_andamento',
      pause: null,
      updatedAt: new Date(),
      revision: (project.revision ?? 0) + 1,
    });
    await record(requestId, 'project-resume', project, change);
    return counts(change);
  });
}

/**
 * Desfaz uma pausa ou uma retomada inteira, pelo `requestId` dela. Se algo
 * mudou depois, recusa e nada muda.
 */
export async function undoProjectChange(requestId: string) {
  await progressTransaction(async () => {
    const undoId = `undo:${requestId}`;
    if (await db.productivityAudit.get(undoId)) return;
    const entry = await db.productivityAudit.get(requestId);
    if (!entry || !['project-pause', 'project-resume'].includes(entry.action))
      throw new Error('Não há mudança para desfazer.');
    const before = entry.before as HeroProject;
    const change = entry.after as Change;
    const project = await openProject(before.id!);
    const paused = entry.action === 'project-pause';
    if (paused !== (project.status === 'pausado') || !isOpenProject(project))
      throw new Error('O projeto mudou depois. Nada foi desfeito.');
    for (const key of change.tasks) await undoReplan(key);
    for (const routine of change.routines)
      await routineTo(routine, paused ? 'active' : 'paused');
    await db.projects.update(project.id!, {
      status: before.status,
      pause: before.pause ?? null,
      updatedAt: before.updatedAt ?? project.updatedAt,
      revision: (project.revision ?? 0) + 1,
    });
    await db.productivityAudit.add({
      id: undoId,
      entityId: entry.entityId,
      action: 'project-undo',
      recordedAt: new Date().toISOString(),
      before: { undone: requestId },
      after: null,
    });
  });
}

/** Texto livre do encerramento: vazio some, longo demais é recusado. */
export function outcomeText(value: string | null | undefined) {
  const text = value?.trim() ?? '';
  if (text.length > OUTCOME_LIMIT)
    throw new Error('Use até 2.000 caracteres em cada campo.');
  return text;
}
export async function archiveForClosure(taskId: number, requestId: string) {
  const preview = await previewTaskRemoval(taskId);
  await removeTask(taskId, preview.token, requestId, 'archive');
}

/**
 * "Deixar de lado": o projeto sai dos abertos sem fingir que terminou. As
 * pendentes são arquivadas com a marca que permite voltar; nenhuma é concluída,
 * nenhum bônus é concedido e o que já foi ganho fica como está.
 * O estado gravado é `arquivado`: as versões anteriores o conhecem.
 */
export async function dropProject(
  id: number,
  input: {
    requestId: string;
    reason?: string;
    /** Rotinas (`routine:{id}`) ou repetições (`task:{id}`) a encerrar junto. */
    close?: string[];
  },
) {
  checkRequest(input.requestId);
  const reason = outcomeText(input.reason);
  await progressTransaction(async () => {
    if (await repeated(input.requestId, 'project-drop', id)) return;
    const project = await openProject(id);
    if (!isOpen(project))
      throw new Error('Só um projeto aberto pode ser deixado de lado.');
    const tasks = await db.tasks.where('projectId').equals(id).toArray();
    const links = closureLinks(tasks, await db.routines.toArray());
    const close = input.close ?? [];
    if (close.some((key) => !links.some((link) => link.key === key)))
      throw new Error(
        'As rotinas do projeto mudaram. Reabra a confirmação para revisar.',
      );
    const mark = closureMark(id, project.rewardRevision);
    const change: Change = { tasks: [], routines: [] };
    for (const task of finiteActivities(tasks)) {
      if (isActivityDone(task)) continue;
      const key = `${input.requestId}:${task.id}`;
      await archiveForClosure(task.id!, key);
      await db.tasks.update(task.id!, { archivedByClosure: mark });
      change.tasks.push(key);
    }
    for (const link of links) {
      if (!close.includes(link.key)) continue;
      if (!link.routineId)
        await archiveForClosure(
          link.taskId!,
          `${input.requestId}:${link.taskId}`,
        );
      else if (await routineTo(link.routineId, 'paused'))
        change.routines.push(link.routineId);
    }
    const now = new Date();
    await db.projects.update(id, {
      status: 'arquivado',
      outcome: {
        ...project.outcome,
        kind: 'dropped',
        at: now.toISOString(),
        reason,
      },
      pause: null,
      updatedAt: now,
      revision: (project.revision ?? 0) + 1,
    });
    await record(input.requestId, 'project-drop', project, change);
  });
}

/** Volta a um projeto deixado de lado, com as pendentes que ele arquivou. */
export async function restoreDroppedProject(id: number, requestId: string) {
  checkRequest(requestId);
  await progressTransaction(async () => {
    if (await repeated(requestId, 'project-restore', id)) return;
    const project = await openProject(id);
    if (!isDropped(project))
      throw new Error('Este projeto não foi deixado de lado.');
    const mark = closureMark(id, project.rewardRevision);
    const change: Change = { tasks: [], routines: [] };
    for (const task of await db.tasks.where('projectId').equals(id).toArray()) {
      if (!task.archived || task.archivedByClosure !== mark) continue;
      const key = `${requestId}:${task.id}`;
      await restoreArchivedTask(task.id!, key);
      change.tasks.push(key);
    }
    await db.projects.update(id, {
      status: 'em_andamento',
      updatedAt: new Date(),
      revision: (project.revision ?? 0) + 1,
    });
    await record(requestId, 'project-restore', project, change);
  });
}

/** Escreve o resultado e o aprendizado de um projeto já encerrado. */
export async function saveProjectOutcome(
  id: number,
  input: { result?: string; learned?: string; reason?: string },
  expectedRevision: number,
) {
  const text = {
    result: outcomeText(input.result),
    learned: outcomeText(input.learned),
    reason: outcomeText(input.reason),
  };
  await db.transaction('rw', db.projects, async () => {
    const project = await openProject(id);
    if ((project.revision ?? 0) !== expectedRevision)
      throw new Error('O projeto mudou em outra aba. Reabra para comparar.');
    const dropped = isDropped(project);
    if (!dropped && project.status !== 'concluido')
      throw new Error('Encerre o projeto antes de registrar o resultado.');
    await db.projects.update(id, {
      outcome: {
        ...project.outcome,
        kind: dropped ? 'dropped' : 'result',
        at: project.outcome?.at ?? new Date().toISOString(),
        ...(dropped
          ? { reason: text.reason }
          : { result: text.result, learned: text.learned }),
      },
      revision: (project.revision ?? 0) + 1,
    });
  });
}

export type Waiting = { for: string; until?: string | null };
/**
 * "Esperando por…": a atividade não depende da pessoa agora. Sai da próxima
 * ação e fica com o dia que tinha; a data é só para conferir.
 */
export async function setWaiting(taskId: number, waiting: Waiting | null) {
  const reason = waiting?.for.trim() ?? '';
  if (waiting && (!reason || reason.length > 160))
    throw new Error('Diga o que você espera, em até 160 caracteres.');
  const until = calendarDate(waiting?.until ?? null) ?? null;
  return db.transaction('rw', db.tasks, async () => {
    const task = await db.tasks.get(taskId);
    if (!task || task.archived)
      throw new Error('Esta missão não está mais disponível.');
    if (waiting && isActivityDone(task))
      throw new Error('Esta missão já foi concluída.');
    if (waiting && !finiteActivities([task]).length)
      throw new Error('Rotinas e repetições têm dias próprios e não esperam.');
    await db.tasks.update(taskId, {
      waiting: waiting ? { for: reason, until } : null,
    });
    return task.waiting ?? null;
  });
}
