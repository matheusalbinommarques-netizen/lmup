import { addCalendarDays } from '$services/calendar';
import { dayLabel, minutesLabel } from '$services/capture';
import type { BoardProject, ProjectFit } from '$services/projectBoard';
import { assessmentLabel, type Objective } from '$lib/objectives/objectives';

/** Textos da central de projetos, iguais na lista e na página do projeto. */

const MONTHS =
  'jan. fev. mar. abr. mai. jun. jul. ago. set. out. nov. dez.'.split(' ');
export const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;
/** "30 dez." ou "15 mar. 2027". */
export const shortDate = (date: string, today: string) =>
  `${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1]}${
    date.slice(0, 4) === today.slice(0, 4) ? '' : ` ${date.slice(0, 4)}`
  }`;
/** Estimativa longa não finge precisão: arredonda acima de 3 h. */
export const roughly = (minutes: number) =>
  minutesLabel(minutes >= 180 ? Math.round(minutes / 30) * 30 : minutes);

export const deadlineDistance = (days: number) =>
  days === 1
    ? 'hoje'
    : days === 2
      ? 'amanhã'
      : days > 0
        ? `em ${days - 1} dias`
        : days === 0
          ? 'ontem'
          : `há ${1 - days} dias`;

export type FitTone = 'ok' | 'reserve' | 'short' | 'quiet';
export type FitText = { tone: FitTone; label: string; note: string };

/** "Cabe?" em poucas palavras; a conta inteira fica em `fitAccount`. */
export function fitText(fit: ProjectFit): FitText {
  const about = fit.approximate ? 'cerca de ' : '';
  switch (fit.state) {
    case 'none':
      return { tone: 'quiet', label: '', note: '' };
    case 'past':
      return { tone: 'short', label: 'Prazo passou', note: '' };
    case 'clear':
      return { tone: 'quiet', label: 'Nada por fazer', note: '' };
    case 'no-effort':
      return {
        tone: 'quiet',
        label: 'Sem duração para calcular',
        note: '',
      };
    case 'no-capacity':
      return {
        tone: 'quiet',
        label:
          fit.days > 7
            ? `Pede ${about}${roughly(fit.perWeek)} por semana`
            : `Pede ${roughly(fit.perWeek)} até lá`,
        note: '',
      };
    case 'fits':
      return {
        tone: 'ok',
        label: 'Cabe',
        note: fit.need
          ? fit.spare >= 1
            ? `${about}${roughly(fit.spare)} de folga`
            : 'sem folga'
          : 'tudo já tem dia',
      };
    case 'reserve':
      return {
        tone: 'reserve',
        label: 'Cabe usando a margem',
        note: `${about}${roughly(fit.reserve)} dela`,
      };
    case 'short':
      return {
        tone: 'short',
        label: 'Não cabe',
        note:
          `${fit.missing < 120 ? 'falta' : 'faltam'} ${about}${roughly(fit.missing)}` +
          (fit.days > 13
            ? `, ${minutesLabel(Math.ceil(fit.missing / (fit.days / 7) / 5) * 5)} por semana`
            : ' de tempo livre'),
      };
  }
}

export type AccountLine = { label: string; value: string; strong?: boolean };
/** A conta do "Cabe?", linha a linha, para conferir. */
export function fitAccount(fit: ProjectFit): AccountLine[] {
  if (!['fits', 'reserve', 'short'].includes(fit.state)) return [];
  const about = fit.approximate ? 'cerca de ' : '';
  const free = Math.max(0, fit.free - fit.above);
  return [
    {
      label: 'Tempo livre até o prazo, fora o já planejado',
      value: `${about}${minutesLabel(fit.free)}`,
    },
    ...(fit.above
      ? [
          {
            label: 'Guardado para projetos acima na sua ordem',
            value: `− ${minutesLabel(fit.above)}`,
          },
        ]
      : []),
    { label: 'Ainda precisa de lugar', value: `− ${minutesLabel(fit.need)}` },
    ...(fit.state === 'short' && fit.reserve
      ? [{ label: 'Coberto pela margem', value: minutesLabel(fit.reserve) }]
      : []),
    fit.state === 'fits'
      ? {
          label: 'Sobra',
          value: minutesLabel(Math.max(0, free - fit.need)),
          strong: true,
        }
      : fit.state === 'reserve'
        ? {
            label: 'Sai da sua margem',
            value: minutesLabel(fit.reserve),
            strong: true,
          }
        : {
            label: 'Falta tempo livre',
            value: minutesLabel(fit.missing),
            strong: true,
          },
  ];
}

/** O que a conta não sabe, dito junto dela. */
export function fitCaveats(row: BoardProject): string[] {
  const { fit, effort } = row;
  if (['none', 'clear', 'past'].includes(fit.state)) return [];
  return [
    ...(fit.state === 'no-effort'
      ? [
          'Nenhuma atividade tem duração. Dê uma duração a elas ou estime o que falta em Editar projeto.',
        ]
      : []),
    ...(fit.state === 'no-capacity'
      ? ['Sem o seu tempo por dia, só dá para dizer o ritmo necessário.']
      : []),
    ...(fit.state !== 'no-capacity' && fit.unknownDays
      ? ['Dias sem tempo informado contam como zero.']
      : []),
    ...(fit.approximate && fit.state !== 'no-effort'
      ? [
          'O prazo passa das próximas 12 semanas: daí em diante a conta repete as últimas quatro.',
        ]
      : []),
    ...(effort.noDuration && fit.state !== 'no-effort'
      ? [
          `${plural(effort.noDuration, 'atividade', 'atividades')} sem duração ${effort.noDuration === 1 ? 'conta' : 'contam'} 15 min; pode ser mais.`,
        ]
      : []),
  ];
}

export const effortLabel = (row: Pick<BoardProject, 'effort'>) =>
  `${row.effort.noDuration ? 'pelo menos ' : ''}${minutesLabel(row.effort.total)}`;

export const nextDayText = (row: BoardProject, today: string) =>
  row.when === 'today'
    ? 'Hoje'
    : row.when
      ? dayLabel(row.when, today)
      : 'Escolher dia';

export const NO_NEXT: Record<NonNullable<BoardProject['noNext']>, string> = {
  empty: 'Nenhuma atividade ainda',
  done: 'Todas as atividades feitas',
  routines: 'Só rotinas por enquanto',
  someday: 'O que falta está em Algum dia',
};

/** O último resultado registrado no objetivo, que não é o progresso. */
export function objectiveResult(
  objective: Objective,
  today: string,
): string | null {
  const entries = [...objective.entries].sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  const latest = entries[0];
  if (!latest) return null;
  const unit =
    objective.indicator?.kind === 'quantitativo'
      ? objective.indicator.unit
      : '';
  const join = unit === '%' ? '' : ' ';
  const value = latest.value != null ? `${latest.value}${join}${unit}` : '';
  const target =
    objective.indicator?.kind === 'quantitativo' &&
    objective.indicator.target != null
      ? ` de ${objective.indicator.target}${join}${unit}`
      : '';
  const when =
    latest.date === today
      ? 'hoje'
      : latest.date === addCalendarDays(today, -1)
        ? 'ontem'
        : `em ${shortDate(latest.date, today)}`;
  const mark = assessmentLabel(latest.assessment);
  return `${[value && `${value}${target}`, mark].filter(Boolean).join(' · ') || 'Avaliado'}, ${when}`;
}
