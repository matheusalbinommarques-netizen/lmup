import type { TodayRemoval } from '$services/dailyPlanningService';

// Textos de "tirar de hoje" por contexto (PRD-014). A regra fica em
// todayRemovalKind; aqui só o que a pessoa lê.

export const removalLabel = (kind: TodayRemoval) =>
  kind === 'skip'
    ? 'Pular hoje'
    : kind === 'inbox'
      ? 'Mover para Sem dia'
      : 'Tirar só de hoje';

export function removalMessage(
  kind: TodayRemoval | undefined,
  onToday: boolean,
) {
  const where = onToday ? 'no fim da página' : 'no fim do Hoje';
  if (kind === 'inbox')
    return 'Movida para Sem dia. Ela espera lá até você escolher um novo dia.';
  if (kind === 'today')
    return `Tirada só de hoje, com o progresso guardado. Ela volta ao plano amanhã; para trazê-la de volta agora, use “Fora de hoje”, ${where}.`;
  return `Pulada hoje. As próximas ocorrências seguem a repetição; para desfazer, use “Fora de hoje”, ${where}.`;
}
