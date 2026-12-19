import { expect, test, type Page } from '@playwright/test';
import { openAttention } from './attention';
import { existingUser } from './existing-user';

const TODAY = '2026-11-15';

async function open(page: Page) {
  await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00-03:00`));
  await page.goto('/missoes');
  await expect(
    page.getByRole('button', { name: 'Nova missão', exact: true }),
  ).toBeVisible();
}

async function seed(page: Page) {
  await open(page);
  await page.evaluate(
    (today) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('LevelMeUpDB');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          const tx = database.transaction(
            ['tasks', 'areas', 'profile', 'projects'],
            'readwrite',
          );
          tx.objectStore('areas').put({
            id: 5,
            nome: 'Casa',
            domain: 'home',
            ordem: 1,
          });
          const projects = tx.objectStore('projects');
          const project = {
            vision: '',
            stages: [],
            rewardGranted: false,
            rewardPolicy: 'effort-v1',
            revision: 1,
          };
          projects.put({
            ...project,
            id: 1,
            name: 'Organizar documentos',
            status: 'em_andamento',
            areaId: 5,
            createdAt: `${today}T08:00:00.000Z`,
          });
          projects.put({
            ...project,
            id: 2,
            name: 'Reserva de emergência',
            status: 'planejando',
            areaId: null,
            createdAt: '2026-10-23T12:00:00.000Z',
          });
          const base = {
            source: 'personal',
            xp: 50,
            effort: 'small',
            rarity: 'common',
            completed: false,
            status: 'available',
            productivityVersion: 1,
            tracking: { method: 'direct' },
            recurrence: null,
            plannedDate: null,
            createdAt: `${today}T08:00:00.000Z`,
          };
          const tasks = tx.objectStore('tasks');
          tasks.put({
            ...base,
            id: 9301,
            title: 'Separar documentos do carro',
            projectId: 1,
            areaId: 5,
          });
          tasks.put({
            ...base,
            id: 9302,
            title: 'Listar contas fixas do mês',
            projectId: 2,
            createdAt: '2026-10-23T12:00:00.000Z',
          });
          const profiles = tx.objectStore('profile');
          const get = profiles.get(1);
          get.onsuccess = () => {
            if (get.result)
              profiles.put({
                ...get.result,
                lifeWheel: {
                  version: 1,
                  checkins: [
                    {
                      id: 'c1',
                      at: '2026-11-09T12:00:00.000Z',
                      ratings: { home: 3 },
                    },
                  ],
                  focus: {
                    home: {
                      since: '2026-11-09T12:00:00.000Z',
                      intention: 'Receber visita sem correria.',
                    },
                  },
                },
              });
          };
          tx.oncomplete = () => {
            database.close();
            resolve();
          };
          tx.onerror = () => {
            database.close();
            reject(tx.error);
          };
        };
      }),
    TODAY,
  );
}

const nav = (page: Page) =>
  page.getByRole('navigation', {
    name:
      page.viewportSize()!.width > 900
        ? 'Navegação principal'
        : 'Navegação móvel',
    exact: true,
  });

test('Evolução resume os focos e o Hoje traz só o projeto que pede atenção', async ({
  page,
}) => {
  await seed(page);
  await nav(page).getByRole('link', { name: 'Evolução', exact: true }).click();
  await expect(page).toHaveURL(/\/evolucao$/);
  await expect(
    page.getByRole('heading', { name: 'Evolução', level: 1 }),
  ).toBeVisible();
  await expect(
    nav(page).getByRole('link', { name: 'Evolução', exact: true }),
  ).toHaveAttribute('aria-current', 'page');

  const focus = page.locator('.evolution-focus');
  await expect(focus).toHaveCount(1);
  await expect(focus).toContainText('Casa e Ambiente');
  await expect(focus).toContainText('Receber visita sem correria.');
  await expect(page.getByText('avaliadas em 9 nov.')).toBeVisible();

  // 6D-4: projetos e objetivos saíram daqui; as partes da Evolução são abas.
  const tabs = page.getByRole('navigation', { name: 'Evolução', exact: true });
  await expect(tabs.getByRole('link')).toHaveText([
    'Resumo',
    'Roda da Vida',
    'Indicadores',
  ]);
  for (const [name, url] of [
    ['Roda da Vida', /\/roda$/],
    ['Indicadores', /\/indicadores$/],
  ] as const) {
    await tabs.getByRole('link', { name }).click();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(tabs.getByRole('link', { name })).toHaveAttribute(
      'aria-current',
      'page',
    );
  }

  // Lote 4C: o projeto em dia não aparece; o parado traz o motivo.
  await openAttention(page);
  const rows = page.locator('[data-attention]');
  await expect(rows).toHaveCount(1);
  const reserve = rows.filter({ hasText: 'Reserva de emergência' });
  await expect(reserve).toContainText(
    'Criado em 23 out., ainda sem nenhum passo',
  );
  await reserve
    .getByRole('button', { name: 'Pôr no dia: Listar contas fixas do mês' })
    .click();
  await reserve.getByRole('button', { name: /^Hoje/ }).click();
  await expect(
    page.getByText('“Listar contas fixas do mês” está no dia de hoje.'),
  ).toBeVisible();
  await expect(rows).toHaveCount(0);
  await page.goto('/');
  await expect(page.locator('.day-plan')).toContainText(
    'Listar contas fixas do mês',
  );
  await expect(page.locator('.day-plan')).not.toContainText(
    'Separar documentos do carro',
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
});

test('Evolução vazia convida sem cobrar; "Agora não" recolhe o convite da Roda', async ({
  page,
}) => {
  await open(page);
  await page.goto('/evolucao');
  await expect(page.getByText('Sem focos por enquanto')).toBeVisible();
  await expect(page.getByText('Ainda pouco registrado')).toBeVisible();
  await page.getByRole('button', { name: 'Agora não', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Agora não', exact: true }),
  ).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole('link', { name: 'Avaliar a Roda' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Agora não', exact: true }),
  ).toHaveCount(0);
});

test('projeto novo guarda a área escolhida e a edição a preserva', async ({
  page,
}) => {
  await seed(page);
  await page.goto('/projetos');
  await page.getByRole('button', { name: 'Novo projeto', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Novo projeto' });
  await dialog.getByLabel('Nome do projeto').fill('Horta na varanda');
  await dialog.getByLabel('Área (opcional)').selectOption({ label: 'Casa' });
  await dialog.getByRole('button', { name: 'Criar projeto' }).click();
  await expect(dialog).toBeHidden();
  await openAttention(page);
  const row = page
    .locator('[data-attention]')
    .filter({ hasText: 'Horta na varanda' });
  await expect(row).toContainText('Nenhuma atividade ainda');

  await page.goto('/projetos');
  const card = page
    .locator('[data-project]')
    .filter({ hasText: 'Horta na varanda' });
  await expect(card).toContainText('Casa');
  await card
    .getByRole('button', { name: 'Mais ações para Horta na varanda' })
    .click();
  await card.getByRole('button', { name: 'Editar projeto' }).click();
  const edit = page.getByRole('dialog', { name: 'Editar projeto' });
  await expect(edit.getByLabel('Área (opcional)')).toHaveValue('5');
  await edit.getByLabel('Área (opcional)').selectOption({ label: 'Sem área' });
  await edit.getByRole('button', { name: 'Salvar projeto' }).click();
  await expect(edit).toBeHidden();
  await expect(card).toContainText('Sem área');
});

test('Jornada reúne Herói, Acampamento, Mundo e Loja em abas', async ({
  page,
}) => {
  // Perfil anterior ao lote 7 (camada Completa): o teste depende dela.
  await existingUser({ page });
  await open(page);
  // No celular, a Jornada fica no cabeçalho (6D-2).
  await page
    .locator('.journey-sidebar, .journey-mobile-header')
    .getByRole('link', { name: 'Jornada', exact: true })
    .filter({ visible: true })
    .click();
  await expect(page).toHaveURL(/\/perfil$/);
  const tabs = page.getByRole('navigation', { name: 'Jornada', exact: true });
  await expect(tabs.getByRole('link')).toHaveText([
    'Herói',
    'Acampamento',
    'Mundo',
    'Loja',
  ]);
  await expect(tabs.getByRole('link', { name: 'Herói' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await tabs.getByRole('link', { name: 'Loja', exact: true }).click();
  await expect(page).toHaveURL(/\/loja$/);
  await expect(tabs.getByRole('link', { name: 'Loja' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(
    page
      .locator('.journey-sidebar, .journey-mobile-header')
      .getByRole('link', { name: 'Jornada', exact: true })
      .filter({ visible: true }),
  ).toHaveAttribute('aria-current', 'page');
  await page.goto('/evolucao');
  await expect(tabs).toHaveCount(0);
});
