#!/usr/bin/env bash
# Renderiza as variantes de ambiente: obra e pronta na câmera principal e pronta no celular.
set -e
ROOT="D:/Projetos/LMUP-poc"; SCENE="${1:-$ROOT/scenes/ambiente.json}"; OUT="${2:-$ROOT/out/v3}"
mkdir -p "$OUT"; : > "$OUT/tempos.txt"
run() { s=$(date +%s); "$ROOT/tools/run-blender.sh" "$ROOT/tools/build_env.py" "$SCENE" "$1" "$2" "$OUT/$1-$2-$3.png" "$3" > "$OUT/$1-$2-$3.log" 2>&1; echo "$1 $2 $3 $(( $(date +%s) - s ))s" | tee -a "$OUT/tempos.txt"; }
for v in ermos nevoa noite; do run $v obra hero; run $v pronta hero; run $v pronta mobile; done
