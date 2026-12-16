import { reconcileSupplyBoxes } from './supplyBoxes';
import {
  cycleDate,
  hasMissedPolicy,
  isSuperseded,
  keptOrigins,
  missedPolicyAt,
} from './operationalPlanning';
import { db, type ActivityEvent, type Task } from './db';
import { isOpenSession, settleCompletedSessions } from './sessionLifecycle';
import { addCalendarDays, calendarDate } from './calendar';
import {
  calculateReward,
  dateKey,
  grantReward,
  progressTransaction,
  ordinaryReward,
} from './rewardService';
import { buildHeroModifiersFromOwned } from './gearService';
import { getActiveCompanionBuffs } from './companionService';
import { ensureProfile } from './profileService';
import {
  isFrequencyGoal,
  isWeekdayKind,
  occursOn,
  scheduledOn,
} from './recurrence';
import {
  executionContext,
  validStartedAt,
  occurrenceDue,
  progressTarget,
  validatePlanning,
  validateTime,
} from './productivityRules';
import {
  ZERO_RESOURCES,
  type Occurrence,
  type PlanVersion,
  type Planning,
  type Resources,
} from './productivityTypes';
import { completeProjectIfReady } from './taskService';
import { reopenProjectForWork } from './projectLifecycle';
import { isContinuousContribution } from './projectRules';
import { refreshAchievementReceipts } from './productivityAchievements';
import { EFFORTS } from './effort';
import { undoneIds } from './undone';

export function occurrenceId(task: Task, origin: string) {
  return task.recurrence
    ? `mission:${task.id}:${origin}`
    : `mission:${task.id}:once`;
}
export function makeOccurrence(
  task: Task,
  origin: string,
  reconstructed = false,
): Occurrence {
  if (!calendarDate(origin)) throw new Error('Escolha uma data de origem.');
  const steps = [...(task.subtasks ?? [])];
  return {
    ...validatePlanning(task, steps),
    id: occurrenceId(task, origin),
    taskId: task.id!,
    originDate: origin,
    plannedDate: origin,
    originalTime: task.plannedTime ?? null,
    title: task.title,
    areaId: task.areaId ?? 0,
    projectId: task.projectId,
    routineId: task.routineId ?? undefined,
    baseXp: task.xp,
    definitionRevision: task.definitionRevision ?? 0,
    steps,
    checkedSteps: [],
    value: 0,
    actualMinutes: 0,
    due: { ...ZERO_RESOURCES },
    status: 'planned',
    revision: 0,
    legacyCompletionOnly: !task.productivityVersion && steps.length > 0,
    reconstructed,
    createdAt: new Date().toISOString(),
  };
}
export async function savePlanVersion(task: Task, effectiveFrom = dateKey()) {
  const previous = await db.planVersions
    .where('taskId')
    .equals(task.id!)
    .toArray();
  await db.planVersions.add({
    sequence: Math.max(0, ...previous.map((row) => row.sequence ?? 0)) + 1,
    id: crypto.randomUUID(),
    taskId: task.id!,
    effectiveFrom,
    recordedAt: new Date().toISOString(),
    definition: structuredClone(task) as unknown as Record<string, unknown>,
  });
  const audit = await db.productivityAudit.toArray();
  const undone = undoneIds(audit);
  // Session membership freezes even pending activities, without another execution store.
  const frozen = new Set(
    (await db.savedMissionSessions.toArray()).flatMap((session) =>
      isOpenSession(session) ? session.occurrenceIds : [],
    ),
  );
  for (const row of await db.occurrences
    .where('taskId')
    .equals(task.id!)
    .toArray()) {
    if (
      frozen.has(row.id) ||
      row.value > 0 ||
      row.modifiers ||
      row.originDate < dateKey() ||
      row.status === 'excused' ||
      (row.status === 'discarded' && row.discardReason !== 'definition')
    )
      continue;
    const overridden = audit.some(
      (entry) =>
        entry.entityId === row.id &&
        entry.action === 'reschedule' &&
        !undone.has(entry.id),
    );
    const planning = validatePlanning(task, task.subtasks ?? []);
    const updated: Occurrence = {
      ...row,
      ...planning,
      title: task.title,
      baseXp: task.xp,
      definitionRevision: task.definitionRevision ?? 0,
      areaId: task.areaId ?? 0,
      projectId: task.projectId,
      routineId: task.routineId ?? undefined,
      steps: [...(task.subtasks ?? [])],
      checkedSteps: [],
      revision: row.revision + 1,
      planningSuspended: !!task.planningPaused,
      plannedDate: overridden
        ? row.plannedDate
        : task.recurrence
          ? row.originDate
          : (task.plannedDate ?? dateKey()),
      plannedTime: overridden ? row.plannedTime : task.plannedTime,
      status:
        row.id !== occurrenceId(task, row.originDate) ||
        (task.recurrence &&
          !occursOn(task, row.originDate) &&
          !task.planningPaused)
          ? 'discarded'
          : row.status === 'discarded'
            ? 'planned'
            : row.status,
      discardReason:
        row.id !== occurrenceId(task, row.originDate) ||
        (task.recurrence &&
          !occursOn(task, row.originDate) &&
          !task.planningPaused)
          ? 'definition'
          : undefined,
    };
    await db.occurrences.put(updated);
    await db.productivityAudit.add({
      id: crypto.randomUUID(),
      entityId: row.id,
      action: 'definition-update',
      recordedAt: new Date().toISOString(),
      before: row,
      after: updated,
    });
  }
}
/**
 * {@link makeOccurrence} para as projeções de leitura: um cadastro com
 * planejamento inválido (dado corrompido ou legado) fica fora da projeção em
 * vez de derrubar todas as telas (PRD-090). Nada é reparado; o cadastro segue
 * listado por {@link invalidPlanningTasks} para o usuário corrigir.
 */
