import { db, type Task } from './db';
import type { Occurrence, ProductivityAudit } from './productivityTypes';
import { progressTransaction } from './rewardService';
import { savePlanVersion } from './occurrenceService';
import { isOpenSession } from './sessionLifecycle';
import { setTaskDay } from './inbox';
import { dismissOccurrence } from './recurrenceActions';
import { previewTaskRemoval, removeTask } from './taskRemoval';
import { undoReplan } from './replan';
import { UNDO_ACTION } from './undone';

/**
 * Arrumar em lote o que ficou de antes (Fase 5, lote 5A). Cada item usa o
 * mesmo serviço da ação individual, com o próprio registro; o lote inteiro
 * vale ou nada vale, e `undoCatchUp` devolve todos juntos.
 */
export type CatchUpAction = 'someday' | 'inbox' | 'archive' | 'dismiss';
export type CatchUpItem = Pick<
  Occurrence,
  'id' | 'taskId' | 'originDate' | 'title'
>;

const CHANGED =
  'Uma destas atividades mudou depois. Nada foi desfeito; ajuste pelo plano.';
const childId = (requestId: string, index: number) => `${requestId}:c${index}`;

/** Só o que o próprio lote pode desfazer sem perda. */
async function archivable(id: number) {
  const task = await db.tasks.get(id);
  if (!task || task.archived || task.recurrence || task.routineId)
    throw new Error('Esta missão não pode ser arquivada por aqui.');
  const rows = await db.occurrences.where('taskId').equals(id).toArray();
  if (task.completed || rows.some((row) => row.value > 0))
    throw new Error('Esta missão já tem progresso.');
  const ids = new Set(rows.map((row) => row.id));
  const busy = await db.savedMissionSessions
    .filter(
      (session) =>
        isOpenSession(session) &&
        session.occurrenceIds.some((item) => ids.has(item)),
    )
    .count();
  if (busy)
    throw new Error(
      'Esta missão está numa sessão iniciada. Termine a sessão antes.',
    );
}

/** Aplica a mesma ação a todos. Repetir com o mesmo `requestId` não muda nada. */
export async function catchUp(
  items: CatchUpItem[],
  action: CatchUpAction,
  requestId: string,
): Promise<number> {
  if (!/^[\w:-]{1,100}$/.test(requestId))
    throw new Error('Reabra a ação para continuar.');
  if (!items.length) throw new Error('Marque pelo menos uma atividade.');
  return progressTransaction(async () => {
    if (await db.productivityAudit.get(childId(requestId, 0)))
      return items.length;
    for (const [index, item] of items.entries()) {
      const id = childId(requestId, index);
      try {
        if (action === 'dismiss') await dismissOccurrence(item, id);
        else if (action === 'archive') {
          await archivable(item.taskId);
          const { token } = await previewTaskRemoval(item.taskId);
          await removeTask(item.taskId, token, id, 'archive');
        } else await setTaskDay(item.taskId, action, id);
      } catch (cause) {
        // Sai da transação: nenhum item do lote fica mudado.
        throw new Error(
          `“${item.title}”: ${cause instanceof Error ? cause.message : 'não foi possível mudar.'} Nada foi mudado.`,
          { cause },
        );
      }
    }
    return items.length;
  });
}

/** Devolve a missão arquivada pelo lote ao dia e ao estado que tinha. */
async function undoArchive(entry: ProductivityAudit) {
  const before = (entry.before as { task: Task }).task;
  const task = await db.tasks.get(before.id!);
  if (
    !task?.archived ||
    task.definitionRevision !== (before.definitionRevision ?? 0) + 1
  )
    throw new Error(CHANGED);
  await db.tasks.update(task.id!, {
    archived: !!before.archived,
    planningPaused: before.planningPaused ?? false,
    pinned: !!before.pinned,
    definitionRevision: (task.definitionRevision ?? 0) + 1,
  });
  await savePlanVersion((await db.tasks.get(task.id!))!);
  for (const row of await db.occurrences
    .where('taskId')
    .equals(task.id!)
    .toArray())
    if (row.planningSuspended && !before.planningPaused)
      await db.occurrences.put({
        ...row,
        planningSuspended: false,
        revision: row.revision + 1,
      });
}

/** Desfaz o lote inteiro ou, se algo mudou depois, não desfaz nada. */
export async function undoCatchUp(requestId: string): Promise<void> {
  await progressTransaction(async () => {
    let index = 0;
    for (; ; index++) {
      const id = childId(requestId, index);
      const entry = await db.productivityAudit.get(id);
      if (!entry) break;
      if (entry.action !== 'task-archive') {
        await undoReplan(id);
        continue;
      }
      if (await db.productivityAudit.get(`undo:${id}`)) continue;
      await undoArchive(entry);
      await db.productivityAudit.add({
        id: `undo:${id}`,
        entityId: entry.entityId,
        action: UNDO_ACTION,
        recordedAt: new Date().toISOString(),
        before: { undone: [id] },
        after: null,
      });
    }
    if (!index) throw new Error('Não há mudança para desfazer.');
  });
}
