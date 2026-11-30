# Estudo de viabilidade do RPG e proposta de V1 (29/11/2026)

Pedido do autor em 29/11: reorganizar o planejamento antes de retomar o RPG, com franqueza sobre o que é e o que não é viável. **Nenhuma implementação foi iniciada.** Nenhuma compra, nenhum dado pessoal lido, nenhuma imagem gerada.

**Revisão de 29/11 (tarde):** depois da objeção do autor, a premissa das ilustrações independentes foi revista com o histórico de 1 a 13/11. **Leia primeiro a seção "Revisão de 29/11"**, que substitui as recomendações de arte das seções 5, 6 e 7.

**Atualização de 29/11 (noite), depois da prova 3D→2D (R9 a R13):**

- O 3D renderizado em 2D é agora **tecnicamente validado** e o **candidato principal** para a representação do Acampamento. Ainda **não está aprovado esteticamente nem em escopo**.
- O RPG de interface com peças fixas (R6) passa a ser o **fallback** (R12).
- A decisão proposta está na R13. O material de avaliação visual é [`docs/poc-3d-2d/avaliacao.html`](poc-3d-2d/avaliacao.html).

Convenção usada em todo o documento:

- **[F] fato verificado:** conferido no código, no Git, nos documentos ou em página oficial nesta data.
- **[E] estimativa:** número com premissa explícita.
- **[H] hipótese:** julgamento meu que precisa de teste ou da opinião do autor.

Fontes internas reaproveitadas, sem refazer: `docs/ESTADO.md`, `docs/PLANO-EXECUCAO-20261111.md`, `docs/ECONOMIA-2-0-FASE-0.md`, `docs/ECONOMIA-2-0-SIMULACAO.md`, `docs/planejamento/ROADMAP-Level-Me-Up.md`, `docs/arte/BIBLIA-DE-ARTE.md`, `docs/CAMP-MODULAR-20261103.md`, `docs/MUNDO-*.md`, `docs/HOME-RPG-PRODUCAO-ARTISTICA.md`, a auditoria visual de 04/11 (`.claude/auditoria-20261104/11-auditoria-visual.md`, fora do Git) e o plano do autor `LMUP_Plano_Consolidado_Economia_Progressao_2_0_2026-11-07.md` (fora do repositório).

---

## Revisão de 29/11 (tarde): a premissa das vinhetas estava errada

O autor apontou que gerar ilustrações independentes já tinha sido tentado e não resolve a consistência. **Ele tem razão.** Esta seção substitui as recomendações de arte da primeira versão. As seções 6 e 7 foram ajustadas e marcadas.

### R1. O que já foi experimentado de fato (outubro a 13/11)

