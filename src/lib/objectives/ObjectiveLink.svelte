<script lang="ts">
  // O caminho de volta: projeto, rotina e missão mostram a que objetivo servem, com
  // link, e podem ser vinculados dali. Um item serve a um objetivo por vez;
  // escolher outro troca o vínculo.
  import { objectives, linkTarget, storeError } from './store';
  import { unlinkObjective } from '$services/objectiveService';
  import { tick } from 'svelte';
  const uid = $props.id();
  let {
    kind,
    target,
    inherited = '',
    compact = false,
  }: {
    kind: 'project' | 'routine' | 'task';
    target: number | string;
    /** Missão de projeto ou rotina: de onde vem o vínculo (só leitura). */
    inherited?: string;
    /** Numa célula de lista: sem rótulo, e desvincular fica na escolha. */
    compact?: boolean;
  } = $props();
  let choosing = $state(false),
    chosen = $state(''),
    busy = $state(false),
    error = $state('');
  const serves = $derived(
    $objectives.find((o) =>
      kind === 'project'
        ? o.projectIds.includes(target as number)
        : kind === 'routine'
          ? o.routineIds.includes(target as string)
          : o.taskIds.includes(target as number),
    ),
  );
  const candidates = $derived(
    $objectives.filter(
      (o) => ['ativo', 'pausado'].includes(o.status) && o.id !== serves?.id,
    ),
  );
  // O botão e a escolha ocupam o mesmo lugar: quem usa o teclado acompanha.
  async function choose(open: boolean) {
    choosing = open;
    await tick();
    document
      .getElementById(open ? `${uid}-objective` : `${uid}-choose`)
      ?.focus();
  }
  async function link() {
    if (!chosen || busy) return;
    busy = true;
    const ok = await linkTarget(chosen, kind, target);
    error = ok ? '' : $storeError;
    busy = false;
    if (ok) {
      chosen = '';
      await choose(false);
    }
  }
  async function unlink() {
    if (busy) return;
    busy = true;
    try {
      await unlinkObjective(kind, target);
      error = '';
      await choose(false);
    } catch (cause) {
      error =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível desvincular. Nada foi alterado.';
    } finally {
      busy = false;
    }
  }
</script>

{#if !inherited || serves}<div
    class="objective-link"
    class:compact
    class:choosing
  >
    {#if !compact}<span class="objective-link-label">Serve a</span>{/if}
    {#if serves}<a href={`/evolucao?objetivo=${serves.id}`}>{serves.name}</a
      >{:else if !choosing && !(compact && candidates.length)}<span
        class="objective-link-none">nenhum objetivo</span
      >{/if}
    {#if inherited}<span class="objective-link-none">{inherited}</span
      >{:else if choosing}<label class="sr-only" for={`${uid}-objective`}
        >Objetivo</label
      ><select id={`${uid}-objective`} bind:value={chosen}>
        <option value="">Escolha um objetivo…</option>
        {#each candidates as objective (objective.id)}<option
            value={objective.id}>{objective.name}</option
          >{/each}
      </select><button type="button" disabled={!chosen || busy} onclick={link}
        >{serves ? 'Trocar' : 'Vincular'}</button
      >{#if compact && serves}<button
          type="button"
          disabled={busy}
          onclick={unlink}>Desvincular</button
        >{/if}<button type="button" onclick={() => choose(false)}
        >Cancelar</button
      >{:else}{#if candidates.length || (compact && serves)}<button
          type="button"
          id={`${uid}-choose`}
          aria-label={serves ? 'Trocar objetivo' : 'Vincular a um objetivo'}
          onclick={() => choose(true)}
          >{compact
            ? serves
              ? 'Trocar'
              : 'Vincular'
            : serves
              ? 'Trocar objetivo'
              : 'Vincular a um objetivo'}</button
        >{:else if !$objectives.length}<a
          class="objective-link-create"
          href="/evolucao?view=objetivos">Criar objetivo</a
        >{/if}{#if serves && !compact}<button
          type="button"
          disabled={busy}
          onclick={unlink}>Desvincular</button
        >{/if}{/if}
    {#if error}<p class="objective-link-error" role="alert">{error}</p>{/if}
  </div>{/if}

<style>
  .objective-link-error {
    flex-basis: 100%;
    margin: 0;
    color: var(--lmu-danger, #f2a7a7);
  }
  .objective-link {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 8px;
    align-items: center;
    font-size: 0.875rem;
  }
  .objective-link-label {
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--lmu-muted);
  }
  .objective-link a {
    font-weight: 600;
    color: var(--lmu-text);
  }
  .objective-link a:hover {
    color: var(--lmu-action);
  }
  .objective-link-none {
    color: var(--lmu-muted);
  }
  .objective-link button {
    min-height: 32px;
    padding: 2px 10px;
    border: 1px solid var(--lmu-line);
    border-radius: 6px;
    background: none;
    color: var(--lmu-text);
    font: 600 0.8125rem var(--lmu-font);
    cursor: pointer;
  }
  .objective-link button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .objective-link select {
    min-height: 32px;
    max-width: 260px;
    padding: 2px 8px;
    color: var(--lmu-text);
    background: var(--lmu-bg);
    border: 1px solid var(--lmu-border);
    border-radius: 6px;
    font: 0.875rem var(--lmu-font);
  }
  .objective-link .objective-link-create {
    font-weight: 400;
    color: #d6e2db;
  }
  @media (max-width: 760px) {
    .objective-link button,
    .objective-link select {
      min-height: 44px;
    }
  }
  .compact:not(.choosing) {
    flex-wrap: nowrap;
  }
  .compact a {
    min-width: 0;
    font-weight: 400;
    overflow-wrap: anywhere;
  }
  .compact button {
    flex: none;
    border-color: transparent;
    padding-inline: 6px;
    color: #c3cfc2;
    text-decoration: underline;
    text-decoration-color: var(--lmu-control-line, #70868b);
    text-underline-offset: 3px;
  }
  .compact button:hover {
    border-color: var(--lmu-line);
    color: var(--lmu-text);
  }
</style>
