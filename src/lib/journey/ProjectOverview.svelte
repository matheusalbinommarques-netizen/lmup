<script lang="ts">
  // O topo da central: uma resposta em palavras e as medidas, separadas. O
  // total que falta nunca é comparado com o tempo de uma semana só.
  import { minutesLabel } from '$services/capture';
  import type { ProjectBoard } from '$services/projectBoard';
  import { plural, roughly } from './projectText';
  let { board }: { board: ProjectBoard } = $props();
  const summary = $derived(board.summary);
  const verdict = $derived.by(() => {
    const late = board.active.filter((row) => row.fit.state === 'past');
    const passed = !late.length
      ? ''
      : late.length === 1
        ? `O prazo de “${late[0].project.name}” já passou`
        : `${late.length} projetos já passaram do prazo`;
    const { short } = summary;
    const unsureShort = short.every((row) => row.provisional);
    if (short.length)
      return {
        tone: 'short',
        title:
          short.length > 1
            ? `${short.length} projetos ${unsureShort ? 'podem não caber' : 'não cabem'} até o prazo`
            : `“${short[0].name}” ${unsureShort ? 'pode não caber' : 'não cabe'} até o prazo`,
        text: `${
          short.length > 1
            ? `Tempo que falta: ${short
                .map((row) => `${row.name}, ${roughly(row.missing)}`)
                .join('; ')}.`
            : `Na ordem atual, o tempo livre que falta é ${roughly(short[0].missing)}.`
        } Mude a ordem, o prazo ou o que entra no projeto.`,
        extra: passed && `${passed}.`,
      };
    const dated = board.active.filter(
      (row) => row.deadline && row.effort.total && row.fit.state !== 'past',
    );
    if (dated.some((row) => row.fit.state === 'no-capacity'))
      return {
        tone: 'ask',
        title: 'Quanto tempo você tem por dia?',
        text: 'Com isso, cada prazo mostra se cabe no seu tempo. Sem isso, só o ritmo que ele pede.',
        extra: passed && `${passed}.`,
      };
    if (passed)
      return {
        tone: 'short',
        title: passed,
        text: 'Escolha um novo prazo ou encerre o projeto.',
        extra: '',
      };
    const crowded = dated.filter((row) => row.fit.displaced);
    if (crowded.length)
      return {
        tone: 'ask-plan',
        title:
          crowded.length === 1
            ? `“${crowded[0].project.name}” tem trabalho em dia cheio`
            : `${crowded.length} projetos têm trabalho em dia cheio`,
        text: 'Há tempo livre até o prazo, mas só se você mudar algo de dia. Nada muda sozinho.',
        extra: '',
      };
    const unsure = dated.filter((row) => row.fit.state === 'no-effort').length;
    const sure = dated.filter((row) =>
      ['fits', 'reserve'].includes(row.fit.state),
    ).length;
    const guess = dated.some((row) => row.fit.provisional);
    const margin = dated.filter((row) => row.fit.state === 'reserve').length;
    if (sure)
      return {
        tone: 'ok',
        title:
          sure === 1
            ? `O projeto com prazo ${guess ? 'parece caber' : 'cabe'} no seu tempo`
            : `Os ${sure} projetos com prazo ${guess ? 'parecem caber' : 'cabem'} no seu tempo`,
        text: [
          margin &&
            (margin === sure
              ? 'Só usando a sua margem.'
              : `${margin === 1 ? 'Um deles' : `${margin} deles`} só usando a sua margem.`),
          unsure &&
            `${unsure === 1 ? 'Outro tem' : `Outros ${unsure} têm`} prazo, mas nenhuma duração para calcular.`,
          guess && 'Falta duração ou tempo de algum dia para ter certeza.',
          !margin &&
            !unsure &&
            !guess &&
            'A conta segue a sua ordem e o que já está no plano.',
        ]
          .filter(Boolean)
          .join(' '),
        extra: '',
      };
    return {
      tone: 'plain',
      title: 'Nenhum prazo para comparar',
      text: 'Dê um prazo e durações a um projeto para saber se ele cabe no seu tempo.',
      extra: '',
    };
  });
