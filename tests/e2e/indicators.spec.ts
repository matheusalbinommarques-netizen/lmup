import { expect, test, type Page } from '@playwright/test';
import { expectNoPageOverflow } from './layout-guards';

// Fase 5, lote 5C (§8.7.4): indicadores iguais nas três camadas.
async function seed(page: Page) {
  await page.clock.setFixedTime(new Date('2026-11-16T10:00:00-03:00'));
  await page.goto('/evolucao');
  await expect(
    page.getByRole('region', { name: 'Revisão semanal' }),
  ).toBeVisible();
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('LevelMeUpDB');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(
        [
          'tasks',
          'occurrences',
          'activityEvents',
          'executionRecords',
          'areas',
          'projects',
          'profile',
        ],
        'readwrite',
      );
      tx.objectStore('areas').put({
        id: 6,
        nome: 'Estudos',
        domain: 'knowledge',
        ordem: 1,
      });
      tx.objectStore('areas').put({
        id: 7,
        nome: 'Casa',
        domain: 'home',
        ordem: 2,
      });
      tx.objectStore('projects').put({
        id: 31,
        name: 'Curso de desenho',
        status: 'em_andamento',
        areaId: 6,
        stages: [],
        createdAt: '2026-10-20T12:00:00.000Z',
      });
      const task = {
        source: 'personal',
        xp: 0,
        effort: 'small',
        rarity: 'common',
        productivityVersion: 1,
        tracking: { method: 'direct' },
        recurrence: null,
        createdAt: '2026-10-20T12:00:00.000Z',
      };
      // Cinco aulas feitas, uma por fazer; só a primeira foi medida.
      for (let n = 1; n <= 5; n++) {
        const day = `2026-11-0${n + 1}`;
        const id = 9700 + n;
        tx.objectStore('tasks').put({
          ...task,
          id,
          title: `Aula ${n}`,
          areaId: 6,
          projectId: 31,
          estimatedMinutes: 30,
          plannedDate: day,
          completed: true,
          status: 'done',
        });
        tx.objectStore('occurrences').put({
          id: `mission:${id}:${day}`,
          taskId: id,
          title: `Aula ${n}`,
          originDate: day,
          plannedDate: day,
          originalTime: null,
          areaId: 6,
          projectId: 31,
          baseXp: 0,
          steps: [],
          checkedSteps: [],
          value: 1,
          tracking: { method: 'direct' },
          estimatedMinutes: 30,
          due: { xp: 0, gold: 0, food: 0 },
          status: 'completed',
          revision: 1,
          completedLocalDate: day,
          completedAt: `${day}T12:00:00Z`,
          completionEventId: `aula:${n}`,
        });
        tx.objectStore('activityEvents').put({
          id: `aula:${n}`,
          kind: 'task',
          sequence: id,
          taskId: id,
          taskTitle: `Aula ${n}`,
          areaId: 6,
          date: day,
          occurrenceDate: day,
          occurrenceId: `mission:${id}:${day}`,
          occurredAt: `${day}T12:00:00Z`,
          baseXp: 0,
          reward: { xp: 0, gold: 0, food: 0 },
          modifiers: { xpMultiplier: 1, goldMultiplier: 1, foodMultiplier: 1 },
          awardedStages: [],
          ecoClaimedBefore: 1,
          protectionDays: 0,
        });
      }
      tx.objectStore('tasks').put({
        ...task,
        id: 9706,
        title: 'Aula 6',
        areaId: 6,
        projectId: 31,
        plannedDate: '2026-11-20',
        estimatedMinutes: 30,
        completed: false,
        status: 'available',
      });
      tx.objectStore('executionRecords').put({
        id: 'aula-1',
        occurrenceId: 'mission:9701:2026-11-02',
        before: 0,
        after: 1,
        minutes: 50,
        executedAt: '2026-11-02T12:00:00Z',
        localDate: '2026-11-02',
        localTime: '09:00',
        timezone: 'America/Sao_Paulo',
        offsetMinutes: -180,
        recordedAt: '2026-11-02T12:00:00Z',
        correction: false,
        method: 'direct',
        revision: 1,
      });
      const profile = tx.objectStore('profile');
      const get = profile.get(1);
      get.onsuccess = () =>
        profile.put({
          ...get.result,
          lifeWheel: {
            version: 1,
            checkins: [],
            focus: { home: { since: '2026-11-10T12:00:00.000Z' } },
          },
        });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
}

test('esforço, progresso, resultado e tempo por área, sem ver o jogo', async ({
  page,
}) => {
  await seed(page);
  await page.getByRole('link', { name: 'Ver indicadores →' }).click();
  await expect(
    page.getByRole('heading', { name: 'Indicadores', level: 1 }),
  ).toBeVisible();

  const project = page
    .getByRole('list', { name: 'Projetos', exact: true })
    .getByRole('listitem');
  await expect(project).toContainText('Curso de desenho');
  await expect(project).toContainText('5 conclusões · 50 min medidos');
  await expect(project).toContainText('5 de 6 missões');
  await expect(project).toContainText('Em aberto');

  // Medido e estimado separados; a área em foco aparece mesmo sem registro.
  const areas = page.getByRole('region', { name: 'Tempo por área' });
  await expect(
    areas.getByRole('listitem').filter({ hasText: 'Estudos' }),
  ).toContainText('50 min medidos + 2 h estimadas · 5 conclusões');
  const home = areas.getByRole('listitem').filter({ hasText: 'Casa' });
  await expect(home).toContainText('em foco');
  await expect(home).toContainText('Nada registrado');

  // O período muda a conta inteira.
  await page.getByRole('button', { name: '7 dias', exact: true }).click();
  await expect(project).toContainText('Nada registrado');
  await expect(project).toContainText('5 de 6 missões');

  await expect(page.locator('main')).not.toContainText(
    /Nível \d|\d XP|Ouro|Comida/,
    { useInnerText: true },
  );
  await page.getByRole('link', { name: 'Ver extrato de XP →' }).click();
  await expect(
    page.getByRole('heading', { name: 'Meu progresso', level: 1 }),
  ).toBeVisible();
  await page
    .getByRole('main')
    .getByRole('link', { name: 'Indicadores', exact: true })
    .click();
  await expect(page).toHaveURL(/\/indicadores$/);
});

test('muitas concluídas ficam recolhidas no projeto, e abrem sob demanda', async ({
  page,
}) => {
  await seed(page);
  await page.goto('/projetos/31');
  await expect(
    page.getByRole('link', { name: 'Aula 6' }).first(),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Aula 2' })).toBeHidden();
  await page.locator('summary', { hasText: '5 concluídas' }).click();
  await expect(page.getByRole('link', { name: 'Aula 2' })).toBeVisible();
});

test('320 px com texto a 200%: sem transbordo', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await seed(page);
  await page.goto('/indicadores');
  await expect(
    page.getByRole('region', { name: 'Tempo por área' }),
  ).toContainText('Estudos');
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  await expectNoPageOverflow(page, 'indicadores');
});
