<script lang="ts">
  // Quadro da coluna lateral nas páginas de projeto e de objetivo (lote 6D-4).
  import type { Snippet } from 'svelte';
  let { title, children }: { title: string; children: Snippet } = $props();
  const uid = $props.id();
</script>

<section class="side-panel" aria-labelledby={uid}>
  <h2 id={uid}>{title}</h2>
  {@render children()}
</section>

<style>
  .side-panel {
    display: grid;
    gap: 6px;
    align-content: start;
    min-width: 0;
    padding: 10px 14px 12px;
    border: 1px solid var(--lmu-line);
    border-radius: 8px;
    background: var(--lmu-surface);
    font-size: 0.9375rem;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  h2 {
    margin: 0;
    font: 600 0.9375rem/1.4 var(--lmu-font);
    color: #f1ead6;
  }
  .side-panel > :global(p) {
    margin: 0;
  }
</style>
