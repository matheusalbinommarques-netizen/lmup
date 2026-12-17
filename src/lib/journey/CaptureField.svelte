<script lang="ts">
  import { tick } from 'svelte';
  import Button from '$lib/ui/Button.svelte';
  import { DEFAULT_MINUTES } from '$services/dayOrder';
  import { discardDraftMissions } from '$services/taskRemoval';
  import DayHint from './DayHint.svelte';
  import DayPicker from './DayPicker.svelte';
  import { guardUpdates } from './guardUpdates';
  import { saveTaskDefinition } from '$services/taskDefinitionService';
  import { dateKey } from '$services/rewardService';
  import {
    dayLabel,
    destinationLabel,
    rolledToNextYear,
    keepCurrentYear,
    minutesLabel,
    parseCapture,
    sentence,
    type CaptureFallback,
  } from '$services/capture';

  // Captura em linguagem natural (design P2): o destino aparece antes de
  // confirmar. Na aba Sem dia, sem data vai para a caixa. Com `bar`, é o campo
  // de qualquer tela (lote 6D-2): o destino da frase sem dia é escolhido ao
  // lado, a dica diz se o dia cabe e a última adição pode ser desfeita.
  let {
    fallback = 'inbox',
    label = 'Capturar uma missão',
    placeholder = 'Ex.: Ligar para o seguro 30min sex',
    bar = false,
    project = null,
    ondetails,
    oncreated,
  }: {
    fallback?: CaptureFallback;
    label?: string;
    placeholder?: string;
    bar?: boolean;
    /** Projeto da tela: a missão entra nele, a menos que a pessoa tire. */
    project?: { id: number; name: string; areaId?: number | null } | null;
    /** Leva o que foi escrito para o formulário completo. */
    ondetails?: (title: string) => void;
    oncreated?: (id: number, destination: string) => void;
  } = $props();
  const uid = $props.id();
  let text = $state(''),
    literal = $state(false),
    busy = $state(false),
    error = $state(''),
    notice = $state('');
  let today = $state(dateKey());
  let chosen = $state<CaptureFallback>(),
    input = $state<HTMLInputElement>(),
    apart = $state<number | null>(null),
    added = $state<{ id: number; title: string }>();
  // Um dia escolhido ontem não pode valer hoje.
  const target = $derived(
    chosen && /^\d/.test(chosen) && chosen < today
      ? fallback
      : (chosen ?? fallback),
  );
  const within = $derived(project && project.id !== apart ? project : null);
  const targetLabel = $derived(
    target === 'today'
      ? 'Hoje'
      : target === 'inbox'
        ? 'Sem dia'
        : target === 'someday'
          ? 'Algum dia'
          : dayLabel(target, today),
  );
  guardUpdates(() => bar && (busy || !!text.trim()));
  export function focus() {
    input?.focus();
  }
  /** Ao trocar de tela, o aviso da última adição sai. */
  export function settle() {
    notice = '';
    added = undefined;
    error = '';
    apart = null;
  }
  async function choose(value: CaptureFallback) {
    chosen = value;
    today = dateKey();
    await tick();
    input?.focus();
  }
  async function undo() {
    if (!added || busy) return;
    busy = true;
    const { id, title } = added;
    added = undefined;
    try {
      const kept = await discardDraftMissions([id]);
      if (kept.length) {
        notice = '';
        error = `“${title}” já tem registro. Para tirar da lista, arquive a missão.`;
      } else notice = `Desfeito: “${title}” não foi adicionada.`;
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível desfazer.';
    } finally {
      busy = false;
      await tick();
      input?.focus();
    }
  }
  const capture = $derived(parseCapture(text, today, target, literal));
  const day = $derived(
    capture.destination.kind === 'today' || capture.destination.kind === 'day'
      ? capture.destination.date
      : '',
  );
  const destination = $derived(destinationLabel(capture, today));
  const repeats = $derived(capture.destination.kind === 'repeat');
  // Conta ou prazo: cada data espera até ser resolvida. Fora isso, a de sempre.
  let keep = $state(false);
  const nextYear = $derived(rolledToNextYear(capture, today));
  $effect(() => {
    if (!text) literal = keep = false;
  });

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    today = dateKey();
    // Capturado antes de gravar: o que se digita durante o salvamento fica.
    const chosen = parseCapture(text, today, target, literal);
    const place = within;
    const typed = text;
    if (!chosen.title) {
      error = 'Escreva o que precisa ser feito.';
      return;
    }
    error = '';
    busy = true;
    const label = destinationLabel(chosen, today);
    try {
      const id = await saveTaskDefinition({
        title: chosen.title,
        requestId: crypto.randomUUID(),
        planToday: false,
        plannedDate: chosen.plannedDate,
        someday: chosen.someday,
        plannedTime: chosen.plannedTime,
        estimatedMinutes: chosen.estimatedMinutes,
        ...(place
          ? { projectId: place.id, areaId: place.areaId ?? undefined }
          : {}),
        ...(chosen.recurrence
          ? {
              recurrence: chosen.recurrence,
              ...(keep && chosen.recurrence.kind !== 'frequency'
                ? { missedPolicy: 'keep' as const }
                : {}),
            }
          : {}),
      });
      if (text === typed) text = '';
      literal = false;
      notice = chosen.recurrence
        ? `Repetição criada: ${chosen.title} · ${sentence(label)}`
        : `Adicionada em ${label}${place ? `, no projeto ${place.name}` : ''}: ${chosen.title}.`;
      added = { id, title: chosen.title };
      oncreated?.(id, label);
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível adicionar.';
    } finally {
      busy = false;
    }
  }
