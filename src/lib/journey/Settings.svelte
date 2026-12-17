<script lang="ts">
  import { countLabel } from '$lib/plural';
  import UpdateCenter from './UpdateCenter.svelte';
  import BackupReminder from './BackupReminder.svelte';
  import FolderBackup from './FolderBackup.svelte';
  import { hasBackupContent } from '$services/backupReminder';
  import { onMount } from 'svelte';
  import {
    comfort,
    comfortWarning,
    setComfort,
    type ComfortPrefs,
  } from '$services/comfortService';
  import {
    settingsQuery,
    type SettingsSnapshot,
  } from '$services/settingsQuery';
  import {
    exportData,
    exportRecoveryData,
    exportPreMigrationData,
    exportForPreviousVersion,
    prepareBackup,
  } from '$services/backupService';
  import {
    restoreJourneyBackup,
    resetJourney,
    type JourneyBackup,
  } from '$services/backupDataService';
  import { protectMutation } from './protectMutation';
  import {
    GAME_LAYERS,
    gameLayer,
    gameLayerLabels,
    setGameLayer,
    type GameLayer,
  } from '$services/gameLayer';
  import Card from '$lib/ui/Card.svelte';
  import DayHoursForm from './DayHoursForm.svelte';
  import CapacityForm from './CapacityForm.svelte';
  import { goto } from '$app/navigation';
  import {
    dayHoursOf,
    FIRST_USE_STEPS,
    resumeFirstUse,
  } from '$services/firstUse';
  import Button from '$lib/ui/Button.svelte';
  import Field from '$lib/ui/Field.svelte';
  import Dialog from '$lib/ui/Dialog.svelte';
  let data = $state<SettingsSnapshot>();
  let layerNotice = $state(''),
    layerError = $state('');
  async function chooseLayer(layer: GameLayer) {
    layerError = '';
    layerNotice = '';
    try {
      await setGameLayer(layer);
      layerNotice = `Camada de jogo: ${gameLayerLabels[layer].title}. Nada do seu progresso mudou.`;
    } catch (cause) {
      layerError =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível mudar a camada de jogo.';
    }
  }
  let hoursNotice = $state(''),
    capacityNotice = $state('');
  // Chegar por /config#capacidade: o cartão cresce depois de ler os dados.
  let anchored = false;
  $effect(() => {
    if (!data || anchored) return;
    anchored = true;
    if (location.hash === '#capacidade')
      requestAnimationFrame(() =>
        document.getElementById('capacidade')?.scrollIntoView(),
      );
  });
  // Primeiro uso adiado (lote 7): continuar só quando a pessoa quiser.
  const firstUse = $derived(data?.profile?.firstUse);
  const stepsLeft = $derived(
    firstUse?.status === 'pending'
      ? FIRST_USE_STEPS.filter((step) => !firstUse.steps[step]).length
      : 0,
  );
  async function continueFirstUse() {
    await resumeFirstUse();
    await goto('/');
  }
  let error = $state(''),
    notice = $state(''),
    busy = $state(false),
    importOpen = $state(false),
    resetOpen = $state(false),
    confirmText = $state(''),
    lastExport = $state(''),
    origin = $state(''),
    persisted = $state<boolean | null>(null);
  let fileInput: HTMLInputElement;
  let prepared = $state.raw<{
    backup: JourneyBackup;
    summary: {
      tasks: number;
      projects: number;
      events: number;
      name: string;
      warnings: string[];
    };
  } | null>(null);
  const preferences: {
    key: keyof ComfortPrefs;
    title: string;
    description: string;
  }[] = [
    {
      key: 'focusMode',
      title: 'Modo foco',
      description:
        'Reduz a arte decorativa. Textos, ícones de ação e navegação continuam disponíveis.',
    },
    {
      key: 'largeText',
      title: 'Texto maior',
      description:
        'Amplia a base de leitura em todas as telas. Você também pode usar o zoom do navegador.',
    },
    {
      key: 'lowStimulus',
      title: 'Estímulos suaves',
      description: 'Reduz brilho e desativa animações e transições.',
    },
    {
      key: 'reducedMotion',
      title: 'Reduzir movimento',
      description:
        'Desativa animações e rolagem suave. A preferência de movimento do sistema também é respeitada.',
    },
    {
      key: 'noShortcut',
      title: 'Desligar o atalho N',
      description:
        'Fora de um campo de texto, a tecla N leva ao campo de adicionar missão. Desligue se ela atrapalhar, por exemplo no comando por voz.',
    },
  ];
  protectMutation(
    () => busy,
    () => {
      notice = 'Aguarde a confirmação antes de sair.';
    },
  );
  onMount(() => {
    origin = location.origin;
    try {
      lastExport = localStorage.getItem('lmup:last-export') ?? '';
    } catch {
      /* Storage may be unavailable independently of the database. */
    }
    void navigator.storage
      ?.persisted?.()
      .then((value) => (persisted = value))
      .catch(() => (persisted = null));
    const sub = settingsQuery().subscribe({
      next: (value) => {
        data = value;
      },
      error: () => {
        error = 'Não foi possível ler as informações de armazenamento.';
      },
    });
    return () => sub.unsubscribe();
  });
  async function download(recovery = false) {
    if (busy) return;
    busy = true;
    error = '';
    notice = '';
    try {
      if (recovery) await exportRecoveryData();
      else {
        await exportData();
        lastExport = new Date().toISOString();
      }
      notice = recovery
        ? 'Arquivo de recuperação gerado. Confira o download no navegador.'
        : 'Exportação iniciada. Confira se o arquivo foi salvo fora deste navegador.';
    } catch (cause) {
      error =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível exportar. Seus dados continuam aqui.';
    } finally {
      busy = false;
    }
  }
  // Voltar à versão anterior (schema 6): dois arquivos com papéis diferentes.
  async function exportPrevious(kind: 'before' | 'current') {
    if (busy) return;
    busy = true;
    error = '';
    notice = '';
    try {
      if (kind === 'before') {
        await exportPreMigrationData();
        notice =
          'Cópia de antes da atualização gerada. Ela não tem o que foi feito depois.';
      } else {
        const omitted = await exportForPreviousVersion();
        const left = omitted.objectives + omitted.reviews + omitted.recurrences;
        notice = left
          ? `Arquivo para a versão anterior gerado. Ficaram de fora ${omitted.objectives} objetivo(s), ${omitted.links} vínculo(s) e ${omitted.reviews} avaliação(ões)${
              omitted.recurrences
                ? `; ${omitted.recurrences} missão(ões) com repetição mensal, por intervalo ou meta semanal vão pausadas`
                : ''
            }: guarde também um backup normal.`
          : 'Arquivo para a versão anterior gerado.';
      }
    } catch (cause) {
      error =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível gerar o arquivo. Seus dados continuam aqui.';
    } finally {
      busy = false;
    }
  }
  async function chooseFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || busy) return;
    busy = true;
    error = '';
    notice = '';
    try {
      prepared = await prepareBackup(file);
      importOpen = true;
    } catch (cause) {
      prepared = null;
      error = `${cause instanceof Error ? cause.message : 'Não foi possível ler o backup.'} Nada foi importado e seus dados atuais continuam como estavam. Tente outra cópia; antes de mexer no arquivo, exporte os dados atuais.`;
    } finally {
      busy = false;
      input.value = '';
    }
  }
  async function restore() {
    if (!prepared || busy) return;
    busy = true;
    error = '';
    try {
      await restoreJourneyBackup(prepared.backup);
      prepared = null;
      importOpen = false;
      notice =
        'Backup importado com sucesso. As telas já usam os dados restaurados.';
    } catch (cause) {
      error =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível importar. Os dados atuais foram preservados.';
    } finally {
      busy = false;
    }
  }
  async function reset() {
    if (busy || confirmText !== 'REINICIAR') return;
    busy = true;
    error = '';
    try {
      await resetJourney();
      resetOpen = false;
      confirmText = '';
      notice =
        'Jornada reiniciada. Nome, avatar e preferências foram preservados. A recuperação local está disponível abaixo.';
    } catch (cause) {
      error =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível reiniciar. Seus dados foram preservados.';
    } finally {
      busy = false;
    }
  }
  function date(value: string) {
    return Number.isNaN(new Date(value).getTime())
      ? 'Data indisponível'
      : new Date(value).toLocaleString('pt-BR');
  }
