// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// metrics.js — a única fonte das medidas e cores dos botões.
//
// O overlay (Shell), o CSS do GTK e a prévia das preferências leem daqui.
// Pixels lógicos. O scripts/check.sh confere que os padrões do schema são os
// mesmos.

export const SIZE = 12;             // diâmetro
export const GAP = 8;               // entre um círculo e outro
export const MARGIN = 8;            // da borda da janela ao primeiro círculo
export const BORDER = 0.5;
export const KINDS = ['close', 'minimize', 'maximize'];

export const COLORS = {
    close: {fill: '#FF5F57', border: '#E0443E'},
    minimize: {fill: '#FEBC2E', border: '#DEA123'},
    maximize: {fill: '#28C840', border: '#1AAB29'},
};
export const UNFOCUSED = {light: '#CECECE', dark: '#4D4D4D'};
export const GLYPH_ALPHA = 0.55;

/** Cabeçalho suposto quando não há nada para medir: o do macOS. */
export const DEFAULT_HEADER = 28;
export const HIT_PAD = 4;           // folga do clique em volta do círculo

export const groupWidth = (size, gap) => 3 * size + 2 * gap;

const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const toHex = rgb => `#${rgb.map(v => Math.round(Math.min(255, Math.max(0, v)))
    .toString(16).padStart(2, '0')).join('')}`;

/** Borda de uma cor: a da especificação ou, se a cor foi trocada, 12% mais escura. */
export function borderOf(fill) {
    const spec = Object.values(COLORS).find(c => c.fill.toLowerCase() === fill.toLowerCase());
    return spec ? spec.border : toHex(channels(fill).map(v => v * 0.88));
}

/**
 * Leva uma medida lógica para o pixel físico mais próximo. Em escala 1,333 um
 * espaço de 8 px daria 10,67 físicos: arredondar o PASSO (e não cada círculo)
 * deixa os três com exatamente a mesma distância.
 */
export const snap = (value, scale) => Math.round(value * scale) / scale;

/** Tamanho e passo já no pixel físico. */
export function snappedGeometry(size, gap, scale) {
    return {size: snap(size, scale), pitch: snap(size + gap, scale)};
}

// ---------- Desenho (Cairo): o mesmo no Shell e na prévia ----------

const rgb = hex => channels(hex).map(v => v / 255);

/** Um círculo de `size` px com a borda por dentro. */
export function drawDot(cr, size, fill, border) {
    const c = size / 2;
    const unit = size / SIZE;
    cr.arc(c, c, c, 0, 2 * Math.PI);
    cr.setSourceRGB(...rgb(fill));
    cr.fill();
    cr.arc(c, c, c - BORDER * unit / 2, 0, 2 * Math.PI);
    cr.setSourceRGB(...rgb(border));
    cr.setLineWidth(BORDER * unit);
    cr.stroke();
}

/** Linhas/triângulos de cada símbolo numa caixa 0..1 (também vira SVG). */
export const GLYPHS = {
    close: {lines: [[0.3, 0.3, 0.7, 0.7], [0.7, 0.3, 0.3, 0.7]], width: 0.1},
    minimize: {lines: [[0.22, 0.5, 0.78, 0.5]], width: 0.11},
    maximize: {polygons: [[0.28, 0.28, 0.6, 0.28, 0.28, 0.6], [0.72, 0.72, 0.4, 0.72, 0.72, 0.4]]},
};

export function drawGlyph(cr, size, kind) {
    const glyph = GLYPHS[kind];
    cr.setSourceRGBA(0, 0, 0, GLYPH_ALPHA);
    if (glyph.lines) {
        cr.setLineWidth(glyph.width * size);
        cr.setLineCap(1);
        for (const [x1, y1, x2, y2] of glyph.lines) {
            cr.moveTo(x1 * size, y1 * size);
            cr.lineTo(x2 * size, y2 * size);
        }
        cr.stroke();
        return;
    }
    for (const [x1, y1, x2, y2, x3, y3] of glyph.polygons) {
        cr.moveTo(x1 * size, y1 * size);
        cr.lineTo(x2 * size, y2 * size);
        cr.lineTo(x3 * size, y3 * size);
        cr.closePath();
    }
    cr.fill();
}

export function glyphSvg(kind) {
    const n = v => v * 48;
    const glyph = GLYPHS[kind];
    const body = glyph.lines
        ? glyph.lines.map(([a, b, c, d]) => `<path d="M${n(a)} ${n(b)}L${n(c)} ${n(d)}" stroke="#000" ` +
            `stroke-opacity="${GLYPH_ALPHA}" stroke-width="${n(glyph.width)}" stroke-linecap="round"/>`)
        : glyph.polygons.map(p => `<path d="M${n(p[0])} ${n(p[1])}L${n(p[2])} ${n(p[3])}L${n(p[4])} ${n(p[5])}z" ` +
            `fill-opacity="${GLYPH_ALPHA}"/>`);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48">${body.join('')}</svg>\n`;
}
