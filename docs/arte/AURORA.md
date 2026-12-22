# Aurora · direção visual do Level Me Up

Prévia local de 21/12/2026 sobre o lote de auditoria `bddaaba`. Aurora é o nome de trabalho desta proposta. O produto continua sendo Level Me Up. A [Bíblia de arte](BIBLIA-DE-ARTE.md) e a [marca](MARCA.md) orientam esta versão. A aprovação visual e a revisão para distribuição externa continuam com o autor.

## Um dia em Védria

O panorama abre o dia com uma ação principal. A luz da cidade muda às 6h e às 18h pelo relógio local do dispositivo. O nome da tarefa, a estimativa e o botão continuam em texto sobre um degradê. Se a pintura falhar, o fundo mantém a leitura. Em Foco, a paisagem sai de cena. Os exemplos do primeiro dia abrem um rascunho editável e somem depois que já há missões. A pessoa pode ignorar a configuração inicial.

Nos planos preenchidos, a cor do marcador, o contorno e a posição indicam a próxima ação. O tempo disponível ganha um atalho, os dias vazios aceitam uma missão diretamente e os filtros de Missões ficam perto da lista. Em Projetos, os exemplos de viagem, portfólio e reforma podem ser adaptados antes de salvar. Objetivos começa pelo nome e permite completar os detalhes depois.

Na ficha do Herói, cada espaço vazio mostra o tipo de equipamento com um desenho próprio. Um item equipado conserva sua arte. No mapa, em larguras pequenas, o nome do local sai da pintura e ganha uma linha abaixo dela para não cobrir outros pontos de interação.

## Sistema visual

| Papel          | Cor de referência | Uso                            |
| -------------- | ----------------- | ------------------------------ |
| Fundo          | `#091419`         | Área de trabalho               |
| Superfície     | `#10232A`         | Plano, painéis e diálogos      |
| Texto          | `#F6F2E9`         | Leitura sobre fundos escuros   |
| Texto auxiliar | `#ADC2C5`         | Duração, data e contexto       |
| Âmbar          | `#F3C67B`         | Ação principal e destino ativo |
| Jade           | `#7ADAC0`         | Progresso e confirmações       |
| Foco           | `#9CF5E1`         | Teclado e campos ativos        |
| Alerta         | `#FFB4A9`         | Erros e ações de risco         |

Os valores ficam em [visual.css](../../src/lib/journey/visual.css). Os botões principais combinam tons de âmbar com tinta escura. O monograma existente acompanha o nome escrito com a fonte local, preservando os ícones da instalação. Cormorant Garamond aparece nos títulos. DM Sans aparece em controles, instruções, valores e listas. Os números de horários usam algarismos de largura uniforme. Elementos de navegação podem mudar de linha quando o texto aumenta. A preferência de movimento reduzido desliga as transições.

## Origem dos materiais

| Material                                                          | Procedência                                                                                                         | Entrega                                                                           |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| [Mesa do cartógrafo](../../static/art/ui/mesa-do-cartografo.webp) | Geração original com OpenAI image_gen em 21/12/2026                                                                 | WebP de 1152 × 768, 122.640 bytes                                                 |
| [Védria ao luar](../../static/art/ui/vedria-luar.webp)            | Edição com OpenAI image_gen em 21/12/2026 do [panorama do próprio projeto](../../static/art/ui/vedria-banner.webp)  | WebP de 1800 px de largura, 228.638 bytes                                         |
| Seis desenhos de equipamento                                      | SVG desenhado em código para o [componente de equipamentos](../../src/lib/journey/HeroSlots.svelte)                 | Elmo, armadura, anel, amuleto, arma e mochila                                     |
| DM Sans                                                           | [Fontsource](https://fontsource.org/fonts/dm-sans), pacote `@fontsource-variable/dm-sans` 5.3.1, subconjunto latino | WOFF2 de 36.932 bytes e [licença SIL OFL 1.1](../../static/fonts/dm-sans/OFL.txt) |
| Cormorant Garamond, monograma, pinturas e ícones anteriores       | Acervo local do projeto                                                                                             | Originais preservados                                                             |

Os [pedidos completos das pinturas](aurora-prompts.json) registram a ferramenta e a referência usada. A conversão de entrega para WebP foi feita com ImageMagick. A licença para distribuição externa das pinturas permanece pendente de verificação pelo autor, inclusive a da obra de origem. As duas pinturas e a fonte somam 388.210 bytes de arquivos locais. A lista de [pré-cache](../../scripts/local-precache.mjs) inclui as pinturas e já cobre as fontes WOFF2. A interface dispensa serviços externos de fontes e geração.

## Referências e decisões

- A [revisão da interface do Linear](https://linear.app/now/how-we-redesigned-the-linear-ui) orientou o alinhamento de ícones, os grupos laterais e a separação entre navegação e conteúdo. A [organização de tarefas do Things](https://culturedcode.com/things/features/) inspirou os formulários com informações progressivas.
- O [Carbon Design System sobre estados vazios](https://carbondesignsystem.com/patterns/empty-states-pattern/) orientou a oferta de um primeiro passo real nas telas sem registros.
- A [diretriz de contraste da Xbox](https://learn.microsoft.com/en-us/xbox/accessibility/xbox-accessibility-guidelines/102) orientou o texto sobre as pinturas. As orientações da W3C para [contraste](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), [alvos de interação](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) e [foco visível sem obstruções](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html) guiaram a revisão de cores, toque e teclado. Os testes automáticos cobrem uma parte da experiência e não certificam conformidade integral.

## Percurso de revisão

1. Abra a prévia com uma jornada vazia. Escolha **Estudar uma ideia**, confira os passos, cancele e abra **Nova missão**. O campo deve estar em branco.
2. Na captura rápida escreva **Ler vinte páginas 25min**. Confirme a duração e salve. Compare Hoje e Semana. Em um dia vazio, escolha **Adicionar**.
3. Abra **Projetos**, escolha **Montar um portfólio** e adapte as etapas antes de salvar. Confira o resumo em **Evolução**.
4. Em **Jornada**, verifique os espaços de equipamento do Herói e selecione outro ponto em **Mundo**. Amplie o texto e repita a navegação pelo teclado.
