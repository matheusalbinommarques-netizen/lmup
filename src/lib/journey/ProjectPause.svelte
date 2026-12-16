<script lang="ts">
  // Pausar: mostra antes o que muda de lugar. Com prazo, rotina e repetição só
  // mudam se a pessoa marcar.
  import type { HeroProject } from '$services/db';
  import {
    pauseProject,
    readPausePlan,
    undoProjectChange,
    type PauseInput,
    type PausePlan,
  } from '$services/projectCycle';
  import { addCalendarDays } from '$services/calendar';
  import { dayLabel } from '$services/capture';
  import Button from '$lib/ui/Button.svelte';
  import Dialog from '$lib/ui/Dialog.svelte';
  import Field from '$lib/ui/Field.svelte';
  import { guardUpdates } from './guardUpdates';
  import { newPlanId, type PlanUndo } from './planUndo';
  import { pausedText, plural, shortDate } from './projectText';
  let {
    project = $bindable(),
    today,
    ondone,
  }: {
    /** O projeto; definido abre, indefinido fecha. */
    project?: HeroProject;
    today: string;
    ondone: (undo: PlanUndo) => void;
  } = $props();
  const LISTED = 4;
  let open = $state(false),
    plan = $state.raw<PausePlan>(),
    to = $state<PauseInput['to']>('inbox'),
    deadline = $state<number[]>([]),
    routines = $state<string[]>([]),
    resumeOn = $state(''),
    error = $state(''),
    busy = $state(false),
    requestId = '';
  guardUpdates(() => open || busy);
  $effect(() => {
    const id = project?.id;
    if (id === undefined) return;
    plan = undefined;
    to = 'inbox';
    deadline = [];
    routines = [];
    resumeOn = error = '';
    requestId = newPlanId();
    open = true;
    void readPausePlan(id).then(
      (value) => (plan = value),
      () => (error = 'Não foi possível ler as atividades do projeto.'),
    );
  });
  $effect(() => {
    if (!open) project = undefined;
  });
  const names = (titles: string[]) =>
    titles.map((title) => `“${title}”`).join(', ');
  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (!project?.id || busy) return;
    busy = true;
    error = '';
    const id = requestId;
    try {
      const change = await pauseProject(project.id, {
        requestId: id,
        to,
        withDeadline: to === 'keep' ? [] : [...deadline],
        routines: [...routines],
        resumeOn: resumeOn || null,
      });
      open = false;
      ondone({
        id,
        text: pausedText(change, to),
        back: () => undoProjectChange(id),
      });
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível pausar.';
    } finally {
      busy = false;
    }
  }
</script>

<Dialog
  bind:open
  dismissible={!busy}
  title={`Pausar “${project?.name ?? ''}”?`}
  description="Ele sai dos ativos e libera tempo para os outros. Nada é apagado, e você retoma quando quiser."
  ><form class="pause" onsubmit={save}>
    {#if !plan && !error}<p>Lendo as atividades…</p>{/if}
    {#if plan}
      {#if plan.movable.length}<fieldset>
          <legend
            >{plural(
              plan.movable.length,
              'atividade tem dia',
              'atividades têm dia',
            )}</legend
          >
          <ul>
            {#each plan.movable.slice(0, LISTED) as task (task.id)}<li>
                <span>{task.title}</span><span
                  >{dayLabel(task.plannedDate!, today)}</span
                >
              </li>{/each}
            {#if plan.movable.length > LISTED}<li>
                <span>e mais {plan.movable.length - LISTED}</span>
              </li>{/if}
          </ul>
          <label
            ><input type="radio" bind:group={to} value="inbox" />Tirar do dia e
            deixar em Sem dia</label
          ><label
            ><input type="radio" bind:group={to} value="someday" />Mandar para
            Algum dia</label
          ><label
            ><input type="radio" bind:group={to} value="keep" />Manter nos dias</label
          >
        </fieldset>{:else}<p>
          Nenhuma atividade comum tem dia marcado{plan.withDeadline.length
            ? '.'
            : ', então nada muda de lugar.'}
        </p>{/if}
      {#if plan.withDeadline.length}<fieldset disabled={to === 'keep'}>
          <legend>Com prazo final, ficam no dia</legend>
          <p>Marque só o que também deve sair.</p>
          {#each plan.withDeadline as task (task.id)}<label
              ><input
                type="checkbox"
                bind:group={deadline}
                value={task.id!}
              /><span
                >{task.title}
                <small
                  >{dayLabel(task.plannedDate!, today)} · prazo {shortDate(
                    task.deadline!.slice(0, 10),
                    today,
                  )}</small
                ></span
              ></label
            >{/each}
        </fieldset>{/if}
      {#if plan.routines.length}<fieldset>
          <legend>Rotinas ligadas, continuam</legend>
          <p>Marque para pausar a rotina inteira. Ela volta com o projeto.</p>
          {#each plan.routines as routine (routine.key)}<label
              ><input
                type="checkbox"
                bind:group={routines}
                value={routine.routineId!}
              />{routine.title}</label
            >{/each}
        </fieldset>{/if}
      {#if plan.repeats.length}<p>
          Repetições continuam nos seus dias: {names(
            plan.repeats.map((item) => item.title),
          )}.
        </p>{/if}
      {#if plan.started.length}<p>
          Já começada fica no dia dela: {names(
            plan.started.map((item) => item.title),
          )}.
        </p>{/if}
      <Field
        label="Lembrar de retomar em (opcional)"
        hint="Só um lembrete em Projetos. Nada volta sozinho."
        type="date"
        min={addCalendarDays(today, 1)}
        bind:value={resumeOn}
      />
    {/if}
    {#if error}<p role="alert" class="journey-error">{error}</p>{/if}
    <footer>
      <Button variant="quiet" disabled={busy} onclick={() => (open = false)}
        >Cancelar</Button
      ><Button type="submit" loading={busy} disabled={!plan}
        >Pausar projeto</Button
      >
    </footer>
  </form></Dialog
>

<style>
  .pause {
    display: grid;
    gap: 16px;
  }
  .pause p {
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
  fieldset:disabled {
    opacity: 0.55;
  }
  legend {
    padding: 0 0 4px;
    font-weight: 600;
  }
  ul {
    display: grid;
    gap: 4px;
    margin: 0 0 6px;
    padding: 8px 12px;
    list-style: none;
    border-radius: 8px;
    background: #0c1a1d;
    font-size: 0.875rem;
  }
  li {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }
  li span:first-child {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  li span:last-child,
  small {
    color: var(--lmu-muted);
    font-size: 0.8125rem;
  }
  li span + span {
    flex: none;
  }
  label {
    display: flex;
    gap: 10px;
    align-items: center;
    min-height: 40px;
    overflow-wrap: anywhere;
    cursor: pointer;
  }
  label small {
    display: block;
  }
  label input {
    flex: none;
    width: 18px;
    height: 18px;
    margin: 0;
    accent-color: var(--lmu-action);
  }
  @media (pointer: coarse) {
    label {
      min-height: 44px;
    }
  }
</style>
