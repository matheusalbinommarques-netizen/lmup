import { db, type Task } from './db';
import type { Occurrence } from './productivityTypes';
import { dateKey, progressTransaction } from './rewardService';
import { saveTaskDefinition } from './taskDefinitionService';

/**
 * Destravar no lugar (Fase 5, lote 5A): passos menores entram antes do
 * primeiro ainda não feito. As marcas continuam nos mesmos passos; saldo,
 * recibo, dia e repetição não mudam.
 */
export const MAX_NEW_STEPS = 10;

const isOpen = (row: Occurrence) =>
  !['completed', 'discarded', 'excused'].includes(row.status);

/** Marcas que valem para o dia: as de uma repetição são só daquela data. */
const marksOf = (task: Task, day: string) =>
  task.recurrence && task.occurrenceSession !== day
    ? []
    : (task.completedSubtasks ?? []);

export type NextStep = { label: string; done: number; total: number };

/** Primeiro passo não feito da linha do dia e quantos já foram. */
export function nextStep(
  task: Task,
  row: Pick<Occurrence, 'originDate' | 'steps' | 'checkedSteps'>,
  today: string,
): NextStep | null {
  const past = !!task.recurrence && row.originDate !== today;
  const steps = (past ? row.steps : task.subtasks) ?? [];
  const marks = past ? (row.checkedSteps ?? []) : marksOf(task, row.originDate);
  const index = steps.findIndex((_, i) => !marks.includes(i));
  return index < 0
    ? null
    : {
        label: steps[index],
        done: steps.filter((_, i) => marks.includes(i)).length,
        total: steps.length,
      };
}

/** O que `undoSplit` precisa para voltar atrás. */
export type SplitUndo = {
  taskId: number;
  at: number;
  before: string[];
  after: string[];
  updatedAt: Task['updatedAt'];
};

/** Grava a nova lista e leva cada marca para o índice novo do mesmo passo. */
async function replaceSteps(
  task: Task,
  steps: string[],
  move: (index: number) => number,
) {
  const rows = (
    await db.occurrences.where('taskId').equals(task.id!).toArray()
  ).filter(
    (row) => isOpen(row) && (!task.recurrence || row.originDate >= dateKey()),
  );
  if (task.tracking?.method === 'steps' && rows.some((row) => row.value > 0))
    throw new Error(
      'Esta missão já tem progresso registrado por passos. Para mudar os passos, edite a missão.',
    );
  // Cadastro antigo que volta a não ter passos: o método não pode pedi-los.
  if (!task.productivityVersion && !steps.length)
    await db.tasks.update(task.id!, { tracking: undefined });
  await saveTaskDefinition({
    editId: task.id,
    expectedRevision: task.definitionRevision ?? 0,
    requestId: crypto.randomUUID(),
    title: task.title,
    steps,
    description: task.description ?? '',
    effort: task.effort,
    areaId: task.areaId,
    projectId: task.projectId ?? null,
    projectStageId: task.projectStageId ?? null,
    // Só organiza: quem conclui direto continua concluindo direto.
    ...(task.productivityVersion && !task.tracking
      ? { tracking: { method: 'direct' } }
      : {}),
  });
  await db.tasks.update(task.id!, {
    completedSubtasks: (task.completedSubtasks ?? []).map(move),
  });
  for (const before of rows) {
    const row = await db.occurrences.get(before.id);
    if (!row || !isOpen(row)) continue;
    await db.occurrences.put({
      ...row,
      steps: [...steps],
      checkedSteps: (before.checkedSteps ?? []).map(move),
      revision: row.revision + 1,
    });
  }
}

export async function splitTask(
  taskId: number,
  added: string[],
): Promise<SplitUndo> {
  const fresh = added.map((step) => step.trim()).filter(Boolean);
  if (!fresh.length) throw new Error('Escreva pelo menos um passo.');
  if (fresh.length > MAX_NEW_STEPS)
    throw new Error(`Acrescente até ${MAX_NEW_STEPS} passos por vez.`);
  return progressTransaction(async () => {
    const task = await db.tasks.get(taskId);
    if (!task || task.archived)
      throw new Error('Esta missão não está mais disponível.');
    if (task.reviewEnabled)
      throw new Error('Missões de revisão não se dividem em passos por aqui.');
    if (task.completed && !task.recurrence)
      throw new Error('Esta missão já foi concluída.');
    const before = [...(task.subtasks ?? [])];
    const marks = marksOf(task, dateKey());
    const first = before.findIndex((_, index) => !marks.includes(index));
    const at = first < 0 ? before.length : first;
    const after = [...before.slice(0, at), ...fresh, ...before.slice(at)];
    await replaceSteps(task, after, (index) =>
      index >= at ? index + fresh.length : index,
    );
    return { taskId, at, before, after, updatedAt: task.updatedAt };
  });
}

/** Volta à lista anterior, se os passos não mudaram nem foram marcados depois. */
export async function undoSplit(undo: SplitUndo): Promise<void> {
  await progressTransaction(async () => {
    const task = await db.tasks.get(undo.taskId);
    const { at } = undo;
    const size = undo.after.length - undo.before.length;
    if (
      !task ||
      task.archived ||
      (task.completed && !task.recurrence) ||
      JSON.stringify(task.subtasks ?? []) !== JSON.stringify(undo.after) ||
      marksOf(task, dateKey()).some((index) => index >= at && index < at + size)
    )
      throw new Error(
        'Os passos mudaram depois. Nada foi desfeito; edite a missão.',
      );
    await replaceSteps(task, undo.before, (index) =>
      index >= at + size ? index - size : index,
    );
    // Desfazer não tira o selo de parada.
    await db.tasks.update(undo.taskId, { updatedAt: undo.updatedAt });
  });
}
