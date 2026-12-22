<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '$lib/ui/Button.svelte';
  import {
    chooseBackupFolder,
    copyToFolderNow,
    disableFolderBackup,
    folderBackupStatus,
    reauthorizeBackupFolder,
    FOLDER_BACKUP_EVENT,
    FOLDER_BACKUP_FILE,
    FOLDER_BACKUP_PREVIOUS,
    folderBackupFailed,
    type FolderStatus,
  } from '$services/folderBackup';

  let status = $state<FolderStatus>();
  let busy = $state(false),
    error = $state(''),
    notice = $state('');
  let automaticError = $state(false);
  async function refresh() {
    automaticError = folderBackupFailed();
    status = await folderBackupStatus();
  }
  onMount(() => {
    void refresh();
    const sync = () => void refresh();
    window.addEventListener(FOLDER_BACKUP_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(FOLDER_BACKUP_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  });
  const date = (value: string) =>
    new Date(value).toLocaleString('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    });

  async function run(action: () => Promise<unknown>, done: string) {
    if (busy) return;
    busy = true;
    error = '';
    notice = '';
    try {
      await action();
      notice = done;
    } catch (cause) {
      // Closing the folder picker is a choice, not an error.
      if (
        action === chooseBackupFolder &&
        cause instanceof DOMException &&
        cause.name === 'AbortError'
      )
        return;
      error =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível copiar para a pasta. Seus dados continuam aqui.';
    } finally {
      busy = false;
      await refresh();
    }
  }
</script>

<section
  class="folder-backup settings-row"
  aria-labelledby="folder-backup-title"
>
  <div>
    <h3 id="folder-backup-title">Cópia automática em pasta</h3>
    {#if !status}<p>Verificando…</p>
    {:else if status.state === 'unsupported'}<p>
        Este navegador não permite gravar numa pasta. No Chrome ou no Edge do
        computador, você pode escolher uma pasta para receber a cópia sozinha.
      </p>
    {:else if status.state === 'off'}<p>
        Escolha uma pasta privada. O app grava <code>{FOLDER_BACKUP_FILE}</code>
        e guarda a jornada anterior em <code>{FOLDER_BACKUP_PREVIOUS}</code>
        quando os dados mudam. Quem tiver acesso à pasta poderá ler as cópias.
      </p>
    {:else}<p>
        Pasta: <strong>{status.folder}</strong>{status.lastAt
          ? ` · última cópia em ${date(status.lastAt)}`
          : ''}
      </p>
      {#if status.state === 'needs-permission'}<p
          class="journey-banner"
          role="status"
        >
          O navegador pediu nova autorização para a pasta. Até lá, nenhuma cópia
          automática é gravada.
        </p>{:else}<p>
          Com o app aberto, o intervalo mínimo entre cópias automáticas é de 30
          minutos. A versão anterior fica em <code
            >{FOLDER_BACKUP_PREVIOUS}</code
          > quando a jornada muda.
        </p>{/if}
      {#if automaticError && status.state === 'ready'}
        <p class="journey-error" role="status">
          A cópia automática falhou. Confira a pasta e use Copiar agora. Se
          precisar, use Exportar dados.
        </p>
      {/if}
    {/if}
    {#if error}<p class="journey-error" role="alert">{error}</p>{/if}
    {#if notice}<p class="notice" role="status">{notice}</p>{/if}
  </div>
  {#if status?.state === 'off'}<Button
      size="s"
      variant="secondary"
      loading={busy}
      onclick={() =>
        run(chooseBackupFolder, 'Pasta escolhida e primeira cópia gravada.')}
      >Escolher pasta</Button
    >{:else if status && status.state !== 'unsupported'}<div class="actions">
      {#if status.state === 'needs-permission'}<Button
          size="s"
          variant="secondary"
          loading={busy}
          onclick={() =>
            run(reauthorizeBackupFolder, 'Pasta autorizada e cópia gravada.')}
          >Reautorizar pasta</Button
        >{:else}<Button
          size="s"
          variant="secondary"
          loading={busy}
          onclick={() => run(copyToFolderNow, 'Cópia gravada na pasta.')}
          >Copiar agora</Button
        >{/if}
      <Button
        size="s"
        variant="quiet"
        disabled={busy}
        onclick={() =>
          run(
            disableFolderBackup,
            'Cópia automática desligada. Os arquivos na pasta foram mantidos.',
          )}>Desligar</Button
      >
    </div>{/if}
</section>

<style>
  .folder-backup code {
    overflow-wrap: anywhere;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .notice {
    font-size: 0.8125rem;
    color: #9fd6c8;
  }
  @media (max-width: 560px) {
    .folder-backup {
      grid-template-columns: minmax(0, 1fr) !important;
      justify-items: start;
    }
  }
</style>
