import { test, expect, type Page } from '@playwright/test';
import { registerPart } from './execution';
import { chooseTracking } from './mission-form';
import { legacySession } from './legacy-session';
import { existingUser } from './existing-user';
const today = '2026-11-02';
async function create(
  page: Page,
  title: string,
  time = false,
  future?: string,
) {
  await page.goto('/missoes');
  await page.getByRole('button', { name: 'Nova missão', exact: true }).click();
  const form = page.getByRole('dialog', {
    name: 'Uma nova missão',
    exact: true,
  });
  await form.getByLabel('O que você quer fazer?').fill(title);
  if (time) {
    await form
      .getByRole('tab', { name: 'Acompanhamento', exact: true })
      .click();
    await chooseTracking(form, 'time');
    await form.getByLabel('Meta de tempo recompensável (minutos)').fill('40');
  }
  if (future) {
    await form.getByRole('tab', { name: 'Planejamento', exact: true }).click();
    await form.getByRole('button', { name: 'Outra data', exact: true }).click();
    await form.getByLabel('Data planejada', { exact: true }).fill(future);
  }
  await form.getByRole('button', { name: 'Criar missão', exact: true }).click();
  await expect(form).not.toBeVisible();
}
async function state(page: Page) {
  return page.evaluate(
    () =>
      new Promise<Record<string, any[]>>((resolve, reject) => {
        const request = indexedDB.open('LevelMeUpDB');
        request.onsuccess = () => {
          const db = request.result,
            names = [
              'tasks',
              'occurrences',
              'profile',
              'activityEvents',
              'savedMissionSessions',
              'executionRecords',
            ],
            tx = db.transaction(names),
            out: Record<string, any[]> = {};
          for (const name of names) {
            const q = tx.objectStore(name).getAll();
            q.onsuccess = () => (out[name] = q.result);
          }
          tx.oncomplete = () => {
            db.close();
            resolve(out);
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
}
async function homeAction(page: Page, title: string, action: string) {
  await page
    .getByRole('button', { name: `Ações de hoje para ${title}`, exact: true })
    .click();
  await page
    .getByRole('dialog', {
      name: `Menu: Ações de hoje para ${title}`,
      exact: true,
    })
    .getByRole('button', { name: action, exact: true })
    .click();
}
test('Hoje separa atividades antigas, conclusões realizadas e retirada persistente entre abas', async ({
  page,
  context,
}) => {
  await page.clock.setFixedTime(new Date('2026-11-01T15:00:00-03:00'));
  await create(page, 'Atividade antiga');
  await page.clock.setFixedTime(new Date(today + 'T15:00:00-03:00'));
  await create(page, 'Plano atual');
  await page.goto('/');
  await expect(page.locator('.daily-summary')).toHaveText(
    '0 de 2 missões feitas',
  );
  await expect(
    page.getByText('Atividades de outros dias (1)', { exact: true }),
  ).toHaveCount(0);
  await page.goto('/missoes');
  await page
    .getByRole('link', { name: 'Atividade antiga', exact: true })
    .click();
  await expect(page).toHaveURL(/\/executar\//);
  await page.getByRole('button', { name: 'Concluir', exact: true }).click();
  await expect(page.getByText(/Atividade antiga concluída\./)).toBeVisible();
  await page.goto('/');
  await expect(
    page.getByRole('region', { name: 'Concluídas hoje', exact: true }),
  ).toContainText('Atividade antiga');
  await expect(page.locator('.daily-summary')).toHaveText(
    '1 de 2 missões feitas',
  );
  const other = await context.newPage();
  await other.clock.setFixedTime(new Date(today + 'T15:00:00-03:00'));
  await other.goto('/');
  const before = await state(page);
  // PRD-014 (08/12): avulsa sem progresso sai de hoje para Sem dia (antes
  // voltava sozinha amanhã, pela lista "Removidas de hoje").
  await homeAction(page, 'Plano atual', 'Mover para Sem dia');
  await expect(page.getByRole('dialog', { name: /Sem dia\?/ })).toHaveCount(0);
  await expect(page.locator('.journey-banner')).toContainText(
    'Movida para Sem dia',
  );
  await expect(page.locator('.next-mission')).not.toContainText('Plano atual');
  await page
    .locator('.journey-banner')
    .getByRole('button', { name: 'Desfazer', exact: true })
    .click();
  await expect(page.locator('.next-mission')).toContainText('Plano atual');
  await homeAction(page, 'Plano atual', 'Mover para Sem dia');
  await expect(page.locator('.next-mission')).not.toContainText('Plano atual');
  await expect(other.locator('.next-mission')).not.toContainText('Plano atual');
  await page.reload();
  await expect(page.locator('.next-mission')).not.toContainText('Plano atual');
  await expect(page.getByText(/Fora de hoje \(/)).toHaveCount(0);
  const after = await state(page);
  expect(after.profile).toEqual(before.profile);
  expect(after.activityEvents).toEqual(before.activityEvents);
  const moved = after.tasks.find((task) => task.title === 'Plano atual');
  expect(moved).toMatchObject({ plannedDate: null });
  expect(moved.archived).not.toBe(true);
  await page.goto('/missoes?view=semdia');
  await expect(page.getByText('Plano atual').first()).toBeVisible();
  await other.close();
});
test('reagendar atividade parcial preserva recursos e a seleção explica indisponibilidade', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(today + 'T15:00:00-03:00'));
  await create(page, 'Leitura parcial', true);
  // Lote 5b: a aba virou Semana; o dia fica em mode=day.
  await page.goto('/missoes?view=agenda&mode=day');
  await page.getByRole('button', { name: 'Iniciar', exact: true }).click();
  await expect(page).toHaveURL(/\/executar\//);
  await page.getByLabel('Minutos feitos até agora').fill('10');
  await registerPart(page);
  await expect(
    page.getByText('Parte registrada: 10 de 40 min.', { exact: true }),
  ).toBeVisible();
  const before = await state(page);
  await page.goto('/');
  await homeAction(page, 'Leitura parcial', 'Remarcar');
  const dialog = page.getByRole('dialog', {
    name: 'Remarcar',
    exact: true,
  });
  // O mesmo seletor de dia da Semana, dos projetos e dos objetivos.
  await expect(dialog).toContainText('O progresso já registrado vai junto.');
  await dialog.getByLabel('Outro dia', { exact: true }).fill('2026-11-03');
  await dialog.getByRole('button', { name: 'Levar', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  const after = await state(page);
  expect(after.profile).toEqual(before.profile);
  expect(after.activityEvents).toEqual(before.activityEvents);
  expect(after.occurrences[0]).toMatchObject({
    id: before.occurrences[0].id,
    originDate: today,
    plannedDate: '2026-11-03',
    value: 10,
    due: before.occurrences[0].due,
  });
  await page.goto('/missoes');
  await page
    .getByRole('button', { name: 'Selecionar para executar', exact: true })
    .click();
  const selection = page.getByRole('dialog', {
    name: 'Executar uma seleção',
    exact: true,
  });
  await expect(
    selection.getByLabel('Incluir Leitura parcial na seleção', {
      exact: true,
    }),
  ).toBeDisabled();
  await expect(selection).toContainText('Planejada para outra data');
  expect((await state(page)).occurrences).toEqual(after.occurrences);
});
test('rotina abre a fila da seleção sem criar sessão; sessão antiga substitui o ciclo no dia seguinte', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(today + 'T15:00:00-03:00'));
  for (const title of ['Água', 'Alongamento']) await create(page, title);
  await page.getByRole('tab', { name: 'Rotinas', exact: true }).click();
  await page.getByRole('button', { name: 'Nova rotina', exact: true }).click();
  const form = page.locator('.routine-form');
  await form
    .getByLabel('Nome da rotina', { exact: true })
    .fill('Rotina diária');
  await form
    .getByRole('combobox', { name: 'Recorrência da rotina', exact: true })
    .selectOption('daily');
  await form.getByText('Adicionar missão existente', { exact: true }).click();
  for (const title of ['Água', 'Alongamento'])
    await form
      .locator('.mission-results')
      .getByRole('button')
      .filter({ hasText: title })
      .click();
  await form
    .getByRole('button', { name: 'Salvar rotina', exact: true })
    .click();
  await expect(form).not.toBeVisible();
  const run = async () => {
    await page.goto('/missoes?view=routines');
    await page
      .locator('.routine-card')
      .getByText('Mais ações', { exact: true })
      .click();
    await page
      .getByRole('button', { name: 'Executar rotina', exact: true })
      .click();
    await expect(page).toHaveURL(/\/executar\/[^?]+\?fila=selecao&ids=/);
  };
  await run();
  await expect(page.locator('.context')).toContainText('Seleção · 1 de 2');
  await run();
  // Lote 5c: executing a routine opens its queue; no saved session is created.
  expect((await state(page)).savedMissionSessions).toHaveLength(0);
  // A session saved before keeps working and is replaced the next day.
  await legacySession(page, ['Água', 'Alongamento'], 'Rotina diária');
  await page
    .getByRole('button', { name: 'Pausar sessão', exact: true })
    .click();
  await expect(page).toHaveURL(/view=sessions/);
  await page.goto('/missoes');
  await page.getByRole('tab', { name: 'Todas', exact: true }).click();
  const water = page.locator('.mission-task-row').filter({ hasText: 'Água' });
  await expect(
    water.getByRole('button', { name: 'Concluir Água', exact: true }),
  ).toHaveCount(0);
  await water.getByRole('link', { name: /^Em sessão ·/ }).click();
  await expect(page).toHaveURL(/\/sessoes$/);
  await page.getByRole('button', { name: 'Concluir', exact: true }).click();
  await expect(
    page.getByRole('region', { name: 'Resumo da sessão', exact: true }),
  ).toContainText('1 concluída');
  const before = await state(page);
  await page.clock.setFixedTime(new Date('2026-11-03T15:00:00-03:00'));
  await page.reload();
  await expect
    .poll(async () => (await state(page)).savedMissionSessions[0].status)
    .toBe('ended');
  expect((await state(page)).savedMissionSessions[0].occurrenceIds).toEqual([]);
  await run();
  await run();
  expect((await state(page)).savedMissionSessions).toHaveLength(1);
  expect((await state(page)).profile).toEqual(before.profile);
  await page.goto('/missoes?view=sessions');
  await expect(page.locator('.saved-session-card')).toHaveCount(0);
});
test('Projetos, Objetivos, Semana e Rotinas abrem direto; Aposentos fica na Jornada', async ({
  page,
}) => {
  await existingUser({ page });
  await page.goto('/');
  const wide = page.viewportSize()!.width > 1000;
  const nav = page.getByRole('navigation', {
    name: wide ? 'Navegação principal' : 'Navegação móvel',
    exact: true,
  });
  await expect(nav.getByRole('link')).toHaveText(
    wide
      ? [
          'Hoje',
          'Semana',
          'Missões',
          'Rotinas',
          'Projetos',
          'Objetivos',
          'Evolução',
          'Jornada',
        ]
      : ['Hoje', 'Semana', 'Evolução'],
  );
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // Semana: um clique nos dois.
  await nav.getByRole('link', { name: 'Semana', exact: true }).click();
  await expect(page).toHaveURL(/view=agenda/);
  for (const [name, url, heading] of [
    ['Rotinas', /view=routines/, 'Rotinas'],
    ['Projetos', /\/projetos$/, 'Projetos'],
    ['Objetivos', /view=objetivos/, 'Objetivos'],
  ] as const) {
    if (wide) await nav.getByRole('link', { name, exact: true }).click();
    else {
      await nav.getByRole('button', { name: 'Planejar' }).click();
      await page
        .getByRole('dialog', { name: 'Planejar' })
        .getByRole('link', { name: new RegExp(`^${name}`) })
        .click();
    }
    await expect(page).toHaveURL(url);
    await expect(
      page.getByRole('heading', { level: 1, name: heading, exact: true }),
    ).toBeVisible();
    // O destino aberto fica marcado: na lateral ou na faixa do topo.
    await expect(
      (wide
        ? nav
        : page.getByRole('navigation', { name: 'Planejar', exact: true })
      ).getByRole('link', { name, exact: true }),
    ).toHaveAttribute('aria-current', 'page');
  }
  await page.goto('/aposentos');
  // No mobile o Acampamento esconde a barra inferior; as abas ficam visíveis.
  if (wide)
    await expect(nav.getByRole('link', { name: 'Jornada' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  await expect(
    page
      .getByRole('navigation', { name: 'Jornada', exact: true })
      .getByRole('link', { name: 'Acampamento', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
  await page.goto('/mundo');
  await expect(page).toHaveURL(/\/mundo$/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
  ).toBe(false);
});
