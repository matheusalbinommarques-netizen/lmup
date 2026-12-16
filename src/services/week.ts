import { db, type Task } from './db';
import type { ExecutionRecord, Occurrence, Routine } from './productivityTypes';
import { addCalendarDays, calendarDate } from './calendar';
import { dateKey, progressTransaction } from './rewardService';
import { orderDay } from './dayOrder';
import { changeOccurrence, ensureOccurrence } from './occurrenceService';
import { setTaskDay } from './inbox';
import { moveGoalDay } from './recurrenceActions';
import { isFrequencyGoal, isWeekdayKind } from './recurrence';
import { isOpenSession } from './sessionLifecycle';
import { cycleDate, moveBlock, MOVE_BLOCK_TEXT } from './operationalPlanning';
import {
  dayLoad,
  plannedLabel,
  plannedMinutes,
  stalledRows,
  type DayLoad,
} from './dayLoad';

// Missões › Semana (lote 5b, design P1/S1): sete dias a partir de `start`.

export type WeekItem = {
  row: Occurrence;
  done: boolean;
  /** Muda de dia e de ordem pela Semana. */
  movable: boolean;
  /** Pode voltar para a caixa de entrada ("Sem dia"). */
  toInbox: boolean;
  /** Dia marcado de uma meta semanal: pode sair do dia, a meta continua. */
  goal: boolean;
  /** Faz parte de uma repetição. */
  repeats: boolean;
};
export type WeekRoutine = {
  id: string;
  name: string;
  count: number;
  done: number;
  time: string | null;
  /** Soma das atividades, com 15 min para as sem duração. */
  minutes: number;
};
export type WeekDay = {
  date: string;
  /** Todas as linhas do dia na ordem única (rotinas incluídas). */
  rows: Occurrence[];
  /** As que entram na conta: `rows` sem as paradas. */
  counted: Occurrence[];
  /**
   * O que a Semana planeja: avulsas, dias de meta, pendentes até resolver e
   * repetições mensais ou por intervalo, que não são ruído de todo dia.
   */
  items: WeekItem[];
  routines: WeekRoutine[];
  /** Repetições por dia da semana; aparecem com "Mostrar rotinas". */
  recurring: WeekItem[];
  /** Contagens de `items`. */
  pending: number;
  done: number;
  /** A carga do dia inteiro, a mesma do Hoje e dos seletores. */
  load: DayLoad;
};

const closed = ['discarded', 'excused'];

/** Linhas que contam num dia (as mesmas que a Agenda mostrava). */
function visible(row: Occurrence, date: string, task: Task | undefined) {
  return (
    !!task &&
    !task.archived &&
    row.plannedDate === date &&
    !row.skipped &&
    !row.supersededBy &&
    !closed.includes(row.status) &&
    !row.removedFromDays?.includes(date) &&
    // Repetição levada para um dia que já tem a próxima: quando o dia chegar,
    // só a próxima aparece; a carga já conta assim.
    !(
      task.recurrence &&
      task.missedPolicy !== 'keep' &&
      row.status !== 'completed' &&
      (cycleDate(task, date) ?? row.originDate) > row.originDate
    ) &&
    // Sem dia fica na caixa (lote 5a): só entra se já tem dia ou progresso.
    (row.value > 0 ||
      row.originDate !== row.plannedDate ||
      !!task.plannedDate ||
      !!task.recurrence)
  );
}

