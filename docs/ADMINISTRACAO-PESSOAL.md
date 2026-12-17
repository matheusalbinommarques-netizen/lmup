# Administração pessoal: especificação e roadmap (07/12/2026)

Especificação da nova frente: tornar o LMUP excelente em direção, objetivos, projetos, rotinas, planejamento, execução, resultados e revisão, **com a camada de jogo Desligada**. O RPG continua na visão de longo prazo como camada complementar e fica parado nesta frente: Economia 2.0, G1–G15, expansão do Acampamento e assets novos.

- **Base:** `origin/main` 3158edc, produção `e02e056ac7a2b607` (schema 6).
- **Origem:** auditoria integral de 06/12/2026, guardada localmente em `.claude/auditoria-20261206/` (não versionada; os IDs `PRD-nnn`, `OP-nn` e `D-nn` vêm de lá).
- **Matriz rastreável:** [ADMINISTRACAO-PESSOAL-MATRIZ.md](ADMINISTRACAO-PESSOAL-MATRIZ.md), com as 13 decisões, os 62 achados e as 20 oportunidades, cada um com fase e tratamento.
- **Prévia da Fase 0/2:** [PREVIA-OBJETIVOS.md](PREVIA-OBJETIVOS.md), no branch `proto/previa-objetivos`, com objetivos em `localStorage` atrás de uma flag de build e sem tocar o IndexedDB.

Nada aqui autoriza merge, publicação, migração de dados pessoais ou a implementação definitiva do Objetivo antes de o autor avaliar a prévia.

## 1. Princípios como critérios de projeto

Toda proposta desta frente é conferida contra estes critérios. Um "não" bloqueia a proposta até ser justificado.

| #   | Princípio                       | Pergunta de verificação                                                                                                                                |
| --- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 5.1 | Produtividade antes do RPG      | Funciona e tem valor com a camada Desligada, sem XP, ouro ou progressão?                                                                               |
| 5.2 | Profundidade opcional           | Uma tarefa simples continua saindo em uma linha? O avançado fica sob demanda, nunca obrigatório?                                                       |
| 5.3 | Mostra, não manda               | O app sugere e explica, sem reordenar, mover ou decidir sozinho?                                                                                       |
| 5.4 | Esforço ≠ progresso ≠ resultado | A tela separa tempo dedicado, atividades concluídas e resultado alcançado? Nenhum é inferido do outro?                                                 |
| 5.5 | Vida não inteiramente medida    | Não há nota geral de vida, equilíbrio obrigatório nem meta universal? Ausência de registro aparece como "sem registro", não como zero nem negligência? |
| 5.6 | Descanso e liberdade            | Tempo livre não vira capacidade automaticamente? Abandonar ou mudar de prioridade não é punido?                                                        |
| 5.7 | Integração sem burocracia       | Os vínculos são opcionais? Uma missão sem objetivo, projeto ou rotina continua cidadã de primeira classe?                                              |
| 5.8 | Entrega incremental             | O lote entrega algo utilizável sozinho, sem depender de fases futuras?                                                                                 |

## 2. Modelo conceitual

### 2.1 Conceitos

| Conceito   | Definição                                           | Hoje no código                                                                                                                             | Muda?                                                                                          |
| ---------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Área       | Responsabilidade ou categoria contínua da vida      | Tabela `areas` (`Area`, `db.ts:98`), com `domain` opcional; Geral é o ID 0, e seu domínio fica em `profile.generalAreaDomain`              | Não. O domínio passa a ser editável no formulário da área (PRD-021)                            |
| Domínio    | Dimensão de reflexão da Roda da Vida                | `DomainKey` (`$lib/content/domains`); avaliações em `profile.lifeWheel`                                                                    | Não. Continua chegando pela área, sem classificação redundante                                 |
| Foco       | Escolha temporária do que merece atenção            | `profile.lifeWheel.focus[domain]` e intenção por domínio (`lifeWheelService.ts`)                                                           | Não. Objetivos podem aparecer no cartão do foco do domínio                                     |
| Objetivo   | Resultado, mudança ou direção desejada              | **Não existe**                                                                                                                             | **Novo** (D-01), primeiro na prévia, depois na Fase 2                                          |
| Projeto    | Atividades organizadas para um resultado delimitado | Tabela `projects` (`HeroProject`, `db.ts:339`): `status` planejando/em_andamento/concluido/pausado/arquivado, `vision`, `stages`, `areaId` | Vínculo com objetivo em `objectiveLinks` (§8.2.1); o ciclo de vida muda na Fase 4 (D-07, D-08) |
| Rotina     | Estrutura recorrente de atividades                  | Tabela `routines` (`Routine`, `productivityTypes.ts:62`): `days`, `entries`, `defaultAreaId`, `status`                                     | Vínculo em `objectiveLinks` (Fase 2); frequência e tipos na Fase 3 (D-11)                      |
| Missão     | Atividade executável                                | Tabela `tasks` (`Task`, `db.ts:124`), com `areaId`, `projectId`, `routineId` e `recurrence`                                                | Vínculo direto em `objectiveLinks` só quando não tem projeto nem rotina                        |
| Ocorrência | Realização planejada ou registrada numa ocasião     | Tabela `occurrences` (id = tarefa + data de origem), com cópia de `areaId` e `projectId`; mais `executionRecords`                          | Não muda. É a estrutura canônica e continua sendo a única fonte de esforço                     |

### 2.2 Relacionamentos

Todos os vínculos são opcionais (5.7). A cardinalidade é a da primeira versão; ampliar exige evidência de uso.

| De → Para          | Cardinalidade | Onde fica o vínculo                                                                              | Navegação nos dois sentidos                                                         |
| ------------------ | ------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Área → Domínio     | N : 0..1      | `area.domain` (existe)                                                                           | Roda → áreas do domínio; área → domínio                                             |
| Objetivo → Área    | N : 0..1      | `objective.areaId`                                                                               | Área → seus objetivos; o objetivo mostra a área e, por ela, o domínio               |
| Projeto → Objetivo | N : 0..1      | `objectiveLinks` (`kind: 'project'`), §8.2.1                                                     | Objetivo lista projetos; o projeto mostra "Serve a: objetivo" como link             |
| Rotina → Objetivo  | N : 0..1      | `objectiveLinks` (`kind: 'routine'`)                                                             | Objetivo lista rotinas; a rotina mostra o objetivo                                  |
| Missão → Objetivo  | N : 0..1      | Herdado do projeto ou da rotina; direto (`objectiveLinks`, `kind: 'task'`) só para missão avulsa | Objetivo lista as próximas ações; a missão mostra a cadeia projeto → objetivo       |
| Missão → Projeto   | N : 0..1      | `task.projectId` (existe)                                                                        | Já existe; o nome do projeto na missão vira link (PRD-056)                          |
| Foco → Objetivo    | derivado      | foco do domínio da área do objetivo                                                              | O cartão do foco lista objetivos e projetos do domínio; o objetivo mostra "em foco" |

**Regras:**

- Uma missão de projeto não recebe vínculo próprio com objetivo: o vínculo vem do projeto, para não haver dois caminhos que possam divergir.
- **Um objetivo não tem sub-objetivos** na primeira versão (sem hierarquia ilimitada, Fase 2).
- **O esforço segue o vínculo atual:** o tempo e as conclusões de um objetivo são calculados na leitura, a partir das ocorrências dos projetos, rotinas e missões ligados agora. Reatribuir um projeto move o esforço passado com ele. É simples e honesto, desde que a tela diga isso. A alternativa, fixar o vínculo na ocorrência, está nas decisões técnicas (§9).

### 2.3 Campos do Objetivo

Só o nome é obrigatório. Todo o resto aparece sob demanda, recolhido em "Mais detalhes".

| Campo                                | Tipo                                                        | Observação                                                                                          |
| ------------------------------------ | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `id`                                 | string (UUID)                                               | Mesmo padrão de `routines`                                                                          |
| `name`                               | texto, até 160                                              | Mesmo limite de `REGISTERED_TITLE_LIMIT`                                                            |
| `kind`                               | `finito` · `continuo`                                       | Contínuo não tem fim ("dormir melhor"); finito pode ser concluído                                   |
| `areaId`                             | número ou ausente                                           | 0 é Geral                                                                                           |
| `why`                                | texto opcional                                              | Motivo (autoconcordância)                                                                           |
| `outcome`                            | texto opcional                                              | Resultado esperado                                                                                  |
| `successCheck`                       | texto opcional                                              | Como vou saber; critério qualitativo                                                                |
| `targetDate`                         | data opcional                                               | Nunca obrigatória                                                                                   |
| `indicators`                         | lista opcional de `{id, name, unit?, target?, direction?}`  | Quantitativos; sem porcentagem obrigatória                                                          |
| avaliações                           | tabela `objectiveReviews` (§8.2.1)                          | Registro manual de resultado; `assessment` = alcançado · avançou · igual · recuou (prévia aprovada) |
| `status`                             | `ativo` · `pausado` · `alcancado` · `deixado` · `arquivado` | "Deixado" é abandono consciente, sem punição (5.6)                                                  |
| `createdAt`, `updatedAt`, `revision` | datas e número                                              | Concorrência entre abas, como em projetos                                                           |

## 3. Ciclo e fluxos principais

O ciclo é: Direção → Objetivos → Projetos e rotinas → Planejamento → Execução → Resultados → Revisão e ajuste. Cada fluxo aceita entrar em qualquer etapa (5.7).

| Fluxo                         | Passos mínimos                                                                                                                                                                                                         | Fase |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| F-A Criar objetivo            | Evolução › Objetivos › "Novo objetivo" › nome › salvar (1 campo). "Mais detalhes" abre área, motivo, critério, prazo e indicadores                                                                                     | 0, 2 |
| F-B Objetivo → projeto        | No objetivo, "Ligar projeto" escolhe um existente ou cria um novo já ligado (o nome sugerido vem do objetivo; a área é herdada)                                                                                        | 0, 2 |
| F-C Objetivo → rotina         | No objetivo, "Ligar rotina" escolhe uma existente ou cria uma nova                                                                                                                                                     | 0, 2 |
| F-D Planejar                  | Na Semana, a próxima ação do projeto ligado aparece no painel "Para planejar"; arrastar ou usar o botão de dia (comportamento atual)                                                                                   | 2    |
| F-E Executar                  | Hoje › execução atual (Lote 3), sem mudanças; a linha mostra a cadeia "projeto · objetivo" em texto discreto                                                                                                           | 2    |
| F-F Ver avanço                | O objetivo mostra em blocos separados: **Esforço** (tempo registrado e conclusões, últimas 4 semanas), **Progresso** (etapas de projeto concluídas e frequência de rotina) e **Resultado** (últimos registros manuais) | 2    |
| F-G Avaliar e ajustar         | No objetivo, "Registrar resultado" (indicador ou avaliação com nota) e "Ajustar" (mudar prazo, pausar, marcar alcançado ou deixado, ligar ou desligar projetos)                                                        | 2    |
| F-H Revisão semanal integrada | O passo 2 ganha "objetivos e projetos": parados, sem próxima ação, capacidade da próxima semana                                                                                                                        | 5    |
| F-I Revisão estratégica       | Opcional, aberta pelo usuário ou numa periodicidade escolhida; percorre focos, objetivos e resultados                                                                                                                  | 5    |

## 4. Responsabilidade das telas

Os quatro destinos ficam (decisão fechada do Dia único). Mudar a navegação exige evidência e prévia.

| Destino  | Responde a                                     | Contém                                                                                                                                                             | Não deve                                                                        |
| -------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Hoje     | "O que faço agora e cabe no meu dia?"          | Plano do dia, próximas ações, motivo da prioridade (Fase 4), capacidade (Fase 3), execução e retomada, replanejamento simples, sinal de cronômetro ligado (Fase 1) | Virar painel de indicadores; mostrar objetivos inteiros                         |
| Missões  | "Onde está cada coisa e quando acontece?"      | Captura, Caixa, Lista, Rotinas, Semana, recorrências, organização                                                                                                  | Guardar direção ou análise                                                      |
| Evolução | "Para onde vou, o que avançou e o que ajusto?" | Áreas e domínios (Roda), focos, **Objetivos** (novo), Projetos, Resultados, Controle (indicadores de produtividade vindos de Meu progresso, Fase 1), revisões      | Virar página sem fim (PRD-036): cada seção resume e leva ao detalhe             |
| Jornada  | "E o jogo?"                                    | RPG atual                                                                                                                                                          | Crescer nesta frente; aparecer no fluxo de produtividade com a camada Desligada |

## 5. Decisões D-01 a D-13 (resolvidas pelo autor em 07/12/2026)

Estas decisões substituem as recomendações preliminares da auditoria e não são reabertas. A coluna "Consequência" diz o que esta especificação faz com cada uma.

| ID   | Decisão                                                                                                                                                                                                                            | Consequência na especificação                                                                                                 | Fase         |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------ |
| D-01 | Objetivo é entidade leve, distinta de Projeto e Foco; só o nome é obrigatório; aceita objetivo quantitativo, qualitativo, contínuo ou finito; sem porcentagem nem prazo obrigatórios                                               | §2.3; validar na prévia (Fase 0) e numa primeira fatia (Fase 2) antes de migrar o banco pessoal                               | 0, 2         |
| D-02 | Manter a revisão semanal e integrá-la a objetivos, projetos, focos e capacidade; revisão estratégica opcional depois; nenhum ritual novo obrigatório                                                                               | F-H e F-I                                                                                                                     | 5            |
| D-03 | Cumprir a promessa da Desligada; esconder indicadores, recompensas, ações e destinos do jogo; preservar dados do RPG; separar indicadores; a arte pode ficar se não prejudicar                                                     | §7: itens de vazamento e de separação de indicadores                                                                          | 1            |
| D-04 | Cartão "Próxima missão" só com finalidade: explicar por que a atividade merece atenção; se continuar redundante, integrar à lista                                                                                                  | Avaliado na prévia; decisão final junto das sugestões                                                                         | 0, 4         |
| D-05 | Sugestões explicáveis e opcionais, com regras determinísticas e sem pontuação de falsa precisão; nunca reordenar sozinho                                                                                                           | Reaproveitar `recommendations` (hoje só na Agenda); o motivo vem em texto ("prazo amanhã", "serve ao foco Saúde")             | 4            |
| D-06 | Disponibilidade por dia da semana e exceções; somar rotinas, avulsas e projetos sem duplicar; separar estimada, registrada e sem estimativa; manter o fallback de 15 min sinalizado; margem opcional; tempo livre não é capacidade | Fase 3; base: `profile.dayHours` (lote 7) e a contagem de `inbox.ts:85-101`                                                   | 3            |
| D-07 | Projeto pausado sai de "ativos"; ao pausar, o usuário escolhe o destino das atividades futuras (manter, Sem dia, Algum dia ou outro destino suportado)                                                                             | Corrige `evolution.ts:46` (pausado em `ACTIVE`); o diálogo de pausar ganha a escolha                                          | 4            |
| D-08 | Distinguir conclusão, abandono e arquivamento; resultado, motivo e aprendizado opcionais; concluir sem exigir todas as atividades; percentual não é sucesso; bônus e estornos só com especificação técnica própria                 | Fase 4; o texto de reabrir (PRD-009) é corrigido já na Fase 1, sem tocar regra de bônus                                       | 1 (texto), 4 |
| D-09 | Nenhum limite rígido de focos; aviso opcional e consistente, de preferência ligado à capacidade                                                                                                                                    | Na Fase 1 os textos param de se contradizer ("até 2" × "até 3"); o aviso ligado à capacidade vem depois da Fase 3             | 1 (texto), 5 |
| D-10 | Manter a interpretação da captura; mostrar a data completa, com ano, antes de confirmar data ambígua ou levada ao ano seguinte; correção simples                                                                                   | Fase 1, sem mudar `capture.ts:99-107`                                                                                         | 1            |
| D-11 | Distinguir cinco tipos de recorrência (dia específico, adiável, hábito, meta de frequência, obrigação com prazo); mensal e intervalos conforme viabilidade; preservar atividade + ocorrência; especificar o não concluído          | Fase 1: mostrar a origem da ocorrência herdada (sem mudar a regra); Fase 3: tipos                                             | 1, 3         |
| D-12 | Cormorant só em títulos e ornamentos, respeitando os 22 px; texto operacional na fonte de interface; tokens progressivos                                                                                                           | Componentes base na Fase 1; consolidação na Fase 6                                                                            | 1, 6         |
| D-13 | O autor é o usuário principal; prévias, cenários sintéticos e uso próprio; 3 a 5 pessoas quando possível, sem bloquear; nota de agente não é validação humana                                                                      | Toda fase fecha com prévia avaliada pelo autor; o roteiro da auditoria (`13-roadmap-candidato.md`) vale quando houver pessoas | Todas        |

