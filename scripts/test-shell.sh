#!/usr/bin/env bash
# AeroLights
# Copyright (c) 2026 Vinícius de Souza Bispo
# SPDX-License-Identifier: LicenseRef-MIT-Attribution
# see LICENSE file
#
# Testa o AeroLights num GNOME Shell descartável (headless), com dconf, D-Bus,
# HOME e socket Wayland próprios. Nada da sua sessão é tocado.
#
#   scripts/test-shell.sh                 # sem as outras extensões
#   WITH_OTHERS=1 scripts/test-shell.sh   # + Orla Dock, Soft Corners, Blur my Shell
#   MONITORS="1920x1080 2560x1440" ONLY=monitors scripts/test-shell.sh
#   ONLY=genie,leaks scripts/test-shell.sh
#   OUT=pasta  capturas e log

set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
UUID=aerolights@bispov19
REAL_EXT="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions"
WORK="$(mktemp -d -t alt-XXXX)"
OUT="${OUT:-$WORK/out}"
mkdir -p "$OUT" "$WORK"/{home,config,cache,runtime,data/gnome-shell/extensions}
chmod 700 "$WORK/runtime"
cleanup() {
    fusermount3 -u "$WORK/runtime/doc" 2>/dev/null
    rm -rf "${WORK:?}/runtime" "${WORK:?}/data" "${WORK:?}/config" "${WORK:?}/cache"
    [ "$OUT" = "$WORK/out" ] || rm -rf "${WORK:?}"
}
trap cleanup EXIT

glib-compile-schemas "$ROOT/schemas"
EXTDIR="$WORK/data/gnome-shell/extensions"
ln -s "$ROOT" "$EXTDIR/$UUID"
ln -s "$ROOT/tests/shell/aerolights-test@local" "$EXTDIR/aerolights-test@local"
LIST="'$UUID'"
if [ "${WITH_OTHERS:-0}" = 1 ]; then
    for e in orla-dock@viniciusbispo19 soft-corners@viniciusbispo19 blur-my-shell@aunetx; do
        [ -e "$REAL_EXT/$e" ] && ln -s "$(readlink -f "$REAL_EXT/$e")" "$EXTDIR/$e" && LIST="'$e', $LIST"
    done
fi
ENABLED="[$LIST, 'aerolights-test@local']"
MON=()
for m in ${MONITORS:-1600x900}; do MON+=(--virtual-monitor "$m"); done

env -i HOME="$WORK/home" USER="$USER" PATH="$PATH" LANG=pt_BR.UTF-8 \
    XDG_CONFIG_HOME="$WORK/config" XDG_CACHE_HOME="$WORK/cache" XDG_DATA_HOME="$WORK/data" \
    XDG_RUNTIME_DIR="$WORK/runtime" XDG_DATA_DIRS="${AL_DATA_DIRS:-/usr/local/share:/usr/share}" \
    AL_OUT="$OUT" AL_ONLY="${ONLY:-}" AL_WAYLAND=al-test AL_TESTS="$ROOT/tests" AL_APPS="${APPS:-[]}" \
    AL_RAW="${RAW:-}" AL_DEBUG="${DEBUG:-}" AL_STRIPS="${STRIPS:-}" AL_SCALES="${SCALES:-}" AL_ENABLED="$ENABLED" AL_SETUP="${SETUP:-true}" ${NO_X11:+NO_X11=1} \
    timeout "${TIMEOUT:-400}" dbus-run-session -- bash -c '
        gsettings set org.gnome.shell enabled-extensions "$AL_ENABLED"
        gsettings set org.gnome.shell welcome-dialog-last-shown-version 999
        gsettings set org.gnome.desktop.interface enable-hot-corners false
        gsettings set org.gnome.desktop.interface color-scheme prefer-dark
        gsettings set org.gnome.desktop.wm.preferences button-layout close,minimize,maximize:
        eval "$AL_SETUP"
        exec gnome-shell --headless --wayland --wayland-display=al-test --force-animations "$@"' _ "${MON[@]}" \
    > "$OUT/shell.log" 2>&1

grep -o 'ALTEST \(PASS\|FAIL\|INFO\|SWEEP\).*' "$OUT/shell.log" | sed 's/^ALTEST //'
FAILS=$(grep -c 'ALTEST FAIL' "$OUT/shell.log")
if ! grep -q 'ALTEST DONE' "$OUT/shell.log"; then
    echo "FAIL os testes não chegaram ao fim"
    FAILS=$((FAILS + 1))
fi
if grep -v ALTEST "$OUT/shell.log" | grep -q "extensions/$UUID/\|aerolights/lib"; then
    echo "FAIL erro ou aviso do AeroLights no log:"
    grep -v ALTEST "$OUT/shell.log" | grep -B3 "extensions/$UUID/\|aerolights/lib" | head -30
    FAILS=$((FAILS + 1))
fi
echo "Log e capturas: $OUT"
[ "$FAILS" -gt 0 ] && { echo "==> $FAILS falha(s)"; exit 1; }
echo "==> Tudo passou"
