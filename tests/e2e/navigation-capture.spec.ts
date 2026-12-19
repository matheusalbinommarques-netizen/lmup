import { expect, test, type Page } from '@playwright/test';
import { addButton, closeCapture, openCapture } from './capture';
import { expectFits } from './layout-guards';

// Fase 6D, lote 6D-2: destinos sem passo intermediário, adicionar de qualquer
// tela e o Hoje compacto. Quinta, 17 de dezembro de 2026.
const TODAY = '2026-12-17';
const narrow = (page: Page) => page.viewportSize()!.width <= 760;

async function open(page: Page, path = '/', time = '10:00') {
  await page.clock.setFixedTime(new Date(`${TODAY}T${time}:00-03:00`));
  await page.goto(path);
  await expect(page.locator('main h1').first()).toBeVisible();
}
const put = (page: Page, rows: Record<string, object[]>) =>
  page.evaluate(
    (rows) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('LevelMeUpDB');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          const tx = database.transaction(Object.keys(rows), 'readwrite');
          for (const [store, items] of Object.entries(rows))
            for (const item of items) tx.objectStore(store).put(item);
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
    rows,
  );
const tasks = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<
        { title: string; projectId?: number; plannedDate?: string }[]
      >((resolve) => {
        const request = indexedDB.open('LevelMeUpDB');
        request.onsuccess = () => {
          const database = request.result;
          const all = database
            .transaction('tasks')
            .objectStore('tasks')
            .getAll();
          all.onsuccess = () => {
            database.close();
            resolve(all.result);
          };
        };
      }),
  );
const task = (id: number, title: string, extra: object = {}) => ({
  id,
  title,
  xp: 10,
  rarity: 'common',
  createdAt: new Date(`${TODAY}T08:00:00-03:00`),
  completed: false,
  productivityVersion: 1,
  tracking: { method: 'direct' },
  areaId: 0,
  plannedDate: TODAY,
  ...extra,
});
async function createProject(page: Page, name: string) {
  await page.goto('/projetos');
  await page.getByRole('button', { name: 'Novo projeto' }).first().click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Nome do projeto').fill(name);
  await form.getByRole('button', { name: /^Criar projeto/ }).click();
  await page.getByRole('link', { name, exact: true }).first().click();
  await expect(page).toHaveURL(/\/projetos\/\d+/);
}

test('adicionar sem sair da tela, com destino escolhido e Desfazer', async ({
  page,
}) => {
  await open(page, '/evolucao');
  const { area, field, preview, notice } = await openCapture(page);
  // Sem nada escrito, o destino já é visível e pode mudar.
  await area.getByRole('button', { name: /^Hoje: destino/ }).click();
  await page
    .locator('.day-option')
    .filter({ visible: true, hasText: /^Amanhã/ })
    .click();
  await field.fill('Regar as plantas 10min');
  await expect(preview).toContainText('Vai para: Amanhã');
  await expectFits(page);
  await field.press('Enter');
  await expect(notice).toContainText('Amanhã');
  await expect(field).toHaveValue('');
  await expect(page).toHaveURL(/\/evolucao$/);
  expect(await tasks(page)).toMatchObject([
    { title: 'Regar as plantas', plannedDate: '2026-12-18' },
  ]);
  await area.getByRole('button', { name: 'Desfazer' }).click();
  await expect(notice).toContainText('Desfeito');
  expect(await tasks(page)).toEqual([]);

  // O que está escrito vale mais que o destino escolhido.
  await field.fill('Ligar para o banco hoje');
  await expect(preview).toContainText('Vai para: Hoje');
});

