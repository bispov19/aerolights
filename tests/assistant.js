// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// Testes do assistente (arquivos num HOME temporário) e dos perfis.
// Uso: gjs -m assistant.js <raiz do projeto>

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import System from 'system';

const ROOT = ARGV[0];
const {getRaw, removeKey, setRaw} = await import(`file://${ROOT}/prefs/jsonc.js`);
const {hasBlock, removeBlock, withBlock, cssBlock} = await import(`file://${ROOT}/prefs/gtkCss.js`);
const {Assistant} = await import(`file://${ROOT}/prefs/assistant.js`);
const P = await import(`file://${ROOT}/lib/profiles.js`);

let failed = 0;
const check = (ok, what, detail = '') => {
    print(ok ? 'PASS' : 'FAIL', what, ok ? '' : detail);
    failed += ok ? 0 : 1;
};
const KEY = 'window.titleBarStyle';

// --- JSONC ---
for (const [name, text] of [
    ['comentários e vírgula sobrando', '// oi\n{\n  // "window.titleBarStyle": "x",\n  "a": {"window.titleBarStyle": 1},\n  "b": [1, "}"],\n}\n'],
    ['objeto vazio', '{}'],
    ['arquivo vazio', ''],
    ['JSON com erro tolerado', '{\n  "a": true\n\n  {\n    "b": {"c": 1}\n  }\n}\n'],
]) {
    const set = setRaw(text, KEY, '"native"');
    check(getRaw(set, KEY) === '"native"', `jsonc: insere (${name})`, set);
    if (text)
        check(removeKey(set, KEY) === text, `jsonc: remover devolve o original (${name})`, JSON.stringify(removeKey(set, KEY)));
}
const changed = setRaw(`{\n  "x": 1,\n  "${KEY}": "custom", // meu\n  "y": 2\n}`, KEY, '"native"');
check(changed === `{\n  "x": 1,\n  "${KEY}": "native", // meu\n  "y": 2\n}`, 'jsonc: troca só o valor');
let threw = false;
try {
    setRaw('[1]', KEY, '1');
} catch {
    threw = true;
}
check(threw, 'jsonc: recusa o que não é objeto');

// --- gtk.css ---
const block = cssBlock({size: 12, spacing: 8, close: '#f00', minimize: '#ff0', maximize: '#0f0', unfocused: '#888'}, 4);
for (const css of ['', 'a { color: red; }\n']) {
    const once = withBlock(css, block);
    check(hasBlock(once) && withBlock(once, block) === once, 'gtk.css: aplicar duas vezes não duplica');
    check(removeBlock(once) === css, 'gtk.css: remover devolve o original', JSON.stringify(removeBlock(once)));
}

// --- Assistente ---
const source = Gio.SettingsSchemaSource.new_from_directory(`${ROOT}/schemas`,
    Gio.SettingsSchemaSource.get_default(), false);
const settings = new Gio.Settings({settings_schema: source.lookup('org.gnome.shell.extensions.aerolights', false)});
const a = new Assistant(settings);
const user = GLib.build_filenamev([GLib.get_user_config_dir(), 'Code', 'User']);
GLib.mkdir_with_parents(user, 0o755);
const file = `${user}/settings.json`;
const original = '{\n  // meu\n  "editor.fontSize": 14,\n}\n';
GLib.file_set_contents(file, original);
const read = () => new TextDecoder().decode(GLib.file_get_contents(file)[1]);

check(a.vscodeTargets().length === 1 && a.vscodeMode(file) === 'forced', 'assistente acha o VS Code');
a.applyVscode(file);
check(a.vscodeMode(file) === 'native' && a.vscodeCanRevert(file), 'VS Code: aplica');
check(P.parseProfiles(settings.get_string('profiles')).vscode?.mode === 'native', 'VS Code: perfil vira nativo');
a.revertVscode(file);
check(read() === original && settings.get_string('profiles') === '{}', 'VS Code: desfaz por completo', read());

a.applyGtk();
check(a.gtkApplied && a.gtkCurrent && settings.get_boolean('gtk-css'), 'GTK: aplica');
settings.set_int('button-size', 14);
check(!a.gtkCurrent, 'GTK: percebe que o tamanho mudou');
a.revertGtk();
check(!a.gtkApplied && !GLib.file_test(`${GLib.get_user_config_dir()}/gtk-4.0/gtk.css`, GLib.FileTest.EXISTS),
    'GTK: desfaz (e apaga o arquivo que criou)');
a.applyLayout();
check(a.layoutReady, 'botões à esquerda: aplica');
a.revertLayout();
check(!a.layoutReady, 'botões à esquerda: desfaz');

// --- Perfis ---
const g = {size: 12, spacing: 8, marginX: 8, marginY: 8, offsetX: 0, offsetY: 0, nativeLeft: true, gtkCss: null};
const center = l => [l.x + l.size / 2, l.y + l.size / 2];
check(center(P.resolveLayout(g, 'gtk', {})).join() === '23,23', 'perfil: GTK cobre os nativos');
const mac = P.resolveLayout(g, 'forced', {});
check(mac.x === 8 && mac.y === 8 && mac.size === 12 && mac.spacing === 8, 'perfil: app desconhecido usa a medida do macOS');
check(P.resolveLayout({...g, nativeLeft: false}, 'gtk', {}).x === 8, 'perfil: sem botões à esquerda, usa a margem');
check(P.resolveLayout(g, 'forced', {mode: 'off'}) === null, 'perfil: desligado');
check(P.profileKey(['com.microsoft.vscode'], {}) === 'vscode', 'perfil: reconhece o VS Code');
check(P.resolveLayout(g, 'forced', P.mergedProfile('brave', {brave: {dx: 4}})).x === 13, 'perfil: deslocamento do usuário');

System.exit(failed ? 1 : 0);
