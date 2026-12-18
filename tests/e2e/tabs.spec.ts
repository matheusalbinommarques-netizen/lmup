import { expect, test } from '@playwright/test';
import { addButton } from './capture';

// D04: abas não são ações. Dados sintéticos em contexto descartável.
test('abas de Missões têm papel de aba, setas do teclado e visual distinto da ação', async ({
  page,
}) => {
  await page.goto('/missoes');
  // Lote 6D-3: Semana, Rotinas e Missões são destinos da navegação; as abas
  // que ficam são os estados da lista.
  await expect(
    page.getByRole('tablist', { name: 'Visualização das missões' }),
  ).toHaveCount(0);
  const status = page.getByRole('tablist', { name: 'Agenda de missões' });
  const pending = status.getByRole('tab', { name: 'Pendentes', exact: true });
  const done = status.getByRole('tab', { name: 'Concluídas', exact: true });
  const all = status.getByRole('tab', { name: 'Todas', exact: true });
  await expect(pending).toHaveAttribute('aria-selected', 'true');
  // Roving tabindex: só a aba selecionada entra na ordem do Tab.
  await expect(status.locator('[role="tab"][tabindex="0"]')).toHaveCount(1);

  await pending.focus();
  await page.keyboard.press('ArrowRight');
  await expect(done).toBeFocused();
  await expect(done).toHaveAttribute('aria-selected', 'true');
  await expect(pending).toHaveAttribute('aria-selected', 'false');
  await page.keyboard.press('End');
  await expect(all).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(pending).toBeFocused();
  await expect(pending).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Home');
  await expect(pending).toHaveAttribute('aria-selected', 'true');

  // A aba selecionada não usa o gradiente do botão de ação.
  const [tabFill, actionFill] = await Promise.all([
    pending.evaluate((node) => getComputedStyle(node).backgroundImage),
    addButton(page).evaluate((node) => getComputedStyle(node).backgroundImage),
  ]);
  expect(actionFill).toContain('gradient');
  expect(tabFill).toBe('none');
});
