import { formatCalendar } from './calendar';
import type { MissedPolicy, Task, TaskRecurrence } from './db';
import {
  nextPlannedDate,
  recurrenceLabel,
  scheduledOn,
  validateRecurrence,
} from './recurrence';

/**
 * O que o formulário de repetição edita e o texto que ele mostra antes de
 * salvar. As datas vêm das mesmas funções do Hoje e da Semana.
 */
export type RecurrenceDraft = {
  kind: 'none' | TaskRecurrence['kind'];
  days: number[];
  monthlyBy: 'day' | 'weekday';
  monthDay: number;
  nth: 1 | 2 | 3 | 4 | -1;
  weekday: number;
  every: number;
  everyDays: number;
  daysPerWeek: number;
};

const parts = (date: string) => {
  const day = Number(date.slice(8, 10));
  return { day, weekday: new Date(`${date}T12:00:00Z`).getUTCDay() };
};

/** Parte da regra atual; o que não existe nela sugere a partir da data. */
export function recurrenceDraft(
  rule: TaskRecurrence | null | undefined,
  date: string,
): RecurrenceDraft {
  const { day, weekday } = parts(date);
  return {
    kind: rule?.kind ?? 'none',
    days: [...(rule?.days ?? [1])],
    monthlyBy: rule?.weekday === undefined ? 'day' : 'weekday',
    monthDay: rule?.monthDay ?? day,
    nth: rule?.nth ?? ((day > 28 ? -1 : Math.ceil(day / 7)) as 1 | 2 | 3 | 4),
    weekday: rule?.weekday ?? weekday,
    every: rule?.every ?? 1,
    everyDays: rule?.everyDays ?? 15,
    daysPerWeek: rule?.daysPerWeek ?? 3,
  };
}

/** A regra do rascunho, já validada; null sem repetição. */
export function draftRule(
  draft: RecurrenceDraft,
  startDate: string,
): TaskRecurrence | null {
  const { kind } = draft;
  if (kind === 'none') return null;
  return validateRecurrence({
    kind,
    startDate,
    ...(kind === 'monthly'
      ? {
          every: draft.every,
          ...(draft.monthlyBy === 'day'
            ? { monthDay: draft.monthDay }
            : { weekday: draft.weekday, nth: draft.nth }),
        }
      : kind === 'interval'
        ? { everyDays: draft.everyDays }
        : kind === 'frequency'
          ? { daysPerWeek: draft.daysPerWeek }
          : { days: draft.days }),
  });
}

/** Mesma regra, sem olhar o fim (que o formulário não edita)? */
export function sameRule(
  a: TaskRecurrence | null | undefined,
  b: TaskRecurrence | null | undefined,
) {
  const text = (rule: TaskRecurrence | null | undefined) => {
    if (!rule) return '';
    const value = { ...validateRecurrence(rule)! };
    delete value.endDate;
    return JSON.stringify(Object.entries(value).sort());
  };
  return text(a) === text(b);
}

/** As próximas `count` datas a partir de `from`, inclusive. */
export function upcomingDates(
  rule: TaskRecurrence,
  from: string,
  count = 3,
): string[] {
  const task = { recurrence: rule } as Task;
  const result: string[] = [];
  let day: string | null = scheduledOn(task, from)
    ? from
    : nextPlannedDate(task, from);
  while (day && result.length < count) {
    result.push(day);
    day = nextPlannedDate(task, day);
  }
  return result;
}

export const MISSED_OPTIONS: {
  value: '' | MissedPolicy;
  label: string;
  hint: string;
}[] = [
  {
    value: '',
    label: 'Pode ficar para depois',
    hint: 'Fica em aberto até a próxima data, que toma o lugar dela.',
  },
  {
    value: 'expire',
    label: 'Só vale naquele dia',
    hint: 'Para hábitos e aulas: sai no fim do dia e não acumula.',
  },
  {
    value: 'keep',
    label: 'Precisa ser feita',
    hint: 'Para contas e prazos: cada data fica pendente até você concluir ou dispensar, mesmo quando chega a próxima.',
  },
];
export const missedHint = (value: string | null | undefined) =>
  MISSED_OPTIONS.find((item) => item.value === (value ?? ''))!.hint;

/** Uma frase com o que vai acontecer, para conferir antes de salvar. */
export function recurrencePreview(rule: TaskRecurrence, from: string): string {
  const label = recurrenceLabel({ recurrence: rule });
  if (rule.kind === 'frequency')
    return `${label}, de domingo a sábado. Nenhum dia fica marcado: você escolhe na Semana. Várias vezes no mesmo dia contam um dia.`;
  const dates = upcomingDates(rule, from);
  const short =
    rule.kind === 'monthly' && (rule.monthDay ?? 0) > 28
      ? ' Nos meses mais curtos, no último dia.'
      : '';
  return `${label}.${short} ${
    dates.length
      ? `${dates.length === 1 ? 'Próxima' : 'Próximas'}: ${dates.map((day) => formatCalendar(day)).join(', ')}.`
      : 'Sem próximas datas.'
  }`;
}
