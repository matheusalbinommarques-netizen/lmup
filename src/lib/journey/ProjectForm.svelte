<script lang="ts">
  import { guardUpdates, warnUnsaved } from './guardUpdates';
  import { untrack } from 'svelte';
  import { db, type Area, type HeroProject } from '$services/db';
  import { saveHeroProject } from '$services/projectService';
  import { calendarDate } from '$services/calendar';
  import { extraEffort } from '$services/projectBoard';
  import Dialog from '$lib/ui/Dialog.svelte';
  import Field from '$lib/ui/Field.svelte';
  import Button from '$lib/ui/Button.svelte';
  let {
    open = $bindable(false),
    project,
    example,
    onSaved,
  }: {
    open?: boolean;
    project?: HeroProject;
    example?: { name: string; stages: string[] };
    onSaved?: (id: number) => void;
  } = $props();
  let name = $state(''),
    vision = $state(''),
    target = $state(''),
    error = $state(''),
    busy = $state(false);
  type StageDraft = {
    id: string;
    title: string;
    date: string;
    deliverable: string;
  };
  let stages = $state<StageDraft[]>([]);
  // Área opcional (lote 4): '' = sem área; '0' = Geral.
  let area = $state(''),
    areas = $state.raw<Area[]>([]);
  // Opcional: horas que faltam além das atividades. Só grava se mudar.
  let extra = $state(''),
    extraBefore = '';
  let revision = 0,
    requestId = '';
  guardUpdates(() => open || busy);
  const draft = () =>
    JSON.stringify([name, vision, target, area, $state.snapshot(stages)]);
  let draftBefore = '';
  warnUnsaved(
    () => open && !busy && (draft() !== draftBefore || extra !== extraBefore),
  );
  $effect(() => {
    if (open)
      untrack(() => {
        name = project?.name ?? example?.name ?? '';
        vision = project?.vision ?? '';
        try {
          target = calendarDate(project?.targetDate) ?? '';
        } catch {
          target = '';
        }
        const initial =
          project?.stages ??
          example?.stages.map((title) => ({
            id: crypto.randomUUID(),
            title,
          })) ??
          [];
        stages = initial.map((stage) => ({
          ...stage,
          date: project?.milestones?.[stage.id]?.date ?? '',
          deliverable: project?.milestones?.[stage.id]?.deliverable ?? '',
        }));
        area = project?.areaId == null ? '' : String(project.areaId);
        void db.areas
          .filter(
            (row) =>
              !row.archived ||
              (row.id !== undefined && row.id === project?.areaId),
          )
          .toArray()
          .then((rows) => {
            areas = rows;
          });
        extra = extraBefore = '';
        if (project?.effortLeft && project.id) {
          const current = project;
          void db.tasks
            .where('projectId')
            .equals(project.id)
            .toArray()
            .then((rows) => {
              const { extra: minutes } = extraEffort(current, rows);
              extra = extraBefore = minutes
                ? String(Math.round(minutes / 6) / 10)
                : '';
            });
        }
        revision = project?.revision ?? 0;
        requestId = crypto.randomUUID();
        error = '';
        draftBefore = draft();
      });
  });
  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    const hours = String(extra ?? '')
      .trim()
      .replace(',', '.');
    if (hours && !(Number(hours) >= 0)) {
      error = 'Escreva a estimativa em horas, por exemplo 12 ou 1,5.';
      return;
    }
    busy = true;
    error = '';
    try {
      const id = await saveHeroProject(
        {
          name,
          vision,
          targetDate: target,
          stages: stages.map(({ id, title }) => ({ id, title })),
          milestones: Object.fromEntries(
            stages.map(({ id, date, deliverable }) => [
              id,
              { date, deliverable },
            ]),
          ),
          areaId: area === '' ? null : Number(area),
          ...(hours === extraBefore
            ? {}
            : { extraEffort: Math.round(Number(hours) * 60) || null }),
          requestId,
        },
        project?.id,
        revision,
      );
      open = false;
      onSaved?.(id);
    } catch (cause) {
      error =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível salvar. Seu rascunho continua aqui.';
    } finally {
      busy = false;
    }
  }
