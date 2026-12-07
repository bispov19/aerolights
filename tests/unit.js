// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// Testes das métricas, dos perfis e da detecção.
// Uso: gjs -m assistant.js <raiz do projeto>

import GLib from 'gi://GLib';
import System from 'system';

const ROOT = ARGV[0];
const P = await import(`file://${ROOT}/lib/profiles.js`);

let failed = 0;
const check = (ok, what, detail = '') => {
    print(ok ? 'PASS' : 'FAIL', what, ok ? '' : detail);
    failed += ok ? 0 : 1;
};
// --- Perfis e métricas ---
const M = await import(`file://${ROOT}/lib/metrics.js`);
for (let d = 12; d <= 32; d++) {
    const q = M.geometry(d);
    check(Math.abs(q.pitch - 1.65 * d) <= 0.5 && Math.abs(q.centerX - 1.2 * d) <= 0.5 &&
        Math.abs(q.centerY - 1.4 * d) <= 0.5 && q.width === 2 * q.pitch + d, `métricas: D = ${d} na proporção`);
}
check(P.resolveMetrics({size: 20}, {dx: 4, size: 14, spacing: 2, dy: 9}).size === 20 &&
    P.resolveMetrics({size: 20}, {dy: 9}).dy === 0, 'perfil: só desloca na horizontal');
check(P.profileKey(['com.microsoft.vscode'], {}) === 'vscode', 'perfil: reconhece o VS Code');
check(P.mergedProfile('vscode', {vscode: {mode: 'native'}}).mode === undefined, 'perfil: modo antigo vira automático');
check(P.resolveMetrics({size: 16}, P.mergedProfile('discord', {})).corner === 'right' &&
    P.resolveMetrics({size: 16}, P.mergedProfile('onlyoffice', {})).corner === 'right' &&
    P.profileKey(['org.onlyoffice.desktopeditors'], {}) === 'onlyoffice' &&
    P.resolveMetrics({size: 16}, {}).corner === null, 'perfil: Discord e ONLYOFFICE à direita; os outros no lado do app');
for (const scale of [1, 1.25, 4 / 3, 1.5, 2]) {
    const {size, pitch} = M.snappedGeometry(16, 26, scale);
    const whole = v => Math.abs(v * scale - Math.round(v * scale)) < 1e-9;
    check(whole(size) && whole(pitch) && Math.abs(size - 16) < 0.5 && Math.abs(pitch - 26) < 0.5,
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

// Botões estilo macOS do próprio app, com símbolos (a captura do VS Code):
// reconhecidos como tal, para nunca haver dois grupos.
const mac = {data: new Uint8Array(220 * 72 * 3).fill(43), width: 220, height: 72, stride: 660, channels: 3, scale: 1};
[[254, 109, 98], [253, 183, 51], [98, 204, 45]].forEach((color, i) => {
    const cx = 12 + i * 20;
    for (let y = 8; y < 20; y++) {
        for (let x = cx - 6; x < cx + 6; x++) {
            if (Math.hypot(x + 0.5 - cx, y + 0.5 - 14) > 6)
                continue;
            const glyph = Math.abs(x + 0.5 - cx) < 3 && Math.abs(y + 0.5 - 14) < (i === 1 ? 1 : 3);
            mac.data.set(glyph ? [255, 255, 255] : color, (y * 220 + x) * 3);
        }
    }
});
check(D.findControls(mac, 'left')?.traffic === true, 'detecção: botões estilo macOS do próprio app');

// Setas ← → do Discord (27 e 47 px): os botões vão para depois delas.
const arrows = {data: new Uint8Array(220 * 72 * 3), width: 220, height: 72, stride: 660, channels: 3, scale: 1};
for (const x0 of [22, 41]) {
    for (let x = x0; x < x0 + 11; x++)
        arrows.data.fill(60, (16 * 220 + x) * 3, (16 * 220 + x) * 3 + 3);
}
const slot = D.findFreeSlot(arrows, {margin: 14, gap: 6, width: 86, size: 20, cy: 16.5});
check(slot.x >= 52 + 6 && slot.x <= 62, 'espaço livre: depois das setas do app', JSON.stringify(slot));
arrows.data.fill(0);
check(D.findFreeSlot(arrows, {margin: 14, gap: 6, width: 86, size: 20, cy: 16.5}).x === 14, 'espaço livre: margem da referência');

System.exit(failed ? 1 : 0);
