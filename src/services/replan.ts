import { db, type Task } from './db';
import type { Occurrence } from './productivityTypes';
import { progressTransaction } from './rewardService';
import {
  ensureOccurrence,
  makeOccurrence,
  occurrenceId,
  savePlanVersion,
} from './occurrenceService';
import { isOpenSession } from './sessionLifecycle';
import { dateKey } from './rewardService';
import { moveToDay } from './week';
import { UNDO_ACTION } from './undone';
import { undoDismiss, undoEnd, undoGoalPlan } from './recurrenceActions';

/**
 * Replanejamento (Fase 3, lote A). Mudar de dia é `moveToDay`; tirar do plano
 * é `setTaskDay` ou `skipOnDay`. Cada ação grava o estado anterior sob o
 * próprio `requestId`, e `undoReplan` devolve exatamente esse estado.
 */

/** Remarca pela missão, para telas que não têm a linha do dia. */
export async function replanTask(
  taskId: number,
  day: string,
  requestId: string,
): Promise<boolean> {
  const task = await db.tasks.get(taskId);
  if (!task) throw new Error('Esta missão não está mais disponível.');
  const origin = task.plannedDate ?? dateKey();
  const row =
    (await db.occurrences.get(occurrenceId(task, origin))) ??
    makeOccurrence(task, origin);
  return moveToDay(row, day, requestId);
}

/**
 * Tira uma repetição só deste dia. A ocorrência fica guardada e as próximas
 * seguem a regra; no próprio dia, ela aparece em "Fora de hoje".
 */
export async function skipOnDay(
  row: Pick<
    Occurrence,
    'id' | 'taskId' | 'originDate' | 'plannedDate' | 'reconstructed'
  >,
  day: string,
  requestId: string,
): Promise<void> {
  if (!/^[\w:-]{1,120}$/.test(requestId))
    throw new Error('Reabra a ação para continuar.');
  if (day < dateKey()) throw new Error('Escolha hoje ou um dia futuro.');
  await progressTransaction(async () => {
    if (await db.productivityAudit.get(requestId)) return;
    const task = await db.tasks.get(row.taskId);
    if (!task || task.archived)
      throw new Error('Esta missão não está mais disponível.');
    if (!task.recurrence && !task.routineId)
      throw new Error('Só repetições podem ser puladas num dia.');
    const current =
      (await db.occurrences.get(row.id)) ??
      (await ensureOccurrence(row.taskId, row.originDate, row.reconstructed));
    if (['completed', 'discarded', 'excused'].includes(current.status))
      throw new Error('Esta ocorrência não pode mais ser alterada.');
    if (current.removedFromDays?.includes(day)) return;
    const after = {
      ...current,
      removedFromDays: [...(current.removedFromDays ?? []), day],
      revision: current.revision + 1,
    };
    await db.occurrences.put(after);
    await db.productivityAudit.add({
      id: requestId,
      entityId: current.id,
      action: 'day-skip',
      recordedAt: new Date().toISOString(),
      before: current,
      after,
    });
  });
}

const CHANGED =
  'Esta atividade mudou depois. Nada foi desfeito; ajuste o dia pelo plano.';

type TaskDayState = {
  plannedDate: string | null;
  someday: boolean;
  skippedDate?: string | null;
  updatedAt?: Task['updatedAt'] | null;
  occurrence?: Occurrence | null;
};

