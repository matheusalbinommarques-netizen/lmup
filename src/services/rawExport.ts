import { db } from './db';
import { BACKUP_LIMIT } from './backupDataService';
import { BACKUP_MIB } from './backupFile';

/**
 * Cópia bruta de todas as tabelas locais, sem validação nem conversão
 * (PRD-090). Serve para tirar os dados do navegador quando um registro
 * inválido impede abrir o app e, com ele, o backup normal. Só lê: nada é
 * reparado, migrado ou apagado. A importação do backup a reconhece
 * (validateBackup › fromRawCopy) e devolve as tabelas como estão; as cópias
 * locais de recuperação ficam no arquivo, mas não são importadas.
 */
export type RawExport = {
  format: 'lmup-copia-bruta';
  schema: number;
  exportedAt: string;
  tables: Record<string, unknown[]>;
};

export async function exportRawDatabase(now = new Date()): Promise<RawExport> {
  const tables: Record<string, unknown[]> = {};
  await db.transaction('r', db.tables, async () => {
    for (const table of db.tables) tables[table.name] = await table.toArray();
  });
  return {
    format: 'lmup-copia-bruta',
    schema: db.verno,
    exportedAt: now.toISOString(),
    tables,
  };
}

/** Baixa a cópia bruta como arquivo JSON. */
export async function downloadRawDatabase(now = new Date()) {
  const copy = await exportRawDatabase(now);
  const blob = new Blob([JSON.stringify(copy)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const stamp = copy.exportedAt.slice(0, 19).replace(/[:T]/g, '-');
  link.href = url;
  link.download = `lmup-copia-bruta-${stamp}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return blob.size > BACKUP_LIMIT
    ? `Download de resgate iniciado. Este arquivo supera ${BACKUP_MIB} MiB e não pode ser importado diretamente. Preserve o arquivo e os dados deste navegador.`
    : 'Download de resgate iniciado. Confira o arquivo. Ele contém os registros sem validação e pode não ser importável.';
}
