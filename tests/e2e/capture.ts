import { expect, type Page } from '@playwright/test';

/** O botão que abre "Adicionar missão": lateral ou, até 760 px, o "+". */
export function addButton(page: Page) {
  return page.viewportSize()!.width <= 760
    ? page
        .getByRole('navigation', { name: 'Navegação móvel' })
        .getByRole('button', { name: 'Adicionar missão' })
    : page
        .getByRole('complementary', { name: 'Navegação lateral' })
        .getByRole('button', { name: 'Adicionar missão' });
}

/**
 * Adicionar missão de qualquer tela (lote 6D-2): a janela que o botão da
 * lateral ou, até 760 px, o "+" abrem. Devolve só o que está nela, porque a
 * tela Sem dia ainda tem o próprio campo.
 */
export async function openCapture(page: Page) {
  const area = page.getByRole('dialog', { name: 'Adicionar missão' });
  if (!(await area.isVisible())) {
    const add = addButton(page);
    await expect(add).toBeEnabled();
    await add.click();
  }
  const field = area.getByRole('textbox');
  await expect(field).toBeVisible();
  return {
    area,
    field,
    preview: area.locator('.capture-preview'),
    notice: area.locator('.capture-notice'),
  };
}

/** Fecha a janela de adicionar, se estiver aberta. */
export async function closeCapture(page: Page) {
  const sheet = page.getByRole('dialog', { name: 'Adicionar missão' });
  if (await sheet.isVisible()) await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
}
