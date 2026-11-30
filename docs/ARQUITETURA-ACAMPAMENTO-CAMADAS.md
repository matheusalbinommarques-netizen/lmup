# Acampamento por camadas compostas: arquitetura candidata

**Situação:** candidata, não aprovada para implementação definitiva.

**Origem:** segunda prova 3D→2D de 29/11/2026. Resultados em [`poc-3d-2d/escala/`](poc-3d-2d/escala/README.md), contexto no [estudo do RPG](ESTUDO-RPG-V1-20261129.md).

**Decisões que ficam com o autor:**

- estilo (Ermos ou Noite como base; o estilo não está definido);
- número de câmeras e variantes;
- se e quando entra no app.

## Ideia

O Acampamento é uma cena 3D montada por script no Blender, mas **o app nunca renderiza 3D**. Ele recebe imagens prontas e as empilha:

- um **fundo** por câmera e variante (terreno, vegetação, céu, vagas vazias);
- para cada **construção × nível** (e cada pose de personagem), **três camadas recortadas**:

| Camada | Mistura                                  | O que carrega                                                                  |
| ------ | ---------------------------------------- | ------------------------------------------------------------------------------ |
| sombra | multiplicar (`mix-blend-mode: multiply`) | sombra projetada, oclusão e luz indireta que a construção tira do chão         |
| luz    | somar (`plus-lighter`)                   | luz que a construção acrescenta ao entorno (janelas, fogueira, tochas, brilho) |
| sprite | sobrepor (normal)                        | a construção em si, com alfa recortado pelo ambiente à frente (capim, pedras)  |

A composição de qualquer combinação é `fundo × produto(sombras) + soma(luzes)`, seguida dos sprites do fundo para a frente, numa ordem fixa por câmera.

Trocar o nível de uma construção troca três imagens. Nenhum render acontece em tempo de execução.

## Por que esta e não outra

| Opção                              | Custo com 4 vagas × 4 estados                                                                                                                 | Situação                             |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Render integral de cada combinação | 256 combinações × cerca de 42 s ≈ 3,0 h por câmera e variante. Cada vaga a mais multiplica por 4, e cada ajuste de arte obriga a refazer tudo | inviável como base                   |
| Integral sob demanda com cache     | precisa de um Blender rodando em algum lugar                                                                                                  | incompatível com app local e offline |
| **Camadas por construção e nível** | 1 fundo + (vagas × níveis × 3 passes): 3,5 a 4,9 min e 236 a 500 KB em WebP por câmera e variante, cobrindo as 256 combinações                | **testada; escala linearmente**      |

## Pipeline de build (fora do app)

1. **Fonte em dados:**
   - ambiente, vagas, caminhos e câmeras em `camp.json`;
   - uma construção por arquivo em `prefabs/<id>.json`, com níveis;
   - personagens com poses como "níveis".

   Os assets CC0 ficam fora do repositório, com inventário e hash.

2. **Render:** o Blender monta o ambiente uma vez por câmera e variante. Para cada vaga e nível, gera na mesma sessão:
   - o render com só aquela construção;
   - o render com a construção invisível à câmera;
   - a máscara de cobertura.
3. **Extração** (`compose.py`):
   - fora da cobertura, sombra e luz saem do render integral dividido pelo fundo;
   - sob as bordas semitransparentes, do passe com a construção invisível;
   - a cor do sprite sai de `(integral − (1 − alfa) × chão estimado) / alfa`.
4. **Entrega:** cada camada é recortada na sua caixa e gravada em WebP. O `manifest.json` registra, por camada, a caixa, o arquivo, os bytes e o hash, além da distância da vaga à câmera (ordem de pintura). O cache deve usar hash dos pixels, porque o PNG do Blender grava data e tempo de render nos metadados.
5. **Verificação automática:** compor algumas combinações e comparar com o render integral (porcentagem acima de 8/255, erro médio, p99).

Tudo isso roda com um comando (`tools/scene-poc/camp/pipeline.py`).

## No app (tempo de execução)

