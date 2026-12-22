<script lang="ts">
  import { gameLayer } from '$services/gameLayer';
  import '$lib/rpg-theme.css';
  import { guardUpdates, warnUnsaved } from './guardUpdates';
  import type { MissionStarter } from '$lib/content/experience';
  import { untrack, tick } from 'svelte';
  import type { MissedPolicy, Task, TaskRecurrence } from '$services/db';
  import { EFFORTS, effortDefinition, type Effort } from '$services/effort';
  import { calculateReward } from '$services/rewardService';
  import { createQuickTask } from '$services/journeyService';
  import type { JourneySnapshot } from '$services/journeyQuery';
  import Dialog from '$lib/ui/Dialog.svelte';
  import Button from '$lib/ui/Button.svelte';
  import Field from '$lib/ui/Field.svelte';
  import AreasDialog from './AreasDialog.svelte';
  import ScheduleFields from './ScheduleFields.svelte';
  import PlanningDetails from './PlanningDetails.svelte';
  import type { Planning } from '$services/productivityTypes';
  import { dateKey } from '$services/rewardService';
  import LineIcon from '$lib/ui/LineIcon.svelte';
  import ApprovedIcon from '$lib/ui/ApprovedIcon.svelte';
  import { routineRecurrenceLabel } from '$services/recurrence';
  import {
    draftRule,
    recurrenceDraft,
    sameRule,
    type RecurrenceDraft,
  } from '$services/recurrenceDraft';
  import { formatCalendar } from '$services/calendar';
  import {
    dayLabel,
    minutesLabel,
    parseCapture,
    type CaptureDraft,
  } from '$services/capture';
  import { areaIconKey } from '$services/areaIcons';
  let {
    open = $bindable(false),
    snapshot,
    oncreated,
    editTask,
    defaultProjectId,
    defaultStageId,
    starter,
    captured,
    defaultAreaId,
    defaultPlannedDate,
    routineContext,
    allowSaveAnother = true,
    initialSection = 'general',
  }: {
    /** Aba aberta ao editar. */
    initialSection?: 'general' | 'planning';
    defaultAreaId?: number;
    /** Data inicial de uma missão nova; '' deixa a missão sem dia. Padrão: hoje. */
    defaultPlannedDate?: string;
    routineContext?: { name: string; startDate: string; days: number[] };
    allowSaveAnother?: boolean;
    starter?: MissionStarter;
    captured?: CaptureDraft;
    open?: boolean;
    snapshot: JourneySnapshot;
    oncreated?: (id: number, plannedTime?: string | null) => void;
    editTask?: Task;
    defaultProjectId?: number;
    defaultStageId?: string | null;
  } = $props();
  const inheritedRoutine = $derived(
    routineContext ??
      snapshot.routines.find((row) => row.id === editTask?.routineId),
  );
  let steps = $state<{ id: string; label: string }[]>([]);
  let title = $state(''),
    description = $state(''),
    project = $state(''),
    projectStage = $state(''),
    area = $state('0'),
    error = $state('');
  let plannedDate = $state('');
  let someday = $state(false);
  let planning = $state<Planning>({});
  let recurrence = $state<RecurrenceDraft>(recurrenceDraft(null, dateKey()));
  let missed = $state('');
  let areasOpen = $state(false);
  let pinned = $state(false);
  let today = $state(true),
    busy = $state(false);
  let effort = $state<Effort | 'legacy'>('small');
  const uid = $props.id();
  const sections = [
    { id: 'general', label: 'Geral', icon: 'perfil' },
    { id: 'planning', label: 'Planejamento', icon: 'agenda' },
    { id: 'tracking', label: 'Acompanhamento', icon: 'progresso' },
    { id: 'details', label: 'Passos e detalhes', icon: 'missions' },
  ] as const;
  let section = $state<string>('general');
  let editor: HTMLDivElement;
  let smallScreen = $state(false);
  $effect(() => {
    if (!open) return;
    const screen = window.matchMedia('(max-width: 600px)');
    const sync = () => (smallScreen = screen.matches);
    sync();
    screen.addEventListener('change', sync);
    return () => screen.removeEventListener('change', sync);
  });
  $effect(() => {
    if (open && section && editor) editor.scrollTop = 0;
  });
  async function jumpTo(target: 'planning' | 'tracking') {
    section = target;
    await tick();
    document.getElementById(`${uid}-tab-${target}`)?.focus();
  }
  let initialGroups = $state<Record<string, string>>({});
  let savedNotice = $state('');
  let capturedText = $state(false);
  let confirmDiscard = $state(false);
  let keepEditing = $state<HTMLElement>();
  /** Esc, ✕ and Cancelar: close directly, or ask first when something was typed. */
  async function requestClose() {
    if (busy) return;
    if (confirmDiscard) {
      confirmDiscard = false;
      return;
    }
    if (!capturedText && !changed.length) {
      open = false;
      return;
    }
    confirmDiscard = true;
    await tick();
    keepEditing?.focus();
  }
  function groups() {
    return {
      general: JSON.stringify([title, area, description, effort]),
      planning: JSON.stringify([
        plannedDate,
        someday,
        recurrence,
        missed,
        planning.plannedTime,
        planning.importance,
        planning.deadline,
      ]),
      tracking: JSON.stringify([planning.estimatedMinutes, planning.tracking]),
      details: JSON.stringify([steps, project, projectStage, pinned]),
    };
  }
  // Numa rotina os dias são dela, mas "Café 7h30 15min" já diz hora e duração.
  let literal = $state(false);
  const readTitle = (text: string) =>
    routineContext && !editTask && !literal
      ? parseCapture(text, dateKey(), 'inbox', false, ['time', 'duration'])
      : null;
  const spoken = $derived.by(() => {
    const found = readTitle(title);
    return found?.tokens.length && found.title ? found : null;
  });
  const changed = $derived.by(() => {
    const current = groups();
    return sections.filter(
      (item) => current[item.id] !== initialGroups[item.id],
    );
  });
  async function addStep() {
    const id = crypto.randomUUID();
    steps = [...steps, { id, label: '' }];
    await tick();
    document.getElementById(id)?.focus();
  }
  function moveStep(index: number, direction: number) {
    const next = [...steps],
      target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    steps = next;
  }
  function tabsKey(event: KeyboardEvent) {
    if (
      ![
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Home',
        'End',
      ].includes(event.key)
    )
      return;
    event.preventDefault();
    const index = sections.findIndex((item) => item.id === section);
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? sections.length - 1
          : (index +
              (['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1) +
              sections.length) %
            sections.length;
    section = sections[next].id;
    document.getElementById(`${uid}-tab-${section}`)?.focus();
  }
  let saveAnother = $state(false);
  let requestId = $state('');
  let definitionRevision = 0;
  guardUpdates(() => open || busy);
  warnUnsaved(() => open && !busy && (capturedText || changed.length > 0));
  $effect(() => {
    if (open)
      untrack(() => {
        section = initialSection;
        savedNotice = '';
        confirmDiscard = false;
        const source = editTask ?? captured;
        title = source?.title ?? starter?.title ?? '';
        capturedText = !!captured?.title;
        steps = (editTask?.subtasks ?? starter?.steps ?? []).map((label) => ({
          id: crypto.randomUUID(),
          label,
        }));
        description = editTask?.description ?? '';
        error = '';
        project = String(source?.projectId ?? defaultProjectId ?? '');
        projectStage = editTask?.projectStageId ?? defaultStageId ?? '';
        area = String(source?.areaId ?? defaultAreaId ?? 0);
        someday = !!source?.someday;
        plannedDate = source
          ? (source.recurrence?.startDate ?? source.plannedDate ?? '')
          : (defaultPlannedDate ?? dateKey());
        recurrence = recurrenceDraft(
          source?.recurrence,
          editTask?.recurrence ? dateKey() : plannedDate || dateKey(),
        );
        missed = source?.missedPolicy ?? '';
        pinned = editTask?.pinned ?? false;
        planning = {
          plannedTime: source?.plannedTime,
          estimatedMinutes: source?.estimatedMinutes,
          importance: editTask?.importance,
          deadline: editTask?.deadline,
          tracking: editTask?.tracking,
        };
        today = true;
        requestId = crypto.randomUUID();
        saveAnother = false;
        literal = false;
        effort = editTask?.effort ?? (editTask ? 'legacy' : 'small');
        definitionRevision = editTask?.definitionRevision ?? 0;
        initialGroups = groups();
      });
  });
  const stages = $derived(
    snapshot.projects.find((item) => item.id === Number(project))?.stages ?? [],
  );
  const preview = $derived.by(() => {
    if (!snapshot.profile) return null;
    try {
      return calculateReward(
        effort === 'legacy'
          ? (editTask?.xp ?? 50)
          : effortDefinition(effort).xp,
        snapshot.profile,
        snapshot.mods,
        snapshot.buffs,
      );
    } catch {
      return null;
    }
  });
  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    if (!title.trim()) {
      error = 'Escreva um nome para a missão.';
      section = 'general';
      await tick();
      document.getElementById(`${uid}-title`)?.focus();
      return;
    }
    const start = plannedDate || dateKey();
    let rule: TaskRecurrence | null;
    try {
      rule = inheritedRoutine ? null : draftRule(recurrence, start);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'Confira a repetição.';
      section = 'planning';
      return;
    }
    // Sem mudança na regra, salvar não mexe nela (nem no fim, nem nos pulos).
    const keepsRule =
      !!editTask &&
      (!!editTask.routineId ||
        (!!editTask.recurrence && sameRule(rule, editTask.recurrence)));
    busy = true;
    error = '';
    // Snapshot what is being saved: with "save and create another" the user
    // may keep typing the next title while this one is still being written.
    const read = readTitle(title);
    const savedTitle = read?.title || title.trim();
    const plannedTime =
      planning.plannedTime ?? (read?.title ? read.plannedTime : null);
    const savedStepsDescription = { steps, description };
    const continuing = !editTask && saveAnother;
    if (continuing) {
      title = '';
      steps = [];
      description = '';
    }
    try {
      const id = await createQuickTask({
        ...planning,
        plannedTime,
        estimatedMinutes:
          planning.estimatedMinutes ??
          (read?.title ? read.estimatedMinutes : undefined),
        title: savedTitle,
        requestId,
        steps: savedStepsDescription.steps.map((step) => step.label),
        description: savedStepsDescription.description,
        projectId: project ? Number(project) : null,
        projectStageId: projectStage || null,
        areaId: Number(area),
        planToday: today,
        someday,
        plannedDate:
          keepsRule && editTask
            ? (editTask.plannedDate ?? null)
            : rule?.kind === 'frequency'
              ? null
              : plannedDate,
        pinned,
        recurrence: keepsRule ? undefined : rule,
        missedPolicy:
          inheritedRoutine || (editTask?.missedPolicy ?? '') === missed
            ? undefined
            : ((missed || null) as MissedPolicy | null),
        effort: effort === 'legacy' ? undefined : effort,
        editId: editTask?.id,
        expectedRevision: definitionRevision,
      });
      await oncreated?.(id, plannedTime);
      if (continuing) {
        // Preserve area, effort and schedule for fast planning of several
        // missions; whatever was typed meanwhile stays in the field.
        savedNotice = `Missão “${savedTitle}” criada. Pronta para a próxima.`;
        capturedText = false;
        section = 'general';
        requestId = crypto.randomUUID();
        saveAnother = false;
        const typed = { title, steps, description };
        title = '';
        steps = [];
        description = '';
        initialGroups = groups();
        ({ title, steps, description } = typed);
        await tick();
        document.getElementById(`${uid}-title`)?.focus();
      } else {
        open = false;
      }
    } catch (cause) {
      if (continuing && !title.trim() && !steps.length && !description) {
        title = savedTitle;
        ({ steps, description } = savedStepsDescription);
      }
      error =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível salvar. Seu rascunho continua aqui.';
      if (/meta|acompanhamento|duração/i.test(error)) section = 'tracking';
      else if (/projeto|etapa|passos/i.test(error)) section = 'details';
      else if (
        /data|recorrência|repetição|calendário|horário|dias|mês|meses/i.test(
          error,
        )
      )
        section = 'planning';
    } finally {
      busy = false;
    }
  }
</script>

<div class="rpg-theme">
  <Dialog
    bind:open
    dismissible={!busy}
    onrequestclose={requestClose}
    wide
    title={editTask ? 'Editar missão' : 'Uma nova missão'}
    description={editTask
      ? 'Ajuste o que precisa. Os demais valores continuam preservados.'
      : 'Só o nome é obrigatório. Você pode completar os detalhes depois.'}
  >
    <form class="quick-mission-form" onsubmit={submit} novalidate>
      {#if error}<p class="form-feedback form-error" role="alert">
          {error}
        </p>{/if}
      {#if savedNotice}<p class="form-feedback" role="status">
          {savedNotice}
        </p>{/if}
      <div class="mission-editor">
        <div
          class="editor-tabs"
          role="tablist"
          aria-label="Seções da missão"
          aria-orientation={smallScreen ? 'horizontal' : 'vertical'}
          tabindex="-1"
          onkeydown={tabsKey}
        >
          {#each sections as item (item.id)}<button
              type="button"
              role="tab"
              id={`${uid}-tab-${item.id}`}
              aria-controls={`${uid}-panel-${item.id}`}
              aria-selected={section === item.id}
              tabindex={section === item.id ? 0 : -1}
              onclick={() => (section = item.id)}
              ><ApprovedIcon name={item.icon} size={22} /><span
                >{item.label}</span
              >{#if editTask && changed.some((change) => change.id === item.id)}<span
                  class="changed-dot"
                  aria-hidden="true"
                  title="Alterações não salvas">•</span
                >{/if}</button
            >{/each}
        </div>
        <div class="editor-content" bind:this={editor}>
          <div
            role="tabpanel"
            tabindex="0"
            id={`${uid}-panel-general`}
            aria-labelledby={`${uid}-tab-general`}
            hidden={section !== 'general'}
          >
            <h3>Geral</h3>
            <Field
              label="O que você quer fazer?"
              id={`${uid}-title`}
              bind:value={title}
              data-initial-focus
              maxlength={160}
              placeholder="Ex.: fazer exercício físico"
            />
            {#if !editTask && !inheritedRoutine}
              <div class="plan-links">
                <button type="button" onclick={() => jumpTo('planning')}>
                  <LineIcon name="agenda" size={16} />
                  {recurrence.kind !== 'none'
                    ? 'Com repetição'
                    : plannedDate
                      ? dayLabel(plannedDate, dateKey())
                      : someday
                        ? 'Algum dia'
                        : 'Sem dia'}
                  {#if planning.plannedTime}
                    · {planning.plannedTime}{/if}
                </button>
                <button type="button" onclick={() => jumpTo('tracking')}>
                  <LineIcon name="horario" size={16} />
                  {planning.estimatedMinutes
                    ? minutesLabel(planning.estimatedMinutes)
                    : 'Definir duração'}
                </button>
              </div>
            {/if}
            {#if spoken}<p class="lmu-hint" aria-live="polite">
                Lido do nome: {spoken.title}{spoken.plannedTime
                  ? ` · às ${spoken.plannedTime}`
                  : ''}{spoken.estimatedMinutes
                  ? ` · ${minutesLabel(spoken.estimatedMinutes)}`
                  : ''}.
                <Button
                  size="s"
                  variant="quiet"
                  onclick={() => (literal = true)}>Usar só o texto</Button
                >
              </p>{/if}
            <div class="area-field">
              <label class="journey-label"
                >Área<select bind:value={area}
                  ><option value="0">Geral</option
                  >{#each snapshot.areas as item (item.id)}<option
                      value={String(item.id)}>{item.nome}</option
                    >{/each}</select
                ></label
              ><Button variant="secondary" onclick={() => (areasOpen = true)}
                >Gerenciar áreas</Button
              >
            </div>
            <p class="lmu-hint area-icon-preview">
              <ApprovedIcon
                name={areaIconKey(
                  { areaId: Number(area) },
                  snapshot.areas,
                  snapshot.profile?.generalAreaIconKey,
                )}
                size={26}
              />Ícone herdado da área.
            </p>
            <label class="journey-label"
              >Esforço desta missão<select bind:value={effort}
                >{#if editTask && !editTask.effort}<option value="legacy"
                    >Manter recompensa anterior ({editTask.xp} XP base)</option
                  >{/if}{#each EFFORTS as item (item.key)}<option
                    value={item.key}
                    >{item.label}{$gameLayer === 'completa'
                      ? ` · ${item.xp} XP / ${Math.floor(item.xp * 0.5)} Ouro base`
                      : $gameLayer === 'discreta'
                        ? ` · ${item.xp} XP base`
                        : ''}</option
                  >{/each}</select
              ></label
            >
            {#if preview}<p class="reward-preview" data-game="xp">
                <ApprovedIcon name="xp" size={24} /><span
                  >Prévia com seus bônus atuais<br /><strong
                    >+{preview.xp} XP<span data-game="loot">
                      <span>·</span> +{preview.gold} Ouro
                      <span>·</span>
                      +{preview.food} Comida</span
                    ></strong
                  ></span
                >
              </p>{/if}
            <label class="journey-label"
              >Descrição (opcional)<textarea
                bind:value={description}
                rows="3"
                maxlength="10000"
                placeholder="O que você quer realizar?"
              ></textarea></label
            >
          </div>
          <div
            role="tabpanel"
            tabindex="0"
            id={`${uid}-panel-planning`}
            aria-labelledby={`${uid}-tab-planning`}
            hidden={section !== 'planning'}
          >
            <h3>Planejamento</h3>
            <p class="section-hint">
              Escolha quando fazer a missão. A duração fica em Acompanhamento.
            </p>
            {#if inheritedRoutine}<div
                class="routine-inheritance"
                role="note"
                aria-label="Recorrência herdada da rotina"
              >
                <strong>Recorrência definida pela rotina</strong>
                <span
                  >{inheritedRoutine.name || 'Esta rotina'} · {routineRecurrenceLabel(
                    inheritedRoutine.days,
                  )}</span
                >
                <small
                  >A partir de {formatCalendar(
                    inheritedRoutine.startDate,
                  )}</small
                >
                <p>
                  Altere os dias na rotina. {routineContext
                    ? 'A recorrência e o vínculo serão aplicados ao salvar a rotina.'
                    : 'Esta missão acompanha o calendário da rotina.'}
                </p>
              </div>
            {:else}
              {#key requestId}<fieldset
                  disabled={!!editTask?.routineId}
                  class="calendar-fields"
                >
                  <legend class="sr-only">Calendário da missão</legend
                  ><ScheduleFields
                    bind:plannedDate
                    bind:draft={recurrence}
                    bind:missed
                    review={!!editTask?.reviewEnabled}
                    saved={editTask?.recurrence}
                    minutes={planning.estimatedMinutes}
                    taskId={editTask?.id}
                  />
                  {#if !plannedDate && recurrence.kind === 'none' && !editTask?.reviewEnabled}<label
                      class="journey-check"
                      ><input type="checkbox" bind:checked={someday} />Guardar
                      em Algum dia</label
                    >{/if}
                </fieldset>{/key}
              {#if editTask?.routineId}<p class="form-feedback">
                  Os dias desta missão são controlados pela rotina.
                </p>{/if}
            {/if}
            <PlanningDetails
              section="planning"
              bind:value={planning}
              legacy={!!editTask && !editTask.productivityVersion}
            />
          </div>
          <div
            role="tabpanel"
            tabindex="0"
            id={`${uid}-panel-tracking`}
            aria-labelledby={`${uid}-tab-tracking`}
            hidden={section !== 'tracking'}
          >
            <h3>Acompanhamento</h3>
            <p class="section-hint">
              Defina como acompanhar sua execução, se precisar.
            </p>
            <PlanningDetails
              section="tracking"
              stepCount={steps.filter((step) => step.label.trim()).length}
              onEditSteps={() => (section = 'details')}
              bind:value={planning}
              legacy={!!editTask && !editTask.productivityVersion}
            />
          </div>
          <div
            role="tabpanel"
            tabindex="0"
            id={`${uid}-panel-details`}
            aria-labelledby={`${uid}-tab-details`}
            hidden={section !== 'details'}
          >
            <h3>Passos e detalhes</h3>
            <p class="section-hint">
              Divida o trabalho e conecte esta missão aos seus projetos.
            </p>
            <div class="step-builder">
              <div class="step-heading">
                <h4>Passos da missão</h4>
                <span
                  >{steps.length}
                  {steps.length === 1 ? 'passo' : 'passos'}</span
                >
              </div>
              {#if !steps.length}<p class="lmu-hint">
                  Divida a missão em ações menores, se precisar.
                </p>{/if}
              <ol>
                {#each steps as step, index (step.id)}
                  <li>
                    <input
                      id={step.id}
                      aria-label={`Passo ${index + 1}`}
                      bind:value={step.label}
                      maxlength="500"
                      placeholder="O que fazer neste passo?"
                      onkeydown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          void addStep();
                        }
                      }}
                    />
                    <div class="step-controls">
                      <Button
                        variant="secondary"
                        aria-label={`Mover passo ${index + 1} para cima`}
                        disabled={index === 0}
                        onclick={() => moveStep(index, -1)}>↑</Button
                      ><Button
                        variant="secondary"
                        aria-label={`Mover passo ${index + 1} para baixo`}
                        disabled={index === steps.length - 1}
                        onclick={() => moveStep(index, 1)}>↓</Button
                      ><Button
                        variant="secondary"
                        aria-label={`Remover passo ${index + 1}`}
                        onclick={() => {
                          steps = steps.filter((item) => item.id !== step.id);
                        }}>✕</Button
                      >
                    </div>
                  </li>
                {/each}
              </ol>
              <div class="step-add-row">
                <Button variant="secondary" onclick={addStep}
                  >+ Adicionar passo</Button
                >
              </div>
              <p class="lmu-hint">
                A quantidade de passos não aumenta a recompensa total.
              </p>
            </div>
            <label class="journey-label"
              >Projeto<select
                bind:value={project}
                onchange={() => (projectStage = '')}
                ><option value="">Sem projeto</option
                >{#each snapshot.projects.filter((item) => item.status !== 'arquivado' || item.id === editTask?.projectId) as item (item.id)}<option
                    value={String(item.id)}>{item.name}</option
                  >{/each}</select
              ></label
            >
            {#if stages.length}<label class="journey-label"
                >Etapa do projeto<select bind:value={projectStage}
                  ><option value="">Sem etapa</option
                  >{#each stages as stage (stage.id)}<option value={stage.id}
                      >{stage.title}</option
                    >{/each}</select
                ></label
              >{/if}
            <label class="journey-check"
              ><input type="checkbox" bind:checked={pinned} />Fixar missão em
              destaque</label
            >
          </div>
        </div>
      </div>
      {#if confirmDiscard}<div
          class="discard-confirm"
          role="group"
          aria-labelledby={`${uid}-discard`}
        >
          <p id={`${uid}-discard`}>
            Descartar o que você preencheu? Nada foi salvo ainda.
          </p>
          <div>
            <button
              type="button"
              class="lmu-button lmu-button--secondary"
              bind:this={keepEditing}
              onclick={() => (confirmDiscard = false)}
              >Continuar editando</button
            ><button
              type="button"
              class="lmu-button lmu-button--quiet"
              onclick={() => {
                confirmDiscard = false;
                open = false;
              }}>Descartar</button
            >
          </div>
        </div>{/if}
      <footer>
        <Button variant="quiet" disabled={busy} onclick={requestClose}
          >Cancelar</Button
        >{#if !editTask && allowSaveAnother}<Button
            type="submit"
            variant="secondary"
            loading={busy}
            onclick={() => (saveAnother = true)}>Salvar e criar outra</Button
          >{/if}<Button
          type="submit"
          loading={busy}
          onclick={() => (saveAnother = false)}
          >{editTask ? 'Salvar missão' : 'Criar missão'}</Button
        >
      </footer>
    </form>
  </Dialog>
  <AreasDialog
    bind:open={areasOpen}
    {snapshot}
    oncreated={(id) => (area = String(id))}
  />
</div>

<style>
  .routine-inheritance {
    display: grid;
    gap: 8px;
    padding: 14px;
    border: 1px solid #a8874555;
    border-radius: 8px;
    background: #a7873516;
    color: #d8d3bd;
  }
  .routine-inheritance strong {
    color: #edce85;
  }
  .routine-inheritance small,
  .routine-inheritance p {
    color: #aebfae;
    font-size: 0.8rem;
  }
  .routine-inheritance p {
    margin: 4px 0 0;
  }

  .step-heading {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
  }
  .step-heading h4 {
    margin: 0;
    color: #edcf91;
    font-size: 1rem;
  }
  .step-heading span {
    font-size: 0.75rem;
    color: #afbdac;
  }
  .step-builder ol {
    list-style: none;
    padding: 0;
    display: grid;
    gap: 10px;
    margin: 0;
  }
  .step-builder {
    display: grid;
    gap: 12px;
  }
  .step-builder > p {
    margin: 0;
  }
  .step-add-row {
    padding-top: 4px;
  }
  .step-builder li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px;
    align-items: center;
  }
  .step-builder input {
    width: 100%;
    min-width: 0;
    background: #07171a;
    color: #e9e2cb;
    border: 1px solid #8d744a88;
    border-radius: 7px;
    padding: 10px 12px;
    font: inherit;
    font-size: 0.85rem;
  }
  .step-builder input:focus-visible {
    outline: 2px solid #e0b45b;
    outline-offset: 2px;
  }
  .step-controls {
    display: flex;
    gap: 4px;
  }
  .step-controls :global(button) {
    padding: 6px;
    min-width: 32px;
    min-height: 36px;
  }
  @media (max-width: 600px) {
    .step-builder li {
      grid-template-columns: minmax(0, 1fr);
    }
    .step-controls {
      grid-column: 1;
      justify-content: flex-end;
    }
  }

  .quick-mission-form {
    display: flex !important;
    flex-direction: column;
    gap: 12px !important;
    margin-top: 16px !important;
    min-height: 0;
    max-height: calc(90dvh - 160px);
    overflow: hidden;
  }
  .mission-editor {
    display: grid;
    grid-template-columns: minmax(11rem, 27%) minmax(0, 1fr);
    min-height: 0;
    grid-template-rows: minmax(0, 1fr);
    max-height: calc(90dvh - 220px);
  }
  .editor-tabs {
    display: flex;
    flex-direction: column;
    gap: 6px;
    border-right: 1px solid var(--lmu-line);
    padding-right: 12px;
    min-width: 0;
    overflow: auto;
  }
  .editor-tabs button {
    display: flex;
    gap: 9px;
    align-items: center;
    min-height: 43px;
    border: 1px solid transparent;
    border-radius: 9px;
    background: transparent;
    color: var(--lmu-muted);
    font: 500 0.875rem var(--lmu-font);
    text-align: left;
    padding: 8px;
    cursor: pointer;
    overflow-wrap: anywhere;
  }
  .editor-tabs button:hover {
    background: var(--lmu-raised);
    color: var(--lmu-text);
  }
  .editor-tabs button[aria-selected='true'] {
    background: color-mix(in srgb, var(--lmu-action) 10%, transparent);
    border-color: var(--lmu-border);
    color: var(--lmu-action);
    font-weight: 600;
  }
  .editor-tabs button:focus-visible {
    outline: 2px solid #edc36b;
    outline-offset: 2px;
  }
  .changed-dot {
    color: #eac16c;
    margin-left: auto;
  }
  .editor-content {
    overflow-y: auto;
    min-width: 0;
    min-height: 0;
    padding: 2px 10px 6px 20px;
    scroll-padding: 10px;
    scrollbar-gutter: stable;
  }
  .editor-content [role='tabpanel'] {
    display: grid;
    gap: 14px;
    grid-template-columns: minmax(0, 1fr);
  }
  .editor-content [role='tabpanel'][hidden] {
    display: none;
  }
  .editor-content h3 {
    font: 650 1.125rem/1.3 var(--lmu-font);
    color: var(--lmu-text);
    margin: 0;
  }
  .section-hint {
    margin: -4px 0 4px;
    font-size: 0.875rem;
    color: var(--lmu-muted);
  }
  .plan-links {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    margin-top: -5px;
  }
  .plan-links button {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 36px;
    border: 1px solid var(--lmu-control-line);
    border-radius: 9px;
    background: var(--lmu-bg);
    color: var(--lmu-text);
    padding: 6px 10px;
    font: 500 0.875rem var(--lmu-font);
    overflow-wrap: anywhere;
    cursor: pointer;
  }
  .plan-links :global(svg) {
    color: var(--lmu-positive);
  }
  .plan-links button:is(:hover, :focus-visible) {
    background: var(--lmu-raised);
  }
  .calendar-fields :global(.schedule-fields > legend) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .calendar-fields :global(.schedule-fields),
  .editor-content :global(.tracking-choice) {
    min-width: 0;
  }
  .editor-content :global(.tracking-choice label) {
    background: var(--lmu-bg);
    border-color: var(--lmu-line);
  }
  .editor-content :global(.tracking-choice label.chosen) {
    background: color-mix(in srgb, var(--lmu-positive) 8%, transparent);
    border-color: var(--lmu-positive);
  }
  .area-field {
    display: flex;
    align-items: end;
    gap: 8px;
  }
  .area-field label {
    flex: 1;
    min-width: 0;
  }
  .area-field :global(.lmu-button) {
    font-size: 0.875rem;
    padding: 8px;
    min-height: 48px;
  }
  .area-icon-preview {
    display: flex;
    align-items: center;
    gap: 7px;
    margin: -5px 0 0;
  }
  .reward-preview {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0;
    padding: 10px;
    background: #ad803414;
    border: 1px solid #9b7b3f40;
    border-radius: 6px;
    font-size: 0.76rem;
    color: #b7c4b2;
  }
  .reward-preview strong {
    color: #edce85;
    font-size: 0.86rem;
    font-weight: 500;
    line-height: 1.8;
  }
  .reward-preview strong span {
    color: var(--lmu-muted);
    padding: 0 3px;
  }
  .calendar-fields {
    border: 0;
    padding: 0;
    min-width: 0;
    margin: 0;
  }
  .discard-confirm {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
    margin: 0 0 10px;
    padding: 10px 12px;
    border: 1px solid var(--lmu-border, #70868b);
    border-radius: 10px;
    background: var(--lmu-raised, #24343a);
  }
  .discard-confirm p {
    margin: 0;
  }
  .discard-confirm div {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .discard-confirm .lmu-button {
    min-height: 44px;
  }
  footer {
    gap: 8px !important;
    flex-shrink: 0;
    padding: 12px 0 0 !important;
    border-top: 1px solid var(--lmu-line);
  }
  footer :global(.lmu-button) {
    font-size: 0.82rem;
    min-height: 40px;
    padding: 8px 13px;
  }
  .form-feedback {
    margin: 0;
    border: 1px solid #9c853f66;
    background: #aa86301a;
    padding: 9px 12px;
    border-radius: 5px;
    font-size: 0.82rem;
    color: #e2ce9c;
  }
  .form-error {
    border-color: #d3876b;
    color: #f3c0ab;
  }
  @media (max-width: 600px) {
    .quick-mission-form {
      gap: 10px !important;
    }
    .mission-editor {
      display: flex;
      flex-direction: column;
      min-height: 0;
      height: 460px;
      max-height: calc(90dvh - 270px);
    }
    .editor-tabs {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      flex-shrink: 0;
      gap: 4px;
      border-right: 0;
      border-bottom: 1px solid var(--lmu-line);
      padding: 4px 4px 8px;
      margin-bottom: 8px;
    }
    .editor-tabs button {
      min-height: 44px;
      justify-content: center;
      gap: 4px;
      padding: 6px 3px;
      font-size: 0.8125rem;
      text-align: center;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .editor-tabs :global(.approved-icon) {
      display: none;
    }
    .editor-content {
      padding: 0 4px 4px;
      scrollbar-gutter: auto;
    }
    .editor-content [role='tabpanel'] {
      gap: 10px;
    }
    footer {
      display: grid !important;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .plan-links button,
    footer :global(.lmu-button) {
      min-height: 44px;
    }
    .calendar-fields :global(.date-presets) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    footer :global(.lmu-button:last-child) {
      grid-column: 2;
      grid-row: 1;
    }
    footer :global(.lmu-button--secondary) {
      grid-column: 1/-1;
      grid-row: 2;
    }
  }
  @media (max-height: 640px), (max-width: 360px) {
    .quick-mission-form,
    .mission-editor {
      max-height: none;
      height: auto;
      overflow: visible;
    }
    .editor-content {
      overflow: visible;
    }
    .area-field {
      flex-wrap: wrap;
    }
    .area-field label {
      flex-basis: 100%;
    }
  }
</style>