async function undoTaskDay(
  entityId: string,
  before: TaskDayState,
  after: TaskDayState,
) {
  const id = Number(entityId.replace('task:', ''));
  const task = await db.tasks.get(id);
  if (
    !task ||
    task.archived ||
    task.completed ||
    task.recurrence ||
    (task.plannedDate ?? null) !== (after.plannedDate ?? null) ||
    !!task.someday !== !!after.someday
  )
    throw new Error(CHANGED);
  const row = await db.occurrences.get(occurrenceId(task, ''));
  if (row && (row.value > 0 || row.status === 'completed'))
    throw new Error(CHANGED);
  await db.tasks.update(id, {
    plannedDate: before.plannedDate,
    someday: before.someday ? true : undefined,
    skippedDate: before.skippedDate ?? null,
    definitionRevision: (task.definitionRevision ?? 0) + 1,
    // Volta a data da última mexida: desfazer não tira o selo de parada.
    // Null é "nunca mexida"; sem o campo, o registro é de versão anterior.
    updatedAt:
      before.updatedAt === undefined
        ? task.updatedAt
        : (before.updatedAt ?? undefined),
  });
  await savePlanVersion((await db.tasks.get(id))!);
  if (row && before.occurrence)
    await db.occurrences.put({
      ...before.occurrence,
      definitionRevision: (task.definitionRevision ?? 0) + 1,
      revision: ((await db.occurrences.get(row.id))?.revision ?? 0) + 1,
    });
}

async function undoOccurrence(before: Occurrence, after: Occurrence) {
  const current = await db.occurrences.get(before.id);
  const same = (key: 'plannedDate' | 'plannedTime' | 'value' | 'status') =>
    (current?.[key] ?? null) === (after[key] ?? null);
  if (
    !current ||
    current.supersededBy ||
    !same('plannedDate') ||
    !same('plannedTime') ||
    !same('value') ||
    !same('status')
  )
    throw new Error(CHANGED);
  if (
    before.plannedDate !== current.plannedDate &&
    (await db.savedMissionSessions
      .filter(
        (session) =>
          isOpenSession(session) && session.occurrenceIds.includes(current.id),
      )
      .count())
  )
    throw new Error(
      'Esta missão está numa sessão iniciada. Termine a sessão antes de desfazer.',
    );
  const back: Occurrence = {
    ...current,
    plannedDate: before.plannedDate,
    plannedTime: before.plannedTime,
    revision: current.revision + 1,
  };
  if (before.dayOrder) back.dayOrder = before.dayOrder;
  else delete back.dayOrder;
  if (before.removedFromDays) back.removedFromDays = before.removedFromDays;
  else delete back.removedFromDays;
  await db.occurrences.put(back);
}

/**
 * Desfaz uma mudança de plano pelo `requestId` dela. Só plano: progresso,
 * recibos e saldos não são tocados. Recusa, sem mudar nada, se a atividade
 * mudou depois. Repetir não faz nada.
 */
export async function undoReplan(requestId: string): Promise<void> {
  await progressTransaction(async () => {
    const id = `undo:${requestId}`;
    if (await db.productivityAudit.get(id)) return;
    const entry = await db.productivityAudit.get(requestId);
    if (!entry) throw new Error('Não há mudança para desfazer.');
    const inner =
      (await db.productivityAudit.get(`${requestId}:inbox`)) ??
      (await db.productivityAudit.get(`${requestId}:move`));
    const target = inner ?? entry;
    if (target.action === 'set-day')
      await undoTaskDay(
        target.entityId,
        target.before as TaskDayState,
        target.after as TaskDayState,
      );
    else if (['reschedule', 'day-skip', 'today-remove'].includes(target.action))
      await undoOccurrence(
        target.before as Occurrence,
        target.after as Occurrence,
      );
    else if (target.action === 'occurrence-dismiss') await undoDismiss(target);
    else if (target.action === 'recurrence-end') await undoEnd(target);
    else if (['goal-plan', 'goal-move', 'goal-unplan'].includes(target.action))
      await undoGoalPlan(target);
    else throw new Error('Esta mudança não pode ser desfeita por aqui.');
    await db.productivityAudit.add({
      id,
      entityId: entry.entityId,
      action: UNDO_ACTION,
      recordedAt: new Date().toISOString(),
      before: { undone: inner ? [entry.id, inner.id] : [entry.id] },
      after: null,
    });
  });
}
