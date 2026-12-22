import { addCalendarDays, calendarDate } from './calendar';
import type { TaskRecurrence } from './db';
import { recurrenceLabel } from './recurrence';
import { upcomingDates } from './recurrenceDraft';

/**
 * Captura em linguagem natural (lote 5a). Lê do texto o dia, a hora e a
 * duração e devolve o título limpo e o destino, que a tela mostra antes de
 * confirmar ("Vai para: …"). Nada aqui grava; só interpreta.
 */
export type CaptureDestination =
  | { kind: 'today'; date: string }
  | { kind: 'day'; date: string }
  | { kind: 'inbox' }
  | { kind: 'someday' }
  /** Repete: a primeira data prevista; null na meta semanal, que não tem dia. */
  | { kind: 'repeat'; first: string | null };

export type CaptureToken = {
  kind: 'date' | 'time' | 'duration' | 'someday' | 'repeat' | 'undated';
  start: number;
  end: number;
  text: string;
};

export type Capture = {
  title: string;
  destination: CaptureDestination;
  plannedDate: string | null;
  someday: boolean;
  plannedTime: string | null;
  estimatedMinutes: number | null;
  recurrence: TaskRecurrence | null;
  tokens: CaptureToken[];
};

/** Mesmo plano para Enter e para o formulário. Não inclui trechos de leitura. */
export function captureDraft(
  capture: Capture,
  project: { id: number; areaId?: number | null } | null,
  keep: boolean,
) {
  const {
    title,
    plannedDate,
    someday,
    plannedTime,
    estimatedMinutes,
    recurrence,
  } = capture;
  return {
    title,
    plannedDate,
    someday,
    plannedTime,
    estimatedMinutes,
    recurrence,
    missedPolicy:
      keep && recurrence && recurrence.kind !== 'frequency'
        ? ('keep' as const)
        : undefined,
    projectId: project?.id,
    areaId: project?.areaId ?? undefined,
  };
}

export type CaptureDraft = ReturnType<typeof captureDraft>;

/**
 * Para onde vai a frase sem dia: 'inbox' (Sem dia), 'today', 'someday'
 * (Algum dia) ou uma data escolhida antes de escrever. O que a frase diz vale
 * mais que isto.
 */
export type CaptureFallback = 'inbox' | 'today' | 'someday' | (string & {});
const fallbackDay = (fallback: CaptureFallback, today: string) =>
  fallback === 'today'
    ? today
    : /^\d{4}-\d{2}-\d{2}$/.test(fallback)
      ? fallback
      : null;

const L = '(?<![\\p{L}\\p{N}])';
const R = '(?![\\p{L}\\p{N}])';
const rx = (body: string) => new RegExp(`${L}(?:${body})${R}`, 'iu');

const WEEKDAYS: [string, number][] = [
  ['dom(?:ingo)?', 0],
  ['seg(?:unda)?(?:-feira)?', 1],
  // "ter" sozinho é verbo ("ter que ligar"): só "terça".
  ['ter[çc]a(?:-feira)?', 2],
  ['qua(?:rta)?(?:-feira)?', 3],
  ['qui(?:nta)?(?:-feira)?', 4],
  ['sex(?:ta)?(?:-feira)?', 5],
  ['s[áa]b(?:ado)?', 6],
];
const anyWeekday = `(?:${WEEKDAYS.map(([body]) => body).join('|')}|ter(?:-feira)?)`;
const weekdayValue = (text: string) =>
  WEEKDAYS.find(([body]) =>
    new RegExp(`^(?:${body})$`, 'iu').test(text),
  )?.[1] ?? 2;
const ORDINALS: [string, 1 | 2 | 3 | 4 | -1][] = [
  ['primeir[ao]|1[ªºao]', 1],
  ['segund[ao]|2[ªºao]', 2],
  ['terceir[ao]|3[ªºao]', 3],
  ['quart[ao]|4[ªºao]', 4],
  ['[úu]ltim[ao]', -1],
];
const NUMBERS: Record<string, number> = {
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  três: 3,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
};
const NUMBER = `\\d{1,3}|${Object.keys(NUMBERS).join('|')}`;
const toNumber = (text: string) =>
  NUMBERS[text.toLocaleLowerCase('pt-BR')] ?? Number(text);
