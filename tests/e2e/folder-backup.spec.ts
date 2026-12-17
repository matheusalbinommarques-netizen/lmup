import { expect, test, type Locator, type Page } from '@playwright/test';
import { confirmBackupImport } from './backup-ui';

// A15. A "pasta" é um diretório do armazenamento privado do navegador (OPFS):
// mesmo tipo de handle e gravação do seletor real, sem tocar o disco do usuário.
// Cada fase da cópia anota a hora: se a espera estourar, a falha diz onde o
// tempo foi (antes de o app começar, na montagem do backup ou na gravação).
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const phases: string[] = [];
    const mark = (name: string) =>
      phases.push(`${name} ${Math.round(performance.now())} ms`);
    Object.assign(window, { __folderPhases: phases });
    addEventListener(
      'click',
      (event) => {
        const button = (event.target as Element | null)?.closest?.('button');
        if (button) mark(`clique em "${button.textContent?.trim()}"`);
      },
      true,
    );
    Object.defineProperty(window, 'showDirectoryPicker', {
      configurable: true,
      value: async () => {
        mark('seletor aberto');
        const folder = await (
          await navigator.storage.getDirectory()
        ).getDirectoryHandle('pasta-de-backup', { create: true });
        mark('pasta entregue');
        return folder;
      },
    });
    const createWritable = FileSystemFileHandle.prototype.createWritable;
    FileSystemFileHandle.prototype.createWritable = async function (...args) {
      mark('backup montado, gravação iniciada');
      return createWritable.apply(this, args);
    };
    addEventListener('lmup:folder-backup-changed', () => mark('cópia gravada'));
  });
});

/** Espera o aviso no prazo normal; se faltar, mostra o tempo de cada fase. */
async function expectCopied(page: Page, section: Locator, text: string) {
  try {
    await expect(section).toContainText(text);
  } catch (error) {
    const phases = await page.evaluate(() => [
      ...(window as unknown as { __folderPhases: string[] }).__folderPhases,
      `agora ${Math.round(performance.now())} ms`,
    ]);
    throw new Error(
      `${(error as Error).message}\nFases: ${phases.join(' | ')}`,
      { cause: error },
    );
  }
}

const readCopy = (page: Page) =>
  page.evaluate(async () => {
    const dir = await (
      await navigator.storage.getDirectory()
    ).getDirectoryHandle('pasta-de-backup');
    const file = await (await dir.getFileHandle('lmup-backup.json')).getFile();
    return {
      text: await file.text(),
      names: await (async () => {
        const names: string[] = [];
        for await (const name of (
          dir as unknown as { keys(): AsyncIterable<string> }
        ).keys())
          names.push(name);
        return names;
      })(),
    };
  });

test('copia para a pasta, substitui o arquivo e a cópia restaura a jornada', async ({
  page,
}) => {
  await page.goto('/');
  await expect(
    page.getByRole('region', { name: 'Hoje', exact: true }),
  ).toBeVisible();
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('LevelMeUpDB');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('tasks', 'readwrite');
          tx.objectStore('tasks').put({
            id: 940,
            title: 'Missão guardada na pasta',
            xp: 50,
            effort: 'small',
            rarity: 'common',
            status: 'available',
            completed: false,
            createdAt: new Date().toISOString(),
          });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );

  await page.goto('/config');
  const section = page.getByRole('region', {
    name: 'Cópia automática em pasta',
  });
  // Abrir o armazenamento privado pela primeira vez demora e só existe no
  // teste (na vida real a pasta é do sistema): fica fora do prazo da cópia.
  await page.evaluate(async () => {
    await navigator.storage.getDirectory();
  });
  await section.getByRole('button', { name: 'Escolher pasta' }).click();
  await expectCopied(
    page,
    section,
    'Pasta escolhida e primeira cópia gravada.',
  );
  await expect(section).toContainText('Pasta: pasta-de-backup');
  const first = await readCopy(page);
  expect(first.names).toEqual(['lmup-backup.json']);
  expect(first.text).toContain('Missão guardada na pasta');

  // Uma segunda cópia substitui a primeira: continua um arquivo só.
  await section.getByRole('button', { name: 'Copiar agora' }).click();
  await expectCopied(page, section, 'Cópia gravada na pasta.');
  expect((await readCopy(page)).names).toEqual(['lmup-backup.json']);

  // Restaurar a partir da cópia da pasta num perfil sintético.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('LevelMeUpDB');
        request.onsuccess = () => {
          const tx = request.result.transaction('tasks', 'readwrite');
          tx.objectStore('tasks').delete(940);
          tx.oncomplete = () => {
            request.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  const copy = await readCopy(page);
  await page.getByLabel('Arquivo de backup JSON').setInputFiles({
    name: 'lmup-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(copy.text),
  });
  await confirmBackupImport(page);
  await page.goto('/missoes');
  await expect(
    page.getByText('Missão guardada na pasta').first(),
  ).toBeVisible();

  // Desligar esquece a pasta, mas não apaga o arquivo já gravado.
  await page.goto('/config');
  await section.getByRole('button', { name: 'Desligar' }).click();
  await expect(
    section.getByRole('button', { name: 'Escolher pasta' }),
  ).toBeVisible();
  expect((await readCopy(page)).names).toEqual(['lmup-backup.json']);
});
