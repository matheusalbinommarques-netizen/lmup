import { expect, test, type Page } from '@playwright/test';
import { openCapture } from './capture';

// Segunda, 16 de novembro de 2026.
const TODAY = '2026-11-16';

async function seed(page: Page) {
  await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00-03:00`));
  await page.goto('/missoes');
  await expect(
    page.getByRole('button', { name: 'Nova missão', exact: true }),
  ).toBeVisible();
  await page.evaluate(
    (today) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('LevelMeUpDB');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          const tx = database.transaction(['tasks'], 'readwrite');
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
            plannedTime: null,
            estimatedMinutes: null,
            createdAt: `${today}T08:00:00.000Z`,
          };
          const tasks = tx.objectStore('tasks');
          tasks.put({
            ...base,
            id: 9401,
            title: 'Reunião de equipe',
            plannedDate: '2026-11-17',
            plannedTime: '09:00',
            estimatedMinutes: 60,
          });
          tasks.put({
            ...base,
            id: 9402,
            title: 'Responder contador',
            plannedDate: '2026-11-17',
          });
          tasks.put({
            ...base,
            id: 9403,
            title: 'Consertar a torneira',
            plannedDate: '2026-11-18',
          });
          tasks.put({ ...base, id: 9404, title: 'Comprar presente da Ana' });
          tasks.put({
            ...base,
            id: 9405,
            title: 'Meditar',
            plannedDate: today,
            recurrence: { kind: 'daily', startDate: today },
          });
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
  await page.goto('/missoes?view=agenda');
  await expect(
    page.getByRole('heading', { name: 'Semana', level: 1 }),
  ).toBeVisible();
}

/** No celular, um dia aberto por vez: abre o dia se estiver recolhido. */
async function day(page: Page, label: string) {
  const region = page.getByRole('region', { name: label, exact: true });
  const toggle = region.locator('.fold-toggle');
  // `count` não espera: antes de a Semana aparecer, o dia ficaria fechado.
  await expect(region).toBeVisible();
  if (
    (await toggle.count()) &&
    (await toggle.getAttribute('aria-expanded')) === 'false'
  )
    await toggle.click();
  return region;
}

test('Semana mostra sete dias, soma a carga de cada um e recolhe recorrentes', async ({
  page,
}) => {
  await seed(page);
  await expect(page.getByText('16 a 22 de novembro')).toBeVisible();
  await expect(
    page
      .getByRole('link', { name: 'Semana', exact: true })
      .filter({ visible: true }),
  ).toHaveAttribute('aria-current', 'page');
  const tomorrow = await day(page, 'Amanhã');
  await expect(tomorrow).toContainText('1h30 planejadas · 3 atividades');
  await expect(tomorrow.getByRole('listitem')).toHaveText([
    /Reunião de equipe\s*09:00\s*1 h/,
    /Responder contador\s*15 min\*/,
  ]);
  // A caixa de entrada não entra na Semana.
  await expect(
    page.locator('.week').getByText('Comprar presente da Ana'),
  ).toHaveCount(0);
  const undated = page.getByRole('button', { name: /^Mostrar Sem dia/ });
  await expect(undated).toHaveAccessibleName('Mostrar Sem dia, 1 na caixa');

  const today = await day(page, 'Hoje');
  await expect(today).toContainText('1 recorrente');
  await expect(today.getByText('Meditar')).toHaveCount(0);
  await page.getByRole('button', { name: 'Mostrar rotinas' }).click();
  await expect(today.getByText('Meditar')).toBeVisible();
  // O Sem dia abre ao lado dos dias, só quando pedido.
  await undated.click();
  await expect(
    page
      .getByRole('region', { name: 'Sem dia', exact: true })
      .getByRole('listitem'),
  ).toHaveText([/Comprar presente da Ana\s*sem duração/]);
  await page
    .getByRole('button', { name: 'Escolher dia para Comprar presente da Ana' })
    .click();
  await page.getByRole('button', { name: /^Sexta, 20 nov\./ }).click();
  const friday = await day(page, 'Sexta, 20 nov.');
  await expect(friday.getByText('Comprar presente da Ana')).toBeVisible();
  await expect(undated).toHaveAccessibleName('Mostrar Sem dia, 0 na caixa');
});

test('dia livre permite recolher toda a semana e adicionar na data escolhida', async ({
  page,
  isMobile,
}) => {
  // Sem recorrências, para que a sexta esteja de fato livre.
  await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00-03:00`));
  await page.goto('/missoes?view=agenda');
  const friday = await day(page, 'Sexta, 20 nov.');
  const add = friday.getByRole('button', {
    name: 'Adicionar em Sexta, 20 nov.',
    exact: true,
  });
  await expect(add).toBeVisible();
  if (isMobile) {
    const toggle = friday.locator('.fold-toggle');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(
      page.locator('.fold-toggle[aria-expanded="true"]'),
    ).toHaveCount(0);
    await expect(add).toBeHidden();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  }
  await add.click();
  const capture = page.getByRole('dialog', { name: 'Adicionar missão' });
  const field = capture.getByRole('textbox');
  await field.fill('Visitar o museu');
  await expect(capture.locator('.capture-preview')).toContainText(
    'Vai para: Sexta, 20 nov.',
  );
  await field.press('Enter');
  await expect(capture.locator('.capture-notice')).toContainText('Adicionada');
  await page.keyboard.press('Escape');
  await expect(
    friday.getByRole('link', { name: 'Visitar o museu' }),
  ).toBeVisible();
  await expect(add).toBeHidden();
});