const MONTHLY = '(?:todo\\s+m[êe]s|todos\\s+os\\s+meses|cada\\s+m[êe]s)';

type RepeatRule = Omit<TaskRecurrence, 'startDate'>;
const within = (value: number, min: number, max: number) =>
  Number.isInteger(value) && value >= min && value <= max;

/** Padrões de repetição, do mais específico para o mais geral. */
const REPEATS: {
  pattern: RegExp;
  read: (match: RegExpExecArray) => RepeatRule | null;
}[] = [
  {
    // "última sexta do mês", "1ª segunda de cada mês".
    pattern: rx(
      `(?:(?:na|no|tod[ao])\\s+)?(${ORDINALS.map(([body]) => body).join('|')})\\s+(${anyWeekday})\\s+(?:do\\s+m[êe]s|de\\s+${MONTHLY})`,
    ),
    read: (match) => ({
      kind: 'monthly',
      weekday: weekdayValue(match[2]),
      nth: ORDINALS.find(([body]) =>
        new RegExp(`^(?:${body})$`, 'iu').test(match[1]),
      )![1],
    }),
  },
  {
    // "todo dia 10", "todo mês dia 10", "dia 10 de cada mês".
    pattern: rx(
      `todo\\s+dia\\s+(\\d{1,2})(?:\\s+(?:do\\s+m[êe]s|de\\s+${MONTHLY}))?|${MONTHLY}\\s*,?\\s*(?:no\\s+)?dia\\s+(\\d{1,2})|(?:no\\s+)?dia\\s+(\\d{1,2})\\s+de\\s+${MONTHLY}`,
    ),
    read: (match) => {
      const monthDay = Number(match[1] ?? match[2] ?? match[3]);
      return within(monthDay, 1, 31) ? { kind: 'monthly', monthDay } : null;
    },
  },
  {
    // "3 dias por semana", "3x por semana", "3x/semana": sempre dias.
    pattern: rx(
      `(${NUMBER})\\s*(?:x|vez(?:es)?|dias?)\\s*(?:(?:por|na|a\\s+cada)\\s+|/\\s*)semana`,
    ),
    read: (match) => {
      const daysPerWeek = toNumber(match[1]);
      return within(daysPerWeek, 1, 7)
        ? { kind: 'frequency', daysPerWeek }
        : null;
    },
  },
  {
    // "a cada 15 dias", "a cada 2 semanas".
    pattern: rx(`(?:a\\s+)?cada\\s+(${NUMBER})\\s+(dias?|semanas?)`),
    read: (match) => {
      const everyDays = toNumber(match[1]) * (/^s/i.test(match[2]) ? 7 : 1);
      return within(everyDays, 1, 366) ? { kind: 'interval', everyDays } : null;
    },
  },
  {
    pattern: rx(
      '(?:todos\\s+os\\s+|em\\s+|nos\\s+)?dias\\s+[úu]teis|todo\\s+dia\\s+[úu]til',
    ),
    read: () => ({ kind: 'weekdays', days: [1, 2, 3, 4, 5] }),
  },
  {
    // "toda segunda", "toda seg, qua e sex".
    pattern: rx(
      `tod[ao]s?\\s+(?:[ao]s?\\s+)?(${anyWeekday}s?(?:(?:\\s*,\\s*|\\s+e\\s+)${anyWeekday}s?)*)`,
    ),
    read: (match) => {
      const days = [
        ...new Set(
          match[1]
            .split(/\s*,\s*|\s+e\s+/iu)
            .map((name) => weekdayValue(name.replace(/s$/iu, ''))),
        ),
      ].sort();
      return { kind: days.length === 1 ? 'weekly' : 'weekdays', days };
    },
  },
  {
    pattern: rx('todos\\s+os\\s+dias|todo\\s+dia|diariamente'),
    read: () => ({ kind: 'daily' }),
  },
];
const PREFIX = '(?:(?:na|no|nesta|neste|pr[óo]xima|pr[óo]ximo)\\s+)?';

