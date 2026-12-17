import type { ActivityEvent, Task } from './db';
import type { ExecutionRecord, Occurrence } from './productivityTypes';
import type { DayPlan } from './dayLoads';
import type { ProjectBoard } from './projectBoard';
import { addCalendarDays, calendarDate } from './calendar';
import { minutesLabel } from './capture';
import {
  wheelView,
  type DomainView,
  type WheelInput,
} from './lifeWheelService';

/**
 * Direção na revisão semanal (Fase 5, lote 5B). Leitura pura: o que andou em
 * cada projeto, o único sinal de área e quanto a próxima semana já ocupa.
 * Nada aqui pontua, cobra ou muda o plano.
 */

const days = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const dayOf = (value: unknown) => {
  try {
    return calendarDate(value as Date | string) ?? null;
  } catch {
    return null;
  }
};

type Done = {
  tasks: Task[];
  events: ActivityEvent[];
  occurrences: Occurrence[];
  executionRecords: ExecutionRecord[];
};

/** Conclusões que valem: não estornadas, completas e não corrigidas a zero. */
function completions({ events, occurrences }: Done) {
  const undone = new Set(
    occurrences.filter((row) => row.value === 0).map((row) => row.id),
  );
  return events.filter(
    (event) =>
      ['task', 'review'].includes(event.kind) &&
      !event.reversedAt &&
      event.executionComplete !== false &&
      !(event.occurrenceId && undone.has(event.occurrenceId)),
  );
}

// --- Projetos --------------------------------------------------------------

export type ProjectWeek = {
  id: number;
  name: string;
  /** Títulos concluídos na semana, sem repetir. */
  done: string[];
  /** Conclusões, contando cada vez de uma repetição. */
  count: number;
  /** Só o tempo medido. */
  minutes: number;
};

/** Cada projeto ativo, na ordem da pessoa, com o que andou na semana. */
export function projectsWeek(
  board: ProjectBoard,
  input: Done,
  week: string,
): ProjectWeek[] {
  const end = addCalendarDays(week, 6);
  const within = (date: string) => date >= week && date <= end;
  const events = completions(input).filter((event) => within(event.date));
  const taskOf = new Map(input.occurrences.map((row) => [row.id, row.taskId]));
  return board.active.map((row) => {
    const tasks = input.tasks.filter((task) => task.projectId === row.id);
    const title = new Map(tasks.map((task) => [task.id!, task.title]));
    const mine = events.filter(
      (event) => event.taskId !== undefined && title.has(event.taskId),
    );
    return {
      id: row.id,
      name: row.project.name,
      done: [...new Set(mine.map((event) => title.get(event.taskId!)!))],
      count: mine.length,
      minutes: Math.round(
        input.executionRecords
          .filter(
            (record) =>
              !record.correction &&
              within(record.localDate) &&
              title.has(taskOf.get(record.occurrenceId)!),
          )
          .reduce((sum, record) => sum + Math.max(0, record.minutes ?? 0), 0),
      ),
    };
  });
}