function projectedOccurrence(task: Task, origin: string): Occurrence | null {
  try {
    return makeOccurrence(task, origin);
  } catch {
    return null;
  }
}
/** Missões ativas cujo planejamento salvo não passa nas regras atuais. */
export function invalidPlanningTasks(
  tasks: Task[],
): { id: number; title: string; reason: string }[] {
  return tasks
    .filter((task) => !task.archived && task.id !== undefined)
    .flatMap((task) => {
      try {
        validatePlanning(task, task.subtasks ?? []);
        return [];
      } catch (cause) {
        return [
          {
            id: task.id!,
            title: task.title,
            reason:
              cause instanceof Error ? cause.message : 'Planejamento inválido.',
          },
        ];
      }
    });
}
/** Tables the planning projections read; pass them in to avoid re-reading. */
export type PlanningData = {
  tasks: Task[];
  versions: PlanVersion[];
  occurrences: Occurrence[];
  events: ActivityEvent[];
};
/**
 * Reads the planning tables once. With `taskId`, only that mission's rows are
 * read through the existing indexes; the projections below then return exactly
 * that mission's subset of the full result.
 */
export async function readPlanningData(taskId?: number): Promise<PlanningData> {
  if (taskId === undefined)
    return {
      tasks: await db.tasks.toArray(),
      versions: await db.planVersions.toArray(),
      occurrences: await db.occurrences.toArray(),
      events: await db.activityEvents.toArray(),
    };
  const task = await db.tasks.get(taskId);
  return {
    tasks: task ? [task] : [],
    versions: await db.planVersions.where('taskId').equals(taskId).toArray(),
    occurrences: await db.occurrences.where('taskId').equals(taskId).toArray(),
    events: await db.activityEvents.where('taskId').equals(taskId).toArray(),
  };
}
export async function plannedOccurrences(
  from: string,
  to: string,
  taskId?: number,
): Promise<Occurrence[]> {
  if (!calendarDate(from) || !calendarDate(to) || from > to)
    throw new Error('Período inválido.');
  return db.transaction('r', db.tables, async () =>
    projectPlannedOccurrences(await readPlanningData(taskId), from, to),
  );
}
/** Pure projection of {@link plannedOccurrences} over tables already read. */
export function projectPlannedOccurrences(
  data: PlanningData,
  from: string,
  to: string,
): Occurrence[] {
  if (!calendarDate(from) || !calendarDate(to) || from > to)
    throw new Error('Período inválido.');
  const { tasks, versions, occurrences: stored, events } = data;
  const result = new Map(
    stored
      .filter(
        (row) =>
          !row.planningSuspended &&
          !row.removedFromDays?.includes(row.plannedDate) &&
          row.plannedDate >= from &&
          row.plannedDate <= to,
      )
      .map((row) => [row.id, row]),
  );
  const storedIds = new Set(stored.map((row) => row.id));
  for (const current of tasks.filter((task) => !task.reviewEnabled)) {
    const plans = versions
      .filter((row) => row.taskId === current.id)
      .sort(
        (a, b) =>
          a.effectiveFrom.localeCompare(b.effectiveFrom) ||
          (a.sequence ?? 0) - (b.sequence ?? 0),
      );
    for (let day = from; day <= to; day = addCalendarDays(day, 1)) {
      const version = plans.filter((row) => row.effectiveFrom <= day).at(-1);
      // No inference of historical schedules before the first recorded version.
      if (!version && day < dateKey()) continue;
      const task = (version?.definition ?? current) as unknown as Task;
      if (
        task.archived ||
        task.planningPaused ||
        (!task.recurrence && task.completed)
      )
        continue;
      if (!(
        scheduledOn(task, day) ||
        (!task.recurrence && !task.plannedDate && day === dateKey())
      ))
        continue;
      const id = occurrenceId(task, day);
      if (storedIds.has(id)) continue;
      if (
        events.some(
          (event) =>
            event.taskId === task.id &&
            event.kind === 'task' &&
            !event.reversedAt &&
            !event.occurrenceId &&
            (task.recurrence
              ? (event.occurrenceDate ?? event.date) === day
              : true),
        )
      )
        continue;
      const projected = projectedOccurrence(task, day);
      if (projected) result.set(id, projected);
    }
  }
  return [...result.values()]
    .filter(
      (row) =>
        tasks.find((task) => task.id === row.taskId)?.skippedDate !==
        row.plannedDate,
    )
    .sort(
      (a, b) =>
        a.plannedDate.localeCompare(b.plannedDate) ||
        (a.plannedTime ?? '99:99').localeCompare(b.plannedTime ?? '99:99') ||
        a.id.localeCompare(b.id),
    );
}
const unresolved = (row: Occurrence) =>
  !['completed', 'discarded', 'excused'].includes(row.status) &&
  !row.skipped &&
  !row.supersededBy &&
  !row.planningSuspended;
