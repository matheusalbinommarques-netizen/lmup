# Diagnóstico consolidado: Economia 2.0 e construções do Acampamento (02/12/2026)

Leitura somente. Nada implementado e nenhum estudo refeito; este documento junta o que já existe e aponta o que falta decidir.

**Fontes:**
- o plano do autor `LMUP_Plano_Consolidado_Economia_Progressao_2_0_2026-11-07.md`, fora do repositório;
- `docs/ECONOMIA-2-0-FASE-0.md` (contrato técnico);
- `docs/ECONOMIA-2-0-SIMULACAO.md` (V0.2, aprovada em 12/11);
- `docs/PLANO-EXECUCAO-20261111.md` (ondas);
- `docs/ESTUDO-RPG-V1-20261129.md` (proposta de V1);
- `docs/ESTADO.md`;
- o código da `main` (`b78b265`) e da branch `feat/fatia-serraria` (PR #130).

Rótulos usados: **[impl]** está no código; **[plan]** está planejado; **[aprov]** foi aprovado pelo autor; **[hip]** é hipótese.

## 1. Resumo

1. A economia já tem **fundação sólida**: razão único com recibos, caixas de suprimentos, materiais com débito, estornos e teste de estresse. O primeiro circuito (Serraria) funciona na fatia.
2. O problema agora é de **game design, não de código**: quatro recursos não têm destino suficiente (minério, comida, XP depois dos marcos e ouro no longo prazo), e a V1 proposta acaba em cerca de 3 semanas para o perfil de referência.
3. Há **três sistemas antigos** que mexem na economia e ficaram fora da simulação V0.2: a loja com multiplicadores, a árvore do Jardim com bônus de XP e ouro, e os companheiros com bônus e consumo de comida. Juntos aceleram o ritmo em até cerca de 59% no XP (e nas caixas) e 38% no ouro.
4. **O nível 3 de todas as construções exige ferro**, um recurso que não existe no código e cuja cadeia (Mina → Fundição) o estudo do RPG adiou. Na prática, a V1 para no nível 2.
5. O **Mundo não tem nenhuma ligação econômica** hoje, e o Herói só usa o nível para liberar companheiros.

## 2. Recursos: fontes, consumos e situação

| Recurso | Fontes [impl] | Consumos [impl] | Consumos [plan] | Situação |
| --- | --- | --- | --- | --- |
| **XP** | Missões, revisões e projetos (Microação 10 · Leve 50 · Moderada 100 · Exigente 150 · Intensa 250), × bônus | Não é gasto. Sobe o nível do Herói (até 30), os estágios da árvore (4) e gera caixas (a cada 400 XP, até 5 por dia) | Talentos por nível; trilhas por domínio (não gastáveis) | Depois do nível 30 e do estágio 4, só gera caixas |
| **Ouro** | Missões: `floor(XP-base × 0,5)` × amuleto × companheiro; bônus de projeto; marcos da árvore (200, 500 e 1.000, uma vez cada) | Loja: 17 itens, **45.700 no total**; residência: 50; construções [fatia]: Serraria 150 e 900, Campo de caça 350 e 1.100 (só lógica) | V0.2: 8 construções × 3 níveis = **57.300**; comerciantes regionais, forja, serviços | Gargalo do começo; sem destino depois de alguns meses (risco que o próprio plano aponta) |
| **Comida** | Missões (1 a 4 por missão, mais conforme o XP) × companheiro Lich; Campo de caça 4 e 6 por dia [fatia, só lógica] | Evolução dos companheiros: até 300 por companheiro (4 companheiros = **1.200 no total**) | Reformulação dos companheiros (plano 6.3): bônus sem fome, o que **tira o único consumo** | **Sem utilidade** depois que os companheiros chegam ao máximo; o Campo de caça produz para lugar nenhum |
| **Madeira** | Caixas (8 por caixa base); Serraria 10 e 15 por dia [fatia] | Serraria nível 2: 40; Campo de caça: 12 e 50 [lógica] | Todas as construções da V0.2, forja, Grandes Obras | Equilibrada no circuito curto; acima de 60 por material a produção para |
| **Pedra** | Caixas (6) | Serraria nível 2: 20; Campo de caça nível 2: 25 | Pedreira (7 por dia) e as demais construções | Só chega por caixas até existir a Pedreira (600 ouro + 25 madeira) |
| **Minério** | Caixas (4) | **Nenhum** | Mina (4 por dia), Fundição (2 minério + 1 madeira → 1 ferro) | **Sem utilidade**: a caixa oferece um material que não serve para nada hoje |
| **Ferro** | **Não existe** (`MATERIALS` = madeira, pedra e minério) | — | Nível 3 de todas as construções (10 a 20); Forja | Bloqueia o nível 3; o acampamento antigo (`profile.camp`) tinha um "ferro" produzido direto pela mina, que conflita no nome |

Estoque: teto fixo de **60 por material** sem Armazém (constante da onda E). O Armazém [plan] amplia para 160, 320 e 600.

## 3. Custos, produção, armazenamento e melhorias

- **Implementado** (onda E, PR #130 atrás da flag):
  - Serraria (150 ouro → 10 por dia; 900 ouro + 40 madeira + 20 pedra → 15 por dia);
  - Campo de caça (350 ouro + 12 madeira → 4 comida por dia; 1.100 ouro + 50 madeira + 25 pedra → 6).
  - O nível 3 fica fechado com a mensagem "pede ferro".
  - A produção é offline, em unidades inteiras, até o teto; relógio para trás não gera produção; coletar e melhorar passam por recibos.
- **Aprovado (V0.2), não implementado:**
  - Pedreira, Armazém, Mina, Entreposto, Fundição e Forja, cada uma com 3 níveis e produção ×1, ×1,5 e ×2;
  - preços crescentes de 150 (Serraria nível 1) a 6.000 (Forja nível 3);
  - linha do tempo de referência: todas no nível 1 no dia 24, tudo no máximo no dia 162.
- **Sem definição** [plan sem regra]:
  - o que o **Entreposto** e a **Forja** fazem por nível (preços, receitas, encomendas);
  - como o **Armazém** muda o teto além dos números;
  - como funcionam os **anexos** e as **Grandes Obras**.

## 4. Progressão e desbloqueios

| Eixo | Como avança | O que libera | Situação |
| --- | --- | --- | --- |
| Nível do Herói (1–30) | XP total | Companheiros por nível mínimo | [impl]. Os talentos do plano 7 não existem; depois do 30, nada |
| Árvore do Jardim (4 estágios) | XP total (0, 2.500, 7.500 e 12.000) | Bônus de XP (×1,00 → ×1,20) e ouro único (200, 500, 1.000) | [impl]. Fica fora do plano 2.0 e da simulação |
| Caixas | 400 XP com bônus, até 5 por dia (100/75/50/50/50%) | Madeira, pedra ou minério à escolha | [impl], [aprov] |
| Construções | Ouro + materiais; o Campo de caça pede a Serraria | Produção | [impl] para 2; [aprov] para 8 |
| Objetivo de investimento | Escolha do usuário | Mostra a distância | [impl] só para loja, companheiro e residência, e **só ouro e comida**; não aponta para construções nem materiais (V5 do estudo, pendente) |
| Conquistas e trilhas | Recibos | Títulos e exibição (não gastáveis) | Conquistas [impl] sem efeito econômico; trilhas [plan] |
| Mundo (Oásis) | Escolhas na investigação | Diário e estado do mundo | [impl] **sem ligação econômica**; contatos que liberam profissionais ou receitas são [plan] (V6) |

## 5. Integração entre os sistemas, hoje

```
Missões ──► XP ──► nível do Herói ──► libera companheiros
   │         ├──► estágio da árvore ──► ×XP e ouro único
   │         └──► caixas ──► madeira / pedra / minério
   ├──► ouro ──► loja (×XP, ×ouro) · residência · construções
   └──► comida ──► evolução dos companheiros (×XP, ×ouro, ×comida)
Acampamento (fatia) ◄── ouro + madeira + pedra; produz madeira (e comida, só na lógica)
Mundo ──► nada na economia
```

- O **Acampamento novo** e a **árvore do Jardim** são duas progressões do mesmo lugar que não se conhecem.
- **Herói e Acampamento** só se cruzam pelo ouro.

## 6. Mecânicas implementadas × planejadas

| Mecânica | Estado |
| --- | --- |
| Razão único com recibos, estorno e débito (ouro, comida, materiais) | [impl] (onda B e D) |
| Caixas de suprimentos com teto e escolha | [impl] (onda D) |
| "Por que ganhei isso?" e objetivo visível | [impl] parcial (sem construções e sem materiais) |
| Serraria e Campo de caça, produção offline | [impl] na lógica; Serraria jogável na fatia (#130, flag desligada) |
| Caseiro indica profissional | [impl] só como texto; não há contratação |
| Pedreira, Armazém, Mina, Fundição, Forja, Entreposto | [aprov] números; [plan] regras |
| Projetos com marcos especiais (Fase 4) | [plan]; existe só o bônus de ~10% na conclusão |
| Domínios, trilhas e Roda (Fase 5) | Roda [impl]; trilhas [plan] |
| Talentos, comerciantes regionais, companheiros reformulados, trabalhadores regionais, Grandes Obras, anexos, encomendas | [plan] (Fases 6–8) |
| Crônica do mês (onda F) | [plan] |
| Etapa 2 do acampamento antigo (`profile.camp` sem lógica) | [plan], não feita |

## 7. Contradições entre decisões anteriores

1. **Nível 3 × cadeia do ferro.** A V0.2 [aprov] põe ferro no nível 3 de todas as construções. O estudo do RPG propõe a V1 com "4 construções × 3 níveis", mas adia Mina, Fundição e Forja. Com essas duas decisões juntas, o nível 3 é inalcançável na V1.
2. **Trabalhador.** O plano (6.1) diz que a produção só começa depois de designar um trabalhador; o implementado começa ao construir, e o profissional é só texto. Não é grave, mas é uma regra fechada contrariada.
3. **Loja.** O plano (7) e o D07 "pausam" a loja, para virar comerciantes regionais e forja. Mesmo assim, ela é o maior sumidouro ativo de ouro (45.700) e dá multiplicadores que a simulação V0.2 ignorou.
4. **Árvore do Jardim.** Dá bônus permanente de XP (+20%) e 1.700 de ouro. Isso não está no plano 2.0, que pede bônus limitados e escolhas ("poucos benefícios ativos ao mesmo tempo"), nem na simulação.
5. **Comida e companheiros.** O plano 6.3 reformula os companheiros sem fome, o que tira o único consumo de comida. Ao mesmo tempo, a V1 inclui o Campo de caça, que **produz** comida. As duas decisões puxam em sentidos opostos.
6. **Objetivo visível.** A Fase 1 prometia apontar para construções e mostrar materiais, com materiais iniciais entregues pelo caseiro. O implementado não cobre construções nem materiais.
7. **Caixas e bônus.** O plano diz que a caixa conta "XP efetivo com bônus de equipamentos e companheiros". O código também soma o bônus da árvore, que o plano não citou.
8. **Ritmo.** A referência do autor é "investimento relevante a cada 2 a 3 dias ativos". A V0.2 aprovada tem intervalos de 6 a 17 dias nos meses 2 a 5, e de 25 a 38 dias para perfis leves. O plano já pedia metas menores entre as construções; elas não existem.
9. **Duas identidades visuais.** O Acampamento pintado e a área Obras em camadas convivem. Já está registrado como transitório (decisão de 30/11), mas a economia nova vive só na área Obras.
10. **Nome "ferro".** O `profile.camp` antigo tem "ferro" produzido direto pela mina. O plano novo chama de ferro o produto refinado da Fundição e pede migração explícita, que ainda não existe.

## 8. Dependências

- **Ferro** ← Fundição (16 minério no nível 1) ← minério (caixas ou Mina) ← Mina (1.050 ouro + 45 madeira + 30 pedra). Não há impasse de partida, porque a Mina não pede ferro, mas a cadeia é longa: cerca de 3 construções antes do primeiro ferro.
- **Níveis 3** (e o Entreposto nível 2) dependem do **Armazém**: esses custos passam do teto de 60 (Serraria nível 3: 120 madeira; Campo de caça nível 3: 130; Entreposto nível 2: 120). Os níveis 1 e 2 da V1 cabem no teto (o maior é a Pedreira nível 2, com 60 madeira), e o Armazém nível 2 (90 madeira) já conta com o teto de 160 do próprio nível 1.
- A **Forja** pede ferro já no **nível 1** (12), não só no 3.
- **Pedra** antes da Pedreira só vem das caixas. A Serraria nível 2 já pede 20.
- **Campo de caça** depende da Serraria (requisito explícito).
- **Entreposto e Forja** dependem de regras ainda não escritas.

## 9. Desequilíbrios (medidos sobre os números aprovados e o código)

- **A V1 acaba cedo.** As 4 construções da V1, só até o nível 2, custam **7.200 de ouro**. No perfil de referência (cerca de 354 de ouro por dia, sem bônus), isso dá cerca de 20 dias de ouro. Depois, o único destino é a loja que o plano manda pausar.
- **Bônus empilhados, fora da simulação:**
  - XP: árvore ×1,20 × companheiro ×1,15 × espada ×1,15, cerca de **×1,59**, e as caixas seguem o XP;
  - ouro: amuleto ×1,20 × companheiro ×1,15, cerca de **×1,38**;
  - mais 1.700 de ouro da árvore.

  O ritmo real fica mais rápido que a V0.2. O plano já marcava como aberta a fórmula com teto de bônus.
- **Teto de 60 sem Armazém:** a Serraria enche em 6 dias no nível 1 e em 4 no nível 2. Quem fica fora mais tempo perde produção. Não é punição, mas também não dá retorno.
- **Perfis leves** (1 a 5 missões por dia) esperam de 25 a 38 dias entre construções a partir do 2º mês (simulação).

## 10. Recursos e construções sem utilidade (hoje ou na V1 proposta)

- **Minério:** oferecido nas caixas, sem nenhum uso até a Mina e a Fundição.
- **Comida:** depois de 1.200 investidos nos companheiros, não tem uso. O Campo de caça vira uma construção sem saída, o que contraria o critério 6 do plano ("cada construção tem entrada, saída e função").
- **XP depois do nível 30 e do estágio 4:** só gera caixas.
- **Ouro no longo prazo:** depois das construções e da loja, nada. É o risco que o próprio plano registra em 6.4.
- **Ferro:** pedido, mas inexistente.
- **Armazém, Entreposto e Forja:** sem utilidade definida por nível (o S1 já pedia isso antes da Fase 6).

## 11. Decisões de game design antes de continuar

Em ordem de urgência, com recomendação.

| # | Decisão | Opções | Recomendação |
| --- | --- | --- | --- |
| G1 | **Escopo econômico da V1** | (a) 4 construções × 2 níveis, sem ferro; (b) incluir Mina e Fundição para liberar o nível 3; (c) trocar o requisito do nível 3 na V1 | (a), com o nível 3 explicitamente fora da V1 e anunciado como "pede ferro"; reabrir na Fase 6 |
| G2 | **Papel da comida** | (a) novos consumos (expedições ou acontecimentos do Mundo, receitas, encomendas); (b) a comida sai das missões e só os companheiros a usam; (c) Campo de caça fora da V1 | Decidir junto com G3. Se os companheiros perderem a fome, sem consumo novo, (c) |
| G3 | **Companheiros** | (a) manter a evolução por comida; (b) reformular agora (bônus ao acompanhar ou designados a construções), preservando o investido | Adiar (b) para a Fase 7, mas decidir já se a comida terá outro consumo |
| G4 | **Loja atual** | (a) manter; (b) congelar compras novas e manter os itens; (c) converter em comerciante regional | (b) ou revisar preços e efeitos. **Em qualquer caso, incluir na simulação** |
| G5 | **Árvore do Jardim** | (a) manter bônus e ouro; (b) tornar cosmética ou marco (sem ×XP) para novos estágios; (c) integrá-la ao Acampamento como construção | (b) ou (c). Decidir se o bônus dela conta para as caixas |
| G6 | **Teto de bônus** | Fórmula aditiva com teto (por exemplo, no máximo +30% somando tudo) ou multiplicativa sem teto (atual) | Teto aditivo, com simulação antes |
| G7 | **Herói** | (a) os níveis só liberam companheiros (atual); (b) marcos e talentos (plano 7); (c) o que acontece depois do 30 | Definir 2 a 3 marcos úteis por faixa de nível antes de criar talentos |
| G8 | **Minério nas caixas** | (a) manter; (b) esconder até existir uma construção que o use | (b): não oferecer o que não serve |
| G9 | **Trabalhador** | (a) produção ao construir (atual); (b) contratar o profissional indicado (plano) | (a) para a V1, registrando a mudança da regra do plano |
| G10 | **Armazém e teto** | Teto de 60 por material (atual) ou por construção; aviso de "estoque cheio" | Manter 60, com o Armazém na V1; mostrar "parada: estoque cheio" no painel |
| G11 | **Mundo × economia** | O Mundo libera profissionais e receitas por escolhas (V6), sem pagar ouro repetível | Uma ligação na V1: um contato do Mundo libera a Pedreira ou o Armazém |
| G12 | **Sumidouros dos meses 2 a 6** | Encomendas, Grandes Obras, forja, anexos: quais e quando | Escolher **um** para depois da V1 (a primeira Grande Obra, perto do dia 24, como o plano já prevê) |
| G13 | **Objetivo de investimento** | Estender a construções e materiais (V5) | Sim, junto com a próxima construção |
| G14 | **Acampamento antigo** | Concluir a etapa 2 (a lógica sai, o campo fica no backup) e resolver o nome "ferro" | Fazer antes da Fundição, num lote próprio |
| G15 | **Ritmo-alvo** | Aceitar os intervalos da V0.2 ou recalibrar com a distribuição real de esforço | Rodar a simulação de novo **com** loja, árvore e companheiros (G4 a G6) e, se o autor quiser, com dados agregados do próprio uso |

**Sugestão de ordem:**
- G1, G2 e G3 primeiro, porque decidem as próximas construções (Campo de caça e Pedreira).
- Depois G4, G5 e G6, que mudam o ritmo e pedem uma nova simulação.
- Por fim G13 e G11, que ligam a V1 ao Hoje e ao Mundo.
