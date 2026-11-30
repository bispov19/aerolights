#!/usr/bin/env bash
# AeroLights
# Copyright (c) 2026 Vinícius de Souza Bispo
# SPDX-License-Identifier: LicenseRef-MIT-Attribution
# see LICENSE file
#
# Testa métricas, perfis e detecção (com barras reais e sorteadas), e abre todas as abas das
# preferências nos temas claro e escuro, num compositor sem janela. Não toca
# nas suas configurações. OUT=pasta guarda as capturas.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$(mktemp -d -t alp-XXXX)"
OUT="${OUT:-$WORK/out}"
mkdir -p "$OUT" "$WORK"/{home,runtime,config,run}
chmod 700 "$WORK/runtime"
EXT="$WORK/gnome-shell/extensions/aerolights@bispov19"
mkdir -p "$(dirname "$EXT")"
ln -s "$ROOT" "$EXT"
glib-compile-schemas "$ROOT/schemas"
FAILS=0

env -i PATH="$PATH" LANG=pt_BR.UTF-8 HOME="$WORK/home" GSETTINGS_BACKEND=memory \
    gjs -m "$ROOT/tests/unit.js" "$ROOT" || FAILS=$((FAILS + 1))
gjs -m "$ROOT/tests/fuzz.js" "$ROOT" "${FUZZ:-600}" || FAILS=$((FAILS + 1))

env -i PATH="$PATH" LANG=pt_BR.UTF-8 HOME="$WORK/home" XDG_RUNTIME_DIR="$WORK/runtime" \
    XDG_CONFIG_HOME="$WORK/config" XDG_DATA_HOME="$WORK" XDG_DATA_DIRS=/usr/local/share:/usr/share \
    EXT="$EXT" OUT="$OUT" ROOT="$ROOT" AL_PREFS_HEIGHT="${HEIGHT:-0}" AL_PREFS_SETUP="${PREFS_SETUP:-}" \
    timeout 150 dbus-run-session -- bash -c '
    gnome-shell --headless --wayland --no-x11 --wayland-display=alp --virtual-monitor 1920x1400 >"$OUT/shell.log" 2>&1 &
    SHELL_PID=$!
    for i in $(seq 60); do [ -S "$XDG_RUNTIME_DIR/alp" ] && break; sleep 0.25; done
    sleep 3
    for scheme in light dark; do
        WAYLAND_DISPLAY=alp GDK_BACKEND=wayland GTK_A11Y=none GSETTINGS_BACKEND=memory \
        GI_TYPELIB_PATH=/usr/lib64/gnome-shell/girepository-1.0:/usr/lib64/gnome-shell \
        LD_LIBRARY_PATH=/usr/lib64/gnome-shell \
        timeout 60 gjs -m "$ROOT/tests/prefs/render.js" "$EXT" "$OUT" $scheme >"$OUT/$scheme.log" 2>&1
    done
    kill $SHELL_PID' 2>/dev/null
for scheme in light dark; do
    grep -E '^(PASS|FAIL)' "$OUT/$scheme.log"
    [ "$(grep -c '^PASS' "$OUT/$scheme.log")" = 5 ] || { echo "FAIL abas ($scheme)"; FAILS=$((FAILS + 1)); }
    if grep -v '^PASS' "$OUT/$scheme.log" | grep -qE "JS ERROR|CRITICAL|aerolights/(lib|prefs)"; then
        echo "FAIL erro ($scheme):"; tail -20 "$OUT/$scheme.log"; FAILS=$((FAILS + 1))
    fi
done
echo "Capturas: $OUT"
[ "$FAILS" = 0 ] && echo "==> Tudo passou" || { echo "==> $FAILS falha(s)"; exit 1; }
