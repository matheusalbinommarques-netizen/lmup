import { addCalendarDays } from '$services/calendar';
import { dayLabel, minutesLabel } from '$services/capture';
import type { BoardProject, ProjectFit } from '$services/projectBoard';
import type { Attention } from '$services/projectAttention';
import type { NextReason } from '$services/nextReason';
import type { Milestone } from '$services/projectRules';
import { assessmentLabel, type Objective } from '$lib/objectives/objectives';

/** Textos da central de projetos, iguais na lista e na página do projeto. */

const MONTHS =
  'jan. fev. mar. abr. mai. jun. jul. ago. set. out. nov. dez.'.split(' ');
const WEEKDAYS = 'dom. seg. ter. qua. qui. sex. sáb.'.split(' ');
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

export type FitTone = 'ok' | 'reserve' | 'unsure' | 'short' | 'quiet';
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
    case 'far':
      return {
        tone: 'quiet',
        label: `Pede cerca de ${minutesLabel(fit.perWeek)} por semana`,
        note: 'longe demais para comparar',
      };
    case 'fits':
    case 'reserve': {
      const how = fit.split
        ? ' se dividir'
        : fit.displaced
          ? ' se remarcar'
          : fit.state === 'reserve'
            ? ' usando a margem'
            : '';
      const margin = fit.reserve + fit.planReserve;
      const note = fit.split
        ? `${plural(fit.split, 'atividade não cabe inteira', 'atividades não cabem inteiras')} em um dia livre`
        : fit.displaced
          ? `${minutesLabel(fit.displaced)} em ${plural(fit.crowded.length, 'dia cheio', 'dias cheios')}`
          : fit.state === 'reserve'
            ? `${about}${roughly(margin)} dela`
            : !fit.need
              ? 'tudo já tem dia'
              : fit.spare >= 1
                ? `${about}${roughly(fit.spare)} de folga`
                : 'sem folga';
      return {
        tone: fit.provisional ? 'unsure' : how ? 'reserve' : 'ok',
        label: `${fit.provisional ? 'Parece caber' : 'Cabe'}${how}`,
        note,
      };
    }
    case 'short': {
      const unknown = fit.provisional && !fit.unknownDays;
      return {
        tone: 'short',
        label: unknown
          ? 'Talvez não caiba'
          : fit.provisional
            ? 'Não cabe no tempo informado'
            : 'Não cabe',
        note:
          `${fit.missing < 120 ? 'falta' : 'faltam'} ${about}${roughly(fit.missing)}` +
          (fit.days > 13
            ? `, ${minutesLabel(Math.ceil(fit.missing / (fit.days / 7) / 5) * 5)} por semana`
            : ' de tempo livre'),
      };
    }
  }
}

const listDays = (dates: string[], today: string) => {
  const names = dates
    .slice(0, 3)
    .map((date) =>
      date === today
        ? 'hoje'
        : `${WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()]} ${shortDate(date, today)}`,
    );
  const more = dates.length - names.length;
  if (more) names.push(`mais ${plural(more, 'dia', 'dias')}`);
  return names.length > 1
    ? `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`
    : names[0];
};
/** O plano como está, antes de qualquer mudança. */
export function planText(fit: ProjectFit, today: string): string {
  if (!['fits', 'reserve', 'short'].includes(fit.state)) return '';
  const loose = fit.need - fit.displaced;
  return fit.displaced
    ? `No plano atual, ${minutesLabel(fit.displaced)} ${fit.displaced < 120 ? 'passa' : 'passam'} do tempo de ${listDays(fit.crowded, today).replace(/\.$/, '')}.`
    : fit.planReserve
      ? `No plano atual, o que tem dia cabe usando ${minutesLabel(fit.planReserve)} da margem.`
      : loose
        ? ''
        : 'No plano atual, tudo tem dia e cabe nele.';
}

