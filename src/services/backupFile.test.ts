import { beforeEach, it, expect, vi } from 'vitest';
import { db } from './db';
import { initializeJourney } from './profileService';
import { completeTask, undoTask } from './taskService';
import {
  BACKUP_LIMIT,
  createJourneyBackup,
  restoreJourneyBackup,
  validateBackup,
} from './backupDataService';
import { backupBlob, parseBackupFile } from './backupFile';

beforeEach(async () => {
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) await table.clear();
  });
  await initializeJourney();
});

it('mede o limite em bytes e rejeita antes de ler o arquivo acima dele', async () => {
  const text = vi.fn(async () => '{}');
  for (const size of [BACKUP_LIMIT - 1, BACKUP_LIMIT])
    await expect(
      parseBackupFile({ size, text } as unknown as Blob),
    ).resolves.toEqual({});
  await expect(
    parseBackupFile({ size: BACKUP_LIMIT + 1, text } as unknown as Blob),
  ).rejects.toThrow('64 MiB');
  expect(text).toHaveBeenCalledTimes(2);
  await expect(parseBackupFile(new Blob(['{']))).rejects.toThrow('JSON válido');
});

it('aceita JSON antigo de 41.659.296 bytes e mantém recibos, acentos e estorno após reexportar', async () => {
  const id = await db.tasks.add({
    title: 'Revisão ☀',
    xp: 50,
    rarity: 'common',
    completed: false,
    areaId: 0,
    createdAt: new Date(),
  });
  await completeTask(id);
  const data = await createJourneyBackup();
  const updatedAt = (await db.tasks.get(id))?.updatedAt;
  expect(typeof updatedAt).toBe('string');
  expect(new Date(updatedAt!).toISOString()).toBe(updatedAt);
  const text = JSON.stringify(data, null, 2);
  // Espaços válidos antes do fechamento simulam a indentação de um arquivo grande.
  const oldSize = 41_659_296;
  const old = new Blob([text, ' '.repeat(oldSize - new Blob([text]).size)]);
  expect(old.size).toBe(oldSize);
  const parsed = validateBackup(await parseBackupFile(old));
  const output = backupBlob(parsed);
  expect(output.size).toBeLessThan(new Blob([text]).size);
  await undoTask(id);
  await restoreJourneyBackup(await parseBackupFile(output));
  expect((await db.tasks.get(id))?.title).toBe('Revisão ☀');
  expect(await db.activityEvents.count()).toBe(1);
  await undoTask(id);
  expect(await db.activityEvents.count()).toBe(2);
  expect((await db.profile.get(1))?.rewardDebt?.xp).toBeGreaterThan(0);
}, 15000);

it('não produz cópia da versão anterior acima de 25 MiB nem cópia atual acima de 64 MiB', async () => {
  const backup = await createJourneyBackup();
  const mib = 1024 * 1024;
  // Cada caractere ocupa dois bytes em UTF-8.
  backup.data.padding = 'ç'.repeat(13 * mib);
  expect(() => backupBlob(backup, true)).toThrow('25 MiB');
  backup.data.padding = 'ç'.repeat(32 * mib);
  expect(() => backupBlob(backup)).toThrow('64 MiB');
}, 15000);
