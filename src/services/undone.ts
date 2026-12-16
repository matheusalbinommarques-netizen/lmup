import type { ProductivityAudit } from './productivityTypes';

/** Ação gravada quando um replanejamento é desfeito (`replan.ts`). */
export const UNDO_ACTION = 'replan-undo';

/**
 * Ids das mudanças de plano que foram desfeitas. O registro original fica no
 * histórico, mas não conta como remarcação nem prende a data da ocorrência.
 */
export const undoneIds = (audit: ProductivityAudit[]) =>
  new Set(
    audit.flatMap((entry) =>
      entry.action === UNDO_ACTION
        ? ((entry.before as { undone?: string[] } | null)?.undone ?? [])
        : [],
    ),
  );
