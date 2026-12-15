import { db, type Profile } from './db';
import { calendarDate } from './calendar';
import { minutesLabel } from './capture';

/**
 * Tempo disponível por dia (Fase 3, lote A; D-06). É o total que a pessoa diz
 * ter para as atividades do dia, separado do início e do fim do dia
 * (`dayHours`): um nunca é calculado a partir do outro. Tudo é opcional.
 * - dia ausente em `week` = não informado: nada é comparado;
 * - 0 = informado, sem tempo;
 * - `dates` = exceções por data, acima do dia da semana;
 * - `reserve` = margem em % do disponível; ausente = desligada.
 */
export type DayCapacity = {
  week?: Partial<Record<WeekdayKey, number>>;
  dates?: Record<string, number>;
  reserve?: number;
};
export type WeekdayKey = '0' | '1' | '2' | '3' | '4' | '5' | '6';
export const WEEKDAY_KEYS: WeekdayKey[] = ['1', '2', '3', '4', '5', '6', '0'];
export const RESERVE_OPTIONS = [10, 20, 30] as const;
const DAY_MINUTES = 1440;

const isMinutes = (value: unknown) =>
  Number.isInteger(value) &&
  (value as number) >= 0 &&
  (value as number) <= DAY_MINUTES;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const isDate = (value: string) => {
  try {
    return calendarDate(value) === value;
  } catch {
    return false;
  }
};

export function isDayCapacity(value: unknown): value is DayCapacity {
  if (!isRecord(value)) return false;
  if (
    !Object.keys(value).every((key) =>
      ['week', 'dates', 'reserve'].includes(key),
    )
  )
    return false;
  const { week, dates, reserve } = value;
  if (
    week !== undefined &&
    (!isRecord(week) ||
      !Object.entries(week).every(
        ([key, minutes]) => /^[0-6]$/.test(key) && isMinutes(minutes),
      ))
  )
    return false;
  if (
    dates !== undefined &&
    (!isRecord(dates) ||
      !Object.entries(dates).every(
        ([key, minutes]) => isDate(key) && isMinutes(minutes),
      ))
  )
    return false;
  return (
    reserve === undefined ||
    (Number.isInteger(reserve) &&
      (reserve as number) >= 1 &&
      (reserve as number) <= 50)
  );
}

type WithCapacity = Pick<Profile, 'dayCapacity'> | null | undefined;
/** Valid capacity from the profile; anything else counts as not informed. */
export const capacityOf = (profile: WithCapacity): DayCapacity =>
  isDayCapacity(profile?.dayCapacity) ? profile!.dayCapacity! : {};

export const weekdayKey = (date: string) =>
  String(new Date(`${date}T12:00:00Z`).getUTCDay()) as WeekdayKey;

export type AvailableTime = {
  minutes: number;
  /** De onde veio: exceção da data ou dia da semana. */
  source: 'date' | 'week';
  /** Margem em minutos, já dentro de `minutes`. */
  reserve: number;
};

/** Tempo disponível numa data, ou null quando não foi informado. */
export function availableOn(
  profile: WithCapacity,
  date: string,
): AvailableTime | null {
  const capacity = capacityOf(profile);
  const exception = capacity.dates?.[date];
  const minutes = exception ?? capacity.week?.[weekdayKey(date)];
  if (minutes === undefined) return null;
  return {
    minutes,
    source: exception !== undefined ? 'date' : 'week',
    // Arredondada para 5 min: é uma folga, não uma medida.
    reserve: Math.min(
      minutes,
      Math.round((minutes * (capacity.reserve ?? 0)) / 500) * 5,
    ),
  };
}

/** Há algum dia com tempo informado? */
export const hasCapacity = (profile: WithCapacity) => {
  const { week, dates } = capacityOf(profile);
  return !!Object.keys(week ?? {}).length || !!Object.keys(dates ?? {}).length;
};

export type FitState = 'unknown' | 'free' | 'fits' | 'reserve' | 'over';
export type DayFit = {
  state: FitState;
  planned: number;
  /** null = não informado. */
  available: number | null;
  source: 'date' | 'week' | null;
  reserve: number;
  /** Tempo livre para planejar, já sem a reserva. */
  left: number;
  /** Parte da reserva ocupada pelo plano. */
  usedReserve: number;
  /** Além de todo o disponível (a reserva não é descontada outra vez). */
  over: number;
};

/**
 * Compara o planejado com o disponível. O plano ocupa primeiro o tempo livre,
 * depois a reserva e só então passa do dia: a reserva é descontada uma vez.
 */
