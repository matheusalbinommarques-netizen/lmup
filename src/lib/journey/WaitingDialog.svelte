<script lang="ts">
  // "Esperando por…": o que falta de fora e, se ajudar, quando conferir.
  import type { Task } from '$services/db';
  import { setWaiting } from '$services/projectCycle';
  import { dayLabel } from '$services/capture';
  import Button from '$lib/ui/Button.svelte';
  import Dialog from '$lib/ui/Dialog.svelte';
  import Field from '$lib/ui/Field.svelte';
  import { guardUpdates } from './guardUpdates';
  import { newPlanId, type PlanUndo } from './planUndo';
  let {
    task = $bindable(),
    today,
    ondone,
  }: {
    /** A atividade; definida abre, indefinida fecha. */
    task?: Task;
    today: string;
    ondone: (undo: PlanUndo) => void;
  } = $props();
  let open = $state(false),
    reason = $state(''),
    until = $state(''),
    error = $state(''),
    busy = $state(false);
  guardUpdates(() => open || busy);
  $effect(() => {
    if (!task) return;
    reason = task.waiting?.for ?? '';
    until = task.waiting?.until ?? '';
    error = '';
    open = true;
  });
  $effect(() => {
    if (!open) task = undefined;
  });
  async function save(event: SubmitEvent) {
    event.preventDefault();
    const id = task?.id;
    if (id === undefined || busy) return;
    busy = true;
    error = '';
    const title = task!.title;
    try {
      const before = await setWaiting(id, {
        for: reason,
        until: until || null,
      });
      open = false;
      ondone({
        id: newPlanId(),
        text: `“${title}” está esperando. Ela deixa de ser a próxima ação.`,
        back: () => setWaiting(id, before),
      });
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível salvar.';
    } finally {
      busy = false;
    }
  }
</script>

<Dialog
  bind:open
  dismissible={!busy}
  title={`O que “${task?.title ?? ''}” espera?`}
  description="Para quando depende de alguém ou de algo. Enquanto espera, ela não é a próxima ação do projeto."
  ><form onsubmit={save} novalidate>
    <Field
      label="Esperando"
      data-initial-focus
      maxlength={160}
      placeholder="Ex.: a resposta do banco"
      bind:value={reason}
    /><Field
      label="Conferir em (opcional)"
      hint={task?.plannedDate
        ? `A atividade continua em ${dayLabel(task.plannedDate, today).toLocaleLowerCase('pt-BR')}; mude o dia se precisar.`
        : 'Só para você lembrar de perguntar.'}
      type="date"
      bind:value={until}
    />
    {#if error}<p role="alert" class="journey-error">{error}</p>{/if}
    <footer>
      <Button variant="quiet" disabled={busy} onclick={() => (open = false)}
        >Cancelar</Button
      ><Button type="submit" loading={busy}>Marcar espera</Button>
    </footer>
  </form></Dialog
>
