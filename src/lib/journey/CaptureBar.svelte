<script lang="ts">
  // Adicionar missão de qualquer tela (lote 6D-2): campo fixo no topo ou, no
  // celular, a folha do "+". Quem está na tela de um projeto adiciona nele.
  import { page } from '$app/state';
  import { afterNavigate } from '$app/navigation';
  import { liveQuery } from 'dexie';
  import { db, type HeroProject } from '$services/db';
  import { comfort } from '$services/comfortService';
  import { journeyQuery, type JourneySnapshot } from '$services/journeyQuery';
  import { isOpenProject } from '$services/projectRules';
  import Dialog from '$lib/ui/Dialog.svelte';
  import CaptureField from './CaptureField.svelte';
  import QuickCreate from './QuickCreate.svelte';
  let { sheet = $bindable(false) }: { sheet?: boolean } = $props();
  const PLACEHOLDER = 'Adicionar missão: “Pagar a luz amanhã 15min”';
  let bar = $state<CaptureField>(),
    form = $state<CaptureField>();
  let project = $state.raw<HeroProject | null>(null);
  const projectId = $derived(
    Number(/^\/projetos\/(\d+)\/?$/.exec(page.url.pathname)?.[1] ?? 0),
  );
  // Projeto concluído, pausado para sempre ou arquivado não recebe missão
  // sem a pessoa pedir: adicionar reabriria o projeto.
  $effect(() => {
    project = null;
    const id = projectId;
    if (!id) return;
    const sub = liveQuery(() => db.projects.get(id)).subscribe({
      next: (row) => (project = row && isOpenProject(row) ? row : null),
      error: () => (project = null),
    });
    return () => sub.unsubscribe();
  });
  const within = $derived(
    project
      ? { id: project.id!, name: project.name, areaId: project.areaId }
      : null,
  );
  afterNavigate(() => {
    bar?.settle();
    form?.settle();
    sheet = false;
  });
  $effect(() => {
    if (sheet) form?.focus();
  });

  // Formulário completo, com o que já foi escrito; lê os dados só ao abrir.
  let details = $state(false),
    draft = $state(''),
    snapshot = $state.raw<JourneySnapshot>();
  let wanted = $state(false);
  function openDetails(title: string) {
    draft = title;
    sheet = false;
    wanted = true;
  }
  $effect(() => {
    if (!wanted) return;
    const sub = journeyQuery().subscribe({
      next: (value) => {
        snapshot = value;
        if (wanted) details = true;
      },
      error: () => (wanted = false),
    });
    return () => sub.unsubscribe();
  });
  $effect(() => {
    // Fechou depois de aberto: para de ler.
    if (wasOpen && !details) wanted = false;
    wasOpen = details;
  });
  let wasOpen = false;

  function shortcut(event: KeyboardEvent) {
    if (
      event.key.toLowerCase() !== 'n' ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.defaultPrevented ||
      event.repeat ||
      $comfort.noShortcut
    )
      return;
    const from = event.target as HTMLElement | null;
    if (
      from?.closest?.('input, textarea, select, [contenteditable="true"]') ||
      document.querySelector('dialog[open], :popover-open')
    )
      return;
    event.preventDefault();
    if (window.matchMedia('(max-width: 760px)').matches) sheet = true;
    else bar?.focus();
  }
</script>

<svelte:window onkeydown={shortcut} />
<section class="journey-capture" aria-label="Adicionar missão">
  <CaptureField
    bind:this={bar}
    bar
    fallback="today"
    label="Adicionar missão"
    placeholder={PLACEHOLDER}
    project={within}
    ondetails={openDetails}
  />
</section>
<Dialog bind:open={sheet} title="Adicionar missão" sheet>
  {#if sheet}<CaptureField
      bind:this={form}
      bar
      fallback="today"
      label="O que precisa ser feito"
      placeholder="Pagar a luz amanhã 15min"
      project={within}
    />
    <button class="more" type="button" onclick={() => openDetails('')}
      >Abrir com mais detalhes</button
    >{/if}
</Dialog>
{#if snapshot}<QuickCreate
    bind:open={details}
    {snapshot}
    starter={draft
      ? { key: 'captura', label: '', title: draft, steps: [] }
      : undefined}
    defaultProjectId={within?.id}
    defaultAreaId={within?.areaId ?? undefined}
  />{/if}

<style>
  .more {
    justify-self: start;
    min-height: 44px;
    margin-top: 6px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--lmu-text);
    font: 600 0.875rem var(--lmu-font);
    text-decoration: underline;
    text-underline-offset: 4px;
    cursor: pointer;
  }
</style>