export function fitDay(
  planned: number,
  available: AvailableTime | null,
): DayFit {
  if (!available)
    return {
      state: 'unknown',
      planned,
      available: null,
      source: null,
      reserve: 0,
      left: 0,
      usedReserve: 0,
      over: 0,
    };
  const open = available.minutes - available.reserve;
  const over = Math.max(0, planned - available.minutes);
  const usedReserve = Math.min(available.reserve, Math.max(0, planned - open));
  return {
    state: over ? 'over' : usedReserve ? 'reserve' : planned ? 'fits' : 'free',
    planned,
    available: available.minutes,
    source: available.source,
    reserve: available.reserve,
    left: Math.max(0, open - planned),
    usedReserve,
    over,
  };
}

/** "3h10 de 4 h"; "1h07, dia sem tempo"; só o planejado sem capacidade. */
export const amountLabel = ({ planned, available }: DayFit) =>
  available === null
    ? minutesLabel(planned)
    : available === 0
      ? `${minutesLabel(planned)}, dia sem tempo`
      : `${minutesLabel(planned)} de ${minutesLabel(available)}`;

/** "passa 40 min", "usa 15 min da reserva", "sobram 50 min"; '' sem capacidade. */
export function fitLabel(fit: DayFit): string {
  if (fit.available === null) return '';
  if (fit.over) return `passa ${minutesLabel(fit.over)}`;
  if (fit.usedReserve) return `usa ${minutesLabel(fit.usedReserve)} da reserva`;
  if (!fit.available) return 'sem tempo neste dia';
  if (!fit.left) return 'no limite';
  return fit.planned
    ? `${fit.left === 1 ? 'sobra' : 'sobram'} ${minutesLabel(fit.left)}`
    : `${minutesLabel(fit.left)} ${fit.left === 1 ? 'livre' : 'livres'}`;
}

/**
 * Lê "4h", "4h30", "4:30", "90min", "1 h 15" ou só "4" (horas). Vazio é null
 * (não informado); texto que não é uma duração até 24 h é undefined.
 */
export function parseDuration(text: string): number | null | undefined {
  const value = text.trim().toLocaleLowerCase('pt-BR').replace(/\s+/g, '');
  if (!value) return null;
  let minutes: number;
  let match = /^(\d{1,4})(?:min|mins|minutos?|m)$/.exec(value);
  if (match) minutes = Number(match[1]);
  else if (
    (match = /^(\d{1,2})(?:h|horas?|:)(?:(\d{1,2})(?:min|m)?)?$/.exec(value))
  ) {
    if (Number(match[2] ?? 0) > 59) return undefined;
    minutes = Number(match[1]) * 60 + Number(match[2] ?? 0);
  } else if ((match = /^(\d{1,2})(?:[.,](\d))?h?$/.exec(value)))
    minutes = Number(match[1]) * 60 + Number(match[2] ?? 0) * 6;
  else return undefined;
  return minutes <= DAY_MINUTES ? minutes : undefined;
}

/** Texto para um campo: vazio quando não informado, "0 h" para zero. */
export const durationText = (minutes: number | null | undefined) =>
  minutes == null ? '' : minutes === 0 ? '0 h' : minutesLabel(minutes);

async function update(change: (current: DayCapacity) => DayCapacity) {
  await db.transaction('rw', db.profile, async () => {
    const profile = await db.profile.get(1);
    if (!profile) throw new Error('Abra sua jornada primeiro.');
    const next = change(structuredClone(capacityOf(profile)));
    if (next.week && !Object.keys(next.week).length) delete next.week;
    if (next.dates && !Object.keys(next.dates).length) delete next.dates;
    if (!next.reserve) delete next.reserve;
    if (!isDayCapacity(next))
      throw new Error('Use um tempo entre 0 e 24 horas, como 4h ou 4h30.');
    await db.profile.update(1, {
      dayCapacity: Object.keys(next).length ? next : undefined,
    });
  });
}

/** Grava os dias da semana e a margem; as exceções por data ficam. */
export const saveWeekCapacity = (input: {
  week: Partial<Record<WeekdayKey, number | null>>;
  reserve?: number;
}) =>
  update((current) => ({
    ...current,
    week: Object.fromEntries(
      Object.entries(input.week).filter(([, minutes]) => minutes != null),
    ) as DayCapacity['week'],
    reserve: input.reserve,
  }));

/** Tempo de um dia da semana, valendo também nesta data (sem exceção). */
export const saveWeekdayCapacity = (date: string, minutes: number | null) =>
  update((current) => {
    if (!isDate(date)) throw new Error('Escolha uma data válida.');
    const week = { ...current.week };
    const dates = { ...current.dates };
    delete dates[date];
    if (minutes === null) delete week[weekdayKey(date)];
    else week[weekdayKey(date)] = minutes;
    return { ...current, week, dates };
  });

/** Exceção só para uma data; null volta ao tempo do dia da semana. */
export const saveDateCapacity = (date: string, minutes: number | null) =>
  update((current) => {
    if (!isDate(date)) throw new Error('Escolha uma data válida.');
    const dates = { ...current.dates };
    if (minutes === null) delete dates[date];
    else dates[date] = minutes;
    return { ...current, dates };
  });
