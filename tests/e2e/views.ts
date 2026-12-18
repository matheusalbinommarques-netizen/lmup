import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Trocar de lista pela navegação (lote 6D-3: as abas de Missões saíram): a
 * lateral ou, até 760 px, a janela Planejar da barra.
 */
export async function openPlan(page: Page, name: 'Missões' | 'Rotinas') {
  if (page.viewportSize()!.width <= 760) {
    // A trilha só existe dentro de Planejar; a barra abre a janela de lá.
    await page
      .getByRole('navigation', { name: 'Navegação móvel' })
      .getByRole('button', { name: 'Planejar' })
      .click();
    await page
      .getByRole('dialog', { name: 'Planejar' })
      .getByRole('link', { name: new RegExp(`^${name}`) })
      .click();
  } else
    await page
      .getByRole('navigation', { name: 'Navegação principal' })
      .getByRole('link', { name, exact: true })
      .click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

/** Áreas, Sem dia e o resto que não tem destino próprio, no ⋯ de Missões. */
export async function openMissionTool(page: Page, name: string | RegExp) {
  await page
    .getByRole('button', { name: 'Ferramentas de missões', exact: true })
    .click();
  const menu = page.getByRole('dialog', {
    name: 'Menu: Ferramentas de missões',
  });
  await menu
    .getByRole('link', { name })
    .or(menu.getByRole('button', { name }))
    .click();
}

/** Uma ação do ⋯ de uma rotina da lista. */
export async function routineMenu(card: Locator, name: string) {
  await card.getByRole('button', { name: /^Opções de / }).click();
  await card.getByRole('button', { name, exact: true }).click();
}
