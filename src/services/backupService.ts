import { browser } from '$app/env';
import { recordBackupExport } from './backupReminder';
import {
  describeValidatedBackup,
  type JourneyBackup,
  createJourneyBackup,
  inspectJourneyBackup,
  validateBackup,
  latestRecoveryBackup,
  preMigrationBackup,
  createPreviousVersionBackup,
  resetJourney,
  restoreJourneyBackup,
} from './backupDataService';

import { backupBlob, parseBackupFile } from './backupFile';

export { parseBackupFile };

function download(
  data: JourneyBackup,
  prefix: string,
  forPriorVersion = false,
) {
  const url = URL.createObjectURL(backupBlob(data, forPriorVersion));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${prefix}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportData(): Promise<void> {
  if (browser) {
    download(await createJourneyBackup(), 'lmup-backup');
    recordBackupExport();
  }
}

export async function inspectBackup(file: File) {
  return inspectJourneyBackup(await parseBackupFile(file));
}

export async function importData(file: File): Promise<void> {
  if (browser) await restoreJourneyBackup(await parseBackupFile(file));
}

export async function clearAllData(): Promise<void> {
  if (browser) await resetJourney();
}

export async function hasRecoveryData(): Promise<boolean> {
  return !!(await latestRecoveryBackup());
}

export async function exportRecoveryData(): Promise<void> {
  const backup = await latestRecoveryBackup();
  if (!backup)
    throw new Error(
      'Ainda não há cópia local de recuperação. Exporte seus dados para criar um backup externo.',
    );
  if (browser) download(backup, 'lmup-recuperacao');
}

/** Cópia anterior ao upgrade do schema 7, importável pela versão anterior. */
export async function exportPreMigrationData(): Promise<void> {
  const backup = await preMigrationBackup();
  if (!backup)
    throw new Error('Não há cópia de antes da atualização dos dados.');
  if (browser) download(backup, 'lmup-antes-da-atualizacao', true);
}

/** Dados atuais no formato da versão anterior, sem objetivos (contados). */
export { createPreviousVersionBackup as preparePreviousVersion };

export function exportForPreviousVersion(backup: JourneyBackup) {
  if (browser) download(backup, 'lmup-para-versao-anterior', true);
}

export async function prepareBackup(file: File) {
  const backup = validateBackup(await parseBackupFile(file));
  return { backup, summary: describeValidatedBackup(backup) };
}