/** "2 concluídas (Ler o capítulo 3 e Resumo) · 1h10 medidas". */
export function projectWeekText(row: ProjectWeek): string {
  if (!row.count && !row.minutes) return 'Nada registrado nesta semana.';
  const shown = row.done.slice(0, 2);
  const rest = row.done.length - shown.length;
  const names =
    rest > 0 ? `${shown.join(', ')} e mais ${rest}` : shown.join(' e ');
  return [
    row.count
      ? `${row.count} ${row.count === 1 ? 'concluída' : 'concluídas'}: ${names}`
      : '',
    row.minutes ? `${minutesLabel(row.minutes)} de tempo medido` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

// --- Áreas: um sinal só ----------------------------------------------------

/** A partir de quantos dias sem registro uma área em foco aparece. */
export const SILENT_DAYS = 14;

/**
 * Há quantos dias uma área em foco, e com algo aberto, não tem registro; null
 * quando não há o que dizer. Conta da última conclusão ou execução, ou do dia
 * em que virou foco, o que for mais recente. Ausência de registro não é
 * negligência: é só um lembrete do que a própria pessoa escolheu.
 */
export function silentDays(
  domain: DomainView,
  input: WheelInput & { executionRecords: ExecutionRecord[] },
  today: string,
): number | null {
  if (!domain.focus || (!domain.pending.length && !domain.routines.length))
    return null;
  const areas = new Set(domain.areas.map((area) => area.id));
  const ids = new Set(
    input.tasks
      .filter((task) => areas.has(task.areaId ?? 0))
      .map((task) => task.id!),
  );
  const rows = new Set(
    (input.occurrences ?? [])
      .filter((row) => ids.has(row.taskId))
      .map((row) => row.id),
  );
  const last = [
    dayOf(domain.focus.since),
    ...input.events
      .filter(
        (event) =>
          ['task', 'review'].includes(event.kind) &&
          !event.reversedAt &&
          (event.areaId != null
            ? areas.has(event.areaId)
            : event.taskId !== undefined && ids.has(event.taskId)),
      )
      .map((event) => event.date),
    ...input.executionRecords
      .filter((record) => !record.correction && rows.has(record.occurrenceId))
      .map((record) => record.localDate),
  ]
    .filter((day): day is string => !!day && day <= today)
    .sort()
    .at(-1);
  const silent = last ? days(last, today) : 0;
  return silent >= SILENT_DAYS ? silent : null;
}

export type FocusSilence = { key: string; label: string; days: number };
export const silentFocus = (
  input: WheelInput & { executionRecords: ExecutionRecord[] },
  today: string,
): FocusSilence[] =>
  wheelView(input, today).flatMap((domain) => {
    const silent = silentDays(domain, input, today);
    return silent === null
      ? []
      : [{ key: domain.key, label: domain.label, days: silent }];
  });
export const silenceText = (silent: number) => `sem registro há ${silent} dias`;

// --- A próxima semana ------------------------------------------------------

export type WeekAhead = {
  from: string;
  to: string;
  /** O que ainda falta fazer do que tem dia. */
  planned: number;
  /** A parte de `planned` que cai nos dias com tempo informado. */
  plannedKnown: number;
  /** Soma dos dias informados; null quando nenhum foi. */
  available: number | null;
  unknownDays: number;
  /** Dias que passam do tempo informado. */
  over: { date: string; minutes: number }[];
  /** Quanto a soma passa do disponível, só com todos os dias informados. */
  overTotal: number;
  noDuration: number;
};

/** Dias que faltam da semana seguinte à revisada, com a conta da Semana. */
export const aheadRange = (week: string, today: string) => {
  const start = addCalendarDays(week, 7);
  const from = today > start ? today : start;
  const to = addCalendarDays(week, 13);
  return { from, to, days: days(from, to) + 1 };
};

export function weekAhead(plans: DayPlan[]): WeekAhead | null {
  if (!plans.length) return null;
  const known = plans.filter((plan) => plan.fit.available !== null);
  const planned = plans.reduce((sum, plan) => sum + plan.load.pending, 0);
  const available = known.length
    ? known.reduce((sum, plan) => sum + plan.fit.available!, 0)
    : null;
  const unknownDays = plans.length - known.length;
  return {
    from: plans[0].date,
    to: plans.at(-1)!.date,
    planned,
    plannedKnown: known.reduce((sum, plan) => sum + plan.load.pending, 0),
    available,
    unknownDays,
    over: known
      .filter((plan) => plan.load.pending > plan.fit.available!)
      .map((plan) => ({
        date: plan.date,
        minutes: plan.load.pending - plan.fit.available!,
      })),
    overTotal:
      available !== null && !unknownDays ? Math.max(0, planned - available) : 0,
    noDuration: plans.reduce((sum, plan) => sum + plan.load.noDuration, 0),
  };
}

/**
 * Uma frase só sobre focos, sem limite (D-09). O número de focos só vira aviso
 * quando a própria semana já passa do tempo que a pessoa informou.
 */
export function focusNote(count: number, ahead: WeekAhead | null): string {
  if (!count)
    return 'Foco é o que você quer acompanhar de perto. Escolha quantas áreas quiser, ou nenhuma.';
  const focos = `${count} ${count === 1 ? 'área em foco' : 'áreas em foco'}`;
  return ahead?.overTotal
    ? `${focos}, e a próxima semana já passa ${minutesLabel(ahead.overTotal)} do tempo que você informou. Vale escolher o que fica para depois.`
    : `${focos}. Não há número certo: o que limita é o tempo da semana.`;
}
