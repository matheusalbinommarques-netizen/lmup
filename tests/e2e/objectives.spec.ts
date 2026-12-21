import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { closeCapture, openCapture } from './capture';
import { expectFits } from './layout-guards';

// Fase 2b: objetivo → projeto → avaliação, gravado nas tabelas do schema 7,
// com navegação nos dois sentidos e o objetivo no backup formato 5.

const link = async (page: Page, action: string) => {
  await page
    .getByRole('button', { name: 'Vincular algo a este objetivo' })
    .click();
  await page.getByRole('button', { name: action, exact: true }).click();
};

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
  await page.goto('/evolucao?view=objetivos');
  await expect(
    page.getByRole('heading', { name: 'Objetivos', level: 1 }),
  ).toBeVisible();
  await page.getByLabel('Nome do objetivo').fill('Organizar a casa');
  await page.getByRole('button', { name: 'Criar objetivo' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Organizar a casa' }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\?objetivo=/);

  await link(page, 'Criar projeto…');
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

  // O aviso deve aparecer antes do download e descrever a cópia confirmada.
  await page.getByText('Voltar para a versão anterior do app').click();
  const previous = page.getByRole('button', {
    name: 'Exportar dados atuais para a versão anterior',
  });
  const prompt = page.getByRole('dialog', {
    name: 'Exportar no formato anterior?',
  });
  const downloads: string[] = [];
  page.on('download', (file) => downloads.push(file.suggestedFilename()));
  await previous.click();
  await expect(prompt).toContainText('1 objetivo, 1 vínculo e 1 avaliação');
  await prompt.getByRole('button', { name: 'Cancelar' }).click();
  await expect(prompt).toBeHidden();
  await previous.click();
  await expect(prompt).toBeVisible();
  expect(downloads).toEqual([]);
  const downloading = page.waitForEvent('download');
  await prompt.getByRole('button', { name: 'Baixar formato 4' }).click();
  const old = await readFile((await (await downloading).path())!, 'utf8');
  expect(JSON.parse(old).meta.formatVersion).toBe(4);
  expect(old).not.toContain('Um cômodo por fim de semana');
  expect(old).not.toContain('Organizar a casa');
  expect(old).toContain('Destralhar o quarto');
  expect((await exportBackup(page)).data.objectives).toHaveLength(1);
});

async function captureMission(page: Page, title: string) {
  await page.goto('/missoes?view=semdia');
  const { field, notice } = await openCapture(page);
  await field.fill(title);
  await field.press('Enter');
  await expect(notice).toContainText(title);
  await closeCapture(page);
}

test('do objetivo ao dia e à revisão semanal, com o ajuste no histórico', async ({
  page,
}) => {
  // Segunda-feira: o próximo dia ainda é da mesma semana.
  await page.clock.setFixedTime(new Date('2026-11-16T10:00:00-03:00'));
  await captureMission(page, 'Comprar tênis');
  await page.goto('/evolucao?view=objetivos');
  await page.getByLabel('Nome do objetivo').fill('Correr 10 km');
  await page.getByRole('button', { name: 'Criar objetivo' }).click();
  await link(page, 'Missão avulsa…');
  // A escolha abre logo abaixo e já recebe o foco.
  await expect(page.getByLabel('Missão avulsa', { exact: true })).toBeFocused();
  await page
    .getByLabel('Missão avulsa', { exact: true })
    .selectOption({ label: 'Comprar tênis' });
  await page.getByRole('button', { name: 'Vincular', exact: true }).click();
  const mission = page.locator('.objective-row--task');
  await expect(
    mission.getByRole('button', { name: 'Pôr no dia: Comprar tênis' }),
  ).toBeVisible();

  // Um dia da semana, e depois hoje, sem sair da página.
  await page
    .getByRole('button', { name: 'Pôr na semana: Comprar tênis' })
    .click();
  await page.getByRole('button', { name: /^Amanhã/ }).click();
  const day = (text: string) =>
    mission.getByRole('button', { name: `Dia de Comprar tênis: ${text}` });
  await expect(day('Amanhã')).toBeVisible();
  await day('Amanhã').click();
  await page.getByRole('button', { name: /^Hoje/ }).click();
  await expect(day('Hoje')).toBeVisible();

  // A missão diz a que objetivo serve.
  await mission.getByRole('link', { name: 'Comprar tênis' }).click();
  await expect(page.locator('.objective-link')).toContainText('Correr 10 km');

  await page.goto('/revisao-semanal');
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
  await page.goto('/evolucao?view=objetivos');
  await page.getByLabel('Nome do objetivo').fill('Dormir melhor');
  await page.getByRole('button', { name: 'Criar objetivo' }).click();
  const article = page.locator('article.objective');
  await expect(article).toBeVisible();
  await expect(article).not.toContainText(/\bXP\b|ouro|comida|recompensa/i);
});

