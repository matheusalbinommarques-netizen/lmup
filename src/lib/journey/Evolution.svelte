<script lang="ts">
  import { guardUpdates } from './guardUpdates';
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import ObjectivesSection from '$lib/objectives/ObjectivesSection.svelte';
  import ObjectiveDetail from '$lib/objectives/ObjectiveDetail.svelte';
  import { journeyQuery, type JourneySnapshot } from '$services/journeyQuery';
  import { evolutionView } from '$services/evolution';
  import { silenceText, silentFocus } from '$services/reviewDirection';
  import { dateKey } from '$services/rewardService';
  import { addCalendarDays } from '$services/calendar';
  import { todayView } from './todayView';
  import { objectives } from '$lib/objectives/store';
  import { changeSummary } from '$lib/objectives/objectives';
  import ListHeading from './ListHeading.svelte';
  import { shortDate } from './projectText';
  import Button from '$lib/ui/Button.svelte';
  import Icon from '$lib/ui/Icon.svelte';
  import WeeklyReviewCard from './WeeklyReviewCard.svelte';
  import { reviewDue } from '$services/strategicReview';

  // Evolução (lote 4; resumo desde o 6D-4): áreas em foco, os últimos 30 dias
  // e as revisões. Projetos e objetivos têm telas próprias; o que pede atenção
  // nos projetos aparece no Hoje e em Planejar. Sem cartões de jogo.
  const INVITE_KEY = 'lmup.evolucao.convite-roda';
  let data = $state.raw<JourneySnapshot>();
  let error = $state(''),
    inviteHidden = $state(false);
  guardUpdates(() => !data);
  onMount(() => {
    try {
      inviteHidden = localStorage.getItem(INVITE_KEY) === '1';
    } catch {
      /* Sem armazenamento, o convite apenas volta a aparecer. */
    }
    const sub = journeyQuery().subscribe({
      next: (value) => {
        data = value;
      },
      error: () => {
        error = 'Não foi possível ler sua evolução. Nada foi alterado.';
      },
    });
    return () => sub.unsubscribe();
  });
  const today = dateKey();
  const view = $derived(
    data
      ? evolutionView(
          {
            profile: data.profile,
            areas: data.areas,
            tasks: data.tasks,
            events: data.events,
            routines: data.routines,
            occurrences: data.occurrences,
            projects: data.projects,
            executionRecords: data.executionRecords,
            // Mesma regra do "Planejar para hoje" de Missões.
            plannedToday: todayView(data, today).planned,
          },
          today,
        )
      : null,
  );
  // O único sinal de área: só em foco e com algo aberto (lote 5B).
  const silent = $derived(
    new Map(
      data ? silentFocus(data, today).map((row) => [row.key, row.days]) : [],
    ),
  );
  // Objetivos (Fase 2b): seção da Evolução e página ?objetivo=<id>.
  const objectiveId = $derived(page.url.searchParams.get('objetivo'));
  // Objetivos como destino próprio (lote 6D-2): a mesma seção, sem o resto.
  const onlyObjectives = $derived(
    page.url.searchParams.get('view') === 'objetivos',
  );
  const objectiveProps = $derived(
    data && view
      ? {
          snapshot: data,
          today,
          focusKeys: view.focus.map((focus) => focus.key),
          plannedTodayTaskIds: new Set(
            todayView(data, today).planned.map((row) => row.taskId),
          ),
        }
      : null,
  );
  const change = $derived(changeSummary($objectives, today));
  const noActivity = $derived(
    view &&
      !view.progress.missions &&
      !view.progress.finished.length &&
      !change.text,
  );
  const short = (day: string) =>
    new Intl.DateTimeFormat('pt-BR', {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(`${day}T12:00:00Z`));
  const delta = (now: number, before: number) =>
    now === before
      ? 'igual aos 30 dias anteriores'
      : `${now > before ? '+' : '−'}${Math.abs(now - before)} que nos 30 dias anteriores`;
  // Tempos medidos vêm em décimos de minuto; a soma deles não pode virar
  // "43.0999999 min" (auditoria 06/12). Aqui o total aparece em minutos inteiros.
  const hours = (measured: number) => {
    const minutes = Math.round(measured),
      h = Math.floor(minutes / 60),
      m = minutes % 60;
    return h ? `${h}h${m ? ` ${m}min` : ''}` : `${m} min`;
  };
  const plural = (n: number, one: string, many: string) =>
    `${n} ${n === 1 ? one : many}`;
  function hideInvite() {
    inviteHidden = true;
    try {
      localStorage.setItem(INVITE_KEY, '1');
    } catch {
      /* Preferência só desta visita. */
    }
  }
</script>

<svelte:head
  ><title
    >{onlyObjectives || objectiveId ? 'Objetivos' : 'Evolução'} · Level Me Up</title
  ></svelte:head
>
{#if objectiveId && objectiveProps}<div class="evolution">
    <ObjectiveDetail {...objectiveProps} id={objectiveId} />
  </div>{:else if onlyObjectives}<div class="evolution">
    {#if error}<ListHeading title="Objetivos" />
      <p role="alert" class="journey-error">{error}</p>
    {:else if objectiveProps}<ObjectivesSection {...objectiveProps} />
    {:else}<ListHeading title="Objetivos" />
      <p role="status">Abrindo seus objetivos…</p>{/if}
  </div>{:else}<div
    class="evolution"
    class:starting={!!noActivity && !view?.focus.length && !inviteHidden}
  >
    {#snippet summary()}<span>Só conta o que passa pelo app.</span>{/snippet}
    <ListHeading title="Evolução" sub={summary} />
    {#if error}<p role="alert" class="journey-error">{error}</p>{/if}
    {#if !view}<p role="status">Abrindo sua evolução…</p>{:else}
      <section aria-labelledby="evolution-focus">
        <div class="head">
          <h2 id="evolution-focus">
            <Icon name="spark" size={21} />Áreas em foco
          </h2>
          {#if view.lastCheckin}<span class="muted"
              >avaliadas em {shortDate(view.lastCheckin, today)}</span
            >{/if}
          {#if view.focus.length}<a href="/roda">Abrir a Roda →</a>{/if}
        </div>
        {#if view.focus.length}<ul class="focus-grid">
            {#each view.focus as focus (focus.key)}<li class="evolution-focus">
                <p class="focus-line">
                  <strong>{focus.label}</strong><span class="muted"
                    >{focus.rating === null
                      ? 'sem nota'
                      : `sentimento ${focus.rating} de 10`}</span
                  >
                </p>
                <div
                  class="strip"
                  role="img"
                  aria-label={`${focus.activeDays} de 30 dias com ação; cada ponto é um dia, do mais antigo para hoje`}
                >
                  {#each focus.strip as on, index (index)}<span class:on
                    ></span>{/each}
                </div>
                <p class="muted ends" aria-hidden="true">
                  <span>{short(addCalendarDays(today, -29))}</span><span
                    >hoje</span
                  >
                </p>
                <p>
                  {plural(focus.activeDays, 'dia', 'dias')} com ação em 30
                  <span class="muted"
                    >({delta(focus.activeDays, focus.previousActiveDays)})</span
                  >{#if silent.has(focus.key)}. Tem algo aberto, {silenceText(
                      silent.get(focus.key)!,
                    )}{/if}.
                </p>
                {#if focus.intention}<p>
                    <span class="muted">Intenção:</span>
                    {focus.intention}
                  </p>{/if}
              </li>{/each}
          </ul>
        {:else if inviteHidden}<p class="muted empty">
            Sem focos por enquanto. <a href="/roda">Avaliar a Roda</a>
          </p>
        {:else}<div class="empty invitation">
            <svg
              class="compass"
              viewBox="-80 -80 160 160"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
            >
              <circle r="72" stroke-dasharray="1 4" />
              <circle r="63" />
              <circle r="39" stroke-opacity=".45" />
              {#each Array.from({ length: 10 }).keys() as i (i)}
                <g transform={`rotate(${i * 36})`}>
                  <path
                    d="M 0 -63 V -19 M -37 -51 L 0 -63 L 37 -51"
                    stroke-opacity=".4"
                  />
                  <path
                    d="M -5 -63 L 0 -68 L 5 -63 L 0 -58 Z"
                    fill="currentColor"
                  />
                </g>
              {/each}
              <g transform="rotate(22)">
                <path d="M0 -48 11 0 0 48 -11 0Z" fill="var(--lmu-bg)" />
                <path d="M0 -48 11 0 0 48Z" fill="currentColor" />
                <path d="M-11 0H11" />
                <circle r="5" fill="var(--lmu-surface)" />
              </g>
            </svg>
            <p>
              <strong>Sem focos por enquanto.</strong>
              {view.hasCheckins
                ? 'Escolha na Roda as áreas que quer acompanhar de perto.'
                : 'Avalie as 10 áreas da Roda e escolha onde quer focar. Leva cerca de 2 minutos.'}
            </p>
            <span class="actions"
              ><a
                class="lmu-button lmu-button--secondary lmu-button--s"
                href="/roda"
                >{view.hasCheckins ? 'Abrir a Roda' : 'Avaliar a Roda'}</a
              ><Button variant="quiet" size="s" onclick={hideInvite}
                >Agora não</Button
              ></span
            >
          </div>{/if}
      </section>

      <section aria-labelledby="evolution-progress">
        <div class="head">
          <h2 id="evolution-progress">
            <Icon name="today" size={21} />Últimos 30 dias
          </h2>
          <a href="/indicadores">Ver indicadores →</a>
        </div>
        {#if noActivity}<p class="empty recent">
            <strong>Ainda pouco registrado.</strong>
            <span class="muted"
              >Quando você concluir missões e projetos ou avaliar objetivos,
              seus avanços aparecem aqui. Nada diminui por inatividade.</span
            >
          </p>{:else}<dl class="trio">
            <div>
              <dt>O que você fez</dt>
              <dd>
                <strong
                  >{plural(view.progress.missions, 'missão', 'missões')}</strong
                ><span
                  >{view.progress.minutes
                    ? `${hours(view.progress.minutes)} medidas`
                    : 'sem tempo medido'}</span
                >
              </dd>
            </div>
            <div>
              <dt>Quanto andou</dt>
              <dd>
                <strong
                  >{plural(
                    view.progress.projectMissions,
                    'missão de projeto',
                    'missões de projeto',
                  )}</strong
                ><span
                  >{view.projects.length
                    ? view.projects.length === 1
                      ? 'no projeto ativo'
                      : `em ${view.progress.projectsTouched} dos ${view.projects.length} projetos ativos`
                    : 'nenhum projeto ativo agora'}</span
                >
              </dd>
            </div>
            <div>
              <dt>O que mudou</dt>
              <dd>
                <strong>{change.text || 'Sem avaliação'}</strong><span
                  ><a href="/evolucao?view=objetivos"
                    >{change.open
                      ? `de ${plural(change.open, 'objetivo', 'objetivos')}`
                      : 'nenhum objetivo em aberto'}</a
                  ></span
                >{#if view.progress.finished.length}<span
                    ><a href="/projetos"
                      >{plural(
                        view.progress.finished.length,
                        'projeto concluído',
                        'projetos concluídos',
                      )}</a
                    >: {view.progress.finished
                      .map((name) => `“${name}”`)
                      .join(', ')}</span
                  >{/if}
              </dd>
            </div>
          </dl>{/if}
      </section>

      <section aria-labelledby="evolution-reviews">
        <div class="head">
          <h2 id="evolution-reviews"><Icon name="book" size={21} />Revisões</h2>
        </div>
        <WeeklyReviewCard state={data?.profile?.weeklyReview} {today} />
        <p class="strategic">
          {#if reviewDue(data?.profile?.strategicReview, today)}Você pediu para
            lembrar:
            <a href="/revisao-estrategica">fazer a revisão estratégica →</a
            >{:else}<a href="/revisao-estrategica">Revisão estratégica →</a>
            <span class="muted"
              >um olhar de mês ou trimestre, quando você quiser</span
            >{/if}
        </p>
      </section>
    {/if}
  </div>{/if}

<style>
  .evolution {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
    max-width: 1180px;
    padding: 0 0 40px;
    color: var(--lmu-text);
  }
  @media (min-width: 1200px) {
    .starting {
      grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
    }
    .starting > :global(.list-heading),
    .starting > section:last-child {
      grid-column: 1 / -1;
    }
  }
  .evolution > :global(.list-heading) {
    margin-bottom: -4px;
  }
  .evolution a:not(:global(.lmu-button)) {
    color: var(--lmu-positive);
    text-underline-offset: 3px;
  }
  .evolution a:not(:global(.lmu-button)):hover {
    color: var(--lmu-action);
  }
  section {
    display: grid;
    gap: 12px;
    min-width: 0;
    align-content: start;
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 10px;
    min-height: 36px;
  }
  .head h2 {
    margin: 0;
    display: flex;
    align-items: center;
    gap: 9px;
    font: 600 1.5rem/1.25 var(--lmu-display);
    color: var(--lmu-text);
    overflow-wrap: anywhere;
  }
  .head h2 :global(svg) {
    color: var(--lmu-positive);
    flex: none;
  }
  .head > a {
    margin-left: auto;
    font-size: 0.875rem;
    font-weight: 600;
  }
  p {
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .muted {
    font-size: 0.875rem;
    color: var(--lmu-muted);
  }
  .focus-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr));
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .evolution-focus {
    display: grid;
    gap: 6px;
    align-content: start;
    min-width: 0;
    padding: 14px 18px 16px;
    border: 1px solid var(--lmu-line);
    border-radius: 14px;
    background: linear-gradient(
      130deg,
      color-mix(in srgb, var(--lmu-positive) 5%, var(--lmu-surface)),
      var(--lmu-surface)
    );
  }
  .focus-line {
    display: flex;
    flex-wrap: wrap;
    gap: 0 10px;
    align-items: baseline;
    justify-content: space-between;
    font-size: 1.0625rem;
  }
  .strip {
    display: grid;
    grid-template-columns: repeat(30, 1fr);
    gap: 2px;
  }
  .strip span {
    height: 14px;
    border-radius: 3px;
    background: var(--lmu-raised);
  }
  .strip span.on {
    background: var(--lmu-positive);
  }
  .strip span:last-child {
    outline: 1px solid var(--lmu-text);
    outline-offset: 1px;
  }
  .ends {
    display: flex;
    justify-content: space-between;
    font-size: 0.75rem;
    line-height: 1.2;
  }
  .empty {
    display: grid;
    gap: 8px;
    min-width: 0;
  }
  .invitation,
  .recent {
    padding: 20px;
    border: 1px solid var(--lmu-line);
    border-radius: 14px;
    background: var(--lmu-surface);
    align-content: center;
    min-height: 160px;
  }
  .invitation {
    grid-template-columns: clamp(5rem, 9vw, 8rem) minmax(0, 1fr);
    gap: 12px 20px;
    background: radial-gradient(
      circle at 10% 50%,
      color-mix(in srgb, var(--lmu-positive) 13%, var(--lmu-surface)),
      var(--lmu-surface) 65%
    );
  }
  .compass {
    align-self: center;
    grid-row: 1/3;
    width: 100%;
    color: var(--lmu-positive);
  }
  .invitation p,
  .recent span {
    max-width: 63ch;
  }
  .empty strong {
    display: block;
    margin-bottom: 4px;
    font-size: 1.0625rem;
    color: var(--lmu-text);
  }
  .recent {
    gap: 2px;
    background: linear-gradient(
      130deg,
      var(--lmu-surface),
      color-mix(in srgb, var(--lmu-discovery) 7%, var(--lmu-surface))
    );
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .trio {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    margin: 0;
    border: 1px solid var(--lmu-line);
    border-radius: 14px;
    background: var(--lmu-surface);
  }
  .trio > div {
    min-width: 0;
    padding: 16px 18px;
    overflow-wrap: anywhere;
  }
  .trio > div + div {
    border-left: 1px solid var(--lmu-line);
  }
  dt {
    font-size: 0.875rem;
    color: var(--lmu-positive);
    font-weight: 600;
  }
  .trio > div:nth-child(2) dt {
    color: var(--lmu-discovery);
  }
  .trio > div:last-child dt {
    color: var(--lmu-text);
  }
  dd {
    display: grid;
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.5;
    color: #c9d3cc;
  }
  dd strong {
    font: 600 1.625rem/1.2 var(--lmu-display);
    margin: 4px 0;
    color: var(--lmu-text);
    font-variant-numeric: tabular-nums;
  }
  .evolution :global(.review-card),
  .strategic {
    padding: 12px 16px;
    border: 1px solid var(--lmu-line);
    border-radius: 12px;
    background: var(--lmu-surface);
  }
  .strategic {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 12px;
    align-items: baseline;
  }
  /* Link dentro da frase: a cor sozinha não basta (WCAG 1.4.1). */
  .strategic a {
    font-size: 1rem;
    font-weight: 600;
    text-decoration: underline;
  }
  @media (max-width: 760px) {
    .evolution {
      gap: 16px;
      padding-bottom: 24px;
    }
    section {
      gap: 6px;
    }
    .head h2 {
      font-size: 1.375rem;
    }
    .head > a,
    .strategic a {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
    }
    .trio {
      grid-template-columns: minmax(0, 1fr);
    }
    .trio > div {
      padding-block: 8px;
    }
    .trio > div + div {
      border-top: 1px solid var(--lmu-line);
      border-left: 0;
    }
  }
  @media (max-width: 560px) {
    .recent,
    .invitation {
      min-height: 0;
      padding: 14px;
    }
    .invitation {
      grid-template-columns: minmax(0, 1fr) 4rem;
      gap: 12px;
    }
    .compass {
      grid-column: 2;
      grid-row: 1;
    }
    .actions {
      grid-column: 1/-1;
    }
  }
  @media (max-width: 22rem) {
    .compass {
      display: none;
    }
    .invitation {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
