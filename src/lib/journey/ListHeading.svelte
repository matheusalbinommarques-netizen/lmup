<script lang="ts">
  // Cabeçalho baixo das listas (lote 6D-3): título, uma linha de resumo e as
  // ações ao lado. No celular, o título pode ocupar a primeira linha inteira.
  import type { Snippet } from 'svelte';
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

<header class="list-heading">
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
    margin: 0 0 18px;
    padding: 4px 0 14px;
    border-bottom: 1px solid;
    border-image: linear-gradient(
        90deg,
        #d9ad66 0 3.2rem,
        var(--lmu-line) 3.2rem
      )
      1;
  }
  .copy {
    flex: 1 1 16rem;
    min-width: 0;
  }
  h1 {
    width: fit-content;
    max-width: 100%;
    margin: 0;
    font: 650 2.35rem/1.1 var(--lmu-display, Georgia, serif);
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
    color: var(--lmu-muted);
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
      padding: 4px 0 10px;
      margin-bottom: 14px;
    }
    .copy {
      flex-basis: min(100%, 12rem);
    }
    h1 {
      font-size: 1.95rem;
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
