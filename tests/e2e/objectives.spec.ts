import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Fase 2b: objetivo → projeto → avaliação, gravado nas tabelas do schema 7,
// com navegação nos dois sentidos e o objetivo no backup formato 5.

async function exportBackup(page: Page) {
  await page.goto('/config');
  const downloading = page.waitForEvent('download');
  await page
    .getByRole('button', { name: 'Exportar dados', exact: true })
    .click();
  return JSON.parse(
    await readFile((await (await downloading).path())!, 'utf8'),
  );
}

test('objetivo só com nome, projeto criado já vinculado, avaliação e caminho de volta', async ({
  page,
}) => {
  await page.goto('/evolucao');
  await expect(
    page.getByRole('heading', { name: 'Objetivos', exact: true }),
  ).toBeVisible();
  await page.getByLabel('Nome do objetivo').fill('Organizar a casa');
  await page.getByRole('button', { name: 'Criar objetivo' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Organizar a casa' }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\?objetivo=/);

  await page
    .getByRole('button', { name: '+ Criar projeto para este objetivo' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Novo projeto' });
  await dialog.getByLabel('Nome do projeto').fill('Destralhar o quarto');
  await dialog.getByRole('button', { name: 'Criar projeto' }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Projeto criado e vinculado a este objetivo.' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Avaliar resultado' }).click();
  await page.getByLabel('Avançou').check();
  await page
    .getByLabel('O que muda a partir daqui')
    .fill('Um cômodo por fim de semana');
  await page.getByRole('button', { name: 'Registrar avaliação' }).click();
  const history = page.locator('.objective-history');
  await expect(history).toContainText('Avançou');
  await expect(history).toContainText('Um cômodo por fim de semana');

  // Persistência real: recarregar mantém tudo.
  await page.reload();
  await expect(history).toContainText('Um cômodo por fim de semana');

  // Caminho de volta: o projeto diz a que objetivo serve.
  await page.goto('/projetos');
  await page
    .getByRole('link', { name: 'Destralhar o quarto', exact: true })
    .click();
  const serves = page.locator('.objective-link');
  await expect(serves).toContainText('Serve a');
  await serves.getByRole('link', { name: 'Organizar a casa' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Organizar a casa' }),
  ).toBeVisible();

  const backup = await exportBackup(page);
  expect(backup.meta.formatVersion).toBe(5);
  expect(backup.data.objectives).toHaveLength(1);
  expect(backup.data.objectiveLinks).toEqual([
    expect.objectContaining({ kind: 'project' }),
  ]);
  expect(backup.data.objectiveReviews).toEqual([
    expect.objectContaining({
      assessment: 'avancou',
      adjustment: 'Um cômodo por fim de semana',
    }),
  ]);
});

async function captureMission(page: Page, title: string) {
  await page.goto('/missoes?view=semdia');
  await page
    .getByLabel('Capturar uma missão', { exact: true })
    .first()
    .fill(title);
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('status').filter({ hasText: title }).first(),
  ).toBeVisible();
}

test('do objetivo ao dia e à revisão semanal, com o ajuste no histórico', async ({
  page,
}) => {
  // Segunda-feira: o próximo dia ainda é da mesma semana.
  await page.clock.setFixedTime(new Date('2026-11-16T10:00:00-03:00'));
  await captureMission(page, 'Comprar tênis');
  await page.goto('/evolucao');
  await page.getByLabel('Nome do objetivo').fill('Correr 10 km');
  await page.getByRole('button', { name: 'Criar objetivo' }).click();
  await page
    .getByLabel('Missão avulsa', { exact: true })
    .selectOption({ label: 'Comprar tênis' });
  await page.getByRole('button', { name: 'Vincular', exact: true }).click();
  const mission = page.locator('.objective-row--task');
  await expect(mission).toContainText('sem dia');

  // Um dia da semana, e depois hoje, sem sair da página.
  await page
    .getByRole('button', { name: 'Pôr na semana: Comprar tênis' })
    .click();
  await page.getByRole('button', { name: /^Amanhã/ }).click();
  await expect(mission).toContainText('17 de nov');
  await page.getByRole('button', { name: 'Pôr no dia: Comprar tênis' }).click();
  await expect(mission).toContainText('já está no dia de hoje');

  // A missão diz a que objetivo serve.
  await mission.getByRole('link', { name: 'Comprar tênis' }).click();
  await expect(page.locator('.objective-link')).toContainText('Correr 10 km');

  await page.goto('/revisao-semanal');
  await page.getByRole('button', { name: 'Pular este passo' }).click();
  await page.getByRole('button', { name: 'Pular este passo' }).click();
  const review = page.getByRole('region', { name: 'Objetivos' });
  await expect(review).toContainText('sem avaliação');
  await expect(review).toContainText('já está no dia de hoje');
  await review
    .getByRole('button', { name: 'Avaliar resultado: Correr 10 km' })
    .click();
  await review.getByLabel('Recuou').check();
  await review
    .getByLabel('O que muda a partir daqui')
    .fill('Voltar para três treinos curtos');
  await review.getByRole('button', { name: 'Registrar avaliação' }).click();
  await expect(review).toContainText('Recuou em 16/11');
  // O foco volta ao botão que abriu a ficha.
  await expect(
    review.getByRole('button', { name: 'Avaliar resultado: Correr 10 km' }),
  ).toBeFocused();

  await review.getByRole('link', { name: 'Correr 10 km' }).click();
  await expect(page.locator('.objective-history')).toContainText(
    'Voltar para três treinos curtos',
  );
});

test('na camada Desligada a página do objetivo não mostra termos de jogo', async ({
  page,
}) => {
  await page.goto('/config');
  await page.getByText('Desligada', { exact: true }).click();
  await page.goto('/evolucao');
  await page.getByLabel('Nome do objetivo').fill('Dormir melhor');
  await page.getByRole('button', { name: 'Criar objetivo' }).click();
  const article = page.locator('article.objective');
  await expect(article).toBeVisible();
  await expect(article).not.toContainText(/\bXP\b|ouro|comida|recompensa/i);
});
