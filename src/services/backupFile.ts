import {
  BACKUP_LIMIT,
  validateBackup,
  type JourneyBackup,
} from './backupDataService';

// A versão que lê o formato 4 ainda rejeita arquivos acima de 25 MiB.
const PRIOR_LIMIT = 25 * 1024 * 1024;
export const BACKUP_MIB = BACKUP_LIMIT / 1024 / 1024;

export async function parseBackupFile(file: Blob): Promise<unknown> {
  if (!file || file.size > BACKUP_LIMIT || typeof file.text !== 'function')
    throw new Error(`Selecione um backup JSON de até ${BACKUP_MIB} MiB.`);
  const text = await file.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('O arquivo não contém um JSON válido.');
  }
}

/** Confere os bytes UTF-8 e o conteúdo que o leitor receberá, antes de gravar. */
export function backupBlob(data: JourneyBackup, forPriorVersion = false) {
  const text = JSON.stringify(data);
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  if (forPriorVersion && blob.size > PRIOR_LIMIT)
    throw new Error(
      'A versão anterior só importa até 25 MiB. Mantenha este navegador e guarde uma cópia da versão atual.',
    );
  if (blob.size > BACKUP_LIMIT)
    throw new Error(
      `A cópia supera ${BACKUP_MIB} MiB e não pode ser importada. Não apague seus dados. Guarde uma cópia bruta para resgate.`,
    );
  validateBackup(JSON.parse(text));
  return blob;
}
