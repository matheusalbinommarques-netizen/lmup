# Prova de viabilidade: 3D reutilizável renderizado em 2D (29/11/2026)

Cópia versionada dos scripts e da cena da prova de 29/11/2026. Os binários (Blender portátil, kits, renders completos) ficam fora do repositório, em `D:\Projetos\LMUP-poc\`. Nada aqui faz parte do app nem do build.

## O que tem aqui

| Pasta                         | Conteúdo                                                                                                                |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `blender-4.5.17-windows-x64/` | Blender 4.5.17 LTS portátil, do site oficial (SHA-256 conferido com `downloads/blender.sha256`)                         |
| `downloads/`                  | Os ZIPs baixados (Blender e os dois kits), cada um na sua pasta                                                         |
| `assets/megakit/`             | Quaternius **Medieval Village MegaKit** (versão Standard, 176 modelos, **CC0**), de opengameart.org                     |
| `assets/nature/`              | Quaternius **Stylized Nature MegaKit** (versão Standard, **CC0**), de opengameart.org                                   |
| `tools/`                      | Scripts escritos para a prova (abaixo)                                                                                  |
| `scenes/oficina.json`         | A cena inteira em dados: peças comuns, peças de cada estado, vegetação sorteada com semente fixa, luz, câmeras, estilos |
| `scenes/oficina-mudanca.json` | A mesma cena com uma mudança de detalhe (janela redonda, venezianas, trepadeira), para medir o retrabalho               |
| `out/v2/`                     | Renders finais, pranchas, tempos e logs                                                                                 |
| `blender-user/`, `tmp/`       | Configuração e temporários do Blender (redirecionados para o D:)                                                        |

SHA-256 dos kits: MegaKit `58c3e1b9…87bd`, Nature `298f6732…58c9`. A licença CC0 está em `assets/*/License_Standard.txt`.

## Scripts

- `tools/run-blender.sh <script.py> [args]`: roda o Blender sem interface (`-b --factory-startup`), com configuração e temporários no D:.
- `tools/build_scene.py <cena.json> <estado> <estilo> <saida.png> [camera]`:
  - importa as peças glTF dos kits, uma vez por peça, como instâncias;
  - posiciona tudo pelo JSON e espalha a vegetação com semente fixa;
  - cria o chão (o único objeto que não vem do kit: um plano), o sol, o céu e a câmera;
  - padroniza materiais (tingir e trocar o matiz);
  - aplica o estilo (sombreamento em faixas, contorno por bordas no compositor, correção de cor, névoa, vinheta) e renderiza com EEVEE.
- `tools/render_all.sh [cena.json] [pasta]`: os 2 estados × 4 estilos na câmera principal, mais o celular e a isométrica; registra os tempos em `tempos.txt`.
- `tools/compare.py a.png b.png [limiar]`: conta os pixels diferentes e devolve a caixa onde eles estão.
- `tools/sheet.py`: monta pranchas lado a lado.
- `tools/inspect_models.py`: mede as dimensões e os materiais de cada peça (usado para descobrir a grade de 2 m).

## Reproduzir

Os comandos abaixo são para Git Bash, a partir de `D:\Projetos\LMUP-poc`:

```bash
tools/render_all.sh "D:/Projetos/LMUP-poc/scenes/oficina.json" "D:/Projetos/LMUP-poc/out/v2"
tools/run-blender.sh tools/build_scene.py "D:/Projetos/LMUP-poc/scenes/oficina.json" pronta crepusculo "D:/Projetos/LMUP-poc/out/v2/pronta-crepusculo-main.png"
python tools/compare.py out/v2/obra-sombrio-main.png out/v2/pronta-sombrio-main.png 0
```

## Resultados medidos

- **Reprodutibilidade:** duas execuções separadas da mesma configuração deram 0 pixels diferentes em 1.440.000.
- **Tempo de render:** 12 imagens em 2 min 8 s (8 a 14 s cada; EEVEE com a Radeon RX 580). O primeiro contorno, com Freestyle, levava cerca de 150 s por imagem e foi abandonado.
- **Estados:** de obra para pronta, 18,4% dos pixels mudam, todos dentro da caixa (496, 11)–(1141, 684), que cobre a construção e a sua sombra; fora dela, nada muda.
- **Mudança de detalhe:** 3 linhas no JSON e 11 s de render. As venezianas encaixaram na primeira tentativa; mudou 1,19% dos pixels, só na área da janela.
- **Peso:** o PNG de 1600 × 900 tem 2,1 MB; em WebP q82, 105 KB, e na largura de 800 px, 36 KB.
- **Disco:** cerca de 1,8 GB no D: (Blender 905 MB, kits 228 MB, ZIPs 575 MB, saídas 54 MB). Nada novo no C:.

## Montar do zero em outra máquina

1. Baixe o Blender 4.5 LTS portátil em <https://download.blender.org/release/Blender4.5/>, confira o `.sha256` e extraia para `<raiz>/blender-4.5.17-windows-x64/`.
2. Baixe os kits CC0 em <https://opengameart.org/content/medieval-village-megakit> e <https://opengameart.org/content/stylized-nature-megakit> e extraia para `<raiz>/assets/megakit/` e `<raiz>/assets/nature/`.
3. Copie esta pasta para `<raiz>/tools/` e os `.json` para `<raiz>/scenes/`. Ajuste `ROOT` em `run-blender.sh` e `render_all.sh` e os caminhos `kits` nos `.json`, se a raiz não for `D:/Projetos/LMUP-poc`.
4. Rode `tools/render_all.sh`.

Avaliação visual: `docs/poc-3d-2d/avaliacao.html`, servida por HTTP; aberta como arquivo, as imagens relativas não carregam na visualização do app.

## Segunda prova: escala (29/11, noite)

Cópia versionada dos scripts, cenas e construções da segunda prova. Resultados em [`docs/poc-3d-2d/escala/`](../../docs/poc-3d-2d/escala/README.md); arquitetura candidata em [`docs/ARQUITETURA-ACAMPAMENTO-CAMADAS.md`](../../docs/ARQUITETURA-ACAMPAMENTO-CAMADAS.md).

| Pasta            | Conteúdo                                                                                                                                                                                                                                              |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ambiente/`      | Rodada de ambiente: `build_env.py` (relevo, terreno, vegetação, céu, névoa) e `render_env.sh`; a cena fica em `cenas/ambiente.json`                                                                                                                   |
| `camp/`          | Acampamento: `lib_env.py` (ambiente em funções), `lib_proc.py` (peças geradas por código), `lib_char.py` (caseiro e poses), `build_camp.py` (cena e passes), `compose.py` (camadas, composição e comparação), `pipeline.py` (um comando) e auxiliares |
| `cenas/`         | `camp.json` (vagas, caminhos, vegetação, câmeras, variantes ermos e noite), `camp-incremento.json` (horta e serraria v2), `camp-ambiente2.json` (mudança de ambiente), poses do caseiro                                                               |
| `cenas/prefabs/` | Uma construção por arquivo, níveis obra, n1 e n2: serraria, caça, pedreira, armazém; `caseiro.json` (poses como níveis); `horta.json` e `serraria-v2.json` só para o teste de incremento                                                              |

Para reproduzir, monte a raiz `D:\Projetos\LMUP-poc` como na primeira prova e acrescente:

- `tools/camp/` = `camp/` daqui, `tools/build_env.py` e `tools/render_env.sh` = `ambiente/`, e `scenes/` = `cenas/`;
- os quatro pacotes novos listados no [inventário](../../docs/poc-3d-2d/escala/inventario.json), cada um extraído em `assets/props`, `assets/anim`, `assets/characters` e `assets/outfits`;
- as texturas do Fantasy Props (`Textures/*.png`) e das roupas (`Modular Parts/*.png`) copiadas para junto dos `.gltf`, que as referenciam pela mesma pasta.

Depois, rode `bash tools/camp/final.sh`: cerca de 46 min na Radeon RX 580, regenera tudo e grava em `out/v4/`. Só o lote de camadas e comparações: `python tools/camp/pipeline.py "D:/Projetos/LMUP-poc/scenes/camp.json" "D:/Projetos/LMUP-poc/out/v4/lote"`.

Os caminhos absolutos (`D:/Projetos/LMUP-poc`) ficam nos `.json` e em `ROOT`; ajuste-os se a raiz mudar.