test('na tela de um projeto, a missão entra nele; dá para tirar', async ({
  page,
}) => {
  await open(page);
  await createProject(page, 'Reforma da sala');
  const id = Number(/projetos\/(\d+)/.exec(page.url())![1]);
  const { area, field, preview, notice } = await openCapture(page);
  await field.fill('Comprar tinta');
  await expect(preview).toContainText('no projeto Reforma da sala');
  await field.press('Enter');
  await expect(notice).toContainText('Reforma da sala');
  await field.fill('Pagar a luz');
  await area.getByRole('button', { name: 'Tirar' }).click();
  await expect(preview).not.toContainText('no projeto');
  await field.press('Enter');
  await expect
    .poll(async () =>
      (await tasks(page)).map((row) => [row.title, row.projectId ?? null]),
    )
    .toEqual([
      ['Comprar tinta', id],
      ['Pagar a luz', null],
    ]);
  await closeCapture(page);

  // Projeto encerrado não recebe missão sem a pessoa pedir.
  await page.evaluate(
    (id) =>
      new Promise<void>((resolve) => {
        const request = indexedDB.open('LevelMeUpDB');
        request.onsuccess = () => {
          const database = request.result;
          const tx = database.transaction('projects', 'readwrite');
          const store = tx.objectStore('projects');
          const get = store.get(id);
          get.onsuccess = () =>
            store.put({ ...get.result, status: 'concluido' });
          tx.oncomplete = () => {
            database.close();
            resolve();
          };
        };
      }),
    id,
  );
  await page.reload();
  await expect(page.locator('main h1').first()).toContainText(
    'Reforma da sala',
  );
  const again = await openCapture(page);
  await again.field.fill('Guardar a escada');
  await expect(again.preview).toContainText('Vai para: Hoje');
  await expect(again.preview).not.toContainText('no projeto');
});

test('a tecla N abre o campo, não atrapalha a escrita e pode ser desligada', async ({
  page,
}) => {
  test.skip(narrow(page), 'Atalho de teclado: desktop.');
  await open(page, '/evolucao');
  await page.keyboard.press('n');
  const area = page.getByRole('dialog', { name: 'Adicionar missão' });
  const field = area.getByRole('textbox');
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('');
  await page.keyboard.type('Nova nota');
  await expect(field).toHaveValue('Nova nota');
  // O que foi escrito segue para o formulário completo.
  await area
    .getByRole('button', { name: 'Mais detalhes', exact: true })
    .click();
  const form = page.getByRole('dialog', { name: 'Uma nova missão' });
  await expect(form.getByLabel('O que você quer fazer?')).toHaveValue(
    'Nova nota',
  );

  await page.goto('/config');
  await page.getByRole('checkbox', { name: /Desligar o atalho N/ }).check();
  await page.goto('/evolucao');
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await page.keyboard.press('n');
  await expect(area).toHaveCount(0);
  await expect(addButton(page)).toBeVisible();
});

test('Planejar no celular: contagens, objetivo direto e foco de volta', async ({
  page,
}) => {
  test.skip(!narrow(page), 'Folha só do celular.');
  await open(page);
  await put(page, {
    tasks: [task(1, 'Comprar pão'), task(2, 'Feita', { completed: true })],
  });
  await page.goto('/evolucao?view=objetivos');
  await page.getByLabel('Nome do objetivo').fill('Falar inglês');
  await page.getByRole('button', { name: 'Criar objetivo' }).click();
  await expect(page).toHaveURL(/objetivo=/);
  await page.goto('/');
  const trigger = page
    .getByRole('navigation', { name: 'Navegação móvel' })
    .getByRole('button', { name: 'Planejar' });
  await trigger.click();
  const sheet = page.getByRole('dialog', { name: 'Planejar' });
  // A mesma conta de "Pendentes" em Missões.
  await expect(sheet.getByRole('link', { name: /^Missões/ })).toContainText(
    '1',
  );
  await expectFits(page);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await sheet.getByRole('link', { name: 'Falar inglês' }).click();
  await expect(page).toHaveURL(/objetivo=/);
  await expect(sheet).toHaveCount(0);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Falar inglês' }),
  ).toBeVisible();
});