</script>

<section class="overview" aria-label="Visão geral dos projetos ativos">
  <div class={`verdict ${verdict.tone}`}>
    <h2>{verdict.title}</h2>
    <p>{verdict.text}</p>
    {#if verdict.extra}<p>{verdict.extra}</p>{/if}
    {#if verdict.tone === 'ask'}<p>
        <a href="/config#capacidade">Informar meu tempo por dia</a>
      </p>{/if}
  </div>
  <dl class="measures">
    <div class="group">
      <div>
        <dt>Falta fazer, ao todo</dt>
        <dd>
          {minutesLabel(summary.effort.total)}
          {#if summary.effort.noDuration}<small
              >{plural(summary.effort.noDuration, 'atividade', 'atividades')} sem
              duração</small
            >{/if}
        </dd>
      </div>
      <div>
        <dt>Ainda sem dia</dt>
        <dd>
          {minutesLabel(summary.effort.undated)}
          {#if summary.effort.extra}<small
              >{minutesLabel(summary.effort.extra)} por detalhar</small
            >{/if}
        </dd>
      </div>
    </div>
    <div class="group">
      <div>
        <dt>Planejado em 7 dias</dt>
        <dd>
          {minutesLabel(summary.effort.week)}
          <small>só de projetos</small>
        </dd>
      </div>
      <div>
        <dt>Livre em 7 dias</dt>
        <dd>
          {#if summary.week}{minutesLabel(summary.week.left)}
            <small
              >de {minutesLabel(summary.week.available)}{summary.week
                .unknownDays
                ? `, ${plural(summary.week.unknownDays, 'dia', 'dias')} sem informar`
                : ' disponíveis'}</small
            >{:else}<span class="unset">Não informado</span>{/if}
        </dd>
      </div>
    </div>
  </dl>
</section>

<style>
  .overview {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr);
    gap: 16px 32px;
    align-items: center;
    padding: 18px 20px;
    border: 1px solid var(--lmu-line);
    border-radius: 10px;
    background: var(--lmu-surface);
  }
  .verdict {
    display: grid;
    gap: 6px;
  }
  .verdict h2 {
    margin: 0;
    font: 500 1.5rem/1.2 var(--lmu-display);
    color: #f1ead6;
    overflow-wrap: anywhere;
  }
  .verdict.short h2 {
    color: var(--lmu-danger);
  }
  .verdict p {
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.5;
    color: #c9d3cc;
    overflow-wrap: anywhere;
  }
  .verdict a {
    color: #d6e2db;
  }
  .measures {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
    margin: 0;
  }
  .group {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    padding-left: 16px;
    border-left: 1px solid var(--lmu-line);
  }
  dt {
    font-size: 0.8125rem;
    color: var(--lmu-muted);
  }
  dd {
    margin: 2px 0 0;
    font-size: 1.5rem;
    font-weight: 600;
    line-height: 1.25;
    font-variant-numeric: tabular-nums;
  }
  small {
    display: block;
    font-size: 0.75rem;
    font-weight: 400;
    line-height: 1.4;
    color: #c9d3cc;
  }
  .unset {
    font-size: 0.9375rem;
    font-weight: 400;
    color: var(--lmu-muted);
  }
  @media (max-width: 1180px) {
    .overview {
      grid-template-columns: minmax(0, 1fr);
    }
    .group:first-child {
      padding-left: 0;
      border-left: 0;
    }
  }
  @media (max-width: 620px) {
    .overview {
      padding: 14px;
    }
    .measures {
      grid-template-columns: minmax(0, 1fr);
      gap: 12px;
    }
    .group {
      padding: 12px 0 0;
      border-left: 0;
      border-top: 1px solid var(--lmu-line);
    }
    .verdict h2 {
      font-size: 1.375rem;
    }
    .group > div {
      display: grid;
      align-content: start;
    }
    dd {
      font-size: 1.125rem;
    }
  }
</style>
