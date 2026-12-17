<script lang="ts">
  // Revisão estratégica (Fase 5, lote 5D): olhar um mês ou um trimestre de
  // uma vez e guardar uma nota curta. Nada aqui é obrigatório nem atrasa.
  import { onMount } from 'svelte';
  import { journeyQuery, type JourneySnapshot } from '$services/journeyQuery';
  import { dateKey } from '$services/rewardService';
  import { formatCalendar } from '$services/calendar';
  import { controlView } from '$services/control';
  import {
    NOTE_LIMIT,
    deleteNote,
    periodRange,
    periodResults,
    restoreNote,
    saveNote,
    setCadence,
    type Cadence,
    type StrategicNote,
  } from '$services/strategicReview';
  import { assessmentLabel } from '$lib/objectives/objectives';
  import { objectives } from '$lib/objectives/store';
  import Button from '$lib/ui/Button.svelte';
  import { guardUpdates, warnUnsaved } from './guardUpdates';

  let data = $state.raw<JourneySnapshot>(),
    error = $state(''),
    notice = $state(''),
    busy = $state(false),
    today = $state(dateKey()),
    picked = $state<Cadence>(),
    text = $state(''),
    editing = $state<string | null>(null),
    removed = $state.raw<StrategicNote | null>(null),
    noteId = crypto.randomUUID(),
    field = $state<HTMLTextAreaElement>();
  // Nota começada e não guardada segura a atualização do app.
  guardUpdates(() => busy || !!text.trim());
  warnUnsaved(() => !busy && !!text.trim());
  onMount(() => {
    const sub = journeyQuery().subscribe({
      next: (value) => {
        data = value;
        today = dateKey();
      },
      error: () =>
        (error =
          'Não foi possível ler seu histórico. Seus dados foram preservados.'),
    });
    return () => sub.unsubscribe();
  });
  const review = $derived(data?.profile?.strategicReview);
  const cadence = $derived<Cadence>(picked ?? review?.cadence ?? 'month');
  const range = $derived(periodRange(cadence, today));
  const view = $derived(
    data
      ? controlView(
          { ...data, objectives: $objectives },
          today,
          cadence === 'month' ? 30 : 90,
        )
      : null,
  );
  const results = $derived(
    data ? periodResults($objectives, data.projects, range) : [],
  );
  const notes = $derived(
    [...(review?.notes ?? [])].sort((a, b) => b.at.localeCompare(a.at)),
  );
  const left = $derived(NOTE_LIMIT - text.length);

  async function run(work: () => Promise<unknown>, done: string) {
    if (busy) return false;
    busy = true;
    error = '';
    notice = '';
    try {
      await work();
      notice = done;
      return true;
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível salvar.';
      return false;
    } finally {
      busy = false;
    }
  }
  async function save(event: SubmitEvent) {
    event.preventDefault();
    const old = notes.find((note) => note.id === editing);
    const input = {
      id: old?.id ?? noteId,
      from: old?.from ?? range.from,
      to: old?.to ?? range.to,
      text,
    };
    if (await run(() => saveNote(input), 'Nota guardada.')) {
      text = '';
      editing = null;
      removed = null;
      noteId = crypto.randomUUID();
    }
  }
  function edit(note: StrategicNote) {
    editing = note.id;
    text = note.text;
    field?.focus();
  }
  async function remove(note: StrategicNote) {
    if (await run(() => deleteNote(note.id), 'Nota apagada.')) {
      removed = note;
      if (editing === note.id) {
        editing = null;
        text = '';
      }
    }
  }
  async function undo() {
    const note = removed;
    if (note && (await run(() => restoreNote(note), 'Nota de volta.')))
      removed = null;
  }
  const REMIND: { value: Cadence | null; label: string }[] = [
    { value: null, label: 'Não lembrar' },
    { value: 'month', label: 'Todo mês' },
    { value: 'quarter', label: 'Todo trimestre' },
  ];
</script>

<svelte:head><title>Revisão estratégica · Level Me Up</title></svelte:head>

