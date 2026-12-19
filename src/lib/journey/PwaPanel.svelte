<script lang="ts">
  import { onMount } from 'svelte';
  import {
    pwaState,
    installApp,
    checkUpdate,
    applyUpdate,
  } from '$services/pwaService';
  import Button from '$lib/ui/Button.svelte';
  let storage = $state<{
      persisted: boolean;
      usage?: number;
      quota?: number;
    } | null>(null),
    message = $state(''),
    busy = $state(false);
  async function inspect() {
    try {
      const estimate = await navigator.storage?.estimate?.();
      storage = {
        persisted: (await navigator.storage?.persisted?.()) ?? false,
        ...estimate,
      };
    } catch {
      storage = null;
    }
  }
  onMount(() => {
    void inspect();
  });
  async function persist() {
    busy = true;
    try {
      const granted = await navigator.storage?.persist?.();
      message = granted
        ? 'Este navegador concedeu proteção contra limpeza automática. Mantenha também um backup externo.'
        : 'O navegador não concedeu proteção adicional. Continue exportando backups externos.';
      await inspect();
    } catch {
      message =
        'Este navegador não permitiu solicitar proteção adicional. Você pode continuar usando e exportando a jornada.';
    } finally {
      busy = false;
    }
  }
  function mib(value: number) {
    return (value / 1024 / 1024).toFixed(1) + ' MB';
  }
</script>

<section aria-label="Aplicativo e proteção local">
  <div class="settings-row">
    <div>
      <h3>Uso sem internet</h3>
      <p>
        {$pwaState.ready
          ? 'O conteúdo essencial está disponível offline neste navegador. Artes já visitadas podem ser guardadas; imagens ausentes têm alternativa em texto.'
          : $pwaState.supported
            ? $pwaState.message
              ? 'O conteúdo offline ainda não pôde ser confirmado neste navegador.'
              : 'Preparando o conteúdo essencial para uso offline. Mantenha esta janela aberta até concluir.'
            : 'Instalação e uso offline ficam disponíveis na versão de produção, em um navegador compatível.'}
      </p>
      {#if $pwaState.offline}<p class="journey-banner">
          Sem conexão. Missões e notas continuam sendo salvas neste navegador
          quando o armazenamento local está disponível.
        </p>{/if}
    </div>
  </div>
  <div class="settings-row">
    <div>
      <h3>Instalação</h3>
      <p>
        {$pwaState.installed
          ? 'Instalação identificada neste navegador.'
          : $pwaState.installable
            ? 'Abre em janela própria, com ícone.'
            : 'Quando disponível, use o menu do navegador para instalar o aplicativo ou adicioná-lo à tela inicial.'}
      </p>
    </div>
    {#if !$pwaState.installed && $pwaState.installable}<Button
        size="s"
        onclick={installApp}>Instalar aplicativo</Button
      >{/if}
  </div>
  <div class="settings-row">
    <div>
      <h3>Atualização</h3>
      <p>
        {#if $pwaState.waiting}Uma nova versão está pronta. {$pwaState.compatible
            ? 'A atualização só avança quando todas as abas estiverem sem gravações e formulários abertos.'
            : 'Esta versão requer uma transição de dados. Exporte um backup e feche as abas do aplicativo antes de abrir a nova versão.'}{:else}A
          primeira abertura e uma versão nova precisam de conexão.{/if}
      </p>
      {#if $pwaState.message}<p class="journey-banner">
          {$pwaState.message}
        </p>{/if}
    </div>
    {#if $pwaState.waiting || $pwaState.supported}<div class="buttons">
        {#if $pwaState.waiting}<Button
            size="s"
            disabled={!$pwaState.compatible}
            loading={$pwaState.checking}
            onclick={applyUpdate}>Atualizar aplicativo</Button
          >{/if}{#if $pwaState.supported}<Button
            size="s"
            variant="secondary"
            loading={$pwaState.checking}
            onclick={checkUpdate}>Verificar atualização</Button
          >{/if}
      </div>{/if}
  </div>
  {#if storage}<div class="settings-row">
      <div>
        <h3>Proteção contra limpeza do navegador</h3>
        <p>
          {storage.persisted
            ? 'Concedida: o navegador não apaga estes dados sozinho.'
            : 'Não concedida: o navegador pode apagar estes dados se faltar espaço.'}
          {storage.usage != null
            ? `Uso aproximado neste endereço: ${mib(storage.usage)}.`
            : ''}
          Não é sincronização nem backup.
        </p>
        {#if message}<p role="status">{message}</p>{/if}
      </div>
      {#if !storage.persisted}<Button
          size="s"
          variant="secondary"
          disabled={busy}
          onclick={persist}>Solicitar proteção dos dados locais</Button
        >{/if}
    </div>{:else if message}<p role="status">{message}</p>{/if}
  <details class="lmu-fold">
    <summary>Sobre esta versão</summary>
    <p>
      Beta local · Revisão em uso: <code style="overflow-wrap: anywhere"
        >{$pwaState.activeVersion || 'não confirmada neste acesso'}</code
      >
    </p>
    <p>
      Esta identificação corresponde à versão que está rodando nesta janela.
      Use-a ao relatar um problema.
    </p>
  </details>
</section>

<style>
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
</style>
