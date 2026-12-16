import { addCalendarDays, calendarDate } from './calendar';
import { db, type Task, type TaskRecurrence } from './db';
import {
  currentOccurrences,
  ensureOccurrence,
  makeOccurrence,
  occurrenceId,
  savePlanVersion,
} from './occurrenceService';
import type { Occurrence, ProductivityAudit } from './productivityTypes';
import { isFrequencyGoal, occursOn, recurrenceEnded } from './recurrence';
import { dateKey, progressTransaction } from './rewardService';
import { isOpenSession } from './sessionLifecycle';

/**
 * Ações sobre repetições (Fase 3, lote C). Uma ocorrência é dispensada sem
 * mexer na regra; encerrar ou retomar muda a regra de hoje em diante. Nenhuma
 * delas toca em progresso, recibos ou saldos. Todas gravam o estado anterior
 * sob o próprio `requestId`, que serve para repetir sem efeito e para desfazer
 * (`undoReplan`).
 */

const CLOSED = ['completed', 'discarded', 'excused'];
const checkRequest = (id: string) => {
  if (!/^[\w:-]{1,110}$/.test(id))
    throw new Error('Reabra a ação para continuar.');
};
const CHANGED =
  'Esta atividade mudou depois. Nada foi desfeito; ajuste pela missão.';

const inSession = async (id: string) =>
  (await db.savedMissionSessions
    .filter(
      (session) => isOpenSession(session) && session.occurrenceIds.includes(id),
    )
    .count()) > 0;

async function record(
  id: string,
  entityId: string,
  action: string,
  before: unknown,
  after: unknown,
) {
  await db.productivityAudit.add({
    id,
    entityId,
    action,
    recordedAt: new Date().toISOString(),
    before,
    after,
  });
}

async function recurringTask(taskId: number): Promise<Task> {
  const task = await db.tasks.get(taskId);
  if (!task || task.archived)
    throw new Error('Esta missão não está mais disponível.');
  if (!task.recurrence) throw new Error('Esta missão não se repete.');
  if (task.routineId)
    throw new Error('Os dias desta missão são controlados pela rotina.');
  return task;
}

/** O que uma repetição tem em aberto, da mais antiga para a mais nova. */
export const openRows = (rows: Occurrence[], task: Task) =>
  isFrequencyGoal(task)
    ? []
    : rows
        .filter(
          (row) =>
            row.taskId === task.id &&
            !CLOSED.includes(row.status) &&
            !row.skipped &&
            !row.supersededBy,
        )
        .sort((a, b) => a.originDate.localeCompare(b.originDate));

/** Dá uma ocorrência por resolvida sem tê-la feito. A repetição não muda. */
export async function dismissOccurrence(
  row: Pick<Occurrence, 'id' | 'taskId' | 'originDate'>,
  requestId: string,
  reason = '',
): Promise<void> {
  checkRequest(requestId);
  await progressTransaction(async () => {
    if (await db.productivityAudit.get(requestId)) return;
    await recurringTask(row.taskId);
    const current =
      (await db.occurrences.get(row.id)) ??
      (await ensureOccurrence(row.taskId, row.originDate));
    if (CLOSED.includes(current.status))
      throw new Error('Esta ocorrência já foi resolvida.');
    if (current.value > 0)
      throw new Error(
        'Esta ocorrência já tem progresso. Conclua ou corrija o registro.',
      );
    if (await inSession(current.id))
      throw new Error(
        'Esta missão está numa sessão iniciada. Termine a sessão antes de dispensar.',
      );
    const after: Occurrence = {
      ...current,
      status: 'discarded',
      discardReason: 'user',
      revision: current.revision + 1,
    };
    await db.occurrences.put(after);
    await record(requestId, current.id, 'occurrence-dismiss', current, {
      ...after,
      ...(reason.trim() ? { reason: reason.trim().slice(0, 500) } : {}),
    });
  });
}

export async function undoDismiss(entry: ProductivityAudit) {
  const before = entry.before as Occurrence;
  const current = await db.occurrences.get(before.id);
  if (current?.status !== 'discarded' || current.discardReason !== 'user')
    throw new Error(CHANGED);
  const back: Occurrence = {
    ...current,
    status: before.status,
    revision: current.revision + 1,
  };
  if (before.discardReason) back.discardReason = before.discardReason;
  else delete back.discardReason;
  await db.occurrences.put(back);
}