function weekday(key: string) {
  return new Date(`${key}T12:00:00Z`).getUTCDay();
}

/** "sex" é a próxima sexta; no próprio dia da semana, é hoje. */
function nextWeekday(today: string, target: number) {
  return addCalendarDays(today, (target - weekday(today) + 7) % 7);
}

function pad(value: number) {
  return String(value).padStart(2, '0');
}

function validTime(hours: number, minutes: number) {
  return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59
    ? `${pad(hours)}:${pad(minutes)}`
    : null;
}

function safeDate(year: number, month: number, dayOfMonth: number) {
  try {
    return calendarDate(`${year}-${pad(month)}-${pad(dayOfMonth)}`);
  } catch {
    return null;
  }
}

type Rule = {
  kind: CaptureToken['kind'];
  pattern: RegExp;
  read: (
    match: RegExpExecArray,
    today: string,
  ) => string | number | RepeatRule | null;
};

function rules(): Rule[] {
  return [
    // Antes das datas: "todo dia 10" não é só o próximo dia 10.
    ...REPEATS.map((repeat): Rule => ({ kind: 'repeat', ...repeat })),
    {
      kind: 'undated',
      pattern: rx('sem\\s+(?:dia|data)'),
      read: () => 'undated',
    },
    { kind: 'someday', pattern: rx('algum\\s+dia'), read: () => 'someday' },
    {
      kind: 'date',
      pattern: rx('depois\\s+de\\s+amanh[ãa]'),
      read: (_, today) => addCalendarDays(today, 2),
    },
    {
      kind: 'date',
      pattern: rx('amanh[ãa]'),
      read: (_, today) => addCalendarDays(today, 1),
    },
    { kind: 'date', pattern: rx('hoje'), read: (_, today) => today },
    {
      kind: 'date',
      pattern: rx('(?:dia\\s+)?(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}))?'),
      read: (match, today) => {
        const year = match[3] ? Number(match[3]) : Number(today.slice(0, 4));
        const date = safeDate(year, Number(match[2]), Number(match[1]));
        if (!date || match[3]) return date;
        return date < today
          ? safeDate(year + 1, Number(match[2]), Number(match[1]))
          : date;
      },
    },
    {
      kind: 'date',
      pattern: rx('dia\\s+(\\d{1,2})'),
      read: (match, today) => {
        const year = Number(today.slice(0, 4));
        const month = Number(today.slice(5, 7));
        const target = Number(match[1]);
        const date = safeDate(year, month, target);
        if (date && date >= today) return date;
        return month === 12
          ? safeDate(year + 1, 1, target)
          : safeDate(year, month + 1, target);
      },
    },
    ...WEEKDAYS.map(([body, target]): Rule => ({
      kind: 'date',
      pattern: rx(`${PREFIX}(?:${body})`),
      read: (_, today) => nextWeekday(today, target),
    })),
    {
      // Hora explícita: "às 14h", "as 9", "14:30".
      kind: 'time',
      pattern: rx(
        '(?:[àa]s\\s+(\\d{1,2})(?:(?:h|:)(\\d{2})?)?|(\\d{1,2}):(\\d{2}))',
      ),
      read: (match) =>
        match[1] !== undefined
          ? validTime(Number(match[1]), Number(match[2] ?? 0))
          : validTime(Number(match[3]), Number(match[4])),
    },
    {
      // Duração: "30min", "45 min", "1h", "1h30", "2 horas".
      kind: 'duration',
      pattern: rx(
        '(\\d{1,3})\\s*(?:min|mins|minutos?)|(\\d{1,2})\\s*(?:h|horas?)(?:\\s*(\\d{1,2})\\s*(?:min)?)?',
      ),
      read: (match) => {
        if (match[1] !== undefined) {
          const minutes = Number(match[1]);
          return minutes > 0 && minutes <= 1440 ? minutes : null;
        }
        const hours = Number(match[2]);
        const minutes = Number(match[3] ?? 0);
        // "14h" sozinho é hora do dia; durações em horas vão até 4h.
        if (hours >= 5) return null;
        const total = hours * 60 + minutes;
        return minutes < 60 && total > 0 ? total : null;
      },
    },
    {
      // "14h", "9h30" sem "às": hora do dia a partir das 5h.
      kind: 'time',
      pattern: rx('(\\d{1,2})h(\\d{2})?'),
      read: (match) =>
        Number(match[1]) >= 5
          ? validTime(Number(match[1]), Number(match[2] ?? 0))
          : null,
    },
  ];
}

