#!/usr/bin/env bash
# AeroLights
# Copyright (c) 2026 Vinícius de Souza Bispo
# SPDX-License-Identifier: LicenseRef-MIT-Attribution
# see LICENSE file
#
# Mostra, para cada janela aberta, a estratégia usada e a posição e o tamanho
# calculados dos botões (px lógicos; "físico" = px da tela). --json: tudo.
set -euo pipefail
RAW=$(gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell/Extensions/AeroLights \
    --method org.gnome.Shell.Extensions.AeroLights.Dump) || {
    echo "O AeroLights não respondeu: ele está ligado? (gnome-extensions info aerolights@bispov19)" >&2
    exit 1
}
MODE="${1:-}" RAW="$RAW" python3 -I - <<'P'
import ast, json, os
windows = json.loads(ast.literal_eval(os.environ['RAW'])[0])
if os.environ['MODE'] == '--json':
    print(json.dumps(windows, indent=2, ensure_ascii=False))
    raise SystemExit
for w in windows:
    print(f"{w['app']}  [{w['strategy']}: {w['reason']}]  escala {w['scale']}")
    print(f"  janela {w['frame']}  buffer {w['buffer']}")
    b = w.get('buttons')
    if b:
        print(f"  botões x={b['x']} y={b['y']} diâmetro={b['size']} passo={b['pitch']} "
              f"(físico {b['physicalSize']}/{b['physicalPitch']})")
        off = b['centerY'] - b['headerCenterY']
        print(f"  centro dos botões {b['centerY']}, da barra {b['headerCenterY']} (diferença {off:+.2f})")
        n = w.get('native')
        print(f"  nativos: {n['side']}, passo {n['pitch']}, mascarados: {n['masked']}" if n else '  nativos: nenhum')
P
