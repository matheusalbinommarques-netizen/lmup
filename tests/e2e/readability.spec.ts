import { expect, test, type Page } from '@playwright/test';
import { closeCapture, openCapture } from './capture';

// Fase 6, lote 6B (§8.8): ler e operar sem esforço.
async function mission(page: Page, title: string) {
  await page.goto('/');
  const { field } = await openCapture(page);
  await field.fill(title);
  await field.press('Enter');
  await closeCapture(page);
  await expect(
    page.getByRole('button', { name: title, exact: true }),
  ).toBeVisible();
}

test('nenhum texto abaixo de 12 px, e títulos decorativos só a partir de 22 px', async ({
  page,
}) => {
  await mission(page, 'Ler dez páginas');
  for (const route of [
    '/',
    '/missoes',
    '/missoes?view=agenda',
    '/missoes?view=routines',
    '/missoes?view=areas',
    '/evolucao',
    '/indicadores',
    '/roda',
    '/projetos',
    '/config',
  ]) {
    await page.goto(route);
    await expect(page.locator('main h1, main h2').first()).toBeVisible();
    const found = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('main *')]
        .filter((element) => {
          const own = [...element.childNodes].some(
            (node) => node.nodeType === 3 && node.textContent?.trim(),
          );
          const box = element.getBoundingClientRect();
          return (
            own && box.width > 1 && box.height > 1 && !element.closest('svg')
          );
        })
        .flatMap((element) => {
          const style = getComputedStyle(element);
          const size = parseFloat(style.fontSize);
          const serif = /Cormorant/i.test(style.fontFamily.split(',')[0]);
          return size < 12 || (serif && size < 22)
            ? [`${element.textContent?.trim().slice(0, 40)}: ${size}px`]
            : [];
        }),
    );
    expect(found, route).toEqual([]);
  }
});

test('botão desabilitado parece desabilitado', async ({ page }) => {
  await page.goto('/revisao-estrategica');
  const save = page.getByRole('button', { name: 'Guardar nota' });
  await expect(save).toBeDisabled();
  await expect(save).toHaveCSS('opacity', '0.5');
  await page.getByLabel('Nota curta').fill('Seguir assim.');
  await expect(save).toBeEnabled();
  await expect(save).toHaveCSS('opacity', '1');
});

test('o aviso de conclusão não tampa a captura', async ({ page }) => {
  await mission(page, 'Regar as plantas');
  await page
    .getByRole('button', { name: 'Concluir Regar as plantas', exact: true })
    .click();
  const toast = page.locator('.undo-toast');
  await expect(toast).toBeVisible();
  // O campo do topo ou, no celular, o "+" que abre a folha.
  const add =
    page.viewportSize()!.width <= 760
      ? page
          .getByRole('navigation', { name: 'Navegação móvel' })
          .getByRole('button', { name: 'Adicionar missão' })
      : (await openCapture(page)).field;
  const overlap = await add.evaluate((element) => {
    const a = document.querySelector('.undo-toast')!.getBoundingClientRect();
    const b = element.getBoundingClientRect();
    return (
      a.left < b.right &&
      b.left < a.right &&
      a.top < b.bottom &&
      b.top < a.bottom
    );
  });
  expect(overlap).toBe(false);
});

test('cronômetro ligado mostra o tempo no Hoje e leva de volta', async ({
  page,
}) => {
  await mission(page, 'Estudar inglês');
  await page
    .getByRole('button', { name: 'Estudar inglês', exact: true })
    .click();
  await page.getByRole('button', { name: 'Ligar cronômetro' }).click();
  await page.goto('/');
  const badge = page.getByRole('button', {
    name: 'Cronômetro contando: voltar para Estudar inglês',
  });
  await expect(badge).toContainText(/\d\d:\d\d/);
  const before = await badge.innerText();
  await expect(badge).not.toHaveText(before, { timeout: 4000 });
  await badge.click();
  await expect(page).toHaveURL(/\/executar\//);
});
