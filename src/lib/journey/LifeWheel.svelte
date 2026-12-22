<script lang="ts">
  // Roda da Vida (lista densa desde o 6D-4): o desenho da avaliação e, ao lado,
  // uma linha por parte da vida com a nota, os dias com ação e o foco.
  import { countLabel } from '$lib/plural';
  import { onMount, tick } from 'svelte';
  import { journeyQuery, type JourneySnapshot } from '$services/journeyQuery';
  import { dateKey } from '$services/rewardService';
  import {
    saveCheckin,
    setAreaDomain,
    setFocus,
    setIntention,
    wheelView,
    type DomainView,
  } from '$services/lifeWheelService';
  import { DOMAINS, type DomainKey } from '$lib/content/domains';
  import Dialog from '$lib/ui/Dialog.svelte';
  import Button from '$lib/ui/Button.svelte';
  import ContextMenu from '$lib/ui/ContextMenu.svelte';
  import ListHeading from './ListHeading.svelte';
  import QuickCreate from './QuickCreate.svelte';

  let data = $state.raw<JourneySnapshot>();
  let error = $state(''),
    notice = $state(''),
    busy = $state(false),
    checkinOpen = $state(false),
    createOpen = $state(false),
    createArea = $state<number | undefined>(undefined);
  let draft = $state<Record<string, string>>({});
  let notes = $state<Record<string, string>>({});
  let intentions = $state<Record<string, string>>({});
  onMount(() => {
    const sub = journeyQuery().subscribe({
      next: (value) => (data = value),
      error: () => (error = 'Não foi possível abrir a Roda da Vida.'),
    });
    return () => sub.unsubscribe();
  });
  const today = $derived(dateKey());
  const rows = $derived(
    data
      ? wheelView(
          {
            profile: data.profile,
            areas: data.areas,
            tasks: data.tasks,
            events: data.events,
            routines: data.routines,
            occurrences: data.occurrences,
          },
          today,
        )
      : [],
  );
  const ordered = $derived(
    [...rows].sort((a, b) => Number(!!b.focus) - Number(!!a.focus)),
  );
  const lastCheckin = $derived(
    data?.profile?.lifeWheel?.checkins.at(-1)?.at ?? null,
  );
  const unlinkedAreas = $derived([
    ...(data?.profile?.generalAreaDomain ? [] : [{ id: 0, nome: 'Geral' }]),
    ...(data?.areas ?? [])
      .filter((area) => !area.domain && area.id !== undefined)
      .map((area) => ({ id: area.id!, nome: area.nome })),
  ]);
  const date = (value: string) =>
    new Date(value).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });

  // Radar geometry: 10 axes, 0–10 scale; an unrated axis has no point, only its label.
  const SIZE = 320,
    C = SIZE / 2,
    R = 118;
  const point = (index: number, value: number) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / DOMAINS.length;
    const r = (R * value) / 10;
    return [C + r * Math.cos(angle), C + r * Math.sin(angle)];
  };
  // Only rated axes form the shape; an unrated area is not a zero.
  const polygon = $derived(
    rows
      .map((row, i) => (row.rating === null ? null : point(i, row.rating)))
      .filter((p) => p !== null)
      .map((p) => p!.join(','))
      .join(' '),
  );
  const ratedCount = $derived(rows.filter((row) => row.rating !== null).length);
  const labelPos = (index: number) => point(index, 12.6);

  async function run(action: () => Promise<unknown>, done = '') {
    if (busy) return;
    busy = true;
    error = '';
    notice = '';
    try {
      await action();
      notice = done;
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível salvar.';
    } finally {
      busy = false;
    }
  }
  function openCheckin() {
    draft = Object.fromEntries(
      rows.map((row) => [
        row.key,
        row.rating === null ? '' : String(row.rating),
      ]),
    );
    notes = {};
    checkinOpen = true;
  }
  async function submitCheckin() {
    // Só entra a área cuja nota mudou ou que ganhou observação: regravar a
    // nota atual apagaria o "antes" verdadeiro do histórico (PRD-051).
    const current = new Map(rows.map((row) => [row.key, row.rating]));
    const ratings = Object.fromEntries(
      Object.entries(draft)
        .filter(
          ([key, value]) =>
            value !== '' &&
            (Number(value) !== current.get(key as DomainKey) ||
              !!notes[key as DomainKey]?.trim()),
        )
        .map(([key, value]) => [key, Number(value)]),
    ) as Partial<Record<DomainKey, number>>;
    if (
      !Object.keys(ratings).length &&
      Object.values(draft).some((value) => value !== '')
    ) {
      checkinOpen = false;
      notice = 'Nenhuma nota mudou; nada novo foi salvo.';
      return;
    }
    await run(async () => {
      await saveCheckin(ratings, notes as Partial<Record<DomainKey, string>>);
      checkinOpen = false;
    }, 'Avaliação salva.');
  }
  function newMission(row: DomainView) {
    createArea = row.areas[0]?.id;
    createOpen = true;
  }
  const trend = (row: DomainView) => row.activeDays - row.previousActiveDays;
  /** Parte da vida com a escolha de áreas aberta. */
  let linking = $state<DomainKey | ''>('');
  /** Abre e leva o foco à escolha; ao fechar, devolve ao ⋯ da linha. */
  async function toggleLinks(key: DomainKey) {
    linking = linking === key ? '' : key;
    await tick();
    document
      .querySelector<HTMLElement>(
        linking
          ? `#areas-${key} :is(select, button)`
          : `[data-domain="${key}"] .context-trigger`,
      )
      ?.focus();
  }