test('lista de objetivos: os três números lado a lado e as ações no ⋯', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-11-16T10:00:00-03:00'));
  await page.goto('/evolucao?view=objetivos');
  for (const name of ['Dormir melhor', 'Falar inglês']) {
    if (name === 'Falar inglês')
      await page.getByRole('button', { name: 'Novo objetivo' }).click();
    await page.getByLabel('Nome do objetivo').fill(name);
    await page.getByRole('button', { name: 'Criar objetivo' }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await page
      .getByRole('main')
      .getByRole('link', { name: 'Objetivos', exact: true })
      .click();
  }
  const row = page.locator('[data-objective]').filter({
    has: page.getByRole('link', { name: 'Dormir melhor', exact: true }),
  });
  await expect(page.locator('[data-objective]')).toHaveCount(2);
  await expect(row).toContainText('nada registrado');
  await expect(row).toContainText('nada vinculado ainda');
  await expect(row).toContainText('sem avaliação');

  const more = row.getByRole('button', {
    name: 'Mais ações para Dormir melhor',
  });
  await more.click();
  await row.getByRole('button', { name: 'Avaliar resultado' }).click();
  await row.getByLabel('Avançou').check();
  await row.getByRole('button', { name: 'Registrar avaliação' }).click();
  await expect(row).toContainText('Avançou');
  await expect(more).toBeFocused();

  await more.click();
  await row.getByRole('button', { name: 'Pausar objetivo' }).click();
  await expect(row).toContainText('pausado');
  // O resumo da Evolução conta só o que foi avaliado.
  await page.goto('/evolucao');
  await expect(page.getByText('1 avançou', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'de 2 objetivos' }),
  ).toBeVisible();
  await expectFits(page);
});

test('encerrar, reativar e excluir ficam no menu, e os vínculos continuam', async ({
  page,
}) => {
  await captureMission(page, 'Comprar tênis');
  await page.goto('/evolucao?view=objetivos');
  await page.getByLabel('Nome do objetivo').fill('Correr 10 km');
  await page.getByRole('button', { name: 'Criar objetivo' }).click();
  await link(page, 'Missão avulsa…');
  await page
    .getByLabel('Missão avulsa', { exact: true })
    .selectOption({ label: 'Comprar tênis' });
  await page.getByRole('button', { name: 'Vincular', exact: true }).click();
  const mission = page.locator('.objective-row--task');
  await expect(mission).toBeVisible();
  await page
    .getByRole('button', { name: 'Pausar ou encerrar o objetivo' })
    .click();
  await page.getByRole('button', { name: 'Encerrar sem alcançar' }).click();
  await expect(page.locator('.list-heading')).toContainText('encerrado');
  await expect(mission).toBeVisible();
  await page.getByRole('button', { name: 'Reativar objetivo' }).click();
  await expect(page.locator('.list-heading')).not.toContainText('encerrado');

  await mission
    .getByRole('button', { name: 'Mais ações para Comprar tênis' })
    .click();
  await page.getByRole('button', { name: 'Desvincular Comprar tênis' }).click();
  await expect(mission).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Pausar ou encerrar o objetivo' })
    .click();
  await page.getByRole('button', { name: 'Excluir…' }).click();
  await page.getByRole('button', { name: 'Excluir objetivo' }).click();
  await expect(page).toHaveURL(/view=objetivos/);
  await expect(page.locator('[data-objective]')).toHaveCount(0);
});
