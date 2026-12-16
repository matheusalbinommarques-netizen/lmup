<script lang="ts">
  // Na página da missão: o que ela espera, ou como dizer que espera algo.
  import type { Task } from '$services/db';
  import { setWaiting } from '$services/projectCycle';
  import { isWaiting } from '$services/projectRules';
  import Button from '$lib/ui/Button.svelte';
  import type { PlanUndo } from './planUndo';
  import { waitingText } from './projectText';
  import UndoNotice from './UndoNotice.svelte';
  import WaitingDialog from './WaitingDialog.svelte';
  let { task, today }: { task: Task; today: string } = $props();
  let editing = $state.raw<Task>(),
    notice = $state(''),
    undo = $state<PlanUndo | null>(null),
    error = $state(''),
    busy = $state(false);
  function changed(value: PlanUndo) {
    error = '';
    notice = value.text;
    undo = value;
  }
  async function arrived() {
    if (busy) return;
    busy = true;
    const id = task.id!;
    try {
      const before = await setWaiting(id, null);
      changed({
        id: crypto.randomUUID(),
        text: 'A missão não espera mais nada.',
        back: () => setWaiting(id, before),
      });
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível atualizar.';
    } finally {
      busy = false;
    }
  }
</script>

<div class="waiting-line">
  {#if isWaiting(task)}<p>{waitingText(task.waiting!, today)}</p>
    <Button size="s" variant="secondary" disabled={busy} onclick={arrived}
      >Já chegou</Button
    ><Button size="s" variant="quiet" onclick={() => (editing = task)}
      >Mudar a espera</Button
    >{:else}<Button size="s" variant="quiet" onclick={() => (editing = task)}
      >Esperando por…</Button
    >{/if}
</div>
{#if error}<p role="alert" class="journey-error">{error}</p>{/if}
<UndoNotice bind:notice bind:undo onerror={(text) => (error = text)} />
<WaitingDialog bind:task={editing} {today} ondone={changed} />

<style>
  .waiting-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
  }
  .waiting-line p {
    margin: 0;
    color: #dcd0ee;
    overflow-wrap: anywhere;
  }
</style>
