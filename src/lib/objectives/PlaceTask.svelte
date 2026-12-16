<script lang="ts">
  // Do plano ao dia: "Pôr no dia" (hoje) ou escolher um dos próximos dias,
  // sem sair da tela. Usa os mesmos serviços do Hoje e da Semana.
  import type { Task } from '$services/db';
  import { planTask } from '$services/journeyService';
  import { setTaskDay } from '$services/inbox';
  import { dayLabel } from '$services/capture';
  import Button from '$lib/ui/Button.svelte';
  import DayPicker from '$lib/journey/DayPicker.svelte';
  let {
    taskId,
    title,
    tasks,
    today,
    when,
    onplaced,
    onfail,
  }: {
    taskId: number;
    title: string;
    tasks: Task[];
    today: string;
    /** 'today' = já está no dia de hoje. */
    when: 'today' | string | null;
    onplaced: (text: string) => void;
    onfail: (text: string) => void;
  } = $props();
  let busy = $state(false);
  async function place(day: string) {
    if (busy) return;
    busy = true;
    try {
      if (day === today) await planTask(taskId, true);
      else await setTaskDay(taskId, { day }, crypto.randomUUID());
      onplaced(
        day === today
          ? `"${title}" está no dia de hoje.`
          : `"${title}" foi para ${dayLabel(day, today)}.`,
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

{#if when === 'today'}<a class="place-today" href="/">Abrir o Hoje</a
  >{:else}<span class="place"
    ><Button
      size="s"
      variant="secondary"
      disabled={busy}
      aria-label={`Pôr no dia: ${title}`}
      onclick={() => place(today)}>{busy ? 'Salvando…' : 'Pôr no dia'}</Button
    ><DayPicker
      {tasks}
      {title}
      text="Pôr na semana ▾"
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
  .place-today {
    font-size: 0.875rem;
    color: #d6e2db;
  }
</style>
