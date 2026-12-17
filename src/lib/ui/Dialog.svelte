<script lang="ts">
  import type { Snippet } from 'svelte';
  import Button from './Button.svelte';
  const uid = $props.id();
  let {
    open = $bindable(false),
    title,
    description = '',
    children,
    dismissible = true,
    wide = false,
    portal = false,
    scenePanel = false,
    side = false,
    sheet = false,
    onrequestclose,
  }: {
    open?: boolean;
    title: string;
    description?: string;
    children: Snippet;
    dismissible?: boolean;
    wide?: boolean;
    portal?: boolean;
    scenePanel?: boolean;
    /** Panel docked to the right edge (full width on narrow screens). */
    side?: boolean;
    /** No celular, folha que sobe da borda de baixo. */
    sheet?: boolean;
    /** Esc and ✕ ask the owner instead of closing (e.g. to protect a draft). */
    onrequestclose?: () => void;
  } = $props();
  let element: HTMLDialogElement;
  function portalToBody(node: HTMLDialogElement) {
    if (!portal) return;
    document.body.appendChild(node);
    return { destroy: () => node.remove() };
  }
  function containFocus(event: KeyboardEvent) {
    if (event.key === 'Escape' && onrequestclose) {
      // Prevented here, the browser never turns repeated Esc into a forced close.
      event.preventDefault();
      event.stopPropagation();
      if (dismissible) onrequestclose();
      return;
    }
    if (event.key !== 'Tab') return;
    const controls = [
      ...element.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]',
      ),
    ].filter((node) => node.getClientRects().length);
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }
  $effect(() => {
    if (!element) return;
    if (!open) {
      if (element.open) element.close();
      return;
    }
    const previous = document.activeElement;
    const oldOverflow = document.body.style.overflow;
    element.showModal();
    document.body.style.overflow = 'hidden';
    (
      element.querySelector('[data-initial-focus]') as HTMLElement | null
    )?.focus({ preventScroll: true });
    return () => {
      if (element.open) element.close();
      document.body.style.overflow = oldOverflow;
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true });
    };
  });
</script>

<dialog
  use:portalToBody
  onkeydown={containFocus}
  bind:this={element}
  class="lmu-dialog"
  class:wide
  class:scene-panel={scenePanel}
  class:side
  class:sheet
  aria-labelledby={`${uid}-title`}
  aria-describedby={description ? `${uid}-description` : undefined}
  oncancel={(event) => {
    if (!dismissible) event.preventDefault();
    else if (onrequestclose) {
      event.preventDefault();
      onrequestclose();
    } else open = false;
  }}
  onclose={() => {
    open = false;
  }}
>
  <header>
    <h2 id={`${uid}-title`}>{title}</h2>
    <Button
      variant="quiet"
      disabled={!dismissible}
      aria-label="Fechar diálogo"
      onclick={() => {
        if (onrequestclose) onrequestclose();
        else open = false;
      }}>✕</Button
    >
  </header>
  {#if description}<p id={`${uid}-description`} class="lmu-muted">
      {description}
    </p>{/if}
  {@render children()}
</dialog>

<style>
  .wide {
    width: min(840px, calc(100% - 24px));
  }
  .lmu-dialog.side {
    margin: 0 0 0 auto;
    width: min(440px, 100%);
    height: 100dvh;
    max-height: 100dvh;
    border-radius: 0;
    overflow-y: auto;
  }
  @media (max-width: 760px) {
    .lmu-dialog.sheet {
      width: 100%;
      max-width: 100%;
      margin: auto 0 0;
      padding: 12px 14px calc(16px + env(safe-area-inset-bottom));
      border-width: 1px 0 0;
      border-radius: 16px 16px 0 0;
    }
  }
  .scene-panel.wide {
    width: min(1000px, 94vw);
    max-width: 1000px;
    max-height: 90dvh;
  }
</style>
