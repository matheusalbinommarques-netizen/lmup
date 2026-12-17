import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Fase 6, lote 6A (§8.8): nada se perde sem aviso e o app diz o que houve.
async function create(page: Page, title: string) {
  await page.goto('/missoes');
  await page.getByRole('button', { name: 'Nova missão', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Uma nova missão' });
  await form.getByLabel('O que você quer fazer?').fill(title);
  return form;
}

test('recarregar ou trocar de tela com algo escrito avisa antes', async ({
  page,
}) => {
  const asked: string[] = [];
  let leave = false;
  page.on('dialog', (dialog) => {
    asked.push(dialog.type());
    void (leave ? dialog.accept() : dialog.dismiss());
  });
  const form = await create(page, 'Texto que não pode sumir');
  await page.reload({ timeout: 3000 }).catch(() => undefined);
  // O aviso pode chegar ao teste depois de a chamada voltar: espera por ele.
  await expect.poll(() => asked).toEqual(['beforeunload']);
  await expect(form.getByLabel('O que você quer fazer?')).toHaveValue(
    'Texto que não pode sumir',
  );

  // Guardado, recarregar não pergunta nada.
  await form.getByRole('button', { name: 'Criar missão', exact: true }).click();
  await expect(form).not.toBeVisible();
  await page.reload();
  expect(asked).toHaveLength(1);

  // Na revisão estratégica o texto fica na página: o menu também pergunta.
  await page.goto('/revisao-estrategica');
  await page.getByLabel('Nota curta').fill('Rascunho');
  const menu = page.getByRole('link', { name: 'Hoje', exact: true }).first();
  await menu.click();
  await expect.poll(() => asked).toEqual(['beforeunload', 'confirm']);
  await expect(page).toHaveURL(/\/revisao-estrategica$/);
  await expect(page.getByLabel('Nota curta')).toHaveValue('Rascunho');
  leave = true;
  await menu.click();
  await expect(page).toHaveURL('/');
});

test('missão de outro dia: "Fazer agora" traz para hoje e abre a execução', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-11-16T10:00:00-03:00'));
  const form = await create(page, 'Separar documentos');
  await form.getByRole('tab', { name: /Planejamento/ }).click();
  await form.getByRole('button', { name: 'Outra data' }).click();
  await form.getByLabel('Data planejada').fill('2026-11-20');
  await form.getByRole('button', { name: 'Criar missão', exact: true }).click();
  await expect(form).not.toBeVisible();
  await page.goto('/missao/1');
  await page.getByRole('button', { name: 'Fazer agora' }).click();
  await expect(page).toHaveURL(/\/executar\//);
  await expect(
    page.getByRole('heading', { name: 'Separar documentos' }),
  ).toBeVisible();
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Separar documentos' }),
  ).toBeVisible();
});

test('backup com um registro errado diz qual é e não muda nada', async ({
  page,
}) => {
  const form = await create(page, 'Ler dez páginas');
  await form.getByRole('button', { name: 'Criar missão', exact: true }).click();
  await expect(form).not.toBeVisible();
  await page.goto('/config');
  const downloading = page.waitForEvent('download');
  await page
    .getByRole('button', { name: 'Exportar dados', exact: true })
    .click();
  const path = await (await downloading).path();
  const data = JSON.parse(await readFile(path, 'utf8'));
  data.data.tasks[0].status = 'quase';
  await page.locator('input[type=file]').setInputFiles({
    name: 'editado.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  });
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('status de missão inválido');
  await expect(alert).toContainText('missões (tasks), id 1, “Ler dez páginas”');
  await expect(alert).toContainText('Nada foi importado');
  await page.goto('/missao/1');
  await expect(
    page.getByRole('heading', { name: 'Ler dez páginas' }),
  ).toBeVisible();
});

test('roda: foco é anunciado e área sem nota não vira zero', async ({
  page,
}) => {
  await page.goto('/roda');
  await expect(page.locator('.dot')).toHaveCount(0);
  const card = page.locator('.domain-card').first();
  await card.getByLabel('Em foco').check();
  await expect(page.getByRole('status')).toContainText('está em foco.');
  await card.getByLabel('Em foco').uncheck();
  await expect(page.getByRole('status')).toContainText('saiu do foco.');
});
