import type { ProductivityAudit } from './productivityTypes';

// A repetição de um pedido só consulta entityId e, ao criar uma avaliação,
// after.id. O recibo não precisa copiar o conteúdo privado para o histórico.
export function objectiveReceipt(entry: ProductivityAudit): ProductivityAudit {
  if (
    typeof entry.action !== 'string' ||
    !entry.action.startsWith('objective-')
  )
    return entry;
  const id = (entry.after as { id?: unknown } | null)?.id;
  return {
    id: entry.id,
    entityId: entry.entityId,
    action: entry.action,
    recordedAt: entry.recordedAt,
    before: null,
    after:
      entry.action === 'objective-review' && typeof id === 'string'
        ? { id }
        : null,
  };
}
