import { createJourneyBackup, validateBackup } from './backupDataService';
import { backupBlob, parseBackupFile } from './backupFile';
import { recordBackupExport } from './backupReminder';

/**
 * A15: optional copy in a chosen folder, keeping the previous distinct
 * generation alongside the current one. Chromium only (File
 * System Access API). The folder handle lives in its own small IndexedDB
 * database, so the journey database and its schema stay untouched.
 */
export const FOLDER_BACKUP_FILE = 'lmup-backup.json';
export const FOLDER_BACKUP_PREVIOUS = 'lmup-backup-anterior.json';
const FOLDER_ERROR = 'lmup:folder-backup-error';
export const FOLDER_BACKUP_LAST = 'lmup:folder-backup-last';
export const FOLDER_BACKUP_EVENT = 'lmup:folder-backup-changed';
/** Minimum time between automatic copies. */
export const FOLDER_BACKUP_INTERVAL = 30 * 60 * 1000;
const STORE_DB = 'LevelMeUpFolderBackup';
const STORE = 'handles';
const KEY = 'folder';

type Permission = 'granted' | 'denied' | 'prompt';
export type FolderHandle = {
  name: string;
  getFileHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<{
    getFile(): Promise<Blob>;
    createWritable(): Promise<{
      write(data: Blob): Promise<void>;
      abort(): Promise<void>;
      close(): Promise<void>;
    }>;
  }>;
  queryPermission?(options: { mode: 'readwrite' }): Promise<Permission>;
  requestPermission?(options: { mode: 'readwrite' }): Promise<Permission>;
};
export type FolderStatus =
  | { state: 'unsupported' }
  | { state: 'off' }
  | {
      state: 'ready' | 'needs-permission';
      folder: string;
      lastAt: string | null;
    };

type PickerWindow = Window & {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'readwrite';
  }) => Promise<FolderHandle>;
};

export function folderBackupSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as PickerWindow).showDirectoryPicker === 'function'
  );
}

function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(STORE_DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function storeRequest<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest,
): Promise<T> {
  const db = await openStore();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result as T);
      tx.onabort = () =>
        reject(tx.error ?? new Error('A alteração da pasta foi interrompida.'));
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}
export const savedFolder = () =>
  storeRequest<FolderHandle | undefined>('readonly', (store) => store.get(KEY));
const saveFolder = (handle: FolderHandle) =>
  storeRequest<unknown>('readwrite', (store) => store.put(handle, KEY));

function readLast(): string | null {
  try {
    return localStorage.getItem(FOLDER_BACKUP_LAST);
  } catch {
    return null;
  }
}
export function folderBackupFailed() {
  try {
    return localStorage.getItem(FOLDER_ERROR) === '1';
  } catch {
    return false;
  }
}
function failed() {
  try {
    localStorage.setItem(FOLDER_ERROR, '1');
  } catch {
    /* The app can still run with local storage disabled. */
  }
  announce();
}
function announce() {
  try {
    window.dispatchEvent(new Event(FOLDER_BACKUP_EVENT));
  } catch {
    /* No window in tests. */
  }
}

async function permission(handle: FolderHandle): Promise<Permission> {
  return (await handle.queryPermission?.({ mode: 'readwrite' })) ?? 'granted';
}

/** Whether an automatic copy is due; pure, so it can be tested alone. */
export function folderBackupDue(lastAt: string | null, now = Date.now()) {
  const last = lastAt ? Date.parse(lastAt) : NaN;
  return (
    !Number.isFinite(last) || last > now || now - last >= FOLDER_BACKUP_INTERVAL
  );
}

async function existing(handle: FolderHandle, name: string) {
  let file;
  try {
    file = await handle.getFileHandle(name);
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'NotFoundError') return;
    throw cause;
  }
  const blob = await file.getFile();
  // A failed first write can leave an empty file but never a partial backup.
  if (!blob.size) return;
  try {
    const content = await parseBackupFile(blob);
    validateBackup(content);
    return { blob, data: (content as { data?: unknown }).data };
  } catch {
    throw new Error(
      `Não foi possível conferir ${name}. Guarde esse arquivo em outro local antes de copiar novamente.`,
    );
  }
}

async function replace(handle: FolderHandle, name: string, content: Blob) {
  const file = await handle.getFileHandle(name, { create: true });
  const writable = await file.createWritable();
  try {
    await writable.write(content);
    await writable.close();
  } catch (cause) {
    await writable.abort().catch(() => {});
    throw cause;
  }
}

