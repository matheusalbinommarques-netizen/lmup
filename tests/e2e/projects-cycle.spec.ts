import { expect, test, type Page } from '@playwright/test';
import { expectFits } from './layout-guards';
import { row, seed } from './project-board';

// Fase 4, lote 4B (§8.6.3): pausar, retomar, marcar, esperar e encerrar.
const dialog = (page: Page) => page.getByRole('dialog');
const menu = async (page: Page, project: string, action: string) => {
  await row(page, project)
    .getByRole('button', { name: `Mais ações para ${project}` })
    .click();
  await page.getByRole('button', { name: action, exact: true }).click();
};

test('pausar tira do Hoje o que foi confirmado; retomar devolve', async ({
  page,
}) => {
  await seed(page);
  await menu(page, 'Festa da Lia', 'Pausar…');
  await expect(dialog(page)).toContainText('1 atividade tem dia');
  await expect(dialog(page)).toContainText('Mandar os convites');
  await expect(
    dialog(page).getByLabel('Tirar do dia e deixar em Sem dia'),
  ).toBeChecked();
  await expectFits(page);
  await dialog(page)
    .getByLabel('Lembrar de retomar em (opcional)')
    .fill('2026-11-18');
  await dialog(page).getByRole('button', { name: 'Pausar projeto' }).click();
  await expect(page.getByRole('status')).toContainText(
    'Projeto pausado. 1 atividade foi para Sem dia.',
  );
  await expect(row(page, 'Festa da Lia')).toHaveCount(0);

  // Desfazer devolve o projeto e o dia de uma vez.
  await page.getByRole('button', { name: 'Desfazer', exact: true }).click();
  await expect(row(page, 'Festa da Lia')).toContainText('Hoje');

  await menu(page, 'Festa da Lia', 'Pausar…');
  await dialog(page)
    .getByLabel('Lembrar de retomar em (opcional)')
    .fill('2026-11-18');
  await dialog(page).getByRole('button', { name: 'Pausar projeto' }).click();
  await expect(row(page, 'Festa da Lia')).toHaveCount(0);
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Plano do dia (0 missões)' }),
  ).toBeVisible();

  // No dia combinado só aparece o lembrete; nada voltou sozinho.
  await page.clock.setFixedTime(new Date('2026-11-18T09:00:00-03:00'));
  await page.goto('/projetos');
  await expect(
    page.getByText(/Você queria retomar\s+Festa da Lia/),
  ).toContainText('hoje');
  await page.getByRole('button', { name: 'Retomar Festa da Lia' }).click();
  // O dia 16 já passou: a atividade fica sem dia, e não atrasada.
  await expect(row(page, 'Festa da Lia')).toContainText('Escolher dia');
  await expect(page.getByText(/Você queria retomar/)).toHaveCount(0);
});

test('o que espera deixa de ser a próxima ação, e o marco aparece na Semana', async ({
  page,
  isMobile,
}) => {
  await seed(page);
  await expect(row(page, 'Reformar o quarto')).toContainText('Medir o quarto');
  await page.getByRole('link', { name: 'Reformar o quarto' }).click();
  await page
    .getByRole('button', { name: 'Mais ações para Medir o quarto' })
    .click();
  await page.getByRole('button', { name: 'Esperando por…' }).click();
  await dialog(page).getByRole('button', { name: 'Marcar espera' }).click();
  await expect(dialog(page).getByRole('alert')).toContainText(
    'Diga o que você espera',
  );
  await dialog(page).getByLabel('Esperando', { exact: true }).fill('a trena');
  await dialog(page).getByLabel('Conferir em (opcional)').fill('2026-11-18');
  await dialog(page).getByRole('button', { name: 'Marcar espera' }).click();
  await expect(
    page.getByText('Esperando a trena · conferir quarta, 18 nov.'),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Continuar: Pintar a parede' }),
  ).toBeVisible();

  // Marco opcional, dentro da etapa.
  await page.getByRole('button', { name: 'Editar projeto' }).click();
  await dialog(page).getByText('Marco desta etapa').first().click();
  await dialog(page).getByLabel('Data do marco').first().fill('2026-11-19');
  await dialog(page)
    .getByLabel('O que fica pronto')
    .first()
    .fill('Medidas anotadas');
  await expectFits(page);
  await dialog(page).getByRole('button', { name: 'Salvar projeto' }).click();
  await expect(
    page.getByText('Marco 19 nov., em 3 dias: Medidas anotadas'),
  ).toBeVisible();

  await page.goto('/projetos');
  await expect(row(page, 'Reformar o quarto')).toContainText(
    'Esperando a trena',
  );
  await expect(row(page, 'Reformar o quarto')).toContainText(
    'Medidas anotadas',
  );
  await page.goto('/missoes?view=agenda');
  const thursday = page.locator('[data-day="2026-11-19"]');
  await expect(thursday).toBeVisible();
  if (isMobile) await thursday.locator('.fold-toggle').click();
  await expect(
    thursday.getByRole('link', { name: /Marco: Medidas anotadas/ }),
  ).toHaveAttribute('href', '/projetos/1');

  // Chegou: volta a ser a próxima.
  await page.goto('/projetos/1');
  await page.getByRole('button', { name: 'Já chegou' }).click();
  await expect(
    page.getByRole('link', { name: 'Continuar: Medir o quarto' }),
  ).toBeVisible();
});

test('deixar de lado não conclui nada e tem volta', async ({ page }) => {
  await seed(page);
  await menu(page, 'Festa da Lia', 'Deixar de lado…');
  await expect(dialog(page)).toContainText(
    '2 atividades por fazer serão arquivadas',
  );
  await dialog(page)
    .getByLabel('Por que parou? (opcional)')
    .fill('A festa mudou de ano');
  await dialog(page).getByRole('button', { name: 'Deixar de lado' }).click();
  await expect(page.getByRole('status')).toContainText('foi deixado de lado');
  await page.getByRole('button', { name: 'Encerrados 1' }).click();
  await expect(page.getByText('Deixado de lado em 16 nov.')).toBeVisible();
  await expect(page.getByText('A festa mudou de ano')).toBeVisible();
  await page.getByRole('link', { name: 'Festa da Lia' }).click();
  await expect(
    page.getByText('2 atividades arquivadas voltam se você retomar o projeto.'),
  ).toBeVisible();
  await expectFits(page);
  await page.getByRole('button', { name: 'Retomar projeto' }).click();
  await expect(
    page.getByRole('link', { name: 'Continuar: Mandar os convites' }),
  ).toBeVisible();
  await expect(page.getByText('0 de 2 atividades concluídas')).toBeVisible();
});

test('encerrar guarda o que resultou e o que se aprendeu', async ({ page }) => {
  await seed(page);
  await page.getByRole('link', { name: 'Fotos da família' }).click();
  await page
    .getByRole('button', { name: 'Pausar ou encerrar o projeto' })
    .click();
  await page
    .getByRole('button', { name: 'Encerrar com resultado alcançado' })
    .click();
  await dialog(page)
    .getByLabel('O que resultou (opcional)')
    .fill('Álbum pronto');
  await dialog(page).getByRole('button', { name: 'Encerrar projeto' }).click();
  const kept = page.getByRole('region', { name: 'O que ficou deste projeto' });
  await expect(kept).toContainText('Álbum pronto');
  await kept.getByRole('button', { name: 'Editar' }).click();
  await kept.getByLabel('O que aprendi').fill('Separar por década antes');
  await kept.getByRole('button', { name: 'Salvar' }).click();
  await expect(kept).toContainText('Separar por década antes');
  await expect(kept).toContainText('Álbum pronto');
});
