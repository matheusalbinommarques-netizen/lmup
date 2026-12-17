import type { ActivityEvent, Task } from './db';
import type {
  ExecutionRecord,
  Occurrence,
  PlanVersion,
  SavedMissionSession,
} from './productivityTypes';
import { missedPolicyAt } from './operationalPlanning';
import { isOpenSession } from './sessionLifecycle';

/**
 * Voltar depois de uma ausência (Fase 5, lote 5A). Leitura pura: diz há
 * quantos dias não há registro e o que ficou aberto de antes. Nada é movido,
 * e ausência de registro não é tratada como falha.
 */
export const AWAY_DAYS = 7;

export type Away = {
  /** Último dia com algum registro; identifica esta ausência. */
  since: string;
  days: number;
};

const localDay = (value: unknown) => {
  if (typeof value !== 'string' && !(value instanceof Date)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? null
    : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

/**
 * Sete dias ou mais entre o último registro e hoje. O que a pessoa faz hoje
 * não encerra a conta (ela pode estar arrumando), salvo concluir ou registrar
 * algo: aí já recomeçou.
 */
export function awayFrom(
  data: {
    tasks: Task[];
    events: ActivityEvent[];
    executionRecords: ExecutionRecord[];
  },
  today: string,
): Away | null {
  const acted = [
    ...data.events
      .filter(
        (event) => ['task', 'review'].includes(event.kind) && !event.reversedAt,
      )
      .map((event) => event.date),
    ...data.executionRecords.map((record) => record.localDate),
  ];
  if (acted.includes(today)) return null;
  const since = [
    ...acted,
    ...data.tasks.flatMap((task) => [
      localDay(task.createdAt),
      localDay(task.updatedAt),
    ]),
  ]
    .filter((day): day is string => !!day && day < today)
    .sort()
    .at(-1);
  if (!since) return null;
  const days = Math.round((Date.parse(today) - Date.parse(since)) / 86_400_000);
  return days >= AWAY_DAYS ? { since, days } : null;
}

export type Leftover = { row: Occurrence; task: Task; since: string };

/**
 * O que ficou de dias passados e pode ser arrumado em lote:
 * - `tasks`: avulsas com dia, sem progresso;
 * - `dates`: datas de repetições que ficam pendentes até resolver.
 * Com progresso, de rotina ou numa sessão aberta, fica no plano do dia.
 */
export function leftovers(
  planned: Occurrence[],
  data: {
    tasks: Task[];
    versions?: PlanVersion[];
    sessions: SavedMissionSession[];
  },
  today: string,
): { tasks: Leftover[]; dates: Leftover[] } {
  const byId = new Map(data.tasks.map((task) => [task.id, task]));
  const inSession = new Set(
    data.sessions.filter(isOpenSession).flatMap((row) => row.occurrenceIds),
  );
  const open = planned.flatMap((row): Leftover[] => {
    const task = byId.get(row.taskId);
    if (
      !task ||
      row.value > 0 ||
      row.status === 'completed' ||
      task.reviewEnabled ||
      task.routineId ||
      ['active', 'paused'].includes(task.executionState ?? '') ||
      inSession.has(row.id)
    )
      return [];
    const since = task.recurrence ? row.originDate : task.plannedDate;
    return since && since < today ? [{ row, task, since }] : [];
  });
  const oldest = (a: Leftover, b: Leftover) => a.since.localeCompare(b.since);
  return {
    tasks: open.filter(({ task }) => !task.recurrence).sort(oldest),
    dates: open
      .filter(
        ({ task, row }) =>
          !!task.recurrence &&
          missedPolicyAt(task, row.originDate, data.versions) === 'keep',
      )
      .sort(oldest),
  };
}