## 6. Roadmap revisado

### 6.1 Reconciliação com os lotes candidatos da auditoria

| Lote da auditoria            | Para onde foi                                                                        | Mudança principal                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| A · Correções de confiança   | Fase 1, mais PRD-029, -032, -039, -053, -054, -058, -063, -064 e -069                | Igual em espírito; os riscos de integridade ficam separados dos cosméticos (§7) |
| B · Desligada de verdade     | Fase 1 (vazamentos e separação dos indicadores) e Fase 5 (controle completo)         | D-03 resolvida: a arte pode ficar                                               |
| C · Decidir o dia            | Fase 3 (capacidade) e Fase 4 (sugestões, cartão)                                     | Capacidade por dia da semana (D-06), não só a janela única                      |
| D · Direção que puxa o dia   | Fase 2, agora com Objetivo próprio, e Fase 5                                         | A versão "só derivada" virou complemento da entidade                            |
| E · Retomar e fechar o ciclo | Fase 5; destravar sem perder o passo entra parcialmente na Fase 1 (PRD-024)          | —                                                                               |
| F · Projetos com decisão     | Fase 4                                                                               | Pausar com destino e concluir/abandonar decididos (D-07, D-08)                  |
| G · Objetivo leve            | **Antecipado:** Fase 0 (prévia) e Fase 2 (primeira fatia)                            | Era o último e esperava validação externa; D-13 tirou o bloqueio                |
| H · Design system            | Distribuído: componentes base na Fase 1, refino em cada fase, consolidação na Fase 6 | Reduzir cores ou fontes não é meta por si                                       |

### 6.2 Fases

| Fase | Entrega utilizável                                                                                                                                                                         | Depende de                             | Toca dados?                                                                     | Portões                                    |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------ |
| 0    | Esta especificação, a matriz e a prévia navegável de objetivos, projetos, rotinas e planejamento                                                                                           | Auditoria                              | Não (prévia em `localStorage`, sob flag)                                        | Autor avalia a prévia                      |
| 1    | Confiabilidade, Desligada cumprida, indicadores de produtividade fora da página de XP, componentes base                                                                                    | —                                      | Só comportamento; nenhuma migração                                              | Prévia das telas alteradas; PR por assunto |
| 2    | Primeira fatia integrada: objetivo → área → projeto e rotina → semana → Hoje → avanço → avaliação                                                                                          | Fase 0 aprovada; Fase 1 (PRD-004)      | **Sim:** tabelas novas do Objetivo (schema 7, §8.2)                             | Prévia; aprovação específica da migração   |
| 3    | Rotinas e capacidade: tipos de recorrência, frequência semanal, mensal, disponibilidade por dia, carga, exceções                                                                           | Fase 2 (vínculo rotina → objetivo)     | **Sim:** campos de recorrência e disponibilidade                                | Prévia; aprovação da migração              |
| 4    | Projetos e prioridades: visão consolidada, comparação, ciclo de vida, marcos opcionais, sugestões explicáveis, excesso de compromisso                                                      | Fase 3 (capacidade, para o "excede")   | Sim: estados de projeto e marcos; bônus e estornos só com especificação própria | Prévia; aprovação técnica                  |
| 5    | Controle e melhoria: esforço, progresso e resultado; dedicação por área; revisão semanal integrada; revisão estratégica; retomada; destravar                                               | Fases 2–4                              | Pouco (registros de revisão)                                                    | Prévia                                     |
| 6    | Refino e validação: design system, navegação, acessibilidade (leitor de tela, zoom 200%, alto contraste), busca, primeiro uso, desempenho, offline, histórico longo, testes de usabilidade | Ao longo de todas, com fechamento aqui | Não                                                                             | Prévia; testes                             |
| 7    | RPG                                                                                                                                                                                        | Produtividade consolidada              | —                                                                               | Adiada                                     |

Cada fase fecha com: os cenários P0 relevantes reexecutados sobre perfis sintéticos (§10), o ESTADO atualizado e a matriz com status.

### 6.3 Oportunidades por fase

| Prioridade do autor      | OP    | Nome                                     | Fase                                             |
| ------------------------ | ----- | ---------------------------------------- | ------------------------------------------------ |
| Essencial                | OP-01 | Objetivos próprios                       | 0 (prévia), 2                                    |
| Essencial                | OP-02 | Objetivos, projetos e rotinas integrados | 2                                                |
| Essencial                | OP-03 | Capacidade                               | 3                                                |
| Essencial                | OP-05 | Indicadores independentes do RPG         | 1 (separação), 5 (controle)                      |
| Essencial                | OP-07 | Comparar projetos                        | 4                                                |
| Essencial                | OP-09 | Esforço, progresso e resultado           | 2 (por objetivo, mínimo), 5                      |
| Essencial                | OP-13 | Frequência flexível                      | 3 (vínculo com objetivo já na 2)                 |
| Essencial                | OP-19 | Durabilidade dos dados                   | 1                                                |
| Alta                     | OP-04 | Recomendações explicáveis                | 4                                                |
| Alta                     | OP-06 | Áreas para reflexão, sem julgamento      | 5                                                |
| Alta                     | OP-08 | Ciclo de vida dos projetos               | 4                                                |
| Alta                     | OP-10 | Revisão integrada                        | 5                                                |
| Alta                     | OP-11 | Retomada                                 | 5                                                |
| Alta                     | OP-12 | Destravar                                | 1 (não perder o passo), 5                        |
| Alta                     | OP-14 | Distribuição opcional de dedicação       | 5                                                |
| Alta                     | OP-15 | Marcos                                   | 4                                                |
| Alta                     | OP-17 | Recorrência mensal                       | 3                                                |
| Posterior / condicionada | OP-16 | Fechamento diário                        | Depois da 5, se o uso mostrar sobras sem destino |
| Posterior / condicionada | OP-18 | Busca global                             | 6                                                |
| Posterior / condicionada | OP-20 | Método no primeiro uso                   | 6, depois de o modelo estabilizar                |

## 7. Fase 1 em detalhe

**Separação.** Os itens **I** são riscos de integridade ou de confiança nos dados: exigem testes de consistência, duplicação e reversão (AGENTS.md). Os itens **C** são de clareza ou cosméticos.

**Nenhum item migra dados.** Os que mudam comportamento de gravação só afetam registros novos; nenhum registro existente é corrigido automaticamente.

Os itens marcados "prévia" passam pelo portão de interface.

| ID                              | Tipo | Comportamento atual (código conferido em 3158edc)                                                                                                                                                                                                                      | Comportamento esperado                                                                                                                                                                                                                                                                            | Critério de aceitação testável                                                                                                                                                                                                                                  | Exige                                 |
| ------------------------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| PRD-090                         | I    | `occurrenceService.ts:110` chama `validatePlanning` ao materializar; um campo inválido lança erro que sobe até a tela de falha de `+layout.svelte:85-95` ("Não foi possível abrir seus dados", só "Tentar novamente"); Configurações e a exportação ficam inacessíveis | A materialização isola o registro inválido (pula, sem alterar), o app abre e um aviso diz quantos registros não puderam ser lidos, com "Exportar backup". Se a abertura ainda falhar, a tela de falha oferece "Exportar dados" (a exportação lê as tabelas cruas, `backupDataService.ts:796-824`) | Semeador sintético com uma tarefa de planejamento inválido: o app abre, o Hoje mostra as válidas, o aviso aparece, a exportação contém o registro inválido **byte a byte igual** ao gravado; nenhum registro muda (comparação antes/depois de todas as tabelas) | Testes de não alteração; sem migração |
| PRD-004                         | I    | `ProjectDetail.svelte:270-274` monta `QuickCreate` sem `defaultAreaId`; `QuickCreate.svelte:173` cai em 0 (Geral); `:64` liga "para hoje" por padrão e `:176` põe a data de hoje                                                                                       | Missão criada no projeto herda a área do projeto (Geral se o projeto não tiver área) e nasce **sem dia**, salvo escolha explícita                                                                                                                                                                 | Projeto da área X: a missão nova tem `areaId = X`, `plannedDate` vazio e não aparece no Hoje; aparece no projeto e em Sem dia; criação fora do projeto continua igual                                                                                           | —                                     |
| PRD-091                         | I    | O cronômetro vive no `localStorage` por missão (`executionTimer.ts:92-109`) e só a `ExecutionScreen` o lê; concluir pela linha do Hoje ignora o tempo medido e deixa o cronômetro contando                                                                             | Concluir pela linha com o cronômetro ligado registra o tempo medido como na execução e desliga o cronômetro; desfazer devolve o estado anterior                                                                                                                                                   | Cronômetro com 5 min; concluir pela linha → registro de execução com ~5 min, cronômetro removido; duplo clique não gera dois registros; desfazer volta ao estado anterior; a duração registrada não altera recompensa                                           | Testes de duplicação e reversão       |
| PRD-013                         | C    | O Hoje não indica cronômetro ligado; "← Dia" não pausa ("Pular para depois" pausa)                                                                                                                                                                                     | A linha da missão mostra um marcador discreto "cronômetro ligado · mm:ss" que leva de volta à execução; "← Dia" mantém o cronômetro (intencional) e agora visível                                                                                                                                 | Ligar, voltar ao Dia: o marcador aparece e atualiza; recarregar mantém                                                                                                                                                                                          | Prévia (marcador)                     |
| PRD-051                         | I    | `LifeWheel.svelte:106-125` preenche o rascunho com as 10 notas atuais e envia todas as não vazias; `saveCheckin` (`lifeWheelService.ts:100-124`) grava todas; o histórico passa a mostrar "(antes X)" igual ao atual                                                   | Grava só as áreas alteradas nesta avaliação (ou confirmadas explicitamente); "(antes X)" só quando houver nota anterior diferente                                                                                                                                                                 | Mudar 1 de 10: o check-in novo tem 1 nota; as outras 9 não mostram "(antes X)"; check-ins antigos intactos                                                                                                                                                      | Sem reparo do histórico existente     |
| PRD-014                         | I    | `dailyPlanningService.ts:183-188` só acrescenta o dia a `removedFromDays` (e `:84-87` usa `skippedDate` nas repetições); `plannedDate` continua, e a missão some de Hoje, Semana e Sem dia                                                                             | Missão avulsa removida de hoje vai para **Sem dia** (planejamento limpo), com aviso "Foi para Sem dia · Desfazer"; recorrente: só a ocorrência de hoje é pulada, e o aviso diz quando volta                                                                                                       | Avulsa removida aparece em Sem dia e na Lista sem "Planejada para hoje"; desfazer restaura data e posição; recorrente reaparece no próximo dia programado; auditoria gravada                                                                                    | Testes de reversão                    |
| PRD-015                         | I    | Arquivar (`taskRemoval.ts:201-206`) marca `archived`, `planningPaused`, solta a rotina; não existe restaurar; a revisão promete "Dá para restaurar depois" (`WeeklyReview.svelte:707`, `:755`)                                                                         | "Restaurar" na missão arquivada: volta como ativa, sem dia; o vínculo com a rotina não volta automaticamente (aviso diz isso); o histórico fica                                                                                                                                                   | Arquivar e restaurar: a missão reaparece na Lista e em Sem dia, com conclusões anteriores preservadas; restaurar duas vezes não duplica                                                                                                                         | Testes de duplicação                  |
| PRD-016                         | I    | Nota salva com espera de 600 ms; `notesSaving` desabilita Concluir (`ExecutionScreen.svelte:313-345`); o clique se perde                                                                                                                                               | Concluir aguarda o salvamento da nota e conclui; o clique nunca se perde                                                                                                                                                                                                                          | Digitar e clicar em Concluir em menos de 100 ms: conclui, e a nota fica salva; um clique só gera uma conclusão                                                                                                                                                  | —                                     |
| PRD-069                         | I    | Recarregar descarta a edição de missão sem aviso; Esc e Cancelar pedem confirmação (`protectMutation.ts:19` existe, mas o formulário de missão não está protegido; conferir)                                                                                           | Edição não salva pede confirmação ao sair ou recarregar                                                                                                                                                                                                                                           | Editar o título e recarregar: o navegador pede confirmação                                                                                                                                                                                                      | —                                     |
| PRD-039                         | I    | Persistência do armazenamento só pelo botão do painel PWA (`PwaPanel.svelte:91-96`)                                                                                                                                                                                    | Pedir `navigator.storage.persist()` automaticamente na primeira gravação com conteúdo; o painel continua mostrando o estado                                                                                                                                                                       | Perfil novo com 1 missão: `persisted()` é consultado e pedido uma vez; recusa do navegador não gera erro nem repetição                                                                                                                                          | —                                     |
| PRD-064                         | I/C  | A recusa de backup não diz o item nem dá saída                                                                                                                                                                                                                         | A mensagem nomeia tabela e campo do primeiro erro e sugere "Exportar os dados atuais antes"                                                                                                                                                                                                       | Backup sintético inválido: a mensagem contém tabela e campo; nada é importado                                                                                                                                                                                   | —                                     |
| PRD-023                         | C    | "Continuar: próxima" (`ProjectDetail.svelte:174`) abre missão futura sem Iniciar nem Concluir                                                                                                                                                                          | Missão futura mostra "Fazer agora" (planeja para hoje e abre a execução) ou Concluir                                                                                                                                                                                                              | Do projeto, "Continuar" com a próxima no dia 10: conclusão em até 3 ações                                                                                                                                                                                       | —                                     |
| PRD-024                         | C    | "Dividir em passo menor" (`WeeklyReview.svelte:626`, `:747`) sai da revisão, que volta ao passo 1                                                                                                                                                                      | Voltar da missão retoma o mesmo passo da revisão; os passos aparecem na página da missão                                                                                                                                                                                                          | Revisão no passo 3 → dividir → voltar: continua no passo 3, com o item atualizado                                                                                                                                                                               | —                                     |
| PRD-025                         | C    | `operationalPlanning.ts:7-30` mantém o ciclo aberto até 7 dias; o Hoje mostra "07:05 · passou" sem a origem                                                                                                                                                            | Regra mantida (D-11); a linha diz a origem: "de sex 4/12"                                                                                                                                                                                                                                         | Recorrente de dias úteis não feita na sexta: no domingo aparece com "de sex"                                                                                                                                                                                    | —                                     |
| PRD-029                         | C    | `capture.ts:99-107` leva "05/12" digitado em 06/12 para 2027 sem dizer                                                                                                                                                                                                 | A confirmação mostra a data completa com ano quando ela cair noutro ano, com correção de um clique                                                                                                                                                                                                | Digitar "05/12" em 06/12: a confirmação diz "5 dez 2027" e oferece "Era este ano?"                                                                                                                                                                              | —                                     |
| PRD-006                         | C    | Com a Desligada, aparecem XP, recompensa, débito, ouro e comida em formulário, desfazer, remover, arquivar, excluir, revisão e backup; `/perfil` abre por URL; "Ver extrato de XP" (`Evolution.svelte:303`)                                                            | Com a Desligada, nenhum desses termos nos fluxos de produtividade; rotas do jogo não ficam linkadas; os dados ficam intactos                                                                                                                                                                      | Varredura de termos (a de `capturar.mjs` da auditoria) nas rotas de produtividade com S2 Desligada: zero ocorrências; trocar para Completa mostra tudo                                                                                                          | —                                     |
| PRD-009                         | C    | "Reabrir e estornar bônus" (`ProjectDetail.svelte:189`) aparece com o jogo desligado; o texto promete uma recusa que `projectLifecycle.ts:8-19` só faz para bônus antigo sem `rewardEventId`                                                                           | Na Desligada: "Reabrir projeto"; em qualquer camada, o texto diz o que de fato acontece. **A regra de bônus não muda** (D-08)                                                                                                                                                                     | Texto conforme a camada; nenhum teste de economia muda                                                                                                                                                                                                          | —                                     |
| PRD-005                         | C    | Indicadores de controle só em Meu progresso (`/progresso`), abaixo de Nível, XP, Ouro e Comida                                                                                                                                                                         | Os indicadores de produtividade ficam acessíveis pela Evolução sem passar pela página de XP; na Desligada a página não mostra números do jogo                                                                                                                                                     | Com a Desligada, a partir da Evolução chega-se a planejado × realizado e consistência das rotinas sem ver XP                                                                                                                                                    | Prévia (onde ficam)                   |
| PRD-042, -057, -058, -063       | C    | Jargão, plurais errados, "abra sua jornada" no fim do plano, diálogo de exclusão técnico                                                                                                                                                                               | Vocabulário único (Remover de hoje, Concluir, Remarcar), plurais com `plural.ts`, textos sem jogo na Desligada                                                                                                                                                                                    | Busca pelos termos antigos em `src/` e nos testes E2E (aprendizado be40766fdc34)                                                                                                                                                                                | —                                     |
| PRD-027                         | C    | "até 3" (`Evolution.svelte:185-186`) × "até 2" (`WeeklyReview.svelte:410`, `:465`)                                                                                                                                                                                     | Um texto só, sem limite rígido (D-09)                                                                                                                                                                                                                                                             | Os dois lugares usam a mesma frase                                                                                                                                                                                                                              | —                                     |
| PRD-053, -054                   | C    | `aria-live` vazio ao salvar foco; "Sem avaliação" desenhado como 0 no radar                                                                                                                                                                                            | Anúncio ao salvar; sem avaliação aparece como ausência, não como zero (5.5)                                                                                                                                                                                                                       | Leitor de tela anuncia "Foco salvo"; o radar não desenha ponto no centro para área sem nota                                                                                                                                                                     | Prévia (radar)                        |
| PRD-032, -037, -038, -033, -034 | C    | Aviso sobre a captura; desabilitado igual a habilitado; botões sem nome; Cormorant abaixo de 22 px; texto de 10–11 px                                                                                                                                                  | Componentes base: botão com estado desabilitado visível e nome acessível; aviso que não cobre campo; tokens de tipografia (D-12) nos componentes tocados                                                                                                                                          | axe sem `label-content-name-mismatch` nas telas tocadas; nenhum texto operacional abaixo de 12 px nas telas tocadas                                                                                                                                             | Prévia antes/depois                   |

