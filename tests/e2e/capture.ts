import { expect, type Page } from '@playwright/test';

/**
 * Adicionar missão de qualquer tela (lote 6D-2): campo do topo ou, até 760 px,
 * a folha do "+". Devolve só o que está à vista, porque a tela Sem dia ainda
 * tem o próprio campo.
 */
export async function openCapture(page: Page) {
  const mobile = page.viewportSize()!.width <= 760;
  const area = mobile
    ? page.getByRole('dialog', { name: 'Adicionar missão' })
    : page.getByRole('region', { name: 'Adicionar missão' });
  if (mobile && !(await area.isVisible())) {
    const add = page
      .getByRole('navigation', { name: 'Navegação móvel' })
      .getByRole('button', { name: 'Adicionar missão' });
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

/** Fecha a folha do celular; no desktop não há o que fechar. */
export async function closeCapture(page: Page) {
  const sheet = page.getByRole('dialog', { name: 'Adicionar missão' });
  if (await sheet.isVisible()) await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
}
