<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '$lib/ui/Button.svelte';
  import PwaPanel from './PwaPanel.svelte';

  type SyncState = {
    state: string;
    step: string | null;
    commit: string | null;
    version: string | null;
    checkedAt: string | null;
    reason: string | null;
    message: string | null;
  };
  type ServerStatus = {
    service: string;
    version: string | null;
    commit: string | null;
    sync: SyncState | null;
  };

  let status = $state<ServerStatus | null>(null);
  let unavailable = $state(false);
  let checking = $state(false);
  let lastConsulted = $state<string | null>(null);

  const stateNames: Record<string, string> = {
    current: 'Atualizado',
    published: 'Nova publicação pronta',
    waiting: 'Aguardando intervenção',
    paused: 'Sincronização pausada',
    error: 'Erro na sincronização',
    validating: 'Verificando nova versão',
    'awaiting-approval': 'Aguardando autorização para publicar',
    'approval-failed':
      'Publicação autorizada falhou; aguardando nova autorização',
    unknown: 'Estado desconhecido',
  };
  const stepNames: Record<string, string> = {
    dependencies: 'Instalando dependências',
    audit: 'Auditando segurança',
    verify: 'Verificando código e compilando',
    pwa: 'Testando o modo offline',
    package: 'Testando o pacote de publicação',
  };
  const reasonNames: Record<string, string> = {
    'branch-different': 'A cópia de publicação está em outra branch.',
    'local-changes': 'Há alterações locais na cópia de publicação.',
    'git-operation': 'Existe uma operação Git pendente.',
    'head-changed': 'O código mudou durante a validação.',
    'remote-changed': 'O remoto configurado foi alterado.',
    'diverged-or-local-ahead': 'O histórico da cópia local divergiu do remoto.',
    'approval-tree-mismatch':
      'O conteúdo do commit difere do que foi autorizado.',
    disabled: 'A tarefa de sincronização está desativada.',
  };

  function short(value: string | null | undefined) {
    return value ? value.slice(0, 8) : 'Não disponível';
  }
  function date(value: string | null | undefined) {
    if (!value) return 'Não registrada';
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime())
      ? 'Não registrada'
      : parsed.toLocaleString('pt-BR');
  }
  async function refresh() {
    if (checking) return;
    checking = true;
    try {
      const response = await fetch('/__lmup/status', {
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw Error('Indisponível');
      const value = (await response.json()) as ServerStatus;
      if (value.service !== 'lmup-local-publications')
        throw Error('Servidor desconhecido');
      status = value;
      unavailable = false;
      lastConsulted = new Date().toISOString();
    } catch {
      unavailable = true;
      status = null;
    } finally {
      checking = false;
    }
  }

  onMount(() => {
    void refresh();
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 15000);
    return () => clearInterval(interval);
  });
</script>

<div>
  <PwaPanel />
  <details class="publication lmu-fold">
    <summary>Publicação neste computador</summary>
    <p class="lmu-hint">
      Para quem mantém o LMUP: o código vem do GitHub e cada versão só é
      publicada com autorização. Aqui é só consulta.
    </p>
    {#if unavailable}
      <p role="status" class="lmu-hint">
        Monitor local indisponível. Você pode continuar usando suas missões,
        inclusive offline.
      </p>
    {:else if status}
      <dl>
        <dt>Versão publicada no servidor</dt>
        <dd>{status.version ?? 'Não disponível'}</dd>
        <dt>Commit publicado</dt>
        <dd>{short(status.commit)}</dd>
        <dt>Sincronizador</dt>
        <dd>
          {status.sync
            ? (stateNames[status.sync.state] ?? 'Estado desconhecido')
            : 'Sem diagnóstico disponível'}
        </dd>
        {#if status.sync?.state === 'validating'}
          <dt>Etapa atual</dt>
          <dd role="status">
            {stepNames[status.sync.step ?? ''] ?? 'Validando nova versão'}
          </dd>
        {/if}
        {#if status.sync?.state === 'waiting' || status.sync?.state === 'paused'}
          <dt>Motivo</dt>
          <dd>
            {reasonNames[status.sync.reason ?? ''] ??
              'Verifique o sincronizador no computador.'}
          </dd>
        {/if}
        {#if status.sync?.state === 'error'}
          <p role="alert">
            {status.sync.message ?? 'Houve um problema na sincronização.'}
          </p>
        {/if}
        <dt>Última verificação</dt>
        <dd>{date(status.sync?.checkedAt)}</dd>
      </dl>
      <p class="lmu-hint">
        A versão publicada no servidor pode ser diferente da versão ativa no
        Chrome até você confirmar a atualização do PWA.
      </p>
    {:else}
      <p role="status" class="lmu-hint">Consultando o servidor local…</p>
    {/if}
    <div class="journey-actions">
      <Button variant="secondary" disabled={checking} onclick={refresh}>
        {checking ? 'Consultando…' : 'Consultar publicação'}
      </Button>
    </div>
    {#if lastConsulted}<p role="status" class="lmu-hint">
        Informações consultadas em {date(lastConsulted)}.
      </p>{/if}
  </details>
</div>

<style>
  .publication[open] {
    padding-bottom: 10px;
  }
  dl {
    display: grid;
    grid-template-columns: minmax(0, 14rem) minmax(0, 1fr);
    gap: 2px 16px;
    margin: 0 0 8px;
    font-size: 0.8125rem;
    overflow-wrap: anywhere;
  }
  dt {
    color: var(--lmu-muted);
  }
  dd {
    margin: 0;
  }
  dl > p {
    grid-column: 1 / -1;
  }
  @media (max-width: 560px) {
    dl {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