export function weekView(input: {
  start: string;
  today: string;
  /** Ocorrências do período (`plannedOccurrences`). */
  rows: Occurrence[];
  /** O Dia de hoje como o Hoje mostra (`todayView(...).planned`). */
  todayRows: Occurrence[];
  tasks: Task[];
  routines: Routine[];
  /** Todas as ocorrências e registros: paradas e tempo registrado de hoje. */
  occurrences?: Occurrence[];
  records?: ExecutionRecord[];
  days?: number;
}): WeekDay[] {
  const byTask = new Map(input.tasks.map((task) => [task.id!, task]));
  const stalled = stalledRows(
    input.todayRows,
    input.tasks,
    input.today,
    input.occurrences ?? [],
    input.records ?? [],
  );
  const names = new Map(
    input.routines.map((routine) => [routine.id, routine.name]),
  );
  return Array.from({ length: input.days ?? 7 }, (_, index) => {
    const date = addCalendarDays(input.start, index);
    const rows =
      date === input.today
        ? input.todayRows
        : orderDay(
            input.rows.filter((row) =>
              visible(row, date, byTask.get(row.taskId)),
            ),
            date,
          );
    const items: WeekItem[] = [];
    const recurring: WeekItem[] = [];
    const routines = new Map<string, WeekRoutine>();
    for (const row of rows) {
      const task = byTask.get(row.taskId);
      const done = row.status === 'completed';
      if (row.routineId) {
        const block = routines.get(row.routineId) ?? {
          id: row.routineId,
          name: names.get(row.routineId) ?? 'Rotina',
          count: 0,
          done: 0,
          time: null,
          minutes: 0,
        };
        block.count += 1;
        block.minutes += plannedMinutes(row);
        if (done) block.done += 1;
        if (row.plannedTime && (!block.time || row.plannedTime < block.time))
          block.time = row.plannedTime;
        routines.set(row.routineId, block);
        continue;
      }
      const open = !done && date >= input.today;
      const single = !!task && !task.recurrence && !task.reviewEnabled;
      const goal = isFrequencyGoal(task);
      const listed =
        single ||
        (!!task?.recurrence &&
          (!isWeekdayKind(task.recurrence.kind) ||
            task.missedPolicy === 'keep'));
      (listed ? items : recurring).push({
        row,
        done,
        movable: open && !task?.reviewEnabled,
        toInbox: open && single && row.value === 0,
        goal: open && goal && row.value === 0,
        repeats: !!task?.recurrence,
      });
    }
    const pending = items.filter((item) => !item.done);
    return {
      date,
      rows,
      counted:
        date === input.today
          ? rows.filter((row) => !stalled.has(row.id))
          : rows,
      items,
      routines: [...routines.values()].sort((a, b) =>
        (a.time ?? '99:99').localeCompare(b.time ?? '99:99'),
      ),
      recurring,
      pending: pending.length,
      done: items.length - pending.length,
      load: dayLoad(rows, {
        tasks: input.tasks,
        date,
        stalled: date === input.today ? stalled : undefined,
        records: input.records,
      }),
    };
  });
}

/** "3h10 planejadas · 5 atividades"; "Livre" sem nada no dia. */
export function daySummary(day: WeekDay) {
  const { load } = day;
  if (!load.count) return 'Livre';
  if (load.doneCount === load.count)
    return load.count === 1 ? '1 feita' : `${load.count} feitas`;
  return `${plannedLabel(load.total)} · ${load.count} ${load.count === 1 ? 'atividade' : 'atividades'}`;
}

/** Chip do dia (design P1): "↻ 2 rotinas · 6 recorrentes". */
export function routinesLabel(day: WeekDay) {
  const parts: string[] = [];
  const n = day.routines.length,
    r = day.recurring.length;
  if (n) parts.push(n === 1 ? '1 rotina' : `${n} rotinas`);
  if (r) parts.push(r === 1 ? '1 recorrente' : `${r} recorrentes`);
  return parts.join(' · ');
}

const at = (date: string) => new Date(`${date}T12:00:00`);
const weekdayShort = (date: string) => {
  const name = at(date).toLocaleDateString('pt-BR', { weekday: 'short' });
  return name.charAt(0).toUpperCase() + name.slice(1, 3);
};

/** "Seg 16"; hoje vira "Dom 15 · hoje". */
export function dayName(date: string, today: string) {
  const name = `${weekdayShort(date)} ${at(date).getDate()}`;
  return date === today ? `${name} · hoje` : name;
}

