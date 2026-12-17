<script lang="ts">
  import { countLabel } from '$lib/plural';
  import { gameLayer } from '$services/gameLayer';
  import type { Task } from '$services/db';
  import {
    previewTaskRemoval,
    removeTask,
    type RemovalPreview,
    type RemovalMode,
  } from '$services/taskRemoval';
  import Dialog from '$lib/ui/Dialog.svelte';
  import Button from '$lib/ui/Button.svelte';
  import { guardUpdates } from './guardUpdates';
  let {
    open = $bindable(false),
    task,
    onremoved,
    mode = 'delete',
  }: {
    open?: boolean;
    mode?: RemovalMode;
    task?: Task;
    onremoved?: (mode: RemovalMode) => void;
  } = $props();
  let preview = $state<RemovalPreview>(),
    busy = $state(false),
    error = $state('');
  let requestId = '';
  guardUpdates(() => open || busy);
  $effect(() => {
    if (!open || !task?.id) return;
    const id = task.id;
    let live = true;
    preview = undefined;
    error = '';
    busy = true;
    requestId = `task-remove:${crypto.randomUUID()}`;
    void previewTaskRemoval(id)
      .then((value) => {
        if (live) preview = value;
      })
      .catch((cause) => {
        if (live)
          error =
            cause instanceof Error
              ? cause.message
              : 'Não foi possível conferir a missão.';
      })
      .finally(() => {
        if (live) busy = false;
      });
    return () => {
      live = false;
    };
  });
  async function confirm() {
    if (!preview || busy) return;
    busy = true;
    error = '';
    try {
      const result = await removeTask(
        preview.taskId,
        preview.token,
        requestId,
        mode,
      );
      open = false;
      onremoved?.(result);
    } catch (cause) {
      error =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível remover a missão.';
    } finally {
      busy = false;
    }
  }
</script>

<Dialog
  bind:open
  title={mode === 'delete' ? 'Excluir missão' : 'Arquivar missão'}
  dismissible={!busy}
>
  {#if error}<p role="alert">{error}</p>{/if}
  {#if !preview && busy}<p role="status">
      Conferindo histórico e vínculos…
    </p>{/if}
  {#if preview}
    <div class="removal">
      <h3>{preview.title}</h3>
      {#if mode === 'delete'}
        {#if !preview.canDelete}<p role="alert">
            Missões de história não podem ser excluídas definitivamente.
          </p>{:else}
          <p>
            A missão, os passos, as notas e o progresso dela serão apagados{preview.occurrences
              ? `, junto com ${countLabel(preview.occurrences, 'dia planejado', 'dias planejados')}`
              : ''}. <strong>Não dá para desfazer.</strong>
          </p>
          <p>
            {$gameLayer === 'desligada'
              ? 'Os totais continuam certos: as conclusões ficam contadas, sem o nome da missão.'
              : 'XP, ouro, comida e níveis não mudam: as conclusões ficam contadas, sem o nome da missão.'}
          </p>
          <details>
            <summary>O que mais acontece</summary>
            <ul>
              <li>
                Ela sai das rotinas e sessões; as outras atividades continuam.
              </li>
              <li>
                {countLabel(
                  preview.receipts,
                  'registro de conclusão fica',
                  'registros de conclusão ficam',
                )} sem título, notas ou vínculo.
              </li>
              <li>As cópias locais de recuperação são limpas.</li>
              <li>
                Importar um backup antigo nesta instalação não traz a missão de
                volta.
              </li>
              <li>O app não apaga arquivos que você já exportou.</li>
            </ul>
          </details>{/if}
      {:else}
        <p>
          Esta missão será arquivada e sairá das atividades ativas. Seu
          histórico{$gameLayer === 'desligada'
            ? ' e as notas serão preservados'
            : ', notas, XP e recompensas serão preservados'}. Dá para restaurar
          depois em Missões (menu ⋯ › Arquivadas).
        </p>
        <ul>
          {#each preview.reasons as reason (reason)}<li>{reason}</li>{/each}
        </ul>
        {#if preview.routines || preview.sessions}<p>
            Ela sairá das sequências ativas de rotinas e sessões. Registros
            anteriores continuam guardados. Uma rotina que ficar vazia será
            pausada.
          </p>{/if}
        {#if preview.project}<p>
            O vínculo com o projeto permanece no histórico. Arquivar não conclui
            o projeto nem concede ou estorna bônus.
          </p>{/if}
        <p>Você poderá consultar a missão em Arquivadas.</p>
      {/if}
      <p class="lmu-hint">
        Tirar de hoje ou de uma sessão é outra ação e não apaga a missão.
      </p>
    </div>
    <div class="journey-actions">
      <Button
        variant={mode === 'delete' ? 'danger' : 'secondary'}
        disabled={busy || !!error || (mode === 'delete' && !preview.canDelete)}
        onclick={confirm}
        >{mode === 'delete'
          ? 'Excluir definitivamente'
          : 'Arquivar missão'}</Button
      ><Button
        variant="quiet"
        data-initial-focus
        disabled={busy}
        onclick={() => (open = false)}>Cancelar</Button
      >
    </div>
  {:else if !busy}<Button variant="quiet" onclick={() => (open = false)}
      >Fechar</Button
    >{/if}
</Dialog>

<style>
  .removal {
    display: grid;
    gap: 12px;
    margin-bottom: 16px;
  }
  .removal > :global(*) {
    margin: 0;
  }
  .removal ul {
    display: grid;
    gap: 6px;
    padding-left: 20px;
    list-style: disc;
  }
</style>