async function setRule(
  task: Task,
  recurrence: TaskRecurrence,
  occurrenceOverride: string | null,
) {
  if (!(await db.planVersions.where('taskId').equals(task.id!).count()))
    await savePlanVersion(task);
  await db.tasks.update(task.id!, {
    recurrence,
    occurrenceOverride,
    definitionRevision: (task.definitionRevision ?? 0) + 1,
    updatedAt: new Date().toISOString(),
  });
  await savePlanVersion((await db.tasks.get(task.id!))!);
}

type EndState = {
  taskId: number;
  recurrence: TaskRecurrence;
  occurrenceOverride: string | null;
  dismissed?: string[];
};

/**
 * Para de repetir de hoje em diante. O que já passou não muda. O que está em
 * aberto só sai com `dismiss`; com progresso, continua aberto de todo modo.
 * Devolve quantas ficaram abertas.
 */
export async function endRecurrence(
  taskId: number,
  pending: 'keep' | 'dismiss',
  requestId: string,
): Promise<number> {
  checkRequest(requestId);
  return progressTransaction(async () => {
    const prior = await db.productivityAudit.get(requestId);
    if (prior) return (prior.after as { open?: number }).open ?? 0;
    const task = await recurringTask(taskId);
    const today = dateKey();
    if (recurrenceEnded(task.recurrence, addCalendarDays(today, 1)))
      throw new Error('Esta repetição já foi encerrada.');
    const rows = await currentOccurrences(today, taskId);
    const open = openRows(rows, task);
    const leaving =
      pending === 'dismiss' ? open.filter((row) => row.value === 0) : [];
    const dismissed: string[] = [];
    for (const row of leaving) {
      const id = `${requestId}:${dismissed.length}`;
      await dismissOccurrence(row, id);
      dismissed.push(id);
    }
    const stays = open.filter((row) => !leaving.includes(row));
    // Hoje ainda vale quando a ocorrência de hoje foi feita ou fica aberta.
    const includesToday =
      stays.some((row) => row.originDate === today) ||
      rows.some(
        (row) => row.originDate === today && row.status === 'completed',
      );
    const recurrence = {
      ...task.recurrence!,
      endDate: includesToday ? today : addCalendarDays(today, -1),
    };
    await setRule(task, recurrence, null);
    const before: EndState = {
      taskId,
      recurrence: task.recurrence!,
      occurrenceOverride: task.occurrenceOverride ?? null,
    };
    await record(requestId, `task:${taskId}`, 'recurrence-end', before, {
      taskId,
      recurrence,
      occurrenceOverride: null,
      dismissed,
      open: stays.length,
    });
    return stays.length;
  });
}

/** Volta a repetir de hoje em diante; o intervalo parado não gera pendência. */
export async function resumeRecurrence(
  taskId: number,
  requestId: string,
): Promise<void> {
  checkRequest(requestId);
  await progressTransaction(async () => {
    if (await db.productivityAudit.get(requestId)) return;
    const task = await recurringTask(taskId);
    if (!task.recurrence!.endDate) return;
    const recurrence = { ...task.recurrence! };
    delete recurrence.endDate;
    await setRule(task, recurrence, task.occurrenceOverride ?? null);
    await record(
      requestId,
      `task:${taskId}`,
      'recurrence-resume',
      { taskId, recurrence: task.recurrence },
      { taskId, recurrence },
    );
  });
}

export async function undoEnd(entry: ProductivityAudit) {
  const before = entry.before as EndState;
  const after = entry.after as EndState;
  const task = await db.tasks.get(before.taskId);
  if (
    !task ||
    task.archived ||
    JSON.stringify(task.recurrence) !== JSON.stringify(after.recurrence)
  )
    throw new Error(CHANGED);
  for (const id of after.dismissed ?? []) {
    const dismissal = await db.productivityAudit.get(id);
    if (dismissal) await undoDismiss(dismissal);
  }
  await setRule(task, before.recurrence, before.occurrenceOverride);
}

// --- Meta de X dias por semana: a ocorrência do dia nasce ao planejar. ---

async function goalTask(taskId: number): Promise<Task> {
  const task = await recurringTask(taskId);
  if (!isFrequencyGoal(task))
    throw new Error('Esta missão não é uma meta por semana.');
  return task;
}

