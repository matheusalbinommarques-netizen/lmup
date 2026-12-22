// A15: cópia em pasta e última geração distinta.
import { beforeEach, expect, it } from 'vitest';
import { db } from './db';
import { initializeJourney } from './profileService';
import { saveTaskDefinition } from './taskDefinitionService';
import {
  FOLDER_BACKUP_FILE,
  FOLDER_BACKUP_INTERVAL,
  FOLDER_BACKUP_PREVIOUS,
  folderBackupDue,
  runAutomaticFolderBackup,
  writeFolderBackup,
  type FolderHandle,
} from './folderBackup';
import { restoreJourneyBackup, validateBackup } from './backupDataService';

beforeEach(async () => {
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) await table.clear();
  });
  await initializeJourney();
});

/** In-memory folder: the content only changes when close() succeeds. */
function folder(options: { failOnClose?: boolean } = {}) {
  const files = new Map<string, string>();
  const handle: FolderHandle = {
    name: 'Backups',
    async getFileHandle(name, flags) {
      if (!flags?.create && !files.has(name))
        throw new DOMException('Não encontrado', 'NotFoundError');
      return {
        async getFile() {
          return new Blob([files.get(name)!]);
        },
        async createWritable() {
          let pending = '';
          return {
            async write(data: Blob) {
              pending += await data.text();
            },
            async abort() {
              pending = '';
            },
            async close() {
              if (options.failOnClose) throw new Error('disco cheio');
              files.set(name, pending);
            },
          };
        },
      };
    },
  };
  return { handle, files };
}

it('grava um backup válido e restaurável no arquivo fixo', async () => {
  await saveTaskDefinition({
    title: 'Missão da pasta',
    requestId: crypto.randomUUID(),
  });
  const { handle, files } = folder();
  await writeFolderBackup(handle);
  expect([...files.keys()]).toEqual([FOLDER_BACKUP_FILE]);
  const backup = validateBackup(JSON.parse(files.get(FOLDER_BACKUP_FILE)!));
  await db.tasks.clear();
  await restoreJourneyBackup(backup);
  expect((await db.tasks.toArray()).map((task) => task.title)).toContain(
    'Missão da pasta',
  );
});

it('a cópia só gira quando há alterações e não acumula mais de duas gerações', async () => {
  const { handle, files } = folder();
  await writeFolderBackup(handle);
  const first = files.get(FOLDER_BACKUP_FILE);
  await saveTaskDefinition({ title: 'Depois', requestId: crypto.randomUUID() });
  await writeFolderBackup(handle);
  expect(files.size).toBe(2);
  expect(files.get(FOLDER_BACKUP_PREVIOUS)).toBe(first);
  expect(files.get(FOLDER_BACKUP_FILE)).not.toBe(first);
  expect(files.get(FOLDER_BACKUP_FILE)).toContain('Depois');
  await writeFolderBackup(handle);
  expect(files.get(FOLDER_BACKUP_PREVIOUS)).toBe(first);
  const second = files.get(FOLDER_BACKUP_FILE);
  await saveTaskDefinition({ title: 'Outra', requestId: crypto.randomUUID() });
  await writeFolderBackup(handle);
  expect(files.get(FOLDER_BACKUP_PREVIOUS)).toBe(second);
  expect(files.size).toBe(2);
});

it('falha ao gravar mantém a cópia anterior e avisa quem chamou', async () => {
  const options = { failOnClose: false };
  const good = folder(options);
  await writeFolderBackup(good.handle);
  const before = good.files.get(FOLDER_BACKUP_FILE);
  await saveTaskDefinition({
    title: 'Alteração',
    requestId: crypto.randomUUID(),
  });
  options.failOnClose = true;
  await expect(writeFolderBackup(good.handle)).rejects.toThrow('disco cheio');
  expect(good.files.size).toBe(1);
  expect(good.files.get(FOLDER_BACKUP_FILE)).toBe(before);
});

it('um dado inválido não substitui a última geração íntegra nem a anterior', async () => {
  const { handle, files } = folder();
  await writeFolderBackup(handle);
  const id = await saveTaskDefinition({
    title: 'Íntegra',
    requestId: crypto.randomUUID(),
  });
  await writeFolderBackup(handle);
  const good = new Map(files);
  await db.tasks.update(id, { title: '' });
  await expect(writeFolderBackup(handle)).rejects.toThrow('Backup inválido');
  expect(files).toEqual(good);
});

it('protege um arquivo não reconhecido que já existe na pasta', async () => {
  const { handle, files } = folder();
  await writeFolderBackup(handle);
  files.set(FOLDER_BACKUP_PREVIOUS, 'arquivo externo');
  const before = new Map(files);
  await saveTaskDefinition({
    title: 'Alteração',
    requestId: crypto.randomUUID(),
  });
  await expect(writeFolderBackup(handle)).rejects.toThrow(
    FOLDER_BACKUP_PREVIOUS,
  );
  expect(files).toEqual(before);
});

it('intervalo entre cópias automáticas e silêncio fora do Chromium', async () => {
  const now = Date.parse('2026-11-12T12:00:00Z');
  expect(folderBackupDue(null, now)).toBe(true);
  expect(folderBackupDue(new Date(now - 60_000).toISOString(), now)).toBe(
    false,
  );
  expect(
    folderBackupDue(new Date(now - FOLDER_BACKUP_INTERVAL).toISOString(), now),
  ).toBe(true);
  // Data no futuro (relógio mudou) não trava a cópia para sempre.
  expect(folderBackupDue(new Date(now + 3_600_000).toISOString(), now)).toBe(
    true,
  );
  // Sem a API de pastas (ambiente de teste), nada acontece e nada quebra.
  expect(await runAutomaticFolderBackup(now)).toBe(false);
});
