import { expect, test, type Page } from '@playwright/test';

// Correções de confiabilidade da Fase 1 (docs/ADMINISTRACAO-PESSOAL.md).
const TODAY = '2026-11-16';

async function open(page: Page) {
  await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00-03:00`));
  await page.goto('/missoes');
  // O seed nativo só depois de o app abrir o banco (upgrade não bloqueado).
  await expect(
    page.getByRole('button', { name: 'Nova missão', exact: true }),
  ).toBeVisible();
}

async function putTasks(page: Page, tasks: Record<string, unknown>[]) {
  await page.evaluate(
    (rows) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('LevelMeUpDB');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          const tx = database.transaction(['tasks'], 'readwrite');
          for (const row of rows) tx.objectStore('tasks').put(row);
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
    tasks,
  );
}

const task = (id: number, title: string, extra: Record<string, unknown>) => ({
  id,
  title,
  source: 'personal',
  xp: 50,
  effort: 'small',
  rarity: 'common',
  completed: false,
  status: 'available',
  productivityVersion: 1,
  tracking: { method: 'direct' },
  recurrence: null,
  createdAt: `${TODAY}T08:00:00.000Z`,
  ...extra,
});

async function chooseLayer(page: Page, title: string) {
  await page.goto('/config');
  await page.getByRole('radio', { name: title, exact: true }).check();
  await expect(
    page.getByRole('status').filter({ hasText: title }),
  ).toContainText('Nada do seu progresso mudou');
}

test('missão com planejamento inválido fica fora do plano com aviso, sem derrubar o Hoje', async ({
  page,
}) => {
  await open(page);
  await putTasks(page, [
    task(9501, 'Conta válida', { plannedDate: TODAY }),
    task(9502, 'Prazo corrompido', {
      plannedDate: TODAY,
      deadline: '16/11/2026',
    }),
  ]);
  await page.goto('/');
  const notice = page.locator('.invalid-tasks');
  await expect(notice).toContainText('1 missão tem um dado de planejamento');
  await expect(
    notice.getByRole('link', { name: 'Prazo corrompido' }),
  ).toHaveAttribute('href', '/missao/9502');
  await expect(notice).toContainText('Escolha um prazo final válido.');
  await expect(page.locator('.day-plan')).toContainText('Conta válida');
  await expect(page.locator('.day-plan')).not.toContainText('Prazo corrompido');
});

test('missão arquivada volta pelo botão Restaurar, sem dia quando a data passou', async ({
  page,
}) => {
  await open(page);
  await putTasks(page, [
    task(9503, 'Trocar a torneira', {
      plannedDate: '2026-11-10',
      archived: true,
      planningPaused: true,
    }),
  ]);
  await page.goto('/missoes');
  await page
    .getByRole('button', { name: 'Ferramentas de missões', exact: true })
    .click();
  await page.getByRole('button', { name: 'Arquivadas', exact: true }).click();
  await page
    .getByRole('button', { name: 'Ações para Trocar a torneira', exact: true })
    .click();
  await page.getByRole('button', { name: 'Restaurar', exact: true }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'restaurada' }),
  ).toContainText('Missão restaurada sem dia: a data dela já passou.');
  await page.goto('/missoes?view=semdia');
  await expect(page.getByText('Trocar a torneira').first()).toBeVisible();
});

test('camada Desligada: indicadores sem nível nem saldos, e a Evolução aponta para eles', async ({
  page,
}) => {
  await open(page);
  await chooseLayer(page, 'Desligada');
  await page.goto('/progresso');
  await expect(
    page.getByRole('heading', { name: 'Indicadores', level: 1 }),
  ).toBeVisible();
  await expect(page.locator('main')).not.toContainText(
    /Nível \d|XP|Ouro|Comida/,
    {
      useInnerText: true,
    },
  );
  await page.goto('/evolucao');
  await expect(
    page.getByRole('link', { name: 'Ver indicadores →', exact: true }),
  ).toBeVisible();
  // Telas do jogo não abrem nem por endereço direto (PRD-006).
  for (const route of ['/perfil', '/acampamento', '/loja', '/mundo']) {
    await page.goto(route);
    await expect(
      page.getByRole('heading', {
        name: 'A camada de jogo está desligada',
        level: 1,
      }),
    ).toBeVisible();
    await expect(page.locator('main')).not.toContainText(
      /Nível \d|XP|Ouro|Comida|Herói/,
      { useInnerText: true },
    );
  }
  await page.getByRole('link', { name: 'Voltar ao Hoje', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('captura com data já passada no ano: "Era este ano" corrige com um clique', async ({
  page,
}) => {
  await open(page);
  await page.goto('/');
  const field = page.getByPlaceholder('Ex.: Pagar a conta de luz 15min');
  await field.fill('Pagar IPVA 05/11');
  const preview = page.locator('.capture-preview');
  await expect(preview).toContainText('no ano que vem');
  await preview
    .getByRole('button', { name: 'Era este ano', exact: true })
    .click();
  await expect(field).toHaveValue('Pagar IPVA 05/11/2026');
  await expect(preview).not.toContainText('no ano que vem');
  await expect(preview).toContainText('5 nov.');
});