/** "15 a 21 de novembro" ou "29 de novembro a 5 de dezembro". */
export function rangeLabel(start: string, days = 7) {
  const end = addCalendarDays(start, days - 1);
  const month = (date: string) =>
    at(date).toLocaleDateString('pt-BR', { month: 'long' });
  const year = (date: string) => at(date).getFullYear();
  const tail = (date: string) =>
    `${at(date).getDate()} de ${month(date)}${
      year(date) !== year(dateKey()) ? ` de ${year(date)}` : ''
    }`;
  if (month(start) === month(end) && year(start) === year(end))
    return `${at(start).getDate()} a ${tail(end)}`;
  return `${year(start) === year(end) ? `${at(start).getDate()} de ${month(start)}` : tail(start)} a ${tail(end)}`;
}

/**
 * Leva uma linha para outro dia (hoje ou futuro): o único caminho de remarcar
 * de Hoje, Semana, projetos e objetivos. Missão avulsa sem progresso muda o
 * próprio dia (`setTaskDay`, igual ao Sem dia); o resto (repetição, rotina ou
 * avulsa com progresso) remarca só a ocorrência, que guarda progresso e
 * recompensas; a regra da repetição não muda. Idempotente por `requestId`,
 * que também serve para desfazer (`undoReplan`). False = já estava no dia.
 */
export async function moveToDay(
  row: Pick<
    Occurrence,
    'id' | 'taskId' | 'originDate' | 'plannedDate' | 'reconstructed'
  >,
  target: string,
  requestId: string,
): Promise<boolean> {
  if (!/^[\w:-]{1,120}$/.test(requestId))
    throw new Error('Reabra a ação para continuar.');
  const day = calendarDate(target);
  if (!day || day < dateKey())
    throw new Error('Escolha hoje ou um dia futuro.');
  return progressTransaction(async () => {
    if (await db.productivityAudit.get(requestId)) return true;
    const task = await db.tasks.get(row.taskId);
    if (!task || task.archived)
      throw new Error('Esta missão não está mais disponível.');
    if (task.reviewEnabled)
      throw new Error(
        'Repetições de revisão mudam de dia pela própria missão.',
      );
    if (isFrequencyGoal(task)) return moveGoalDay(row, day, requestId);
    const stored = await db.occurrences.get(row.id);
    if (stored?.status === 'completed' || (!task.recurrence && task.completed))
      throw new Error('Missão concluída não muda de dia.');
    if (!task.recurrence && !task.routineId && !(stored && stored.value > 0)) {
      await setTaskDay(task.id!, { day }, requestId);
      return true;
    }
    if ((stored ?? row).plannedDate === day) return false;
    const sessions = await db.savedMissionSessions
      .filter(
        (session) =>
          isOpenSession(session) && session.occurrenceIds.includes(row.id),
      )
      .count();
    if (sessions)
      throw new Error(
        'Esta missão está numa sessão iniciada. Termine a sessão antes de mudar o dia.',
      );
    const block = moveBlock(
      task,
      row.originDate,
      day,
      await db.planVersions.where('taskId').equals(task.id!).toArray(),
    );
    if (block)
      throw new Error(
        block === 'before'
          ? `Esse dia fica ${MOVE_BLOCK_TEXT.before}. Escolha outro ou pule só esta vez.`
          : `Esse dia ${MOVE_BLOCK_TEXT.next}. Escolha outro ou pule só esta vez.`,
      );
    const occurrence =
      stored ??
      (await ensureOccurrence(task.id!, row.originDate, row.reconstructed));
    if (occurrence.status === 'completed')
      throw new Error('Missão concluída não muda de dia.');
    await changeOccurrence(
      occurrence.id,
      occurrence.revision,
      { plannedDate: day },
      requestId,
    );
    // Um dia de onde ela já tinha saído volta a valer quando é o escolhido.
    if (occurrence.removedFromDays?.includes(day))
      await db.occurrences.update(occurrence.id, {
        removedFromDays: occurrence.removedFromDays.filter(
          (item) => item !== day,
        ),
      });
    return true;
  });
}
