<script lang="ts">
  // "Planejar" no celular (lote 6D-2): as quatro listas, os objetivos ativos
  // e os projetos que pedem atenção, sem encher a barra de baixo. Só lê os
  // dados enquanto está aberta.
  import { page } from '$app/state';
  import { journeyQuery, type JourneySnapshot } from '$services/journeyQuery';
  import { isOpenProject } from '$services/projectRules';
  import { dateKey } from '$services/rewardService';
  import { objectives } from '$lib/objectives/store';
  import ApprovedIcon from '$lib/ui/ApprovedIcon.svelte';
  import Dialog from '$lib/ui/Dialog.svelte';
  import ProjectAttention from './ProjectAttention.svelte';
  import { hasPendingWork } from './pendingMission';
  import { activeDestination, planDestinations } from './navigation';
  let { open = $bindable(false) }: { open?: boolean } = $props();
  let data = $state.raw<JourneySnapshot>();
  $effect(() => {
    if (!open) return;
    const sub = journeyQuery().subscribe({
      next: (value) => (data = value),
      // Sem os números, os destinos continuam abrindo.
      error: () => (data = undefined),
    });
    return () => sub.unsubscribe();
  });
  const current = $derived(activeDestination(page.url));
  const active = $derived(
    $objectives.filter((objective) => objective.status === 'ativo'),
  );
  const counts = $derived<Record<string, number | undefined>>({
    '/missoes': data?.tasks.filter(
      (task) =>
        !task.archived && hasPendingWork(task, data!.plannedToday, dateKey()),
    ).length,
    '/missoes?view=routines': data?.routines.filter(
      (routine) => routine.status === 'active',
    ).length,
    '/projetos': data?.projects.filter(isOpenProject).length,
    '/evolucao?view=objetivos': active.length,
  });
</script>

<Dialog bind:open title="Planejar" sheet>
  <nav class="hub" aria-label="Planejar">
    {#each planDestinations as item (item.href)}<a
        href={item.href}
        aria-current={current === item.href ? 'page' : undefined}
        onclick={() => (open = false)}
        ><ApprovedIcon name={item.icon} size={30} /><span>{item.label}</span
        >{#if counts[item.href] !== undefined}<small>{counts[item.href]}</small
          >{/if}</a
      >{/each}
  </nav>
  {#if active.length}<section aria-labelledby="plan-objectives">
      <h3 id="plan-objectives">Ir direto a um objetivo</h3>
      <ul>
        {#each active as objective (objective.id)}<li>
            <a
              href={`/evolucao?objetivo=${objective.id}`}
              onclick={() => (open = false)}>{objective.name}</a
            >
          </li>{/each}
      </ul>
    </section>{/if}
  {#if open && data}<ProjectAttention {data} today={dateKey()} compact />{/if}
</Dialog>

<style>
  .hub {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 5rem), 1fr));
    gap: 8px;
  }
  .hub a {
    display: grid;
    justify-items: center;
    align-content: start;
    gap: 2px;
    min-width: 0;
    padding: 10px 4px;
    border: 1px solid var(--lmu-line);
    border-radius: 9px;
    background: var(--lmu-bg);
    color: var(--lmu-text);
    font-size: 0.8125rem;
    font-weight: 600;
    text-align: center;
    text-decoration: none;
    overflow-wrap: anywhere;
  }
  .hub a[aria-current] {
    border-color: #b08b46;
    background: #2a2416;
  }
  .hub small {
    color: var(--lmu-muted);
    font-size: 0.8125rem;
    font-weight: 400;
  }
  section {
    margin: 16px 0 10px;
  }
  h3 {
    margin: 0 0 2px;
    color: #d8c49a;
    font: 600 0.875rem var(--lmu-font);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li a {
    display: flex;
    align-items: center;
    min-height: 44px;
    border-bottom: 1px solid var(--lmu-line);
    color: var(--lmu-text);
    font-weight: 600;
    text-decoration: none;
    overflow-wrap: anywhere;
  }
  li a:hover {
    color: var(--lmu-action);
  }
</style>
