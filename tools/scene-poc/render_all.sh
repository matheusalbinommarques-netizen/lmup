#!/usr/bin/env bash
# Renderiza todos os estados e estilos da cena, de forma reproduzível, e registra o tempo de cada um.
set -e
ROOT="D:/Projetos/LMUP-poc"; SCENE="${1:-$ROOT/scenes/oficina.json}"; OUT="${2:-$ROOT/out/v1}"
mkdir -p "$OUT"; : > "$OUT/tempos.txt"
run() { s=$(date +%s); "$ROOT/tools/run-blender.sh" "$ROOT/tools/build_scene.py" "$SCENE" "$1" "$2" "$OUT/$1-$2-$3.png" "$3" > "$OUT/$1-$2-$3.log" 2>&1; echo "$1 $2 $3 $(( $(date +%s) - s ))s" | tee -a "$OUT/tempos.txt"; }
for st in obra pronta; do for sty in pbr sombrio toon gravura; do run $st $sty main; done; done
for st in obra pronta; do run $st sombrio mobile; run $st sombrio iso; done