// Serialize both generations across tabs. Web Locks is available with the
// Chromium directory picker. Tests and non-browser callers use the fallback.
function exclusive<T>(action: () => Promise<T>): Promise<T> {
  return globalThis.navigator?.locks
    ? navigator.locks.request('lmup-folder-backup', action)
    : action();
}

async function writeGeneration(handle: FolderHandle, remember = false) {
  const backup = await createJourneyBackup();
  const next = backupBlob(backup);
  const old = await existing(handle, FOLDER_BACKUP_FILE);
  // Repeated automatic copies must not displace the last distinct journey.
  if (old && JSON.stringify(old.data) !== JSON.stringify(backup.data)) {
    await existing(handle, FOLDER_BACKUP_PREVIOUS);
    await replace(handle, FOLDER_BACKUP_PREVIOUS, old.blob);
  }
  await replace(handle, FOLDER_BACKUP_FILE, next);
  if (remember) {
    try {
      await saveFolder(handle);
    } catch {
      throw new Error(
        'A cópia foi gravada, mas o navegador não guardou a nova pasta. A configuração anterior continua valendo.',
      );
    }
  }
  const at = new Date().toISOString();
  try {
    localStorage.setItem(FOLDER_BACKUP_LAST, at);
    localStorage.removeItem(FOLDER_ERROR);
  } catch {
    /* The copy exists even if the date cannot be remembered. */
  }
  recordBackupExport();
  announce();
  return at;
}
export function writeFolderBackup(handle: FolderHandle) {
  return exclusive(() => writeGeneration(handle));
}

export async function folderBackupStatus(): Promise<FolderStatus> {
  if (!folderBackupSupported()) return { state: 'unsupported' };
  const handle = await savedFolder().catch(() => undefined);
  if (!handle) return { state: 'off' };
  return {
    state:
      (await permission(handle).catch(() => 'denied')) === 'granted'
        ? 'ready'
        : 'needs-permission',
    folder: handle.name,
    lastAt: readLast(),
  };
}

/** Asks for a folder (needs a click) and writes the first copy right away. */
export async function chooseBackupFolder() {
  const picker = (window as PickerWindow).showDirectoryPicker;
  if (!picker)
    throw new Error('Este navegador não permite escolher uma pasta.');
  const handle = await picker({ id: 'lmup-backup', mode: 'readwrite' });
  return exclusive(() => writeGeneration(handle, true));
}

/** Renews the permission after the browser expired it (needs a click). */
export async function reauthorizeBackupFolder() {
  const handle = await savedFolder();
  if (!handle) throw new Error('Escolha uma pasta primeiro.');
  const granted =
    (await handle.requestPermission?.({ mode: 'readwrite' })) ?? 'granted';
  if (granted !== 'granted')
    throw new Error('O navegador não liberou a pasta. Nada foi copiado.');
  return copyToFolderNow();
}

export async function copyToFolderNow() {
  return exclusive(async () => {
    const handle = await savedFolder();
    if (!handle) throw new Error('Escolha uma pasta primeiro.');
    if ((await permission(handle)) !== 'granted')
      throw new Error('Reautorize a pasta para continuar copiando.');
    return writeGeneration(handle);
  });
}

/** Wait for pending copies in other tabs before confirming deactivation. */
export async function disableFolderBackup() {
  return exclusive(async () => {
    await storeRequest<unknown>('readwrite', (store) => store.delete(KEY));
    try {
      localStorage.removeItem(FOLDER_BACKUP_LAST);
      localStorage.removeItem(FOLDER_ERROR);
    } catch {
      /* Nothing to forget. */
    }
    announce();
  });
}

/**
 * Recheck the interval inside the lock if two tabs wake up at once.
 * Failures remain visible until the next success or explicit deactivation.
 */
export async function runAutomaticFolderBackup(now = Date.now()) {
  try {
    if (!folderBackupSupported() || !folderBackupDue(readLast(), now))
      return false;
    return await exclusive(async () => {
      if (!folderBackupDue(readLast(), now)) return false;
      const handle = await savedFolder();
      if (!handle) return false;
      if ((await permission(handle)) !== 'granted') {
        failed();
        return false;
      }
      await writeGeneration(handle);
      return true;
    });
  } catch {
    failed();
    return false;
  }
}