</script>

<svelte:head><title>Roda da Vida · Level Me Up</title></svelte:head>
{#snippet summary()}<span
    >{lastCheckin
      ? `avaliada em ${date(lastCheckin)}`
      : 'ainda sem avaliação'}</span
  ><span>Nada aqui é obrigatório.</span>{/snippet}
{#snippet actions()}<Button
    size="s"
    variant={lastCheckin ? 'secondary' : 'primary'}
    onclick={openCheckin}
    >{lastCheckin ? 'Avaliar de novo' : 'Fazer uma avaliação'}</Button
  >{/snippet}
<section class="life-wheel" aria-label="Roda da Vida">
  <ListHeading title="Roda da Vida" sub={summary} {actions} />
  {#if error}<p class="journey-error" role="alert">{error}</p>{/if}
  {#if notice}<p class="lmu-hint" role="status">{notice}</p>{/if}
  {#if !data}<p role="status">Abrindo…</p>{:else}
    <div class="wheel-charts">
      <figure class="wheel-card">
        <figcaption>Como você se sente, de 0 a 10</figcaption>
        <svg
          viewBox={`-130 -4 ${SIZE + 282} ${SIZE + 8}`}
          role="img"
          aria-label="Radar da sua avaliação por área da vida"
        >
          {#each [2.5, 5, 7.5, 10] as ring (ring)}<polygon
              class="ring"
              points={rows.map((_, i) => point(i, ring).join(',')).join(' ')}
            />{/each}
          {#each rows as row, i (row.key)}<line
              class="axis"
              x1={C}
              y1={C}
              x2={point(i, 10)[0]}
              y2={point(i, 10)[1]}
            />{/each}
          {#if ratedCount >= 3}<polygon class="area" points={polygon} />{/if}
          {#each rows as row, i (row.key)}
            {@const [lx, ly] = labelPos(i)}
            {#if row.rating !== null}{@const [x, y] = point(
                i,
                row.rating,
              )}<circle class="dot" cx={x} cy={y} r="5"
                ><title>{row.label}: {row.rating}/10</title></circle
              >{/if}
            <text
              class="label"
              class:focus={!!row.focus}
              x={lx}
              y={ly}
              text-anchor={Math.abs(lx - C) < 8
                ? 'middle'
                : lx > C
                  ? 'start'
                  : 'end'}
              dominant-baseline="middle"
              >{row.focus ? '● ' : ''}{DOMAINS[i].short} · {row.rating ??
                '—'}</text
            >
          {/each}
        </svg>
        <p class="wheel-note">● em foco. Avaliação pessoal, não diagnóstico.</p>
      </figure>

      <section class="domains" aria-labelledby="domains-title">
        <h2 id="domains-title" class="visually-hidden">Suas partes da vida</h2>
        <div class="columns" aria-hidden="true">
          <span>Parte da vida</span><span>Como você se sente</span><span
            >Dias com ação, 30 dias</span
          ><span></span><span></span>
        </div>
        <ul>
          {#each ordered as row (row.key)}{@const stalled = row.pending.filter(
              (task) => task.stalled,
            ).length}
            <li
              class="domain-card"
              class:in-focus={!!row.focus}
              data-domain={row.key}
              aria-label={row.label}
            >
              <h3>{row.label}</h3>
              <p class="measure">
                <span class="visually-hidden">Como você se sente:</span>
                {#if row.rating === null}<span class="muted">Sem avaliação</span
                  >{:else}<strong>{row.rating}/10</strong
                  >{#if row.previousRating !== null}<span class="muted"
                      >antes {row.previousRating}</span
                    >{/if}{/if}
              </p>
              <p class="measure">
                {#if row.areas.length}<span class="track" aria-hidden="true"
                    ><span style={`width:${(row.activeDays / 30) * 100}%`}
                    ></span></span
                  ><span
                    ><strong>{countLabel(row.activeDays, 'dia', 'dias')}</strong
                    ><span class="field">&nbsp;com ação nos últimos 30</span
                    >{#if trend(row)}<span
                        class="muted"
                        title="Comparado aos 30 dias anteriores"
                        >{trend(row) > 0 ? ' +' : ' −'}{Math.abs(
                          trend(row),
                        )}</span
                      >{/if}</span
                  >{:else}<button
                    type="button"
                    class="link-open"
                    aria-label={`Ligar uma área sua a ${row.label}`}
                    onclick={() => toggleLinks(row.key)}>Ligar uma área…</button
                  >{/if}
              </p>
              <label class="focus-toggle"
                ><input
                  type="checkbox"
                  checked={!!row.focus}
                  disabled={busy}
                  onchange={(event) => {
                    const on = event.currentTarget.checked;
                    void run(
                      () => setFocus(row.key, on),
                      on
                        ? `${row.label} está em foco.`
                        : `${row.label} saiu do foco.`,
                    );
                  }}
                />Em foco</label
              >
              <ContextMenu label={`Mais ações para ${row.label}`}
                >{#if row.areas.length}<Button
                    variant="quiet"
                    onclick={() => newMission(row)}>Nova missão aqui</Button
                  >{/if}<Button
                  variant="quiet"
                  onclick={() => toggleLinks(row.key)}
                  >{linking === row.key
                    ? 'Fechar as áreas'
                    : 'Ligar ou desligar áreas…'}</Button
                ></ContextMenu
              >
              {#if row.areas.length}<p class="domain-meta">
                  <span>{row.areas.map((area) => area.nome).join(', ')}</span
                  >{#if row.routines.length}<span
                      >rotinas: {row.routines.join(', ')}</span
                    >{/if}{#if row.pending.length}<span
                      >{countLabel(
                        row.pending.length,
                        'pendente',
                        'pendentes',
                      )}{stalled
                        ? `, ${countLabel(stalled, 'parada', 'paradas')} há 14 dias ou mais`
                        : ''}; próxima:
                      <a href={'/missao/' + row.pending[0].id}
                        >{row.pending[0].title}</a
                      ></span
                    >{/if}
                </p>{/if}
              {#if row.focus}
                <label class="intention"
                  ><span>O que eu quero melhorar aqui</span>
                  <input
                    type="text"
                    maxlength="200"
                    placeholder="O que você quer que mude nesta área"
                    value={intentions[row.key] ?? row.focus.intention ?? ''}
                    oninput={(event) =>
                      (intentions[row.key] = event.currentTarget.value)}
                    onchange={(event) =>
                      run(
                        () => setIntention(row.key, event.currentTarget.value),
                        'Intenção salva.',
                      )}
                  /></label
                >
              {/if}
              {#if linking === row.key}<div
                  class="domain-actions"
                  id={`areas-${row.key}`}
                >
                  {#if unlinkedAreas.length}<label class="link-area"
                      ><span class="visually-hidden"
                        >Ligar uma área a {row.label}</span
                      ><select
                        disabled={busy}
                        onchange={(event) => {
                          const id = event.currentTarget.value;
                          event.currentTarget.value = '';
                          if (id !== '')
                            void run(
                              () => setAreaDomain(Number(id), row.key),
                              'Área ligada.',
                            );
                        }}
                        ><option value="">Ligar uma área…</option>
                        {#each unlinkedAreas as area (area.id)}<option
                            value={area.id}>{area.nome}</option
                          >{/each}</select
                      ></label
                    >{:else}<span class="muted"
                      >Todas as suas áreas já estão ligadas.</span
                    >{/if}
                  {#each row.areas as area (area.id)}<button
                      type="button"
                      class="unlink"
                      disabled={busy}
                      aria-label={`Desligar ${area.nome} de ${row.label}`}
                      onclick={() =>
                        run(
                          () => setAreaDomain(area.id, null),
                          `${area.nome} desligada de ${row.label}.`,
                        )}>{area.nome} ✕</button
                    >{/each}
                  <Button
                    size="s"
                    variant="quiet"
                    onclick={() => toggleLinks(row.key)}>Fechar</Button
                  >
                </div>{/if}
            </li>
          {/each}
        </ul>
        <p class="wheel-note">
          +/− compara com os 30 dias anteriores. Só conta o que passa pelo app:
          ausência de registro não quer dizer ausência de esforço.
        </p>
      </section>
    </div>
    <QuickCreate
      bind:open={createOpen}
      snapshot={data}
      defaultAreaId={createArea}
    />
  {/if}
</section>

<Dialog
  bind:open={checkinOpen}
  wide
  title="Como você se sente em cada área?"
  description="De 0 a 10. Avalie só as que quiser; o resto fica como está."
>
  <form
    class="checkin"
    onsubmit={(event) => {
      event.preventDefault();
      void submitCheckin();
    }}
  >
    {#each DOMAINS as domain (domain.key)}
      <div class="checkin-row">
        <label for={'rate-' + domain.key}>{domain.label}</label>
        <select id={'rate-' + domain.key} bind:value={draft[domain.key]}>
          <option value="">Pular</option>
          {#each [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as n (n)}<option
              value={String(n)}>{n}</option
            >{/each}
        </select>
        {#if draft[domain.key] !== '' && draft[domain.key] !== undefined}<input
            type="text"
            maxlength="280"
            aria-label={'Observação sobre ' + domain.label}
            placeholder="Observação (opcional)"
            bind:value={notes[domain.key]}
          />{/if}
      </div>
    {/each}
    <div class="journey-actions">
      <Button type="submit" loading={busy}>Salvar avaliação</Button>
      <Button variant="quiet" onclick={() => (checkinOpen = false)}
        >Cancelar</Button
      >
    </div>
  </form>
</Dialog>

<style>
  .life-wheel {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    max-width: 1180px;
    padding-bottom: 40px;
    color: var(--lmu-text);
  }
  .life-wheel > :global(.list-heading) {
    margin-bottom: 0;
  }
  .wheel-charts {
    display: grid;
    grid-template-columns: minmax(17rem, 22rem) minmax(0, 1fr);
    gap: 12px 24px;
    align-items: start;
  }
  .wheel-card {
    margin: 0;
    padding: 16px;
    border: 1px solid var(--lmu-line);
    border-radius: 14px;
    background: radial-gradient(
      ellipse at center,
      color-mix(in srgb, var(--lmu-positive) 9%, var(--lmu-surface)),
      var(--lmu-surface) 70%
    );
    display: grid;
    gap: 6px;
  }
  figcaption {
    font: 600 1.375rem/1.25 var(--lmu-display);
    color: var(--lmu-text);
  }
  .wheel-note,
  .muted {
    margin: 0;
    font-size: 0.8125rem;
    line-height: 1.45;
    color: var(--lmu-muted);
  }
  svg {
    width: 100%;
    max-width: 420px;
    justify-self: center;
    overflow: visible;
  }
  .ring {
    fill: none;
    stroke: var(--lmu-muted);
    stroke-opacity: 0.48;
    stroke-width: 1.5;
  }
  .axis {
    stroke: var(--lmu-muted);
    stroke-opacity: 0.36;
  }
  .area {
    fill: var(--lmu-positive);
    fill-opacity: 0.22;
    stroke: var(--lmu-positive);
    stroke-width: 3;
  }
  .dot {
    fill: var(--lmu-positive);
    stroke: var(--lmu-bg);
    stroke-width: 2;
  }
  .label {
    fill: var(--lmu-text);
    font-size: 19px;
  }
  .label.focus {
    fill: var(--lmu-positive);
    font-weight: 700;
  }
  .domains {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    min-width: 0;
    container: domains / inline-size;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .columns,
  .domain-card {
    display: grid;
    grid-template-columns:
      minmax(0, 1.2fr) minmax(0, 0.9fr) minmax(0, 1.3fr)
      auto 36px;
    gap: 0 14px;
    align-items: center;
  }
  .columns {
    grid-template-columns:
      minmax(0, 1.2fr) minmax(0, 0.9fr) minmax(0, 1.3fr)
      5rem 36px;
    margin-bottom: -8px;
    padding: 0 4px 5px;
    border-bottom: 1px solid var(--lmu-line);
    font-size: 0.75rem;
    color: var(--lmu-muted);
  }
  .domain-card {
    padding: 6px 4px;
    border-bottom: 1px solid var(--lmu-line);
  }
  .domain-card:is(:hover, :focus-within) {
    background: var(--lmu-surface);
  }
  .domain-card.in-focus {
    background: color-mix(in srgb, var(--lmu-positive) 6%, var(--lmu-surface));
    box-shadow: inset 3px 0 var(--lmu-positive);
    padding-left: 12px;
  }
  h3 {
    margin: 0;
    min-width: 0;
    font: 600 1rem/1.35 var(--lmu-font);
    overflow-wrap: anywhere;
  }
  .measure {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 8px;
    min-width: 0;
    margin: 0;
    font-size: 0.9375rem;
    font-variant-numeric: tabular-nums;
  }
  .track {
    flex: 0 1 6rem;
    min-width: 2rem;
    height: 8px;
    border-radius: 5px;
    background: var(--lmu-raised);
    overflow: hidden;
  }
  .track span {
    display: block;
    height: 100%;
    background: var(--lmu-positive);
  }
  .focus-toggle {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    min-height: 32px;
    font-size: 0.8125rem;
    cursor: pointer;
  }
  .domain-meta {
    grid-column: 1 / 5;
    margin: -2px 0 0;
    font-size: 0.8125rem;
    line-height: 1.45;
    color: var(--lmu-muted);
    overflow-wrap: anywhere;
  }
  .domain-meta > span:not(:first-child)::before {
    content: '· ';
  }
  .domain-meta > span:not(:last-child) {
    margin-right: 0.35em;
  }
  .domain-meta a {
    color: #d6e2db;
    text-decoration: underline;
  }
  .intention,
  .domain-actions {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    gap: 6px 10px;
    align-items: center;
    min-width: 0;
    padding: 6px 0 4px;
    font-size: 0.8125rem;
    color: #c9d3cc;
  }
  .intention input {
    flex: 1 1 14rem;
    min-width: 0;
  }
  .intention input,
  .link-area select,
  .checkin select,
  .checkin input {
    min-height: 34px;
    padding: 4px 8px;
    border: 1px solid var(--lmu-control-line);
    border-radius: 8px;
    background: var(--lmu-bg);
    color: var(--lmu-text);
  }
  .domain-actions > :global(*),
  .link-area select {
    min-width: 0;
    max-width: 100%;
  }
  .link-open {
    min-height: 32px;
    padding: 0;
    border: 0;
    background: none;
    color: #c9d3cc;
    font: 0.8125rem var(--lmu-font);
    text-decoration: underline;
    cursor: pointer;
  }
  .unlink {
    min-height: 30px;
    border: 1px solid #5f6f6a66;
    border-radius: 999px;
    background: transparent;
    color: #c3cabd;
    padding: 2px 10px;
    font-size: 0.8125rem;
    cursor: pointer;
  }
  .checkin {
    display: grid;
    gap: 8px;
  }
  .checkin-row {
    display: grid;
    grid-template-columns: minmax(150px, 1fr) 96px minmax(0, 2fr);
    gap: 8px;
    align-items: center;
  }
  .visually-hidden,
  .field {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  @container domains (max-width: 36rem) {
    .columns {
      display: none;
    }
    .domains ul {
      border-top: 1px solid var(--lmu-line);
    }
    .domain-card {
      display: flex;
      flex-wrap: wrap;
      gap: 0 12px;
      padding: 6px 0;
    }
    .domain-card.in-focus {
      padding-left: 10px;
    }
    /* Primeira linha: nome, foco e ⋯; as medidas vêm juntas na segunda. */
    h3 {
      flex: 1 1 calc(100% - 11rem);
    }
    .measure,
    .domain-meta,
    .intention,
    .domain-actions {
      order: 1;
    }
    .measure {
      min-height: 26px;
      font-size: 0.875rem;
    }
    .domain-meta,
    .intention,
    .domain-actions {
      flex: 1 0 100%;
      margin: 0;
    }
    .track {
      display: none;
    }
    .field {
      position: static;
      width: auto;
      height: auto;
      clip-path: none;
    }
  }
  @media (max-width: 1000px) {
    .wheel-charts {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (max-width: 760px), (pointer: coarse) {
    .focus-toggle,
    .link-open,
    .unlink,
    .domain-card :global(.context-trigger) {
      min-width: 44px;
      min-height: 44px;
    }
    .intention input,
    .link-area select,
    .checkin select,
    .checkin input {
      min-height: 44px;
    }
  }
  @media (max-width: 600px) {
    .checkin-row {
      grid-template-columns: 1fr 88px;
    }
    .checkin-row input {
      grid-column: 1 / -1;
    }
  }
</style>