const touched = (row: Occurrence) =>
  row.value > 0 || CLOSED.includes(row.status);

/** Grava a ocorrência da meta em `day`. Null quando ela já estava lá. */
async function placeGoal(
  task: Task,
  day: string,
): Promise<{ before: Occurrence | null; after: Occurrence } | null> {
  if (calendarDate(day) !== day || day < dateKey())
    throw new Error('Escolha hoje ou um dia futuro.');
  if (task.planningPaused || !occursOn({ ...task, skippedDate: null }, day))
    throw new Error('A meta não vale nesse dia.');
  const before = (await db.occurrences.get(occurrenceId(task, day))) ?? null;
  if (before?.status === 'completed')
    throw new Error('Você já fez esta missão nesse dia.');
  const out = (row: Occurrence) =>
    row.removedFromDays?.includes(day) ||
    ['discarded', 'excused'].includes(row.status);
  if (before && !out(before) && task.skippedDate !== day) return null;
  if (task.skippedDate === day)
    await db.tasks.update(task.id!, { skippedDate: null });
  const after: Occurrence = before
    ? {
        ...before,
        status: out(before) && before.value === 0 ? 'planned' : before.status,
        removedFromDays: before.removedFromDays?.filter((item) => item !== day),
        revision: before.revision + 1,
      }
    : makeOccurrence(task, day);
  if (before) delete after.discardReason;
  await db.occurrences.put(after);
  return { before, after };
}

/** Marca um dia da meta. Um dia já marcado não duplica (devolve false). */
export async function planGoalDay(
  taskId: number,
  day: string,
  requestId: string,
): Promise<boolean> {
  checkRequest(requestId);
  return progressTransaction(async () => {
    if (await db.productivityAudit.get(requestId)) return true;
    const placed = await placeGoal(await goalTask(taskId), day);
    if (!placed) return false;
    await record(
      requestId,
      placed.after.id,
      'goal-plan',
      { removed: null, placed: placed.before },
      { placed: placed.after },
    );
    return true;
  });
}

/**
 * Tira a meta de um dia ou, com `target`, troca o dia marcado. Só vale para
 * um dia sem progresso: o que foi feito fica no dia em que foi feito.
 */
export async function moveGoalDay(
  row: Pick<Occurrence, 'id' | 'taskId' | 'originDate'>,
  target: string | null,
  requestId: string,
): Promise<boolean> {
  checkRequest(requestId);
  return progressTransaction(async () => {
    if (await db.productivityAudit.get(requestId)) return true;
    const task = await goalTask(row.taskId);
    if (target === row.originDate) return false;
    const current = (await db.occurrences.get(row.id)) ?? null;
    if (current && touched(current))
      throw new Error(
        'Esse dia da meta já tem progresso. Planeje outro dia na Semana.',
      );
    if (current && (await inSession(current.id)))
      throw new Error(
        'Esta missão está numa sessão iniciada. Termine a sessão antes de mudar o dia.',
      );
    const placed = target ? await placeGoal(task, target) : null;
    if (target && !placed)
      throw new Error('A meta já está planejada para esse dia.');
    if (current) await db.occurrences.delete(current.id);
    // "Fazer hoje" marca o dia na própria missão.
    if (task.occurrenceOverride === row.originDate)
      await db.tasks.update(task.id!, { occurrenceOverride: null });
    await record(
      requestId,
      row.id,
      target ? 'goal-move' : 'goal-unplan',
      { removed: current, placed: placed?.before ?? null },
      { placed: placed?.after ?? null },
    );
    return true;
  });
}

export async function undoGoalPlan(entry: ProductivityAudit) {
  const before = entry.before as {
    removed: Occurrence | null;
    placed: Occurrence | null;
  };
  const { placed } = entry.after as { placed: Occurrence | null };
  if (placed) {
    const current = await db.occurrences.get(placed.id);
    if (!current || touched(current) || (await inSession(current.id)))
      throw new Error(CHANGED);
    if (before.placed)
      await db.occurrences.put({
        ...before.placed,
        revision: current.revision + 1,
      });
    else await db.occurrences.delete(current.id);
  }
  if (before.removed) {
    if (await db.occurrences.get(before.removed.id)) throw new Error(CHANGED);
    await db.occurrences.put({
      ...before.removed,
      revision: before.removed.revision + 1,
    });
  }
}
