import { expect, test, type Page } from '@playwright/test';
import { expectFits } from './layout-guards';

// Fase 3, lote A: tempo disponível por dia, carga do dia e da semana,
// "Ver o que pode sair", seletor de dia com carga e desfazer.
// Segunda, 16 de novembro de 2026, 09:00.
const TODAY = '2026-11-16';

type Capacity = {
  week?: Record<string, number>;
  dates?: Record<string, number>;
  reserve?: number;
};

async function seed(page: Page, capacity?: Capacity) {
  await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00-03:00`));
  await page.goto('/missoes');
  await expect(
    page.getByRole('button', { name: 'Nova missão', exact: true }),
  ).toBeVisible();
  await page.evaluate(
    ({ today, capacity }) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('LevelMeUpDB');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          const tx = database.transaction(['tasks', 'profile'], 'readwrite');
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
            plannedTime: null,
            estimatedMinutes: null,
            plannedDate: today,
            createdAt: `${today}T08:00:00.000Z`,
          };
          const tasks = tx.objectStore('tasks');
          const rows = [
            { id: 9501, title: 'Escrever relatório', estimatedMinutes: 90 },
            { id: 9502, title: 'Arrumar armário', estimatedMinutes: 45 },
            { id: 9503, title: 'Ligar para o banco' },
            {
              id: 9504,
              title: 'Consulta',
              plannedTime: '16:00',
              estimatedMinutes: 60,
            },
            {
              id: 9505,
              title: 'Meditar',
              estimatedMinutes: 10,
              recurrence: { kind: 'daily', startDate: today },
            },
          ];
          for (const row of rows) tasks.put({ ...base, ...row });
          const profile = tx.objectStore('profile').get(1);
          profile.onsuccess = () => {
            const value = profile.result;
            delete value.firstUse;
            if (capacity) value.dayCapacity = capacity;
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
    { today: TODAY, capacity },
  );
  await page.goto('/');
}

const load = (page: Page) =>
  page.getByRole('region', { name: 'Carga de hoje' });
const planned = (page: Page, id: number) =>
  page.evaluate(
    (id) =>
      new Promise((resolve) => {
        const request = indexedDB.open('LevelMeUpDB');
        request.onsuccess = () => {
          const database = request.result;
          const get = database
            .transaction('tasks')
            .objectStore('tasks')
            .get(id);
          get.onsuccess = () => {
            database.close();
            resolve(get.result.plannedDate ?? null);
          };
        };
      }),
    id,
  );

test('sem tempo informado, o Hoje soma o plano e não compara', async ({
  page,
}) => {
  await seed(page);
  // 90 + 45 + 15 (sem duração) + 60 + 10.
  await expect(load(page)).toContainText('3h40 planejadas');
  await expect(load(page)).toContainText('1 sem duração (conta 15 min)');
  await expect(load(page)).not.toContainText(/passa|sobram|cabe/);

  // Informar o tempo só de hoje liga a comparação.
  await load(page)
    .getByRole('button', { name: 'Definir tempo disponível' })
    .click();
  const dialog = page.getByRole('dialog', { name: /Tempo disponível/ });
  await dialog.getByLabel('Quanto tempo você tem').fill('3h');
  await dialog.getByLabel('Só 16/11').check();
  await dialog.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(load(page)).toContainText('3h40 planejadas de 3 h');
  await expect(load(page)).toContainText('passa 40 min');
});

test('ver o que pode sair: muda de dia, pula a repetição e desfaz tudo', async ({
  page,
}) => {
  await seed(page, { week: { '1': 180, '2': 60 } });
  await load(page).getByRole('button', { name: 'Ver o que pode sair' }).click();
  const dialog = page.getByRole('dialog', { name: 'Replanejar hoje' });
  // Agrupa pelo que muda na escolha; não diz o que sacrificar.
  await expect(dialog.getByRole('heading', { level: 3 })).toHaveText([
    'Sem hora marcada',
    'Com hora marcada ou prazo',
    'Rotinas e repetições',
  ]);
  await expect(dialog).toContainText('passa 40 min');

  await dialog
    .getByRole('button', { name: 'Levar Arrumar armário para Amanhã' })
    .click();
  await expect(dialog).not.toContainText('passa 40 min');
  await expect.poll(() => planned(page, 9502)).toBe('2026-11-17');

  await dialog
    .getByRole('button', { name: 'Pular Meditar só neste dia' })
    .click();
  await expect(dialog.getByText('Meditar', { exact: true })).toHaveCount(0);

  // Desfazer volta na ordem inversa: primeiro o pulo, depois a mudança.
  await dialog.getByRole('button', { name: 'Desfazer' }).click();
  await expect(dialog.getByText('Meditar', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Desfazer' }).click();
  await expect(dialog.getByText('Arrumar armário')).toBeVisible();
  await expect.poll(() => planned(page, 9502)).toBe(TODAY);
  await expect(dialog).toContainText('passa 40 min');
});

test('seletor de dia mostra a carga com a missão e o aviso tem desfazer', async ({
  page,
}) => {
  await seed(page, { week: { '2': 60, '3': 240, '4': 0 } });
  await page.goto('/missoes?view=agenda&mode=day');
  await page.goto('/');
  const row = page.locator('.day-list > li', { hasText: 'Escrever relatório' });
  await row.getByRole('button', { name: /^Mais ações/ }).click();
  await page
    .getByRole('menuitem', { name: 'Remarcar' })
    .or(page.getByRole('button', { name: 'Remarcar', exact: true }))
    .first()
    .click();
  const dialog = page.getByRole('dialog', { name: 'Remarcar', exact: true });
  const tuesday = dialog.getByRole('button', { name: /^Amanhã/ });
  // 90 min + a repetição de 10 num dia de 1 h.
  await expect(tuesday).toContainText('com esta, passa 40 min');
  const wednesday = dialog.getByRole('button', { name: /^Quarta, 18/ });
  await expect(wednesday).toContainText('cabe, sobram 2h20');
  await expect(
    dialog.getByRole('button', { name: /^Quinta, 19/ }),
  ).toContainText('dia sem tempo');
  await wednesday.click();
  await expect.poll(() => planned(page, 9501)).toBe('2026-11-18');
  await expect(row).toHaveCount(0);
  await page.getByRole('button', { name: 'Desfazer' }).first().click();
  await expect.poll(() => planned(page, 9501)).toBe(TODAY);
  await expect(row).toBeVisible();
});

test('Semana compara os dias sem tratar zero como não informado', async ({
  page,
}) => {
  await seed(page, { week: { '1': 180, '2': 0 } });
  await page.goto('/missoes?view=agenda');
  const week = page.locator('.list-heading');
  // Os dois dias informados passam: 40 min hoje e 10 no dia de tempo zero.
  await expect(week).toContainText('2 dias passam do tempo');
  await expect(week).toContainText('nos 2 dias com tempo informado');
  await expect(
    page
      .getByRole('region', { name: 'Hoje', exact: true })
      .getByText('passa 40 min'),
  ).toBeVisible();
  const tuesday = page.getByRole('region', { name: 'Amanhã', exact: true });
  await expect(tuesday).toContainText('dia sem tempo');
  const wednesday = page.getByRole('region', {
    name: 'Quarta, 18 nov.',
    exact: true,
  });
  await expect(wednesday).not.toContainText(/dia sem tempo|passa|sobram/);
  await expectFits(page);
});

test('Configurações: copia o dia, guarda a margem e mantém o vazio', async ({
  page,
}) => {
  await seed(page);
  await page.goto('/config#capacidade');
  const card = page.locator('#capacidade');
  await card.getByLabel('Segunda', { exact: true }).fill('2h30');
  await card
    .getByLabel('Copiar Segunda para')
    .selectOption({ label: 'Segunda a sexta' });
  await card.getByLabel('Sábado', { exact: true }).fill('0');
  await card.getByLabel('20%').check();
  await card.getByRole('button', { name: 'Salvar tempo por dia' }).click();
  await expect(page.getByText('Tempo disponível salvo.')).toBeVisible();
  await page.reload();
  await expect(card.getByLabel('Sexta', { exact: true })).toHaveValue('2h30');
  await expect(card.getByLabel('Sábado', { exact: true })).toHaveValue('0 h');
  await expect(card.getByLabel('Domingo', { exact: true })).toHaveValue('');
  await expect(card.getByLabel('20%')).toBeChecked();
  await expectFits(page);
  // 3h40 num dia de 2h30: a reserva já está dentro das 2h30.
  await page.goto('/');
  await expect(load(page)).toContainText('passa 1h10');
  await expect(load(page)).toContainText('reserva 30 min');
});

test('texto a 200% em 320 px: Hoje, Semana e seletor não transbordam', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await seed(page, { week: { '1': 180, '2': 0, '3': 240 } });
  await page.addInitScript(() =>
    addEventListener('DOMContentLoaded', () => {
      document.documentElement.style.fontSize = '200%';
    }),
  );
  await page.goto('/');
  await expect(load(page)).toContainText('passa 40 min');
  await expectFits(page);
  await load(page).getByRole('button', { name: 'Ver o que pode sair' }).click();
  const dialog = page.getByRole('dialog', { name: 'Replanejar hoje' });
  await expect(dialog.getByText('Arrumar armário')).toBeVisible();
  await expectFits(page);
  await page.goto('/missoes?view=agenda');
  await expect(page.locator('.list-heading')).toContainText(
    '2 dias passam do tempo',
  );
  await expectFits(page);
});
