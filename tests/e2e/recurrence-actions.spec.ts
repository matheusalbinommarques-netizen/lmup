import { expect, test, type Page } from '@playwright/test';
import { openCapture } from './capture';
import { expectFits } from './layout-guards';

// Fase 3, lote C: criar, editar, dispensar e encerrar repetições e planejar
// metas pela tela. Quarta, 16 de dezembro de 2026, 09:00.
const TODAY = '2026-12-16';

async function open(page: Page, path = '/missoes') {
  await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00-03:00`));
  await page.goto(path);
  await expect(
    page.getByRole('button', { name: 'Nova missão', exact: true }).first(),
  ).toBeVisible();
}
const read = (page: Page, store: string) =>
  page.evaluate(
    (name) =>
      new Promise<Record<string, unknown>[]>((resolve) => {
        const request = indexedDB.open('LevelMeUpDB');
        request.onsuccess = () => {
          const database = request.result;
          const all = database.transaction(name).objectStore(name).getAll();
          all.onsuccess = () => {
            database.close();
            resolve(all.result);
          };
        };
      }),
    store,
  );
const taskOf = async (page: Page, title: string) =>
  (await read(page, 'tasks')).find((task) => task.title === title);
const balance = async (page: Page) => {
  const [profile] = await read(page, 'profile');
  return [
    profile.gold,
    profile.totalXpEarned,
    (await read(page, 'activityEvents')).length,
  ];
};
/** Repetições que já existiam, com a versão do plano desde o início. */
const seed = (
  page: Page,
  rows: { id: number; title: string; recurrence: { startDate: string } }[],
) =>
  page.evaluate(
    (items) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('LevelMeUpDB');
        request.onsuccess = () => {
          const database = request.result;
          const tx = database.transaction(
            ['tasks', 'planVersions'],
            'readwrite',
          );
          for (const item of items) {
            const start = item.recurrence.startDate;
            const row = {
              source: 'personal',
              xp: 50,
              effort: 'small',
              rarity: 'common',
              completed: false,
              status: 'available',
              productivityVersion: 1,
              tracking: { method: 'direct' },
              subtasks: [],
              plannedDate: start,
              definitionRevision: 1,
              createdAt: `${start}T08:00:00.000Z`,
              ...item,
            };
            tx.objectStore('tasks').put(row);
            tx.objectStore('planVersions').put({
              id: `v-${item.id}`,
              taskId: item.id,
              sequence: 1,
              effectiveFrom: start,
              recordedAt: row.createdAt,
              definition: row,
            });
          }
          tx.oncomplete = () => {
            database.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    rows,
  );
async function weekDay(page: Page, label: string) {
  const region = page.getByRole('region', { name: label, exact: true });
  await expect(region).toBeVisible();
  const toggle = region.locator('.fold-toggle');
  if (
    (await toggle.count()) &&
    (await toggle.getAttribute('aria-expanded')) === 'false'
  )
    await toggle.click();
  return region;
}

test('cria cada tipo de repetição pelo formulário e muda a regra de hoje em diante', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await open(page);
  const form = page.getByRole('dialog').filter({ hasText: 'Uma nova missão' });
  const create = async (
    title: string,
    kind: string,
    fill: () => Promise<void>,
    preview: RegExp,
  ) => {
    await page
      .getByRole('button', { name: 'Nova missão', exact: true })
      .first()
      .click();
    await form.getByLabel('O que você quer fazer?').fill(title);
    await form.getByRole('tab', { name: 'Planejamento' }).click();
    await form
      .getByRole('combobox', { name: 'Recorrência', exact: true })
      .selectOption(kind);
    await fill();
    await expect(form.locator('.rule-preview')).toHaveText(preview);
    await expectFits(page);
    await form
      .getByRole('button', { name: 'Criar missão', exact: true })
      .click();
    await expect(form).toBeHidden();
  };
  const missed = form.getByLabel(/Se eu não fizer no dia/);

  await create(
    'Fechar as contas',
    'monthly',
    async () => {
      await form.getByLabel('Dia', { exact: true }).fill('31');
      await missed.selectOption('keep');
    },
    /Todo mês · dia 31\. Nos meses mais curtos, no último dia\. Próximas: 31\/12\/2026, 31\/01\/2027, 28\/02\/2027\./,
  );
  await create(
    'Separar comprovantes',
    'monthly',
    async () => {
      await form.getByLabel('Repete no').selectOption('weekday');
      await form
        .getByRole('combobox', { name: 'Qual', exact: true })
        .selectOption('-1');
      await form
        .getByRole('combobox', { name: 'Dia da semana', exact: true })
        .selectOption('5');
    },
    /última sexta\. Próximas: 25\/12\/2026, 29\/01\/2027, 26\/02\/2027\./,
  );
  await create(
    'Trocar a roupa de cama',
    'interval',
    () => form.getByLabel('Intervalo em dias').fill('15'),
    /A cada 15 dias\. Próximas: 16\/12\/2026, 31\/12\/2026, 15\/01\/2027\./,
  );
  await create(
    'Treinar',
    'frequency',
    async () => {
      await form.getByRole('spinbutton', { name: 'Dias por semana' }).fill('9');
      await expect(form.locator('.rule-preview')).toHaveClass(/invalid/);
      await form.getByRole('spinbutton', { name: 'Dias por semana' }).fill('3');
      await expect(missed).toHaveCount(0);
    },
    /3 dias por semana, de domingo a sábado\./,
  );
  await create(
    'Ler',
    'daily',
    async () => {
      await missed.selectOption('expire');
    },
    /Diariamente\. Próximas: 16\/12\/2026, 17\/12\/2026, 18\/12\/2026\./,
  );
  expect(await taskOf(page, 'Fechar as contas')).toMatchObject({
    recurrence: { kind: 'monthly', startDate: TODAY, monthDay: 31 },
    missedPolicy: 'keep',
  });
  expect(await taskOf(page, 'Separar comprovantes')).toMatchObject({
    recurrence: { kind: 'monthly', weekday: 5, nth: -1 },
  });
  expect(await taskOf(page, 'Treinar')).toMatchObject({
    plannedDate: null,
    recurrence: { kind: 'frequency', daysPerWeek: 3 },
  });

  // As mesmas datas no Hoje.
  await page.goto('/');
  const list = page.locator('.day-list');
  await expect(
    list.locator('> li', { hasText: 'Trocar a roupa de cama' }),
  ).toHaveCount(1);
  await expect(list.locator('> li', { hasText: 'Ler' })).toHaveCount(1);
  for (const title of ['Fechar as contas', 'Separar comprovantes', 'Treinar'])
    await expect(list.locator('> li', { hasText: title })).toHaveCount(0);

  // Editar pela página da missão: dia 31 vira dia 20, e a Semana acompanha.
  const id = (await taskOf(page, 'Fechar as contas'))!.id;
  await page.goto(`/missao/${String(id)}`);
  const section = page.getByRole('region', { name: 'Repetição' });
  await expect(section).toContainText('Todo mês · dia 31');
  await expectFits(page);
  await section.getByRole('button', { name: 'Editar a repetição' }).click();
  const edit = page.getByRole('dialog').filter({ hasText: 'Editar missão' });
  await expect(edit.getByLabel('Dia', { exact: true })).toHaveValue('31');
  await edit.getByLabel('Dia', { exact: true }).fill('20');
  await expect(edit.locator('.rule-preview')).toContainText(
    'Mudanças valem de hoje em diante',
  );
  await edit
    .getByRole('button', { name: /^Salvar/ })
    .first()
    .click();
  await expect(section).toContainText('dia 20');
  await page.goto('/missoes?view=agenda');
  await expect(await weekDay(page, 'Domingo, 20 dez.')).toContainText(
    'Fechar as contas',
  );
  expect(errors).toEqual([]);
});

test('pendentes: dispensar uma data, desfazer e encerrar sem tocar em saldo', async ({
  page,
}) => {
  await open(page);
  await seed(page, [
    {
      id: 9701,
      title: 'Pagar aluguel',
      recurrence: { kind: 'monthly', startDate: '2026-11-01', monthDay: 5 },
      missedPolicy: 'keep',
    } as never,
    {
      id: 9702,
      title: 'Enviar relatório',
      recurrence: { kind: 'weekly', startDate: '2026-11-13', days: [5] },
      missedPolicy: 'keep',
    } as never,
  ]);
  const before = await balance(page);
  await page.goto('/');
  const list = page.locator('.day-list');
  const rent = list.locator('> li[data-day-row]', { hasText: 'Pagar aluguel' });
  // Repetições iguais em aberto: uma linha, com as datas (6D-2).
  await expect(rent).toHaveCount(1);
  await rent.getByRole('button', { name: '2 vezes: 5 nov., 5 dez.' }).click();
  await expect(rent).toHaveCount(2);
  await expect(rent.first()).toContainText('5 nov');
  await expect(rent.last()).toContainText('5 dez');

  // Datas da mesma conta ficam juntas, e a Semana também diz de quando são.
  const titles = await list.locator('> li[data-day-row]').allInnerTexts();
  const rents = titles.flatMap((text, index) =>
    text.includes('Pagar aluguel') ? [index] : [],
  );
  expect(rents[1] - rents[0]).toBe(1);

  // Cinco em aberto: a mais antiga, com as três primeiras datas e "mais 2".
  const report = list.locator('> li[data-day-row]', {
    hasText: 'Enviar relatório',
  });
  await expect(report).toHaveCount(1);
  await expect(report).toContainText('13 nov');
  await report
    .getByRole('button', { name: '5 vezes: 13 nov., 20 nov., 27 nov., mais 2' })
    .click();
  await expect(report).toHaveCount(5);

  await rent
    .first()
    .getByRole('button', { name: 'Mais ações para Pagar aluguel' })
    .click();
  await page
    .getByRole('button', { name: 'Dispensar esta data' })
    .filter({ visible: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Dispensar esta data?' });
  await dialog.getByLabel('Motivo (opcional)').fill('Já estava pago');
  await expectFits(page);
  await dialog.getByRole('button', { name: 'Dispensar', exact: true }).click();
  await expect(rent).toHaveCount(1);
  await expect(rent).toContainText('5 dez');
  await page.getByRole('button', { name: 'Desfazer', exact: true }).click();
  await expect(rent).toHaveCount(2);

  // Encerrar mantendo as abertas; depois voltar a repetir.
  await page.goto('/missoes?view=agenda');
  const today = await weekDay(page, 'Hoje');
  await expect(today).toContainText('de quinta, 5 nov.');
  await expect(today).toContainText('de sábado, 5 dez.');
  await page.goto('/missao/9701');
  const section = page.getByRole('region', { name: 'Repetição' });
  await expect(section).toContainText('Em aberto (2)');
  await section.getByRole('button', { name: 'Encerrar a repetição' }).click();
  const end = page.getByRole('dialog', { name: 'Encerrar a repetição?' });
  await expect(end).toContainText('2 datas estão em aberto');
  await expectFits(page);
  await end.getByRole('button', { name: 'Encerrar e manter abertas' }).click();
  await expect(section).toContainText('Encerrada: não cria novas datas.');
  await expect(section).toContainText('Em aberto (2)');
  expect(
    ((await taskOf(page, 'Pagar aluguel'))!.recurrence as { endDate: string })
      .endDate,
  ).toBe('2026-12-15');
  await section
    .getByRole('button', { name: /^Dispensar a de/ })
    .first()
    .click();
  await dialog.getByRole('button', { name: 'Dispensar', exact: true }).click();
  await expect(section).toContainText('Em aberto (1)');
  await section.getByRole('button', { name: 'Voltar a repetir' }).click();
  await expect(
    section.getByRole('button', { name: 'Encerrar a repetição' }),
  ).toBeVisible();
  expect(await balance(page)).toEqual(before);
});

test('meta semanal: planejar, trocar o dia, concluir e contar dias', async ({
  page,
}) => {
  await open(page, '/');
  const { field: capture, preview, notice } = await openCapture(page);
  await capture.fill('Treinar 3x por semana 40min');
  await expect(preview).toContainText(
    'Vai repetir: 3 dias por semana · os dias você escolhe na Semana',
  );
  await expectFits(page);
  await capture.press('Enter');
  await expect(notice).toContainText('Repetição criada: Treinar');
  await page.goto('/missoes?view=agenda');
  const goals = page.getByRole('region', { name: 'Metas da semana' });
  await expect(goals).toContainText('0 de 3 dias');
  await expect(goals).toContainText(
    '3 dias ainda sem lugar: 2 h, fora da carga dos dias',
  );
  await expectFits(page);
  const plan = async (day: RegExp) => {
    await goals
      .getByRole('button', { name: 'Planejar um dia de Treinar' })
      .click();
    await page
      .locator('.day-option')
      .filter({ visible: true, hasText: day })
      .click();
  };
  await plan(/^Hoje/);
  await expect(goals).toContainText('2 dias ainda sem lugar');
  await plan(/^Amanhã/);
  await expect(goals).toContainText('1 dia ainda sem lugar');
  // Trocar o dia não duplica.
  const tomorrow = await weekDay(page, 'Amanhã');
  await expect(tomorrow).toContainText('Treinar');
  await tomorrow
    .getByRole('button', { name: 'Mais ações para Treinar' })
    .click();
  await page
    .locator('.day-option')
    .filter({ visible: true, hasText: /^Sexta/ })
    .click();
  await expect(await weekDay(page, 'Sexta, 18 dez.')).toContainText('Treinar');
  await expect(goals).toContainText('planejada: qua 16, sex 18');
  expect(await read(page, 'occurrences')).toHaveLength(2);
  await page.getByRole('button', { name: 'Desfazer', exact: true }).click();
  await expect(goals).toContainText('planejada: qua 16, qui 17');

  // Concluir hoje conta um dia.
  await page.goto('/');
  const row = page.locator('.day-list > li', { hasText: 'Treinar' });
  await expect(row).toContainText('0 de 3 dias na semana');
  await row.getByRole('button', { name: 'Concluir Treinar' }).click();
  await expect(row).toContainText('1 de 3 dias na semana');
  await page.goto('/missoes?view=agenda');
  await expect(goals).toContainText('1 de 3 dias');
  await expect(goals).toContainText('feita: qua 16');
  expect(
    (await read(page, 'activityEvents')).filter(
      (event) => event.kind === 'task',
    ),
  ).toHaveLength(1);
});

test('captura: conta do mês pendente até resolver e "sem dia" no Hoje', async ({
  page,
}) => {
  await open(page, '/');
  const { field: capture, preview, notice } = await openCapture(page);
  await capture.fill('Pagar internet todo dia 10 às 9h 15min');
  await expect(preview).toContainText(
    'Vai repetir: Todo mês · dia 10 · a partir de domingo, 10 jan. 2027, 09:00',
  );
  await preview.getByLabel('Fica pendente até eu resolver').check();
  await capture.press('Enter');
  await expect(notice).toContainText('Repetição criada: Pagar internet');
  expect(await taskOf(page, 'Pagar internet')).toMatchObject({
    recurrence: { kind: 'monthly', startDate: TODAY, monthDay: 10 },
    missedPolicy: 'keep',
    plannedTime: '09:00',
    estimatedMinutes: 15,
  });
  await capture.fill('Comprar lâmpada sem dia');
  await expect(preview).toContainText('Vai para: Sem dia');
  await capture.press('Enter');
  await expect
    .poll(async () => (await taskOf(page, 'Comprar lâmpada'))?.plannedDate)
    .toBeNull();
});
