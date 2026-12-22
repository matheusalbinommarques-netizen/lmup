import { expect, test, type Page } from '@playwright/test';
import { expectFits } from './layout-guards';

// Fase 3, lote B: repetições que esta versão lê, mas ainda não cria. Gravadas
// direto no banco, como se uma versão mais nova as tivesse criado.
// Segunda, 16 de novembro de 2026, 09:00.
const TODAY = '2026-11-16';

async function seed(page: Page) {
  await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00-03:00`));
  await page.goto('/missoes');
  await expect(
    page.getByRole('button', { name: 'Nova missão', exact: true }),
  ).toBeVisible();
  await page.evaluate(
    (today) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('LevelMeUpDB');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          const tx = database.transaction(
            ['tasks', 'planVersions', 'profile'],
            'readwrite',
          );
          const base = {
            source: 'personal',
            xp: 50,
            effort: 'small',
            rarity: 'common',
            completed: false,
            status: 'available',
            productivityVersion: 1,
            tracking: { method: 'direct' },
            subtasks: [],
            plannedDate: '2026-09-10',
            definitionRevision: 1,
            createdAt: '2026-09-01T08:00:00.000Z',
          };
          const rows = [
            {
              id: 9601,
              title: 'Pagar aluguel',
              recurrence: {
                kind: 'monthly',
                startDate: '2026-10-10',
                monthDay: 10,
              },
              missedPolicy: 'keep',
            },
            {
              id: 9602,
              title: 'Treinar',
              recurrence: {
                kind: 'frequency',
                startDate: '2026-10-01',
                daysPerWeek: 3,
              },
            },
            {
              id: 9603,
              title: 'Trocar o filtro',
              recurrence: {
                kind: 'interval',
                startDate: today,
                everyDays: 90,
              },
            },
          ].map((row) => ({ ...base, ...row }));
          for (const row of rows) {
            tx.objectStore('tasks').put(row);
            tx.objectStore('planVersions').put({
              id: `v-${row.id}`,
              taskId: row.id,
              sequence: 1,
              effectiveFrom: '2026-10-01',
              recordedAt: '2026-10-01T08:00:00.000Z',
              definition: row,
            });
          }
          const profile = tx.objectStore('profile').get(1);
          profile.onsuccess = () => {
            const value = profile.result;
            delete value.firstUse;
            tx.objectStore('profile').put(value);
          };
          tx.oncomplete = () => {
            database.close();
            resolve();
          };
          tx.onerror = () => {
            database.close();
            reject(tx.error);
          };
        };
      }),
    TODAY,
  );
}
const stored = (page: Page, id: number) =>
  page.evaluate(
    (key) =>
      new Promise<Record<string, unknown>>((resolve) => {
        const request = indexedDB.open('LevelMeUpDB');
        request.onsuccess = () => {
          const database = request.result;
          const get = database
            .transaction('tasks')
            .objectStore('tasks')
            .get(key);
          get.onsuccess = () => {
            database.close();
            resolve(get.result);
          };
        };
      }),
    id,
  );

test('repetições de uma versão mais nova aparecem, concluem e resistem à edição', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await seed(page);
  await page.goto('/');
  const list = page.locator('.day-list');
  // As duas contas em aberto; o filtro de hoje; a meta não ocupa o dia.
  const rent = list.locator('> li', { hasText: 'Pagar aluguel' });
  await expect(rent).toHaveCount(1);
  await rent.getByRole('button', { name: '2 vezes: 10 out., 10 nov.' }).click();
  await expect(rent).toHaveCount(2);
  await expect(rent.first()).toContainText('10 out');
  await expect(rent.last()).toContainText('10 nov');
  await expect(
    list.locator('> li', { hasText: 'Trocar o filtro' }),
  ).toHaveCount(1);
  await expect(list.locator('> li', { hasText: 'Treinar' })).toHaveCount(0);
  await expectFits(page);

  // Concluir a de outubro não conclui a de novembro.
  await rent
    .first()
    .getByRole('button', { name: 'Pagar aluguel', exact: true })
    .click();
  // O Hoje também tem botões "Concluir": espera a tela de execução.
  await expect(page).toHaveURL(/\/executar\//);
  await page.getByRole('button', { name: /^Concluir/ }).click();
  await expect(page.getByText(/concluída/i).first()).toBeVisible();
  await page.goto('/');
  await expect(rent.filter({ hasText: '10 nov' })).toHaveCount(1);
  await expect(rent.filter({ hasText: '10 nov' })).not.toContainText(
    /Concluída/,
  );

  // Editar o título preserva o padrão e a regra.
  await page.goto('/missao/9601');
  await page
    .getByRole('button', { name: 'Editar missão', exact: true })
    .click();
  const form = page.getByRole('dialog').filter({ hasText: 'Editar' });
  await form
    .getByLabel(/^(Missão|Título|O que)/)
    .first()
    .fill('Pagar o aluguel');
  await form.getByRole('tab', { name: /Planejamento/ }).click();
  await expect(form.getByLabel('Recorrência')).toHaveValue('monthly');
  await expect(form).toContainText('Todo mês · dia 10');
  await expectFits(page);
  await form
    .getByRole('button', { name: /^Salvar/ })
    .first()
    .click();
  await expect(page.getByText('Pagar o aluguel').first()).toBeVisible();
  expect(await stored(page, 9601)).toMatchObject({
    title: 'Pagar o aluguel',
    recurrence: { kind: 'monthly', startDate: '2026-10-10', monthDay: 10 },
    missedPolicy: 'keep',
  });

  // A meta é dita em dias por semana e conta um dia por conclusão.
  await page.goto('/missoes');
  const goal = page.locator('.mission-row', { hasText: 'Treinar' });
  await expect(goal).toContainText('3 dias por semana');
  await goal.getByRole('button', { name: 'Concluir Treinar' }).click();
  await expect
    .poll(async () => (await stored(page, 9602)).lastOccurrenceDate)
    .toBe(TODAY);
  expect(errors).toEqual([]);
});

for (const [kept, target] of [
  ['10 out', '10 nov'],
  ['10 nov', '10 out'],
]) {
  test(`desfazer aluguel de ${target} na linha preserva ${kept} depois de recarregar`, async ({
    page,
  }) => {
    await seed(page);
    await page.goto('/');
    const rent = page.locator('.day-list > li', { hasText: 'Pagar aluguel' });
    await rent
      .getByRole('button', { name: '2 vezes: 10 out., 10 nov.' })
      .click();
    for (const date of [kept, target]) {
      await rent
        .filter({ hasText: date })
        .getByRole('button', { name: 'Pagar aluguel', exact: true })
        .click();
      await expect(page).toHaveURL(/\/executar\//);
      await page.getByRole('button', { name: /^Concluir/ }).click();
      await expect(page.getByText(/concluída/i).first()).toBeVisible();
      await page.goto('/');
    }
    const undo = (date: string) =>
      rent.getByRole('button', {
        name: new RegExp(`Desfazer conclusão de Pagar aluguel.*${date}`),
      });
    await expect(undo(kept)).toBeVisible();
    await expect(undo(target)).toBeVisible();
    await page.reload();
    await undo(target).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'desfeita' }),
    ).toContainText(target);
    await page.reload();
    await expect(undo(kept)).toBeVisible();
    await expect(undo(target)).toHaveCount(0);
    await expect(
      rent
        .filter({ hasText: target })
        .getByRole('button', { name: 'Abrir Pagar aluguel' }),
    ).toBeVisible();
    await expectFits(page);
  });
}