</script>

<Dialog
  bind:open
  dismissible={!busy}
  title={project ? 'Editar projeto' : 'Novo projeto'}
  description={example
    ? 'Edite o nome e as etapas do exemplo. O projeto só será salvo quando você confirmar.'
    : 'Comece com um nome e detalhe as etapas quando quiser.'}
  ><form onsubmit={save} novalidate>
    <Field
      label="Nome do projeto"
      bind:value={name}
      data-initial-focus
      maxlength={160}
    /><label class="journey-label"
      >Resultado que quero alcançar<textarea
        bind:value={vision}
        rows="3"
        maxlength="10000"
        placeholder="Como vou saber que este projeto deu certo?"
      ></textarea></label
    ><Field label="Data desejada (opcional)" type="date" bind:value={target} />
    <label class="journey-label"
      >Área (opcional)<select bind:value={area}>
        <option value="">Sem área</option>
        <option value="0">Geral</option>
        {#each areas as row (row.id)}<option value={String(row.id)}
            >{row.nome}{row.archived ? ' (arquivada)' : ''}</option
          >{/each}
      </select></label
    >
    <fieldset>
      <legend>Etapas (opcional)</legend>
      <div class="journey-stack">
        {#each stages as stage, index (stage.id)}<div
            class="project-stage-edit"
          >
            <Field
              label={`Etapa ${index + 1}`}
              bind:value={stage.title}
              maxlength={160}
            /><Button
              variant="quiet"
              aria-label={`Subir etapa ${index + 1}`}
              disabled={index === 0}
              onclick={() => {
                const copy = [...stages];
                [copy[index - 1], copy[index]] = [copy[index], copy[index - 1]];
                stages = copy;
              }}>↑</Button
            ><Button
              variant="quiet"
              aria-label={`Remover etapa ${index + 1}`}
              onclick={() => {
                stages = stages.filter((item) => item.id !== stage.id);
              }}>✕</Button
            >
            <details
              class="stage-more"
              open={!!(stage.date || stage.deliverable)}
            >
              <summary>Marco desta etapa</summary>
              <div>
                <Field
                  label="Data do marco"
                  type="date"
                  bind:value={stage.date}
                /><Field
                  label="O que fica pronto"
                  maxlength={200}
                  placeholder="Ex.: capítulo enviado"
                  bind:value={stage.deliverable}
                />
              </div>
            </details>
          </div>{/each}
      </div>
      <Button
        variant="secondary"
        onclick={() => {
          stages = [
            ...stages,
            { id: crypto.randomUUID(), title: '', date: '', deliverable: '' },
          ];
        }}>Adicionar etapa</Button
      >
    </fieldset>
    <Field
      label="Horas que faltam além das atividades (opcional)"
      hint="Para o que você ainda não detalhou. Cada atividade que criar depois desconta daqui."
      inputmode="decimal"
      maxlength={6}
      bind:value={extra}
    />
    {#if error}<p role="alert" class="journey-error">{error}</p>{/if}
    <footer>
      <Button
        variant="quiet"
        disabled={busy}
        onclick={() => {
          open = false;
        }}>Cancelar</Button
      ><Button type="submit" loading={busy}
        >{project ? 'Salvar projeto' : 'Criar projeto'}</Button
      >
    </footer>
  </form></Dialog
>

<style>
  .stage-more {
    grid-column: 1 / -1;
    flex: 1 1 100%;
  }
  .stage-more summary {
    min-height: 32px;
    padding: 4px 0;
    color: #9fd6c8;
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;
  }
  .stage-more div {
    display: grid;
    grid-template-columns: minmax(0, 11rem) minmax(0, 1fr);
    gap: 12px;
    padding: 4px 0 8px;
  }
  @media (max-width: 480px) {
    .stage-more div {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (pointer: coarse) {
    .stage-more summary {
      min-height: 44px;
      padding: 10px 0;
    }
  }
</style>