export type AccountLine = { label: string; value: string; strong?: boolean };
/** A conta do "Cabe?", linha a linha, para conferir. */
export function fitAccount(fit: ProjectFit): AccountLine[] {
  if (!['fits', 'reserve', 'short'].includes(fit.state) || !fit.need) return [];
  const about = fit.approximate ? 'cerca de ' : '';
  const free = Math.max(0, fit.free - fit.above);
  const loose = fit.need - fit.displaced;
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
    ...(loose
      ? [
          {
            label: 'Ainda precisa de lugar',
            value: `− ${minutesLabel(loose)}`,
          },
        ]
      : []),
    ...(fit.displaced
      ? [
          {
            label: 'Teria de sair de dias cheios',
            value: `− ${minutesLabel(fit.displaced)}`,
          },
        ]
      : []),
    ...(fit.state === 'short' && fit.reserve
      ? [{ label: 'Coberto pela margem', value: minutesLabel(fit.reserve) }]
      : []),
    fit.state === 'short'
      ? {
          label: 'Falta tempo livre',
          value: minutesLabel(fit.missing),
          strong: true,
        }
      : fit.reserve
        ? {
            label: 'Sai da sua margem',
            value: minutesLabel(fit.reserve),
            strong: true,
          }
        : {
            label: 'Sobra',
            value: minutesLabel(Math.max(0, free - fit.need)),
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
    ...(fit.state === 'far'
      ? [
          'O prazo está a mais de dois anos. Comparar com o seu tempo até lá seria um palpite, então aqui vai só o ritmo.',
        ]
      : []),
    ...(fit.split && fit.state !== 'short'
      ? [
          `${plural(fit.split, 'atividade é maior', 'atividades são maiores')} que o tempo livre de qualquer dia até o prazo. Só ${fit.split === 1 ? 'cabe dividida' : 'cabem divididas'} em mais de um dia, ou tirando algo que já está no plano.`,
        ]
      : []),
    ...(fit.unsureAbove
      ? [
          'Projetos acima na sua ordem têm atividades sem duração: o tempo guardado para eles pode mudar.',
        ]
      : []),
    ...(fit.unchecked
      ? [
          `${minutesLabel(fit.unchecked)} ${fit.unchecked < 120 ? 'está' : 'estão'} em dias sem tempo informado, e não dá para conferir se cabem neles.`,
        ]
      : []),
    ...(!['no-capacity', 'far'].includes(fit.state) && fit.unknownDays
      ? ['Dias sem tempo informado contam como zero.']
      : []),
    ...(fit.approximate && ['fits', 'reserve', 'short'].includes(fit.state)
      ? [
          'O prazo passa das próximas 12 semanas: daí em diante a conta repete as últimas quatro.',
        ]
      : []),
    ...(effort.noDuration && fit.state !== 'no-effort'
      ? [
          `Resposta provisória: ${plural(effort.noDuration, 'atividade', 'atividades')} sem duração ${effort.noDuration === 1 ? 'conta' : 'contam'} 15 min por convenção, e o tempo real pode ser outro.`,
        ]
      : []),
  ];
}

/** Sem nenhuma duração não há total a mostrar: 15 min seria só a convenção. */
export const effortLabel = ({ effort }: Pick<BoardProject, 'effort'>) =>
  !effort.extra && effort.noDuration === effort.count
    ? `${plural(effort.count, 'atividade', 'atividades')} sem duração`
    : `${effort.noDuration ? 'cerca de ' : ''}${minutesLabel(effort.total)}`;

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
  waiting: 'Esperando',
};

/** "Esperando o banco · conferir 20 nov." */
export const waitingText = (
  waiting: { for: string; until?: string | null },
  today: string,
) =>
  `Esperando ${waiting.for}` +
  (waiting.until
    ? waiting.until <= today
      ? ` · conferir ${waiting.until === today ? 'hoje' : `desde ${shortDate(waiting.until, today)}`}`
      : ` · conferir ${dayLabel(waiting.until, today).toLocaleLowerCase('pt-BR')}`
    : '');

/** "Marco 20 dez., em 4 dias: capítulo enviado". */
export function milestoneText(mark: Milestone, today: string) {
  const days = mark.date
    ? Math.round(
        (Date.parse(`${mark.date}T12:00:00Z`) -
          Date.parse(`${today}T12:00:00Z`)) /
          86_400_000,
      ) + 1
    : 0;
  return (
    (mark.date
      ? `Marco ${shortDate(mark.date, today)}${mark.done ? '' : `, ${deadlineDistance(days)}`}: `
      : 'Marco: ') + (mark.deliverable || mark.stage)
  );
}

