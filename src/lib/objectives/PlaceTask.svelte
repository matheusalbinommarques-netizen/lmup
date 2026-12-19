<script lang="ts">
  // Do plano ao dia: "Pôr no dia" (hoje) ou escolher um dos próximos dias,
  // sem sair da tela. Usa os mesmos serviços do Hoje e da Semana.
  import type { Task } from '$services/db';
  import { replanTask } from '$services/replan';
  import { dayLabel } from '$services/capture';
  import Button from '$lib/ui/Button.svelte';
  import DayPicker from '$lib/journey/DayPicker.svelte';
  import { newPlanId } from '$lib/journey/planUndo';
  let {
    taskId,
    title,
    tasks,
    today,
    when,
    compact = false,
    onplaced,
    onfail,
  }: {
    taskId: number;
    title: string;
    tasks: Task[];
    today: string;
    /** 'today' = já está no dia de hoje. */
    when: 'today' | string | null;
    /** Linha de lista: quem já tem dia mostra o dia, e dali muda. */
    compact?: boolean;
    /** `undoId` desfaz a mudança (`undoReplan`). */
    onplaced: (text: string, undoId: string) => void;
    onfail: (text: string) => void;
  } = $props();
  let busy = $state(false);
  const task = $derived(tasks.find((item) => item.id === taskId));
  const day = $derived(
    when === 'today'
      ? 'Hoje'
      : task?.plannedDate
        ? dayLabel(task.plannedDate, today)
        : '',
  );
  async function place(day: string) {
    if (busy) return;
    busy = true;
    try {
      const undoId = newPlanId();
      await replanTask(taskId, day, undoId);
      onplaced(
        day === today
          ? `"${title}" está no dia de hoje.`
          : `"${title}" foi para ${dayLabel(day, today)}.`,
        undoId,
      );
    } catch (cause) {
      onfail(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível planejar. Nada foi alterado.',
      );
    } finally {
      busy = false;
    }
  }
</script>

{#if compact && day}<span class="place day"
    ><DayPicker
      {task}
      current={when === 'today' ? today : task?.plannedDate}
      {title}
      text={`${day} ▾`}
      label={`Dia de ${title}: ${day}`}
      onchoose={place}
    /></span
  >{:else if when === 'today'}<a class="place-today" href="/">Abrir o Hoje</a
  >{:else}<span class="place"
    ><Button
      size="s"
      variant="secondary"
      disabled={busy}
      aria-label={`Pôr no dia: ${title}`}
      onclick={() => place(today)}>{busy ? 'Salvando…' : 'Pôr no dia'}</Button
    ><DayPicker
      {task}
      current={task?.plannedDate}
      {title}
      text={compact ? 'Dia ▾' : 'Pôr na semana ▾'}
      label={`Pôr na semana: ${title}`}
      onchoose={place}
    /></span
  >{/if}

<style>
  .place {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .day :global(.context-trigger.with-label) {
    min-height: 36px;
    border-color: transparent;
    background: none;
    color: #9fd6c8;
    font-weight: 600;
  }
  .day :global(.context-trigger.with-label:hover) {
    background: var(--lmu-raised);
  }
  @media (max-width: 760px) {
    .day {
      margin-left: -12px;
    }
  }
  .place-today {
    font-size: 0.875rem;
    color: #d6e2db;
  }
</style>
