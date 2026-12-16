<script lang="ts">
  // Dispensar uma ocorrência: resolve só aquela data, sem fazê-la. O motivo é
  // opcional e a repetição continua.
  import type { Occurrence } from '$services/productivityTypes';
  import { dismissOccurrence } from '$services/recurrenceActions';
  import { dayLabel } from '$services/capture';
  import Dialog from '$lib/ui/Dialog.svelte';
  import Button from '$lib/ui/Button.svelte';
  import { newPlanId } from './planUndo';
  let {
    row = $bindable(),
    today,
    ondone,
  }: {
    /** A ocorrência; definida abre, indefinida fecha. */
    row?: Occurrence;
    today: string;
    ondone: (text: string, undoId: string) => void;
  } = $props();
  let reason = $state(''),
    error = $state(''),
    busy = $state(false),
    open = $state(false);
  $effect(() => {
    if (row) {
      reason = error = '';
      open = true;
    }
  });
  $effect(() => {
    if (!open) row = undefined;
  });
  const when = $derived(
    row ? dayLabel(row.originDate, today).toLocaleLowerCase('pt-BR') : '',
  );
  async function dismiss() {
    if (!row || busy) return;
    busy = true;
    error = '';
    const id = newPlanId();
    const text = `“${row.title}” de ${when} foi dispensada. A repetição continua.`;
    try {
      await dismissOccurrence(row, id, reason);
      open = false;
      ondone(text, id);
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível dispensar.';
    } finally {
      busy = false;
    }
  }
</script>

<Dialog bind:open title="Dispensar esta data?" dismissible={!busy}>
  {#if row}<p>
      “{row.title}” de {when} sai das pendências sem contar como feita. As outras
      datas e a repetição não mudam.
    </p>
    <label class="journey-label lmu-field"
      >Motivo (opcional)<input
        bind:value={reason}
        maxlength="500"
        placeholder="Ex.: já estava paga"
      /></label
    >
    {#if error}<p role="alert" class="journey-error">{error}</p>{/if}
    <div class="journey-actions">
      <Button disabled={busy} onclick={dismiss}>Dispensar</Button><Button
        variant="quiet"
        disabled={busy}
        onclick={() => (open = false)}>Cancelar</Button
      >
    </div>{/if}
</Dialog>