</script>

<svelte:head><title>Configurações · Level Me Up</title></svelte:head>
<header class="journey-heading collection-heading">
  <div>
    <p class="lmu-eyebrow">Seu ritmo, seus dados</p>
    <h1>Configurações</h1>
    <p>Escolha como usar o aplicativo e cuide da sua jornada.</p>
  </div>
  <a class="journey-link" href="/progresso">Meu progresso e histórico →</a>
</header>
<p role="status" class="journey-save-status">{notice}</p>
{#if error && !importOpen && !resetOpen}<p role="alert" class="journey-error">
    {error}
  </p>{/if}
<section class="journey-stack">
  {#if stepsLeft && firstUse?.postponed}<Card
      ><div class="journey-stack" id="primeiro-uso">
        <div>
          <h2>Ajustar o LMUP para você</h2>
          <p class="lmu-muted">
            Opcional. {stepsLeft === 1
              ? 'Falta 1 passo'
              : `Faltam ${stepsLeft} passos`} entre áreas, horários do dia e camada
            de jogo. Tudo também pode ser ajustado aqui.
          </p>
        </div>
        <div class="journey-actions">
          <Button variant="secondary" onclick={continueFirstUse}
            >Continuar a preparação</Button
          >
        </div>
      </div></Card
    >{/if}
  <Card
    ><div class="journey-stack" id="backup">
      <div>
        <p class="lmu-eyebrow">Armazenamento local</p>
        <h2>Seus dados ficam neste navegador</h2>
        <p class="lmu-muted">
          Não há conta nem sincronização em nuvem. Trocar de navegador ou
          endereço cria outro espaço de dados. Apagar os dados do site remove
          também as cópias locais de recuperação.
        </p>
      </div>
      {#if data}<p>
          {countLabel(data.tasks, 'missão', 'missões')} · {countLabel(
            data.projects,
            'projeto',
            'projetos',
          )} · {countLabel(data.events, 'registro', 'registros')} de progresso.
        </p>{/if}
      <p class="lmu-hint">
        {lastExport
          ? 'Última exportação iniciada neste navegador: ' +
            date(lastExport) +
            '.'
          : 'Nenhuma exportação foi registrada neste navegador.'} Essa informação
        não comprova que o arquivo foi salvo; confira seus downloads.
      </p>
      {#if persisted !== null}<p class="lmu-hint" role="status">
          {persisted
            ? 'Proteção contra limpeza automática: concedida pelo navegador.'
            : 'Proteção contra limpeza automática: não concedida. Mantenha backups externos.'}
        </p>{/if}
      <div class="journey-actions">
        <Button loading={busy} onclick={() => download()}>Exportar dados</Button
        ><Button
          variant="secondary"
          disabled={busy}
          onclick={() => fileInput.click()}>Importar backup</Button
        >
      </div>
      <input
        bind:this={fileInput}
        type="file"
        accept=".json,application/json"
        onchange={chooseFile}
        disabled={busy}
        hidden
        aria-label="Arquivo de backup JSON"
      />
      <FolderBackup />
      {#if data}
        <BackupReminder
          hasContent={hasBackupContent(data)}
          onexport={() => download()}
          {busy}
        />
      {/if}
      <p class="lmu-hint">
        O arquivo pode conter nome, notas, missões, {$gameLayer === 'desligada'
          ? 'projetos e o que é do jogo'
          : 'compras e cuidados dos companheiros'}. Guarde uma cópia externa em
        local de sua confiança. Preferências de conforto pertencem a este
        navegador e não são substituídas pelo backup.
      </p>
      <details>
        <summary>Sobre este espaço de dados</summary>
        <p>Endereço atual: {origin}</p>
        <p class="lmu-hint">
          Para levar a jornada a outro aparelho ou navegador, exporte seus dados
          e importe o arquivo no destino.
        </p>
      </details>
    </div></Card
  >
  <Card
    ><fieldset class="journey-stack settings-layer">
      <legend><h2>Camada de jogo</h2></legend>
      <p class="lmu-muted">
        Quanto do jogo aparece nas telas. XP, ouro, comida e recibos continuam
        sendo registrados em qualquer opção, então ligar o jogo depois não perde
        nada.
      </p>
      {#each GAME_LAYERS as layer (layer)}<label class="settings-preference"
          ><div>
            <strong>{gameLayerLabels[layer].title}</strong>
            <p class="lmu-hint">{gameLayerLabels[layer].description}</p>
          </div>
          <input
            type="radio"
            name="game-layer"
            value={layer}
            checked={$gameLayer === layer}
            onchange={() => chooseLayer(layer)}
            aria-label={gameLayerLabels[layer].title}
          /></label
        >{/each}
      {#if layerError}<p role="alert" class="journey-error">
          {layerError}
        </p>{/if}
      <p role="status" class="journey-save-status">{layerNotice}</p>
    </fieldset></Card
  >
  <Card
    ><div class="journey-stack" id="dia">
      <div>
        <h2>Início e fim do dia</h2>
        <p class="lmu-muted">
          Opcional. Antes do início, as horas ≈ do plano partem do início; se a
          estimativa passar do fim, o Hoje avisa. São só referências: nada é
          bloqueado e as horas fixas das missões não mudam.
        </p>
      </div>
      {#if data}{#key data.profile?.dayHours?.start + '|' + data.profile?.dayHours?.end}<DayHoursForm
            hours={dayHoursOf(data.profile)}
            allowClear
            onsaved={(saved) =>
              (hoursNotice =
                saved.start || saved.end
                  ? 'Horários do dia salvos.'
                  : 'Horários do dia removidos. As horas ≈ voltam a partir de agora.')}
          />{/key}{/if}
      <p role="status" class="journey-save-status">{hoursNotice}</p>
    </div></Card
  >
  <Card
    ><div class="journey-stack" id="capacidade">
      <div>
        <h2>Tempo disponível por dia</h2>
        <p class="lmu-muted">
          Opcional. Quanto tempo você tem para as atividades do plano em cada
          dia. Hoje, Semana e os seletores de dia comparam com isso; nada é
          bloqueado. Não é calculado pelo início e fim do dia. Use 0 para um dia
          sem tempo e deixe vazio para não comparar.
        </p>
      </div>
      {#if data}{#key JSON.stringify(data.profile?.dayCapacity?.dates)}<CapacityForm
            profile={data.profile}
            onsaved={(text) => (capacityNotice = text)}
          />{/key}{/if}
      <p role="status" class="journey-save-status">{capacityNotice}</p>
    </div></Card
  >
  <Card
    ><div class="journey-stack">
      <div>
        <h2>Conforto e leitura</h2>
        <p class="lmu-muted">
          As preferências valem neste navegador e são aplicadas ao abrir
          qualquer tela. Não alteram XP, saldos ou recompensas.
        </p>
      </div>
      {#each preferences as preference (preference.key)}<label
          class="settings-preference"
          ><div>
            <strong>{preference.title}</strong>
            <p class="lmu-hint">{preference.description}</p>
          </div>
          <input
            type="checkbox"
            checked={$comfort[preference.key]}
            onchange={(event) =>
              setComfort(preference.key, event.currentTarget.checked)}
            aria-label={preference.title}
          /></label
        >{/each}{#if $comfortWarning}<p role="status" class="journey-banner">
          {$comfortWarning}
        </p>{/if}
    </div></Card
  >
  <Card
    ><div class="journey-stack">
      <div>
        <h2>Recuperação local</h2>
        <p class="lmu-muted">
          Antes de importar ou reiniciar, o aplicativo guarda uma cópia do
          estado anterior neste mesmo navegador. Ela não substitui um arquivo
          externo.
        </p>
      </div>
      {#if data?.recoveries.length}<Button
          variant="secondary"
          disabled={busy}
          onclick={() => download(true)}
          >Exportar recuperação mais recente</Button
        >
        <ul class="lmu-list settings-recoveries">
          {#each data.recoveries as recovery (recovery.id)}<li>
              <strong
                >{recovery.reason === 'before-import'
                  ? 'Antes de importar'
                  : recovery.reason === 'before-reset'
                    ? 'Antes de reiniciar'
                    : recovery.reason === 'migration-v6'
                      ? 'Antes da atualização dos dados (objetivos)'
                      : 'Migração do banco antigo'}</strong
              ><span
                >{date(recovery.createdAt)} · {countLabel(
                  recovery.tasks,
                  'missão',
                  'missões',
                )}</span
              >
            </li>{/each}
        </ul>
        <p class="lmu-hint">
          São mantidas até cinco cópias recentes, além da cópia de migração
          quando houver. Para voltar a uma cópia, exporte a recuperação mais
          recente e importe o arquivo.
        </p>{:else}<p>
          Nenhuma cópia local de recuperação foi registrada.
        </p>{/if}
      <details class="settings-previous">
        <summary>Voltar para a versão anterior do app</summary>
        <p>
          A versão anterior continua abrindo os dados deste navegador, mas não
          mostra objetivos nem importa o backup normal (formato 5). Para levar
          seus dados para ela em outro lugar, ou para recomeçar dela, use um
          destes arquivos, gerados aqui:
        </p>
        <ul class="lmu-list">
          <li>
            <strong>Cópia de antes da atualização:</strong> seus dados exatamente
            como estavam quando esta versão atualizou o banco. Não tem nada do que
            foi feito depois.
          </li>
          <li>
            <strong>Dados atuais para a versão anterior:</strong> tudo o que existe
            hoje, menos objetivos, vínculos e avaliações, que não cabem no formato
            antigo. Guarde também um backup normal para não perdê-los.
          </li>
        </ul>
        <div class="settings-previous-actions">
          {#if data?.recoveries.some((row) => row.reason === 'migration-v6')}<Button
              variant="secondary"
              disabled={busy}
              onclick={() => exportPrevious('before')}
              >Baixar cópia de antes da atualização</Button
            >{/if}<Button
            variant="secondary"
            disabled={busy}
            onclick={() => exportPrevious('current')}
            >Exportar dados atuais para a versão anterior</Button
          >
        </div>
        <p class="lmu-hint">
          Importar um destes arquivos substitui os dados da versão anterior.
          Objetivos guardados neste navegador continuam aqui e voltam a aparecer
          quando esta versão for aberta de novo.
        </p>
      </details>
    </div></Card
  >
  <UpdateCenter />
  <Card
    ><div class="journey-stack">
      <div>
        <p class="lmu-eyebrow">Recomeçar</p>
        <h2>Reiniciar a jornada</h2>
        <p>
          Remove missões, projetos, histórico{$gameLayer === 'desligada'
            ? ' e o que é do jogo'
            : ', itens e evolução dos companheiros'}. Nome e avatar permanecem.
          As preferências deste navegador também são mantidas.
        </p>
      </div>
      <Button
        variant="danger"
        disabled={busy}
        onclick={() => {
          confirmText = '';
          error = '';
          resetOpen = true;
        }}>Reiniciar jornada</Button
      >
    </div></Card
  >
</section>
<Dialog bind:open={importOpen} title="Importar este backup?" dismissible={!busy}
  >{#if prepared}<div class="collection-confirm">
      <p>Jornada de <strong>{prepared.summary.name}</strong>.</p>
      <p>
        {countLabel(prepared.summary.tasks, 'missão', 'missões')} · {countLabel(
          prepared.summary.projects,
          'projeto',
          'projetos',
        )} · {countLabel(prepared.summary.events, 'registro', 'registros')} de progresso.
      </p>
      <p>
        XP acumulado: {prepared.backup.data.profile?.totalXpEarned ?? 0} · Ouro:
        {prepared.backup.data.profile?.gold ?? 0} · Comida: {prepared.backup
          .data.profile?.food ?? 0}.
      </p>
      {#each prepared.summary.warnings as warning (warning)}<p
          class="lmu-hint"
          role="status"
        >
          Atenção: {warning}
        </p>{/each}
      <p>
        Este arquivo substituirá os dados atuais. Uma cópia local do estado
        anterior será guardada antes da troca. Missões excluídas definitivamente
        nesta instalação continuarão excluídas, mesmo que apareçam neste
        arquivo.
      </p>
      <p class="lmu-hint">
        Se quiser uma cópia independente do estado atual, cancele e use Exportar
        dados primeiro.
      </p>
      {#if error}<p role="alert" class="journey-error">{error}</p>{/if}
      <footer>
        <Button
          variant="quiet"
          disabled={busy}
          onclick={() => {
            importOpen = false;
            prepared = null;
          }}>Cancelar</Button
        ><Button loading={busy} onclick={restore}
          >Substituir pelos dados do backup</Button
        >
      </footer>
    </div>{/if}</Dialog
>
<Dialog bind:open={resetOpen} title="Reiniciar a jornada?" dismissible={!busy}
  ><div class="collection-confirm">
    <p>
      Nome, avatar e preferências serão preservados. O restante da jornada será
      reiniciado, incluindo projetos, itens e companheiros.
    </p>
    <p class="lmu-hint">
      Uma recuperação local será guardada. Ela também desaparece se os dados do
      site forem apagados; exporte um arquivo externo para ter uma cópia
      independente.
    </p>
    <Field
      label="Digite REINICIAR para confirmar"
      bind:value={confirmText}
      autocomplete="off"
    />{#if error}<p role="alert" class="journey-error">{error}</p>{/if}
    <footer>
      <Button
        variant="quiet"
        disabled={busy}
        onclick={() => {
          resetOpen = false;
        }}>Cancelar</Button
      ><Button
        variant="danger"
        disabled={confirmText !== 'REINICIAR'}
        loading={busy}
        onclick={reset}>Confirmar reinício</Button
      >
    </footer>
  </div></Dialog
>

<style>
  /* Botões do tamanho do texto, em vez de ocupar o cartão inteiro. */
  section :global(.journey-stack > .lmu-button),
  section :global(.folder-backup .lmu-button) {
    justify-self: start;
  }
  .settings-layer {
    margin: 0;
    padding: 0;
    border: 0;
  }
  .settings-layer legend {
    padding: 0;
  }
  .settings-layer legend h2 {
    margin: 0;
  }
  .settings-previous {
    border-top: 1px solid var(--lmu-border, rgba(0, 0, 0, 0.12));
    padding-top: var(--lmu-space-3, 12px);
  }
  .settings-previous summary {
    cursor: pointer;
    font-weight: 600;
  }
  .settings-previous-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lmu-space-2, 8px);
  }
</style>
