import { db, type MissedPolicy, type Task, type TaskRecurrence } from './db';
import { effortDefinition, type Effort } from './effort';
import { reopenProjectForWork } from './projectLifecycle';
import { isContinuousContribution } from './projectRules';
import { dateKey } from './rewardService';
import { calendarDate } from './calendar';
import {
  isWeekdayKind,
  validateMissedPolicy,
  validateRecurrence,
} from './recurrence';
import type { Planning } from './productivityTypes';
import { validatePlanning } from './productivityRules';
import { currentOccurrences, savePlanVersion } from './occurrenceService';
import { missedPolicyAt } from './operationalPlanning';
import { isTaskIconKey } from '$lib/content/visualAssets';
export type TaskDefinitionInput = Planning & {
  iconKey?: string | null;
  title: string;
  requestId: string;
  steps?: string[];
  description?: string;
  projectId?: number | null;
  projectStageId?: string | null;
  areaId?: number;
  planToday?: boolean;
  plannedDate?: string | null;
  /** "Algum dia"; vale só sem dia e sem recorrência. Ausente mantém o atual. */
  someday?: boolean;
  recurrence?: TaskRecurrence | null;
  /** O que fazer com a ocorrência não feita. Ausente mantém a regra atual. */
  missedPolicy?: MissedPolicy | null;
  pinned?: boolean;
  heroName?: string;
  effort?: Effort;
  editId?: number;
  expectedRevision?: number;
};
export async function saveTaskDefinition(
  input: TaskDefinitionInput,
): Promise<number> {
  const title = input.title.trim();
  if (input.iconKey != null && !isTaskIconKey(input.iconKey))
    throw new Error('Escolha um ícone da biblioteca disponível.');
  if (!title || title.length > 160)
    throw new Error('Escreva um título de até 160 caracteres.');
  if (!input.requestId || input.requestId.length > 100)
    throw new Error('Reabra o formulário para tentar novamente.');
  const steps = (input.steps ?? []).map((step) => step.trim()).filter(Boolean);
  if (steps.length > 100 || steps.some((step) => step.length > 500))
    throw new Error('Use até 100 passos, com até 500 caracteres cada.');
  if ((input.description?.length ?? 0) > 10000)
    throw new Error('A descrição precisa ter até 10 mil caracteres.');
  return db.transaction('rw', db.tables, async () => {
    const current = input.editId ? await db.tasks.get(input.editId) : undefined;
    if (input.editId && (!current || current.archived))
      throw new Error('Esta missão não está mais disponível.');
    if (
      current &&
      (current.definitionRevision ?? 0) !== (input.expectedRevision ?? 0)
    )
      throw new Error(
        'A missão mudou em outra aba. Reabra a edição para comparar suas alterações.',
      );
    if (!current) {
      const deleted = (await db.profile.get(1))?.personalTaskDeletions ?? [];
      if (deleted.some((entry) => entry.key === `creation:${input.requestId}`))
        throw new Error(
          'Esta missão foi excluída definitivamente. Inicie um novo cadastro.',
        );
      const prior = await db.tasks
        .filter((task) => task.creationKey === input.requestId)
        .first();
      if (prior?.id) return prior.id;
    }
    const versions = current
      ? await db.planVersions.where('taskId').equals(current.id!).toArray()
      : [];
    const recurrence =
      input.recurrence === undefined
        ? current?.recurrence
        : validateRecurrence(input.recurrence);
    const missedPolicy = validateMissedPolicy(
      input.missedPolicy === undefined
        ? current?.missedPolicy
        : input.missedPolicy,
      recurrence,
    );
    // Sem repetição, as pendentes de outras datas não teriam onde aparecer.
    if (current?.recurrence && !recurrence && !current.routineId) {
      const open = (await currentOccurrences(dateKey(), current.id)).filter(
        (row) =>
          row.originDate < dateKey() &&
          !['completed', 'discarded', 'excused'].includes(row.status) &&
          missedPolicyAt(current, row.originDate, versions) === 'keep',
      );
      if (open.length)
        throw new Error(
          `Há ${open.length === 1 ? 'uma pendência' : `${open.length} pendências`} desta repetição. Conclua ou dispense antes, ou use “Encerrar a repetição” na página da missão.`,
        );
    }
    if (recurrence && current?.reviewEnabled)
      throw new Error(
        'Desative a revisão espaçada antes de configurar uma rotina.',
      );
    const plannedDate =
      input.plannedDate === undefined
        ? (current?.plannedDate ?? (input.planToday ? dateKey() : null))
        : calendarDate(input.plannedDate);
    const projectId = input.projectId ?? null;
    if (
      current &&
      (current.projectId ?? null) !== projectId &&
      (await db.occurrences.where('taskId').equals(current.id!).toArray()).some(
        (row) => row.value > 0,
      )
    )
      throw new Error(
        'Desfaça ou corrija o progresso desta missão antes de mudar seu projeto, preservando a origem das recompensas.',
      );
    if (
      current?.routineId &&
      (plannedDate !== current.plannedDate ||
        JSON.stringify(recurrence) !==
          JSON.stringify(validateRecurrence(current.recurrence)))
    )
      throw new Error(
        'Os dias desta missão são controlados pela rotina. Edite a rotina para alterar a recorrência.',
      );
    const project = projectId ? await db.projects.get(projectId) : undefined;
    if (projectId && !project)
      throw new Error('O projeto não está mais disponível.');
    if (
      input.projectStageId &&
      !project?.stages?.some((stage) => stage.id === input.projectStageId)
    )
      throw new Error('A etapa mudou. Escolha uma etapa disponível.');
    if (input.areaId && !(await db.areas.get(input.areaId)))
      throw new Error('A área não está mais disponível.');
    if (current?.completed && (current.projectId ?? null) !== projectId)
      throw new Error(
        'Desfaça a conclusão antes de mover esta missão para outro projeto.',
      );
    // P6/P7: associar ou editar contribuição contínua (rotina, recorrência,
    // revisão) não reabre o projeto; atividade finita pendente reabre.
    const continuous = isContinuousContribution({
      ...current,
      recurrence,
    } as Task);
    if (
      projectId &&
      !continuous &&
      (!current?.completed || (current.projectId ?? null) !== projectId)
    )
      await reopenProjectForWork(projectId);
    if (
      current?.projectId &&
      current.projectId !== projectId &&
      !current.completed &&
      !isContinuousContribution(current)
    )
      await reopenProjectForWork(current.projectId);
    const definition = input.effort
      ? effortDefinition(input.effort)
      : current
        ? { xp: current.xp, rarity: current.rarity }
        : effortDefinition('small');
    if (input.pinned)
      await db.tasks
        .filter((task) => task.id !== current?.id && !!task.pinned)
        .modify({ pinned: false });
    const now = new Date().toISOString();
    const content: Partial<Task> = {
      ...(input.iconKey !== undefined ? { iconKey: input.iconKey } : {}),
      ...validatePlanning({ ...current, ...input }, steps),
      productivityVersion:
        current &&
        !current.productivityVersion &&
        !input.tracking &&
        // Os tipos novos só existem no registro por ocorrência.
        !missedPolicy &&
        (!recurrence || isWeekdayKind(recurrence.kind))
          ? undefined
          : 1,
      title,
      plannedDate,
      // Ter dia, rotina ou recorrência tira a missão do Algum dia.
      someday:
        !plannedDate &&
        !recurrence &&
        !current?.reviewEnabled &&
        (input.someday ?? current?.someday)
          ? true
          : undefined,
      recurrence,
      ...(missedPolicy || current?.missedPolicy ? { missedPolicy } : {}),
      ...(input.recurrence !== undefined
        ? { occurrenceOverride: null, skippedDate: null }
        : {}),
      ...(recurrence && !current?.recurrence && current
        ? {
            lastOccurrenceDate:
              (
                await db.activityEvents
                  .where('taskId')
                  .equals(current.id!)
                  .toArray()
              )
                .filter((event) => event.kind === 'task' && !event.reversedAt)
                .map((event) => event.occurrenceDate ?? event.date)
                .sort()
                .at(-1) ?? null,
          }
        : {}),
      ...(input.pinned !== undefined ? { pinned: input.pinned } : {}),
      subtasks: steps,
      description: input.description?.trim() ?? '',
      projectId,
      projectStageId: input.projectStageId ?? null,
      areaId: input.areaId ?? 0,
      xp: definition.xp,
      rarity: definition.rarity,
      effort:
        input.effort ?? current?.effort ?? (current ? undefined : 'small'),
      definitionRevision: (current?.definitionRevision ?? 0) + 1,
      updatedAt: now,
    };
    let id: number;
    if (current) {
      if (
        current.routineId &&
        (content.plannedTime ?? null) !== (current.plannedTime ?? null)
      ) {
        const routine = await db.routines.get(current.routineId);
        if (
          !routine ||
          !routine.entries.some((entry) => entry.taskId === current.id)
        )
          throw new Error(
            'O vínculo com a rotina mudou. Reabra a missão para comparar.',
          );
        const updated = {
          ...routine,
          entries: routine.entries.map((entry) =>
            entry.taskId === current.id
              ? { ...entry, time: content.plannedTime ?? null }
              : entry,
          ),
          revision: routine.revision + 1,
        };
        await db.routines.put(updated);
        await db.productivityAudit.add({
          id: crypto.randomUUID(),
          entityId: routine.id,
          action: 'routine-time-edit',
          recordedAt: now,
          before: routine,
          after: updated,
        });
      }
      if (!versions.length) await savePlanVersion(current);
      if (
        JSON.stringify(current.subtasks ?? []) !== JSON.stringify(steps) &&
        !current.productivityVersion
      )
        content.completedSubtasks = [];
      await db.tasks.update(current.id!, content);
      id = current.id!;
    } else
      id = await db.tasks.add({
        source: 'personal',
        ...content,
        title,
        xp: definition.xp,
        rarity: definition.rarity,
        completed: false,
        status: 'available',
        createdAt: now,
        creationKey: input.requestId,
        plannedDate,
      } as Task);
    await savePlanVersion((await db.tasks.get(id))!);
    if (input.heroName?.trim())
      await db.profile.update(1, { name: input.heroName.trim().slice(0, 80) });
    return id;
  });
}
