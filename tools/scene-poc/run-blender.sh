#!/usr/bin/env bash
# Roda o Blender portátil sem interface, com tudo no D:.
# Uso: tools/run-blender.sh <script.py> [args...]
ROOT="D:/Projetos/LMUP-poc"
export BLENDER_USER_RESOURCES="$ROOT/blender-user"
export TEMP="$ROOT/tmp" TMP="$ROOT/tmp"
script="$1"; shift
exec "$ROOT/blender-4.5.17-windows-x64/blender.exe" --factory-startup -b --python-exit-code 1 --python "$script" -- "$@"
