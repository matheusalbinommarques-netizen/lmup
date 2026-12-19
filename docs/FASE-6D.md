# Fase 6D: consolidação da produtividade (17/12/2026)

Última etapa antes do RPG (Fase 7, que continua adiada). Reúne a reconciliação da auditoria, as medições que faltavam e a reorganização da interface.

**Decisão do autor (17/12):** proposta **B, com ajustes** (seção 6). O lote **6D-1**, só de correções, foi publicado em 17/12 (#150, versão 603fbffabdb2f0fa). O autor aprovou a prévia refinada da B, sem a busca global, e o **6D-2** (seção 4.3) foi publicado em 17/12 (#151 e #152, versão 76b28fde28ff237f). O **6D-3** (seção 4.4) foi publicado em 18/12 (#153, versão 9622ff8fd9de80fe).

Base: commit f556912, versão publicada 85d8c407a48024bb, dados sintéticos (perfil S2, camada Desligada, salvo indicação).

## 1. Reconciliação da auditoria

A situação item a item está na [matriz](ADMINISTRACAO-PESSOAL-MATRIZ.md). O que continua aberto:

| ID                  | O que falta                                                                  | Destino                           |
| ------------------- | ---------------------------------------------------------------------------- | --------------------------------- |
| PRD-021             | Escolher a parte da Roda na própria área; corrigir o texto do primeiro uso   | **6D-1, corrigido**               |
| PRD-038             | Três regras sérias de acessibilidade (V1)                                    | **6D-1, corrigido**               |
| PRD-042             | Quatro expressões que sobraram                                               | **6D-1, corrigido**               |
| PRD-056             | "Voltar" devolver à tela de origem                                           | **6D-1, corrigido**               |
| PRD-050, PRD-068    | Próxima missão repetida; quadrado na Lista e círculo no Hoje                 | B refinada                        |
| PRD-036             | Página do projeto longa                                                      | B refinada                        |
| PRD-066             | Cores e `!important` dispersos: cai nos componentes refeitos, sem virar meta | Com as telas                      |
| OP-16, OP-18, OP-20 | Fechamento diário, busca global, método no primeiro uso: adiados por decisão | Roteiro de uso                    |
| D-13                | Uso real do autor                                                            | [Roteiro](ROTEIRO-USO-14-DIAS.md) |

## 2. Validação complementar

| #   | Critério             | Resultado em 17/12                                                                                                                                                                                                             | Situação            |
| --- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------- |
| V1  | Acessibilidade (axe) | 15 telas em 4 perfis e 10 diálogos. Três regras sérias: link sem distinção no texto (Evolução e Roda), lista de definição malformada (Projetos). A revisão semanal tem dois `<main>` e um nível de título pulado (boa prática) | **Não cumprido**    |
| V2  | Teclado              | 10 diálogos: 8 recebem o foco e o devolvem com Esc. **Novo objetivo** e **Nova rotina** deixam o foco fora do formulário                                                                                                       | **Parcial**         |
| V3  | 320 px, texto a 200% | Sem transbordo em 13 de 15 telas. Missões passa 11 px e Roda 12 a 19 px                                                                                                                                                        | **Parcial**         |
| V4  | Janela média         | De 761 a 1.100 px de largura, o cartão "Próxima missão" do Hoje tem de 22 a 113 px para o texto e quebra palavra por letra. Aparece em meia tela ou em notebook de 1.024 px. Nenhum teste cobria                               | **Defeito novo**    |
| V5  | Celular, Evolução    | Os rótulos "Progresso" quebram no meio da palavra em 390 px                                                                                                                                                                    | **Defeito novo**    |
| V6  | Histórico longo      | Com 5 anos: Hoje 1,45 s, Missões 1,67 s, concluir 1,69 s. Em 06/12: 1,45 s, 1,70 s e 1,37 s. Com 1 ano, tudo abaixo de 0,5 s. A conclusão ficou 0,3 s mais lenta numa medição só; repetir antes de concluir que regrediu       | Aceitável, observar |
| V7  | Carga                | Telas de produtividade prontas em 190 a 290 ms (processador 4 vezes mais lento: 0,7 a 1,1 s), com até 1,5 MB                                                                                                                   | Cumprido            |
| V8  | Estabilidade         | E2E completo com 6 processos: 641 aprovados, 5 pulados, nenhuma falha; Vitest 1.101 aprovados                                                                                                                                  | Cumprido            |
| V9  | Usabilidade          | Só medida por agente (cliques, rolagem, itens visíveis). A resposta válida é a do autor                                                                                                                                        | **Falta o uso**     |

Depois do 6D-1, V1 a V5 estão cumpridos (seção 2.3). V6 e V9 continuam como estavam.

### 2.1 Backup em pasta: a intermitência

- **O sintoma:** `folder-backup.spec.ts` esperava mais de 5 s pela primeira cópia com a suíte cheia. O lote 6C subiu a espera para 20 s supondo lentidão de disco.
- **O que foi medido:** 1.032 cópias durante a suíte E2E completa (6 processos), mais 336 sob processador e disco saturados. Nenhuma falhou nem passou de 5 s.
- **Onde o tempo vai:** montar o backup e gravar levou no máximo 0,57 s sob a suíte. O pior caso (3,3 s) gastou 3,2 s **antes** de o app começar a copiar, com a página ainda ocupada logo após abrir.
- **Conclusão:** a hipótese do disco não se sustenta, e não há sinal de defeito no app. A falha original **não foi reproduzida**, então a causa exata segue não provada. Há duas explicações compatíveis: a página ocupada na abertura ou a primeira abertura da pasta simulada, que só existe no teste (0,9 s no primeiro uso do navegador).
- **Correção (6D-1), só no teste:** a pasta simulada é preparada antes do clique, a espera da cópia voltou de 20 s para os 5 s normais e a falha passa a mostrar o tempo de cada fase. Se voltar a acontecer, o relatório já diz em que fase.

### 2.2 Aviso de edição não guardada

Uma falha isolada em `trust.spec.ts:13` levantou a dúvida se o app perdia texto. Em 120 tentativas, com processador normal, 6 e 15 vezes mais lento, o app **nunca** saiu sem perguntar. O teste lê a lista de avisos logo após o clique, às vezes antes de o aviso chegar. Correção (6D-1): esperar o aviso com `expect.poll` e conferir que o endereço não mudou. O que o teste exige do app ficou mais forte, não mais fraco.

### 2.3 O que o 6D-1 corrigiu

Sem redesenho, sem mexer em schema, backup, regras de produtividade, economia ou RPG.

| Defeito                                 | Antes                                  | Depois                                                            |
| --------------------------------------- | -------------------------------------- | ----------------------------------------------------------------- |
| Cartão "Próxima missão", 761 a 1.100 px | 22 a 113 px para o texto               | 330 a 421 px                                                      |
| Telas com falha séria no axe            | Evolução, Roda e Projetos              | nenhuma, em 3 perfis                                              |
| Foco em "Novo objetivo" e "Nova rotina" | ficava fora do formulário              | entra no nome e volta ao botão ao cancelar                        |
| 320 px com texto a 200%                 | Missões, Roda e Configurações passavam | nenhuma das 15 telas passa                                        |
| Abas de Missões em 640 px               | quebravam letra a letra                | uma linha por aba                                                 |
| "Progresso" na Evolução, 390 px         | quebrava no meio da palavra            | inteiro                                                           |
| "Voltar" da missão                      | sempre para Missões                    | para a tela de origem (PRD-056)                                   |
| Parte da Roda                           | só pela Roda                           | também na própria área, inclusive em Geral                        |
| Textos (PRD-042)                        | "Registrar parte", "Remover missão"…   | "Registrar o que já fiz", "Excluir" ou "Arquivar" conforme o caso |

O transbordo de Configurações e as abas de Missões em 640 px apareceram na conferência, não na auditoria.

Verificação: Vitest 1.104 aprovados; E2E completo 653 aprovados, 5 pulados, nenhuma falha; PWA 50 de 50. Teste novo: `consolidation.spec.ts`, 6 casos em desktop e celular.

## 3. O que está errado na interface de hoje

1. **Planejar está escondido dentro de "Evolução".** Projetos e objetivos dividem a página com Roda, indicadores e revisões. A lateral tem três destinos e muito espaço vazio.
2. **O trabalho começa longe do topo.** No Hoje, a primeira tarefa está a 684 px e o campo de adicionar a 2.261 px. Na Semana, os dias só mostram itens a 988 px. No celular, nenhuma tarefa do plano cabe inteira na primeira tela do Hoje.
3. **Tudo tem o mesmo peso.** Ações raras (Mesclar, Encerrar, Vincular) ficam sempre abertas; a mesma informação aparece duas ou três vezes.
4. **Listas sem organização.** Missões mostra 56 itens em ordem de criação, com "Flexível · Sem repetição" em quase todos.
5. **Cada fase tem seu desenho.** Cartão, linha e tabela para o mesmo tipo de item; "5h 28min" e "5h28"; 26/12/2026 e 26 dez.; quadrado e círculo para concluir.

## 4. As duas propostas de 17/12

As duas usam as mesmas peças: linha única de missão com círculo, cabeçalho baixo, bronze só na ação principal, ações raras no ⋯, formatos iguais de hora e data. Nada muda em regra, economia, schema ou backup. Onde a pintura fica: faixa do Hoje, lateral, vazios e celebrações; as telas de trabalho ficam com o título em Cormorant e o fio dourado.

- **A, contida.** Mantém Hoje, Missões e Evolução. A Evolução ganha abas. Risco baixo, mas o problema 1 só melhora.
- **B, reorganizada (escolhida, com ajustes).** A lateral passa a ter Fazer (Hoje, Semana), Planejar (Missões, Rotinas, Projetos, Objetivos) e Acompanhar (Evolução). A barra do topo adiciona missão ou busca de qualquer tela. O Hoje usa a coluna vazia para a semana e os projetos que pedem atenção. No celular: Hoje, Semana, +, Planos e Evolução.

| Medida (desktop 1440 × 900)              | Atual | A   | B   |
| ---------------------------------------- | ----- | --- | --- |
| Hoje: tarefas inteiras na primeira tela  | 3     | 12  | 13  |
| Hoje: altura até adicionar               | 2.261 | 173 | 11  |
| Semana: altura até o primeiro item       | 988   | 263 | 272 |
| Missões: itens na primeira tela          | 7     | 16  | 16  |
| Rotinas: de 5, inteiras na primeira tela | 1     | 5   | 5   |
| Projetos: de 8, inteiros                 | 4     | 8   | 8   |
| Cliques até um projeto qualquer          | 3     | 3   | 2   |
| Cliques até a Semana                     | 2     | 2   | 1   |
| Cliques até a frequência das rotinas     | 3     | 2   | 1   |
| Cliques até um objetivo                  | 2     | 2   | 2   |

No celular, a B mostra 5 tarefas inteiras no Hoje (hoje, nenhuma). **O que ela piora:** abrir um objetivo passa de 2 para 3 toques, por causa do "Planos".

Parte do ganho de altura vem de recolher o bloco que já passou da hora e de juntar repetições iguais numa linha ("Pagar o condomínio, 3 vezes"). As alturas de Roda, Indicadores e Configurações não entram na tabela porque o protótipo não traz todo o conteúdo delas.

**Prévia:** protótipo em `.claude/previa-6d/proto/` (local, fora do Git), com a versão atual, a A e a B lado a lado na mesma origem. No protótipo, concluir, adicionar, desfazer, buscar, agrupar e navegar funcionam; os demais botões só dizem o que fariam.

### 4.1 Prévia refinada da B

Protótipo navegável, com dados sintéticos e em memória; nada do app mudou. Compara a versão publicada e a B na mesma origem.

- **Desktop:** Fazer, Planejar e Acompanhar são só rótulos. Semana, Missões, Rotinas, Projetos e Objetivos têm link próprio na lateral.
- **De 761 a 1.180 px:** a lateral vira um trilho de ícones com nome. Nenhum destino some.
- **Celular:** Hoje, Semana, +, Planejar e Evolução. "Planejar" abre uma folha com as quatro listas, os objetivos ativos e os projetos que pedem atenção.
- **Captura:** campo fixo no topo, ou "+" no celular, em qualquer tela menos na execução. Mostra o destino antes de gravar; dentro de um projeto, a missão entra nele.
- **Identidade:** pintura no Hoje e atrás dos títulos (no celular, só no Hoje e na execução), Cormorant, fio dourado, ícones aprovados. Só artes que o app já tem.

Cliques até o fim do fluxo (entre parênteses, a rolagem somada, em px):

| Fluxo                                           | Desktop, atual | Desktop, B | Celular, atual | Celular, B |
| ----------------------------------------------- | -------------- | ---------- | -------------- | ---------- |
| Abrir a Semana                                  | 2              | 1          | 2              | 1          |
| Abrir um projeto qualquer                       | 3              | 2          | 3 (2.743)      | 3          |
| Abrir um objetivo                               | 2              | 2          | 2 (442)        | 2          |
| Ver as rotinas                                  | 2              | 1          | 2              | 2          |
| Ver a frequência das rotinas                    | 3 (1.973)      | 1          | 3 (5.008)      | 2          |
| Adicionar missão, estando no Hoje               | 1 (1.811)      | 1          | 1 (3.486)      | 1          |
| Adicionar missão, estando em Projetos, e voltar | 4 (1.811)      | 1          | 4 (4.457)      | 1          |
| Iniciar e concluir a próxima missão             | 2              | 2          | 2              | 2          |
| Concluir direto na lista do Hoje                | 1 (593)        | 1          | 1 (1.315)      | 1          |
| Passar uma missão de hoje para terça            | 4 (614)        | 3          | 4 (929)        | 3          |
| Pôr a próxima ação de um projeto em amanhã      | 3 (448)        | 2          | 3 (1.244)      | 3          |
| Nova missão com detalhes                        | 2              | 2          | 2              | 2          |
| Começar a revisão semanal                       | 2 (904)        | 2          | 2 (1.824)      | 2          |

Itens inteiros na primeira tela:

| Tela           | 1.440 px, atual | B   | 1.000 px, atual | B   | Celular, atual | B   |
| -------------- | --------------- | --- | --------------- | --- | -------------- | --- |
| Hoje, tarefas  | 3               | 14  | 0               | 10  | 0              | 6   |
| Missões        | 7               | 16  | 5               | 12  | 1              | 8   |
| Rotinas, de 5  | 1               | 5   | 3               | 5   | 1              | 5   |
| Projetos, de 8 | 4               | 8   | 1               | 8   | 0              | 5   |

Na Semana, o primeiro item sobe de 988 para 284 px no desktop e de 1.284 para 289 px no celular.

Legibilidade e acesso: menor letra de 12 px nas duas versões; menor alvo de toque ou clique de 17 px na atual e 24 px na B (26 px no celular). Na B, 98 verificações do axe (telas, situações e diálogos em três tamanhos) sem falha, nenhum transbordo em 17 telas de 320 a 1.920 px nem em 320 px com texto a 200%, e os 26 roteiros de uso (27 no celular) funcionam nos três tamanhos.

**Limites desta comparação.** Os cliques são de um roteiro automático que já sabe o caminho; não medem dúvida nem conforto. Parte do ganho no Hoje vem de recolher o bloco que já passou da hora e juntar repetições iguais. Indicadores, Roda e Configurações aparecem resumidos, então a altura delas não serve de comparação. O protótipo não grava nada: backup, recuperação, seleção em lote, sessões salvas, mesclar rotinas e outras semanas só indicam onde ficariam. Estes fluxos precisam entrar na conferência de cada lote para nada se perder.

### 4.2 Busca global, avaliada à parte (OP-18)

Na prévia, a busca é uma opção desligada por padrão, separada do campo de adicionar (na primeira versão da B os dois dividiam o campo, e Enter podia criar em vez de achar).

- **O que ela resolve:** achar algo pelo nome sem saber onde está, sobretudo missões concluídas e de outros projetos. Para um projeto no celular, são 2 toques e a digitação em vez de 3 toques.
- **O que a B já resolve sem ela:** todo projeto, objetivo e rotina fica a 1 ou 2 cliques no desktop e a 2 ou 3 toques no celular, e Missões continua com filtro por texto.
- **Custo:** mais um controle no topo em todas as telas e uma tela de resultados para manter acessível. Não exige mudança de schema.
- **Recomendação:** não incluir no 6D-2. Decidir com a pergunta 5 do [roteiro de uso](ROTEIRO-USO-14-DIAS.md): se a falta aparecer duas vezes em situações reais, vira um PR próprio. A B não depende dela.

### 4.3 O que o 6D-2 entrega

Peças comuns, navegação, captura e Hoje, no app real. Schema, backup, regras, economia e RPG não mudam; todos os endereços continuam abrindo.

- **Navegação** (`navigation.ts`, `AppShell.svelte`): na lateral, Fazer (Hoje, Semana), Planejar (Missões, Rotinas, Projetos, Objetivos) e Acompanhar (Evolução) são só rótulos; Jornada (na Discreta) e Configurações ficam no rodapé. De 761 a 1.180 px a lateral vira um trilho com ícone e nome. Até 760 px, a barra de baixo tem Hoje, Semana, "+", Planejar e Evolução; Jornada e Configurações ficam no cabeçalho. Nas telas de planejar, o cabeçalho do celular troca a marca por Missões, Rotinas, Projetos e Objetivos.
- **Objetivos** abre em `/evolucao?view=objetivos`, a mesma seção da Evolução com título próprio. O detalhe volta para lá. Não há rota nova.
- **Planejar** (`PlanSheet.svelte`): folha do celular com as quatro listas e suas contagens, os objetivos ativos e os projetos que pedem atenção. "Missões" conta o mesmo que "Pendentes" em Missões (`pendingMission.ts`).
- **Adicionar de qualquer tela** (`CaptureBar.svelte`, `CaptureField.svelte`): o botão "+ Adicionar missão" no alto da lateral, o "+" do celular ou a tecla N abrem a mesma janela. O campo fixo no topo, da primeira versão publicada, saiu a pedido do autor (17/12). A tela de execução e o Acampamento não têm o botão. O destino aparece antes de gravar e pode ser trocado: Hoje, outro dia, Sem dia ou Algum dia, mas o dia escrito na frase vale mais. A dica diz se a missão cabe no dia. Na tela de um projeto aberto, a missão entra nele, a não ser que a pessoa use "Tirar". Projeto encerrado não recebe missão. "Desfazer" apaga a missão recém-criada, e "Mais detalhes" leva o texto para o formulário completo. A tecla N pode ser desligada em Configurações (`comfort.noShortcut`).
- **Hoje** (`Home.svelte`, `DayRow.svelte`): uma faixa baixa reúne a pintura, a data, o "N de M missões feitas" e a próxima missão com "Iniciar dia". Título, carga e ações ficam numa linha. Reordenar, ocultar concluídas, mudar o tempo e ver na agenda ficam em "Opções do plano". Cada linha tem uma altura, com área e duração à direita. O bloco de rotina cuja hora já passou fica recolhido ("já passou da hora"), e "Daqui para a frente" marca o que ainda vem. Repetições iguais em aberto viram uma linha ("3 vezes: …"), que abre as datas. O ⋯ da linha ganhou Abrir a missão, Editar, Subir e Descer, Fixar hora e Arquivar. Ao lado do plano ficam "Sua semana" (7 dias, com a conta da Semana), os projetos que pedem atenção, as paradas e a linha ou o cartão do jogo. O campo de captura do próprio Hoje saiu; o de Sem dia fica até o 6D-3.
- **Barra de carga** (`CapacityMeter.svelte`, escolha do autor entre quatro desenhos): verde até a marca do tempo disponível e, quando passa, vermelho liso depois dela, no tamanho real, sem as listras de antes. A barra ficou mais fina; no Hoje, "▲ passa 3h42" é texto, não selo, e o aviso do fim do dia entra na linha de detalhes. A conta não muda.
- **Ajustes trazidos pela janela média:** o topo de Missões ficou mais baixo, as abas de Missões usam o arranjo compacto até 1.000 px e a Semana passa a lista abaixo de 52rem de largura útil (era 47,5rem). Sem isso, "Semana" e "Rotinas" quebravam no meio da palavra, e a lista de Missões descia 58 px.

Medido no app real, com os dados da prévia (perfil S2):

| Medida                                                 | Antes | 6D-2 | Alvo da prévia |
| ------------------------------------------------------ | ----- | ---- | -------------- |
| Tarefas inteiras na primeira tela do Hoje: 1.440 × 900 | 3     | 12   | 14             |
| Idem, 1.000 × 800                                      | 0     | 8    | 10             |
| Idem, celular 390 × 844                                | 0     | 4    | 6              |
| Cliques para a Semana, Rotinas ou Projetos (desktop)   | 2 a 3 | 1    | 1              |
| Adicionar missão estando em Projetos e continuar lá    | 4     | 1    | 1              |

A diferença para o alvo no Hoje vem de dados reais na tela (aviso de carga, legenda, selos) que o protótipo resumia. No celular, a faixa e a carga ocupam cerca de 430 px antes do plano.

Testes: tipos e ESLint sem erro; Vitest 1.111 de 1.111; E2E 662 aprovados e 8 pulados de propósito, em desktop e em 390 px. No PWA, 48 de 50 passaram; os 2 restantes, um único teste nos dois projetos, procuravam a pintura pelo texto alternativo e, ajustados, passaram. O axe não acusou falha em 17 telas, 3 perfis e nos diálogos; nenhuma tela transborda em 320 px com texto a 200%. Vinte specs foram ajustadas às mudanças pretendidas (saudação fora do título, campo único no topo, repetições juntas, destinos novos), sem afrouxar limite. `navigation-capture.spec.ts` é nova.

### 4.4 O que o 6D-3 entrega

Semana, Missões, Sem dia e Rotinas no desenho da B. Schema, backup, regras, economia e RPG não mudam; todos os endereços continuam abrindo.

- **Cabeçalho comum** (`ListHeading.svelte`): título, uma linha com os números da tela, ações à direita e a pintura apagada atrás, numa faixa baixa. As abas "Lista, Sem dia, Semana, Rotinas, Áreas" saíram: Semana, Missões e Rotinas já têm link próprio. Sem dia, Áreas, Sessões ativas, Selecionar para executar, Histórico e Arquivadas ficam no ⋯ de Missões, e cada tela traz a volta "‹ Missões".
- **Semana** (`WeekPlanner.svelte`): a linha do título diz o total, o tempo disponível e quantos dias passam. Cada dia mostra a barra, a conta e "passa 3h22", que abre "Ver o que pode sair". Abrir o dia, mudar o tempo e "Adicionar neste dia" ficam no ⋯ do dia. O Sem dia abre como uma coluna ao lado, só quando pedido, e todas as missões da caixa podem ser arrastadas (antes, só as primeiras). As metas da semana ocupam uma linha cada. Rotinas e recorrentes aparecem num resumo no fim do dia. As colunas seguem a largura: sete, quatro ou uma lista.
- **Missões** (`Missions.svelte`): linhas de 41 px, com área, hora e duração à direita, agrupadas por dia, área ou projeto. Área passou para "Mais filtros", que avisa quando há filtro ativo. Missão sem dia tem "Hoje" e "Dia" na própria linha.
- **Sem dia** (`Undated.svelte`): o campo próprio saiu. O botão de adicionar, aberto nessa tela, já propõe Sem dia.
- **Rotinas** (`ProductivityWorkspace.svelte`): uma linha por rotina, com atividades, dias, hora de começo, "feita em 4 semanas" e o objetivo a que serve. A conta é a mesma de Objetivos (`routineTally.ts`). Editar, executar, missões vigentes, pausar, mesclar e arquivar ficam no ⋯. As arquivadas ficam recolhidas no fim.

Medido no app real, com os dados da prévia (perfil S2). "Antes" é a versão anterior ao 6D-2:

| Medida                                             | Antes     | 6D-3      | Alvo da prévia |
| -------------------------------------------------- | --------- | --------- | -------------- |
| Missões inteiras na primeira tela: 1.440 × 900     | 7         | 17        | 16             |
| Idem, 1.000 px                                     | 5         | 13        | 12             |
| Idem, celular 390 × 844                            | 1         | 8         | 8              |
| Rotinas inteiras, de 5: 1.440 / 1.000 px / celular | 1 / 3 / 1 | 5 / 5 / 4 | 5 / 5 / 5      |
| Semana, altura do primeiro item no desktop (px)    | 988       | 246       | 284            |
| Idem, celular (px)                                 | 1.284     | 360       | 289            |

No celular, a Semana fica acima do alvo porque as metas da semana e "Metas da semana seguinte" vêm antes dos dias, e a quinta rotina aparece cortada, porque o vínculo com o objetivo mantém alvo de toque de 44 px.

Testes: tipos e ESLint sem erro; Vitest 1.115 de 1.115; PWA 50 de 50. A suíte E2E completa, em desktop e 390 px, teve 662 aprovados, 8 pulados de propósito e 6 falhas. Quatro vinham de dois testes que procuravam botões do desenho antigo; foram ajustados, e o da escala de botões ganhou a revisão semanal, onde o botão grande ainda existe. O teste de leitura parou numa espera com a máquina carregada e, repetido, achou um número de 11,2 px na Semana do celular, corrigido no app. A cópia em pasta falhou uma vez, também sob carga, e passou isolada (seção 2.1). Repetida sobre o commit final, a suíte teve 665 aprovados, 8 pulados e 3 falhas, todas com 9 processos ao mesmo tempo: a cópia em pasta e os marcos do Acampamento, telas fora do lote, estouraram a espera e passaram 10 de 10 isoladas; `alpha.spec.ts` abria o menu antes de a missão mudar de grupo e passou a esperar por isso. O axe não acusou falha em 46 estados (telas, menus, editor e três perfis), e nenhuma tela do lote transborda de 320 a 1.440 px, nem em 320 px com texto a 200%. As demais specs ajustadas trocaram as abas pela navegação, sem afrouxar limite. `plan-lists.spec.ts`, `views.ts` e `routineTally.test.ts` são novos.

### 4.5 O que o 6D-4 entrega

Projetos, Objetivos, Evolução, Roda da Vida, Indicadores e Configurações no desenho da B. Schema, backup, regras, economia e RPG não mudam; todos os endereços continuam abrindo.

- **Projetos** (`Projects.svelte`): uma linha por projeto, com próxima ação e dia, esforço, prazo e "cabe até o prazo?". O veredito geral fica à vista e os números abrem em "Ver os números". "Mudar a ordem" mostra as setas nas duas larguras; arrastar continua no computador.
- **Página do projeto** (`ProjectDetail.svelte`): atividades por etapa à esquerda; conta do prazo, intenção e objetivo ao lado. Pausar, encerrar e deixar de lado ficam em "Pausar ou encerrar". O texto diz as etapas, que são o que a barra conta. O projeto não tem círculo de concluir: a conclusão envolve bônus e estorno e mantém a própria janela.
- **Objetivos** (`ObjectivesSection.svelte`, `ObjectiveDetail.svelte`): existem só em `/evolucao?view=objetivos`. Cada linha mostra o que foi feito, quanto andou e o que mudou, sem somar os três. Avaliar e pausar ficam no ⋯. Vincular projeto, rotina ou missão é um menu só.
- **Evolução** (`Evolution.svelte`): três abas, Resumo, Roda da Vida e Indicadores. O Resumo tem áreas em foco, os últimos 30 dias e as revisões. As listas de objetivos e projetos saíram, porque repetiam telas com link próprio. "Projetos que pedem atenção" continua no Hoje, em Planejar (celular) e na revisão semanal, com as mesmas ações.
- **Roda da Vida** (`LifeWheel.svelte`): radar e uma linha por área. O gráfico "Onde você agiu" virou a coluna de dias com ação, com os mesmos dados.
- **Indicadores** (`Indicators.svelte`): totais, tempo por área, a tabela dos três números e "Planejado e realizado".
- **Configurações** (`Settings.svelte`): uma página com índice de cinco seções. Nada fica escondido, e os endereços com âncora, como `/config#backup`, param na seção certa.

Medido no app real, com os dados da prévia (perfil S2), contra o 6D-3 (desktop 1.440 px / 1.000 px / celular 390 px):

| Medida                            | 6D-3                  | 6D-4                  |
| --------------------------------- | --------------------- | --------------------- |
| Projetos inteiros, de 8           | 4 / 1 / 0             | 8 / 5 / 2             |
| Altura de Projetos (px)           | 1.456 / 2.688 / 3.791 | 916 / 1.062 / 1.633   |
| Altura da página do projeto (px)  | 2.312 / 2.269 / 3.034 | 900 / 959 / 1.548     |
| Altura da página do objetivo (px) | 1.562 / 1.687 / 2.858 | 900 / 919 / 1.555     |
| Altura da Evolução (px)           | 1.591 / 1.695 / 3.038 | 900 / 760 / 1.334     |
| Altura da Roda (px)               | 1.583 / 1.728 / 3.461 | 941 / 1.254 / 1.993   |
| Altura dos Indicadores (px)       | 1.700 / 1.698 / 3.521 | 1.411 / 1.446 / 2.568 |
| Altura das Configurações (px)     | 4.199 / 4.316 / 6.084 | 2.681 / 2.719 / 3.948 |

No celular, a linha de um objetivo ficou mais alta (173 para 199 px), porque os três números passaram a ter nome; os três objetivos da prévia continuam inteiros na primeira tela.

Testes: tipos e ESLint sem erro; Vitest 1.125 de 1.125. A suíte E2E completa, em desktop e 390 px, teve 671 aprovados, 8 pulados de propósito e 1 falha; a PWA, 49 aprovados e 1 falha. As duas falhas ocorreram com as quatro partes rodando juntas e passaram isoladas, sem mudar nada: a cópia em pasta (10 de 10), que terminou 5,1 s depois do clique com limite de 5 s (seção 2.1), e a abertura do Acampamento na PWA (5 de 5), tela fora do lote. O axe não acusou falha em 77 estados (telas, menus, formulários e três perfis), e nenhuma tela do lote transborda de 320 a 1.440 px, nem em 320 px com texto a 200%. As specs ajustadas seguem os fluxos aos novos lugares. Um teste confere a âncora `/config#backup`, dois cobrem a lista e os menus de Objetivos, e `openAttention` (`attention.ts`) abre o Hoje, onde fica a lista de atenção.

## 5. Ordem dos lotes

| Lote     | Conteúdo                                                         | Situação               |
| -------- | ---------------------------------------------------------------- | ---------------------- |
| **6D-1** | Defeitos, sem redesenho (seção 2.3)                              | Publicado (#150)       |
| **6D-2** | Peças comuns, navegação, captura e Hoje                          | Publicado (#151, #152) |
| **6D-3** | Semana, Missões, Sem dia e Rotinas                               | Publicado (#153)       |
| **6D-4** | Projetos, Objetivos, Evolução, Roda, Indicadores e Configurações | Publicado (#154)       |

Correção e reorganização ficam em PRs independentes. Cada lote fecha com prévia em desktop e 390 px. Todos os endereços atuais continuam abrindo.

## 6. Decisões do autor (17/12)

1. **Direção:** B, com os ajustes abaixo.
2. Fazer, Planejar e Acompanhar são só agrupadores, sem clique intermediário. Projetos, Objetivos, Semana e Rotinas ficam a um clique no desktop.
3. No celular, refinar a navegação, em especial o acesso aos objetivos, sem encher a barra inferior.
4. Captura rápida de qualquer tela.
5. **Busca global avaliada à parte**; a implementação não está decidida (OP-18).
6. Mais densidade útil, sem perder legibilidade, hierarquia, acessibilidade nem a identidade medieval.
7. Antes da reorganização definitiva: prévia refinada da B, em desktop e celular, com os fluxos principais e comparação medida com a versão atual.
8. Sem mudança em schema, formato de backup, regras de produtividade, economia ou RPG.
