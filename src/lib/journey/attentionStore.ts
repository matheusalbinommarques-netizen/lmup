import type { Dismissals } from '$services/projectAttention';

/**
 * "Agora não" dos projetos. Preferência deste navegador, como o convite da
 * Roda: não é dado da pessoa, não entra no backup e some sozinha em 7 dias.
 */
const KEY = 'lmup.projetos.agora-nao.v1';

export function readDismissals(): Dismissals {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (!value || typeof value !== 'object') return {};
    return Object.fromEntries(
      Object.entries(value).filter(
        ([, row]) =>
          Number.isInteger(row?.rule) &&
          typeof row.subject === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(row.until),
      ),
    ) as Dismissals;
  } catch {
    return {};
  }
}
export function saveDismissals(value: Dismissals) {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    /* Vale só nesta visita. */
  }
}
