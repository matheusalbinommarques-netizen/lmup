import { expect, test, type Page } from '@playwright/test';
import { openAttention } from './attention';
import { expectFits } from './layout-guards';
import { names, row, seed } from './project-board';

// Fase 4, lote 4C (§8.6.4): o que merece atenção e por que a próxima missão.
const item = (page: Page, project: string) =>
  page.locator('[data-attention]').filter({
    has: page.getByRole('link', { name: project, exact: true }),
  });
const dialog = (page: Page) => page.getByRole('dialog');

test('a lista de atenção mostra o motivo, põe no dia e respeita "Agora não"', async ({
  page,
}) => {
  await seed(page);
  const order = await names(page);
  await openAttention(page);
  await expect(page.locator('[data-attention]')).toHaveCount(2);
  const room = item(page, 'Reformar o quarto');
  await expect(room).toContainText('Prazo sexta, 20 nov.; 3 h sem dia até lá');
  await expect(room).toContainText('Começar por: Medir o quarto');
  await expect(item(page, 'Festa da Lia')).toContainText('2 h sem dia até lá');
  await expectFits(page);

  // Pôr no dia, com desfazer.
  await room
    .getByRole('button', { name: 'Pôr no dia: Medir o quarto' })
    .click();
  await room.getByRole('button', { name: /^Amanhã/ }).click();
  await expect(
    page.getByText('“Medir o quarto” foi para Amanhã.'),
  ).toBeVisible();
  await expect(room).toContainText('2 h sem dia até lá');
  await page.getByRole('button', { name: 'Desfazer', exact: true }).click();
  await expect(room).toContainText('3 h sem dia até lá');

  // Agora não: some, dá para desfazer, e continua assim depois de recarregar.
  const later = room.getByRole('button', {
    name: 'Agora não: Reformar o quarto',
  });
  await later.click();
  await expect(room).toHaveCount(0);
  await page.getByRole('button', { name: 'Desfazer', exact: true }).click();
  await later.click();
  await expect(room).toHaveCount(0);
  await openAttention(page);
  await expect(item(page, 'Festa da Lia')).toBeVisible();
  await expect(room).toHaveCount(0);

  // Nada disso mudou a ordem da pessoa.
  await page.goto('/projetos');
  await expect(row(page, 'Reformar o quarto')).toBeVisible();
  expect(await names(page)).toEqual(order);

  // Passados os 7 dias, volta com o fato de agora.
  await page.clock.setFixedTime(new Date('2026-11-23T09:00:00-03:00'));
  await openAttention(page);
  await expect(room).toContainText(
    'O prazo era 20 nov; 2 atividades continuam abertas',
  );
  await room
    .getByRole('button', { name: 'Rever a data de Reformar o quarto' })
    .click();
  await expect(
    dialog(page).getByRole('heading', { name: 'Editar projeto' }),
  ).toBeVisible();
});

test('espera vencida, projeto sem próxima ação e projeto parado', async ({
  page,
}) => {
  await seed(page);
  await page.goto('/projetos/3');
  await page
    .getByRole('button', { name: 'Mais ações para Separar as caixas' })
    .click();
  await page.getByRole('button', { name: 'Esperando por…' }).click();
  await dialog(page).getByLabel('Esperando', { exact: true }).fill('a tia');
  await dialog(page).getByLabel('Conferir em (opcional)').fill('2026-11-16');
  await dialog(page).getByRole('button', { name: 'Marcar espera' }).click();
  await expect(dialog(page)).toHaveCount(0);

  await openAttention(page);
  const photos = item(page, 'Fotos da família');
  await expect(photos).toContainText('Esperando a tia; você ia conferir hoje');
  await photos
    .getByRole('button', { name: 'Já chegou: Separar as caixas' })
    .click();
  await expect(photos).toHaveCount(0);

  // Projeto novo, sem atividade: cria a próxima ação ali mesmo.
  await page.goto('/projetos');
  await page.getByRole('button', { name: 'Novo projeto' }).click();
  await dialog(page).getByLabel('Nome do projeto').fill('Horta na varanda');
  await dialog(page).getByRole('button', { name: 'Criar projeto' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await openAttention(page);
  const garden = item(page, 'Horta na varanda');
  await expect(garden).toContainText('Nenhuma atividade ainda');
  await garden
    .getByRole('button', { name: 'Criar próxima ação de Horta na varanda' })
    .click();
  await dialog(page).getByLabel('O que você quer fazer?').fill('Comprar terra');
  await dialog(page).getByRole('button', { name: 'Criar missão' }).click();
  await expect(garden).toHaveCount(0);
  await expect(
    page.getByText('“Horta na varanda” tem uma próxima ação.'),
  ).toBeVisible();

  // Duas semanas depois, o que parou aparece com a opção de pausar.
  await page.clock.setFixedTime(new Date('2026-11-30T09:00:00-03:00'));
  await openAttention(page);
  await expect(photos).toContainText(
    'Criado em 16 nov., ainda sem nenhum passo',
  );
  await expect(page.locator('[data-attention]')).toHaveCount(3);
  await photos
    .getByRole('button', { name: 'Pausar Fotos da família…' })
    .click();
  await dialog(page).getByRole('button', { name: 'Pausar projeto' }).click();
  await expect(photos).toHaveCount(0);
  await expect(page.getByText('Projeto pausado.')).toBeVisible();
});

test('o Hoje diz por que esta é a próxima missão', async ({ page }) => {
  await seed(page);
  const card = page.locator('.next-mission');
  await page.goto('/');
  await expect(card).toContainText('Mandar os convites');
  await expect(card).toContainText('É a próxima na ordem do dia');
  await page.goto('/projetos');
  await row(page, 'Festa da Lia')
    .getByRole('button', { name: 'Mais ações para Festa da Lia' })
    .click();
  await page.getByRole('button', { name: 'Pôr em primeiro' }).click();
  await expect(page.getByText('“Festa da Lia” agora é o 1º.')).toBeVisible();
  await page.goto('/');
  await expect(card).toContainText(
    'Serve ao projeto nº 1 da sua ordem: Festa da Lia',
  );
  await expectFits(page);
});
