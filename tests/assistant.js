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
const block = cssBlock({size: 12, gap: 8, close: '#ff0000', minimize: '#ffff00', maximize: '#00ff00', gray: ''}, 4);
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
a.revertVscode(file);
check(read() === original && settings.get_string('profiles') === '{}', 'VS Code: desfaz por completo', read());

a.applyGtk();
check(a.gtkApplied && a.gtkCurrent, 'GTK: aplica');
settings.set_int('button-size', 14);
check(!a.gtkCurrent, 'GTK: percebe que o tamanho mudou');
a.revertGtk();
check(!a.gtkApplied && !GLib.file_test(`${GLib.get_user_config_dir()}/gtk-4.0/gtk.css`, GLib.FileTest.EXISTS),
    'GTK: desfaz (e apaga o arquivo que criou)');
a.applyLayout();
check(a.layoutReady, 'botões à esquerda: aplica');
a.revertLayout();
check(!a.layoutReady, 'botões à esquerda: desfaz');

// --- Perfis e métricas ---
const M = await import(`file://${ROOT}/lib/metrics.js`);
const g = {size: 12, spacing: 8, marginX: 8, offsetX: 0, offsetY: 0};
const m = P.resolveMetrics(g, {});
check(m.size === 12 && m.gap === 8 && m.margin === 8, 'métricas: padrão do macOS');
check(P.resolveMetrics(g, {dx: 4, size: 14}).size === 14, 'métricas: ajuste do usuário');
check(P.profileKey(['com.microsoft.vscode'], {}) === 'vscode', 'perfil: reconhece o VS Code');
check(P.mergedProfile('vscode', {vscode: {mode: 'native'}}).mode === undefined, 'perfil: modo antigo vira automático');
for (const scale of [1, 1.25, 4 / 3, 1.5, 2]) {
    const {size, pitch} = M.snappedGeometry(12, 8, scale);
    const whole = v => Math.abs(v * scale - Math.round(v * scale)) < 1e-9;
    check(whole(size) && whole(pitch) && Math.abs(size - 12) < 0.5 && Math.abs(pitch - 20) < 0.5,
        `métricas: pixels inteiros na escala ${scale.toFixed(2)}`);
}

// --- Detecção: faixas reais dos apps (tests/strips) ---
const D = await import(`file://${ROOT}/lib/detect.js`);
const GdkPixbuf = (await import('gi://GdkPixbuf')).default;
const expected = JSON.parse(new TextDecoder().decode(GLib.file_get_contents(`${ROOT}/tests/strips/expected.json`)[1]));
for (const [name, {side, cy, pitch}] of Object.entries(expected)) {
    const p = GdkPixbuf.Pixbuf.new_from_file(`${ROOT}/tests/strips/${name}.png`);
    const img = {data: p.read_pixel_bytes().toArray(), width: p.width, height: p.height,
        stride: p.rowstride, channels: p.n_channels, scale: p.width / 220};
    const found = D.findControls(img, side);
    check(cy === null ? found === null : found && Math.abs(found.cy - cy) <= 1 && Math.abs(found.pitch - pitch) <= 1,
        `detecção: ${name}`, JSON.stringify(found));
}

// Setas ← → do Discord (27 e 47 px): os botões vão para depois delas.
const arrows = {data: new Uint8Array(220 * 72 * 3), width: 220, height: 72, stride: 660, channels: 3, scale: 1};
for (const x0 of [22, 41]) {
    for (let x = x0; x < x0 + 11; x++)
        arrows.data.fill(60, (16 * 220 + x) * 3, (16 * 220 + x) * 3 + 3);
}
const slot = D.findFreeSlot(arrows, {margin: 8, width: 52, size: 12, cy: 16.5});
check(slot.x >= 52 + 8 && slot.x <= 64, 'espaço livre: depois das setas do app', JSON.stringify(slot));
arrows.data.fill(0);
check(D.findFreeSlot(arrows, {margin: 8, width: 52, size: 12, cy: 16.5}).x === 8, 'espaço livre: margem de 8 px');

System.exit(failed ? 1 : 0);