### 7.1 Estado da implementação (branch `fix/confiabilidade-fase1`, 08/12/2026)

Grupo 1 da ordem sugerida, mais itens de texto já decididos. Onde a implementação difere da tabela acima, vale esta subseção.

| ID                    | O que foi feito                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Diferença ou pendência                                                                                                                                                                                                                                                                                                                                                                                                             |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PRD-090               | A falha real não estava na abertura, e sim na leitura (`readJourneySnapshot`): um cadastro inválido derrubava Hoje e Missões. As projeções agora deixam esse cadastro de fora (`projectedOccurrence`), a leitura lista `invalidTasks` e o Hoje e a Lista avisam com link para a missão. A tela de falha da abertura ganhou "Baixar cópia bruta dos dados" (`rawExport.ts`, só leitura). **Recuperação testada (08/12):** cópia bruta e backup comum feitos com um cadastro inválido voltam num banco vazio pela importação normal; o cadastro inválido volta byte a byte igual, fora do plano e avisado; saldos e recibos iguais; importar duas vezes não duplica | Antes, a importação recusava o arquivo inteiro por causa do cadastro inválido (o backup era gerado, mas não voltava). Agora `validateBackup` aceita planejamento inválido de cadastro como está, sem reparo, e conta no aviso da importação; ocorrências, saldos e recibos seguem estritos. A cópia bruta acima de 25 MB esbarra no limite de importação; as cópias locais de recuperação ficam no arquivo, mas não são importadas |
| PRD-004               | Missão criada no projeto herda a área e nasce sem dia (`defaultAreaId`, `defaultPlannedDate=""`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | —                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| PRD-091               | Concluir pela linha do Hoje ou da Lista leva o tempo do cronômetro e o desliga (`pendingMeasurement`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | —                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| PRD-013               | Selo "Cronômetro contando" ou "Cronômetro pausado" na linha do Hoje                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Sem mm:ss nem link. Passa pela prévia                                                                                                                                                                                                                                                                                                                                                                                              |
| PRD-014               | Decisão de produto de 08/12, que substitui a regra anterior (remoção só por um dia). **Avulsa sem progresso:** "Mover para Sem dia" limpa o dia (mesmo caminho do Sem dia, `setTaskDay`), com aviso e "Desfazer"; não volta sozinha amanhã. **Repetição, rotina ou revisão:** "Pular hoje" pula só a ocorrência de hoje; as próximas seguem a regra. **Avulsa com progresso:** "Tirar só de hoje" guarda o progresso e volta amanhã (Sem dia não comporta progresso). Remarcar continua em todos. Cada menu mostra só a ação que se aplica (`todayRemovalKind`). A lista no fim do Hoje virou "Fora de hoje"                                                      | Testes da regra antiga atualizados com a explicação da mudança (`consolidatedProductivity.test.ts`, specs E2E `consolidated-productivity`, `alpha`, `controls-ux`). Avulsa sem progresso numa sessão iniciada continua saindo só de hoje (a sessão a segura)                                                                                                                                                                       |
| PRD-015               | `restoreArchivedTask` e o botão "Restaurar" em Missões › Arquivadas. A avulsa cuja data passou volta sem dia. A rotina não é religada                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | —                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| PRD-016               | Concluir não fica mais desabilitado enquanto a nota salva; `conclude()` já espera o salvamento                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | —                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| PRD-051               | Avaliar de novo grava só as áreas com nota alterada ou com observação                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | "(antes X)" igual ao atual, nos check-ins antigos, continua (sem reparo do histórico)                                                                                                                                                                                                                                                                                                                                              |
| PRD-025               | A linha da repetição herdada mostra "de sexta, 4 dez."                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Os tipos de recorrência (D-11) ficam para a Fase 3                                                                                                                                                                                                                                                                                                                                                                                 |
| PRD-029               | A prévia da captura avisa "no ano que vem, porque essa data já passou neste ano" e oferece o botão "Era este ano", que reescreve a data com o ano corrente no próprio texto (`keepCurrentYear`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | A data corrigida pode ficar no passado: foi o que a pessoa pediu                                                                                                                                                                                                                                                                                                                                                                   |
| PRD-006               | Na Desligada, avisos e diálogos de concluir, desfazer, reagendar, arquivar, excluir, formulário, repetição e revisão deixam de citar XP, ouro, recompensa e débito. **Varredura completa (08/12):** 23 rotas de produtividade, desktop e 390 px, S2 Desligada, sem nenhum termo do jogo. As telas do jogo (Herói, Acampamento, Mundo, Loja, Clã) não abrem nem por endereço direto: mostram "A camada de jogo está desligada", com volta ao Hoje e link para Configurações. Os textos de backup e de reiniciar em Configurações ficam neutros                                                                                                                     | Ficam de propósito os termos de Configurações › Camada de jogo, que explicam o que cada camada mostra. Script: `.audit/varredura-desligada.mjs` (fora do commit)                                                                                                                                                                                                                                                                   |
| PRD-009               | Na Desligada, "Reabrir projeto". O texto de reabrir diz o que o código faz (o que já foi gasto vira débito)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Regra de bônus intacta                                                                                                                                                                                                                                                                                                                                                                                                             |
| PRD-005               | Na Desligada, `/progresso` mostra só "Indicadores" (`ProductivityIndicators`), e a Evolução linka "Ver indicadores →"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Nas outras camadas, nada muda. O lugar definitivo dos indicadores fica para a Fase 5                                                                                                                                                                                                                                                                                                                                               |
| PRD-033               | Botões na fonte de interface (D-12): a regra de tamanho dos botões (`design-system.css`) e o botão principal do tema (`rpg-theme.css`) usavam Cormorant em 15–18 px                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Só a família da fonte; tamanhos e cores iguais. Títulos seguem em Cormorant                                                                                                                                                                                                                                                                                                                                                        |
| Achado 08/12 (prévia) | Minutos medidos somados apareciam com casas demais ("18h 43.0999999 min"): a Evolução arredonda o total; a execução mostra até uma casa                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | A gravação não muda (décimos de minuto)                                                                                                                                                                                                                                                                                                                                                                                            |
| Achado 08/12 (prévia) | A "Próxima ação" do projeto pegava a missão recorrente da rotina ligada a ele; agora só missões avulsas pendentes (`evolution.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | A contagem "X de Y missões" do projeto ainda inclui a missão da rotina, que nunca fica concluída. A mesma regra (todas as missões concluídas) decide a conclusão e o bônus do projeto (`completeProjectIfReady`): um projeto com rotina ligada nunca se conclui sozinho. Mudar isso mexe em bônus e pede especificação própria; decidir na Fase 2                                                                                  |

**Verificação final (08/12/2026), antes do PR:**

- **PRD-090, verificação direcionada** (`rawExport.test.ts`, 12 testes). A importação tolera só planejamento inválido de cadastro: os campos de `validatePlanning`, que as projeções deixam de fora e a execução recusa com o motivo. Isso foi conferido em seis variantes:
  - prazo;
  - hora;
  - duração;
  - importância;
  - meta sem valor;
  - etapas sem passos.

  Em todas, o registro volta idêntico, fica fora do plano e listado, e concluir é recusado sem gerar recibo nem mudar saldo. Continuam recusados, sem tocar no banco:
  - ocorrência com planejamento inválido;
  - saldo negativo;
  - recorrência inválida;
  - área inexistente;
  - recibo sem missão;
  - IDs duplicados;
  - a mesma recusa vindo de uma cópia bruta.

  Uma falha no meio da gravação desfaz a importação inteira, e importar duas vezes dá o mesmo estado. A validação estrutural da missão (título, recorrência, área, projeto, etapa, esforço × recompensa) não mudou. O único trecho flexibilizado foi a chamada de `validatePlanning` para cadastros em `validateProductivityBackup`.

- **PRD-014:** a avulsa com progresso tirada só de hoje fica na lista "Fora de hoje", mantém o progresso, volta por "Devolver a hoje" e reaparece sozinha no dia seguinte (`consolidatedProductivity.test.ts`).
- **E2E completo (desktop e mobile):** 546 passaram e 4 foram pulados. Os quatro pulos são de propósito, só no mobile:
  - `day-single-order.spec.ts:251` e `week.spec.ts:167`: sem arrastar no toque;
  - `today-shell.spec.ts:88` e `visual-integration.spec.ts:296`: navegação lateral só no desktop.
- **Intermitência conhecida:** `alpha.spec.ts:57`, sob carga, demorou mais de 5 s para mostrar a caixa já marcada depois de recarregar. Falhou uma vez numa rodada parcial e passou 3 de 3 ao repetir. Não foi investigada.

**Encerramento da Fase 1 (decisão do autor, 08/12):** sem nova rodada ampla. Seguem para as fases em que se encaixam, sem PR próprio:

- PRD-069, -039, -064, -023 e -024;
- textos de PRD-042, -057, -058, -063 e -027;
- PRD-053 e -054;
- componentes base: PRD-032, -037, -038 e -034;
- mm:ss do PRD-013.

**Ordem sugerida:**

1. PRD-090, -004, -091, -014, -015, -016, -051, que são comportamento já determinado, sem migração e sem decisão visual, e por isso podem começar já.
2. PRD-069, -039, -064, -023, -024, -025, -029 e os textos.
3. Desligada e separação dos indicadores, com prévia.
4. Componentes base, com prévia antes/depois.

## 8. Onde guardar o Objetivo (DT-1) e estratégia de migração

Hoje o banco é `LevelMeUpDB`, versão 6 (`db.ts:469-560`).

- **Padrão do projeto até aqui:** acrescentar campos opcionais sem índice, sem mudar o schema (`Area.iconKey`, `profile.lifeWheel`, `profile.weeklyReview`, todos comentados "compatível com schema 6").
- **Exportação:** `formatVersion: 4` (`backupDataService.ts`), lendo todas as tabelas de `tableNames`.
- **Importação:** aceita os formatos 1 a 4; tabelas de produtividade são exigidas a partir do formato 4. Desde 08/12 também aceita a cópia bruta (§7.1, PRD-090).

### 8.1 Comparação (08/12/2026)

- **A:** objetivos estruturados dentro do perfil (`profile.objectives`, schema 6).
- **B:** entidade própria no Dexie (tabela `objectives`, schema 7).

Na comparação, o vínculo ficava em `project.objectiveId`, `routine.objectiveId` e `task.objectiveId`. A decisão (§8.2.1) o põe numa tabela de vínculos do lado do objetivo, como a prévia já fazia (`projectIds`, `routineIds`).

| Critério                | A: dentro do perfil                                                                                                                                                                                                                                                                    | B: entidade própria                                                                                                                                                    |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Consultas e relações    | Lê o perfil inteiro e filtra em memória. "Projetos deste objetivo" e "objetivo deste projeto" funcionam igual nas duas, porque o vínculo fica no projeto                                                                                                                               | Lê só a tabela; índice por `status` (e `areaId` se precisar). Mesmo cálculo em memória para os vínculos                                                                |
| Crescimento             | Cada avaliação entra numa lista dentro do perfil; precisa de teto explícito, como `MAX_CHECKINS = 500` da Roda, e o perfil cresce para todo o app                                                                                                                                      | Cresce numa tabela própria; avaliações podem ir para uma segunda tabela (`objectiveReviews`), uma linha por avaliação, sem teto artificial                             |
| Histórico               | Toda avaliação regrava o perfil inteiro, junto com saldos e estado do jogo                                                                                                                                                                                                             | Avaliação é uma linha nova; editar uma não toca nas outras nem no perfil                                                                                               |
| Integridade referencial | Validada pelo app nas duas (o IndexedDB não tem chave estrangeira). **Risco próprio de A:** 51 pontos de gravação do perfil em 20 serviços (recompensas, sequência, acampamento, Roda…). Uma gravação com leitura velha do perfil, de outra aba, apaga uma edição de objetivo sem erro | Só o serviço de objetivos grava na tabela. As gravações do perfil não tocam em objetivos                                                                               |
| Exclusão e arquivamento | Filtrar a lista e limpar `objectiveId` dos vinculados na mesma transação                                                                                                                                                                                                               | Igual, com `status` indexado para arquivados. Nada apagado em cascata nas duas                                                                                         |
| Backup e restauração    | Formato 4 continua. Uma versão antiga do app importa o perfil inteiro sem validar `objectives` (o validador confere só campos conhecidos), então pode aceitar objetivos inconsistentes                                                                                                 | Formato 5 com a tabela; o formato 4 importa com `objectives = []`. Uma versão antiga recusa o formato 5 com "versão não reconhecida", sem perda nem importação parcial |
| Compatibilidade         | Nenhuma mudança de banco; a release anterior abre o banco                                                                                                                                                                                                                              | Upgrade 6 → 7. Uma release de schema 6 abre o banco 7 e ignora as tabelas novas (medido em 09/12). Ver reversão em 8.2.3                                               |
| Migração                | Nenhuma agora. Passar para tabela depois é uma segunda migração, que transforma dados reais acumulados                                                                                                                                                                                 | Uma só, aditiva: cria a tabela vazia, não transforma nenhum registro existente. É o tipo de migração de menor risco                                                    |
| Desempenho              | Volume pessoal pequeno; o custo é o perfil maior em toda leitura e gravação do app (a leitura da jornada lê o perfil sempre)                                                                                                                                                           | Volume igual; a tabela só é lida onde objetivos aparecem. Diferença desprezível nas duas na escala pessoal                                                             |
| Evolução futura         | Indicadores, avaliações, revisão estratégica e ligação com áreas aumentam a lista dentro do perfil e o risco da linha "Integridade"                                                                                                                                                    | Novas tabelas ou índices sem tocar no perfil; a revisão estratégica (Fase 5) consulta avaliações por data                                                              |

### 8.2 Decisão: B, entidade própria (aprovada pelo autor em 08/12/2026)

Objetivos não ficam no perfil.

Motivos:

- **Integridade:** gravações concorrentes do perfil apagariam objetivos sem erro.
- **Histórico:** as avaliações crescem sem limite natural.
- **Migração:** é aditiva e única.

A migração do banco pessoal ainda não está autorizada.

#### 8.2.1 Estrutura

| Tabela (schema 7)  | Índices                             | Conteúdo                                                                                                                                                                          |
| ------------------ | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `objectives`       | `id, status, areaId`                | Campos da §2.3, menos `results`; `areaId` fica no próprio objetivo; `status` inclui `arquivado`, com `archivedAt`; `revision`, `createdAt`, `updatedAt`                           |
| `objectiveLinks`   | `id, objectiveId, &[kind+targetId]` | Um vínculo por linha: `{id, objectiveId, kind: 'project' \| 'routine' \| 'task', targetId, createdAt}`. O índice único `[kind+targetId]` garante a cardinalidade N : 0..1 da §2.2 |
| `objectiveReviews` | `id, objectiveId, date`             | Uma avaliação por linha: `{id, objectiveId, date, assessment, indicatorId?, value?, note?, adjustment?, recordedAt, revision}`. `assessment` inclui `recuou` (aprovado na prévia) |

**Identificadores estáveis:**

- `crypto.randomUUID()` em todas as tabelas, como `routines`;
- nunca reaproveitados;
- iguais no backup, na restauração e entre abas.

**Vínculos do lado do objetivo, e não em `project.objectiveId`.** Isso muda a §2.2.

Motivo verificado no código: `saveRoutine` (`routineService.ts`) reconstrói o registro da rotina do zero. Uma versão que não conheça `routine.objectiveId` apagaria o vínculo ao editar a rotina, sem erro. Com os vínculos numa tabela própria:

- nenhuma versão anterior grava nela, e os vínculos sobrevivem;
- projetos, rotinas e missões não mudam de formato.

Missão de projeto ou de rotina não recebe vínculo próprio: o objetivo vem do projeto ou da rotina (§2.2).

**Arquivamento:**

- `status = 'arquivado'` com `archivedAt`;
- sai das listas ativas, mas continua navegável e no backup;
- vínculos e avaliações ficam.

**Exclusão:**

- só com confirmação;
- apaga o objetivo, os vínculos e as avaliações dele numa transação;
- nunca apaga projeto, rotina ou missão.

**Integridade referencial (o IndexedDB não tem chave estrangeira):**

- O serviço de objetivos valida, na mesma transação de cada gravação: o alvo do vínculo existe, a área existe, o objetivo existe.
- Excluir projeto, rotina ou missão remove os vínculos daquele alvo na mesma transação.
- Na leitura, um vínculo para alvo inexistente é ignorado e contado, como `invalidTasks`. Esse vínculo pode vir de uma versão anterior que excluiu o alvo sem conhecer `objectiveLinks`.
- A importação recusa: objetivo inexistente em vínculo ou avaliação, `kind` desconhecido, IDs duplicados e vínculo duplicado para o mesmo alvo.
- A importação aceita vínculo para alvo inexistente sem reparar, como no PRD-090, e o aviso conta quantos são.

**Concorrência entre abas:**

- Cada objetivo e cada avaliação têm `revision`.
- A gravação compara a revisão esperada dentro da transação e recusa com "mudou em outra aba", como `changeOccurrence`.
- Ações repetidas usam `requestId` registrado em `productivityAudit`, para que um duplo clique não crie duas avaliações.
- **Upgrade com outra aba aberta:** hoje o app não trata `versionchange` (conferido).
  - A release do schema 7 precisa fechar a conexão e mostrar "Atualize esta aba" nas abas antigas.
  - Na aba nova, precisa mostrar um aviso se o upgrade ficar bloqueado.

**Evolução futura:**

- indicadores e revisão estratégica (Fase 5) consultam `objectiveReviews` por data;
- novos tipos de vínculo entram como novo `kind`;
- nada disso toca no perfil.

#### 8.2.2 Backup e restauração

- **Formato 5:** as três tabelas novas, mais as tabelas atuais.
- **Formatos 1 a 4:** continuam aceitos, com as tabelas novas vazias.
- **Versão sem a funcionalidade:**
  - um app de schema 6 recusa o formato 5 com "versão não reconhecida";
  - é a proteção certa, porque importar e perder os objetivos em silêncio seria pior;
  - a mensagem passa a sugerir atualizar o app.

#### 8.2.3 Releases e reversão

A separação em duas releases traz um benefício concreto de recuperação.

- **Sem separar:** reverter a funcionalidade leva a uma release de schema 6, que abre o banco 7 mas não conhece objetivos nem importa o formato 5. Objetivos ficam invisíveis até sair uma correção à frente.
- **Separando:** a release N já conhece o schema 7 e preserva os objetivos registrados.

As duas releases:

1. **Release N, compatibilidade e dados.** É uma entrega útil, não vazia.
   - Schema 7 aditivo, sem transformar nenhum registro.
   - `recoverySnapshots` com motivo `migration-v6` antes do upgrade, protegido da poda.
   - Serviços e validação das três tabelas.
   - Backup formato 5.
   - Tratamento de `versionchange`.
   - Nenhuma tela de objetivos.
2. **Release N+1, a fatia** (§11). Só telas e fluxos, sobre os dados da N.

O que acontece com os objetivos em cada reversão:

| Reverter                | Abre o banco?                             | Objetivos registrados                                                                                                                                              | Backups                                                                                                                                                                                                       |
| ----------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| N+1 → N                 | Sim                                       | Ficam nas tabelas, intactos. Sem tela, ninguém os altera; vínculos ficam em `objectiveLinks`, que a N não edita; excluir um projeto na N já limpa os vínculos dele | A N exporta e importa o formato 5 com objetivos, vínculos e avaliações. Backups feitos na N+1 voltam na N sem perda; ao voltar para N+1, tudo reaparece                                                       |
| N → release de schema 6 | Sim (medido em 09/12 com os builds reais) | Ficam no banco, invisíveis; voltam ao reabrir uma versão ≥ N. A 6 pode apagar área ou item de um objetivo sem atualizar o vínculo: a N aceita e avisa, sem reparar | O formato 5 é recusado pela 6 sem importar nada. Para levar dados à 6 em outro banco, a N gera dois arquivos em formato 4 (abaixo). Publicar uma release 6 depois da N continua exigindo aprovação específica |

Por isso a N sai pequena e fica em uso antes da N+1. Uma eventual reversão cai quase sempre no primeiro caso.

**Volta para o schema 6, medida em 09/12** (builds reais da `main` e da N na mesma origem, dados sintéticos; roteiro fora do repositório, em `.claude/evidencias-release-n`):

- A 6 abre o banco 7 sem erro, grava nele e não toca nas tabelas de objetivos; a N, reaberta, vê a missão criada na 6 e os objetivos intactos. Uma aba da 6 aberta durante o upgrade continua funcionando.
- Recuperação da **cópia anterior à migração**: em Configurações › Recuperação local › "Voltar para a versão anterior do app", a N exporta o `migration-v6` em formato 4. A 6 importa e o banco fica igual ao de antes do upgrade; nada feito depois entra.
- Recuperação de **dados produzidos depois**: a N exporta os dados atuais em formato 4, sem objetivos, vínculos e avaliações (contados no aviso). A 6 importa e as demais tabelas ficam iguais às da N.
- Não é reversão garantida: objetivos só voltam por um backup formato 5 numa versão ≥ N, e substituir ou apagar o banco continua sendo decisão do autor.

**Volta da N+1 para a N, medida em 15/12** (builds reais N `924f6db6` e N+1 `38e4965c`, mesma origem, dados sintéticos criados pela interface da N+1; roteiro em `.claude/evidencias-reversao-n1`):

- A N abre o mesmo banco, é usada (missão nova, projeto vinculado pausado) e as três tabelas ficam idênticas. O formato 5 exportado na N+1 ou na N volta na N, em banco vazio, sem diferença.
- Reaberta, a N+1 mostra o objetivo, os três vínculos (projeto, rotina e missão avulsa) e as avaliações, e aceita uma nova.
- Um projeto encerrado com resultado na N+1 atravessa a N (uso e backup) com os campos da §8.4 intactos; reabrir na N+1 restaura só as pendentes daquele encerramento.
- **Limite:** reabrir esse projeto **dentro da N**, que não conhece a regra nova, não perde nenhuma missão, mas as pendentes continuam arquivadas, também depois de voltar à N+1. É preciso restaurá-las à mão.

**Procedimento de volta e limitação aceita pelo autor (15/12).** Numa reversão da N+1 para a N, objetivos, vínculos, avaliações e encerramentos ficam guardados, e a limitação acima vale enquanto estas condições se mantiverem, todas medidas no mesmo roteiro (etapas 8 e 9):

- nenhum registro é perdido: a contagem de missões do projeto não muda ao reabrir na N;
- as pendentes continuam localizáveis em Missões › Ferramentas › Arquivadas, e "Restaurar", no menu da linha, devolve cada uma;
- o bônus é estornado pelo recibo exato ao reabrir na N, e encerrar de novo na N+1 gera um recibo novo: um só ativo, os anteriores estornados;
- para evitar o passo manual, reabra o projeto depois de voltar à N+1, que restaura sozinha as pendentes daquele encerramento.

**Testes obrigatórios da release N:**

- upgrade de um banco 6 sintético com todas as tabelas, sem perda (contagem e hash por tabela);
- ida e volta do backup 5, inclusive feito com objetivos e restaurado num banco sem eles;
- importação de backups 3 e 4;
- recusas da §8.2.1;
- vínculo para alvo excluído: ignorado na leitura e aceito na importação;
- duas abas no upgrade: a antiga fecha e pede atualização;
- revisão concorrente recusada;
- `requestId` repetido não duplica;
- seed nativo só depois de o app abrir o banco (aprendizado ff5bf5f8c4d5);
- excluir objetivo não apaga projeto, rotina nem missão.

**Não começa antes de:** a avaliação visual da prévia de objetivos pelo autor. Nada migra dados pessoais sem autorização específica. A prévia (commit 07359b1) continua em `localStorage`, sob flag de build.

**Estado da release N (08/12/2026, branch `feat/objetivos-dados`, sem PR e sem publicação):**

- **Código:**
  - `db.ts`: schema 7, cópia `migration-v6` e `versionchange`/`blocked`;
  - `objectiveTypes.ts`, `objectiveService.ts` e `objectiveBackup.ts`;
  - backup formato 5;
  - a exclusão de área leva os objetivos para a área de destino;
  - a exclusão definitiva de missão pessoal remove o vínculo direto;
  - avisos "Atualize esta aba" e "Feche as outras abas" no layout.
- **Ajustes em relação à §2.3, vindos da prévia:**
  - avaliação sem nota (`assessment: null`) quando há anotação ou valor medido ("Só anotação");
  - indicador com valor inicial (`start`);
  - `archivedFrom` guarda o estado anterior ao arquivo.
- **Testes:** `objectives.test.ts` cobre a lista acima, menos o seed nativo, que só se aplica quando houver E2E de objetivos (N+1).
- **Trava de publicação, mantida até a autorização de migração (liberada em 15/12, abaixo):**
  - `pwaService.ts` e `pwa/worker.js` anunciam o schema 7;
  - `local-release-store.mjs`, no repositório e na cópia do agente instalado, só publica os schemas 5 e 6 ("Esta publicação requer uma migração explícita"), e um teste confere a recusa do 7. O empacotamento (`package-release.mjs`) aceita o 7 por autorização do autor (15/12): recusar ali só derrubava o `test:package` da CI;
  - um teste garante que os dois anúncios acompanham `db.verno`, então um build que migra o banco nunca passa pela trava sem querer;
  - incluir o 7 no `local-release-store.mjs` (e no agente instalado) **é** a autorização de migração do banco pessoal e fica para o autor.
- **Liberação em 15/12/2026:** com a migração da release N autorizada pelo autor, `local-release-store.mjs` passou a aceitar 5, 6 e 7, com teste de publicação do 7, de volta ao 6 e de recusa do 8. O agente instalado recebe a mudança pelo `update-agent`, a partir da `main`. Os schemas 5 e 6 continuam publicáveis para recuperação.
- **Migração do banco pessoal, concluída em 15/12/2026:** versão `4d15883d98cc783f` (merge `03426ac`, #135), publicada depois da cópia em formato 4 guardada fora do navegador. Nessa ordem: a versão nova ficou em espera com o banco ainda em 60; fechadas as abas e reaberto o app, o banco passou a 70, uma única vez. As 18 tabelas de dados anteriores ficaram com o mesmo conteúdo (hash por tabela) e `recoverySnapshots` ganhou a cópia `migration-v6`.
- **PWA instalado:** uma instalação no schema 6 vê "Há uma nova versão com mudança de dados" (`compatible = false`) e não aplica a atualização sozinha. O caminho é o que o próprio app pede em Configurações: exportar um backup, fechar **todas** as abas do aplicativo e abrir de novo. O navegador ativa a versão nova quando a última aba fecha, e o upgrade roda uma vez, na primeira abertura.

### 8.3 Projetos e rotinas (decisão do autor, 08/12/2026)

Rotinas recorrentes contribuem de forma contínua para projetos e objetivos. Elas não bloqueiam a conclusão de um projeto.

Na Fase 2:

- **Separação:** atividades finitas (missões avulsas do projeto) ficam separadas das rotinas recorrentes ligadas a ele.
- **Rotinas contam** no esforço e na frequência ("4 de 12 vezes nas últimas 4 semanas").
- **Rotinas não contam** no denominador de conclusão das atividades finitas ("5 de 7 missões", sem a rotina).
- **Etapas e marcos** mantêm indicadores próprios.
- **Esforço, progresso das atividades e resultado** aparecem separados.
- **Encerramento explícito:** o projeto pode ser encerrado quando o resultado for alcançado, mesmo com atividades não feitas. As atividades pendentes ficam como estão: não são concluídas nem premiadas.

**Antes de mexer em `completeProjectIfReady` ou em qualquer regra de bônus e estorno:** apresentar especificação direcionada que preserve investimentos, recibos e idempotência (§8.4). Hoje a conclusão automática exige todas as missões do projeto concluídas. Uma rotina conta como concluída depois da primeira ocorrência feita, então bloqueia enquanto nunca foi feita e pode liberar o bônus sozinha (correção de 08/12: a versão anterior desta frase dizia que ela nunca conclui). G1–G15 e a Economia 2.0 continuam fora.

### 8.4 Especificação direcionada: conclusão de projeto, bônus e estorno (aprovada e implementada, §8.4.8)

Esta seção atende à exigência da §8.3. O autor aprovou as regras e as decisões E1–E3; o que foi implementado está na §8.4.8. G1–G15, a Economia 2.0, a fração do bônus (10% + equipamento) e o valor das recompensas por missão continuam como estão.

#### 8.4.1 Como funciona hoje (conferido no código e nos testes)

- **Conclusão automática** (`completeProjectIfReady`, `taskService.ts`): exige pelo menos uma missão ativa, todas concluídas, cada etapa com pelo menos uma missão e o projeto fora de "pausado" ou "arquivado".
- **Rotinas no projeto:** uma missão recorrente ou de rotina conta como "concluída" depois da primeira ocorrência feita (`completedParticipation`). Portanto, a rotina não bloqueia para sempre. Mas ela bloqueia enquanto nunca tiver sido feita, e a primeira vez que for feita pode liberar o bônus sozinha (`organizer.test.ts:294`).
- **Base do bônus:** a soma do XP base das missões do projeto. Uma missão concluída entra com o valor do primeiro recibo (`projectRewardTasks`), então a rotina entra na base uma vez.
- **Bônus:** `floor(base × (0,10 + equipamento))`, num recibo com id `project:{id}:{rewardRevision}`. O projeto passa a "concluído", com `rewardGranted` e `rewardEventId`.
- **Estorno** (o recibo exato do bônus, `revokeRewards`), em quatro situações:
  1. desfazer ou corrigir uma conclusão que deixa a missão sem nenhuma participação concluída (`undoTask`, `undoOccurrence`, correção em `recordProgress`);
  2. associar ao projeto, ou editar nele, uma missão não concluída (`reopenProjectForWork`, em `taskDefinitionService`);
  3. reabrir o projeto para "em andamento" ou "planejando" (`changeProjectStatus`);
  4. em qualquer estorno, `rewardRevision` sobe, e uma nova conclusão gera um recibo novo.
- **Bônus antigo sem `rewardEventId`:** bloqueia o estorno com mensagem e não altera nada.
- **Encerrar manualmente** (`changeProjectStatus('concluido')`): exige o mesmo que a conclusão automática. Não existe encerramento por resultado alcançado.

#### 8.4.2 Definições

- **Atividade finita:** missão ativa (não arquivada) do projeto sem `recurrence`, sem `routineId` e sem revisão (`reviewEnabled`).
- **Contribuição contínua:** missão ativa do projeto com `recurrence`, `routineId` ou revisão.

Uma função pura em `projectRules.ts` (`finiteActivities(tasks)`) passa a ser a única fonte dessa separação para a exibição (§8.3), a conclusão, o bônus e o estorno.

#### 8.4.3 Regras propostas

| #   | Regra                                                                                                                                                                                                                                                                                                                                                  | Muda em relação a hoje                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| P1  | **Conclusão automática** só olha atividades finitas: exige pelo menos uma, todas concluídas e cada etapa com pelo menos uma atividade finita. Projeto só com rotinas nunca conclui sozinho                                                                                                                                                             | Rotina nunca feita deixa de bloquear; rotina feita uma vez deixa de liberar o bônus sozinha |
| P2  | **Base do bônus** = XP base (do primeiro recibo) das atividades finitas concluídas. Rotinas ficam fora, porque já recebem recompensa a cada ocorrência                                                                                                                                                                                                 | Projetos com rotina passam a ter bônus menor (sem o XP de uma ocorrência da rotina)         |
| P3  | **Encerrar com resultado alcançado** (ação nova, explícita, com confirmação): vale para projeto ativo, planejando ou pausado, mesmo com atividades pendentes ou etapas sem atividade. Grava `closure: 'result'` e `closedAt`. O bônus segue P2, só sobre o que foi feito; com nenhuma atividade finita concluída, encerra sem bônus e sem recibo       | Novo. A conclusão automática passa a gravar `closure: 'auto'`                               |
| P4  | **Atividades pendentes no encerramento por resultado:** são arquivadas com a marca `archivedByClosure = {projeto}:{rewardRevision}`. Saem do Hoje, da Semana e de Sem dia, continuam visíveis no histórico do projeto e voltam se o projeto for reaberto. Não são concluídas nem premiadas                                                             | Novo (ver decisão E1)                                                                       |
| P5  | **Idempotência:** um único recibo `project:{id}:{rewardRevision}` serve aos dois caminhos. Repetir a ação, duplo clique ou outra aba não cria segundo recibo (`grantReward` já garante); o encerramento por resultado registra `requestId` em `productivityAudit`. Concluir depois uma atividade de projeto já encerrado não gera complemento de bônus | Mantém                                                                                      |
| P6  | **Contribuição contínua nunca dispara estorno:** desfazer ou corrigir ocorrência de rotina, associar uma rotina ao projeto, editar uma missão recorrente dele ou transformar uma atividade em rotina não estornam o bônus nem reabrem o projeto                                                                                                        | Hoje, desfazer a única ocorrência feita de uma rotina estorna o bônus                       |
| P7  | **Atividade finita continua disparando estorno**, como hoje: desfazer a conclusão de uma atividade finita, associar ou editar uma atividade finita não concluída num projeto concluído. Depois de um encerramento por resultado, as pendentes estão arquivadas, então editá-las exige reabrir o projeto antes                                          | Mantém para finitas                                                                         |
| P8  | **Reabrir** um projeto encerrado: estorna o recibo exato (se houver), sobe `rewardRevision`, volta a "em andamento" e restaura só as atividades com `archivedByClosure` da revisão estornada. Nada mais é restaurado ou apagado                                                                                                                        | Restauração das arquivadas é nova                                                           |
| P9  | **O valor do estorno é sempre o do recibo** (`ordinaryReward(event)`), nunca recalculado. Mudar a regra da base não altera recibos já emitidos nem os estornos deles                                                                                                                                                                                   | Mantém                                                                                      |
| P10 | **Sem efeito retroativo:** projetos já concluídos e seus recibos ficam como estão. Projetos abertos que passariam a cumprir P1 só são avaliados no próximo gatilho (progresso, edição ou "Concluir"). Não há varredura na abertura nem migração                                                                                                        | Novo                                                                                        |
| P11 | **Bônus antigo sem `rewardEventId`:** continua sem estorno; reabrir ou encerrar por resultado mostra a mensagem atual e não altera nada                                                                                                                                                                                                                | Mantém                                                                                      |

#### 8.4.4 Decisões para o autor

| #   | Pergunta                                                           | Opções                                                                                                        | Recomendação                                                                                                                            |
| --- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | O que acontece com atividades pendentes ao encerrar por resultado? | (a) ficam como estão, no plano · (b) saem do plano sem arquivar · (c) arquivadas com marca, voltam ao reabrir | **(c).** (a) deixa missões de projeto encerrado no Hoje, e editá-las estornaria o bônus (P7). (b) não tem estado próprio no app hoje    |
| E2  | Encerrar por resultado dá bônus?                                   | (a) não · (b) sim, só sobre as atividades finitas concluídas (P2) · (c) sim, sobre todas                      | **(b).** Não premia o que não foi feito, e o caminho fica igual ao da conclusão automática                                              |
| E3  | Rotinas entram na base do bônus?                                   | (a) não (P2) · (b) uma vez, como hoje                                                                         | **(a).** Cada ocorrência já é recompensada; manter (b) exige que a rotina seja feita uma vez para o bônus valer, o que contraria a §8.3 |

#### 8.4.5 Dados

Todos os campos são opcionais e aditivos, sem índice novo, então não exigem schema novo:

- `HeroProject.closure?: 'auto' | 'result'`;
- `HeroProject.closedAt?: string`;
- `Task.archivedByClosure?: string`.

Backup: os três campos entram e saem como estão. A validação recusa `closure` fora dos dois valores e `archivedByClosure` em missão não arquivada.

Reversão para uma versão sem a regra:

- o projeto encerrado por resultado aparece como "concluído", com o recibo íntegro;
- as pendentes continuam arquivadas (recuperáveis por "Restaurar");
- o estorno continua exato, pelo `rewardEventId`;
- nada se perde.

#### 8.4.6 Testes obrigatórios

- P1: projeto com atividade finita concluída e rotina nunca feita conclui; projeto só com rotina não conclui.
- P2: o bônus exclui o XP da rotina e usa o primeiro recibo de cada finita.
- P3 e E2: encerrar por resultado com pendentes concede bônus só sobre as concluídas; com zero concluídas, encerra sem recibo.
- P4 e P8: as pendentes são arquivadas com a marca; reabrir estorna o recibo exato e restaura só as pendentes daquela revisão, sem tocar em missão arquivada antes.
- P5: duplo encerramento, `requestId` repetido e outra aba geram um único recibo; concluir uma pendente restaurada depois de reabrir gera recibo com revisão nova.
- P6: desfazer a única ocorrência de rotina num projeto concluído não estorna; P7: desfazer uma finita estorna exatamente o recibo.
- P9: o estorno devolve o valor do recibo mesmo depois de mudar a base.
- P10: um projeto concluído antes da mudança mantém recibo e estado ao abrir o app.
- Saldos: em todos os casos acima, saldo final = soma dos recibos ativos (consistência), sem duplicação depois de recarregar.
- Backup: ida e volta com `closure` e `archivedByClosure`; recusa dos valores inválidos.

#### 8.4.7 Onde muda o código

- `projectRules.ts` (`finiteActivities`, base do bônus);
- `taskService.ts`: `completeProjectIfReady`, `previewTaskUndo`, `undoTask`, `undoOccurrence`;
- `occurrenceService.ts`: a prévia do estorno e o fechamento de `recordProgress`;
- `taskDefinitionService.ts`: gatilhos de reabertura;
- `projectService.ts` e `projectLifecycle.ts`: encerramento por resultado e reabertura com restauração;
- `backupDataService.ts`: validação dos campos novos.

Entra na release N+1 (2b), com a exibição da §8.3. Não depende do schema 7.

#### 8.4.8 Implementado (09/12/2026, branch `feat/projeto-conclusao`)

Regras P1–P11 aprovadas pelo autor, com as decisões E1 (c), E2 (b) e E3 (a) e estas precisões:

- **E1, rotinas no encerramento:** rotinas e recorrentes do projeto não são encerradas automaticamente. O diálogo pergunta, para cada rotina ativa ou missão contínua avulsa, "Manter ativa" (padrão) ou "Encerrar junto" (pausa a rotina inteira; a missão contínua avulsa é arquivada, sem a marca). A escolha fica no `productivityAudit`. Reabrir não reativa o que foi encerrado por escolha explícita.
- **P8, reabertura:** só as missões com `archivedByClosure` da revisão estornada voltam, pela mesma regra de "Restaurar": data planejada vencida vira "sem dia". Restaurar uma delas à mão limpa a marca e não reabre o projeto. Desfazer uma finita de projeto encerrado por resultado também devolve as pendentes, porque reabre o projeto.
- **P5:** projeto "concluído" (inclusive por resultado, sem recibo) não recebe bônus depois.
- **Onde:** `finiteActivities`, `projectBonusBaseXp`, `closureLinks` e `projectClosurePlan` em `projectRules.ts`; `closeProjectWithResult` em `projectService.ts`; `reopenClosedProject` em `projectLifecycle.ts`; botão e diálogo em `ProjectDetail.svelte`, sem termos de recompensa na camada Desligada. Testes em `projectClosure.test.ts`; `organizer.test.ts` passou a esperar que a rotina não conclua nem estorne.

### 8.5 Fase 3: capacidade, replanejamento e repetições (decisões do autor, 15/12/2026)

#### 8.5.1 Decisões

| Tema                     | Decisão                                                                                                                                                                                                              |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Disponibilidade          | Um total por dia da semana, com cópia entre dias e exceções por data. Zero é diferente de não informado. O início e o fim do dia (`dayHours`) são outro conceito e nunca geram disponibilidade                       |
| Hábitos e metas na carga | Hábito com dias entra na carga desses dias. Meta de frequência só entra quando planejada; os dias que faltam aparecem à parte na Semana (Lote C), sem contar de novo o já planejado e sem virar atraso diário        |
| Margem                   | Opcional e desligada. A reserva é parte do tempo disponível: o plano usa primeiro o tempo livre, depois a reserva, e só então passa. Nunca é descontada duas vezes                                                   |
| Repetições (Lote C)      | O padrão (quando se repete) é separado do tratamento de quem não foi feito (não acumula, adiável, pendente até resolver, meta do período). Mudar a regra vale dali em diante                                         |
| Metas de frequência      | Realizar em X **dias** por semana e fazer X **sessões** por semana são conceitos diferentes. Entra primeiro o de dias, escrito "X dias por semana"; várias execuções no mesmo dia contam um dia, sem nova recompensa |

#### 8.5.2 Lote A: o que existe (#137, publicado em 16/12)

- **Um cálculo só.** `dayLoad.ts` soma o dia e `capacity.ts` compara; Hoje, Semana, visão de dia, seletores e replanejamento leem os mesmos valores (`dayLoads.ts`). Cada ocorrência entra uma vez, como rotina, projeto ou avulsa.
- **O que a tela separa:** planejado, feito, o que falta, tempo registrado, sem duração (15 min provisórios, com a quantidade) e paradas há 14 dias ou mais, que ficam fora da conta e são ditas.
- **Sem tempo informado não há comparação**, só o total. Dia passado não é comparado.
- **"Ver o que pode sair"** agrupa pelo que muda na escolha (sem hora; com hora ou prazo; rotinas e repetições), na ordem do dia. Não ordena por importância nem diz o que sacrificar.
- **Remarcar não é mudar a repetição.** Só aquela ocorrência muda de dia, dentro do próprio ciclo; fora dele, o seletor mostra o motivo. Pular vale só para aquele dia.
- **Um caminho e um desfazer** (`replan.ts`) para Hoje, Semana, Missões, projetos, objetivos e revisão semanal. Desfazer recusa, sem mexer em nada, quando a atividade mudou depois.
- **Dados:** campo opcional `profile.dayCapacity`, validado no backup. O schema continua 7.
- **Volta para a versão anterior**, medida com os builds reais da 2b e deste lote no mesmo banco: a 2b abre, mantém as mudanças de dia, grava no perfil sem apagar o campo e só deixa de mostrar a comparação; ao voltar para esta versão, tudo reaparece.

#### 8.5.3 Lote B: compatibilidade das repetições (#138, publicado em 16/12)

Aprovado pelo autor em 15/12. Esta versão **lê, calcula, edita sem perder, exporta e importa** as repetições novas; nenhuma tela as cria. O schema continua 7 e o backup, no formato 5: a repetição já vivia dentro da missão (`tasks.recurrence`) e das versões do plano, sem índice próprio.

| O que se guarda                | Forma                                                                                                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mensal                         | `kind: 'monthly'` com `monthDay` (1 a 31) **ou** `weekday` + `nth` (1ª a 4ª, última); `every` em meses, opcional                                             |
| Intervalo                      | `kind: 'interval'` com `everyDays`, contado sempre de `startDate`                                                                                            |
| Meta semanal                   | `kind: 'frequency'` com `daysPerWeek`: **X dias por semana**, de domingo a sábado                                                                            |
| O que fazer quando não é feita | `task.missedPolicy`, ao lado da repetição: ausente = fica aberta até a próxima (o de sempre); `expire` = só vale no dia; `keep` = pendente até ser resolvida |

**Por que assim** (medido em 15/12 na versão atual): um tipo desconhecido em `recurrence.kind` deixa a missão parada e intacta; um campo desconhecido dentro de `recurrence` é apagado ao editar; um campo ao lado, na missão, é preservado; e uma repetição guardada só ao lado, com `recurrence` vazio, seria concluída para sempre.

**Regras:**

- **Dia 31** cai no último dia dos meses curtos e volta ao 31: o dia escolhido nunca é alterado.
- **Intervalo** é contado das datas planejadas. Concluir com atraso ou usar "fazer hoje" não move a próxima.
- **A regra do não feito é a que valia na data de cada ocorrência** (versão do plano). Mudar a repetição vale dali em diante; o que já estava pendente continua pendente. Só o nome corrigido aparece também nas ocorrências ainda abertas.
- **Pendente até resolver:** cada data é uma ocorrência, com a própria conclusão e o próprio recibo. A próxima não substitui a anterior. Sai da lista quando é concluída ou dispensada; "tirar de hoje" só adia. Nada é criado antes de a missão existir nem durante uma pausa; o que já estava pendente volta ao retomar.
- **Meta:** não ocupa dia nenhum até ser planejada, não entra na carga e não vira atraso. `weekGoal` (`frequency.ts`) conta os dias diferentes com conclusão. Várias execuções no mesmo dia são um dia. Uma meta por **sessões** seria outro campo, sem reinterpretar este.
- **Recompensa:** nenhuma regra mudou. Vale uma por ocorrência (`mission:<id>:<data>`), com o mesmo valor de qualquer missão do mesmo esforço. Cumprir a meta não concede nada e passar dela não bloqueia nada. A conquista de dias seguidos ignora metas, porque três dias por semana não são uma sequência.
- **Fim da repetição:** `recurrence.endDate`, opcional em qualquer tipo, é o último dia em que ela vale. Depois dele nada novo aparece, mas o que ficou aberto continua aberto (inclusive no tratamento padrão, que sem uma próxima não é substituído). Esta versão só lê e preserva o campo; quem o grava é "Encerrar a repetição", do Lote C.
- **Rotinas** continuam só por dias da semana. Uma missão que entra numa rotina guarda a repetição e a regra anteriores e as recebe de volta ao sair.
- **Arquivo para o app de schema 6:** ele recusaria o arquivo inteiro por um tipo desconhecido e ignoraria o fim de uma repetição; nesse arquivo a missão vai pausada e sem repetição, com o histórico, e a exportação avisa quantas.

**Voltar de versão**, medido em 16/12 com os builds reais dos Lotes A e B no mesmo banco. Nenhuma tela deste lote cria os tipos novos, então voltar dele para o Lote A não tem dados a perder. Depois do Lote C, a volta segura é para esta versão. Voltar **duas** versões, até o Lote A, deixa mensal, intervalo e meta parados e intactos, mas uma repetição por dia da semana marcada como pendente até resolver volta a ser substituída pela próxima, e as ocorrências dela já gravadas ficam marcadas como substituídas.

#### 8.5.4 Lote C: criar e cuidar das repetições (branch `feat/repeticoes-telas`)

**Publicado em 16/12 (#139, versão `4c4dae65481b10d1`).** O Lote B, condição para publicá-lo, foi publicado em 16/12 (#138, versão `0d6aee33b2c6139f`). O schema continua 7 e o backup, no formato 5. A versão mínima para voltar atrás passa a ser a do Lote B.

Onde está: regras e desfazer em `recurrenceActions.ts`; rascunho e prévia do formulário em `recurrenceDraft.ts`; metas e "das últimas N" em `frequency.ts`; leitura da frase em `capture.ts`. Nas telas, `ScheduleFields`, `RecurrenceSection` (página da missão), `WeekGoals` (Semana, revisão e missão) e `DismissDialog`.

**Criar e editar.** Duas perguntas separadas, com o resultado escrito antes de salvar ("Todo mês, dia 31; em fevereiro, dia 28. Próximas: 31/01, 28/02, 31/03"):

1. **Quando?** Dias da semana, todo mês, a cada X dias, ou X dias por semana.
2. **Se eu não fizer no dia…** (não aparece na meta semanal)

| Escolha                            | Guarda   | O que acontece                                                         |
| ---------------------------------- | -------- | ---------------------------------------------------------------------- |
| Pode ficar para depois (padrão)    | ausente  | Fica aberta até a próxima, como hoje                                   |
| Só vale naquele dia (hábito, aula) | `expire` | Sai no fim do dia, sem pendência. Mostra "4 das últimas 7", sem quebra |
| Precisa ser feita (conta, prazo)   | `keep`   | Continua pendente, com a data de origem, até concluir ou dispensar     |

"Dia específico" e "hábito" guardam a mesma coisa; a diferença entre eles é só o texto, por isso são uma escolha.

**Uma vez ou sempre.** Toda ação diz o alcance, e só a última coluna muda a regra:

| Ação                        | Só esta ocorrência                                  | A repetição, dali em diante                   |
| --------------------------- | --------------------------------------------------- | --------------------------------------------- |
| Mudar o dia                 | "Remarcar" (já existe); a próxima continua no lugar | Editar a repetição                            |
| Não fazer                   | "Pular" (volátil) ou "Dispensar" (pendente)         | "Encerrar a repetição"                        |
| Mudar hora, duração, título | Hora pela linha do dia                              | Editar a missão; o passado guarda o que valia |

Encerrar uma repetição com pendências pergunta antes o que fazer com elas: manter abertas ou dispensar. Elas nunca somem junto.

**Pendentes no Hoje.** Uma linha por data ("de 10 out."), da mais antiga para a mais nova. Com mais de três da mesma missão, mostra as três mais antigas e "mais N". Dispensar pede um motivo opcional e pode ser desfeito.

**Metas.** Na Semana, uma faixa à parte: "Treinar · 1 de 3 dias · faltam 2", com "Planejar". Planejar cria a ocorrência daquele dia, que entra na carga uma vez; mudar de dia troca a ocorrência planejada. Semana encerrada mostra "2 de 3 dias", sem punição, e a seguinte começa do zero. A primeira semana incompleta é dita como tal.

**Carga, projetos e objetivos.** A carga do dia soma as pendentes uma vez cada, só hoje. A meta vinculada a um objetivo aparece como esforço ("3 de 3 dias nesta semana"), nunca como resultado. Projetos continuam sem contar repetições na conclusão e no bônus.

**Captura rápida.** "todo dia 10", "última sexta do mês", "a cada 15 dias", "3 dias por semana", "sem dia" (PRD-028). "3x por semana" é lido como dias e a prévia escreve "3 dias por semana". O formulário de rotina entende "15min" (PRD-061).

**Como ficou, nos pontos em que a especificação deixava escolha:**

- **Encerrar** grava `endDate`: hoje, se a ocorrência de hoje foi feita ou fica aberta; ontem, nos outros casos. "Voltar a repetir" apaga o fim, e os dias parados não viram pendência.
- **Trocar para "Sem repetição"** com pendências até resolver é recusado, com a indicação de dispensar ou encerrar: sem a repetição elas não teriam onde aparecer.
- **Salvar sem mudar a regra não mexe nela**: nem no fim, nem no dia pulado.
- **Dia de meta já feito não muda de lugar.** Só um dia ainda sem progresso pode ser trocado ou retirado; a ocorrência intocada sai do banco e a mudança fica na auditoria.
- **Semana:** contas, prazos, mensais, intervalos e dias de meta aparecem junto das avulsas; repetições por dia da semana continuam em "Mostrar rotinas". O tempo das metas sem dia aparece só na faixa, fora da carga.
- **Captura:** a repetição nasce com "Pode ficar para depois"; uma caixa na própria prévia a torna pendente até resolver.

**Aceite.** Além dos testes do Lote B: criar e editar cada tipo pela tela nos dois tamanhos; as mesmas datas na prévia do formulário, no Hoje e na Semana; encerrar com pendências; dispensar e desfazer sem tocar em saldo; planejar, mover e concluir a meta sem duplicar; volta para a versão do Lote B com os builds reais.

### 8.6 Fase 4: projetos e prioridades (aprovada pelo autor em 16/12/2026)

**O que resolve.** Com mais de um projeto aberto, o app ainda não responde três perguntas: cabe tudo no meu tempo, qual vem primeiro e o que está travado. Cobre D-04, D-05, D-07, D-08, OP-04, OP-07, OP-08 e OP-15, mais PRD-007, 008, 017, 022, 040 e 050.

#### 8.6.1 O que já existe e o que falta

| Tema                | Já existe (Fases 1 a 3)                                                                             | Falta                                                                                        |
| ------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Visão dos projetos  | Cartões em Projetos; resumo na Evolução com próxima ação, "Parada há N dias" e "Pôr no dia"         | Uma linha por projeto, com as mesmas informações na mesma ordem, para comparar sem abrir     |
| Prioridade          | Nada: a lista segue a data de criação                                                               | Ordem escolhida pela pessoa                                                                  |
| Capacidade          | Tempo por dia, margem, carga e "Ver o que pode sair"                                                | Cruzar o que falta nos projetos com o tempo livre até o prazo                                |
| Próximas ações      | Próxima ação por projeto, com "Pôr no dia" e "Pôr na semana"                                        | Dizer quando o projeto não tem próxima ação ou está esperando algo de fora                   |
| Esforço restante    | "Falta 6h · 2h já com dia", somando as atividades cadastradas                                       | Estimar o que ainda não virou atividade                                                      |
| Marcos e entregas   | Etapas com nome e contagem                                                                          | Data e "o que fica pronto", opcionais, em cada etapa                                         |
| Dependências        | A ordem das etapas decide a próxima ação                                                            | "Esperando por…" numa atividade (resposta, entrega, pessoa)                                  |
| Pausa e retomada    | O botão muda o estado; as atividades continuam no Hoje e na Semana, e o projeto segue em "ativos"   | Escolher o destino das atividades, sair de "ativos" e retomar sem remontar tudo              |
| Encerramento        | "Encerrar com resultado alcançado", pendentes arquivadas, rotinas à escolha, reabertura com estorno | Registrar o resultado e o aprendizado; deixar de lado sem fingir que concluiu                |
| Objetivos e rotinas | Vínculos nos dois sentidos; encerramento trata as rotinas                                           | Ao encerrar, oferecer a avaliação do objetivo; ao pausar, perguntar pelas rotinas            |
| Recomendações       | Regra interna usada só em "Próximos compromissos", com pontuação                                    | "O que merece atenção" nos projetos e "Por que esta?" no Hoje, por regras em ordem, sem nota |

#### 8.6.2 Lote 4A: comparar e decidir a ordem (#140, publicado em 16/12)

**Implementado** na branch `feat/projetos-central`, sobre o Lote C. O texto abaixo descreve o que a tela faz.

**Tela Projetos.** Uma central com três partes: a resposta em palavras com as medidas, as listas (Ativos, Pausados e Encerrados) e, nos ativos, uma linha por projeto:

| Ordem | Projeto                                                                                         | Próxima ação                          | Falta fazer                    | Prazo e tempo livre                       |
| ----- | ----------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------ | ----------------------------------------- |
| 1     | Certificação em nuvem · Para _Passar na certificação_ · Etapa 1 de 3 · 5 de 8 atividades feitas | Revisar capítulo 3 · Domingo, 20 dez. | 17h45 · 14h10 sem dia          | 1 mar., em 75 dias · Cabe, 53h30 de folga |
| 2     | Aniversário da Lia · Etapa 1 de 2 · 1 de 5 atividades feitas                                    | Mandar os convites · Hoje             | 3h15 · 2 h sem dia             | 25 dez., em 9 dias · Não cabe, falta 1h17 |
| 3     | Organizar as finanças · Para _Ter reserva_ · 4 de 7 atividades feitas                           | Planilha de gastos · Amanhã           | pelo menos 1h30 · tudo com dia | Sem prazo                                 |

O layout segue a largura da lista, não a da janela: abaixo de 54 rem cada linha vira um cartão na mesma ordem de leitura. Abrir, editar, mover e arquivar ficam no menu da linha. O dia da próxima ação é o próprio botão que o muda, com desfazer.

- **Ordem:** setas na linha, menu ("Pôr em primeiro", "Subir", "Descer"), arrastar no desktop e, no celular, "Mudar a ordem", que deixa só nomes e setas. É sempre da pessoa, nada reordena sozinho, e a última mudança pode ser desfeita. Projeto novo entra no fim; pausado guarda o lugar.
- **"Cabe?"** responde a duas perguntas, sem remarcar nada:
  1. _O plano atual se sustenta?_ Ter dia antes do prazo não basta. Se o dia passa do tempo disponível, ou não tem tempo, o que passa é dito com a data. Quando vários disputam o dia, cede o projeto mais abaixo na ordem da pessoa; compromissos de fora contam como ocupados.
  2. _Dá para acomodar replanejando?_ O que precisa de lugar (sem dia, depois do prazo ou em dia cheio) é comparado com o tempo livre até o prazo, depois do que já está planejado, das rotinas, da margem e dos projetos acima. O mesmo tempo nunca serve a dois: cada projeto guarda os dias mais perto do próprio prazo. Projeto sem prazo não reserva tempo.
- **Respostas:** "Cabe"; "Cabe usando a margem", também quando o plano atual já a ocupa; "Cabe se remarcar", com quanto está em dias cheios; "Cabe se dividir", quando uma atividade é maior que o tempo livre de qualquer dia; "Não cabe", com quanto falta; "Sem prazo", "Sem duração para calcular" e "Prazo passou". Sem tempo informado, só o ritmo.
- **Resposta provisória:** os 15 min de uma atividade sem duração são convenção, não mínimo. Com alguma assim, ou com trabalho em dia sem tempo informado, a tela diz "Parece caber". "Talvez não caiba" só aparece quando esses minutos decidem o resultado; se já não cabe sem eles, é "Não cabe". O total passa a dizer "cerca de", e projeto sem nenhuma duração não mostra total.
- **Limite da conta:** são lidas as próximas 12 semanas. Prazo mais longo repete o padrão das últimas quatro, descontando o que já tem dia lá na frente, e o texto passa a dizer "cerca de". A mais de dois anos a tela mostra a distância real e só o ritmo, sem comparar. Dia sem tempo informado conta como zero, com aviso.
- **Fonte única:** os dias saem de `readDayPlans`, a conta da Semana; a central e a página do projeto usam o mesmo `projectBoard`. O que passa de um dia é o mesmo número nas três telas.
- **"Ver a conta"**, na própria linha, abre os três progressos, o que falta em partes e a conta do "Cabe?", linha a linha. A página do projeto mostra a mesma conta.
- **Estimativa do que falta**, opcional: horas além das atividades, no formulário ou em "Ajustar a estimativa", dentro da conta, com desfazer. A conta mostra o valor original, quanto já virou atividade e o que resta. Regras:
  - criar atividade depois da estimativa desconta dela, e mudar a duração dessa atividade acompanha: o total não muda;
  - concluir ou arquivar tira as horas do que falta, sem devolvê-las à estimativa; restaurar volta ao que era;
  - atividade que amplia o escopo não se distingue sozinha de uma já prevista: "Voltar a 12 h" repõe a estimativa inteira num toque;
  - rotinas e repetições não descontam.
- **Projetos demais:** avaliado por esforço e capacidade, nunca por quantidade. O topo separa esforço total que falta, ainda sem dia (com o que falta detalhar), atividades sem duração, planejado em 7 dias e livre em 7 dias. O total nunca é comparado com uma semana: cada prazo é comparado com o tempo até ele. Faltando dado, a tela pede o dado em vez de concluir.
- **Próxima ação** é a primeira atividade que dá para fazer, na ordem das etapas. Ficam de fora as de "Algum dia" e o ritmo (rotina, repetição e revisão). Sem nenhuma, a linha diz por quê. É uma regra só (`nextActivity`) para a central, a Evolução, o objetivo e a página do projeto.
- **Três progressos, sem misturar:** atividades feitas, etapas completas e último resultado registrado no objetivo ligado (ou o resultado esperado, quando não há objetivo).
- **Estados:** em andamento não ganha selo; só o que pede atenção ganha ("Não começou", "Parado há N dias"). Pausado saiu dos ativos também na Evolução (D-07).
- **Entre projetos:** a página do projeto tem anterior, próximo e uma lista para ir direto a outro, na mesma ordem.

#### 8.6.3 Lote 4B: pausar, retomar, marcar e encerrar (#141, publicado em 16/12)

- **Pausar** mostra antes quais atividades têm dia e sugere **Sem dia**; Algum dia e Manter nos dias são as alternativas. Com prazo final ou em rotina, só muda o que a pessoa marcar. Repetição avulsa, atividade já começada, concluída e arquivada não são tocadas. O projeto sai dos ativos e conserva o lugar na ordem. A pausa inteira pode ser desfeita; se alguma atividade mudou depois, o desfazer recusa tudo em vez de fazer pela metade.
- **"Lembrar de retomar em"** é opcional. No dia, Projetos mostra uma linha com "Retomar" e "Agora não". Nada volta sozinho.
- **Retomar** devolve só o que a pausa mudou e que a pessoa não mexeu depois, inclusive as rotinas pausadas junto. Data passada nunca volta: a atividade fica em Sem dia. Também pode ser desfeito.
- **Marcos:** em cada etapa do formulário, "Marco desta etapa" abre a data e "O que fica pronto", os dois opcionais. O próximo marco aparece na linha do projeto e na etapa; na Semana, é uma marca no dia, fora da carga. Não entra na conta do "Cabe?".
- **Esperando por…:** no ⋯ da atividade ou na página da missão, um texto curto e, se quiser, uma data para conferir. Enquanto espera, ela deixa de ser a próxima ação, mantém o dia que tinha e o projeto mostra o que espera. "Já chegou" desfaz a espera. Não há dependências entre atividades (PRD-022).
- **Encerrar com resultado** ganhou "O que resultou" e "O que aprendi", opcionais, que também podem ser escritos depois. Com objetivo ligado, há um atalho para avaliá-lo. O bônus é o mesmo com ou sem texto.
- **Deixar de lado** é a saída para o projeto que não vai continuar: motivo opcional, pendentes arquivadas com a marca que permite voltar, nenhuma conclusão e nenhum bônus. Fica em "Encerrados" com a data e o motivo. Na lista, ocupa o lugar de "Arquivar" nos projetos abertos, que deixava atividades no plano; "Arquivar" continua nos concluídos. As regras da §8.4 não mudam.

#### 8.6.4 Lote 4C: o que merece atenção (#142, publicado em 16/12)

Regras em ordem fixa, sem nota nem pontuação (`projectAttention.ts`). A primeira que valer dá o motivo, com os dados usados. No máximo três itens, pela ordem das regras e, nela, pela ordem da pessoa. Cada um tem uma ação e "Agora não".

| Ordem | Situação do projeto                                    | Motivo mostrado                                      | Ação                               |
| ----- | ------------------------------------------------------ | ---------------------------------------------------- | ---------------------------------- |
| 1     | Marco ou prazo em até 7 dias, com algo sem dia até ele | "Prazo sexta, 18 dez.; 1h30 sem dia até lá"          | Pôr no dia, só nos dias até a data |
| 1     | Marco ou prazo vencido, com algo aberto                | "O prazo era 10 dez; 2 atividades continuam abertas" | Rever a data                       |
| 2     | Não cabe até o prazo                                   | "Pede 1 h a mais por semana até 5 abr."              | Ver a conta                        |
| 3     | Data de conferir uma espera chegou                     | "Esperando o banco; você ia conferir hoje"           | Já chegou ou Adiar                 |
| 4     | Sem próxima ação                                       | "Nenhuma atividade ainda"                            | Criar próxima ação                 |
| 5     | Parado há 14 dias, sem nada com dia                    | "Último passo em 2 dez."                             | Pôr no dia ou Pausar               |

- **Falta de dado não é falta de progresso.** Sem duração, a regra 1 conta atividades em vez de horas. Sem tempo informado, a regra 2 se cala; quando o resultado depende de um dado que falta, ela diz "Pode não caber" e qual é o dado.
- **Ficam de fora** os pausados, o que está em Algum dia, o que espera sem data para conferir e o projeto que vive só de rotinas.
- **"Agora não"** cala o projeto por 7 dias e tem desfazer. Só volta antes se surgir algo acima na ordem das regras ou se o próprio fato mudar (outra data, outra espera). É preferência do navegador (`localStorage`), como o convite da Roda: não é dado da pessoa e não entra no backup.
- **No Hoje**, o cartão "Próxima missão" ganhou a linha de motivo (`nextReason.ts`), da primeira regra que valer: escolhida por você; em andamento; prazo vencido, hoje ou amanhã; importante; serve ao projeto nº 1, só se a pessoa definiu a ordem; é a próxima na ordem do dia. Quando outra atividade do dia tem prazo mais perto, em até 7 dias, o cartão a cita, sem trocar a ordem. Isso encerra a D-04: o cartão fica, com finalidade.
- **Na Evolução**, o bloco de projetos mostra só o que merece atenção e leva à comparação, em vez de repetir a lista.

#### 8.6.5 Dados e volta

Sem mudança de schema (7) nem de backup (formato 5). Só campos opcionais, ao lado dos atuais:

| Onde    | Campo                                                  | Por que assim                                                                                  |
| ------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Projeto | `rank`, `effortLeft {extra, at}`                       | As versões anteriores não os leem e não os apagam ao editar o projeto                          |
| Projeto | `milestones {etapa: {date, deliverable}}`              | Fora de `stages`: a edição antiga recria cada etapa só com `id` e `title`                      |
| Projeto | `pause {at, resumeOn, moved[], routines[]}`, `outcome` | "Deixado de lado" é `arquivado` com `outcome.kind`; um estado novo faria o backup ser recusado |
| Missão  | `waiting {for, until}`                                 | A versão anterior só volta a tratá-la como próxima ação                                        |

As três primeiras linhas e a da missão foram medidas no 4B com os builds do 4A e do Lote C: as duas versões abrem, editam e devolvem o backup sem apagar nenhum desses campos. O que a versão anterior não faz: retomar um projeto pausado no 4B não devolve os dias, e restaurar um projeto deixado de lado não traz as atividades arquivadas, que continuam em Missões para restaurar uma a uma. Cada lote leva o ensaio de volta com os builds reais, uma vez. Nenhum lote toca bônus, estorno, economia ou RPG.

**Contratos que o 4A deixa para os próximos.** O 4B só precisa ensinar `nextActivity` a pular o que está esperando, e todas as telas passam a dizer o mesmo. Pausar não mexe em `rank`: `mergeOrder` conserva o lugar do pausado. O 4C lê `projectBoard`, que entrega prazo, conta do "Cabe?", dias parado e motivo da falta de próxima ação em campos separados, sem nota. Os campos do 4B continuam só nesta tabela; nada foi gravado antes da hora.

#### 8.6.6 Aceite

Cenário C4 da auditoria (dois projetos disputam o mesmo tempo), com dados sintéticos:

1. Dizer, em até 10 segundos na lista e sem abrir nenhum projeto, qual cabe, qual não cabe e o que está travado.
2. Trocar a ordem muda a resposta de "Cabe?" dos dois, e a conta detalhada fecha com a Semana.
3. Pausar tira as atividades do Hoje e da Semana conforme a escolha; retomar devolve só o que a pausa mudou.
4. Projeto simples continua só com o nome; nenhum campo novo é obrigatório nem aparece aberto.
5. Deixar de lado e reabrir não alteram recibos nem saldos.
6. Toda recomendação tem motivo e pode ser dispensada; nenhuma muda a ordem.
7. Jornada inteira por teclado, com a camada Desligada, em 1440 e 390 px, sem texto operacional abaixo de 12 px.

**Entrega.** Três lotes, cada um utilizável sozinho, com uma prévia e um PR: 4A, 4B e 4C, nessa ordem. O 4A responde à falha principal da auditoria. O 4C depende dos marcos e das esperas do 4B.

**Fora desta fase:** gráfico de Gantt, dependências em rede, porcentagem como sucesso, replanejamento automático, e o esforço por foco e a revisão semanal integrada (Fase 5).

#### 8.6.7 Decisões do autor (16/12/2026)

| ID  | Decisão                                                                                                                                                                                                                    |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | **Prioridade:** ordem manual, nunca automática, fácil de mudar inclusive sem arrastar. Prioridade, urgência, prazo, estado e atenção ficam separados                                                                       |
| P2  | **Dependências:** "Esperando por…" e a ordem das etapas. Sem rede de dependências, caminho crítico ou Gantt                                                                                                                |
| P3  | **Pausa:** "Sem dia" sugerido, mediante confirmação e com a lista do que muda. Prazos e rotinas não mudam sozinhos; retomar devolve só o que a pausa mudou; arquivadas e concluídas preservadas; dá para desfazer          |
| P4  | **Excesso:** por capacidade e esforço, não por quantidade. As cinco medidas ficam separadas, sem comparar o total de um projeto longo com uma semana, sem contar atividade duas vezes e sem precisão que os dados não deem |
| —   | **Ordem de entrega:** 4A primeiro, sobre o Lote C. Direção do 4B e do 4C aprovada; qualidade visual faz parte da entrega                                                                                                   |

### 8.7 Fase 5: controle e melhoria (planejada em 16/12/2026)

O autor autorizou em 16/12 a implementação, a integração e a publicação dos lotes previstos, cada um com testes, CI e ensaio de volta. Só voltam a ele risco de perda de dados, mudança estrutural, mudança de escopo ou decisão fora do planejamento.

#### 8.7.1 Os quatro lotes

| Lote | Entrega utilizável sozinha                                                                      | Achados e oportunidades                             |
| ---- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| 5A   | Voltar depois de uma ausência e destravar uma atividade sem sair do lugar                       | PRD-012, PRD-024, OP-11, OP-12                      |
| 5B   | A revisão semanal passa por focos, objetivos, projetos e capacidade, com um sinal só para áreas | PRD-011, PRD-026, PRD-027, D-02, D-09, OP-06, OP-10 |
| 5C   | Controle: esforço, progresso e resultado por projeto, objetivo e foco; tempo por área           | PRD-005, PRD-010, PRD-036, OP-05, OP-09, OP-14      |
| 5D   | Revisão estratégica opcional, aberta pela pessoa ou na periodicidade que ela escolher           | D-02, F-I                                           |

#### 8.7.2 Lote 5A: retomar e destravar

**Retomar.** Depois de 7 dias sem nenhum registro (conclusão, execução, captura ou edição), e se houver algo aberto de antes, o Hoje mostra um ponto de partida (`comeback.ts`):

- **Começar com uma só:** abre a execução da próxima missão.
- **Arrumar o que ficou:** lista as avulsas sem progresso de dias passados e as datas pendentes de repetições. A pessoa marca quais e manda todas para Algum dia, Sem dia ou o arquivo; as datas de repetição podem ser dispensadas. Nada vem marcado, e uma ação se desfaz inteira.
- **Revisar a semana:** abre a revisão.
- **"Agora não"** esconde o ponto de partida desta ausência, só neste navegador. Ele também some quando algo é concluído ou registrado hoje.

Atividade com progresso, de rotina ou numa sessão aberta fica fora da lista e continua no Hoje. A arrumação em lote não escolhe dia: levar tudo para outra data esconderia o excesso. O mesmo lote abre pelo grupo "Paradas há mais tempo". O cabeçalho do Hoje deixa de contar as paradas como o que falta fazer hoje.

**Destravar.** "Dividir em passo menor" abre uma ficha no próprio lugar (⋯ do Hoje, página da missão e revisão). Os passos novos entram antes do primeiro ainda não feito, as marcas já feitas continuam nos mesmos passos, e há desfazer. O próximo passo aparece na linha do Hoje, e a lista de passos, na página da missão.

#### 8.7.3 Lote 5B: revisão semanal integrada

- **Continuam três passos.** A versão publicada recusa um passo que não conhece, então um passo novo gravado impediria a volta. O passo 2 passa a se chamar "Direção" e reúne objetivos, projetos e áreas.
- **Projetos:** para cada ativo, o que andou na semana e, se houver, o motivo e a ação da §8.6.4.
- **Áreas, um sinal só:** "sem registro há 19 dias", só para área em foco e com algo aberto. Vale na Evolução e na revisão. Sai o rótulo "negligenciada" (5.5: ausência de registro não é negligência).
- **Capacidade da próxima semana** abre o passo 3, com a conta da Semana.
- **Focos:** uma frase só, sem limite (D-09). Quando a próxima semana já passa do tempo informado, ela diz isso junto do número de focos.
- **Sair e voltar** retoma o mesmo passo (PRD-024).

#### 8.7.4 Lote 5C: controle

- Os indicadores ganham página própria, dentro da Evolução e igual nas três camadas. `/progresso` fica com o extrato do jogo; na Desligada, continua levando aos indicadores.
- Esforço, progresso e resultado em colunas separadas, por projeto, objetivo e foco, sem nota nem causa (5.4).
- Tempo por área, dizendo quanto foi medido e quanto é estimado, e quais áreas estão em foco. Sem proporção ideal (5.5).
- Cada bloco mostra o resumo, e o detalhe abre sob demanda (PRD-036).

#### 8.7.5 Lote 5D: revisão estratégica

- Opcional. A pessoa abre quando quiser ou escolhe ser lembrada a cada mês ou trimestre, por uma linha na Evolução. Sem contagem de atraso.
- Percorre focos, objetivos e resultados do período e guarda uma nota curta, em um campo opcional do perfil. Sem schema novo e sem mudar o formato do backup. Antes de publicar, o ensaio confere que a versão anterior aceita e preserva esse campo; se não aceitar, a leitura sai numa versão antes da escrita. **Conferido em 16/12:** o 5C abre o banco, grava no perfil, exporta e importa sem perder a nota nem o lembrete (`profile.strategicReview`), então leitura e escrita saem juntas.

#### 8.7.6 Dados, volta e aceite

Os lotes 5A a 5C não criam campo novo. Saldos e recibos não mudam em nenhum deles. Cada lote fecha com ida e volta contra a versão publicada, usando os builds reais e dados sintéticos.

- [x] Voltar depois de 3 semanas: ponto de partida claro, arrumação em lote e nenhuma contagem de atraso como culpa (C5)
- [x] Dividir em passo menor sem sair da tela, com o próximo passo visível no Hoje
- [x] A revisão semanal passa por focos, objetivos, projetos e capacidade, e retoma no mesmo passo (C6)
- [x] Esforço, progresso e resultado separados por projeto, objetivo e foco, sem ver o jogo
- [x] Revisão estratégica opcional, sem cobrança

### 8.8 Fase 6: refino e validação (planejada em 16/12/2026)

Fecha o que as fases anteriores adiaram. Nenhum item muda schema, formato de backup, economia ou RPG.

#### 8.8.1 Os três lotes

| Lote | Entrega utilizável sozinha                                                                    | Achados                                                       |
| ---- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| 6A   | Não perder nada sem aviso e entender o que o app diz                                          | PRD-069, -039, -064, -023, -042, -057, -058, -063, -053, -054 |
| 6B   | Ler e operar bem: contraste, tamanho, estado desabilitado, nomes e aviso que não cobre a tela | PRD-032, -034, -037, -038, -033, -013 (mm:ss), -066, D-12     |
| 6C   | Começar sem tropeço e abrir rápido: primeiro uso, Configurações, Áreas e primeira carga       | PRD-031, -059, -060, -062, -035, -067                         |

Antes de cada lote, cada achado é conferido no código atual: vários já podem ter sido resolvidos no caminho. O que já estiver certo só é marcado na matriz.

O que mudou em cada um:

- **6A** (#147): pergunta antes de perder edição; "Fazer agora" em missão de outro dia; backup recusado diz o registro; proteção do armazenamento pedida uma vez.
- **6B** (#148): nada abaixo de 12 px nas telas do dia a dia; fonte decorativa a partir de 22 px; botão desabilitado se distingue; aviso de conclusão fora da lista; cronômetro visível no Hoje.
- **6C** (#149): no celular, adicionar ao dia vem antes da preparação opcional; "Iniciar dia" diz o que faz; a Discreta só mostra XP quando houve; Configurações termina com o aplicativo, e a publicação fica recolhida; Áreas com cartões curtos e criação em uma linha; pinturas do Hoje e de Missões em cópia leve (`scripts/optimize-banner-art.py`), e as originais saem do pré-cache.
- **Arte na Desligada** (PRD-041, D-03): conferida nas telas; fica, porque não atrapalha a leitura nem a navegação.

#### 8.8.2 Validação

A jornada inteira (C1 a C7) refeita por agente, com perfis sintéticos e com a Desligada, em desktop e 390 px. É indicador auxiliar: a validação humana é a do autor, no uso próprio (D-13).

Resultado em 17/12, sobre o 6C, igual nos dois tamanhos:

- primeira missão capturada em 1 ação, com o campo visível sem rolar;
- do objetivo à próxima ação na semana em 3 cliques (limite: 6), com desfazer;
- repetição "toda seg, qua e sex" criada pela captura;
- dia e semana dizem quanto passa do tempo disponível; a próxima missão diz por quê;
- tirar de hoje e desfazer devolve o plano como estava;
- retomada depois de 21 dias sem tom de cobrança;
- backup exportado e importado de volta;
- 14 telas na Desligada sem termo do jogo (Configurações fora da busca: é onde a camada é escolhida), sem transbordo e sem erro no console.

Primeira carga de Hoje e Missões: de 3,2 MB para 1,5 MB no desktop e 1,3 MB no celular. Áreas: de 152 para 39 controles visíveis no perfil S2.

#### 8.8.3 Fica fora

Busca global (OP-18, PRD-065), fechamento diário (OP-16) e método no primeiro uso (OP-20) continuam condicionados a evidência de uso. PRD-068 também: nenhum avaliador tropeçou. O RPG é a Fase 7, adiada.

## 9. Decisões técnicas ainda indispensáveis

Só o que falta para começar a Fase 2. As decisões de produto D-01 a D-13 já estão tomadas.

| #    | Pergunta                                           | Opções                                                                 | Recomendação                                                                       | Bloqueia                    |
| ---- | -------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------- |
| DT-1 | Onde guardar objetivos na primeira fatia?          | A: `profile.objectives`, schema 6 · B: entidade própria, schema 7      | **Decidido: B** (autor, 08/12; estrutura em §8.2.1)                                | —                           |
| DT-2 | Vínculo de esforço: atual ou fixado na ocorrência? | Calculado pelo vínculo atual · gravar `objectiveId` na ocorrência      | Vínculo atual, com a tela dizendo isso; fixar só se a revisão estratégica precisar | Fase 2                      |
| DT-3 | Missão avulsa pode ligar direto a um objetivo?     | Sim, só sem projeto nem rotina · não (exigir projeto)                  | Sim, só sem projeto nem rotina (5.7: "Marcar consulta" serve a "Dormir melhor")    | Fase 2                      |
| DT-4 | Reversão de publicação depois de mudar o schema    | No-op na release anterior · exportar e importar · só corrigir à frente | Release N de compatibilidade e dados antes da fatia (§8.2.3)                       | Primeira migração de schema |

## 10. Critérios de aceitação de produto e base de regressão

Os critérios valem progressivamente. "Cenário" refere-se aos 7 cenários de `08-persona-P0.md` (C1 a C7) e aos perfis sintéticos do semeador da auditoria:

- S0: vazio;
- S1: iniciante;
- S2: rotina comum;
- S3: com medidas;
- S4: volume alto;
- S-ausente: 3 semanas fora.

A reexecução por agente é indicador auxiliar, não validação humana (D-13). O que vale é a avaliação do autor na prévia e no uso próprio.

| Critério (seção 12 do pedido)       | Cenário / perfil           | Fase | Como verificar                                                                                                |
| ----------------------------------- | -------------------------- | ---- | ------------------------------------------------------------------------------------------------------------- |
| Criar atividade simples rapidamente | F-07 / S0, S2              | 1–6  | Captura em 1 linha e ≤ 3 ações (regressão do ponto forte); E2E existentes                                     |
| Recorrência em dias específicos     | C2 / S2                    | 3    | Rotina de seg, qua e sex cria só nesses dias; não concluída segue a regra do tipo escolhido (D-11)            |
| Transformar objetivo em ações       | C1 / S2                    | 2    | Objetivo → projeto → próxima ação planejada na semana, em ≤ 6 ações                                           |
| Vincular projetos e rotinas         | C1 / S2, S3                | 2    | Os dois sentidos navegáveis; desligar não apaga nada                                                          |
| Saber o que priorizar e por quê     | C3 / S4                    | 4    | Cada sugestão tem motivo em texto; nada reordena sozinho                                                      |
| Saber se o plano cabe               | C2, C3 / S2, S4            | 3    | Total do dia e da semana com rotinas, estimadas × "15 min*" × sem estimativa, contra a disponibilidade do dia |
| Reorganizar diante de imprevistos   | C3 / S4                    | 1, 3 | Remover de hoje com destino e desfazer (Fase 1); remarcar igual em Hoje e Semana (Fase 3)                     |
| Administrar projetos concorrentes   | C4 / S2, S3                | 4    | Comparação lado a lado com carga estimada; pausar com destino                                                 |
| Acompanhar resultados reais         | C1, C6 / S3                | 2, 5 | Objetivo com resultado registrado separado de esforço e progresso                                             |
| Revisar e ajustar a direção         | C6 / S2                    | 5    | Revisão semanal passa por objetivos e projetos; estratégica opcional                                          |
| Retomar sem acúmulo punitivo        | C5 / S-ausente             | 5    | Ponto de partida claro, ação em lote, sem contagem de "atrasos" como culpa                                    |
| Produtividade sem o RPG             | todos / Desligada          | 1    | Varredura de termos zerada; todos os fluxos acima concluídos com a Desligada                                  |
| Confiar na preservação dos dados    | — / S2 + registro inválido | 1    | PRD-090; ida e volta do backup; persistência pedida                                                           |

## 11. Sequência de implementação

1. **Fase 0 e Fase 1, concluídas** (08/12). Especificação, matriz e correções no branch `fix/confiabilidade-fase1`. A prévia de objetivos está no branch `proto/previa-objetivos` (07359b1), aprovada no conceito, e a avaliação visual continua com o autor.
2. **Fase 2, a primeira fatia integrada:** Objetivo → Projeto e rotina → Planejamento → Execução → Resultado → Revisão. Parte da prévia 07359b1, sem repetir auditoria, benchmarking ou especificação. Duas entregas (§8.2.3):
   - **2a. Release N, compatibilidade e dados.**
     - Conteúdo: schema 7 aditivo, serviços, validação, backup formato 5 e tratamento de `versionchange`, com os testes da §8.2.3.
     - Sem tela de objetivos.
     - **Publicar a N faz o upgrade do banco pessoal:** exige a aprovação específica de migração que ainda não foi dada.
     - **Implementada** no branch `feat/objetivos-dados` (estado e trava de publicação na §8.2.3).
   - **2b. Release N+1, a fatia.** As telas da prévia passam a gravar nas tabelas da N:
     1. objetivo dentro da Evolução, com vínculos nos dois sentidos;
     2. "Pôr na semana" e "Pôr no dia" a partir do objetivo e do projeto;
     3. execução no Hoje como já é;
     4. avaliação de resultado, com "Recuou";
     5. passo de objetivos na revisão semanal.

     **Implementada** e publicada em 16/12 (#136):
     - projetos, rotinas e missões avulsas (DT-3) vinculados nos dois sentidos; a missão de projeto ou rotina mostra o objetivo herdado;
     - "Pôr no dia" e "Pôr na semana" (próximos 7 dias ou outra data) no objetivo, no projeto e na revisão, pelos serviços do Hoje e da Semana (`PlaceTask.svelte`);
     - a revisão semanal mostra os objetivos ativos no passo "A próxima semana", opcional e sem passo novo: esforço, última avaliação, próximo passo e a mesma ficha de avaliação (`ReviewObjectives.svelte`, `AssessmentForm.svelte`);
     - a lista de projetos e a Evolução contam só atividades finitas, como a página do projeto; rotinas aparecem à parte.

     Progresso do projeto pela §8.3, só na exibição: atividades finitas separadas de rotinas, etapas próprias, esforço, progresso e resultado separados.

   - **Qualidade visual e de uso** fazem parte do critério de pronto:
     - prévia com link semeado, em desktop e em 390 px;
     - tipografia D-12;
     - nenhum texto operacional abaixo de 12 px nas telas tocadas;
     - a jornada inteira da fatia feita só com teclado e com a Desligada.
   - **Encerramento explícito do projeto e conclusão automática sem rotinas:** a especificação direcionada está na §8.4, com as decisões E1–E3 para o autor. Só depois da aprovação, código.
3. **Fase 3** em três lotes (decisões e estado na §8.5): A, capacidade e replanejamento (#137, publicado em 16/12); B, compatibilidade das repetições (#138, publicado em 16/12); C, tipos de repetição e metas de frequência (#139, publicado em 16/12).
4. **Fases 4 e 5** em lotes, cada um com prévia. A Fase 4 está na §8.6, com as decisões do autor: 4A (#140), 4B (#141) e 4C (#142), publicados em 16/12; a fase está encerrada. A Fase 5 está na §8.7, em quatro lotes: 5A (#143), 5B (#144), 5C (#145) e 5D (#146), publicados em 16/12; a fase está encerrada. A Fase 6 fecha o que ficou, em três lotes (§8.8): 6A (#147), 6B (#148) e 6C (#149), publicados em 17/12. O autor aprovou o encerramento funcional das Fases 1 a 6 em 17/12. A consolidação de interface e as validações que faltavam estão na [Fase 6D](FASE-6D.md): direção B escolhida com ajustes, correções no lote 6D-1. O RPG fica fora (Fase 7).

## 12. Fundamentação bibliográfica

As referências fundamentam princípios, não provam que uma implementação funciona. A conferência foi feita em 07/12/2026 por busca pontual. "Confirmado" vale para título, autores, ano e veículo; o DOI é marcado à parte quando não foi possível confirmá-lo numa fonte.

| Referência                                                                                                                                                                                                                   | Princípio que apoia                                                                                              | Verificação                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Locke, E. A.; Latham, G. P. (1990). _A Theory of Goal Setting & Task Performance_. Prentice Hall                                                                                                                             | Objetivo com resultado e critério conferível (D-01)                                                              | Confirmado (catálogo de biblioteca); livro, sem DOI                                    |
| Locke, E. A.; Latham, G. P. (2002). Building a practically useful theory of goal setting and task motivation. _American Psychologist_, 57(9), 705–717. doi:10.1037/0003-066X.57.9.705                                        | Objetivos específicos com retorno de progresso; o critério de sucesso fica opcional                              | Confirmado                                                                             |
| Sheldon, K. M.; Elliot, A. J. (1999). Goal striving, need satisfaction, and longitudinal well-being: The self-concordance model. _JPSP_, 76(3), 482–497. doi:10.1037/0022-3514.76.3.482                                      | Campo "motivo" opcional; objetivos escolhidos pelo usuário, nunca impostos (5.3)                                 | Confirmado                                                                             |
| Ordóñez, L. D.; Schweitzer, M. E.; Galinsky, A. D.; Bazerman, M. H. (2009). Goals gone wild: The systematic side effects of overprescribing goal setting. _Academy of Management Perspectives_, 23(1), 6–16                  | Metas não obrigatórias, sem meta universal, porcentagem ou prazo forçados (5.5)                                  | Confirmado; DOI não verificado                                                         |
| Harkin, B. et al. (2016). Does monitoring goal progress promote goal attainment? A meta-analysis of the experimental evidence. _Psychological Bulletin_, 142(2), 198–229. doi:10.1037/bul0000025                             | Registro de progresso e resultado no objetivo (F-F, F-G)                                                         | Confirmado                                                                             |
| Wang, G.; Wang, Y.; Gai, X. (2021). A meta-analysis of the effects of mental contrasting with implementation intentions on goal attainment. _Frontiers in Psychology_, 12, 565202. doi:10.3389/fpsyg.2021.565202             | "Como vou saber" e próxima ação concreta; os autores apontam viés de publicação, então efeito modesto            | Confirmado                                                                             |
| Gollwitzer, P. M.; Sheeran, P. (2006). Implementation intentions and goal achievement: A meta-analysis of effects and processes. _Advances in Experimental Social Psychology_, 38, 69–119. doi:10.1016/S0065-2601(06)38002-1 | Planejar "quando e onde" (dia e hora na Semana); rotinas contextuais "depois de…" (Fase 3)                       | Confirmado                                                                             |
| Lally, P.; van Jaarsveld, C. H. M.; Potts, H. W. W.; Wardle, J. (2010). How are habits formed: Modelling habit formation in the real world. _European Journal of Social Psychology_, 40(6), 998–1009. doi:10.1002/ejsp.674   | Hábito sem punição por falha isolada (D-11). **Não** usar prazo fixo: a variação individual no estudo foi grande | Confirmado                                                                             |
| Aeon, B.; Faber, A.; Panaccio, A. (2021). Does time management work? A meta-analysis. _PLOS ONE_, 16(1), e0245066. doi:10.1371/journal.pone.0245066                                                                          | Gestão do tempo como apoio ao bem-estar, não só à produção (5.6)                                                 | Confirmado                                                                             |
| Buehler, R.; Griffin, D.; Ross, M. (1994). Exploring the "planning fallacy": Why people underestimate their task completion times. _JPSP_, 67(3), 366–381                                                                    | Comparar estimado × registrado; margem opcional (D-06)                                                           | Confirmado; DOI (10.1037/0022-3514.67.3.366) não verificado                            |
| Zhu, M.; Yang, Y.; Hsee, C. K. (2018). The mere urgency effect. _Journal of Consumer Research_, 45(3), 673–690                                                                                                               | Sugestões que mostram importância e objetivo, não só prazo (D-05)                                                | Confirmado; DOI não verificado                                                         |
| Leroy, S. (2009). Why is it so hard to do my work? The challenge of attention residue when switching between work tasks. _Organizational Behavior and Human Decision Processes_, 109(2), 168–181                             | Retomada clara de tarefa interrompida; menos trabalho simultâneo                                                 | Confirmado; DOI não verificado                                                         |
| Literatura sobre múltiplos objetivos simultâneos; limite de trabalho em andamento do Kanban                                                                                                                                  | Aviso suave de excesso de projetos ativos, sem limite rígido (D-09, OP-07)                                       | Não verificado: o pedido não indica fonte específica                                   |
| Li, I.; Dey, A. K.; Forlizzi, J. (2010). A stage-based model of personal informatics systems. _CHI 2010_, 557–566                                                                                                            | Coleta → reflexão → ação: o registro precisa levar a ajuste (F-G, revisão)                                       | Confirmado; DOI não verificado                                                         |
| Epstein, D. A.; Ping, A.; Fogarty, J.; Munson, S. A. (2015). A lived informatics model of personal informatics. _UbiComp 2015_, 731–742. doi:10.1145/2750858.2804250                                                         | Pausas e abandono de registro são normais (retomada sem culpa, 5.6)                                              | Confirmado                                                                             |
| Etkin, J. (2016). The hidden cost of personal quantification. _Journal of Consumer Research_, 42(6), 967–984. doi:10.1093/jcr/ucv095                                                                                         | Medir é opcional; não medir a vida inteira (5.5)                                                                 | Confirmado                                                                             |
| Amershi, S. et al. (2019). Guidelines for human-AI interaction. _CHI 2019_. doi:10.1145/3290605.3300233                                                                                                                      | Sugestões explicáveis, fáceis de ignorar e corrigir (D-05)                                                       | Confirmado                                                                             |
| Rodden, K.; Hutchinson, H.; Fu, X. (2010). Measuring the user experience on a large scale: User-centered metrics for web applications. _CHI 2010_, 2395–2398. doi:10.1145/1753326.1753687                                    | Metas de produto ligadas a sinais e métricas (HEART) para avaliar fases, sem métricas de vaidade                 | Confirmado                                                                             |
| Nielsen Norman Group: Progressive Disclosure; Heuristic Evaluation; Usability Testing (nngroup.com)                                                                                                                          | Detalhes avançados sob demanda (5.2); método das avaliações                                                      | Parcial: o tema foi confirmado em páginas da NN/g, mas o artigo e a data originais não |
| W3C (2023). Web Content Accessibility Guidelines (WCAG) 2.2. Recomendação W3C de 5 out. 2023. https://www.w3.org/TR/WCAG22/                                                                                                  | Meta AA (Fase 6 e componentes da Fase 1)                                                                         | Confirmado                                                                             |
| Todoist: retirada do recurso Goals em 13/07/2026                                                                                                                                                                             | Objetivo leve, sem burocracia (D-01)                                                                             | Confirmado na auditoria (`evidencias/verificacao-benchmarking.md`)                     |
