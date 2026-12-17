import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function backup(page: Page) {
  await page.goto('/config');
  const downloading = page.waitForEvent('download');
  await page
    .getByRole('button', { name: 'Exportar dados', exact: true })
    .click();
  const download = await downloading;
  return JSON.parse(await readFile((await download.path())!, 'utf8'));
}

test('primeiro acesso cria perfil; duas abas não duplicam conclusão; estorno persiste', async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/arquivo/missoes');
  await expect(
    page.getByRole('heading', { name: 'Lista de Missões', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Nova missão' }).click();
  await page.getByLabel('O que você quer fazer?').fill('Missão concorrente');
  await page
    .getByRole('dialog', { name: 'Uma nova missão', exact: true })
    .getByRole('button', { name: 'Criar missão', exact: true })
    .click();
  await expect(
    page.getByRole('dialog', { name: 'Uma nova missão', exact: true }),
  ).not.toBeVisible();
  await expect(page).toHaveURL(/\/missoes$/);
  await page.goto('/arquivo/missoes');
  await expect(
    page.getByRole('button', {
      name: 'Concluir Missão concorrente',
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator('.mission-task-row')).toContainText('+53 XP');
  const other = await context.newPage();
  await other.goto('/arquivo/missoes');
  await expect(
    other.getByRole('button', {
      name: 'Concluir Missão concorrente',
      exact: true,
    }),
  ).toBeVisible();
  // Os dois botões antes do clique: a primeira aba a gravar tira o botão da outra.
  const buttons = await Promise.all(
    [page, other].map((tab) =>
      tab
        .getByRole('button', {
          name: 'Concluir Missão concorrente',
          exact: true,
        })
        .elementHandle(),
    ),
  );
  await Promise.all(
    buttons.map((button) =>
      button!.evaluate((node) => (node as HTMLButtonElement).click()),
    ),
  );
  await page.getByRole('tab', { name: 'Concluídas', exact: true }).click();
  await expect(
    page.getByRole('button', { name: /^Desfazer Missão concorrente de/ }),
  ).toBeVisible();
  const completed = await backup(page);
  expect(completed.data.activityEvents).toHaveLength(1);
  expect(completed.data.profile).toMatchObject({
    totalXpEarned: 53,
    gold: 25,
    food: 2,
  });
  await page.goto('/arquivo/missoes');
  await page.getByRole('tab', { name: 'Concluídas', exact: true }).click();
  await page
    .getByRole('button', { name: /^Desfazer Missão concorrente de/ })
    .click();
  await page
    .getByRole('button', { name: 'Confirmar correção', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: /^Desfazer Missão concorrente de/ }),
  ).not.toBeVisible();
  await page.reload();
  const reversed = await backup(page);
  expect(reversed.data.profile).toMatchObject({
    totalXpEarned: 53,
    gold: 25,
    food: 2,
    rewardDebt: { xp: 53, gold: 25, food: 2 },
    currentStreak: 0,
  });
  expect(reversed.data.activityEvents).toHaveLength(2);
  expect(reversed.data.tasks[0].completed).toBe(false);
  expect(errors).toEqual([]);
});

test('backup inválido é recusado na interface sem substituir o perfil', async ({
  page,
}) => {
  const original = await backup(page);
  await page.locator('input[type=file]').setInputFiles({
    name: 'invalido.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"data":{}}'),
  });
  await expect(page.getByRole('alert')).toContainText('Backup inválido');
  expect((await backup(page)).data).toEqual(original.data);
});
