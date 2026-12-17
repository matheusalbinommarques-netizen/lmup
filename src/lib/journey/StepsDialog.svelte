<script lang="ts">
  // "Dividir em passo menor", no próprio lugar (Fase 5, lote 5A): escreve o
  // começo da atividade sem abrir a edição completa nem sair da tela.
  import { tick } from 'svelte';
  import type { Task } from '$services/db';
  import { MAX_NEW_STEPS, splitTask, undoSplit } from '$services/taskSteps';
  import Button from '$lib/ui/Button.svelte';
  import Dialog from '$lib/ui/Dialog.svelte';
  import { guardUpdates, warnUnsaved } from './guardUpdates';
  import { newPlanId, type PlanUndo } from './planUndo';
  let {
    task = $bindable(),
    ondone,
    onstart,
  }: {
    /** A atividade; definida abre, indefinida fecha. */
    task?: Task;
    ondone: (undo: PlanUndo) => void;
    /** Quando a tela sabe abrir a execução, "Guardar e começar" aparece. */
    onstart?: (task: Task) => void;
  } = $props();
  const uid = $props.id();
  let open = $state(false),
    drafts = $state(['']),
    error = $state(''),
    busy = $state(false);
  guardUpdates(() => open || busy);
  warnUnsaved(() => open && !busy && drafts.some((text) => text.trim()));
  $effect(() => {
    if (!task) return;
    drafts = [''];
    error = '';
    open = true;
  });
  $effect(() => {
    if (!open) task = undefined;
  });
  const existing = $derived((task?.subtasks ?? []).filter((s) => s.trim()));
  async function more() {
    drafts = [...drafts, ''];
    await tick();
    document.getElementById(`${uid}-${drafts.length - 1}`)?.focus();
  }
  async function save(start: boolean) {
    const current = task;
    if (!current || busy) return;
    busy = true;
    error = '';
    try {
      const undo = await splitTask(current.id!, drafts);
      const added = undo.after.length - undo.before.length;
      open = false;
      ondone({
        id: newPlanId(),
        text: `“${current.title}” agora começa por “${undo.after[undo.at]}”${added > 1 ? `, e mais ${added - 1}` : ''}.`,
        back: () => undoSplit(undo),
      });
      if (start) onstart?.(current);
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível guardar.';
    } finally {
      busy = false;
    }
  }
</script>

<Dialog
  bind:open
  dismissible={!busy}
  title={`Um passo menor para “${task?.title ?? ''}”`}
  description="Qual é o começo, algo que dá para fazer em poucos minutos?"
  ><form
    novalidate
    onsubmit={(event) => {
      event.preventDefault();
      void save(false);
    }}
  >
    <ol>
      {#each drafts.keys() as index (index)}<li>
          <label for={`${uid}-${index}`}
            >{index ? `Depois (${index + 1})` : 'Primeiro passo'}</label
          >
          <input
            id={`${uid}-${index}`}
            data-initial-focus={index ? undefined : true}
            maxlength="200"
            autocomplete="off"
            placeholder={index ? '' : 'Ex.: abrir o arquivo e ler o título'}
            disabled={busy}
            bind:value={drafts[index]}
          />
        </li>{/each}
    </ol>
    {#if drafts.length < MAX_NEW_STEPS && drafts.at(-1)?.trim()}<Button
        variant="quiet"
        size="s"
        disabled={busy}
        onclick={more}>Mais um passo</Button
      >{/if}
    {#if existing.length}<p class="lmu-hint">
        {existing.length === 1
          ? 'O passo que já existe continua depois destes.'
          : `Os ${existing.length} passos que já existem continuam; estes entram antes do próximo.`}
      </p>{/if}
    {#if task?.recurrence}<p class="lmu-hint">
        Vale também para as próximas repetições.
      </p>{/if}
    {#if error}<p role="alert" class="journey-error">{error}</p>{/if}
    <footer>
      <Button variant="quiet" disabled={busy} onclick={() => (open = false)}
        >Cancelar</Button
      >{#if onstart}<Button
          variant="secondary"
          disabled={busy || !drafts[0].trim()}
          onclick={() => save(true)}>Guardar e começar</Button
        >{/if}<Button type="submit" loading={busy} disabled={!drafts[0].trim()}
        >Guardar</Button
      >
    </footer>
  </form></Dialog
>

<style>
  form {
    display: grid;
    gap: 12px;
  }
  ol {
    display: grid;
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    gap: 4px;
  }
  label {
    font-weight: 600;
    font-size: 0.875rem;
  }
  input {
    width: 100%;
    min-height: 2.75rem;
    padding: 8px 12px;
    border: 1px solid var(--lmu-border);
    border-radius: 8px;
    background: #0a1418;
    color: var(--lmu-text);
    font: inherit;
  }
  form > :global(.lmu-button) {
    justify-self: start;
  }
  p {
    margin: 0;
  }
  footer {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
  }
</style>