/**
 * One operational execution per mission, plus what its missed-occurrence rule
 * keeps open; historical rows keep their original dates. The current cycle
 * always comes first.
 */
export async function currentOccurrences(
  day = dateKey(),
  taskId?: number,
): Promise<Occurrence[]> {
  return db.transaction('r', db.tables, async () =>
    projectCurrentOccurrences(await readPlanningData(taskId), day),
  );
}
/** Pure projection of {@link currentOccurrences} over tables already read. */
export function projectCurrentOccurrences(
  data: PlanningData,
  day = dateKey(),
): Occurrence[] {
  const { tasks, versions, occurrences: rows, events } = data;
  const result: Occurrence[] = [];
  for (const task of tasks) {
    if (task.archived || task.planningPaused || task.reviewEnabled) continue;
    const cycle = task.recurrence
      ? cycleDate(task, day, versions)
      : (task.plannedDate ?? day);
    const origins = new Set(cycle && cycle <= day ? [cycle] : []);
    if (task.recurrence && hasMissedPolicy(task, versions)) {
      const own = rows.filter(
        (row) => row.taskId === task.id && row.originDate <= day,
      );
      const kept = new Set(keptOrigins(task, day, versions));
      for (const row of own) {
        const policy = missedPolicyAt(task, row.originDate, versions);
        if (policy === 'keep') {
          // Resolvida sai da lista; a concluída fica até o fim do dia.
          if (unresolved(row) || row.completedLocalDate === day)
            kept.add(row.originDate);
          else kept.delete(row.originDate);
        } else if (
          // Só vale no próprio dia, mas a pessoa a levou para hoje.
          policy === 'expire' &&
          row.originDate < day &&
          row.plannedDate === day &&
          (unresolved(row) || row.completedLocalDate === day)
        )
          origins.add(row.originDate);
      }
      for (const origin of [...kept].sort()) origins.add(origin);
    }
    for (const origin of origins) {
      const id = occurrenceId(task, origin);
      let row = rows.find((row) => row.id === id);
      if (!row) {
        const plan = versions
          .filter(
            (plan) => plan.taskId === task.id && plan.effectiveFrom <= origin,
          )
          .sort(
            (a, b) =>
              a.effectiveFrom.localeCompare(b.effectiveFrom) ||
              a.sequence - b.sequence,
          )
          .at(-1);
        const projected = projectedOccurrence(
          (task.recurrence
            ? (plan?.definition ?? task)
            : task) as unknown as Task,
          origin,
        );
        if (!projected) continue;
        row = projected;
        const event = events.find(
          (event) =>
            event.taskId === task.id &&
            !event.occurrenceId &&
            !event.reversedAt &&
            ['task', 'review'].includes(event.kind) &&
            (!task.recurrence ||
              (event.occurrenceDate ?? event.date) === origin),
        );
        const done =
          !!event ||
          (task.completed &&
            (!task.recurrence || task.lastOccurrenceDate === origin));
        if (done)
          row = {
            ...row,
            status: 'completed',
            value: progressTarget(row),
            completedLocalDate:
              event?.date ??
              (task.completedAt
                ? dateKey(new Date(task.completedAt))
                : undefined),
            completionEventId: event?.id,
          };
        // Conclusão legada de uma pendente antiga: já resolvida.
        if (done && origin !== cycle && row.completedLocalDate !== day)
          continue;
      }
      // Aberta por semanas ou meses: corrigir o nome vale também para ela.
      if (
        task.recurrence &&
        unresolved(row) &&
        (!isWeekdayKind(task.recurrence.kind) ||
          missedPolicyAt(task, origin, versions) === 'keep')
      )
        row = { ...row, title: task.title };
      if (!isSuperseded(row, task, day, versions)) result.push(row);
    }
  }
  return result;
}