<div class="page">
  <p><a href="/evolucao">← Evolução</a></p>
  <header>
    <div>
      <h1>Revisão estratégica</h1>
      <p class="muted">
        Um olhar de longe: o que você escolheu acompanhar, o que mudou e o que
        fica para o próximo período. Opcional, sem data certa.
      </p>
    </div>
    <div class="period" role="group" aria-label="Período olhado">
      {#each [['month', 'Mês'], ['quarter', 'Trimestre']] as [value, label] (value)}<button
          type="button"
          aria-pressed={cadence === value}
          onclick={() => (picked = value as Cadence)}>{label}</button
        >{/each}
    </div>
  </header>

  {#if !view}<p role="status">
      {error || 'Abrindo sua revisão…'}
    </p>{:else}
    <p class="muted">
      De {formatCalendar(range.from)} a {formatCalendar(range.to)}.
    </p>
    <section aria-labelledby="strategic-focus">
      <h2 id="strategic-focus">O que você quis acompanhar</h2>
      {#if view.focus.length || view.objectives.length}<ul>
          {#each [...view.focus, ...view.objectives] as row (row.key)}<li>
              <a href={row.href}>{row.name}</a>
              <span>{row.effort}</span>
              <span class="muted">{row.result}</span>
            </li>{/each}
        </ul>{:else}<p>
          Nenhuma área em foco nem objetivo ativo. Você escolhe na
          <a href="/roda">Roda</a> ou na <a href="/evolucao">Evolução</a>.
        </p>{/if}
    </section>

    <section aria-labelledby="strategic-results">
      <h2 id="strategic-results">O que mudou no período</h2>
      {#if results.length}<ul>
          {#each results as row (row.key)}<li>
              <a href={row.href}>{row.name}</a>
              <span
                >{row.entry
                  ? assessmentLabel(row.entry.assessment)
                  : 'Projeto encerrado'} em {formatCalendar(row.date).slice(
                  0,
                  5,
                )}</span
              >
              {#if row.text}<span class="muted">{row.text}</span>{/if}
            </li>{/each}
        </ul>{:else}<p>
          Nenhum resultado registrado. Resultado é o que você observa, e entra
          pela página do objetivo ou ao encerrar um projeto.
        </p>{/if}
    </section>

    <section aria-labelledby="strategic-note">
      <h2 id="strategic-note">O que fica para o próximo período?</h2>
      <form onsubmit={save}>
        <label for="strategic-text"
          >{editing ? 'Corrigir a nota' : 'Nota curta'}</label
        >
        <textarea
          id="strategic-text"
          bind:this={field}
          bind:value={text}
          rows="4"
          maxlength={NOTE_LIMIT}
          placeholder="O que continua, o que muda e o que você deixa de lado"
        ></textarea>
        {#if left <= 100}<p class="muted" role="status">
            Restam {left} caracteres.
          </p>{/if}
        <div class="actions">
          <Button type="submit" loading={busy} disabled={!text.trim()}
            >{editing ? 'Guardar correção' : 'Guardar nota'}</Button
          >
          {#if editing}<Button
              variant="quiet"
              onclick={() => {
                editing = null;
                text = '';
              }}>Cancelar</Button
            >{/if}
        </div>
      </form>
      {#if error}<p role="alert">{error}</p>{/if}
      <p role="status" class="notice">
        {notice}{#if removed}<Button
            variant="quiet"
            disabled={busy}
            onclick={undo}>Desfazer</Button
          >{/if}
      </p>
      {#if notes.length}<h3>Notas anteriores</h3>
        <ul>
          {#each notes as note (note.id)}<li>
              <span class="muted"
                >{formatCalendar(note.from)} a {formatCalendar(note.to)}</span
              >
              <p class="text">{note.text}</p>
              <span class="actions"
                ><Button variant="quiet" size="s" onclick={() => edit(note)}
                  >Corrigir</Button
                ><Button
                  variant="quiet"
                  size="s"
                  disabled={busy}
                  onclick={() => remove(note)}>Apagar</Button
                ></span
              >
            </li>{/each}
        </ul>{/if}
    </section>

    <fieldset>
      <legend>Lembrar com uma linha na Evolução?</legend>
      {#each REMIND as option (option.label)}<label
          ><input
            type="radio"
            name="strategic-cadence"
            checked={(review?.cadence ?? null) === option.value}
            disabled={busy}
            onchange={() =>
              run(
                () => setCadence(option.value, today),
                option.value
                  ? 'Lembrete ligado. Sem notificação.'
                  : 'Lembrete desligado.',
              )}
          />{option.label}</label
        >{/each}
    </fieldset>
  {/if}
</div>

<style>
  .page {
    display: grid;
    gap: 24px;
    max-width: 820px;
    overflow-wrap: anywhere;
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    justify-content: space-between;
    gap: 16px;
  }
  header > div:first-child {
    flex: 1 1 24rem;
  }
  h1,
  h2,
  h3,
  p,
  ul {
    margin: 0;
  }
  h1 {
    font: 500 2.25rem/1.1 var(--lmu-display);
  }
  h2 {
    font: 500 1.5rem/1.2 var(--lmu-display);
  }
  h3 {
    margin-top: 8px;
    font-size: 1rem;
  }
  .muted {
    color: var(--lmu-muted);
    font-size: 0.875rem;
  }
  .period {
    display: flex;
    border: 1px solid var(--lmu-line);
    border-radius: 8px;
  }
  .period button {
    min-height: 44px;
    padding: 0 16px;
    border: 0;
    border-radius: 7px;
    background: none;
    color: var(--lmu-muted);
    font: inherit;
    cursor: pointer;
  }
  .period button[aria-pressed='true'] {
    background: #2a3a38;
    color: #f1ead6;
    font-weight: 600;
  }
  section {
    display: grid;
    gap: 12px;
  }
  ul {
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    gap: 2px;
    padding: 10px 0;
    border-top: 1px solid var(--lmu-line);
  }
  li > a {
    justify-self: start;
    color: #f1ead6;
    font-weight: 600;
  }
  form {
    display: grid;
    gap: 8px;
  }
  form label {
    font-weight: 600;
  }
  textarea {
    width: 100%;
    box-sizing: border-box;
    padding: 10px 12px;
    border: 1px solid var(--lmu-line);
    border-radius: 8px;
    background: var(--lmu-surface);
    color: inherit;
    font: inherit;
    resize: vertical;
  }
  .text {
    white-space: pre-wrap;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .notice:empty {
    display: none;
  }
  fieldset {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 24px;
    margin: 0;
    padding: 12px 16px;
    border: 1px solid var(--lmu-line);
    border-radius: 10px;
  }
  fieldset label {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
  }
</style>