const activities = (count: number, one: string, many: string) =>
  count ? ` ${plural(count, `atividade ${one}`, `atividades ${many}`)}.` : '';
const routinesText = (count: number, one: string, many: string) =>
  count ? ` ${plural(count, `rotina ${one}`, `rotinas ${many}`)}.` : '';
export const pausedText = (
  change: { tasks: number; routines: number },
  to: 'inbox' | 'someday' | 'keep',
) => {
  const place = to === 'someday' ? 'Algum dia' : 'Sem dia';
  return (
    'Projeto pausado.' +
    activities(change.tasks, `foi para ${place}`, `foram para ${place}`) +
    routinesText(change.routines, 'pausada', 'pausadas')
  );
};
export const resumedText = (change: { tasks: number; routines: number }) =>
  'Projeto retomado.' +
  activities(change.tasks, 'voltou ao plano', 'voltaram ao plano') +
  routinesText(change.routines, 'voltou', 'voltaram');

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

/** O motivo da atenção, com os dados usados (§8.6.4). */
export function attentionText(item: Attention, today: string): string {
  const day = (date: string) =>
    dayLabel(date, today).toLocaleLowerCase('pt-BR');
  switch (item.kind) {
    case 'soon':
      return `${item.milestone ? `Marco “${item.milestone}”` : 'Prazo'} ${day(item.date)}; ${
        item.minutes
          ? minutesLabel(item.minutes)
          : plural(item.count, 'atividade', 'atividades')
      } sem dia até lá`;
    case 'past':
      return `${item.milestone ? `O marco “${item.milestone}”` : 'O prazo'} era ${shortDate(item.date, today).replace(/\.$/, '')}; ${plural(item.count, 'atividade continua aberta', 'atividades continuam abertas')}`;
    case 'short': {
      const { fit, effort } = item.row;
      const until = shortDate(item.row.deadline!, today);
      if (fit.provisional)
        return `Pode não caber até ${until}: ${
          effort.noDuration && !fit.unknownDays
            ? `${plural(effort.noDuration, 'atividade', 'atividades')} sem duração`
            : 'há dias sem tempo informado'
        }`;
      const about = fit.approximate ? 'cerca de ' : '';
      return fit.days > 13
        ? `Pede ${about}${minutesLabel(Math.ceil(fit.missing / (fit.days / 7) / 5) * 5)} a mais por semana até ${until}`
        : `${fit.missing < 120 ? 'Falta' : 'Faltam'} ${roughly(fit.missing)} de tempo livre até ${until}`;
    }
    case 'waiting':
      return `Esperando ${item.for}; você ia conferir ${item.until === today ? 'hoje' : `em ${shortDate(item.until, today)}`}`;
    case 'no-next':
      return {
        empty: 'Nenhuma atividade ainda',
        done: 'Tudo o que havia foi feito, e o projeto segue aberto',
        someday: 'O que falta está em Algum dia',
      }[item.reason];
    case 'stale':
      return item.stepped
        ? `Último passo em ${shortDate(item.since, today)}`
        : `Criado em ${shortDate(item.since, today)}, ainda sem nenhum passo`;
  }
}

/** A linha de motivo do cartão "Próxima missão". */
export function nextReasonText(reason: NextReason, today: string): string {
  switch (reason.kind) {
    case 'chosen':
      return 'Escolhida por você';
    case 'running':
      return 'Em andamento';
    case 'deadline':
      return reason.date < today
        ? `O prazo passou em ${shortDate(reason.date, today)}`
        : `O prazo é ${reason.date === today ? 'hoje' : 'amanhã'}, às ${reason.time}`;
    case 'important':
      return 'Você marcou como importante';
    case 'project':
      return reason.first
        ? `Serve ao projeto nº 1 da sua ordem: ${reason.name}`
        : `Serve ao projeto ${reason.name}`;
    case 'order':
      return 'É a próxima na ordem do dia';
    case 'plan':
      return 'Está no plano de hoje';
  }
}
export const nearerText = (
  other: { title: string; date: string },
  today: string,
) =>
  other.date < today
    ? `“${other.title}” tem prazo vencido desde ${shortDate(other.date, today)}`
    : `“${other.title}” tem prazo antes: ${dayLabel(other.date, today).toLocaleLowerCase('pt-BR')}`;
