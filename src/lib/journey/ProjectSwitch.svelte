<script lang="ts">
  // Ir de um projeto a outro sem voltar à lista, na ordem da pessoa.
  import type { BoardProject } from '$services/projectBoard';
  import ContextMenu from '$lib/ui/ContextMenu.svelte';
  let { id, active }: { id: number | null; active: BoardProject[] } = $props();
  const at = $derived(active.findIndex((row) => row.id === id));
  const before = $derived(at > 0 ? active[at - 1] : null);
  const after = $derived(
    at >= 0 && at < active.length - 1 ? active[at + 1] : null,
  );
</script>

<nav class="project-switch" aria-label="Projetos">
  <a class="back" href="/projetos"><span aria-hidden="true">‹</span> Projetos</a
  >
  {#if active.length > (at < 0 ? 0 : 1)}<div class="steps">
      {#if before}<a
          class="step"
          href={`/projetos/${before.id}`}
          aria-label={`Projeto anterior: ${before.project.name}`}
          title={before.project.name}>←</a
        >{/if}<ContextMenu
        wide
        label={at < 0
          ? 'Ir para outro projeto'
          : `Projeto ${at + 1} de ${active.length}: ir para outro`}
        text={at < 0 ? 'Ir para ▾' : `${at + 1} de ${active.length} ▾`}
        >{#each active as row (row.id)}<a
            href={`/projetos/${row.id}`}
            aria-current={row.id === id ? 'page' : undefined}
            >{row.position}. {row.project.name}</a
          >{/each}</ContextMenu
      >{#if after}<a
          class="step"
          href={`/projetos/${after.id}`}
          aria-label={`Próximo projeto: ${after.project.name}`}
          title={after.project.name}>→</a
        >{/if}
    </div>{/if}
</nav>

<style>
  .project-switch {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    align-items: center;
  }
  .back {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 32px;
    font-size: 0.8125rem;
    color: var(--lmu-link, #d6e2db);
  }
  .steps {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  .step {
    display: inline-grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 6px;
    color: #d6e2db;
    font-size: 1.125rem;
    text-decoration: none;
  }
  @media (max-width: 760px), (pointer: coarse) {
    .back,
    .step {
      min-height: 44px;
      min-width: 44px;
    }
  }
  .step:hover {
    background: var(--lmu-raised);
    color: var(--lmu-action);
  }
  a[aria-current] {
    border-color: var(--lmu-action);
  }
</style>
