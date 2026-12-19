import { expect, test, type Page } from '@playwright/test';
import { openCapture } from './capture';
import { seed } from './project-board';

// Fase 6D, lote 6D-1: defeitos de foco, largura e navegação confirmados na
// reconciliação da auditoria (docs/FASE-6D.md).

async function createMission(page: Page, title: string) {
  await page.goto('/missoes');
  await page.getByRole('button', { name: 'Nova missão', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Uma nova missão' });
  await form.getByLabel('O que você quer fazer?').fill(title);
  await form.getByRole('button', { name: 'Criar missão', exact: true }).click();
  await expect(form).not.toBeVisible();
}

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test('a próxima missão tem espaço para o texto em janela média', async ({
  page,
}) => {
  await page.goto('/');
  const { field } = await openCapture(page);
  await field.fill('Pagar a conta de luz 15min');
  await field.press('Enter');
  const title = page.locator('#next-title');
  await expect(title).toHaveText('Pagar a conta de luz');
  for (const width of [761, 900, 1024, 1100, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    // Eram de 22 a 113 px, uma letra por linha.
    await expect
      .poll(async () => (await page.locator('.hero-copy').boundingBox())!.width)
      .toBeGreaterThan(170);
    expect((await title.boundingBox())!.height).toBeLessThan(110);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  }
});

test('com texto a 200% em 320 px, as telas não passam da largura', async ({
  page,
}) => {
  await createMission(page, 'Separar documentos');
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ['/missoes', '/roda', '/config']) {
    await page.goto(path);
    await expect(page.locator('main h1').first()).toBeVisible();
    await page.addStyleTag({ content: 'html{font-size:200%!important}' });
    await expect.poll(() => overflow(page), path).toBeLessThanOrEqual(0);
  }
});

test('Novo objetivo e Nova rotina recebem o foco e o devolvem ao cancelar', async ({
  page,
}) => {
  await page.goto('/evolucao?view=objetivos');
  const name = page.getByLabel('Nome do objetivo');
  await expect(name).toBeVisible();
  // Formulário que já estava na página não rouba o foco de quem chega.
  await expect(name).not.toBeFocused();
  await name.fill('Organizar a casa');
  await page.getByRole('button', { name: 'Criar objetivo' }).click();
  await expect(page).toHaveURL(/\?objetivo=/);
  await page.goto('/evolucao?view=objetivos');
  const newObjective = page.getByRole('button', { name: 'Novo objetivo' });
  await newObjective.focus();
  await page.keyboard.press('Enter');
  await expect(name).toBeFocused();
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(newObjective).toBeFocused();

  await page.goto('/missoes?view=routines');
  const newRoutine = page.getByRole('button', { name: 'Nova rotina' });
  await newRoutine.focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByLabel('Nome da rotina', { exact: true }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(newRoutine).toBeFocused();
});

test('"Voltar" devolve à tela de onde a missão foi aberta', async ({
  page,
}) => {
  await seed(page);
  await page.goto('/projetos/1');
  await page.getByRole('link', { name: 'Medir o quarto' }).first().click();
  await expect(page).toHaveURL(/\/missao\/\d+$/);
  await page.getByRole('link', { name: 'Voltar ao projeto' }).click();
  await expect(page).toHaveURL('/projetos/1');

  // Aberta direto pelo endereço, volta para a lista de missões.
  await page.getByRole('link', { name: 'Medir o quarto' }).first().click();
  await expect(page).toHaveURL(/\/missao\/\d+$/);
  await page.reload();
  await page.getByRole('link', { name: 'Voltar às missões' }).click();
  await expect(page).toHaveURL('/missoes');
});

test('a parte da Roda é escolhida na própria área', async ({ page }) => {
  await page.goto('/missoes?view=areas');
  await page
    .getByRole('textbox', { name: 'Nome da nova área' })
    .fill('Estudos');
  await page.getByRole('button', { name: 'Criar área' }).click();
  await page.getByRole('button', { name: 'Editar Estudos' }).click();
  await page
    .getByLabel('Parte da Roda da Vida (opcional)')
    .selectOption({ label: 'Conhecimento' });
  await page.getByRole('button', { name: 'Salvar área' }).click();
  await expect(page.getByText('Área atualizada.')).toBeVisible();

  await page.getByRole('button', { name: 'Editar Geral' }).click();
  await page
    .getByLabel('Parte da Roda da Vida (opcional)')
    .selectOption({ label: 'Casa e Ambiente' });
  await page.getByRole('button', { name: 'Salvar área' }).click();
  await expect(page.getByText('Geral atualizada.')).toBeVisible();

  await page.goto('/roda');
  await expect(
    page.locator('.domain-card').filter({ hasText: 'Conhecimento' }),
  ).toContainText('Estudos');
  await expect(
    page.locator('.domain-card').filter({ hasText: 'Casa e Ambiente' }),
  ).toContainText('Geral');
});

test('a revisão semanal tem um só conteúdo principal e títulos em ordem', async ({
  page,
}) => {
  await page.goto('/revisao-semanal');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('main')).toHaveCount(1);
  const levels = await page
    .locator('main :is(h1, h2, h3)')
    .evaluateAll((nodes) => nodes.map((node) => Number(node.tagName[1])));
  levels.forEach((level, index) =>
    expect(level).toBeLessThanOrEqual((levels[index - 1] ?? 0) + 1),
  );
});
