<script lang="ts">
  import { tick } from 'svelte';
  import LineIcon from '$lib/ui/LineIcon.svelte';
  import Button from '$lib/ui/Button.svelte';
  import { DEFAULT_MINUTES } from '$services/dayOrder';
  import { discardDraftMissions } from '$services/taskRemoval';
  import DayHint from './DayHint.svelte';
  import DayPicker from './DayPicker.svelte';
  import { guardUpdates } from './guardUpdates';
  import { saveTaskDefinition } from '$services/taskDefinitionService';
  import { dateKey } from '$services/rewardService';
  import {
    captureDraft,
    dayLabel,
    destinationLabel,
    rolledToNextYear,
    keepCurrentYear,
    minutesLabel,
    parseCapture,
    sentence,
    type CaptureDraft,
    type CaptureFallback,
  } from '$services/capture';

  // Captura em linguagem natural (design P2): o destino aparece antes de
  // confirmar. É o campo da janela de adicionar, de qualquer tela: o destino da
  // frase sem dia é escolhido ao lado, a dica diz se o dia cabe e a última
  // adição pode ser desfeita.
  let {
    fallback = 'inbox',
    label = 'Capturar uma missão',
    placeholder = 'Ex.: Ligar para o seguro 30min sex',
    project = null,
    ondetails,
    oncreated,
  }: {
    fallback?: CaptureFallback;
    label?: string;
    placeholder?: string;
    /** Projeto da tela: a missão entra nele, a menos que a pessoa tire. */
    project?: { id: number; name: string; areaId?: number | null } | null;
    /** Leva o que foi escrito para o formulário completo. */
    ondetails?: (draft: CaptureDraft) => void;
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
  guardUpdates(() => busy || !!text.trim());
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
  const explicitDay = $derived(
    capture.tokens.some((token) =>
      ['date', 'someday', 'undated'].includes(token.kind),
    ),
  );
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

  function details() {
    if (busy) return;
    today = dateKey();
    ondetails?.(captureDraft(capture, within, keep));
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    today = dateKey();
    // Capturado antes de gravar: o que se digita durante o salvamento fica.
    const chosen = capture;
    const place = within;
    const typed = text;
    if (!chosen.title) {
      error = 'Escreva o que precisa ser feito.';
      input?.focus();
      return;
    }
    error = '';
    busy = true;
    const label = destinationLabel(chosen, today);
    try {
      const id = await saveTaskDefinition({
        ...captureDraft(chosen, place, keep),
        requestId: crypto.randomUUID(),
      });
      if (text === typed) text = '';
      literal = false;
      notice = chosen.recurrence
        ? `Repetição criada: ${chosen.title} · ${sentence(label)}`
        : `Adicionada em ${label}${place ? `, no projeto ${place.name}` : ''}: ${chosen.title}.`;
      added = { id, title: chosen.title };
      oncreated?.(id, label);
      // Uma nova captura pode começar imediatamente após o clique.
      await tick();
      if (document.activeElement === document.body) input?.focus();
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível adicionar.';
    } finally {
      busy = false;
    }
  }
</script>

<form class="capture" onsubmit={submit} novalidate>
  <label class="capture-label" for={`${uid}-text`}>{label}</label>
  <div class="capture-box">
    <LineIcon name="editar" size={18} />
    <input
      data-initial-focus
      enterkeyhint="done"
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
  </div>
  <div class="capture-target">
    <span
      ><LineIcon name="agenda" size={16} />
      {explicitDay ? 'Se não escrever a data' : 'Destino padrão'}
    </span>
    <DayPicker
      title="a nova missão"
      text={`${targetLabel} ▾`}
      label={`${targetLabel}: destino da missão sem data escrita. Trocar`}
      onchoose={(value) => choose(value === today ? 'today' : value)}
    >
      {#snippet extra()}<Button variant="quiet" onclick={() => choose('inbox')}
          >Sem dia</Button
        ><Button variant="quiet" onclick={() => choose('someday')}
          >Algum dia</Button
        >{/snippet}
    </DayPicker>
  </div>
  <div class="capture-preview" id={`${uid}-preview`} aria-live="polite">
    {#if text.trim()}
      {#if capture.tokens.length}
        <span class="capture-title"
          >{capture.title || 'Falta o nome da missão'}</span
        >
      {/if}
      <strong>{repeats ? 'Vai repetir' : 'Vai para'}: {destination}</strong
      >{#if nextYear}<span class="capture-year">
          · no ano que vem, porque essa data já passou neste ano.
          <button
            type="button"
            class="capture-literal"
            onclick={() => (text = keepCurrentYear(text, capture, today))}
            >Era este ano</button
          ></span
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
        >{/if}{#if day}<span class="capture-fit"
          ><DayHint
            date={day}
            minutes={capture.estimatedMinutes ?? DEFAULT_MINUTES}
          /></span
        >{/if}{#if capture.tokens.length}<span class="capture-tokens"
          >Reconhecido: {#each capture.tokens as token (token.start)}<mark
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
        >{/if}
    {:else if !notice}
      <span>Escreva o dia, a hora ou a duração junto com o nome.</span>
    {/if}
  </div>
  {#if error}<p class="capture-error" role="alert">{error}</p>{/if}
  <div class="capture-done" class:empty={!notice}>
    <p class="capture-notice" role="status">{notice}</p>
    {#if added && notice}<button
        type="button"
        class="capture-literal"
        disabled={busy}
        aria-label={`Desfazer: ${added.title}`}
        onclick={undo}>Desfazer</button
      >{/if}
  </div>
  <div class="capture-actions">
    {#if ondetails}<button
        type="button"
        class="capture-literal more"
        disabled={busy}
        onclick={details}
        ><LineIcon name="opcoes" size={16} />Mais detalhes</button
      >{/if}
    <Button
      type="submit"
      loading={busy}
      disabled={!text.trim()}
      aria-label="Adicionar missão"
    >
      Adicionar <kbd aria-hidden="true">Enter</kbd>
    </Button>
  </div>
</form>

<style>
  form.capture {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    min-width: 0;
    margin-top: 0;
    overflow-wrap: anywhere;
  }
  .capture-label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .capture-box {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 14px;
    border: 1px solid var(--lmu-control-line);
    border-radius: 10px;
    background: var(--lmu-bg);
    color: var(--lmu-muted);
  }
  .capture-box:focus-within {
    border-color: var(--lmu-focus);
    box-shadow: 0 0 0 1px var(--lmu-focus);
    color: var(--lmu-focus);
  }
  .capture .capture-box input {
    flex: 1 1 0;
    width: 0;
    min-width: 0;
    min-height: 52px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--lmu-text);
    caret-color: var(--lmu-action);
    font: inherit;
    font-size: 1rem;
    box-shadow: none;
  }
  .capture-box input:focus {
    outline: none;
  }
  .capture-target,
  .capture-target > span,
  .capture-done,
  .capture-actions,
  .capture-preview,
  .capture-tokens {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
  }
  .capture-target,
  .capture-actions,
  .capture-done {
    justify-content: space-between;
  }
  .capture-target,
  .capture-preview,
  .capture-error,
  .capture-notice {
    font-size: 0.875rem;
    color: var(--lmu-muted);
    line-height: 1.45;
    margin: 0;
  }
  .capture-target :global(.context-trigger.with-label) {
    min-height: 40px;
    max-width: 100%;
    padding: 6px 12px;
    border-color: var(--lmu-control-line);
    color: var(--lmu-text);
    font-weight: 600;
  }
  .capture-preview:has(strong),
  .capture-done {
    padding: 10px 14px;
    border-radius: 8px;
    background: color-mix(in srgb, var(--lmu-positive) 8%, transparent);
    border-left: 3px solid var(--lmu-positive);
  }
  .capture-preview:empty,
  .capture-done.empty {
    display: none;
  }
  .capture-title {
    flex-basis: 100%;
    color: var(--lmu-text);
    font-size: 1rem;
    font-weight: 600;
  }
  .capture-preview strong,
  .capture-notice {
    color: var(--lmu-positive);
  }
  .capture-fit,
  .capture-year {
    flex-basis: 100%;
  }
  .capture-tokens {
    gap: 4px;
    font-size: 0.8125rem;
  }
  mark {
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--lmu-raised);
    color: var(--lmu-text);
  }
  .capture-literal {
    min-height: 34px;
    padding: 3px 2px;
    border: 0;
    background: none;
    color: var(--lmu-text);
    font: 600 0.875rem var(--lmu-font);
    text-decoration: underline;
    text-underline-offset: 4px;
    cursor: pointer;
  }
  .capture-keep,
  .more {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    color: var(--lmu-text);
    cursor: pointer;
  }
  .capture-literal:hover {
    color: var(--lmu-action);
  }
  .capture-literal:focus-visible {
    outline: 2px solid var(--lmu-focus);
    outline-offset: 2px;
  }
  .capture-actions {
    border-top: 1px solid var(--lmu-line);
    padding-top: 12px;
    margin-top: 2px;
  }
  .more {
    text-decoration: none;
  }
  .capture-actions :global(.lmu-button) {
    margin-inline-start: auto;
  }
  kbd {
    margin-inline-start: 4px;
    border: 1px solid currentColor;
    padding: 2px 5px;
    border-radius: 4px;
    font: 600 0.75rem var(--lmu-font);
  }
  .capture-error {
    color: var(--lmu-danger);
  }
  @media (max-width: 760px), (pointer: coarse) {
    kbd {
      display: none;
    }
    .capture-literal,
    .capture-target :global(.context-trigger.with-label) {
      min-height: 44px;
    }
  }
</style>