test('janela média: o trilho mostra todos os destinos, com nome inteiro', async ({
  page,
}) => {
  test.skip(narrow(page), 'O celular tem a barra de baixo.');
  for (const [width, height] of [
    [1180, 800],
    [1000, 760],
    [761, 600],
  ]) {
    await page.setViewportSize({ width, height });
    await open(page);
    const links = page.locator('.journey-sidebar').getByRole('link');
    await expect(links.filter({ hasText: /./ })).toHaveCount(9);
    for (const name of [
      'Hoje',
      'Semana',
      'Missões',
      'Rotinas',
      'Projetos',
      'Objetivos',
      'Evolução',
      'Jornada',
      'Configurações',
    ]) {
      const link = links.filter({ hasText: name });
      await expect(link).toBeVisible();
      // Uma palavra nunca se parte em duas linhas.
      expect(
        await link
          .locator('.journey-nav-label')
          .evaluate((element) => element.getClientRects().length),
        `${name} em ${width}`,
      ).toBe(1);
    }
    await expectFits(page);
  }
});

test('Hoje: bloco que passou da hora fica recolhido e abre; a linha resolve tudo', async ({
  page,
}) => {
  await open(page);
  const routine = { routineId: 'manha' };
  const daily = { kind: 'daily', startDate: TODAY };
  await put(page, {
    routines: [
      {
        id: 'manha',
        name: 'Manhã',
        description: '',
        days: [0, 1, 2, 3, 4, 5, 6],
        startDate: TODAY,
        status: 'active',
        entries: [11, 12].map((taskId) => ({ taskId, previousPlan: {} })),
        pauseQuota: 0,
        pausePeriodDays: 7,
        revision: 1,
        createdAt: `${TODAY}T08:00:00Z`,
      },
    ],
    tasks: [
      task(11, 'Alongar', {
        ...routine,
        recurrence: daily,
        plannedTime: '06:30',
        estimatedMinutes: 10,
      }),
      task(12, 'Arrumar a cama', {
        ...routine,
        recurrence: daily,
        plannedTime: '06:45',
        estimatedMinutes: 5,
      }),
      task(21, 'Escrever o relatório', { estimatedMinutes: 30 }),
      task(22, 'Responder mensagens', { estimatedMinutes: 15 }),
    ],
  });
  await page.reload();
  const list = page.locator('.day-list');
  const fold = list.getByRole('button', { name: 'Manhã' });
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await expect(list.locator('.block-head')).toContainText('já passou da hora');
  await expect(list.getByText('Alongar')).toHaveCount(0);
  await expect(
    list.getByRole('heading', { name: 'Daqui para a frente' }),
  ).toBeVisible();
  await fold.click();
  await expect(list.getByText('Alongar')).toBeVisible();
  await fold.click();

  const row = (name: string) =>
    list.locator('li[data-day-row]', { hasText: name });
  const act = async (name: string, action: string) => {
    await row(name)
      .getByRole('button', { name: `Mais ações para ${name}` })
      .click();
    await page
      .getByRole('button', { name: action, exact: true })
      .filter({ visible: true })
      .click();
  };
  const order = () => list.locator('li[data-day-row] .title').allInnerTexts();
  await act('Responder mensagens', 'Subir no plano');
  await expect
    .poll(order)
    .toEqual(['Responder mensagens', 'Escrever o relatório']);
  await act('Escrever o relatório', 'Fixar hora');
  const time = page.getByLabel('Hora de Escrever o relatório');
  await expect(time).toBeFocused();
  await time.fill('15:00');
  await time.press('Enter');
  await expect(row('Escrever o relatório')).toContainText('15:00');
  await act('Escrever o relatório', 'Editar');
  await expect(
    page.getByRole('dialog').getByRole('textbox').first(),
  ).toHaveValue('Escrever o relatório');
  await page.keyboard.press('Escape');
  await act('Escrever o relatório', 'Arquivar…');
  await page
    .getByRole('dialog', { name: 'Arquivar missão' })
    .getByRole('button', { name: /^Arquivar/ })
    .click();
  await expect(row('Escrever o relatório')).toHaveCount(0);
  await expect(
    page.getByText(/“Escrever o relatório” foi arquivada/),
  ).toBeVisible();
  await expectFits(page);
});
