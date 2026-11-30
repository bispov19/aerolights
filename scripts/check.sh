#!/usr/bin/env bash
# AeroLights
# Copyright (c) 2026 Vinícius de Souza Bispo
# SPDX-License-Identifier: LicenseRef-MIT-Attribution
# see LICENSE file
#
# Verificações rápidas (sem abrir um Shell). Os testes de verdade estão em
# test-prefs.sh e test-shell.sh.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
FAILS=0
ok() { echo "PASS $1"; }
fail() { echo "FAIL $1"; FAILS=$((FAILS + 1)); }
none() {
    local what="$1" found; shift
    found=$("$@" 2>/dev/null | grep -vE '^[^:]+:[0-9]+:\s*(//|\*|/\*)')
    if [ -n "$found" ]; then fail "$what"; echo "$found" | head; else ok "$what"; fi
}

SHELL_JS=(extension.js lib/*.js)
PREFS_JS=(prefs.js prefs/*.js)
SOURCES=("${SHELL_JS[@]}" "${PREFS_JS[@]}" prefs.css schemas/*.xml scripts/*.sh icons/*.svg
    store/icon.svg tests/*.js tests/*.py tests/prefs/*.js tests/shell/*/*.js)

bad=0
for f in "${SHELL_JS[@]}" "${PREFS_JS[@]}" tests/unit.js tests/fuzz.js tests/fixture.js tests/prefs/*.js tests/shell/*/*.js; do
    out=$(gjs -c "const [, b] = imports.gi.GLib.file_get_contents('$f');
        try { Reflect.parse(new TextDecoder().decode(b), {target: 'module'}); } catch (e) { print('$f: ' + e); }")
    [ -n "$out" ] && { echo "$out"; bad=1; }
done
[ $bad = 0 ] && ok "sintaxe" || fail "sintaxe"

python3 -I - <<'P' && ok "metadata.json" || fail "metadata.json"
import json
m = json.load(open('metadata.json'))
assert all(m.get(k) for k in ('uuid', 'name', 'description', 'shell-version', 'url', 'author', 'license'))
assert m['license'] == 'LicenseRef-MIT-Attribution' and 'version' not in m
assert m['settings-schema'] == 'org.gnome.shell.extensions.aerolights'
P
glib-compile-schemas --strict --dry-run schemas && ok "schema" || fail "schema"

bad=0
for f in "${SOURCES[@]}"; do
    head -9 "$f" | grep -q 'AeroLights' && head -9 "$f" | grep -q 'Copyright (c) 2026 Vinícius de Souza Bispo' &&
        head -9 "$f" | grep -q 'SPDX-License-Identifier: LicenseRef-MIT-Attribution' &&
        head -9 "$f" | grep -q 'see LICENSE file' || { echo "     sem cabeçalho: $f"; bad=1; }
done
[ $bad = 0 ] && ok "cabeçalhos de licença" || fail "cabeçalhos de licença"

python3 -I - <<'P' && ok "schema com os padrões do metrics.js" || fail "schema diferente do metrics.js"
import re
m, x = open('lib/metrics.js').read(), open('schemas/org.gnome.shell.extensions.aerolights.gschema.xml').read()
default = lambda k: re.search(rf'name="{k}".*?<default>(.*?)</default>', x, re.S).group(1).strip("'")
const = lambda n: re.search(rf'export const {n} = (\d+)', m).group(1)
assert default('button-size') == const('SIZE')
for k in ('close', 'minimize', 'maximize'):
    assert default(f'color-{k}') == re.search(rf"{k}: \{{fill: '(#\w+)'", m).group(1)
P

none "o Shell não importa GTK" grep -nE "from 'gi://(Gtk|Gdk|Adw)['?]" "${SHELL_JS[@]}"
none "as preferências não importam o Shell" grep -nE "from 'gi://(St|Clutter|Meta|Shell)['?]|org/gnome/shell/ui" "${PREFS_JS[@]}"
none "sem API antiga" grep -nE "\bLang\.|\bMainloop\.|ByteArray|\beval\(|run_dispose" "${SHELL_JS[@]}" "${PREFS_JS[@]}"
none "sem E/S síncrona no Shell" grep -nE "file_get_contents|load_contents\(|spawn_sync|call_sync" "${SHELL_JS[@]}"

none "nunca escreve em arquivos nem em configurações de outros" \
    grep -nE "replace_contents|file_set_contents|create_async|\.replace\(null|g_file_set|spawn|Subprocess|MEMORY_OUT_FILE" "${SHELL_JS[@]}" "${PREFS_JS[@]}"
foreign=$(grep -nE "new Gio.Settings\(\{schema_id" "${SHELL_JS[@]}" "${PREFS_JS[@]}" | grep -vE "org.gnome.desktop.(wm.preferences|peripherals.mouse|interface)'|org.gnome.shell'")
[ -z "$foreign" ] && ok "só lê opções do GNOME" || { fail "opções de outros"; echo "$foreign"; }

ORLA=../orla-dock/lib
if [ -f $ORLA/genieMath.js ]; then
    diff <(sed -n '/^export const Position/,$p' lib/genieMath.js) \
        <(sed -n '/^export const Position/,$p' $ORLA/genieMath.js) >/dev/null &&
        ok "genieMath.js igual ao da Orla Dock" || fail "genieMath.js diferente do da Orla Dock"
    body() { sed -n '/^class GenieAnimation/,/^}/p' "$1" | sed "s/aerolights-genie/orla-genie/"; }
    [ -n "$(body lib/genie.js)" ] && diff <(body lib/genie.js) <(body $ORLA/minimizeEffects.js) >/dev/null &&
        ok "GenieAnimation igual à da Orla Dock" || fail "GenieAnimation diferente da da Orla Dock"
fi
[ $FAILS = 0 ] && echo "==> Tudo certo" || { echo "==> $FAILS problema(s)"; exit 1; }
