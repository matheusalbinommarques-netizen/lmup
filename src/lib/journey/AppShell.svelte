<script lang="ts">
  import { page } from '$app/state';
  import { identity } from '$lib/content/experience';
  import type { Snippet } from 'svelte';
  import {
    FOLDER_BACKUP_EVENT,
    folderBackupFailed,
    runAutomaticFolderBackup,
  } from '$services/folderBackup';
  import ApprovedIcon from '$lib/ui/ApprovedIcon.svelte';
  import '$lib/rpg-theme.css';
  import './visual.css';
  import { comfort } from '$services/comfortService';
  import CaptureBar from './CaptureBar.svelte';
  import PlanSheet from './PlanSheet.svelte';
  import { gameLayer } from '$services/gameLayer';
  import {
    activeDestination,
    barDestinations,
    captureHidden,
    destinationGroups,
    evolutionTab,
    evolutionTabs,
    JOURNEY,
    journeyTab,
    journeyTabs,
    planDestinations,
    SETTINGS,
    type Destination,
  } from './navigation';
  let {
    ready = true,
    children,
  }: {
    /** Antes de os dados abrirem não há onde guardar uma missão. */
    ready?: boolean;
    children: Snippet;
  } = $props();
  // Só iniciar a cópia depois de abrir e validar a jornada.
  let folderFailed = $state(false);
  $effect(() => {
    if (!ready) return;
    const refresh = () => (folderFailed = folderBackupFailed());
    refresh();
    window.addEventListener(FOLDER_BACKUP_EVENT, refresh);
    window.addEventListener('storage', refresh);
    void runAutomaticFolderBackup();
    const timer = setInterval(
      () => void runAutomaticFolderBackup(),
      5 * 60_000,
    );
    const hidden = () => {
      if (document.visibilityState === 'hidden')
        void runAutomaticFolderBackup();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener(FOLDER_BACKUP_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  });
  const groups = $derived(destinationGroups($gameLayer));
  let planning = $state(false),
    adding = $state(false);
  const path = $derived(page.url.pathname);
  const current = $derived(activeDestination(page.url));
  const inPlan = $derived(
    planDestinations.some((item) => item.href === current),
  );
  const capture = $derived(ready && !captureHidden(path));
  const tab = $derived(journeyTab(path));
  const growth = $derived(evolutionTab(page.url));
  // Camada Desligada (PRD-006): as telas do jogo não abrem nem por endereço
  // direto. Nada é apagado; ligar a camada traz tudo de volta.
  const gameOff = $derived(
    $gameLayer === 'desligada' && (!!tab || path === '/cla'),
  );
</script>

{#snippet link(item: Destination, size: number)}<a
    href={item.href}
    aria-current={current === item.href ? 'page' : undefined}
    ><ApprovedIcon name={item.icon} {size} /><span class="journey-nav-label"
      >{item.label}</span
    ></a
  >{/snippet}

<svelte:head
  >{#if gameOff}<title>Camada de jogo desligada · Level Me Up</title
    >{/if}</svelte:head
>

<div
  class="lmu-design journey-shell rpg-theme visual-shell"
  class:journey-adventure={page.url.pathname === '/mundo/campanha'}
  class:journey-home={page.url.pathname === '/'}
  class:journey-game={!!tab}
  class:journey-focus={page.url.pathname.startsWith('/executar/')}
  class:journey-camp={['/acampamento', '/aposentos'].includes(
    page.url.pathname,
  )}
>
  <a class="lmu-skip" href="#journey-main">Pular para o conteúdo</a>
  <aside class="journey-sidebar" aria-label="Navegação lateral">
    <a href="/" class="journey-brand journey-brand-logo"
      ><img
        src="/art/brand/monograma-64.webp"
        srcset="/art/brand/monograma-64.webp 1x, /art/brand/monograma-128.webp 2x"
        width="44"
        height="44"
        alt=""
      /><span>{identity.name}</span></a
    >
    {#if capture}<button
        type="button"
        class="journey-sidebar-add"
        aria-keyshortcuts={$comfort.noShortcut ? undefined : 'N'}
        aria-haspopup="dialog"
        onclick={() => (adding = true)}
        ><span class="journey-add-mark" aria-hidden="true">+</span><span
          class="journey-nav-label">Adicionar missão</span
        >{#if !$comfort.noShortcut}<kbd aria-hidden="true">N</kbd>{/if}</button
      >{/if}
    <nav aria-label="Navegação principal">
      {#each groups as group (group.label)}<div
          class="journey-nav-group"
          role="group"
          aria-labelledby={`nav-${group.label}`}
        >
          <p class="journey-nav-title" id={`nav-${group.label}`}>
            {group.label}
          </p>
          {#each group.links as item (item.href)}{@render link(item, 24)}{/each}
        </div>{/each}
    </nav>
    <div class="journey-sidebar-bottom">
      {#if $gameLayer === 'discreta'}{@render link(JOURNEY, 24)}{/if}
      {@render link(SETTINGS, 24)}
    </div>
  </aside>
  <div class="journey-content">
    <header class="journey-mobile-header">
      {#if inPlan}<nav class="journey-plan-strip" aria-label="Planejar">
          {#each planDestinations as item (item.href)}<a
              href={item.href}
              aria-current={current === item.href ? 'page' : undefined}
              >{item.label}</a
            >{/each}
        </nav>{:else}<a href="/" class="journey-brand"
          ><img
            src="/art/brand/monograma-64.webp"
            srcset="/art/brand/monograma-64.webp 1x, /art/brand/monograma-128.webp 2x"
            width="30"
            height="32"
            alt=""
          />{identity.name}</a
        >{/if}<span class="journey-mobile-tools"
        >{#if $gameLayer !== 'desligada'}<a
            href={JOURNEY.href}
            class="journey-mobile-settings"
            aria-label={JOURNEY.label}
            aria-current={current === JOURNEY.href ? 'page' : undefined}
            ><ApprovedIcon name={JOURNEY.icon} size={26} /></a
          >{/if}<a
          href={SETTINGS.href}
          class="journey-mobile-settings"
          aria-label={SETTINGS.label}
          aria-current={current === SETTINGS.href ? 'page' : undefined}
          ><ApprovedIcon name={SETTINGS.icon} size={26} /></a
        ></span
      >
    </header>
    {#if capture}<CaptureBar bind:sheet={adding} />{/if}
    <main id="journey-main" tabindex="-1">
      {#if ready && folderFailed && path !== '/config'}
        <p class="journey-banner" role="status">
          Falha na cópia automática.
          <a href="/config#backup">Conferir dados e cópias</a>
        </p>
      {/if}
      {#if gameOff}<section class="journey-game-off rpg-frame">
          <h1>A camada de jogo está desligada</h1>
          <p>
            Esta tela é do jogo e fica escondida na camada Desligada. Nada foi
            apagado: o que é do jogo continua guardado e volta se você mudar a
            camada.
          </p>
          <p class="journey-game-off-actions">
            <a class="lmu-button lmu-button--primary lmu-button--m" href="/"
              >Voltar ao Hoje</a
            ><a class="journey-link" href="/config"
              >Mudar a camada em Configurações</a
            >
          </p>
        </section>{:else}
        {#if tab}<nav class="journey-tabs" aria-label="Jornada">
            {#each journeyTabs as item (item.href)}<a
                href={item.href}
                aria-current={tab === item.href ? 'page' : undefined}
                >{item.label}</a
              >{/each}
          </nav>{:else if growth}<nav
            class="journey-tabs evolution-tabs"
            aria-label="Evolução"
          >
            {#each evolutionTabs as item (item.href)}<a
                href={item.href}
                aria-current={growth === item.href ? 'page' : undefined}
                >{item.label}</a
              >{/each}
          </nav>{/if}
        {#if path === '/cla'}<p class="journey-banner">
            Esta tela demonstra uma ideia de Clã. Os participantes e dados são
            exemplos; não há conexão social ativa.
          </p>{/if}{@render children()}{/if}
    </main>
  </div>
  <nav class="journey-bottom-nav" aria-label="Navegação móvel">
    {#each barDestinations.before as item (item.href)}{@render link(
        item,
        24,
      )}{/each}
    <button
      type="button"
      class="journey-add"
      aria-label="Adicionar missão"
      aria-haspopup="dialog"
      disabled={!capture}
      onclick={() => (adding = true)}><span aria-hidden="true">+</span></button
    >
    <button
      type="button"
      class="journey-plan"
      aria-haspopup="dialog"
      aria-expanded={planning}
      aria-current={inPlan ? 'true' : undefined}
      onclick={() => (planning = true)}
      ><ApprovedIcon name="projetos_navegacao" size={24} /><span>Planejar</span
      ></button
    >
    {#each barDestinations.after as item (item.href)}{@render link(
        item,
        24,
      )}{/each}
  </nav>
  <PlanSheet bind:open={planning} />
</div>
