// Pede ao navegador, uma vez, que não apague os dados sozinho (PRD-039).
// Só quando já existe o que proteger. Uma recusa fica em silêncio: o painel
// de Configurações mostra o estado e permite pedir de novo.
export const PERSISTENCE_ASKED_KEY = 'lmup:storage-persistence-asked';

type Manager = Partial<Pick<StorageManager, 'persist' | 'persisted'>>;

export async function protectStorageOnce(
  manager: Manager | undefined = globalThis.navigator?.storage,
  store: Pick<Storage, 'getItem' | 'setItem'> = localStorage,
): Promise<boolean> {
  try {
    if (!manager?.persist || store.getItem(PERSISTENCE_ASKED_KEY)) return false;
    if (await manager.persisted?.()) return false;
    store.setItem(PERSISTENCE_ASKED_KEY, new Date().toISOString());
    await manager.persist();
    return true;
  } catch {
    return false;
  }
}