function findFree(
  text: string,
  rule: Rule,
  today: string,
  taken: CaptureToken[],
): { match: RegExpExecArray; value: string | number | RepeatRule } | null {
  const global = new RegExp(rule.pattern.source, rule.pattern.flags + 'g');
  let match: RegExpExecArray | null;
  while ((match = global.exec(text))) {
    const start = match.index;
    const end = start + match[0].length;
    if (!match[0].length) global.lastIndex++;
    if (taken.some((token) => start < token.end && end > token.start)) {
      // "às 9h 15min": o 9h já é a hora; o que vem depois ainda conta.
      global.lastIndex = start + 1;
      continue;
    }
    const value = rule.read(match, today);
    if (value !== null) return { match, value };
  }
  return null;
}

/**
 * Interpreta a frase. Cada tipo é lido uma vez (a primeira ocorrência livre);
 * o resto do texto vira o título. `literal` desliga a leitura.
 */
export function parseCapture(
  text: string,
  today: string,
  fallback: CaptureFallback = 'inbox',
  literal = false,
  /** Só estes trechos são lidos; o resto fica no nome. */
  kinds?: CaptureToken['kind'][],
): Capture {
  const tokens: CaptureToken[] = [];
  let plannedDate: string | null = null;
  let plannedTime: string | null = null;
  let estimatedMinutes: number | null = null;
  let someday = false,
    undated = false;
  let repeat: RepeatRule | null = null;
  if (!literal) {
    for (const rule of rules()) {
      if (kinds && !kinds.includes(rule.kind)) continue;
      // Uma repetição tem as próprias datas: "sem dia" não se aplica a ela.
      if (rule.kind === 'repeat' && repeat) continue;
      if (rule.kind === 'undated' && (repeat || undated)) continue;
      if (rule.kind === 'someday' && (someday || repeat || undated)) continue;
      if (rule.kind === 'date' && (plannedDate || someday || undated)) continue;
      if (rule.kind === 'time' && (plannedTime || someday)) continue;
      if (rule.kind === 'duration' && estimatedMinutes) continue;
      const found = findFree(text, rule, today, tokens);
      if (!found) continue;
      const { match, value } = found;
      tokens.push({
        kind: rule.kind,
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
      });
      if (rule.kind === 'repeat') repeat = value as RepeatRule;
      else if (rule.kind === 'undated') undated = true;
      else if (rule.kind === 'someday') someday = true;
      else if (rule.kind === 'date') plannedDate = value as string;
      else if (rule.kind === 'time') plannedTime = value as string;
      else estimatedMinutes = value as number;
    }
  }
  tokens.sort((a, b) => a.start - b.start);
  let title = '';
  let cursor = 0;
  for (const token of tokens) {
    title += text.slice(cursor, token.start) + ' ';
    cursor = token.end;
  }
  title = (title + text.slice(cursor))
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/(?:^|\s)(?:às|as|na|no|em|para|pra|de|,|-)\s*$/iu, '')
    .replace(/^[\s,;:-]+|[\s,;:-]+$/g, '')
    .trim();
  const chosenDay = fallbackDay(fallback, today);
  // Hora sem dia: vale para o dia escolhido, ou hoje. Com "sem dia", espera.
  if (!plannedDate && plannedTime && !someday && !undated)
    plannedDate = chosenDay ?? today;
  const recurrence = repeat
    ? ({
        ...(repeat as RepeatRule),
        startDate: plannedDate ?? chosenDay ?? today,
      } as TaskRecurrence)
    : null;
  if (recurrence)
    return {
      title,
      destination: {
        kind: 'repeat',
        first: upcomingDates(recurrence, recurrence.startDate, 1)[0] ?? null,
      },
      plannedDate:
        recurrence.kind === 'frequency' ? null : recurrence.startDate,
      someday: false,
      plannedTime,
      estimatedMinutes,
      recurrence,
      tokens,
    };
  if (!plannedDate && !someday && !undated) {
    if (fallback === 'someday') someday = true;
    else plannedDate = chosenDay;
  }
  const destination: CaptureDestination = someday
    ? { kind: 'someday' }
    : plannedDate
      ? plannedDate === today
        ? { kind: 'today', date: today }
        : { kind: 'day', date: plannedDate }
      : { kind: 'inbox' };
  return {
    title,
    destination,
    plannedDate: someday ? null : plannedDate,
    someday,
    plannedTime: someday ? null : plannedTime,
    estimatedMinutes,
    recurrence: null,
    tokens,
  };
}

