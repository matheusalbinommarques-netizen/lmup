import { expect, test, type Page } from '@playwright/test';
import { expectNoPageOverflow } from './layout-guards';

// Fase 5, lote 5D (§8.7.5): opcional, sem data certa e sem cobrança.
async function open(page: Page, day = '2026-11-16') {
  await page.clock.setFixedTime(new Date(`${day}T10:00:00-03:00`));
  await page.goto('/evolucao');
  await expect(
    page.getByRole('region', { name: 'Revisão semanal' }),
  ).toBeVisible();
}

test('guardar, corrigir, apagar com volta e ser lembrado uma vez por mês', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('link', { name: 'Revisão estratégica →' }).click();
  await expect(
    page.getByRole('heading', { name: 'Revisão estratégica', level: 1 }),
  ).toBeVisible();
  await page.getByLabel('Nota curta').fill('Menos projetos ao mesmo tempo.');
  await page.getByRole('button', { name: 'Guardar nota' }).click();
  const notes = page.getByRole('region', {
    name: 'O que fica para o próximo período?',
  });
  await expect(notes).toContainText('Nota guardada.');
  await expect(notes.getByRole('listitem')).toHaveCount(1);

  await notes.getByRole('button', { name: 'Corrigir' }).click();
  await expect(page.getByLabel('Corrigir a nota')).toBeFocused();
  await page.getByLabel('Corrigir a nota').fill('Um projeto por vez.');
  await page.getByRole('button', { name: 'Guardar correção' }).click();
  await expect(notes.getByRole('listitem')).toContainText(
    'Um projeto por vez.',
  );

  await notes.getByRole('button', { name: 'Apagar' }).click();
  await expect(notes.getByRole('listitem')).toHaveCount(0);
  await notes.getByRole('button', { name: 'Desfazer' }).click();
  await expect(notes.getByRole('listitem')).toContainText(
    'Um projeto por vez.',
  );

  await page.getByRole('radio', { name: 'Todo mês' }).check();
  await expect(
    page.getByText('Lembrete ligado. Sem notificação.'),
  ).toBeVisible();

  // Só uma linha na Evolução, depois do período, sem contar atraso.
  await open(page, '2026-12-10');
  await expect(page.getByText('Você pediu para lembrar')).toHaveCount(0);
  await open(page, '2027-02-10');
  const line = page.getByText('Você pediu para lembrar');
  await expect(line).toBeVisible();
  await expect(line).not.toContainText(/\d/);
  await page.getByRole('link', { name: 'fazer a revisão estratégica' }).click();
  await page.getByLabel('Nota curta').fill('Seguir assim.');
  await page.getByRole('button', { name: 'Guardar nota' }).click();
  await expect(notes.getByRole('listitem')).toHaveCount(2);
  await page.goto('/evolucao');
  await expect(
    page.getByRole('link', { name: 'Revisão estratégica →' }),
  ).toBeVisible();
});

test('320 px com texto a 200%: sem transbordo', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await open(page);
  await page.goto('/revisao-estrategica');
  await expect(page.getByLabel('Nota curta')).toBeVisible();
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  await expectNoPageOverflow(page, 'revisão estratégica');
});
