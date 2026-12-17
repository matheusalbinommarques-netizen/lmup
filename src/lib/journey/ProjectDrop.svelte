<script lang="ts">
  // Deixar de lado: sair de um projeto sem fingir que ele terminou.
  import type { HeroProject } from '$services/db';
  import type { JourneySnapshot } from '$services/journeyQuery';
  import { dropProject } from '$services/projectCycle';
  import {
    closureLinks,
    finiteActivities,
    isActivityDone,
  } from '$services/projectRules';
  import { gameLayer } from '$services/gameLayer';
  import Button from '$lib/ui/Button.svelte';
  import Dialog from '$lib/ui/Dialog.svelte';
  import { guardUpdates, warnUnsaved } from './guardUpdates';
  import { newPlanId } from './planUndo';
  let {
    project = $bindable(),
    data,
    ondone,
  }: {
    /** O projeto; definido abre, indefinido fecha. */
    project?: HeroProject;
    data: JourneySnapshot;
    ondone: (text: string) => void;
  } = $props();
  let open = $state(false),
    reason = $state(''),
    close = $state<string[]>([]),
    error = $state(''),
    busy = $state(false),
    requestId = '';
  guardUpdates(() => open || busy);
  warnUnsaved(() => open && !busy && !!reason.trim());
  $effect(() => {
    if (!project) return;
    reason = error = '';
    close = [];
    requestId = newPlanId();
    open = true;
  });
  $effect(() => {
    if (!open) project = undefined;
  });
  const tasks = $derived(
    data.tasks.filter((task) => task.projectId === project?.id),
  );
  const pending = $derived(
    finiteActivities(tasks).filter((task) => !isActivityDone(task)).length,
  );
  const links = $derived(closureLinks(tasks, data.routines));
  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (!project?.id || busy) return;
    busy = true;
    error = '';
    const name = project.name;
    try {
      await dropProject(project.id, { requestId, reason, close: [...close] });
      open = false;
      ondone(`“${name}” foi deixado de lado. Ele está em Encerrados.`);
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível concluir.';
    } finally {
      busy = false;
    }
  }
</script>

<Dialog
  bind:open
  dismissible={!busy}
  title={`Deixar “${project?.name ?? ''}” de lado?`}
  description="Para o projeto que não vai continuar. Ele sai dos ativos sem contar como concluído."
  ><form class="drop" onsubmit={save}>
    <p>
      {pending === 0
        ? 'Não há atividade por fazer.'
        : pending === 1
          ? '1 atividade por fazer será arquivada. Ela volta se você retomar o projeto.'
          : `${pending} atividades por fazer serão arquivadas. Elas voltam se você retomar o projeto.`}
      O que você já fez fica como está{$gameLayer === 'desligada'
        ? ''
        : ', e não há bônus de projeto'}.
    </p>
    {#if links.length}<fieldset>
        <legend>Rotinas e repetições continuam</legend>
        <p>
          Marque o que deve parar junto. Isso não volta sozinho ao retomar o
          projeto.
        </p>
        {#each links as link (link.key)}<label class="check"
            ><input
              type="checkbox"
              bind:group={close}
              value={link.key}
            />{link.title}</label
          >{/each}
      </fieldset>{/if}
    <label class="journey-label"
      >Por que parou? (opcional)<textarea
        bind:value={reason}
        rows="3"
        maxlength="2000"
        placeholder="Ex.: mudei de prioridade"
      ></textarea></label
    >
    {#if error}<p role="alert" class="journey-error">{error}</p>{/if}
    <footer>
      <Button variant="quiet" disabled={busy} onclick={() => (open = false)}
        >Cancelar</Button
      ><Button type="submit" loading={busy}>Deixar de lado</Button>
    </footer>
  </form></Dialog
>

<style>
  .drop {
    display: grid;
    gap: 16px;
  }
  p {
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.5;
    color: #c9d3cc;
  }
  fieldset {
    display: grid;
    gap: 2px;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }
  legend {
    padding: 0 0 4px;
    font-weight: 600;
  }
  .check {
    display: flex;
    gap: 10px;
    align-items: center;
    min-height: 44px;
    cursor: pointer;
  }
  .check input {
    flex: none;
    width: 18px;
    height: 18px;
    margin: 0;
    accent-color: var(--lmu-action);
  }
</style>