export async function ensureOccurrence(
  taskId: number,
  origin = dateKey(),
  reconstructed = false,
) {
  return progressTransaction(async () => {
    const task = await db.tasks.get(taskId);
    if (!task)
      throw new Error('Esta missão não está disponível para ocorrência.');
    // A projeção deixa de fora um cadastro inválido; aqui o motivo aparece.
    validatePlanning(task, task.subtasks ?? []);
    const existing =
      (await db.occurrences.get(occurrenceId(task, origin))) ??
      (await db.occurrences
        .where('taskId')
        .equals(taskId)
        .filter((row) => row.originDate === origin)
        .first());
    if (existing) return existing;
    if (task.archived || task.reviewEnabled)
      throw new Error('Esta missão não está disponível para ocorrência.');
    const legacyReward = (
      await db.activityEvents.where('taskId').equals(taskId).toArray()
    ).some(
      (event) =>
        ['task', 'review'].includes(event.kind) &&
        !event.reversedAt &&
        !event.occurrenceId &&
        (!task.recurrence || (event.occurrenceDate ?? event.date) === origin),
    );
    if (
      legacyReward ||
      (!task.recurrence && task.completed && !task.completionEventId) ||
      (!!task.recurrence &&
        task.lastOccurrenceDate === origin &&
        !task.completionEventId)
    )
      throw new Error(
        'Esta atividade já possui conclusão legada. O registro anterior foi preservado sem nova recompensa.',
      );
    const planned = [
      ...(await plannedOccurrences(origin, origin, taskId)),
      ...(await currentOccurrences(dateKey(), taskId)),
    ].find((row) => row.taskId === taskId && row.originDate === origin);
    if (!planned && !reconstructed)
      throw new Error(
        'Não há planejamento confiável nesta data. Use reconstrução explícita para atividade antiga.',
      );
    if (origin > dateKey() && reconstructed)
      throw new Error('Reconstrução é somente para atividades passadas.');
    const row = planned ?? makeOccurrence(task, origin, true);
    await db.occurrences.add(row);
    return row;
  });
}
export type ProgressInput = {
  sessionId?: string;
  requestId: string;
  occurrenceId: string;
  expectedRevision: number;
  value: number;
  executedAt: string;
  minutes?: number | null;
  /** Real start from the optional timer; stored only on the record. */
  startedAt?: string;
  checkedSteps?: number[];
  correction?: boolean;
  expectedDue?: Resources;
  expectedProjectDebt?: Resources;
  configuration?: Planning & { steps?: string[]; baseXp?: number };
};
function requestKey(value: string) {
  if (!/^[\w:-]{1,120}$/.test(value))
    throw new Error('Identificador da operação inválido. Reabra a ação.');
  return value;
}
async function completedParticipation(taskId: number, excluding?: string) {
  if (
    (await db.occurrences.where('taskId').equals(taskId).toArray()).some(
      (row) => row.id !== excluding && row.status === 'completed',
    )
  )
    return true;
  if (
    (await db.activityEvents.where('taskId').equals(taskId).toArray()).some(
      (event) =>
        ['task', 'review'].includes(event.kind) &&
        !event.occurrenceId &&
        !event.reversedAt,
    )
  )
    return true;
  const task = await db.tasks.get(taskId);
  return !!task?.completed && !task.completionEventId;
}
export async function previewProgress(input: ProgressInput) {
  return db.transaction('r', db.tables, async () => {
    const current = await db.occurrences.get(input.occurrenceId);
    if (!current) throw new Error('Reabra a ocorrência.');
    if (current.revision !== input.expectedRevision)
      throw new Error(
        'A ocorrência mudou em outra aba. Seu rascunho foi preservado; reabra para comparar.',
      );
    const definition = await db.tasks.get(current.taskId);
    if (
      definition &&
      isSuperseded(
        current,
        definition,
        dateKey(),
        await db.planVersions.toArray(),
      ) &&
      (!input.correction || input.value > current.value)
    )
      throw new Error(
        'Esta execução foi substituída. Abra a missão vigente; o histórico foi preservado.',
      );
    const candidate = { ...current };
    if (input.configuration) {
      if (!input.correction)
        throw new Error('Altere a configuração pela ação de correção.');
      const steps = input.configuration.steps ?? current.steps;
      const baseXp = input.configuration.baseXp ?? current.baseXp;
      if (!Number.isSafeInteger(baseXp) || baseXp <= 0)
        throw new Error('XP-base inválido.');
      if (
        baseXp !== current.baseXp &&
        !EFFORTS.some((effort) => effort.xp === baseXp)
      )
        throw new Error('Escolha um dos níveis de dificuldade disponíveis.');
      Object.assign(candidate, validatePlanning(input.configuration, steps), {
        steps,
        baseXp,
        legacyCompletionOnly: false,
      });
    }
    if (!candidate.modifiers && input.value > 0) {
      const profile = await db.profile.get(1);
      if (!profile) throw new Error('Perfil indisponível.');
      candidate.modifiers = calculateReward(
        candidate.baseXp,
        profile,
        await buildHeroModifiersFromOwned(),
        await getActiveCompanionBuffs(),
      ).modifiers;
    }
    const due = occurrenceDue(candidate, input.value);
    if (
      definition &&
      isSuperseded(
        current,
        definition,
        dateKey(),
        await db.planVersions.toArray(),
      ) &&
      ['xp', 'gold', 'food'].some(
        (key) =>
          due[key as keyof Resources] > current.due[key as keyof Resources],
      )
    )
      throw new Error(
        'Uma execução substituída não pode conceder novas recompensas.',
      );
    const delta = {
      xp: due.xp - current.due.xp,
      gold: due.gold - current.due.gold,
      food: due.food - current.due.food,
    };
    const project = current.projectId
      ? await db.projects.get(current.projectId)
      : undefined;
    let projectDebt = { ...ZERO_RESOURCES };
    // Contribuição contínua nunca estorna o bônus do projeto (P6).
    if (
      project?.rewardGranted &&
      definition &&
      !isContinuousContribution(definition) &&
      input.value < progressTarget(candidate) &&
      !(await completedParticipation(current.taskId, current.id))
    ) {
      if (!project.rewardEventId)
        throw new Error(
          'O bônus legado deste projeto não permite correção exata. Seus dados foram preservados.',
        );
      const event = await db.activityEvents.get(project.rewardEventId);
      if (event && !event.reversedAt) projectDebt = ordinaryReward(event);
    }
    return {
      candidate,
      due,
      delta,
      projectDebt,
      debt: {
        xp: Math.max(0, -delta.xp),
        gold: Math.max(0, -delta.gold),
        food: Math.max(0, -delta.food),
      },
    };
  });
}
/** Progress plus box reconciliation, in one transaction (wave D). */
export async function recordProgress(
  input: ProgressInput,
): Promise<ActivityEvent | null> {
  return progressTransaction(async () => {
    const event = await applyProgress(input);
    // Only a correction can lower recorded XP.
    if (input.correction) await reconcileSupplyBoxes('correção de execução');
    return event;
  });
}
async function applyProgress(
  input: ProgressInput,
): Promise<ActivityEvent | null> {
  requestKey(input.requestId);
  return progressTransaction(async () => {
    const prior = await db.executionRecords.get(input.requestId);
    if (prior) {
      if (
        prior.occurrenceId !== input.occurrenceId ||
        prior.after !== input.value
      )
        throw new Error('Este identificador já foi usado para outro registro.');
      return (
        (await db.activityEvents.get(`progress:${input.requestId}`)) ?? null
      );
    }
    const current = await db.occurrences.get(input.occurrenceId);
    if (!current || current.revision !== input.expectedRevision)
      throw new Error('A ocorrência mudou em outra aba. Reabra para comparar.');
    if (input.sessionId) {
      const session = await db.savedMissionSessions.get(input.sessionId);
      if (
        !session ||
        session.status !== 'active' ||
        !session.occurrenceIds.includes(current.id)
      )
        throw new Error('A sessão mudou. Reabra antes de registrar progresso.');
    }
    const definition = await db.tasks.get(current.taskId);
    if (!definition || (definition.archived && !input.correction))
      throw new Error('Esta missão não está disponível.');
    if (current.plannedDate > dateKey() && !input.correction)
      throw new Error('Esta missão está planejada para uma data futura.');
    if (current.skipped && !input.correction)
      throw new Error('Desfaça o pulo antes de registrar progresso.');
    if (['discarded', 'excused'].includes(current.status))
      throw new Error('Restaure esta ocorrência antes de registrar progresso.');
    if (input.value < current.value && !input.correction)
      throw new Error('Use a ação de correção para reduzir progresso.');
    const context = executionContext(input.executedAt);
    const minutes = input.minutes ?? null;
    if (
      minutes !== null &&
      (!Number.isFinite(minutes) ||
        minutes < 0 ||
        !Number.isSafeInteger(Math.round(minutes * 1000)))
    )
      throw new Error('Tempo realizado inválido.');
    if (
      input.startedAt !== undefined &&
      !validStartedAt(input.startedAt, context.executedAt)
    )
      throw new Error('Início real inválido.');
    const { candidate, due, delta, debt, projectDebt } =
      await previewProgress(input);
    if (
      (input.expectedDue &&
        JSON.stringify(input.expectedDue) !== JSON.stringify(due)) ||
      (input.expectedProjectDebt &&
        JSON.stringify(input.expectedProjectDebt) !==
          JSON.stringify(projectDebt))
    )
      throw new Error(
        'O impacto econômico mudou desde a prévia. Revise os valores novamente.',
      );
    const checked = input.checkedSteps ?? current.checkedSteps;
    if (
      candidate.tracking?.method === 'steps' &&
      (checked.length !== input.value ||
        new Set(checked).size !== checked.length ||
        checked.some(
          (index) =>
            !Number.isInteger(index) ||
            index < 0 ||
            index >= candidate.steps.length,
        ))
    )
      throw new Error('As etapas não correspondem ao progresso.');
    const now = new Date().toISOString();
    let event: ActivityEvent | null = null;
    const profile = await ensureProfile();
    if (Object.values(debt).some((n) => n > 0)) {
      const rewardDebt = { ...(profile.rewardDebt ?? ZERO_RESOURCES) };
      for (const key of ['xp', 'gold', 'food'] as const) {
        rewardDebt[key] += debt[key];
        if (!Number.isSafeInteger(rewardDebt[key]))
          throw new Error('Débito fora do limite seguro.');
      }
      await db.profile.update(1, { rewardDebt });
      event = {
        id: `debt:${input.requestId}`,
        kind: 'adjustment',
        sequence:
          ((await db.activityEvents.orderBy('sequence').last())?.sequence ??
            0) + 1,
        occurredAt: now,
        date: dateKey(),
        taskId: current.taskId,
        projectId: current.projectId ?? undefined,
        occurrenceId: current.id,
        baseXp: 0,
        reward: { ...ZERO_RESOURCES },
        debtAdded: debt,
        modifiers: candidate.modifiers!,
        awardedStages: [],
        ecoClaimedBefore: profile.ecoGoldClaimedUpToStage ?? 1,
        protectionDays: 0,
      };
      await db.activityEvents.add(event);
      await db.xpLogs.add({
        date: event.date,
        amount: 0,
        eventId: event.id,
        kind: 'adjustment',
        goldDelta: 0,
        foodDelta: 0,
        createdAt: now,
      });
    }
    const completed = input.value >= progressTarget(candidate);
    const gross: Resources = {
      xp: Math.max(0, delta.xp),
      gold: Math.max(0, delta.gold),
      food: Math.max(0, delta.food),
    };
    if (
      Object.values(gross).some((n) => n > 0) ||
      (completed && current.status !== 'completed')
    ) {
      const result = await grantReward({
        id: `progress:${input.requestId}`,
        kind: 'task',
        baseXp: candidate.baseXp,
        taskId: current.taskId,
        areaId: candidate.areaId,
        projectId: candidate.projectId ?? undefined,
        fixedReward: gross,
        fixedModifiers: candidate.modifiers,
        occurrenceId: current.id,
        countsCompletion: completed && current.status !== 'completed',
        executedAt: context.executedAt,
      });
      event = result.event;
      event.occurrenceDate = current.originDate;
      event.taskTitle = candidate.title;
      event.areaId = candidate.areaId;
      event.areaName = (await db.areas.get(candidate.areaId))?.nome ?? 'Geral';
      await db.activityEvents.put(event);
    }
    const priorMinutes =
      current.actualMinutes ??
      (current.tracking?.method === 'time' ? current.value : 0);
    const actualMinutes =
      candidate.tracking?.method === 'time'
        ? input.value
        : minutes === null
          ? priorMinutes
          : input.correction
            ? minutes
            : Math.round((priorMinutes + minutes) * 1000) / 1000;
    if (
      !Number.isFinite(actualMinutes) ||
      actualMinutes < 0 ||
      !Number.isSafeInteger(Math.round(actualMinutes * 1000))
    )
      throw new Error('Tempo total fora do limite seguro.');
    const updated: Occurrence = {
      ...candidate,
      value: input.value,
      actualMinutes,
      checkedSteps: checked,
      due,
      status: completed ? 'completed' : input.value > 0 ? 'partial' : 'planned',
      revision: current.revision + 1,
      recovered:
        (completed && current.status === 'completed' && !input.correction
          ? (current.completedLocalDate ?? context.localDate)
          : context.localDate) > current.originDate,
      completedAt: completed
        ? current.status === 'completed' && !input.correction
          ? current.completedAt
          : context.executedAt
        : undefined,
      completedLocalDate: completed
        ? current.status === 'completed' && !input.correction
          ? current.completedLocalDate
          : context.localDate
        : undefined,
      completionEventId: completed
        ? current.status === 'completed' && !input.correction
          ? current.completionEventId
          : (event?.id ?? current.completionEventId)
        : undefined,
    };
    await db.occurrences.put(updated);
    await db.executionRecords.add({
      source: input.sessionId ? 'session' : 'individual',
      ...(input.sessionId ? { sessionId: input.sessionId } : {}),
      id: input.requestId,
      occurrenceId: current.id,
      before: current.value,
      after: input.value,
      minutes: actualMinutes - priorMinutes,
      ...(input.startedAt !== undefined
        ? { startedAt: new Date(input.startedAt).toISOString() }
        : {}),
      method: candidate.tracking?.method ?? 'direct',
      ...context,
      recordedAt: now,
      correction: !!input.correction,
      revision: updated.revision,
    });
    await db.productivityAudit.add({
      id: `progress:${input.requestId}`,
      entityId: current.id,
      action: input.correction ? 'correction' : 'progress',
      recordedAt: now,
      before: input.configuration
        ? current
        : {
            value: current.value,
            due: current.due,
            status: current.status,
            revision: current.revision,
            actualMinutes: priorMinutes,
            checkedSteps: current.checkedSteps,
          },
      after: input.configuration
        ? updated
        : {
            value: updated.value,
            due: updated.due,
            status: updated.status,
            revision: updated.revision,
            actualMinutes,
            checkedSteps: updated.checkedSteps,
          },
    });
    const remainsCompleted = await completedParticipation(current.taskId);
    if (!definition.reviewEnabled) {
      const completeRows = (
        await db.occurrences.where('taskId').equals(current.taskId).toArray()
      )
        .filter((row) => row.status === 'completed')
        .sort((a, b) => a.originDate.localeCompare(b.originDate));
      const legacy = (
        await db.activityEvents.where('taskId').equals(current.taskId).toArray()
      )
        .filter(
          (row) => row.kind === 'task' && !row.occurrenceId && !row.reversedAt,
        )
        .sort((a, b) =>
          (a.occurrenceDate ?? a.date).localeCompare(
            b.occurrenceDate ?? b.date,
          ),
        );
      const latest = completeRows.at(-1),
        previous = legacy.at(-1);
      const preferLegacy =
        previous &&
        (!latest ||
          (previous.occurrenceDate ?? previous.date) > latest.originDate);
      await db.tasks.update(current.taskId, {
        completed: remainsCompleted,
        status: remainsCompleted ? 'completed' : 'available',
        executionState: completed ? 'idle' : 'paused',
        completionEventId: preferLegacy
          ? previous.id
          : (latest?.completionEventId ??
            (remainsCompleted ? definition.completionEventId : null)),
        completedAt: preferLegacy
          ? previous.occurredAt
          : (latest?.completedAt ??
            (remainsCompleted ? definition.completedAt : null)),
        lastOccurrenceDate: preferLegacy
          ? (previous.occurrenceDate ?? previous.date)
          : (latest?.originDate ??
            (remainsCompleted ? definition.lastOccurrenceDate : null)),
      });
    }
    if (candidate.projectId) {
      if (!remainsCompleted) {
        const project = await db.projects.get(candidate.projectId);
        // P6/P7: só desfazer uma atividade finita reabre e estorna.
        if (project?.rewardGranted && !isContinuousContribution(definition)) {
          await reopenProjectForWork(candidate.projectId);
        }
      } else await completeProjectIfReady(candidate.projectId);
    }
    await refreshAchievementReceipts();
    await settleCompletedSessions(current.id);
    return event;
  });
}
export async function changeOccurrence(
  id: string,
  expectedRevision: number,
  patch: {
    plannedDate?: string;
    plannedTime?: string | null;
    status?: Occurrence['status'];
  },
  requestId: string,
) {
  requestKey(requestId);
  return progressTransaction(async () => {
    if (await db.productivityAudit.get(requestId)) return;
    const current = await db.occurrences.get(id);
    if (!current || current.revision !== expectedRevision)
      throw new Error('A ocorrência mudou. Reabra para comparar.');
    if (current.status === 'completed' && patch.status)
      throw new Error('Use a correção para alterar uma conclusão.');
    if (patch.plannedDate && !calendarDate(patch.plannedDate))
      throw new Error('Data inválida.');
    if (
      patch.plannedDate &&
      patch.plannedDate !== current.plannedDate &&
      isFrequencyGoal(await db.tasks.get(current.taskId))
    )
      throw new Error('O dia de uma meta muda na Semana.');
    if (patch.plannedTime !== undefined) validateTime(patch.plannedTime);
    if (
      patch.status &&
      !['planned', 'active', 'paused', 'discarded'].includes(patch.status)
    )
      throw new Error('Estado inválido.');
    if (patch.status === 'discarded' && current.value > 0)
      throw new Error(
        'O progresso não pode ser descartado. Pause a atividade.',
      );
    const updated = {
      ...current,
      ...patch,
      discardReason:
        patch.status === 'discarded'
          ? ('user' as const)
          : current.discardReason,
      revision: current.revision + 1,
    };
    await db.occurrences.put(updated);
    await db.productivityAudit.add({
      id: requestId,
      entityId: id,
      action:
        patch.plannedDate || patch.plannedTime !== undefined
          ? 'reschedule'
          : 'state',
      recordedAt: new Date().toISOString(),
      before: current,
      after: updated,
    });
  });
}
