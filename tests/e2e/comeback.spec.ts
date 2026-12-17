import { expect, test, type Page } from '@playwright/test';

// §8.7.2 (lote 5A): voltar depois de uma ausência, arrumar em lote com um só
// desfazer e dividir em passo menor sem sair da tela.
const TODAY = '2026-11-23';
const LAST = '2026-11-02';

async function seed(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00-03:00`));
  await page.goto('/missoes');
  await expect(
    page.getByRole('button', { name: 'Nova missão', exact: true }),
  ).toBeVisible();
  await page.evaluate(
    ([today, last]) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('LevelMeUpDB');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          const tx = database.transaction(['tasks'], 'readwrite');
          const base = {
            source: 'personal',
            xp: 50,
            effort: 'small',
            rarity: 'common',
            completed: false,
            status: 'available',
            productivityVersion: 1,
            tracking: { method: 'direct' },
            recurrence: null,
            createdAt: `${last}T12:00:00.000Z`,
            updatedAt: `${last}T12:00:00.000Z`,
            plannedDate: last,
          };
          const tasks = tx.objectStore('tasks');
          tasks.put({ ...base, id: 9501, title: 'Pagar a conta de luz' });
          tasks.put({ ...base, id: 9502, title: 'Consertar a torneira' });
          tasks.put({
            ...base,
            id: 9503,
            title: 'Organizar as fotos',
            plannedDate: today,
            subtasks: ['Copiar do celular', 'Separar por ano'],
            completedSubtasks: [0],
          });
          tx.oncomplete = () => {
            database.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    [TODAY, LAST],
  );
  await page.goto('/');
  await expect(page.locator('.day-list')).toBeVisible();
}

const panel = (page: Page) =>
  page.getByRole('region', { name: 'Por onde recomeçar?' });

test('a volta oferece começos, arruma em lote e desfaz de uma vez', async ({
  page,
}) => {
  await seed(page);
  await expect(panel(page)).toContainText('há 21 dias');
  await expect(panel(page)).toContainText(
    '2 atividades de antes continuam guardadas',
  );
  // As paradas têm o próprio grupo e não contam como o que falta hoje.
  await expect(page.locator('.hero-copy')).toContainText('0 de 1 missão feita');

  await panel(page)
    .getByRole('button', { name: 'Arrumar o que ficou (2)' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Arrumar o que ficou' });
  // Nada vem marcado: quem decide é a pessoa.
  await expect(dialog.getByRole('checkbox', { checked: true })).toHaveCount(0);
  await expect(
    dialog.getByRole('button', { name: 'Algum dia' }),
  ).toBeDisabled();
  await dialog.getByRole('button', { name: /^Marcar todas/ }).click();
  await dialog.getByRole('button', { name: 'Algum dia' }).click();
  await expect(dialog.getByRole('status')).toHaveText(
    '2 foram para Algum dia.',
  );
  await expect(dialog).toContainText('Nada de dias passados');
  await dialog.getByRole('button', { name: 'Desfazer' }).click();
  await expect(dialog.getByRole('checkbox')).toHaveCount(2);

  await dialog.getByRole('checkbox', { name: /Consertar a torneira/ }).check();
  await dialog.getByRole('button', { name: 'Arquivar' }).click();
  await expect(dialog.getByRole('status')).toContainText(
    '“Consertar a torneira” foi arquivada.',
  );
  await dialog.getByRole('button', { name: 'Fechar diálogo' }).click();
  await expect(panel(page)).toContainText('1 atividade de antes');

  // "Agora não" vale para esta ausência, também depois de recarregar.
  await panel(page).getByRole('button', { name: 'Agora não' }).click();
  await expect(panel(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.day-list')).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
});

test('concluir uma missão encerra a volta', async ({ page }) => {
  await seed(page);
  await expect(panel(page)).toBeVisible();
  await page
    .getByRole('button', { name: 'Concluir Pagar a conta de luz' })
    .click();
  await expect(panel(page)).toHaveCount(0);
});

test('dividir em passo menor no Hoje e na missão, com desfazer', async ({
  page,
}) => {
  await seed(page);
  const row = page.locator('.day-list li', { hasText: 'Organizar as fotos' });
  await expect(row).toContainText('passo 2 de 2: Separar por ano');
  await row.getByLabel(/^Mais ações|^Ações/).click();
  await row.getByRole('button', { name: 'Dividir em passo menor' }).click();
  const dialog = page.getByRole('dialog', { name: /Um passo menor para/ });
  await expect(dialog.getByLabel('Primeiro passo')).toBeFocused();
  await page.keyboard.type('Criar as pastas');
  await dialog.getByRole('button', { name: 'Mais um passo' }).click();
  await expect(dialog.getByLabel('Depois (2)')).toBeFocused();
  await page.keyboard.type('Mover 2025');
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(row).toContainText('passo 2 de 4: Criar as pastas');
  await page.getByRole('button', { name: 'Desfazer', exact: true }).click();
  await expect(row).toContainText('passo 2 de 2: Separar por ano');

  await page.goto('/missao/9503');
  const steps = page.getByRole('region', { name: 'Passos' });
  await expect(steps.getByRole('listitem')).toHaveCount(2);
  await steps.getByRole('button', { name: 'Dividir em passo menor' }).click();
  await dialog.getByLabel('Primeiro passo').fill('Criar as pastas');
  await dialog.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(steps.getByRole('listitem')).toHaveText([
    /Copiar do celular/,
    'Criar as pastas',
    'Separar por ano',
  ]);
});
