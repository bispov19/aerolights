// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// metrics.js — a única fonte das medidas e cores dos botões.
//
// O Shell e a prévia das preferências leem daqui.
// Pixels lógicos. O scripts/check.sh confere que os padrões do schema são os
// mesmos.

// Tudo é proporcional a D, o diâmetro, nas proporções pedidas para a referência.

export const SIZE = 16;             // D padrão
export const PITCH_RATIO = 1.65;    // centro a centro
export const LEFT_RATIO = 1.2;      // borda esquerda → centro do primeiro
export const TOP_RATIO = 1.4;       // topo → centro, onde a barra do app comporta
export const BORDER_RATIO = 1 / 24;
export const KINDS = ['close', 'minimize', 'maximize'];

/** Degradê (de cima para baixo) e borda, amostrados da imagem de referência. */
export const COLORS = {
    close: {fill: '#FE6D62', bottom: '#F68A80', border: '#B03A33'},
    minimize: {fill: '#FDB733', bottom: '#FDD24A', border: '#B0781C'},
    maximize: {fill: '#62CC2D', bottom: '#96DA78', border: '#3C8426'},
};
export const UNFOCUSED = {light: '#CECECE', dark: '#4D4D4D'};
export const GLYPH_ALPHA = 0.55;

export const HIT_PAD = 4;           // folga do clique acima e abaixo do círculo
// Barra um pouco mais alta que a da referência também fica no centro: 1 px de
// diferença para a linha do título já se nota.
export const BAR_TOLERANCE = 1.25;
export const CONTENT_GAP = 6;       // distância mínima do conteúdo do app

/** Todas as medidas a partir de D, em px lógicos inteiros. */
export function geometry(size) {
    const pitch = Math.round(size * PITCH_RATIO);
    const centerX = Math.round(size * LEFT_RATIO);
    const centerY = Math.round(size * TOP_RATIO);
    return {
        size, pitch, centerX, centerY,
        left: centerX - Math.floor(size / 2),
        width: 2 * pitch + size,
        bar: 2 * centerY,           // altura de barra que a referência pede
    };
}

const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const toHex = rgb => `#${rgb.map(v => Math.round(Math.min(255, Math.max(0, v)))
    .toString(16).padStart(2, '0')).join('')}`;

/** Degradê e borda de uma cor: os da referência ou, se trocada, derivados dela. */
export function shadesOf(fill) {
    const spec = Object.values(COLORS).find(c => c.fill.toLowerCase() === fill.toLowerCase());
    if (spec)
        return spec;
    const c = channels(fill);
    return {
        fill,
        bottom: toHex(c.map(v => v + (255 - v) * 0.12)),
        border: toHex(c.map(v => v * 0.72)),
    };
}

/**
 * Leva uma medida lógica para o pixel físico mais próximo. Em escala 1,333 um
 * passo de 33 px são 44 físicos, mas em outras escalas sobra fração: arredondar
 * o PASSO (e não cada círculo) deixa os três com exatamente a mesma distância.
 */
export const snap = (value, scale) => Math.round(value * scale) / scale;

/** Tamanho e passo já no pixel físico. */
export function snappedGeometry(size, pitch, scale) {
    return {size: snap(size, scale), pitch: snap(pitch, scale)};
}

// ---------- Desenho (Cairo): o mesmo no Shell e na prévia ----------

const rgb = hex => channels(hex).map(v => v / 255);

/** Um círculo de `size` px: degradê vertical e borda por dentro. */
export function drawDot(cr, size, color) {
    const {fill, bottom, border} = shadesOf(color);
    const c = size / 2;
    const line = size * BORDER_RATIO;
    // Degradê em faixas de 1 px: o Cairo do GJS no Shell e no GTK aceita o
    // mesmo código, sem depender de padrões (Cairo.LinearGradient).
    const from = channels(fill), to = channels(bottom);
    cr.save();
    cr.arc(c, c, c, 0, 2 * Math.PI);
    cr.clip();
    const steps = Math.ceil(size);
    for (let i = 0; i < steps; i++) {
        const t = i / Math.max(1, steps - 1);
        cr.setSourceRGB(...from.map((v, k) => (v + (to[k] - v) * t) / 255));
        cr.rectangle(0, i, size, 2);
        cr.fill();
    }
    cr.restore();
    cr.arc(c, c, c - line / 2, 0, 2 * Math.PI);
    cr.setSourceRGB(...rgb(border));
    cr.setLineWidth(line);
    cr.stroke();
}

/** Linhas/triângulos de cada símbolo numa caixa 0..1 . */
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
