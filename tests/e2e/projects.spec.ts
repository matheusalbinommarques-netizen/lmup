import { expect, test, type Page } from '@playwright/test';
import { expectFits } from './layout-guards';

// Fase 4, lote 4A: a central de projetos (cenário C4 da §8.6.6). Dois projetos
// disputam o mesmo tempo livre; a ordem é da pessoa e decide quem fica com ele.
// Segunda, 16 de novembro de 2026, 09:00.
const TODAY = '2026-11-16';
const FRIDAY = '2026-11-20';

async function seed(page: Page, capacity: number | null = 60) {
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
const row = (page: Page, name: string) =>
  page.locator('[data-project]').filter({
    has: page.getByRole('heading', { name, exact: true }),
  });
const names = (page: Page) => page.locator('[data-project] h2').allInnerTexts();
const overview = (page: Page) =>
  page.getByRole('region', { name: 'Visão geral dos projetos ativos' });

test('a ordem da pessoa decide quem fica com o tempo, e a conta fecha', async ({
  page,
  isMobile,
}) => {
  await seed(page);
  // 5 dias de 1 h, menos a hora dos convites: 4 h livres até sexta.
  // Pintar leva 2 h, e nenhum dia tem isso: cabe, mas não inteira.
  await expect(row(page, 'Reformar o quarto')).toContainText('Cabe se dividir');
  await expect(row(page, 'Festa da Lia')).toContainText('Não cabe');
  await expect(row(page, 'Festa da Lia')).toContainText('falta 1 h');
  await expect(
    page.getByRole('heading', { name: '“Festa da Lia” não cabe até o prazo' }),
  ).toBeVisible();

  // A conta, a um clique, mostra de onde vem cada número.
  await row(page, 'Festa da Lia')
    .getByRole('button', { name: 'Ver a conta de Festa da Lia' })
    .click();
  const account = row(page, 'Festa da Lia').locator('.detail');
  await expect(account).toContainText(/fora o já planejado\s*4 h/);
  await expect(account).toContainText(/acima na sua ordem\s*− 3 h/);
  await expect(account).toContainText(/Ainda precisa de lugar\s*− 2 h/);
  await expect(account).toContainText(/Falta tempo livre\s*1 h/);
  await expect(account).toContainText(/Atividades feitas\s*0 de 2/);

  // Trocar a ordem, sem arrastar e com o teclado: o foco acompanha a linha.
  if (isMobile)
    await page.getByRole('button', { name: 'Mudar a ordem' }).click();
  const up = page.getByRole('button', { name: 'Subir Festa da Lia' }).first();
  await up.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toContainText(
    '“Festa da Lia” agora é o 1º.',
  );
  await expect
    .poll(() => names(page))
    .toEqual(['Festa da Lia', 'Reformar o quarto', 'Fotos da família']);
  await expect(
    page.getByRole('button', { name: 'Descer Festa da Lia' }).first(),
  ).toBeFocused();
  if (isMobile) await page.getByRole('button', { name: 'Pronto' }).click();
  await expect(row(page, 'Festa da Lia')).toContainText('Cabe');
  await expect(row(page, 'Reformar o quarto')).toContainText('Não cabe');

  // A ordem fica gravada e pode voltar.
  await page.getByRole('button', { name: 'Desfazer ordem' }).click();
  await expect
    .poll(() => names(page))
    .toEqual(['Reformar o quarto', 'Festa da Lia', 'Fotos da família']);
  await expectFits(page);
});

test('ter dia não basta: dia cheio é dito, e nada muda sozinho', async ({
  page,
}) => {
  await seed(page);
  // Os convites (1 h) já ocupam hoje. Medir (1 h) vai para o mesmo dia.
  const room = row(page, 'Reformar o quarto');
  await room
    .getByRole('button', { name: 'Dia de Medir o quarto: Escolher dia' })
    .click();
  await room.getByRole('button', { name: /^Hoje/ }).click();
  await expect(
    room.getByRole('button', { name: 'Dia de Medir o quarto: Hoje' }),
  ).toBeVisible();
  // Quem está abaixo na ordem é quem teria de sair do dia.
  const party = row(page, 'Festa da Lia');
  await party
    .getByRole('button', { name: 'Ver a conta de Festa da Lia' })
    .click();
  await expect(party.locator('.detail')).toContainText(
    'No plano atual, 1 h passa do tempo de hoje.',
  );
  await expect(party.locator('.detail')).toContainText(
    /Teria de sair de dias cheios\s*− 1 h/,
  );
  // A atividade maior que um dia de 1 h só cabe dividida.
  await expect(room).toContainText('Cabe se dividir');
  await expect(
    party.getByRole('button', { name: 'Dia de Mandar os convites: Hoje' }),
  ).toBeVisible();
});

test('próxima ação segue a etapa e ganha dia ali mesmo, com desfazer', async ({
  page,
}) => {
  await seed(page);
  const room = row(page, 'Reformar o quarto');
  await expect(
    room.getByRole('link', { name: 'Medir o quarto' }),
  ).toBeVisible();
  await room
    .getByRole('button', { name: 'Dia de Medir o quarto: Escolher dia' })
    .click();
  await room.getByRole('button', { name: /^Amanhã/ }).click();
  await expect(page.getByRole('status')).toContainText(
    '“Medir o quarto” foi para Amanhã.',
  );
  await expect(
    room.getByRole('button', { name: 'Dia de Medir o quarto: Amanhã' }),
  ).toBeVisible();
  await expect(room).toContainText('2 h sem dia');
  await page.getByRole('button', { name: 'Desfazer', exact: true }).click();
  await expect(
    room.getByRole('button', { name: 'Dia de Medir o quarto: Escolher dia' }),
  ).toBeVisible();
});

test('estimar o que falta detalhar entra na conta, separado das atividades', async ({
  page,
}) => {
  await seed(page);
  const photos = row(page, 'Fotos da família');
  // Sem nenhuma duração não há total: 15 min seria só a convenção.
  await expect(photos).toContainText('1 atividade sem duração');
  await photos
    .getByRole('button', { name: 'Mais ações para Fotos da família' })
    .click();
  await photos.getByRole('button', { name: 'Editar projeto' }).click();
  const dialog = page.getByRole('dialog', { name: 'Editar projeto' });
  await dialog
    .getByLabel('Horas que faltam além das atividades (opcional)')
    .fill('1,5');
  await dialog.getByRole('button', { name: 'Salvar projeto' }).click();
  await expect(dialog).toBeHidden();
  await expect(photos).toContainText('cerca de 1h45');
  await expect(overview(page)).toContainText('1h30 por detalhar');
  await photos
    .getByRole('button', { name: 'Ver a conta de Fotos da família' })
    .click();
  await expect(photos.locator('.detail')).toContainText(
    /estimado em 16 nov\.\s*1h30/,
  );
  // Ajustar ali mesmo, com volta, sem abrir o formulário.
  await photos.getByRole('button', { name: 'Ajustar a estimativa' }).click();
  await photos
    .getByLabel('Horas que ainda faltam, além das atividades')
    .fill('4');
  await photos.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(photos).toContainText('cerca de 4h15');
  await photos.getByRole('button', { name: 'Desfazer ajuste' }).click();
  await expect(photos).toContainText('cerca de 1h45');
  await expect(photos.locator('.detail')).toContainText(
    'Sem prazo, não há o que comparar',
  );
});

test('sem tempo informado só mostra o ritmo; pausado fica fora e volta', async ({
  page,
}) => {
  await seed(page, null);
  await expect(row(page, 'Reformar o quarto')).toContainText('Pede 3 h até lá');
  await expect(overview(page)).toContainText('Não informado');
  await expect(
    overview(page).getByRole('link', { name: 'Informar meu tempo por dia' }),
  ).toHaveAttribute('href', '/config#capacidade');
  expect(await names(page)).not.toContain('Violão');
  await page.getByRole('button', { name: 'Pausados 1' }).click();
  await page.getByRole('button', { name: 'Retomar Violão' }).click();
  await page.getByRole('button', { name: 'Ativos 4' }).click();
  // Voltou no lugar que tinha: depois dos três que já estavam na ordem.
  expect((await names(page)).at(-1)).toBe('Violão');
});

test('a página do projeto mostra a mesma conta e leva ao próximo', async ({
  page,
}) => {
  await seed(page);
  await page.getByRole('link', { name: 'Reformar o quarto' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Reformar o quarto' }),
  ).toBeVisible();
  await expect(page.getByText('Falta fazer 3 h')).toBeVisible();
  await page
    .getByRole('link', { name: 'Próximo projeto: Festa da Lia' })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Festa da Lia' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Ir para outro projeto' }).click();
  await page.getByRole('link', { name: '3. Fotos da família' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Fotos da família' }),
  ).toBeVisible();
  await expectFits(page);
});

test('arrastar muda a ordem no desktop', async ({ page, isMobile }) => {
  test.skip(isMobile, 'No celular a ordem muda pelas setas.');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seed(page);
  await row(page, 'Fotos da família')
    .locator('.rank')
    .dragTo(row(page, 'Reformar o quarto'), {
      targetPosition: { x: 200, y: 6 },
    });
  await expect
    .poll(() => names(page))
    .toEqual(['Fotos da família', 'Reformar o quarto', 'Festa da Lia']);
});