test('adicionar neste dia abre a janela com o dia escolhido', async ({
  page,
}) => {
  await seed(page);
  const friday = await day(page, 'Sexta, 20 nov.');
  await friday.getByRole('button', { name: /^Opções de Sexta/ }).click();
  await page.getByRole('button', { name: 'Adicionar neste dia' }).click();
  const window = page.getByRole('dialog', { name: 'Adicionar missão' });
  await window.getByRole('textbox').fill('Regar as plantas');
  await expect(window.locator('.capture-preview')).toContainText(
    'Vai para: Sexta, 20 nov.',
  );
  await window.getByRole('textbox').press('Enter');
  await expect(window.locator('.capture-notice')).toContainText('Adicionada');
  await page.keyboard.press('Escape');
  await expect(friday.getByText('Regar as plantas')).toBeVisible();
  // O pedido vale uma vez: a próxima abertura volta a hoje.
  const { field, preview } = await openCapture(page);
  await field.fill('Outra coisa');
  await expect(preview).toContainText('Vai para: Hoje');
});

test('mover pelo ⋯, voltar para Sem dia e reordenar', async ({ page }) => {
  await seed(page);
  const wednesday = await day(page, 'Quarta, 18 nov.');
  await wednesday
    .getByRole('button', { name: 'Mais ações para Consertar a torneira' })
    .click();
  await page.getByRole('button', { name: /^Sexta, 20 nov\./ }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'foi para' }),
  ).toHaveText('Consertar a torneira foi para Sexta, 20 nov.');
  const friday = await day(page, 'Sexta, 20 nov.');
  await expect(friday.getByText('Consertar a torneira')).toBeVisible();

  await friday
    .getByRole('button', { name: 'Mais ações para Consertar a torneira' })
    .click();
  await page.getByRole('button', { name: 'Sem dia', exact: true }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'voltou' }),
  ).toHaveText('Consertar a torneira voltou para a Caixa de entrada.');
  await expect(
    page.getByRole('button', { name: 'Mostrar Sem dia, 2 na caixa' }),
  ).toBeVisible();

  const tomorrow = await day(page, 'Amanhã');
  if (test.info().project.name === 'mobile') {
    await page.getByRole('button', { name: 'Reordenar' }).click();
    await tomorrow
      .getByRole('button', { name: 'Subir Responder contador' })
      .click();
  } else {
    await tomorrow.getByRole('link', { name: 'Responder contador' }).focus();
    await page.keyboard.press('Alt+ArrowUp');
  }
  await expect(
    page.getByRole('status').filter({ hasText: 'posição' }),
  ).toHaveText('Responder contador: posição 1 de 2.');
  await expect(tomorrow.getByRole('listitem').first()).toContainText(
    'Responder contador',
  );
  if (test.info().project.name !== 'mobile')
    await expect(
      tomorrow.getByRole('link', { name: 'Responder contador' }),
    ).toBeFocused();
});

test('teclado e arrastar mudam o dia no desktop', async ({ page }) => {
  test.skip(test.info().project.name === 'mobile', 'Sem arrastar no celular.');
  // O foco na linha movida rola a página com animação; arrastar durante a
  // rolagem pegaria outra coordenada.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seed(page);
  const tomorrow = page.getByRole('region', { name: 'Amanhã', exact: true });
  await tomorrow.getByRole('link', { name: 'Responder contador' }).focus();
  await page.keyboard.press('Alt+ArrowRight');
  await expect(
    page.getByRole('status').filter({ hasText: 'foi para' }),
  ).toHaveText('Responder contador foi para Quarta, 18 nov.');
  const wednesday = page.getByRole('region', {
    name: 'Quarta, 18 nov.',
    exact: true,
  });
  await expect(
    wednesday.getByRole('link', { name: 'Responder contador' }),
  ).toBeFocused();

  // O dia de destino precisa estar inteiro na tela antes de pegar o cartão:
  // se o Playwright rolar a página no meio do arrasto, o arrasto se perde.
  const saturday = page.getByRole('region', {
    name: 'Sábado, 21 nov.',
    exact: true,
  });
  await saturday.evaluate((el) => el.scrollIntoView({ block: 'end' }));
  await expect(saturday).toBeInViewport({ ratio: 0.99 });
  await tomorrow
    .getByRole('listitem')
    .filter({ hasText: 'Reunião de equipe' })
    .dragTo(saturday);
  await expect(
    page.getByRole('status').filter({ hasText: 'foi para' }),
  ).toHaveText('Reunião de equipe foi para Sábado, 21 nov.');
  await expect(
    page
      .getByRole('region', { name: 'Sábado, 21 nov.', exact: true })
      .getByText('Reunião de equipe'),
  ).toBeVisible();
});

test('abrir um dia leva à visão de dia e volta à semana', async ({ page }) => {
  await seed(page);
  const tomorrow = await day(page, 'Amanhã');
  await tomorrow.getByRole('button', { name: 'Opções de Amanhã' }).click();
  await tomorrow.getByRole('link', { name: 'Abrir o dia' }).click();
  await expect(page).toHaveURL(/mode=day&date=2026-11-17/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dia');
  await expect(page.getByLabel('Data da agenda')).toHaveValue('2026-11-17');
  await page.getByRole('button', { name: 'Ver a semana' }).click();
  await expect(
    page.getByRole('heading', { name: 'Semana', level: 1 }),
  ).toBeVisible();
});