</script>

<form class="capture" class:bar onsubmit={submit} novalidate>
  <label class="capture-label" for={`${uid}-text`}>{label}</label>
  <div class="capture-box">
    <input
      id={`${uid}-text`}
      bind:this={input}
      bind:value={text}
      {placeholder}
      autocomplete="off"
      maxlength="200"
      aria-describedby={`${uid}-preview`}
      aria-invalid={!!error}
      oninput={() => {
        error = '';
        notice = '';
      }}
    />
    {#if bar}<DayPicker
        title="a nova missão"
        text={`${targetLabel} ▾`}
        label={`${targetLabel}: destino da missão. Trocar`}
        onchoose={(value) => choose(value === today ? 'today' : value)}
      >
        {#snippet extra()}<Button
            variant="quiet"
            onclick={() => choose('inbox')}>Sem dia</Button
          ><Button variant="quiet" onclick={() => choose('someday')}
            >Algum dia</Button
          >{/snippet}
      </DayPicker>{/if}
    <Button
      type="submit"
      size={bar ? 's' : 'm'}
      variant={bar ? 'secondary' : 'primary'}
      disabled={busy}
      aria-label={bar ? 'Adicionar missão' : undefined}>Adicionar</Button
    >
  </div>
  <p class="capture-preview" id={`${uid}-preview`} aria-live="polite">
    {#if text.trim()}<strong
        >{repeats ? 'Vai repetir' : 'Vai para'}: {destination}</strong
      >{#if nextYear}<span class="capture-year">
          · no ano que vem, porque essa data já passou neste ano.
          <button
            type="button"
            class="capture-literal"
            onclick={() => (text = keepCurrentYear(text, capture, today))}
            >Era este ano</button
          ></span
        >{/if}{#if capture.title && !bar}<span>
          · {capture.title}</span
        >{/if}{#if capture.estimatedMinutes}<span>
          · {minutesLabel(capture.estimatedMinutes)}</span
        >{/if}{#if within}<span
          >no projeto {within.name}
          <button
            type="button"
            class="capture-literal"
            aria-label={`Tirar do projeto ${within.name}`}
            onclick={() => (apart = within!.id)}>Tirar</button
          ></span
        >{/if}{#if bar && day}<span class="capture-fit"
          ><DayHint
            date={day}
            minutes={capture.estimatedMinutes ?? DEFAULT_MINUTES}
          /></span
        >{/if}{#if capture.tokens.length}<span class="capture-tokens"
          >· Reconhecido: {#each capture.tokens as token (token.start)}<mark
              >{token.text}</mark
            >{/each}</span
        ><button
          type="button"
          class="capture-literal"
          onclick={() => (literal = true)}>Usar só o texto</button
        >{#if repeats && capture.recurrence?.kind !== 'frequency'}<label
            class="capture-keep"
            ><input type="checkbox" bind:checked={keep} />Fica pendente até eu
            resolver</label
          >{/if}{:else if literal}<button
          type="button"
          class="capture-literal"
          onclick={() => (literal = false)}>Ler datas de novo</button
        >{/if}{#if ondetails}<button
          type="button"
          class="capture-literal"
          onclick={() => ondetails(capture.title || text.trim())}
          >Mais detalhes</button
        >{/if}{:else if !bar}<span
        >Escreva o dia e a duração na frase: “amanhã”, “sex”, “20/11”, “às 14h”,
        “30min”, “algum dia”, “todo dia 10”, “3x por semana”. Sem dia, vai para {fallback ===
        'today'
          ? 'o Dia de hoje'
          : 'a Caixa de entrada'}.</span
      >{/if}
  </p>
  {#if error}<p class="capture-error" role="alert">{error}</p>{/if}
  <div class="capture-done" class:empty={!notice}>
    <p class="capture-notice" role="status">{notice}</p>
    {#if bar && added && notice}<button
        type="button"
        class="capture-literal"
        disabled={busy}
        aria-label={`Desfazer: ${added.title}`}
        onclick={undo}>Desfazer</button
      >{/if}
  </div>
</form>

<style>
  .capture {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
    min-width: 0;
    max-width: 880px;
  }
  .capture-label {
    font-size: 0.82rem;
    font-weight: 600;
    color: var(--lmu-muted, #a6b9a6);
  }
  .capture-box {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 52px;
    padding: 4px 6px 4px 14px;
    border: 1px solid var(--lmu-control-line, #70868b);
    border-radius: 8px;
    background: var(--lmu-bg, #071114);
  }
  .capture-box:focus-within {
    border-color: var(--lmu-focus, #b8e5dc);
    box-shadow: 0 0 0 1px var(--lmu-focus, #b8e5dc);
  }
  .capture-box input {
    flex: 1 1 0;
    width: 0;
    min-width: 0;
    min-height: 44px;
    border: 0;
    background: transparent;
    color: var(--lmu-text, #eee9db);
    font: inherit;
    font-size: 1rem;
  }
  .capture-box input:focus {
    outline: none;
  }
  .capture-preview {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 6px;
    margin: 0;
    min-height: 1.5em;
    font-size: 0.82rem;
    color: var(--lmu-muted, #a6b9a6);
  }
  .capture-preview strong {
    font-size: 0.88rem;
    color: var(--lmu-text, #eee9db);
  }
  .capture-tokens {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 4px;
    align-items: center;
  }
  mark {
    padding: 0 4px;
    border-radius: 4px;
    background: #7bc4b126;
    color: var(--lmu-text, #eee9db);
  }
  .capture-literal {
    min-height: 32px;
    padding: 2px 8px;
    border: 0;
    background: none;
    color: #d6e2db;
    font-family: inherit;
    font-size: 0.8rem;
    font-weight: 600;
    text-decoration: underline;
    cursor: pointer;
  }
  .capture-keep {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 32px;
    color: var(--lmu-text, #eee9db);
    cursor: pointer;
  }
  .capture-literal:focus-visible {
    outline: 2px solid var(--lmu-focus, #b8e5dc);
    outline-offset: 2px;
  }
  .capture-error {
    margin: 0;
    font-size: 0.85rem;
    color: var(--lmu-danger, #ffb4a9);
  }
  .capture-notice {
    margin: 0;
    font-size: 0.85rem;
    color: var(--lmu-positive, #7bc4b1);
  }
  .capture-done {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 6px;
  }
  .capture-done.empty {
    display: none;
  }
  /* O campo de qualquer tela: uma linha; a dica só aparece com texto. */
  .bar {
    max-width: none;
    gap: 2px;
  }
  .bar .capture-label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .bar .capture-box {
    min-height: 2.625rem;
    padding: 2px 4px 2px 12px;
  }
  .bar .capture-box input {
    min-height: 2.25rem;
    font-size: 0.9375rem;
  }
  .bar .capture-box :global(.context-trigger) {
    min-height: 2.125rem;
    padding: 4px 8px;
    border-color: transparent;
    background: none;
    color: var(--lmu-positive, #7bc4b1);
    font-weight: 600;
    white-space: nowrap;
  }
  .bar .capture-preview {
    min-height: 0;
  }
  .bar .capture-preview:empty {
    display: none;
  }
  .bar .capture-fit {
    color: var(--lmu-text, #eee9db);
  }
  @media (max-width: 480px) {
    .bar .capture-box {
      flex-wrap: wrap;
      padding: 4px 6px 6px 12px;
    }
    .bar .capture-box input {
      flex: 1 1 100%;
      min-height: 44px;
      font-size: 1rem;
    }
    .bar .capture-box :global(.lmu-button[type='submit']) {
      margin-left: auto;
    }
  }
</style>
