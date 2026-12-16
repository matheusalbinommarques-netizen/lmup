import { expect, type Page } from '@playwright/test';

/** Cenário C4 da §8.6.6, para as specs da central e do ciclo de vida. */
export const TODAY = '2026-11-16';
export const FRIDAY = '2026-11-20';

export async function seed(page: Page, capacity: number | null = 60) {
  await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00-03:00`));
  await page.goto('/projetos');
  await expect(
    page.getByRole('heading', { name: 'O que você quer construir?' }),
  ).toBeVisible();
  await page.evaluate(
    ({ today, friday, capacity }) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('LevelMeUpDB');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          const tx = database.transaction(
            ['tasks', 'projects', 'profile'],
            'readwrite',
          );
          const projects = tx.objectStore('projects');
          const project = (id: number, name: string, extra = {}) =>
            projects.put({
              id,
              name,
              vision: '',
              status: 'em_andamento',
              createdAt: `${today}T08:00:00.000Z`,
              revision: 1,
              rewardGranted: false,
              stages: [],
              ...extra,
            });
          project(1, 'Reformar o quarto', {
            targetDate: friday,
            stages: [
              { id: 'orcar', title: 'Orçar' },
              { id: 'pintar', title: 'Pintar' },
            ],
          });
          project(2, 'Festa da Lia', { targetDate: friday });
          project(3, 'Fotos da família');
          project(4, 'Violão', { status: 'pausado' });
          const tasks = tx.objectStore('tasks');
          const task = (
            id: number,
            title: string,
            projectId: number,
            minutes: number | null,
            extra = {},
          ) =>
            tasks.put({
              id,
              title,
              projectId,
              estimatedMinutes: minutes,
              source: 'personal',
              xp: 50,
              effort: 'small',
              rarity: 'common',
              completed: false,
              status: 'available',
              productivityVersion: 1,
              tracking: { method: 'direct' },
              recurrence: null,
              plannedTime: null,
              plannedDate: null,
              createdAt: `${today}T08:00:00.000Z`,
              ...extra,
            });
          // A etapa vem antes do número: "Pintar" foi criada primeiro.
          task(11, 'Pintar a parede', 1, 120, { projectStageId: 'pintar' });
          task(12, 'Medir o quarto', 1, 60, { projectStageId: 'orcar' });
          task(21, 'Mandar os convites', 2, 60, { plannedDate: today });
          task(22, 'Comprar a decoração', 2, 120);
          task(31, 'Separar as caixas', 3, null);
          task(41, 'Trocar as cordas', 4, 30);
          const profile = tx.objectStore('profile').get(1);
          profile.onsuccess = () => {
            const value = profile.result;
            delete value.firstUse;
            if (capacity !== null)
              value.dayCapacity = {
                week: Object.fromEntries(
                  [0, 1, 2, 3, 4, 5, 6].map((day) => [String(day), capacity]),
                ),
              };
            tx.objectStore('profile').put(value);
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
    { today: TODAY, friday: FRIDAY, capacity },
  );
  await page.reload();
  await expect(row(page, 'Reformar o quarto')).toBeVisible();
}
export const row = (page: Page, name: string) =>
  page.locator('[data-project]').filter({
    has: page.getByRole('heading', { name, exact: true }),
  });
export const names = (page: Page) =>
  page.locator('[data-project] h2').allInnerTexts();
export const overview = (page: Page) =>
  page.getByRole('region', { name: 'Visão geral dos projetos ativos' });