- Lê o `manifest.json` da câmera ativa: desktop ou celular, escolhida pela largura.
- Monta uma pilha de `<img>` posicionadas em porcentagem dentro de um contêiner com `isolation: isolate`. Um canvas com `multiply`, `lighter` e `source-over` dá o mesmo resultado: medido a no máximo 3/255 do composto de referência.
- O estado vem dos dados do jogo: por exemplo, `profile.campBuildings.sawmill.level` vira `serraria-n1`.
- Peso típico de uma combinação: fundo WebP de 27 a 147 KB, mais 10 a 60 KB por construção visível.
- Texto alternativo por estado ("Serraria, nível 1"), porque a imagem carrega informação de jogo.

## Restrições que a arquitetura impõe

- **Vagas fixas, reservadas desde o início.** O terreno sob as vagas (chão batido, vegetação limpa) faz parte do fundo. Acrescentar uma vaga que mexa no terreno muda o fundo e obriga a refazer tudo.
- **Câmeras fixas.** Cada câmera é um conjunto completo; não há zoom nem giro livres.
- **Variantes contadas.** Cada variante (dia e noite, estação) é outro conjunto completo.
- **Ordem de pintura fixa por câmera.** Construções não podem se interpenetrar na tela de forma que a ordem dependa do nível.

## Desvios conhecidos

Medidos em 20 combinações. O composto difere do integral em 0,20% a 2,96% dos pixels acima de 8/255, com erro médio de no máximo 0,91/255.

| Desvio                             | Causa                                                                                                                                | Onde aparece                          | Tamanho                                                   | Mitigação possível                                                                                               |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Sombra cruzada**                 | O sprite de cada construção é renderizado sem as vizinhas, então a sombra de uma sobre a outra se perde                              | Pedreira, recebendo sombra de vizinha | A maior mancha do mapa de desvio; perceptível com zoom    | Espaçar as vagas na direção da luz; ou renderizar juntos os pares de vagas que se sombreiam (custo linear)       |
| **Luz indireta e reflexo de tela** | O EEVEE calcula GI e reflexos em espaço de tela, que mudam com o que está na imagem                                                  | Telhados e toras da serraria          | p99 de 1 a 20/255                                         | Aceitar; ou desligar raytracing e GI de tela (perde qualidade); ou renderizar no Cycles (mais lento, não medido) |
| **Geometria subpixel**             | Máscara (32 amostras) e integral (64) cobrem diferente linhas mais finas que um pixel                                                | Cordas, estacas, varas                | Até 216/255 em poucas centenas de pixels (cerca de 0,03%) | Máscara com as mesmas amostras do integral; evitar linhas mais finas que 1 px na câmera                          |
| **Luz somada de várias fontes**    | Luzes se somam e sombras se multiplicam: correto para fontes independentes, aproximado quando uma construção bloqueia a luz de outra | Noite, construções próximas           | Incluído nos números acima                                | Mesmo tratamento da sombra cruzada                                                                               |
| **Compressão**                     | WebP q85, sobretudo no fundo (capim)                                                                                                 | Imagem inteira, de leve               | Erro médio de cerca de 3/255 contra o PNG no Ermos        | Subir a qualidade do fundo (só o fundo pesa); as camadas pequenas já vão bem                                     |

Um caso **corrigido** na prova, registrado para não voltar: tirar a sombra só do passe com a construção invisível deixa a sombra clara demais. Objeto invisível à câmera continua projetando sombra, mas deixa de ocluir a luz indireta de tela. Numa vaga isolada, o erro caiu de 1,25% para 0,09% dos pixels quando a sombra passou a vir do render integral fora da cobertura.

## O que ainda não foi testado

- Integração real no SvelteKit: carregamento, pré-cache do PWA, offline, atualização do manifesto.
- Tamanhos intermediários de tela (tablet) e escala de texto alta sobre a imagem.
- Transição entre níveis (animação de construção); a prova usa troca direta.
- Convivência estética com as cenas pintadas do Acampamento atual.
- Validação com pessoas.

O próximo passo proposto, uma fatia vertical jogável e isolada, existe para responder a esses pontos com uma construção só, a serraria.
