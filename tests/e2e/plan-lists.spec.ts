import { expect, test, type Page } from '@playwright/test';
import { closeCapture, openCapture } from './capture';
import { routineMenu } from './views';

// Lote 6D-3: Missões e Rotinas como listas. Dados sintéticos.

async function addMission(page: Page, text: string) {
  const { field, notice } = await openCapture(page);
  await field.fill(text);
  await field.press('Enter');
  await expect(notice).toContainText('Adicionada');
  await closeCapture(page);
}

async function addRoutine(page: Page, name: string, mission: string) {
  await page.goto('/missoes?view=routines');
  await page.getByRole('button', { name: 'Nova rotina', exact: true }).click();
  const form = page.locator('.routine-form');
  await form.getByLabel('Nome da rotina', { exact: true }).fill(name);
  await form.getByText('Adicionar missão existente', { exact: true }).click();
  await form
    .locator('.mission-results')
    .getByRole('button')
    .filter({ hasText: mission })
    .click();
  await form
    .getByRole('button', { name: 'Salvar rotina', exact: true })
    .click();
  await expect(form).not.toBeVisible();
}

test('Missões agrupa por dia, área e projeto e leva uma sem dia para hoje', async ({
  page,
}) => {
  await page.goto('/missoes');
  await addMission(page, 'Regar as plantas');
  await page.goto('/missoes?view=semdia');
  await addMission(page, 'Comprar presente');
  await page.goto('/missoes');

  const groups = page.locator('.area-group h3');
  await expect(groups).toHaveText([/^Hoje/, /^Sem dia/]);
  const by = page.getByRole('group', { name: 'Agrupar por' });
  await by.getByRole('button', { name: 'Área', exact: true }).click();
  await expect(groups).toHaveText([/^Geral/]);
  await by.getByRole('button', { name: 'Projeto', exact: true }).click();
  await expect(groups).toHaveCount(1);
  await by.getByRole('button', { name: 'Dia', exact: true }).click();

  const row = page.locator('.mission-row').filter({ hasText: 'Comprar' });
  await row.getByRole('button', { name: /hoje/i }).first().click();
  await expect(groups).toHaveText([/^Hoje/]);
  await expect(page.locator('.mission-row')).toHaveCount(2);
});

test('Rotinas pausa e reativa pelo ⋯, e vincula a um objetivo sem perder o foco', async ({
  page,
}) => {
  await page.goto('/evolucao?view=objetivos');
  await page.getByLabel('Nome do objetivo').fill('Ter mais disposição');
  await page.getByRole('button', { name: 'Criar objetivo' }).click();
  await expect(page.locator('article.objective')).toBeVisible();
  await addMission(page, 'Alongar');
  await addRoutine(page, 'Manhã', 'Alongar');

  const heading = page.locator('.list-heading');
  const routine = page.locator('.routine-card').filter({ hasText: 'Manhã' });
  await expect(heading).toContainText('1 ativa');
  await routineMenu(routine, 'Pausar rotina');
  await expect(heading).toContainText('1 pausada');
  await expect(
    routine.getByRole('button', { name: 'Opções de Manhã' }),
  ).toBeFocused();
  await routineMenu(routine, 'Ativar rotina');
  await expect(heading).not.toContainText('pausada');

  // O botão e a escolha ocupam o mesmo lugar: o foco acompanha.
  const link = routine.getByRole('button', { name: 'Vincular a um objetivo' });
  await link.focus();
  await page.keyboard.press('Enter');
  const choice = routine.getByLabel('Objetivo', { exact: true });
  await expect(choice).toBeFocused();
  await routine.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(link).toBeFocused();
  await link.click();
  await choice.selectOption({ label: 'Ter mais disposição' });
  await routine.getByRole('button', { name: 'Vincular', exact: true }).click();
  await expect(
    routine.getByRole('link', { name: 'Ter mais disposição' }),
  ).toBeVisible();
  await expect(
    routine.getByRole('button', { name: 'Trocar objetivo' }),
  ).toBeFocused();
});
