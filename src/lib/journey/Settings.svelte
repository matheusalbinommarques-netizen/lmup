<script lang="ts">
  // Configurações (linhas densas desde o 6D-4): tudo numa página só, com o
  // índice ao lado. Nada fica escondido, para os links e a busca funcionarem.
  import { countLabel } from '$lib/plural';
  import UpdateCenter from './UpdateCenter.svelte';
  import BackupReminder from './BackupReminder.svelte';
  import { downloadRawDatabase } from '$services/rawExport';
  import { BACKUP_MIB } from '$services/backupFile';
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
    preparePreviousVersion,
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
  import ListHeading from './ListHeading.svelte';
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
  // Chegar por /config#capacidade ou outra âncora: a página cresce depois de ler os dados.
  let anchored = false;
  $effect(() => {
    if (!data || anchored) return;
    anchored = true;
    const target = location.hash.slice(1);
    if (target)
      requestAnimationFrame(() =>
        document.getElementById(target)?.scrollIntoView(),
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
  const SECTIONS = [
    { id: 'tempo', label: 'Dia e tempo' },
    { id: 'jogo', label: 'Jogo' },
    { id: 'backup', label: 'Dados e cópias' },
    { id: 'leitura', label: 'Leitura' },
    { id: 'aplicativo', label: 'Aplicativo' },
  ];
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
  async function rescue() {
    if (busy) return;
    busy = true;
    error = notice = '';
    try {
      notice = await downloadRawDatabase();
    } catch (cause) {
      error =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível gerar a cópia bruta.';
    } finally {
      busy = false;
    }
  }
  let previous = $state.raw<Awaited<
    ReturnType<typeof preparePreviousVersion>
  > | null>(null);
  let previousOpen = $state(false);
  $effect(() => {
    if (!previousOpen) previous = null;
  });
  function confirmPrevious() {
    if (!previous) return;
    try {
      exportForPreviousVersion(previous.backup);
      notice =
        'Arquivo para a versão anterior gerado. Guarde também um backup normal.';
    } catch (cause) {
      error =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível gerar a cópia.';
    } finally {
      previousOpen = false;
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
        previous = await preparePreviousVersion();
        previousOpen = true;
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
{#snippet summary()}<span>Tudo fica neste navegador, sem conta nem nuvem.</span
  ><span
    ><a class="history" href="/progresso">Meu progresso e histórico →</a></span
  >{/snippet}
<ListHeading title="Configurações" sub={summary} />
<p role="status" class="journey-save-status">{notice}</p>
{#if error && !importOpen && !resetOpen}<p role="alert" class="journey-error">
    {error}
  </p>{/if}
<div class="settings">
  <nav aria-label="Seções das configurações">
    {#each SECTIONS as section (section.id)}<a href={`#${section.id}`}
        >{section.label}</a
      >{/each}
  </nav>
  <div class="sections">
    {#if stepsLeft && firstUse?.postponed}<section
        id="primeiro-uso"
        class="settings-row first-use"
      >
        <div>
          <h2>Ajustar o LMUP para você</h2>
          <p>
            Opcional. {stepsLeft === 1
              ? 'Falta 1 passo'
              : `Faltam ${stepsLeft} passos`} entre áreas, horários do dia e camada
            de jogo. Tudo também pode ser ajustado aqui.
          </p>
        </div>
        <Button size="s" variant="secondary" onclick={continueFirstUse}
          >Continuar a preparação</Button
        >
      </section>{/if}

    <section id="tempo" aria-labelledby="tempo-title">
      <h2 id="tempo-title">Dia e tempo</h2>
      <div class="block" id="dia">
        <div>
          <h3>Início e fim do dia</h3>
          <p>
            Opcional. As horas ≈ do plano partem do início, e o Hoje avisa se a
            estimativa passar do fim. Nada é bloqueado e as horas fixas não
            mudam.
          </p>
        </div>
        <div>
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
        </div>
      </div>
      <div class="block" id="capacidade">
        <div>
          <h3>Tempo disponível por dia</h3>
          <p>
            Opcional. Quanto tempo você tem para o plano em cada dia. Hoje,
            Semana e os seletores de dia comparam com isso; nada é bloqueado.
            Não vem do início e fim do dia. Use 0 para um dia sem tempo e deixe
            vazio para não comparar.
          </p>
        </div>
        <div>
          {#if data}{#key JSON.stringify(data.profile?.dayCapacity?.dates)}<CapacityForm
                profile={data.profile}
                onsaved={(text) => (capacityNotice = text)}
              />{/key}{/if}
          <p role="status" class="journey-save-status">{capacityNotice}</p>
        </div>
      </div>
    </section>

    <section id="jogo" aria-labelledby="jogo-title">
      <h2 id="jogo-title">Jogo</h2>
      <fieldset class="settings-layer">
        <legend>Quanto do jogo aparece nas telas</legend>
        <p>
          XP, ouro, comida e recibos continuam registrados em qualquer opção,
          então ligar o jogo depois não perde nada.
        </p>
        {#each GAME_LAYERS as layer (layer)}<label class="settings-row"
            ><div>
              <strong>{gameLayerLabels[layer].title}</strong>
              <p>{gameLayerLabels[layer].description}</p>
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
      </fieldset>
    </section>

    <section id="backup" aria-labelledby="backup-title">
      <h2 id="backup-title">Dados e cópias</h2>
      {#if data}<BackupReminder
          hasContent={hasBackupContent(data)}
          onexport={() => download()}
          {busy}
        />{/if}
      <div class="settings-row">
        <div>
          <h3>Guardar uma cópia</h3>
          <p>
            {data
              ? `${countLabel(data.tasks, 'missão', 'missões')} · ${countLabel(data.projects, 'projeto', 'projetos')} · ${countLabel(data.events, 'registro', 'registros')} de progresso.`
              : ''}
            {lastExport
              ? `Última exportação iniciada neste navegador: ${date(lastExport)}.`
              : 'Nenhuma exportação registrada neste navegador.'}
            Confira se o arquivo foi salvo.
          </p>
        </div>
        <Button size="s" loading={busy} onclick={() => download()}
          >Exportar dados</Button
        >
      </div>
      <div class="settings-row">
        <div>
          <h3>Trazer uma cópia</h3>
          <p>
            Substitui os dados atuais, depois de você confirmar. Antes disso, o
            app guarda uma cópia local do estado anterior.
          </p>
        </div>
        <Button
          size="s"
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
      <div class="settings-row">
        <div>
          <h3>Recuperação local</h3>
          <p>
            {data?.recoveries.length
              ? `${countLabel(data.recoveries.length, 'cópia guardada', 'cópias guardadas')} neste navegador. Para voltar a uma delas, exporte a mais recente e importe o arquivo.`
              : 'Nenhuma cópia local de recuperação foi registrada. O app guarda uma antes de importar ou reiniciar.'}
            Não substitui um arquivo externo.
          </p>
        </div>
        {#if data?.recoveries.length}<Button
            size="s"
            variant="secondary"
            disabled={busy}
            onclick={() => download(true)}
            >Exportar recuperação mais recente</Button
          >{/if}
      </div>
      {#if data?.recoveries.length}<details class="lmu-fold">
          <summary>Ver as cópias de recuperação</summary>
          <ul class="recoveries">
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
          <p>
            São mantidas até cinco cópias recentes, além da cópia de migração
            quando houver.
          </p>
        </details>{/if}
      <details class="lmu-fold">
        <summary>Sobre este espaço de dados</summary>
        <p>
          Trocar de navegador ou endereço cria outro espaço de dados. Para levar
          a jornada a outro aparelho ou navegador, exporte seus dados e importe
          o arquivo no destino. Apagar os dados do site remove também as cópias
          locais de recuperação.
        </p>
        <p>
          O backup atual admite até {BACKUP_MIB} MiB. O arquivo pode conter nome,
          notas, missões, {$gameLayer === 'desligada'
            ? 'projetos e o que é do jogo'
            : 'compras e cuidados dos companheiros'}. Guarde uma cópia externa
          em local de sua confiança. Preferências de leitura pertencem a este
          navegador e não são substituídas pelo backup.
        </p>
        <p>Endereço atual: {origin}</p>
        {#if persisted !== null}<p role="status">
            {persisted
              ? 'Proteção contra limpeza automática: concedida pelo navegador.'
              : 'Proteção contra limpeza automática: não concedida. Mantenha backups externos.'}
          </p>{/if}
      </details>
      <details class="lmu-fold">
        <summary>Resgatar uma cópia bruta</summary>
        <p>
          Use se a exportação normal falhar. Inclui todas as tabelas e
          recuperações locais, mesmo com dados antigos ou excluídos. Não passa
          por validação e pode não ser importável. Guarde o arquivo em local
          privado e preserve os dados deste navegador.
        </p>
        <Button size="s" variant="secondary" disabled={busy} onclick={rescue}
          >Baixar cópia bruta</Button
        >
      </details>
      <details class="settings-previous lmu-fold">
        <summary>Voltar para a versão anterior do app</summary>
        <p>
          Versões que leem apenas o formato 4 não importam o backup normal
          (formato 5). Para transferir os dados, use um dos arquivos abaixo em
          outro navegador. Não abra o banco atual com uma versão antiga.
        </p>
        <ul>
          <li>
            <strong>Cópia de antes da atualização:</strong> seus dados exatamente
            como estavam quando esta versão atualizou o banco. Não tem nada do que
            foi feito depois.
          </li>
          <li>
            <strong>Dados atuais para a versão anterior:</strong> ficam de fora objetivos,
            vínculos e avaliações. Repetições mensais, por intervalo, com meta semanal
            ou data de término seguem pausadas, sem regra. Guarde também um backup
            normal.
          </li>
        </ul>
        <div class="settings-previous-actions">
          {#if data?.recoveries.some((row) => row.reason === 'migration-v6')}<Button
              size="s"
              variant="secondary"
              disabled={busy}
              onclick={() => exportPrevious('before')}
              >Baixar cópia de antes da atualização</Button
            >{/if}<Button
            size="s"
            variant="secondary"
            disabled={busy}
            onclick={() => exportPrevious('current')}
            >Exportar dados atuais para a versão anterior</Button
          >
        </div>
        <p>
          Importar um destes arquivos substitui os dados da versão anterior.
          Objetivos guardados neste navegador continuam aqui e voltam a aparecer
          quando esta versão for aberta de novo.
        </p>
      </details>
      <div class="settings-row">
        <div>
          <h3>Reiniciar a jornada</h3>
          <p>
            Remove missões, projetos, histórico{$gameLayer === 'desligada'
              ? ' e o que é do jogo'
              : ', itens e evolução dos companheiros'}. Nome, avatar e as
            preferências de leitura, jogo, horários, disponibilidade e lembretes
            permanecem. Objetivos, avaliações e notas de revisão saem da
            jornada.
          </p>
        </div>
        <Button
          size="s"
          variant="danger"
          disabled={busy}
          onclick={() => {
            confirmText = '';
            error = '';
            resetOpen = true;
          }}>Reiniciar jornada</Button
        >
      </div>
    </section>

    <section id="leitura" aria-labelledby="leitura-title">
      <h2 id="leitura-title">Leitura</h2>
      <p>Valem neste navegador, em todas as telas.</p>
      {#each preferences as preference (preference.key)}<label
          class="settings-row"
          ><div>
            <strong>{preference.title}</strong>
            <p>{preference.description}</p>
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
    </section>

    <section id="aplicativo" aria-labelledby="aplicativo-title">
      <h2 id="aplicativo-title">Aplicativo</h2>
      <UpdateCenter />
    </section>
  </div>
</div>
<Dialog bind:open={previousOpen} title="Exportar no formato anterior?">
  {#if previous}
    {@const omitted = previous.omitted}
    <div class="collection-confirm">
      <p>
        Ficam de fora {countLabel(omitted.objectives, 'objetivo', 'objetivos')}, {countLabel(
          omitted.links,
          'vínculo',
          'vínculos',
        )} e {countLabel(omitted.reviews, 'avaliação', 'avaliações')}.
      </p>
      <p>
        Missões pausadas e sem a regra de repetição nesta cópia: {omitted.recurrences}.
        O histórico permanece.
      </p>
      <p>
        Guarde também um backup normal. Seus dados neste navegador não mudam.
      </p>
      <footer>
        <Button variant="quiet" onclick={() => (previousOpen = false)}
          >Cancelar</Button
        ><Button onclick={confirmPrevious}>Baixar formato 4</Button>
      </footer>
    </div>
  {/if}
</Dialog>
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
      Nome, avatar, camada de jogo, horários, disponibilidade, lembretes de
      revisão e preferências de leitura serão preservados. O restante da jornada
      será reiniciado, incluindo objetivos, avaliações, notas, projetos, itens e
      companheiros.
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
  .history {
    color: #d6e2db;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .settings {
    display: grid;
    grid-template-columns: 11rem minmax(0, 46rem);
    gap: 12px 28px;
    align-items: start;
    padding-bottom: 40px;
  }
  nav {
    position: sticky;
    top: 12px;
    display: grid;
  }
  nav a {
    display: flex;
    align-items: center;
    min-height: 36px;
    padding: 2px 10px;
    border-left: 2px solid var(--lmu-line);
    color: #c9d3cc;
    font-size: 0.9375rem;
    text-decoration: none;
  }
  nav a:hover,
  nav a:focus-visible {
    border-color: var(--lmu-action);
    background: #0c1a1d;
    color: var(--lmu-text);
  }
  .sections {
    display: grid;
    gap: 26px;
    min-width: 0;
  }
  section,
  .block {
    scroll-margin-top: 16px;
  }
  .sections :global(p) {
    margin: 0;
  }
  h2 {
    margin: 0;
    padding-bottom: 5px;
    border-bottom: 1px solid var(--lmu-line);
    font: 600 1.125rem/1.4 var(--lmu-font);
    color: #f1ead6;
  }
  /* As linhas valem também para os painéis montados aqui dentro. */
  .sections :global(.settings-row) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 4px 20px;
    align-items: center;
    padding: 8px 4px;
    border-bottom: 1px solid var(--lmu-raised);
  }
  .sections :global(.settings-row > div) {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .sections :global(h3),
  .sections :global(.settings-row strong),
  .first-use h2 {
    margin: 0;
    padding: 0;
    border: 0;
    font: 600 0.9375rem/1.4 var(--lmu-font);
    color: var(--lmu-text);
  }
  .sections
    :global(
      p:not(
        .journey-error,
        .journey-banner,
        .journey-save-status,
        .lmu-field-error,
        .notice
      )
    ),
  .sections li {
    font-size: 0.8125rem;
    line-height: 1.5;
    color: var(--lmu-muted);
  }
  .sections :global(label.settings-row) {
    cursor: pointer;
  }
  .sections :global(label.settings-row:hover) {
    background: #0c1a1d;
  }
  .sections :global(.settings-row > input) {
    width: 1.25rem;
    height: 1.25rem;
    margin: 0 6px;
    accent-color: var(--lmu-action);
  }
  .first-use {
    border: 1px solid #79623e;
    border-radius: 8px;
    padding: 10px 14px;
  }
  .sections :global(.journey-banner) {
    margin-top: 6px;
    padding: 6px 10px;
    font-size: 0.8125rem;
  }
  .sections :global(.journey-actions) {
    margin-top: 0;
  }
  #dia :global(.day-hours) {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 8px 16px;
  }
  .block {
    display: grid;
    gap: 8px;
    padding: 10px 4px 14px;
    border-bottom: 1px solid var(--lmu-raised);
  }
  .settings-layer {
    min-width: 0;
    margin: 0;
    padding: 8px 0 0;
    border: 0;
  }
  .settings-layer legend {
    float: left;
    width: 100%;
    padding: 0 4px;
    font: 600 0.9375rem/1.4 var(--lmu-font);
  }
  .settings-layer > p {
    clear: both;
    padding: 0 4px;
  }
  #leitura > p {
    padding: 8px 4px 0;
  }
  .sections :global(details) {
    padding: 0 4px;
    border-bottom: 1px solid var(--lmu-raised);
  }
  .sections :global(summary) {
    display: flex;
    align-items: center;
    min-height: 40px;
    font-size: 0.9375rem;
    color: #d6e2db;
    cursor: pointer;
  }
  .sections :global(details > p) {
    padding-bottom: 8px;
  }
  ul {
    margin: 0;
    padding: 0 0 8px 1.1rem;
  }
  .recoveries {
    padding-left: 0;
    list-style: none;
  }
  .recoveries li {
    display: flex;
    flex-wrap: wrap;
    gap: 0 12px;
    justify-content: space-between;
    padding: 4px 0;
  }
  .recoveries strong {
    color: var(--lmu-text);
  }
  .settings-previous-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding-bottom: 8px;
  }
  @media (max-width: 900px) {
    .settings {
      grid-template-columns: minmax(0, 1fr);
    }
    nav {
      position: static;
      display: flex;
      flex-wrap: wrap;
      gap: 0 4px;
    }
    nav a {
      min-height: 44px;
      border-left: 0;
      color: #d6e2db;
      text-decoration: underline;
    }
  }
  @media (max-width: 760px), (pointer: coarse) {
    .sections :global(summary),
    .sections :global(label.settings-row) {
      min-height: 44px;
    }
    .history {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
    }
    .sections :global(.lmu-button) {
      min-height: 44px;
    }
  }
  @media (max-width: 560px) {
    .sections :global(div.settings-row),
    .first-use {
      grid-template-columns: minmax(0, 1fr);
      justify-items: start;
    }
  }
</style>