| #   | Abordagem                                                                                                                                                      | Quando            | Evidência [F]                                                                         | Resultado                                                                                                                                                                                                                                                                         |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T1  | Piloto de arte por IA: companheiro em 4 estados, ambiente em 3 estágios (`image_gen`)                                                                          | E3, outubro       | `docs/E3-sistema-visual.md`, `E3-prompts.json`, `companheiros-prompts.json`           | A identidade dentro de cada família se manteve, mas o estilo saiu **cartoon**: o maior conflito da auditoria visual (AUD-046)                                                                                                                                                     |
| T2  | Isométrico com biblioteca CC0 de terceiros (feudalwars, rubberduck) mais prédios gerados por IA na mesma câmera                                                | 01–06/11          | PR #43 (fechado), `static/art/camp/LICENSE.md` (removido no #88)                      | **Funcionou e ficou coerente entre si.** Saiu por direção estética e narrativa (o autor escolheu a cena pintada), por resolução baixa (305 px) e porque misturava fornecedores                                                                                                    |
| T3  | Árvore do Jardim: IA remove a árvore da pintura e gera 4 recortes de estágio, com máscaras para oclusão                                                        | 03/11             | `prototypes/garden-layers/README.md`                                                  | Aprovado com ressalvas: a IA reinterpretou galhos e silhueta, o alfa perde folhas finas e o fundo escondido foi inventado                                                                                                                                                         |
| T4  | Centro do acampamento: base pintada mais edição por IA do estado vazio, com máscara limitada às construções                                                    | 03/11             | `docs/CAMP-MODULAR-20261103.md`                                                       | Integrado (#54), mas com uma única construção. A comparação estrita de pixels falhou e cada estado novo custou uma rodada de máscaras e reparo                                                                                                                                    |
| T5  | Home com viajante e companheiro sobre a paisagem de Védria                                                                                                     | início de 11/2026 | `docs/HOME-RPG-PRODUCAO-ARTISTICA.md`                                                 | **Nunca saiu.** Os recortes não tinham câmera, pose e luz comuns, e ficou uma especificação de produção que nunca foi executada                                                                                                                                                   |
| T6  | Mundo: 7 imagens fornecidas pelo autor (mapa, 2 cenas, 4 retratos)                                                                                             | início de 11/2026 | `static/art/world/manifest.json`                                                      | Funcionou porque **nenhuma imagem precisa de outro estado**. Ainda assim, os retratos têm rostos parecidos (AUD-047)                                                                                                                                                              |
| T7  | **Serraria e caseiro gerados por IA como imagens novas**                                                                                                       | 12–13/11          | Relato do autor em 13/11 (transcrição da sessão "Plano de auditoria e sincronização") | **Falhou:** o caseiro não era o mesmo personagem, a serraria saiu numa floresta verde em vez da região semiárida, e mudaram luz, arquitetura e proporção. **Era exatamente a "vinheta independente" que a primeira versão deste estudo propôs (X1)**                              |
| T8  | **3D como fonte, 2D como entrega:** kit de uma família (KayKit ou Quaternius), cena montada por script no Blender, câmera e luz fixas, renderização em camadas | 13/11             | Mesma transcrição, 20:59–21:15                                                        | **Nunca foi experimentado.** A prova (serraria em 3 estados, mudar um detalhe e medir o retrabalho, comparar o estilo ao lado do Centro) foi desenhada e o download pedido, mas a prova foi **pausada antes de qualquer download**, quando o produto mudou para "método primeiro" |

### R2. Por que cada uma falhou ou foi abandonada

- **T1, T3, T4, T5 e T7 dependem da mesma coisa:** que a IA reproduza um objeto, personagem ou lugar que já existe.
  - Um gerador de imagem não tem esse objeto. Ele tem uma descrição e, no máximo, uma referência, e reinterpreta a cada geração.
  - Prompt detalhado, semente repetida e imagem de referência reduzem a variação, mas **não a eliminam** (13/11).
- **T2 não falhou por consistência.** Saiu por escolha de estilo e de narrativa. A consistência vinha de uma família única de assets prontos, não da IA.
- **T6 funcionou porque a pergunta "como fica esse lugar depois que mudar?" nunca foi feita.**
- **T8 é a única abordagem em que a consistência viria da construção**, porque a geometria é a mesma. Ela não foi testada porque a prioridade mudou, não porque falhou.

### R3. O que a proposta da primeira versão resolvia e o que não resolvia

| Problema observado                                          | Vinhetas independentes por IA (1ª versão)                        |
| ----------------------------------------------------------- | ---------------------------------------------------------------- |
| Bordas alfa e encaixe de recortes numa pintura (T3, T4, T5) | **Resolve:** não há composição                                   |
| Regenerar a cena inteira para mudar um elemento (T4, T7)    | **Resolve em parte:** muda só a vinheta                          |
| A serraria nível 2 ser **a mesma** serraria do nível 1      | **Não resolve:** cada nível seria uma geração nova               |
| Identidade do personagem (o caseiro de T7)                  | **Não resolve**                                                  |
| Estilo, luz, escala e perspectiva entre imagens             | **Não resolve:** depende da IA repetir o estilo                  |
| Continuidade geográfica (serraria na floresta verde)        | **Não resolve**, e piora: a vinheta isolada não mostra onde está |
| Custo de cada estado novo                                   | Menor que uma cena, mas sem garantia de acerto                   |

**Conclusão honesta:** o X1 era uma repetição da T7 com um nome novo. Está retirado.

### R4. Soluções que garantem consistência por construção

Consistência por construção significa que a imagem nova não pode sair diferente, porque é feita das mesmas peças, regras ou dados. A IA, no máximo, entra como ferramenta auxiliar, nunca como a fonte da identidade.

| Abordagem                                                                                                              | O que fica garantido                                                                                                                                 | O que não fica                                                                                                                                                                                                                                                                                                                                   | Custo e risco                                                                                                                                                                                                                                                                                                                                                                       | Fontes                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **G1. Kit 3D de uma família renderizado em 2D** (T8): cena montada por script no Blender, câmera e luz fixas por local | Identidade do prédio entre níveis, escala, perspectiva, luz, geografia do local, versão do celular (segunda câmera) e personagens com o mesmo modelo | **O estilo:** os kits CC0 são low-poly claros e de desenho animado, e não combinam com as pinturas escuras. Shader NPR aproxima, mas não iguala. Pintar por IA por cima **devolve a inconsistência**. Rostos e expressões não existem nesses kits                                                                                                | Blender instalado (4.3, conferido em 13/11). Kits CC0: [KayKit](https://kaylousberg.itch.io/kaykit-medieval-hexagon), [Quaternius Medieval Village MegaKit](https://opengameart.org/content/medieval-village-megakit) (300+ peças em grade) e [personagens animados](https://opengameart.org/content/lowpoly-rpg-characters). Risco de curva de aprendizado e de faltar peça no kit | [Synty](https://syntystore.com/pages/one-time-purchase-licence) é maior, mas pago e com cláusulas restritivas sobre IA e sobre distribuir como "stock art 2D". Exemplos de pipeline com Blender e sprites: [Kidbash](https://80.lv/articles/interview-how-kidbash-super-legend-adapts-retro-style-graphics-with-a-modern-art-pipeline), [Lunarium](https://80.lv/articles/how-lunarium-blends-hand-painted-2d-art-with-3d-environments) |
| **G2. Biblioteca 2D completa de um único artista**                                                                     | Estilo, escala e luz, porque um artista desenhou tudo com as mesmas regras                                                                           | Cobertura: só existe o que o artista fez. **Não encontrei nenhuma biblioteca completa em pintura escura com perspectiva frontal** [H, pela pesquisa]. As completas são pixel art ([Mana Seed](https://seliel-the-shaper.itch.io/character-base)) ou pintura vista de cima ([Forgotten Adventures](https://www.forgotten-adventures.net/?p=2044)) | US$ 0–130. Exige adotar a identidade do pacote. Licenças variam: o Forgotten Adventures pede um pedido formal para uso comercial                                                                                                                                                                                                                                                    | Seção 4.1                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **G3. Arte gerada por código** (vetor, procedural)                                                                     | Tudo: o mesmo algoritmo gera sempre no mesmo estilo. Mudar o estado é mudar um dado                                                                  | Riqueza pictórica: o resultado é "cartográfico" ou "diegético" (mapa, brasão, ícone, pergaminho), não uma pintura de paisagem                                                                                                                                                                                                                    | Baixo. Exemplos: ícones [game-icons.net](https://game-icons.net/about.html) (CC BY); mapas regionais com o [Azgaar](https://github.com/Azgaar/Fantasy-Map-Generator) (código MIT; o uso comercial dos mapas é relatado por terceiros, não pelo projeto); cidades com o gerador do [watabou](https://watabou.github.io/faq.html) (FAQ: uso comercial permitido, crédito apreciado)   | –                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **G4. Poucas peças fixas, reaproveitadas para sempre**                                                                 | Consistência trivial: os 4 fundadores, o caseiro e as cenas já aprovadas continuam sendo **as mesmas imagens**; nada ganha um "estado novo" pintado  | Mostrar mudança no lugar: a mudança vai para o texto, o mapa, os ícones e os números                                                                                                                                                                                                                                                             | Quase zero de arte nova                                                                                                                                                                                                                                                                                                                                                             | Técnica usada por jogos com equipes mínimas (abaixo)                                                                                                                                                                                                                                                                                                                                                                                    |

### R5. Um RPG funcional e envolvente sem mundo visual detalhado

**É viável, e há precedentes fortes [F].** Mas tem um custo que o autor nomeou em 13/11: o medo de o RPG virar "menus, tabelas e botões".

| Jogo                                                                               | Como representa o mundo                                                                   | O que prova                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Fallen London](https://en.wikipedia.org/wiki/Fallen_London) (Failbetter)          | Texto, pequenas ilustrações e ícones; **storylets** liberados por "qualidades" do jogador | Um mundo enorme e persistente sustentado por texto e estado. Cada escolha muda qualidades, o que mantém a história coerente sem árvores gigantes ([Failbetter](https://www.failbettergames.com/news/storynexus-developer-diary-2-fewer-spreadsheets-less-swearing), [Emily Short](https://emshort.blog/2016/04/12/beyond-branching-quality-based-and-salience-based-narrative-structures/)) |
| [Cultist Simulator](https://mcvuk.com/when-we-made-cultist-simulator/) (2 pessoas) | Só cartas, com ícones e texto curto                                                       | Profundidade e imersão com uma interface mínima, numa equipe do tamanho do LMUP                                                                                                                                                                                                                                                                                                             |
| [A Dark Room](https://www.Wikipedia.org/wiki/A_Dark_Room)                          | Texto e botões                                                                            | Progressão, construção de vila e narrativa sem imagens: cerca de 250 mil downloads no iOS até 2014                                                                                                                                                                                                                                                                                          |
| [Melvor Idle](https://store.steampowered.com/app/1267910)                          | Interface, ícones e números                                                               | Um RPG de habilidades com progressão offline, só com interface: avaliações "Muito positivas" no Steam                                                                                                                                                                                                                                                                                       |
| Reigns, 80 Days, eventos de Crusader Kings [H, conhecimento geral]                 | Cartas, mapa e retratos fixos                                                             | Retratos reaproveitados e mapa carregam o mundo                                                                                                                                                                                                                                                                                                                                             |

**Por que isso combina com o LMUP [F]:**

- O `worldService` já funciona como um motor de storylets: condições, recibos, idempotência, consequências persistentes e backup.
- A economia (razão, caixas, Onda E) já é o sistema de "qualidades".
- Escrever storylets pode usar o [ink/inkjs](https://github.com/inkle/ink) (MIT), se o volume de texto pedir uma ferramenta. **Não é necessário agora.**

**O custo, sem suavizar [H]:**

- A imersão visual cai.
- A qualidade passa a depender do texto e do design dos sistemas, e a lore ainda é provisória.
- O "uau" visual do Acampamento atual não vai se repetir a cada construção nova.

### R6. Recomendação revista

> **Atualizado depois da prova (R9):** esta recomendação vale agora como **fallback** (R12). O plano principal passou a ser o 3D→2D, ainda condicionado à avaliação estética (R10) e à segunda prova (R11).

1. **Base da V1: G4 + G3, o RPG de interface com peças fixas.**
   - **Mundo:**
     - o mapa pintado atual;
     - as cenas e retratos já aprovados, que nunca ganham estados novos;
     - acontecimentos como storylets com texto, escolhas e consequências;
     - a mudança aparece no mapa (marcadores), no diário e nos números.
   - **Acampamento:**
     - o Centro atual continua como "cena de estabelecimento", fixa;
     - as construções da Onda E aparecem como um **livro de obras**: cartões com ícone vetorial, nível, produção, profissional e texto;
     - a árvore de 4 estágios, que já funciona, continua sendo a única progressão pintada.
   - **Arte nova necessária:** praticamente nenhuma. **Nenhuma geração de imagem.**
2. **Progressão visual do acampamento no futuro: G1 (3D renderizado em 2D), a prova de 13/11 retomada como desenhada.** Mas só depois de:
   - a validação com pessoas (X0) mostrar que o RPG motiva;
   - o autor aceitar que o acampamento novo terá **outro estilo** (low-poly ou NPR) ou que o Centro será refeito no mesmo método.

   Pintar por IA sobre o 3D fica fora, porque reintroduz a inconsistência.

3. **Não fazer mais nenhuma tentativa baseada em "a IA vai gerar N imagens parecidas".** Isso inclui:
   - vinhetas, estados por edição e novos personagens recorrentes;
   - Midjourney com `--sref` e Scenario com modelo treinado. **Reduzem a variação, mas não garantem identidade** [H, apoiado em T1–T7]. Só valeriam para imagens únicas, que não precisam de outro estado.
4. **Quando uma imagem nova for indispensável,** por exemplo uma cena de estabelecimento de uma região nova, ela entra como **peça única e fixa**. Nunca como algo que vai precisar de "versão 2".

Isso preserva as decisões anteriores:

- "Mundo por ilustrações, diálogos e escolhas" (ilustrações fixas);
- "mecânica separada da lore";
- "sem posicionamento livre";
- a pausa de arte e Blender de 13/11.

O que muda é a aspiração de mostrar cada estado do mundo em pintura, que a evidência de T1 a T7 mostra ser insustentável para uma pessoa com IA.

### R7. Experimentos revistos (cada um muda algo de fundamental em relação ao que já foi feito)

Nenhum deles gera imagens.

| #                                                  | Mudança em relação ao passado                                                                        | Como                                                                                                                                                                                                          | Sucesso                                                                                                         | Fracasso                                                                                                | Esforço [E]                                   |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| **E1. Livro de obras**                             | Representar construções sem pintura, só com cartões, ícones e texto (nunca tentado)                  | Prévia isolada com dados sintéticos: as 2 construções da `feat/e1-sawmill` como cartões (ícone game-icons na moldura rúnica, níveis, produção, caseiro em texto) ao lado do Centro atual                      | O autor sente que "é um acampamento", não uma planilha. A leitura de estado leva menos de 5 s. Zero imagem nova | Parece formulário: então testar o G1 antes de seguir                                                    | 1 lote                                        |
| **E2. Storylet**                                   | Narrativa por estado e consequência, com cena reaproveitada (o Oásis foi uma investigação única)     | Um contato e 3 storylets ligados a qualidades (uma construção, reputação com o caseiro); uma escolha muda o livro de obras e a crônica. **Cronometrar a escrita**                                             | O autor quer o próximo storylet. Escrita ≤ 1 h por storylet. Reaproveita os testes de recibo do `worldService`  | Escolhas parecem sem peso, ou o texto custa mais de 3 h por storylet                                    | 1 lote + 2–4 h de texto                       |
| **E3. Ícones**                                     | Família vetorial em vez de geração (já era o X3)                                                     | 20 ícones em 24, 48 e 128 px ao lado dos medalhões                                                                                                                                                            | O autor aceita como família                                                                                     | Genérica demais                                                                                         | 0,5 lote                                      |
| **E4. Prova do 3D** (G1, a de 13/11, sem mudanças) | Consistência pela geometria (nunca executado)                                                        | Blender por script, kit CC0, serraria em 3 estados, segunda câmera para o celular; mudar um detalhe e medir o retrabalho; comparar o estilo ao lado do Centro. **O download dos kits precisa de autorização** | Estado novo < 1 h, sem retoque manual, autor aceita o estilo                                                    | Estilo inaceitável, ou kit sem peças, ou > 1 dia por estado: então o acampamento fica no livro de obras | 1–2 lotes (3 a 5 dias de calendário em 13/11) |
| **E0. Validação**                                  | Ninguém mediu ainda se o RPG motiva (o teste de 14 dias de 13/11 não aconteceu [H: não há registro]) | Nas sessões com pessoas, observar se procuram o Jogo e o livro de obras                                                                                                                                       | ≥ 2 de 5 querem a camada Completa ou Discreta                                                                   | Ninguém liga: o RPG fica Discreto e congelado                                                           | Dentro da V10                                 |

**Ordem:** E3 → E1 → E2, depois E0 com pessoas. O E4 só entra se o E0 for positivo e o autor quiser a progressão visual.

### R8. Efeito na V1 (seções 6.3 e 6.4)

- **V4 Acampamento:** livro de obras, sem visão geral com vagas e sem vinhetas. Fica de pé o resto (4 construções, 3 níveis, caseiro em diálogo).
- **V6 Mundo:** storylets com as cenas e retratos existentes; **cenas novas saem da V1**.
- **Horas de arte e texto:** de 30–60 para **cerca de 15–30**, quase todas de texto [E]. Os lotes ficam iguais ou caem 1 a 2, porque a integração de imagens sai.
- **Critério 5 da V1 (seção 6.6):** passa a ser "nenhuma imagem nova gerada por IA com expectativa de estado futuro; a família de ícones é a única linguagem visual nova".

---

### R9. Prova do 3D renderizado em 2D (29/11, executada)

Pedida pelo autor antes de descartar ou adiar a abordagem T8. Os arquivos, scripts e o procedimento estão em `D:\Projetos\LMUP-poc\` (`README.md`), fora do repositório. Nenhuma compra, nenhuma modelagem manual, nenhuma IA sobre os renders. Nada mudou no app nem na 5174.

**Montagem [F]:**

- Blender 4.5.17 LTS portátil, do site oficial (SHA-256 conferido), no D:.
- Dois kits CC0 do mesmo autor, Quaternius: [Medieval Village MegaKit](https://opengameart.org/content/medieval-village-megakit) (176 peças modulares numa grade de 2 m) e [Stylized Nature MegaKit](https://opengameart.org/content/stylized-nature-megakit).
- A cena inteira é um JSON:
  - peças comuns;
  - peças de cada estado;
  - vegetação sorteada com semente fixa;
  - sol de fim de tarde e céu frio;
  - três câmeras (principal, celular, isométrica);
  - seis estilos.
- Um script `build_scene.py` monta e renderiza sem abrir a interface.

**Construção e estados:** uma oficina 4 × 4 m.

- **"Obra":** piso, postes de canto, parede dos fundos, caixotes.
- **"Pronta":** as mesmas peças mais as outras paredes, a porta, as empenas, o telhado e a chaminé.

O nível seguinte reaproveita o anterior e acrescenta peças.

**Resultados medidos [F]:**

| Critério                                                                 | Resultado                                                                                                                                                                               |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Consistência entre estados                                               | Fora da caixa da construção e da sua sombra, **nenhum pixel muda** entre obra e pronta (18,4% da imagem muda, todo dentro da caixa)                                                     |
| Reprodutibilidade                                                        | Duas execuções separadas: **0 pixels diferentes** em 1,44 milhão                                                                                                                        |
| Custo de uma mudança de detalhe (janela redonda, venezianas, trepadeira) | **3 linhas no JSON e 11 s de render**; as peças encaixaram na primeira tentativa; mudou 1,19% dos pixels, só na janela                                                                  |
| Tempo de render                                                          | 8 a 14 s por imagem (EEVEE, Radeon RX 580); 12 imagens em 2 min 8 s                                                                                                                     |
| Celular e isométrico                                                     | Saem da mesma cena com outra câmera, sem refazer nada; o enquadramento do celular precisou de um ajuste                                                                                 |
| Peso                                                                     | 1600 × 900 em WebP: 105 KB; 800 px: 36 KB                                                                                                                                               |
| Intervenção humana                                                       | **Nenhuma até aqui.** Todas as correções (escala da natureza, folhas vermelhas do kit, abertura na empena, luz de costas, contorno) foram feitas por código, depois de olhar os renders |
| Tempo total do agente                                                    | Cerca de 35 min de relógio, do download à prancha final, já com 4 rodadas de correção                                                                                                   |

**Alternativas estéticas testadas [F], todas aplicadas igual a tudo, por código:**

- **PBR do kit:** limpo, colorido.
- **"Sombrio":** contraste, correção quente e fria, vinheta.
- **"Toon":** sombreamento em faixas e contorno de tinta.
- **"Gravura":** sépia com contorno.
- **"Crepúsculo":** sol baixo, névoa por distância.
- **"Crepúsculo toon".**

**Limites encontrados, sem suavizar:**

1. **O estilo é do kit:** low-poly estilizado, aconchegante, mais próximo de jogos casuais de construção do que da "fantasia épica madura" das pinturas atuais [H, julgamento meu].
   - O crepúsculo e o contorno aproximam a atmosfera, mas o crepúsculo ficou turvo e avermelhado, e afinar a paleta exige rodadas de direção de arte.
   - A gravura ficou fraca.
   - **Este é o critério que só o autor decide.**
2. **Cobertura do kit gratuito:** casas, muros, telhados e acessórios. **Não há** serra, mina, forja, tendas nem personagens no MegaKit Standard.
   - Serraria, Pedreira e Campo de caça precisariam de outros pacotes CC0. O mesmo autor tem outros, mas a cobertura não foi conferida.
   - Misturar autores traz de volta o risco de família.
   - Faltando uma peça, a regra desta prova (sem modelagem) a impede.
3. **Personagens não testados.** O caseiro viria de um modelo 3D com rig (há pacotes CC0 do Quaternius): consistente por construção, mas com rosto pouco expressivo. Retratos de diálogo continuariam sendo outra coisa.
4. **Composição em camadas não testada.** Renderizar a cena inteira por estado funciona porque o fundo é idêntico. Com várias construções, porém, as combinações explodem: 4 construções × 4 estados = 256 imagens.
   - A saída é renderizar cada construção como camada transparente com a sombra separada.
   - No Blender isso usa o _shadow catcher_ do Cycles, mais lento.
   - Ainda não foi provado.
5. **Acabamento:** céu chapado e horizonte do plano visível. Um fundo de céu ou um HDRI CC0 resolveria, mas não foi feito.
6. **Tropeços técnicos, já resolvidos:**
   - o contorno Freestyle ignorava a transparência das folhas e levava cerca de 150 s; foi trocado por bordas no compositor;
   - um script meu chamado `inspect.py` sombreava o módulo padrão do Python.

**O que dá para fazer sozinho (agente) e o que depende do autor:**

| Etapa                                                                                 | Agente                       | Autor                                              |
| ------------------------------------------------------------------------------------- | ---------------------------- | -------------------------------------------------- |
| Instalar, baixar kits, conferir licenças e hashes                                     | Sim                          | Aprovar a escolha do kit                           |
| Montar construções e estados com peças do kit, posicionar na grade, renderizar, medir | Sim (feito)                  | –                                                  |
| Corrigir erros visíveis (escala, orientação, cor, encaixe)                            | Sim, olhando os renders      | –                                                  |
| Direção de arte: qual estilo, qual composição, se "parece o LMUP"                     | Propor variações             | **Decidir**                                        |
| Peça que o kit não tem                                                                | Procurar em outro pacote CC0 | Aceitar a mistura, ou modelagem (fora desta regra) |
| Integrar no app (imagens por estado no `SceneViewport`)                               | Sim, em lote próprio         | Prévia e autorização                               |

**Veredito [H]:**

- **Tecnicamente a abordagem passou** em todos os critérios objetivos: consistência por construção, reprodutibilidade, custo de mudança, autonomia, peso.
- Ela é estruturalmente diferente de T1–T7 e resolve o que elas não resolviam: a mesma construção entre níveis, a mesma geografia, a mesma luz.
- **O que falta decidir é estético e de cobertura,** não técnico:
  - se você aceita o estilo low-poly (com ou sem contorno e crepúsculo) para o Acampamento, convivendo com as pinturas;
  - se os pacotes CC0 cobrem as 4 construções da V1.
- **Sugestão, se o estilo for aceito:** uma segunda prova, também curta, com 4 tarefas:
  1. conferir a cobertura das 4 construções da V1 com pacotes CC0 do mesmo autor;
  2. um personagem (caseiro) com rig;
  3. a composição em camadas com sombra;
  4. um fundo de céu.
- **Se o estilo for recusado,** a prova já é evidência suficiente para seguir com o RPG de interface e peças fixas (R6). Fica a ressalva de que a recusa é de estilo, não de viabilidade.

### R10. Material de decisão visual

A página local [`docs/poc-3d-2d/avaliacao.html`](poc-3d-2d/avaliacao.html) reúne:

- os 6 estilos (obra e pronta) lado a lado;
- as câmeras de celular e isométrica;
- obra × pronta e janela antes × depois, com comparador por arraste;
- as medidas e as limitações, cada uma marcada como fato, julgamento subjetivo ou hipótese;
- uma **rubrica de 1 a 5** com âncoras: atmosfera, coerência com o LMUP, legibilidade, sensação de progresso, potencial de repetição e risco de saturação (invertido).

As notas ficam só no navegador. O botão "Copiar notas" devolve uma tabela pronta para colar aqui.

**A página precisa ser servida por HTTP.** Aberta como arquivo na visualização do app, as imagens relativas não carregam. Exemplo: `python -m http.server 5196 --directory docs/poc-3d-2d`.

**Regra de decisão:**

- **Seguir para a segunda prova** se algum estilo tiver média ≥ 3,5 e nota ≥ 3 em atmosfera e em coerência.
- **Rejeitar por estilo** se nenhum estilo chegar a 3 em coerência.
- **Manter as duas alternativas** nos demais casos, com desempate pelo tipo de falha:
  - corrigível por código (céu, horizonte, paleta, contorno) → segunda prova;
  - inerente ao kit (formas, proporções, "cara de jogo casual") → fallback.

**As minhas notas [subjetivo]** estão escondidas na página, para não influenciar a avaliação:

- Sombrio e Toon: média 3,8, com 3 em atmosfera e em coerência;
- Crepúsculo: atmosfera 4, legibilidade 2;
- PBR e Gravura: coerência 2.

### R11. Plano da segunda prova 3D→2D

> **Executada em 29/11; resultados técnicos aprovados pelo autor em 30/11.** Ver [`poc-3d-2d/escala/`](poc-3d-2d/escala/README.md) e a [arquitetura candidata por camadas](ARQUITETURA-ACAMPAMENTO-CAMADAS.md). O texto abaixo é o plano original, mantido para registro.

**Objetivo:** responder às duas perguntas que a primeira prova deixou abertas, a cobertura e a estética em escala, sem tocar no app.

**Fora do escopo:**

- integração no app;
- modelagem nova;
- compras;
- IA sobre os renders;
- city-builder ou exploração.

| #   | Teste                                       | Como                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Sucesso                                                                                                                    | Fracasso                                                                                   |
| --- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| S1  | Cobertura dos kits para 4 construções da V1 | Serraria, Campo de caça, Pedreira e Armazém. Para cada uma: listar as peças que dão identidade (toras e serra; jirau e couros; blocos e guindaste; galpão e sacas) e procurar nos kits CC0 da mesma geração do Quaternius: Medieval Village e Stylized Nature (já baixados) e [Fantasy Props MegaKit](https://opengameart.org/content/fantasy-props-megakit) (200+ acessórios, Standard CC0). Os pacotes antigos "LowPoly" (Survival, Medieval Buildings) são de outro estilo, de cor chapada, e só entram como teste de mistura | Matriz "coberto / aproximável com peças existentes / falta". **≥ 3 de 4** construções reconhecíveis só com a mesma família | < 3 de 4 sem misturar estilos                                                              |
| S2  | Mais de uma construção mudando              | 3 vagas fixas no mesmo terreno, 4 combinações de estados (ex.: só Serraria; Serraria + Armazém em obra; todas prontas)                                                                                                                                                                                                                                                                                                                                                                                                           | Cada combinação muda só as vagas alteradas (medido com `compare.py`)                                                       | Interferência visível entre vagas (sombras cruzadas mal resolvidas) sem solução por código |
| S3  | Camadas com sombra                          | Fundo renderizado uma vez; cada construção e estado como camada transparente com a sombra separada (shadow catcher do Cycles, ou sombra em passe próprio no EEVEE); empilhar as camadas numa página HTML simples e comparar com o render completo da mesma combinação                                                                                                                                                                                                                                                            | Diferença perceptível nula ao olho e ≤ 2% dos pixels acima do limiar 8; custo de um estado novo = 1 render de camada       | A sombra precisa de retoque manual ou o custo explode                                      |
| S4  | Personagem simples (caseiro)                | Um modelo humano CC0 com rig (pacotes de personagens do Quaternius e a [Universal Animation Library](https://opengameart.org/content/universal-animation-library)), parado diante da construção, nas câmeras principal e de celular                                                                                                                                                                                                                                                                                              | Lê-se como o mesmo personagem nas duas câmeras; estilo coerente com o kit                                                  | Destoa do kit (os pacotes antigos de personagens são de cor chapada) ou exige pose manual  |
| S5  | Céu e horizonte                             | Céu de gradiente por código ou HDRI CC0 ([Poly Haven](https://polyhaven.com/hdris)), relevo distante com rochas do kit para esconder a borda do chão; afinar a paleta do crepúsculo                                                                                                                                                                                                                                                                                                                                              | Horizonte sem borda, céu com clima; o crepúsculo deixa de ficar turvo                                                      | Continua com cara de cena de teste                                                         |
| S6  | Automação de ponta a ponta                  | Um comando gera todas as camadas, estados e câmeras, converte para WebP e grava um manifesto (peça, estado, câmera, hash, tamanho)                                                                                                                                                                                                                                                                                                                                                                                               | Zero passo manual entre editar o JSON e ter as imagens prontas para o app; tempo total medido                              | Sobra algum passo manual recorrente                                                        |

**Esforço [E]:**

- 1 a 2 sessões de agente (3 a 6 h de relógio);
- downloads extras de cerca de 150 a 300 MB, no D:;
- 30 a 45 min do autor para avaliar a página atualizada com a mesma rubrica.

**Dependência:** baixar o Fantasy Props MegaKit, um pacote de personagens e um HDRI, todos CC0. Confirmo nome, origem e tamanho antes.

**Saída:**

- a matriz de cobertura;
- os renders;
- a página de avaliação ampliada;
- as medições;
- o veredito, com os mesmos rótulos de fato, subjetivo e hipótese.

### R12. Fallback: RPG de interface com peças fixas

Continua válido e documentado (R5 a R8), mas **deixa de ser o plano principal**.

Passa a valer se:

- a rubrica rejeitar o estilo; ou
- a segunda prova falhar em S1 (cobertura), S3 (camadas) ou S4 (personagem).

Nos dois caminhos, ficam iguais:

- a economia;
- a Onda E;
- o livro de obras como alternativa em lista;
- os storylets no `worldService`;
- a família de ícones vetoriais.

O 3D→2D só troca a **representação visual** do Acampamento. A lista acessível e o livro de obras continuam necessários de qualquer forma, por acessibilidade e pela camada Discreta.

### R13. Decisão proposta

**Recomendo a opção 1: seguir para a segunda prova 3D→2D, condicionada à sua rubrica.**

Motivos:

- **[F]** A viabilidade técnica está provada: consistência por construção, reprodutibilidade, custo de mudança, autonomia.
- **[H]** As principais fraquezas estéticas observadas (céu chapado, horizonte, crepúsculo turvo) são corrigíveis por código.
- **[F]** A incógnita que de fato pode derrubar a abordagem é a cobertura dos kits, e ela só se responde testando. O teste custa pouco.

O que aplicar a cada resultado da rubrica:

- **"Rejeitar por estilo":** a opção 2, rejeitar, e o fallback vira o plano.
- **"Manter as duas":** vale o desempate da R10.

## Resumo em uma página (versão original, mantida para registro; a arte foi revista acima)

1. **C (mundo explorável tradicional) não é viável para o LMUP, e eu não recomendo nem como meta futura próxima.**
   - Exige personagens animados em 4 ou 8 direções, tilesets, colisões e uma engine de jogo.
   - A IA não produz animação consistente nesse estilo pintado. Na prática, seria preciso trocar a identidade visual por pixel art.
   - Contraria duas regras do próprio plano do autor: movimentação não é requisito, e não se troca de engine sem mudança radical de escopo.
   - Puxa o uso para tempo de tela, o oposto da visão "mostra, não manda".
2. **B (isométrico modular completo) é tecnicamente viável, e o LMUP já provou isso em 01–06/11.**
   - Mas posicionamento livre, trabalhadores e expansão territorial transformam o acampamento num segundo jogo de manutenção. O roadmap (E6) e o plano da Economia 2.0 vetam isso.
   - O estilo isométrico também briga com a identidade pintada que o autor escolheu em 11/11.
   - **Do B, vale aproveitar só a mecânica:** construções, níveis, produção e um profissional por construção.
3. **A (mundo ilustrado e interativo) é o caminho que já funciona no LMUP** e o mais compatível com tudo.
   - O Mundo do Oásis foi avaliado como "Excelente/Bonito" na auditoria visual.
   - Custou 7 imagens.
   - Tem motor de narrativa com recibos, idempotência e backup.
4. **A dificuldade real da arte não é gerar imagens bonitas. É gerar _estados_ de uma mesma cena** e fazer recortes conviverem com uma pintura.
   - Foi isso que travou o Acampamento cinematográfico: diferenças de pixel entre estágios, bordas e escala das árvores.
   - Foi isso também que travou a Home com viajante e companheiro.
5. **Proposta: um híbrido em que cada peça de arte vale sozinha, sem composição nem animação.**
   - **Mundo:** mapa pintado, cenas e retratos, como hoje.
   - **Acampamento:** visão geral pintada com vagas fixas e uma _vinheta_ independente por construção e nível.
   - **Ícones:** uma família vetorial única em moldura rúnica feita em código.
   - A profundidade vem dos sistemas (economia, escolhas, consequências, crônica) e do texto, não de movimento.
6. **Antes de qualquer arquitetura, cinco experimentos curtos (seção 7).** Se os dois de arte falharem, a recomendação muda: o RPG fica em painéis e ícones, sem cenas novas. Isso continua coerente com a visão, porque o RPG é a "roupa" opcional.
7. **O maior risco do projeto não é técnico, é de foco.**
   - O valor central, o parceiro de método, nunca foi testado com outras pessoas.
   - O RPG já consumiu várias rodadas: acampamento isométrico, acampamento cinematográfico, Mundo cinematográfico e artes da Home.
   - A V1 proposta limita o RPG a um ciclo fechado e põe a validação com pessoas antes de qualquer expansão.

---

## 1. Encerramento e organização

### 1.1 Feito em 29/11 [F]

- Aprendizado `58c894e708cd` aprovado.
- PR #127 (só `docs/ESTADO.md`) integrado no HEAD `dd721e3`, com a CI 6/6 verde; merge `6c6e2ba`. Checkout principal avançado por fast-forward.

### 1.2 PR #104: "Memória entre sessões: seção Agora no ESTADO e skills do LMUP" [F]

- **Aberto em 15/11.** É um commit (`6ac240c`) com 6 arquivos e +292 linhas:
  - seção **Agora** no `ESTADO.md`;
  - regras de memória no `AGENTS.md`;
  - skills `lote-lmup` (worktree, testes, prévia, capturas com `capturar.mjs`) e `claude-design-lmup`.
- **Integra sem conflito** com a `main` atual, conferido com `git merge-tree`.
- **Relevância atual:**
  - A seção Agora está **obsoleta**: diz "Lote atual: 1, PR #103 aberto".
  - A linha "Plano em execução" do `ESTADO.md` já cumpre esse papel.
  - As regras de memória do `AGENTS.md` continuam corretas, mas são curtas.
  - As skills nunca chegaram à `main`. Cada lote recriou à mão os seus `semear.html`, `serve-preview.mjs` e `capturar-*.mjs` nas worktrees (lotes 1 a 7), que é justamente o retrabalho que elas evitariam.
- **Recomendação:** fechar o #104 como está e, se o autor quiser, abrir um PR pequeno só com a skill `lote-lmup` atualizada.
  - A skill juntaria `semear.html`, `serve-preview.mjs` e `capturar.mjs` num lugar único.
  - Ficariam de fora a seção Agora e a skill de design: o projeto do Claude Design não é usado desde o lote 7.

### 1.3 Inventário das worktrees [F]

São 30 worktrees em `.claude/worktrees/`. Todas têm `node_modules` próprio, como diretório real, sem junção; `git worktree remove` não alcança outro diretório.

| Grupo                                                            | Worktrees                                                                                                                                                                                                                                    | Estado                                                                                                                                                                                                                   | Pode remover?                                                                                                   |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Integradas, sem nenhuma alteração local (15)                     | `audit-diag`, `audit-picomatch`, `audit-retirado`, `c03`, `ci-paralela`, `claude-md`, `d12`, `eco0`, `estado-126`, `janela-oculta`, `lancador-espera`, `sync-auditoria`, `sync-headless`, `vigorous-diffie-092838`, `zealous-ritchie-09a9cc` | HEAD contido na `origin/main`; `git status` limpo                                                                                                                                                                        | **Sim**, com segurança                                                                                          |
| Integradas, só com ajudantes locais de prévia em `.claude/` (12) | `lote1` … `lote6b` (10), `aprovacao-publicacao`, `dogfood`                                                                                                                                                                                   | HEAD na `main`; o único arquivo não rastreado é `.claude/` (`semear.html`, `serve-preview.mjs`, `capturar-*.mjs`, `seed.js`)                                                                                             | **Sim**, depois de guardar uma cópia dos ajudantes mais recentes (`lote6b`, `lote7`) ou de juntá-los numa skill |
| `lote7`                                                          | –                                                                                                                                                                                                                                            | HEAD na `main`. São 56 specs "modificadas" só no fim de linha: `git diff --ignore-cr-at-eol` vem vazio. Além disso, tem `.claude/`                                                                                       | **Sim**, como o grupo anterior                                                                                  |
| `c05`                                                            | –                                                                                                                                                                                                                                            | Branch integrada, mas com alterações não commitadas de uma variante do fundo lateral (`visual.css`, testes, `optimize-sidebar-art.py`). O `.webp` e a entrada de pré-cache já estão iguais na `main`; o resto não entrou | **Só depois de salvar o diff como patch**; é uma variante que o autor não aprovou nem descartou formalmente     |
| `memoria`                                                        | –                                                                                                                                                                                                                                            | PR #104 aberto (1 commit fora da `main`)                                                                                                                                                                                 | Depois de decidir o #104                                                                                        |
| `estudo-rpg`                                                     | –                                                                                                                                                                                                                                            | Este documento, ainda não commitado                                                                                                                                                                                      | Não                                                                                                             |

Também existem, e não devem ser apagados sem o autor:

- os stashes `lmup-capturas-recompensa-viva-camp-publish-54` e `Preserve generated Husky files…`;
- a branch remota `feat/e1-sawmill` (seção 2), que tem trabalho **não integrado e útil**.

Nenhuma worktree foi removida. A remoção dos dois primeiros grupos é de baixo risco e pode ser feita num único passo, com autorização.

### 1.4 Dívidas técnicas classificadas

Impacto: o que acontece se não tratar. Urgência: quando passa a doer. Esforço: P = até 1 lote, M = 1 a 3 lotes, G = mais que isso. Esforço é [E].

| #   | Dívida                                                                                                                                                                                 | Impacto                                                                    | Urgência                                                        | Esforço | Recomendação                                                                                                                                   |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Testes intermitentes sob carga (`alpha:165`, `alpha2:83`, `week:122/197`, `area-icons:107`, `consolidated-productivity:183`, `rpg-rules:131`, `living-reward:119`)                     | Médio: reexecuções e perda de confiança na CI                              | Média                                                           | P/M     | **Começar pela hipótese comum:** `serve-static.mjs` levou ~8,4 s para entregar chunks com 6 workers [F]. Uma causa pode explicar várias falhas |
| D2  | `tests/pwa/offline.spec.ts:781` intermitente (1 em 50 na publicação)                                                                                                                   | Médio: já interrompeu uma publicação                                       | Média                                                           | M       | Investigar sozinho, sem enfraquecer o teste                                                                                                    |
| D3  | Toda versão baixa o pré-cache inteiro                                                                                                                                                  | Baixo hoje (um usuário, desktop); alto se houver outras pessoas ou celular | Baixa até a validação com pessoas; **alta antes de distribuir** | M       | Tratar antes de mais arte entrar: cada pintura nova aumenta o problema                                                                         |
| D4  | Peso de arte sem uso ou superdimensionada: `static/art` tem 164 MB [F]. `badge-icons` ocupa 62 MB em 44 PNG de 1024 px; `pets`, `tasks` e `badges` não têm nenhuma referência em `src` | Médio: repositório, build e possível pré-cache                             | Baixa                                                           | P       | Converter para WebP nos tamanhos de uso; não apagar sem decisão do autor (regra de preservação)                                                |
| D5  | Sete estilos de arte convivendo (AUD-046)                                                                                                                                              | **Alto para o RPG:** é a causa da sensação de "colcha de retalhos"         | Alta **se** o RPG continuar                                     | G       | Tratado por este estudo (seções 5 e 6)                                                                                                         |
| D6  | Economia antiga `profile.camp` (`src/lib/camp`, cerca de 2,5 mil linhas) preservada sem uso                                                                                            | Baixo: custo de leitura e manutenção                                       | Baixa; resolve-se na Onda E                                     | M       | A etapa 2 da Onda E já planeja tirar a lógica e manter o campo no backup                                                                       |
| D7  | Branch `feat/e1-sawmill` (Onda E, lógica) parada desde 12/11                                                                                                                           | Médio: o custo de rebase cresce a cada lote                                | Média                                                           | P/M     | Decidir junto com a V1 (seção 6)                                                                                                               |
| D8  | Legado mantido de propósito: piloto de Védria, `/cla`, `/sessao`, `/laboratorio`, sessões antigas                                                                                      | Baixo                                                                      | Baixa                                                           | M       | Revisar no fechamento da V1; nada agora                                                                                                        |
| D9  | `plannedOccurrences` possivelmente quadrático (C04)                                                                                                                                    | Potencial; nunca observado                                                 | Baixa                                                           | M       | Só com lentidão medida                                                                                                                         |
| D10 | Teclado nas listas reordenáveis não verificado                                                                                                                                         | Médio para acessibilidade                                                  | Média (critério da V1 no roadmap)                               | P       | Verificar na consolidação do design system                                                                                                     |
| D11 | Desfazer vira débito (`rewardDebt`), sem reversão limpa                                                                                                                                | Baixo; decisão consciente                                                  | Baixa                                                           | M       | Só a pedido do autor                                                                                                                           |
| D12 | O instalador `install-local-sync.ps1` está sem BOM (acentos corrompidos no PowerShell 5.1) e ainda há `Bypass` nos comandos manuais da documentação                                    | Baixo                                                                      | Baixa                                                           | P       | Juntar num PR de manutenção quando houver outro motivo                                                                                         |
| D13 | Procedência e direitos das artes (AUD-020): a maioria foi gerada por IA, e os direitos comerciais nunca foram verificados                                                              | Baixo para uso pessoal; **alto antes de distribuir ou vender**             | Baixa agora                                                     | P       | Ver a seção 4.3; registrar a procedência ao lado de cada arte nova (já é regra da bíblia de arte)                                              |

**Não corrigir agora:** D6, D8, D9 e D11. **Corrigir na higiene:** D1, no diagnóstico da hipótese comum, e D10. **Corrigir antes da validação com pessoas:** D2 e D3.

---

## 2. Recuperação do planejamento: o que existe em cada frente

Legenda:

- **Impl.:** implementado na `main` e publicado.
- **Parcial:** existe, mas incompleto ou desconectado.
- **Branch:** código pronto fora da `main`.
- **Plano:** só documento.
- **Subst.:** substituído por outra solução.
- **Aband.:** descartado por decisão.

### 2.1 Economia 2.0

| Item                                                                                            | Estado      | Evidência [F]                                                                                                     |
| ----------------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------- |
| Fase 0: contrato técnico                                                                        | Impl.       | #85, `ECONOMIA-2-0-FASE-0.md`                                                                                     |
| R1: razão único (ouro, comida e materiais com recibo e estorno)                                 | Impl.       | #92, `resourceLedger.ts`                                                                                          |
| A12: fuzz da economia                                                                           | Impl.       | #91, `economyFuzz.test.ts`                                                                                        |
| S1: simulador e V0.2 (3 níveis por construção, preços)                                          | Impl. (doc) | #93; V0.2 aprovada em 12/11                                                                                       |
| Fase 1: objetivo de investimento                                                                | Impl.       | `feat/fase1-objetivo`; aponta só para loja, companheiro e residência                                              |
| "Por que ganhei isso?"                                                                          | Impl.       | `feat/why-reward`                                                                                                 |
| Onda D: caixas (5 por dia, retorno decrescente, escolha do material)                            | Impl.       | #101                                                                                                              |
| **Onda E: Serraria e Campo de caça, produção offline e painel "Construções"**                   | **Branch**  | `feat/e1-sawmill`, commit `7718fdf` (12/11), +1.097 linhas, com testes de serviço, E2E e fuzz. **Nunca virou PR** |
| Onda E: Pedreira, Mina, Fundição, Armazém, Forja, Entreposto                                    | Plano       | Plano do autor, seção 6.1                                                                                         |
| Etapa 2 do acampamento antigo (tirar a lógica de `profile.camp` e manter o campo no backup)     | Plano       | `PLANO-EXECUCAO-20261111.md`, Onda E                                                                              |
| Onda F: crônica mínima                                                                          | Plano       | Idem                                                                                                              |
| Fases 4 a 8 (projetos especiais, domínios, economia ampliada, progressão especial, longevidade) | Plano       | Plano do autor, seção 10                                                                                          |

**Consequência visível hoje:** as caixas entregam madeira, pedra e minério que **não têm onde ser gastos** [F]. A lógica que resolve metade disso já existe na branch `feat/e1-sawmill`.

### 2.2 Acampamento

| Tentativa                                                                                   | Período  | Estado                                                                      | Por que parou [F, com hipótese marcada]                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Acampamento isométrico ("Age of Empires"): economia em `profile.camp` e laboratório de mapa | 01–06/11 | **Aband.** (arte removida no #88; lógica preservada)                        | O autor escolheu a direção pintada (bíblia de arte, 11/11). O laboratório (PR #43, fechado) **funcionava**: canvas para o chão, colisão, mover e remover, CI verde. A arte era CC0 de terceiros (feudalwars, rubberduck) mais prédios gerados por IA **no mesmo estilo**                              |
| Acampamento cinematográfico: Centro, Jardim, Bestiário e Aposentos em camadas               | 02–06/11 | **Impl.** (#48, #54, #64) com uma única construção (residência, 50 de ouro) | Cada estado novo exigia uma pintura nova ou máscara e reparo. A comparação estrita de pixels do Centro **não passou** (0,06% dos pixels). A árvore extraída muda de densidade entre cenas. As bordas alfa perdem folhas finas (`CAMP-MODULAR-20261103.md`). Produz bem uma cena, mal uma _progressão_ |
| Painel "Construções" da Onda E                                                              | 12/11    | **Branch**                                                                  | Lógica primeiro, arte depois (decisão do autor); ficou parado quando o foco mudou para o plano Dia único (13/11)                                                                                                                                                                                      |

### 2.3 Mundo e exploração

| Item                                                                                                                 | Estado                   | Evidência [F]                                                                               |
| -------------------------------------------------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------- |
| Mapa dos Ermos Centrais com pontos, Oásis jogável, arredores e investigação "A Caravana Perdida" com duas conclusões | Impl. (#50, #75)         | `worldService.ts` com recibos, idempotência, época e backup; 7 artes do autor               |
| Acabamento cinematográfico do Oásis (retrato amplo, diálogo, panorama)                                               | Impl.                    | `MUNDO-CINEMATICO.md`                                                                       |
| Outras 4 localidades do mapa                                                                                         | Parcial                  | Aparecem só como referência geográfica, "sem telas de viagem vazias"                        |
| Piloto de Védria com XP (`/aventura`)                                                                                | **Subst.** (#76)         | Só redireciona; `profile.rpgPilot` preservado                                               |
| E05: o mundo comenta sua semana                                                                                      | Plano                    | Depois da Fase 5                                                                            |
| Expedições, Grandes Obras, comerciantes regionais                                                                    | Plano                    | Plano do autor, seções 6.4 e 7                                                              |
| Combate, movimentação e exploração em tempo real                                                                     | **Aband. por princípio** | Plano do autor, seção 1: "não são requisitos"; engine só "se o escopo mudasse radicalmente" |

### 2.4 Herói e progressão

| Item                                                              | Estado       | Evidência [F]                                              |
| ----------------------------------------------------------------- | ------------ | ---------------------------------------------------------- |
| Ficha do Herói com espaços de equipamento                         | Impl. (#65)  | `Profile.svelte`, `HeroSlots.svelte`                       |
| Retrato: silhueta padrão ou imagem enviada                        | Impl. (#87)  | Decisão D08 e DP3                                          |
| Nível e XP derivados de `totalXpEarned`                           | Impl.        | `levelFields`                                              |
| Camada de jogo Completa, Discreta ou Desligada                    | Impl. (#109) | `profile.gameLayer`                                        |
| Talentos (Persuasão, Ofício, Comércio, Exploração, Administração) | Plano        | Plano do autor, seção 7; nomes e percentuais não aprovados |
| Marcos de nível úteis                                             | Plano        | Idem                                                       |

### 2.5 Companheiros e loja

| Item                                                                              | Estado                   | Evidência [F]                                            |
| --------------------------------------------------------------------------------- | ------------------------ | -------------------------------------------------------- |
| 4 famílias de companheiros com 3 estágios, cuidado com comida e Bestiário         | Impl.                    | `companions-v2`, E9-T06                                  |
| Reformulação em pets com bônus (acompanhando o herói ou designados a construções) | Plano, **pausado**       | D09 e D14 pausados (11/11); plano 6.3                    |
| Loja com catálogo e equipamentos                                                  | Impl., **pausado** (D07) | Vai virar comerciantes regionais e forja; preços a rever |
| Fabricação própria (Forja)                                                        | Plano                    | Depende do ferro (Mina e Fundição)                       |

### 2.6 Lore e narrativa

- [F] A lore continua **provisória** por decisão (roadmap, decisão 2; `ESTADO.md`). O que existe: Ermos Centrais, Oásis, Lucan, Alaric, Elowen, Eldrin e o caseiro.
- [F] O Atlas não expõe segredos dos fundadores nem da guilda: há segredos planejados, mas ainda não escritos no app.
- [F] A Home mostra Védria (verde, cachoeiras), mas a campanha acontece nos Ermos (deserto): AUD-047, "a Home vende um mundo que o jogo não mostra".
- [F] E9-01 (revisar a identidade com o autor) nunca foi feito.

### 2.7 Objetivos e trilhas por domínio

| Item                                                                         | Estado                  | Evidência [F]                                                       |
| ---------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------- |
| 10 domínios com nomes definitivos                                            | Parcial                 | `src/lib/content/domains.ts`; Roda da Vida (#102)                   |
| Roda da Vida (avaliação, foco, intenção)                                     | Impl.                   | `LifeWheel.svelte`, `lifeWheelService.ts`                           |
| Revisão semanal com sugestões                                                | Impl. (lotes 6a e 6b)   | `weeklyReview.ts`, `suggestions.ts`                                 |
| **Objetivo como conceito próprio** (servido por projetos, rotinas e trilhas) | Plano                   | Visão fechada em 13/11 (memória do projeto); não há modelo de dados |
| Trilhas "comprovadamente boas" com política editorial                        | Plano                   | Exige curadoria de conteúdo, um projeto em si                       |
| Reclassificação por domínio, daqui para frente                               | Plano (regras fechadas) | `PLANO-EXECUCAO-20261111.md`, seção 5                               |

### 2.8 Design system

| Item                                                                 | Estado           | Evidência [F]                                  |
| -------------------------------------------------------------------- | ---------------- | ---------------------------------------------- |
| Tokens de cor do shell num bloco único                               | Impl. (lote 4b)  | `visual.css`                                   |
| `design-system.css`, botões (D03), abas (D04), dourado escasso (D05) | Impl.            | Onda C                                         |
| Bíblia de arte (um estilo; a luz varia com o bioma)                  | Impl. (doc, #84) | `docs/arte/BIBLIA-DE-ARTE.md`                  |
| Consolidação (projeto tipo Design System, sem redesenho)             | Plano            | Decidida para depois dos 7 lotes, não iniciada |
| Tema claro                                                           | Plano            | Frente independente                            |

**Decisões anteriores preservadas neste estudo:**

- "Mundo por ilustrações, diálogos e escolhas, sem combate";
- "construções continuam úteis";
- "sem posicionamento livre" (E6);
- "um estilo pintado";
- "RPG opcional";
- "mecânica separada da lore".

O estudo só propõe descartar duas coisas, cada uma com justificativa nas seções 3 e 6:

- a aspiração de um acampamento-cena que evolui por composição de recortes;
- qualquer caminho de exploração livre.

---

## 3. Estudo das três alternativas

### 3.1 Síntese

Notas de 1 (ruim) a 5 (ótimo). Todas são **[H]** fundamentadas nas evidências das seções 2, 4 e 5.

| Critério                                                             | A — Ilustrado e interativo                                                                   | B — Isométrico modular                                                                                | C — Explorável tradicional                                                                           |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Compatibilidade com a arquitetura                                    | **5**: é o que já existe (Svelte, DOM, SVG, hotspots, `worldService`)                        | 3: canvas ou WebGL dentro de uma rota; o laboratório de 11/2026 provou que cabe                       | 2: engine (Phaser 4 ou Pixi) num canvas, com loop próprio, entrada, câmera e física; ponte com Dexie |
| Reaproveitamento de código                                           | **5**: motor do Mundo, razão, caixas, Onda E                                                 | 3: razão, caixas e Onda E; o laboratório antigo está em branch fechada                                | 1: quase nada da camada de jogo                                                                      |
| Reaproveitamento da arte existente                                   | 4: pinturas do Mundo, Aposentos, retratos e itens                                            | 1: a arte isométrica foi removida; a atual é pintada em perspectiva frontal                           | 0: nada serve (sem sprites animados nem tiles)                                                       |
| Arte nova necessária                                                 | Uma pintura por cena, retratos e vinhetas                                                    | Tiles de terreno, prédios por nível, props, trabalhadores (se animados) e interface                   | Tilesets, personagens em 4 ou 8 direções × ações × quadros, NPCs, props e interiores                 |
| Pacotes de assets prontos                                            | Médio: pacotes pintados existem, mas o estilo quase nunca casa                               | **Alto**: KayKit e Kenney (CC0, 3D, renderizáveis em isométrico), pacotes 2D de US$ 10–15             | **Alto em pixel art** (Mana Seed, Tiny Swords, LPC), quase nulo em estilo pintado                    |
| Produção por IA                                                      | **Boa para cenas isoladas** (provado); ruim para estados da mesma cena                       | Boa para prédios isolados no estilo de uma referência (provado em 01/11); ruim para tiles encaixáveis | Ruim: animação consistente só em pixel art com ferramentas específicas (PixelLab), ainda com retoque |
| Intervenção manual                                                   | Baixa a média (curadoria, recorte de retrato)                                                | Média (pivôs, footprints, sombras, tiles)                                                             | Alta (quadros, colisões, level design)                                                               |
| Complexidade de implementação e manutenção                           | **Baixa**                                                                                    | Média a alta (colisão, câmera, toque, zoom, salvar posições, produção no tempo)                       | **Muito alta**                                                                                       |
| Desempenho                                                           | **Ótimo** (imagens estáticas de cerca de 300 KB)                                             | Bom com batching (Pixi), mas pesa no celular com zoom alto e DPR 2                                    | Aceitável com engine, mas bateria e memória pesam no celular                                         |
| Custo financeiro                                                     | US$ 0–30/mês de ferramenta de imagem (seção 4)                                               | US$ 0 com CC0; US$ 10–130 com pacotes 2D                                                              | US$ 20–130 em pacotes, mais US$ 12/mês de ferramenta e talvez US$ 69–379 de animação                 |
| Consistência visual                                                  | Média: depende da disciplina da bíblia de arte; o risco é o problema dos sete estilos voltar | **Alta** com 3D CC0 renderizado; média com mistura 2D e IA                                            | Alta dentro de um pacote; baixa se misturar                                                          |
| Diversão, imersão e progressão                                       | Média a alta **se** houver escolhas com consequência e texto bom; baixa se virar galeria     | **Alta para progressão visível** (ver a base crescer)                                                 | Alta para quem quer um jogo; irrelevante ou nociva para quem quer o app                              |
| Aderência à visão ("mostra, não manda", opcional, sem tempo de tela) | **5**                                                                                        | 3 (risco de "segundo jogo de manutenção")                                                             | 1                                                                                                    |
| Risco de desenvolvimento                                             | Baixo técnico; **médio de conteúdo** (escrita)                                               | Médio                                                                                                 | **Alto**                                                                                             |

### 3.2 A — Mundo ilustrado e interativo

- **O que já está provado [F]:**
  - o mapa regional com pontos e o Oásis;
  - o diálogo com retrato e as duas conclusões com consequência persistente;
  - offline completo, com cerca de 1,5 MB de arte para o Mundo inteiro;
  - acessibilidade por teclado, lista alternativa e alvos de 44 px.
- **Onde falha [F]:** em mostrar _progresso no mesmo lugar_.
  - O acampamento cinematográfico tem um único momento de construção.
  - Cada estado novo foi uma batalha de máscaras.
- **Gargalo real [H]:** o texto.
  - Uma expedição ou acontecimento bom precisa de cena, escolha, consequência e fala.
  - A IA ajuda a redigir, mas a curadoria do autor é inevitável, e a lore ainda é provisória.
  - Estimativa [E]: 2 a 4 horas de autor por acontecimento com uma arte nova; menos de 1 hora se reaproveitar uma cena.
- **Diversão [H]:** vem de três coisas:
  1. consequências que voltam: uma escolha de hoje muda uma fala ou um preço da semana que vem;
  2. o mundo reagir à vida real, ou seja, a crônica e o E05;
  3. desbloqueios ligados à economia: um contato no Mundo libera um profissional no acampamento.

  Sem isso, vira galeria.

### 3.3 B — Mundo modular isométrico

- **Provado [F]:** laboratório do PR #43, com terreno em canvas 2D a partir de células reutilizáveis, construir, posicionar, mover e remover, colisão, 8 E2E e CI verde.
  - A arte CC0 do feudalwars e os prédios gerados por IA "no mesmo estilo e câmera" (serraria, pedreira, mina) **ficaram coerentes entre si**: conferido numa prancha em 29/11.
- **Por que não completo [H, apoiado em decisões F]:**
  - Posicionamento livre, trabalhadores e expansão territorial são um _city-builder_.
  - O roadmap E6 diz "não construir um jogo de habitação com posicionamento livre".
  - O plano da Economia 2.0 trata anexos como "módulos funcionais e painéis, não necessariamente edifícios desenhados ou posicionáveis".
  - O risco de "Refúgio virar um segundo jogo de manutenção" está na tabela de riscos do roadmap.
- **Conflito de identidade [H]:** isométrico 3D ou low-poly (KayKit, Kenney) é limpo e consistente, mas é **outro jogo** ao lado das pinturas escuras e da interface madura. A auditoria visual já criticou estilos misturados.
- **O que aproveitar:** a mecânica (construções, níveis, produção, armazém, profissional) e a ideia de _vagas fixas_, sem posicionamento livre.

### 3.4 C — Mundo explorável tradicional

**Franqueza: não é viável para o LMUP como ele é.** Motivos, cada um suficiente sozinho:

1. **Arte [F e H]:**
   - Um personagem jogável exige 4 ou 8 direções × (parado, andando, interagindo) × 4 a 8 quadros, e cada NPC o mesmo.
   - A IA de imagem gera _uma_ pose bonita, não uma folha de animação consistente.
   - As ferramentas que fazem isso (PixelLab, a partir de cerca de US$ 12/mês, segundo agregadores) funcionam em **pixel art**.
   - Ou seja: C obriga a trocar a identidade pintada por pixel art ou a usar o gerador LPC (CC-BY-SA e GPL, com obrigação de crédito por autor e de compartilhar derivados pela mesma licença).
2. **Escopo [F]:**
   - O plano do autor diz que combate, movimentação e exploração em tempo real "não são requisitos".
   - Também diz que Phaser ou Godot só seriam reavaliados "se o escopo mudasse radicalmente".
3. **Visão [F e H]:**
   - "Não otimizar tempo dentro do aplicativo" (roadmap, decisão 7); RPG como "roupa" opcional.
   - Exploração livre recompensa ficar no app, não agir na vida.
4. **Manutenção [H]:** loop de jogo, colisão, mapas e level design, para um desenvolvedor solo com agentes e tempo variável, competem diretamente com o produto principal.

Se um dia o autor quiser um jogo explorável, a recomendação honesta é **um projeto separado** que lê os dados do LMUP, não uma parte do app.

---

## 4. Pesquisa de recursos artísticos e ferramentas

Pesquisa em 29/11, só por busca, **sem baixar nem inspecionar os arquivos dos pacotes**. Preços e licenças mudam: confirmar na página antes de qualquer decisão. Nenhuma compra foi feita.

### 4.1 Pacotes e bibliotecas

| Recurso                                                                                                                                                                                                | O que é                                                                   | Licença e preço                                                                                                                                                        | Serve para                                               | Compatibilidade visual com o LMUP [H]                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| [game-icons.net](https://game-icons.net/about.html) ([repositório SVG](https://github.com/game-icons/icons))                                                                                           | 4.133 ícones SVG de fantasia (armas, materiais, prédios, ferramentas)     | **CC BY 3.0**, grátis; crédito obrigatório                                                                                                                             | Ícones de materiais, construções, talentos e equipamento | **Alta se** tingidos e postos numa moldura rúnica feita em código (seção 6): vetor, sem peso, sempre consistente |
| [KayKit Medieval Hexagon Pack](https://kaylousberg.itch.io/kaykit-medieval-hexagon) e [Medieval Builder Pack](https://kaylousberg.itch.io/kaykit-medieval-builder-pack)                                | 200+ peças 3D low-poly: hexágonos, prédios e props                        | **CC0**, grátis (doação opcional); versão Unity a US$ 15                                                                                                               | B (prédios renderizados em isométrico)                   | Baixa com as pinturas; alta entre si                                                                             |
| [Kenney: Medieval Town Base](https://kenney.nl/assets/medieval-town-base), [Fantasy Town Kit](https://opengameart.org/content/fantasy-town-kit), [Castle Kit](https://www.kenney.nl/assets/castle-kit) | Kits 3D modulares                                                         | **CC0**, grátis                                                                                                                                                        | B                                                        | Baixa com as pinturas                                                                                            |
| [OpenGameArt: feudalwars (forja, casas)](https://opengameart.org/content/medieval-blacksmith-isometric-25d), [tiles isométricos](https://opengameart.org/content/isometric-ground-tiles)               | Isométrico 2,5D texturizado                                               | **CC0** (já usados e removidos do LMUP)                                                                                                                                | B                                                        | Média; resolução baixa (305 px) para DPR 2, já documentado                                                       |
| [Mana Seed](https://seliel-the-shaper.itch.io/character-base)                                                                                                                                          | Sistema de personagem, tiles e interiores em pixel art                    | Licença própria (Mana Seed User License); base grátis ([Farmer](https://seliel-the-shaper.itch.io/farmer-base)), base completa a US$ 19,98, coleção de tiles a US$ 129 | C                                                        | Nenhuma com o estilo pintado                                                                                     |
| [Tiny Swords (Pixel Frog)](https://pixelfrog-assets.itch.io/tiny-swords)                                                                                                                               | Pixel art medieval com unidades e prédios                                 | Grátis (pague quanto quiser); só a versão antiga é declarada CC0 na página, e o pacote de inimigos custa US$ 15+. **Licença atual não confirmada**                     | C ou B estilizado                                        | Nenhuma                                                                                                          |
| [Universal LPC Character Generator](https://github.com/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator)                                                                                | Gera folhas de animação de personagem                                     | GPL 3.0 / CC-BY-SA 3.0 (alguns OGA-BY); crédito por autor e derivados com a mesma licença                                                                              | C                                                        | Nenhuma                                                                                                          |
| [Forgotten Adventures](https://www.forgotten-adventures.net/?p=2044)                                                                                                                                   | Milhares de assets **pintados** de cima para baixo (mapas de RPG de mesa) | Uso em jogos permitido com crédito; **uso comercial exige pedido formal**                                                                                              | A (montar mapas e cenas de cima)                         | Média: é pintado, mas em vista de cima, não na perspectiva das cenas atuais                                      |
| [2-Minute Tabletop](https://2minutetabletop.com/?p=670637)                                                                                                                                             | Assets e mapas pintados                                                   | Licença própria; **uso em videogame não confirmado** na busca                                                                                                          | A                                                        | Média                                                                                                            |
| [GameDev Market: 40 prédios isométricos pintados](https://gamedevmarket.net/asset/isometric-2d-medieval-shophouse-game-asset-for-indie-dev-2)                                                          | Prédios 2D isométricos pintados à mão                                     | US$ 15 (licença do marketplace)                                                                                                                                        | B                                                        | Média: pintado, mas isométrico                                                                                   |
| [Penzilla: Medieval City Builder](https://penzilla.itch.io/medieval-city-builder)                                                                                                                      | Tileset isométrico 2D                                                     | US$ 10+, licença padrão em PDF                                                                                                                                         | B                                                        | Baixa a média                                                                                                    |
| [4200 Fantasy RPG Icons (Whisper Ltd)](https://whisperltd.itch.io/4200-fantasy-rpg-icons/purchase)                                                                                                     | Ícones pintados à mão                                                     | Cerca de US$ 14–18                                                                                                                                                     | Ícones                                                   | Média: o estilo do pacote precisaria ser comparado com os medalhões de itens                                     |

Atenção, com exemplo verificado: um pacote "pintado à mão" no itch.io ([Medieval Isometric Sprites](https://ziv-iz3.itch.io/medieval-isometric-sprites-pack)) declara ser **gerado por IA**. "Pintado à mão" em loja não garante a origem nem a consistência.

### 4.2 Ferramentas

| Ferramenta                                                                                                                 | Uso                                                                     | Preço e licença                                                                                                              | Observação                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Gerador de imagens do ChatGPT (usado até hoje)                                                                             | Cenas, retratos, ícones e marca                                         | Assinatura existente do autor [H]                                                                                            | Bom em cena isolada; edições sucessivas reinterpretam detalhes (provado no Centro)                                                              |
| [Midjourney](https://docs.midjourney.com/docs/plans)                                                                       | Cenas com **referência de estilo** (`--sref`)                           | Basic a US$ 10/mês, com termos comerciais; empresas com receita acima de US$ 1 milhão precisam do Pro                        | `--sref` ajuda a manter o estilo entre cenas; não resolve estados da mesma cena                                                                 |
| [Scenario](https://help.scenario.com/en/articles/pricing-plans/)                                                           | **Treinar um modelo no estilo do LMUP** e gerar assets consistentes     | Pro a partir de US$ 45/mês (inclui treino); Starter a US$ 15/mês sem treino                                                  | A mais forte para consistência em lote; custo recorrente; refazer o estilo exige retreinar                                                      |
| [Recraft](https://www.recraft.ai/docs/plans-and-billing/commercial-rights-and-ownership)                                   | Ícones e vetores em série                                               | Plano grátis **sem licença comercial** (imagens públicas); pagos a partir de cerca de US$ 12–25/mês, com direitos comerciais | Útil se a família de ícones for gerada em vez de vir do game-icons                                                                              |
| [PixelLab](https://pixellab.ai/)                                                                                           | Pixel art com rotações em 4 ou 8 direções e animação                    | Cerca de US$ 12/mês (agregadores; não confirmado no site)                                                                    | Só faz sentido para C                                                                                                                           |
| [Rive](https://rive.app/docs/account-admin/pricing)                                                                        | Animação vetorial interativa leve (máquina de estados), com runtime web | Grátis para criar; **exportar para o runtime exige o Cadet** (cerca de US$ 9/mês)                                            | Candidata para microanimações (fogueira, bandeira, brilho de recompensa) sem engine                                                             |
| [Spine](https://esotericsoftware.com/spine-purchase)                                                                       | Animação 2D por esqueleto                                               | Essential cerca de US$ 69, Professional cerca de US$ 369–379, pagamento único                                                | Animaria um personagem pintado em partes; exige arte separada em camadas, ou seja, trabalho manual                                              |
| [PixiJS v8](https://github.com/pixijs/pixijs)                                                                              | Render 2D WebGL                                                         | MIT                                                                                                                          | Só se B ou um mapa animado vierem a precisar                                                                                                    |
| [Phaser 4](https://cdn.jsdelivr.net/npm/phaser@4.2.1/README.md)                                                            | Engine 2D                                                               | MIT (segundo agregador; confirmar no repositório); versão 4.0.0 em 10/04/2026                                                | C. As camadas de tilemap por GPU são só ortogonais, sem isométrico ([RC6](https://phaser.io/news/2025/12/phaser-v4-release-candidate-6-is-out)) |
| Tiled                                                                                                                      | Editor de mapas                                                         | Grátis                                                                                                                       | B e C                                                                                                                                           |
| [Dungeondraft](https://alternativeto.net/software/dungeondraft/about), Wonderdraft, [Inkarnate](https://inkarnate.com/faq) | Compor mapas pintados a partir de peças                                 | Dungeondraft cerca de US$ 20 (pagamento único); Inkarnate exige plano pago para uso comercial (preço mudou na versão 2.0)    | A: mapa regional montado com consistência, em vez de pintura gerada; **o estilo é o de mapa de RPG de mesa**                                    |
| Blender                                                                                                                    | Renderizar 3D CC0 como sprites com câmera e luz fixas                   | Grátis                                                                                                                       | B: consistência perfeita entre prédios e níveis. O autor pausou o uso de Blender (13/11)                                                        |

### 4.3 Direitos sobre arte gerada por IA [F, com leitura minha]

- O Copyright Office dos EUA ([relatório de jan./2025, resumo da Skadden](https://skadden.com/insights/publications/2025/02/copyright-office-publishes-report)) considera que imagens **inteiramente geradas por IA a partir de prompts não são protegidas**.
  - A seleção, o arranjo e as edições humanas podem ser.
  - Para o LMUP, isso significa que terceiros poderiam copiar as artes. Não impede o uso.
- O que importa para usar é o **termo da ferramenta**: Midjourney pago e Recraft pago concedem uso comercial; o Recraft grátis, não.
- A procedência das artes atuais está registrada em parte (`MARCA.md`, `static/art/world/manifest.json`, `HOME-RPG-ARTES.md`). AUD-020 continua aberto.

---

## 5. Inventário artístico atual

Pranchas com amostras de cada família foram montadas e conferidas em 29/11. Tamanhos e referências em `src` foram contados por script [F].

| Família                                                                             | Arquivos | Peso   | Estilo (AUD-046)                                     | Uso direto?                     | Tratamento                                       | Inconsistência                                                            | Substituir?                                                                         |
| ----------------------------------------------------------------------------------- | -------- | ------ | ---------------------------------------------------- | ------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `approved/paintings` (Hoje, cartões)                                                | 5        | –      | Pintura escura, pôr do sol                           | Sim                             | –                                                | Védria (verde) contra Ermos (deserto) no jogo; monotonia de pôr do sol    | Não; talvez o banner da Home mude para os Ermos (decisão do autor)                  |
| `world` (mapa, 2 cenas, 4 retratos)                                                 | 9        | 4 MB   | Pintura dessaturada (cenas); retratos fotorrealistas | Sim                             | –                                                | Retratos com rostos parecidos; fotorrealismo contra o resto               | Não para a V1                                                                       |
| `camp-modular` (Centro vazio e construído, Bestiário, Aposentos, árvores, máscaras) | 18       | 18 MB  | Pintura HDR ensolarada e saturada                    | Sim, como está                  | Ajuste de cor em lote [H]                        | Mais saturado e claro que a bíblia; o caseiro está pintado na base        | A visão geral pode servir de base às vagas fixas (experimento X2)                   |
| `companions-v2` (4 × 3 estágios × 3 tamanhos)                                       | 36       | 1,3 MB | **Cartoon limpo**                                    | Sim                             | –                                                | **O maior conflito de estilo** (lich simpático ao lado de Lucan realista) | Na reformulação de pets (pós-V1); não agora                                         |
| `items` (17 medalhões rúnicos)                                                      | 17       | 26 MB  | Medalhões escuros com runas                          | Sim                             | **Reduzir para WebP** (1024 px PNG é exagero)    | Alguns trazem holograma de ficção científica (elmo)                       | É a **melhor família de ícones** (auditoria): modelo da moldura rúnica              |
| `badge-icons` (conquistas)                                                          | 44       | 62 MB  | Medalhões espirais saturados                         | Sim                             | Reduzir para WebP                                | "Parece jogo gratuito de celular"                                         | Candidatos à família única (pós-V1)                                                 |
| `icones`, `approved/icons`, `navigation`                                            | 22+      | 27 MB+ | Ícones 3D brilhantes                                 | Sim                             | Alguns têm rótulo pintado (proibido pela bíblia) | Estilo de jogo mobile; bom em 32 px                                       | Manter a navegação; materiais e prédios novos vão para a família vetorial           |
| `pilot` (Védria, árvore em 4 estágios)                                              | 10       | 0,9 MB | Pintura                                              | Legado                          | –                                                | –                                                                         | Prova de que **4 estágios por edição da mesma pintura funcionaram** para uma árvore |
| `bg`                                                                                | 14       | 2,1 MB | Misto (taverna chapada)                              | Parcial                         | –                                                | Taverna em outro estilo                                                   | Não usar como referência                                                            |
| `pets`, `tasks`, `badges`                                                           | 22       | 5,5 MB | Antigos                                              | **Nenhuma referência em `src`** | –                                                | –                                                                         | Candidatos a remoção (com autorização)                                              |

**Problemas das tentativas anteriores** (fonte: `CAMP-MODULAR-20261103.md` e `HOME-RPG-PRODUCAO-ARTISTICA.md`) [F]:

- **Compor recortes numa pintura:** câmera, luz e escala não casam, e as bordas alfa geram névoa ou perdem detalhe. A Home com viajante e companheiro nunca saiu por isso.
- **Editar a mesma pintura para um novo estado:** a IA reinterpreta pedras, cercas e vegetação. A comparação estrita falhou no Centro, mesmo com a diferença pequena (0,06%).
- **Resolução:** referências de 836 × 470 mostram suavidade no desktop; prédios CC0 de 305 px não cobrem DPR 2.
- **O que funcionou:**
  - cenas únicas com hotspots (Mundo, Aposentos);
  - uma progressão de árvore em 4 estágios (piloto);
  - prédios isolados gerados por IA na mesma câmera de uma referência (laboratório isométrico).

**O que falta para cada alternativa:**

| Alternativa          | Falta                                                                                                                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A (híbrido proposto) | Vinhetas das construções (4 × 3 = 12 na V1), uma visão geral do acampamento com vagas, 2 a 4 cenas novas do Mundo para expedições, a família de ícones vetorial e retratos de 2 a 3 profissionais |
| B                    | Toda a arte isométrica (terreno, prédios × níveis, props), mais trabalhadores se forem visíveis                                                                                                   |
| C                    | Tudo, e numa identidade nova (pixel art)                                                                                                                                                          |

---

## 6. Proposta estratégica

### 6.1 Princípio de representação: cada arte vale sozinha

> **Revisto em 29/11 (tarde):** a "visão geral com vagas" e as "vinhetas por construção e nível" geradas por IA repetiam a tentativa T7 e saíram. Vale a seção R6: peças fixas, livro de obras e ícones vetoriais. Esta subseção fica só como registro.

O LMUP deve usar formas visuais diferentes em cada parte, escolhidas pelo que a IA e o tempo do autor conseguem manter consistente:

| Parte                       | Representação                                                                                                                                                                                   | Por quê                                                                                           |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Mapa regional               | Pintura com marcadores em código (como hoje)                                                                                                                                                    | Funciona; estado no marcador, não na pintura                                                      |
| Lugares e NPCs              | Cena pintada, retrato e diálogo com escolhas (motor do Mundo)                                                                                                                                   | Funciona; o custo é uma imagem por lugar                                                          |
| Expedições e acontecimentos | Texto, uma ilustração (nova ou reaproveitada) e escolhas com consequência                                                                                                                       | Profundidade sem movimento                                                                        |
| **Acampamento**             | **Visão geral pintada com vagas fixas**, cujo estado aparece em marcadores e rótulos de código. Ao abrir uma construção, uma **vinheta independente por construção e nível** (3 por construção) | Elimina a composição de recortes e a edição da mesma pintura, que foram as duas causas do impasse |
| Ícones de jogo              | Família vetorial única (game-icons.net, CC BY) tingida dentro de uma moldura rúnica feita em CSS ou SVG, no estilo dos medalhões de itens                                                       | Sem peso, infinita, sempre igual, legível em 24–128 px                                            |
| Herói                       | Retrato do usuário ou silhueta, com espaços de equipamento (como hoje)                                                                                                                          | Decisão DP3 preservada                                                                            |
| Companheiros                | Como estão até a reformulação (pós-V1)                                                                                                                                                          | Refazer agora seria retrabalho                                                                    |
| Microanimação (opcional)    | CSS ou Rive para fogueira, bandeira e brilho de recompensa                                                                                                                                      | Vida sem engine; respeita o movimento reduzido                                                    |

Opcional, só se o experimento X2 mostrar que é estável: **3 estágios globais** da visão geral do acampamento (inicial, estabelecido, próspero), feitos por edição da mesma base. Seria aceitar a diferença perceptualmente invisível, avaliada pelo olho do autor e não por comparação de pixels.

### 6.2 Ciclo central de gameplay da V1

```text
Vida real (missão, rotina, projeto, revisão)
  → XP e ouro (já existe) + caixas de suprimentos com materiais (já existe)
  → "No que investir?" aponta para uma construção ou nível (Fase 1, ampliar o destino)
  → Construir ou melhorar no Acampamento (Onda E: lógica pronta na branch)
  → Produção offline modesta até o armazém, sem coleta obrigatória (Onda E)
  → Construções e contatos liberam acontecimentos no Mundo (expedições narrativas que gastam provisões
    e materiais e devolvem história, contatos, receitas e reputação; nada de ouro infinito)
  → Crônica do mês registra marcos da vida real e do jogo (Onda F)
  → Volta para a vida real; o jogo nunca pede uma ação real específica
```

Regras de produto que o ciclo respeita [F, decisões existentes]:

- sem punição por ausência;
- sem coleta compulsória;
- trilhas não dão recursos gastáveis;
- o Mundo não exige missões;
- a camada Desligada esconde tudo.

### 6.3 Proposta de V1

**Definição:** o LMUP V1 é um parceiro de método completo, com um RPG opcional de ciclo fechado, validado com 3 a 5 pessoas.

**Funcionalidades essenciais:**

| #   | Item                                                                                                                                                                                                  | Origem                            |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| V1  | Produtividade e método atuais (Hoje, Missões, Semana, Execução, Rotinas, Projetos, Evolução, Roda, Revisão semanal, primeiro uso)                                                                     | Feito                             |
| V2  | Consolidação do design system, sem redesenho: componentes, tokens, foco, teclado nas listas reordenáveis                                                                                              | Plano (critério da V1 no roadmap) |
| V3  | Família de ícones de jogo (materiais, construções, recursos) na moldura rúnica                                                                                                                        | Novo, pequeno                     |
| V4  | Acampamento V1 com 4 construções × 3 níveis: Serraria, Campo de caça (lógica pronta), Pedreira e Armazém (estoque). Caseiro indica profissionais em diálogos curtos. Visão geral com vagas e vinhetas | Onda E reduzida                   |
| V5  | Objetivo de investimento apontando para construções                                                                                                                                                   | Fase 1 ampliada                   |
| V6  | Mundo V1: região dos Ermos com o Oásis atual + 3 a 5 acontecimentos ou expedições + 1 a 2 cenas novas; contatos do Mundo liberam profissionais ou receitas                                            | Plano 7, mínimo                   |
| V7  | Crônica mínima do mês (só leitura do histórico)                                                                                                                                                       | Onda F                            |
| V8  | Etapa 2 do acampamento antigo (lógica sai, campo preservado no backup)                                                                                                                                | Onda E                            |
| V9  | Pré-cache que não baixa tudo a cada versão (D3) e o PWA intermitente (D2)                                                                                                                             | Dívida                            |
| V10 | Validação com 3 a 5 pessoas (roteiro E9) e correção dos obstáculos principais                                                                                                                         | E9-02/03                          |
| V11 | Fechamento: notas da versão, backup e recuperação, limitações conhecidas                                                                                                                              | E9-04/05                          |

**Decisão do autor sobre um item de método (não é RPG):** incluir ou não o **Objetivo como conceito próprio**, ligando projetos e rotinas a um domínio, na V1.

- Recomendo incluir uma versão mínima: criar um objetivo, ligar projetos e rotinas, e ver o progresso na Evolução.
- As **trilhas com curadoria** ficam para depois, porque a política editorial é um projeto em si.

**Adiado para depois da V1:**

- Pedreira níveis 2–3 e a cadeia do ferro (Mina, Fundição, Forja, Entreposto);
- talentos;
- comerciantes regionais;
- reformulação de pets;
- posicionamento livre (fora do produto, não só adiado);
- trabalhadores visíveis;
- regiões além dos Ermos;
- Grandes Obras;
- áudio;
- tema claro;
- trilhas por domínio;
- reconhecimento por domínio;
- E05;
- sincronização;
- mobile como prioridade;
- revisão da lore;
- unificação dos ícones de conquistas e itens antigos.

**Dependências:**

- V2 antes das telas novas de V4 e V6, para não criar componentes paralelos.
- V3 antes de V4.
- Os experimentos X1 e X2 antes de produzir arte de V4.
- X4 antes de escrever V6 em série.
- Rebase da `feat/e1-sawmill` no início de V4.
- V9 antes de V10.
- V10 numa versão estável, sem lote em andamento.

### 6.4 Estimativas de esforço [E]

**Premissas explícitas:**

1. Um _lote_ é um PR revisável: 1 a 3 sessões de agente, uma rodada de prévia do autor e a CI.
2. Ritmo observado: os lotes 1 a 7 foram de 15/11 a 25/11, cerca de 1,4 dia de calendário por lote, num período intenso. **Com tempo variável, conte o dobro.**
3. A Onda D (caixas) e a lógica da Onda E levaram cerca de 1 dia cada (12/11).
4. Horas de arte e texto são do autor (gerar, escolher, curar) e não estão nos lotes.
5. Não incluem espera por aprovação.

| Bloco                                          | Lotes     | Horas do autor (arte e texto) | Observação                                                                     |
| ---------------------------------------------- | --------- | ----------------------------- | ------------------------------------------------------------------------------ |
| Higiene (worktrees, #104, D1 diagnóstico, D10) | 1         | –                             |                                                                                |
| Experimentos X1–X4                             | 2–3       | 6–12                          | Experimentos são descartáveis por definição                                    |
| V2 design system                               | 2–3       | –                             | O escopo exato precisa ser fechado com o autor                                 |
| V3 ícones                                      | 1         | 1–2                           |                                                                                |
| V4 + V5 + V8 acampamento                       | 3–4       | 6–12                          | 12 vinhetas, 1 visão geral, 2 a 3 retratos de profissionais                    |
| V6 Mundo                                       | 2–3       | 10–20                         | 3 a 5 acontecimentos, 1 a 2 cenas novas; o texto é o gargalo                   |
| V7 crônica                                     | 1         | 1–2                           |                                                                                |
| Objetivo mínimo (se incluído)                  | 2         | –                             |                                                                                |
| V9 pré-cache e PWA                             | 1–2       | –                             | Causa do D2 ainda não comprovada                                               |
| V10 validação                                  | 1–2       | 5–8 (sessões e síntese)       | Mais 1 a 2 semanas de calendário para marcar as sessões                        |
| V11 fechamento                                 | 1         | 1–2                           |                                                                                |
| **Total**                                      | **17–23** | **30–60**                     | ≈ **5 a 7 semanas** no ritmo observado; **10 a 14 semanas** com tempo variável |

### 6.5 Riscos

| Risco                                                        | Resposta                                                                                                     |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Arte voltar a divergir (os sete estilos)                     | X1 com critério cego; a bíblia de arte vira checklist de aceite; uma ferramenta e uma referência por família |
| O texto virar gargalo e o Mundo parecer vazio                | X4 mede horas por acontecimento; reaproveitar cenas; poucos acontecimentos bons em vez de muitos             |
| Escopo crescer (cadeia do ferro, talentos, pets)             | Lista "adiado" explícita; cada item novo precisa tirar outro da V1                                           |
| Economia V0.2 desequilibrada com 4 construções               | Rodar o simulador S1 com o subconjunto antes de V4                                                           |
| O RPG consumir o tempo do método                             | Validação antes de expandir; o RPG da V1 fica num teto de cerca de 8 lotes                                   |
| Pré-cache crescer com cada pintura                           | V9 antes de V10; arte não essencial carregada sob demanda                                                    |
| Direitos da arte gerada por IA                               | Procedência registrada; só ferramentas com termos comerciais; AUD-020 antes de distribuir                    |
| Validação mostrar que o RPG não motiva ninguém além do autor | Resultado legítimo: a camada Desligada e a Discreta já existem; expandir o método em vez do RPG              |

### 6.6 Critérios objetivos de conclusão da V1

1. Os caminhos diário e de dados sem defeito crítico conhecido: criar, executar, concluir, desfazer, backup e restaurar com dados vazios, existentes e restaurados.
2. Todo material obtido numa caixa tem pelo menos um destino de gasto (nenhum recurso sem uso).
3. Cada construção da V1 tem entrada, saída e função depois de melhorar (critério 6 do plano do autor), com testes de consistência, duplicação, duas abas, produção offline e backup.
4. Pelo menos 3 acontecimentos do Mundo dependem do estado do acampamento ou o alteram, cobertos por E2E e PWA offline.
5. Família de ícones única nas telas do RPG novo; nenhuma arte nova fora da bíblia (checklist assinado na prévia).
6. Nenhuma versão nova baixa o pré-cache inteiro sem mudança de arte. `offline.spec.ts:781` estável em 3 rodadas completas seguidas.
7. 3 a 5 sessões com pessoas do público pretendido. Cada uma consegue, sem ajuda, criar e concluir uma missão e explicar o que ganhou. Os obstáculos principais foram corrigidos ou registrados com impacto.
8. CI obrigatória verde; publicação local reproduzível; notas da versão e limitações conhecidas escritas.
9. Nada no RPG pede uma ação real específica nem pune ausência (revisão de textos e regras).

---

## 7. Validação de viabilidade: experimentos antes da arquitetura

> **Substituída em 29/11 (tarde) pela seção R7.** X1 (vinhetas por IA) e a variante de estágios por edição do X2 repetiam as tentativas T7 e T4 e foram retirados. X3 virou E3, X4 virou E2 e X5 virou E4, agora a prova do 3D de 13/11. A tabela abaixo fica só como registro.

Regras para todos:

- dados sintéticos;
- branch descartável ou pasta fora do app;
- nada na `main`;
- cada um termina com evidência (imagens, medições, horas gastas) e veredito do autor.

Os experimentos são **propostas**: nenhum foi iniciado.

| #      | Pergunta                                                                          | Como                                                                                                                                                                            | Sucesso                                                                                                                                                                              | Fracasso                                                                                                                                          | Esforço [E]               |
| ------ | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| **X1** | Dá para produzir as vinhetas das construções (4 × 3) com consistência por IA?     | A mesma ferramenta, a mesma referência da bíblia e o mesmo pedido-modelo, variando só a construção e o nível. Prancha lado a lado                                               | ≥ 10 de 12 aceitas pelo autor **sem pintura manual**. Mesma câmera e direção de luz pelo checklist. Leitura clara de "nível 1 → 3". ≤ 250 KB em WebP. ≤ 6 h do autor                 | > 2 precisam de retoque manual, ou a deriva de estilo é visível na prancha, ou > 10 h                                                             | 0,5 lote + 4–6 h do autor |
| **X2** | A visão geral com vagas fixas fica bonita sem compor recortes?                    | Uma pintura de acampamento com 4 vagas claras (terrenos marcados). Estado só por marcadores e rótulos HTML. Variante opcional: 3 estágios globais por edição da mesma base      | Legível em 1366, 1920 e 390 px; marcadores com 44 px e teclado; o autor aprova. Na variante, diferença entre estágios imperceptível ao olho, sem exigir comparação estrita de pixels | Precisa de recorte de prédio sobre a pintura para ser entendida, ou a variante deriva visivelmente                                                | 0,5 lote + 2–3 h          |
| **X3** | A família de ícones vetorial (game-icons na moldura rúnica) combina com o app?    | 20 ícones (materiais, construções, recursos) em 24, 48 e 128 px, lado a lado com os medalhões de itens e os ícones atuais                                                       | O autor aceita como família de jogo; contraste AA; zero bytes de imagem; crédito CC BY no app                                                                                        | Parece genérica ou chapada demais ao lado das pinturas; então testar um pacote pintado (por exemplo, o de 4200 ícones) só com a licença conferida | 0,5 lote                  |
| **X4** | Um acontecimento narrativo é divertido e sustentável de produzir?                 | Um acontecimento completo no motor do Mundo, numa prévia isolada: cena reaproveitada, 2 escolhas, consequência no acampamento, linha na crônica. **Cronometrar** escrita e arte | O autor joga em cerca de 3 min e quer o próximo. A produção custa ≤ 3 h com cena reaproveitada. Testes de recibo e idempotência reaproveitam o `worldService`                        | > 1 dia por acontecimento (conteúdo insustentável), ou a escolha parece sem peso                                                                  | 1 lote + 2–3 h            |
| **X5** | (Só se X2 falhar ou o autor quiser B) O isométrico com 3D CC0 cabe na identidade? | 4 prédios KayKit ou Kenney renderizados com câmera e luz fixas (Blender) e postos num quadro de vagas; prancha ao lado das telas atuais                                         | O autor considera coerente com a interface pintada; níveis distinguíveis                                                                                                             | Choque de estilo (provável [H]), ou o autor não quer retomar o Blender                                                                            | 1 lote                    |
| **X0** | (Paralelo, sem código) O RPG motiva alguém além do autor?                         | Nas sessões de validação, mostrar o ciclo atual (caixa, objetivo, acampamento) e perguntar o que a pessoa faria; observar se ela procura o Jogo sem ser levada                  | ≥ 2 de 5 escolhem a camada Completa ou Discreta e explicam o que querem construir                                                                                                    | Todos desligam ou ignoram: o RPG da V1 vira Discreto por padrão e a expansão é congelada                                                          | Dentro da V10             |

**Experimento C:** não proponho. Ele só confirmaria o que as seções 3.4 e 4 já mostram (troca de identidade, engine, conteúdo de level design) e custaria mais que todos os outros juntos.

**Ordem sugerida:** X3 e X1 juntos → X2 → X4. Decidir a arquitetura do Acampamento só depois de X1 e X2. X5 só se necessário.

**Se X1 e X2 falharem, a alternativa continua viável e honesta:** o Acampamento vira um **painel** com a lista de construções, ícone da família, nível, produção e um texto curto. O Mundo continua como está. O RPG fica mecânico e narrativo, sem cenas novas. Isso perde imersão, mas preserva o ciclo, a identidade e a manutenção.

---

## 8. Decisões que são do autor

1. Aceitar ou ajustar a direção: **C fora; B só como mecânica; A híbrido** com o princípio "cada arte vale sozinha".
2. Escopo da V1 (seção 6.3), incluindo:
   - o Objetivo mínimo, sim ou não;
   - quais 4 construções entram.
3. Autorizar os experimentos da seção R7 (E3, E1, E2), que não geram imagens. Decidir se a prova do 3D (E4) fica condicionada à validação (recomendado) ou sai antes. Aceitar ou não a base "RPG de interface com peças fixas" (R6).
4. Destino do PR #104 (fechar ou reaproveitar a skill `lote-lmup`).
5. Autorizar a remoção das 27 worktrees integradas (seção 1.3), guardando antes os ajudantes de prévia, e o patch da `c05`.
6. Quando fazer as sessões com pessoas (V10), que antes estavam adiadas.
7. Se o banner da Home deve passar a mostrar os Ermos, o mundo que o jogo de fato tem (AUD-047).
