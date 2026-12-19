<script lang="ts">
  // Cabeçalho baixo das listas (lote 6D-3): título, uma linha de resumo e as
  // ações ao lado. A pintura fica só no canto, para a lista começar no alto.
  import type { Snippet } from 'svelte';
  import { paintings } from '$lib/content/visualAssets';
  let {
    title,
    sub,
    actions,
    back,
  }: {
    title: string;
    sub?: Snippet;
    actions?: Snippet;
    /** Tela de onde esta sai, quando não há destino na navegação. */
    back?: { href: string; label: string };
  } = $props();
</script>

<header class="list-heading" style:--heading-art={`url("${paintings.vedria}")`}>
  <div class="copy">
    {#if back}<a class="back" href={back.href}
        ><span aria-hidden="true">‹</span> {back.label}</a
      >{/if}
    <h1 tabindex="-1">{title}</h1>
    {#if sub}<p>{@render sub()}</p>{/if}
  </div>
  {#if actions}<div class="actions">{@render actions()}</div>{/if}
</header>

<style>
  .list-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 14px;
    min-height: 56px;
    margin: 0 0 10px;
    padding: 6px 10px 8px 0;
    border-bottom: 1px solid;
    border-image: linear-gradient(90deg, #b08b46, #6d5a33 45%, #3b504766) 1;
    background:
      linear-gradient(
        90deg,
        var(--lmu-bg, #071114) 0 30%,
        #071114d0 60%,
        #07111499
      ),
      var(--heading-art) right 40% / cover;
  }
  .copy {
    flex: 1 1 16rem;
    min-width: 0;
  }
  h1 {
    margin: 0;
    font: 600 2rem/1.1 var(--lmu-display, Georgia, serif);
    color: var(--lmu-heading, #fff1d6);
  }
  h1:focus-visible {
    outline: 2px solid var(--lmu-focus, #b8e5dc);
    outline-offset: 2px;
  }
  p {
    margin: 2px 0 0;
    font-size: 0.875rem;
    line-height: 1.45;
    color: #cdd8ca;
  }
  /* Cada parte do resumo quebra inteira; o ponto fica entre elas. */
  p > :global(span:not(:first-child))::before {
    content: '· ';
    color: var(--lmu-muted, #a6b9a6);
    font-weight: 400;
  }
  p > :global(span:not(:last-child)) {
    margin-right: 0.35em;
  }
  .back {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 28px;
    font-size: 0.8125rem;
    color: var(--lmu-link, #d6e2db);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
    margin-left: auto;
  }
  .actions :global(.context-trigger.with-label) {
    flex-shrink: 1;
    max-width: 100%;
    min-height: 36px;
    padding: 0.35rem 0.8rem;
    border-color: var(--lmu-border);
    color: var(--lmu-text);
    font: 600 0.95rem/1.2 var(--lmu-font);
  }
  .actions :global(.lmu-button--secondary),
  .actions :global(.context-trigger) {
    background: #071114e6;
  }
  @media (max-width: 760px) {
    .list-heading {
      min-height: 0;
      padding: 4px 0 8px;
      background: none;
    }
    .copy {
      flex-basis: 9rem;
    }
    h1 {
      font-size: 1.625rem;
    }
    .back {
      min-height: 44px;
    }
    .actions {
      margin-left: 0;
    }
    .actions :global(.lmu-button),
    .actions :global(.context-trigger),
    .actions :global(.context-trigger.with-label) {
      min-height: 44px;
    }
  }
</style>