const WEEKDAY_NAMES = [
  'Domingo',
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
];
const MONTHS = [
  'jan.',
  'fev.',
  'mar.',
  'abr.',
  'mai.',
  'jun.',
  'jul.',
  'ago.',
  'set.',
  'out.',
  'nov.',
  'dez.',
];

/** "Hoje", "Amanhã", "Sexta, 20 nov." */
export function dayLabel(date: string, today: string): string {
  if (date === today) return 'Hoje';
  if (date === addCalendarDays(today, 1)) return 'Amanhã';
  const name = WEEKDAY_NAMES[weekday(date)];
  const label = `${name}, ${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
  return date.slice(0, 4) === today.slice(0, 4)
    ? label
    : `${label} ${date.slice(0, 4)}`;
}

/**
 * Data escrita sem ano que caiu no ano seguinte porque a deste ano já
 * passou (D-10). A regra fica; a prévia avisa antes de confirmar.
 */
export function rolledToNextYear(capture: Capture, today: string): boolean {
  return (
    capture.destination.kind === 'day' &&
    capture.destination.date.slice(0, 4) > today.slice(0, 4) &&
    capture.tokens.some(
      (token) =>
        token.kind === 'date' &&
        /\d/.test(token.text) &&
        !/\d{4}/.test(token.text),
    )
  );
}

/**
 * "Era este ano" (D-10): reescreve a data sem ano que foi para o ano seguinte
 * com o ano corrente, no próprio texto ("05/12" → "05/12/2026"; "dia 5" em
 * dezembro → "05/12/2026"). A data pode ficar no passado: foi o que a pessoa
 * pediu. Sem data que tenha virado de ano, devolve o texto como está.
 */
export function keepCurrentYear(
  text: string,
  capture: Capture,
  today: string,
): string {
  if (!rolledToNextYear(capture, today)) return text;
  const token = capture.tokens.find(
    (item) =>
      item.kind === 'date' && /\d/.test(item.text) && !/\d{4}/.test(item.text),
  );
  if (!token) return text;
  const full = /(\d{1,2})\/(\d{1,2})/.exec(token.text);
  const day = full ? full[1] : /\d{1,2}/.exec(token.text)![0];
  const month = full ? full[2] : today.slice(5, 7);
  const date = `${day.padStart(2, '0')}/${month.padStart(2, '0')}/${today.slice(0, 4)}`;
  return text.slice(0, token.start) + date + text.slice(token.end);
}

export function destinationLabel(capture: Capture, today: string): string {
  const { destination } = capture;
  if (destination.kind === 'someday') return 'Algum dia';
  if (destination.kind === 'inbox') return 'Sem dia';
  if (destination.kind === 'repeat') {
    const rule = recurrenceLabel({ recurrence: capture.recurrence });
    return destination.first
      ? `${rule} · a partir de ${dayLabel(destination.first, today).toLocaleLowerCase('pt-BR')}${capture.plannedTime ? `, ${capture.plannedTime}` : ''}`
      : `${rule} · os dias você escolhe na Semana`;
  }
  const base = dayLabel(destination.date, today);
  return capture.plannedTime ? `${base}, ${capture.plannedTime}` : base;
}

export function minutesLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h${pad(rest)}` : `${hours} h`;
}

/** Fecha a frase sem dobrar o ponto de "20 nov.". */
export const sentence = (text: string) =>
  text.endsWith('.') ? text : `${text}.`;
