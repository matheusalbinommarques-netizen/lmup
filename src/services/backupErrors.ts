// Recusa de backup: diz o que está errado e em qual registro (PRD-064).
// `eachRow` marca o registro em conferência; a mensagem aponta para ele.
const TABLE_LABELS: Record<string, string> = {
  areas: 'áreas',
  tasks: 'missões',
  projects: 'projetos',
  companions: 'companheiros',
  inventory: 'itens guardados',
  shopItems: 'itens da loja',
  ownedShopItems: 'itens comprados',
  items: 'itens',
  activityEvents: 'registros de progresso',
  xpLogs: 'histórico de XP',
  occurrences: 'dias planejados',
  routines: 'rotinas',
  planVersions: 'versões do plano',
  executionRecords: 'execuções',
  savedMissionSessions: 'sessões',
  achievementReceipts: 'conquistas',
  objectives: 'objetivos',
  objectiveLinks: 'vínculos de objetivos',
  objectiveReviews: 'revisões de objetivos',
};
type Row = Record<string, any>;
let current: { table: string; row: Row } | null = null;

function where() {
  if (!current) return '';
  const { table, row } = current;
  const name = [row.title, row.name, row.nome, row.taskTitle].find(
    (value) => typeof value === 'string' && value.trim(),
  ) as string | undefined;
  const shown = name && (name.length > 60 ? `${name.slice(0, 60)}…` : name);
  return ` Onde: ${TABLE_LABELS[table] ?? table} (${table}), id ${String(row.id).slice(0, 60)}${shown ? `, “${shown}”` : ''}.`;
}

export function refuseBackup(message: string): never {
  throw new Error(`Backup inválido: ${message.replace(/\.?$/, '.')}${where()}`);
}

export function* eachRow<T extends Row>(
  table: string,
  rows: Iterable<T>,
): Generator<T> {
  const before = current;
  try {
    for (const row of rows) {
      current = { table, row };
      yield row;
    }
  } finally {
    current = before;
  }
}
