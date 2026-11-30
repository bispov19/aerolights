// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// shadowMath.js — a sombra como números (puro, usado também na prévia).
//
// A sombra é um retângulo com desfoque gaussiano, que tem fórmula exata: o
// produto de duas integrais (erf), uma por eixo. O miolo é apagado com um
// retângulo arredondado do tamanho da janela, para não escurecer janelas
// translúcidas.

export function erf(x) {
    // Abramowitz & Stegun 7.1.26 (erro < 1,5e-7)
    const t = 1 / (1 + 0.3275911 * Math.abs(x));
    const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t -
        0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return x < 0 ? -y : y;
}

// O raio apagado é maior que o canto das janelas de propósito: o que sobra
// fica atrás do conteúdo.
export const HOLE_RADIUS = 24;

/** Fatias 9-slice em px lógicos. `spread` = até onde a sombra vai. */
export function shadowMetrics(spread, offset) {
    return {
        spread, offset,
        sigma: spread / 2.6,
        // Quanto a fatia de canto entra na janela.
        inner: Math.max(spread + offset, HOLE_RADIUS),
    };
}

/** Força da sombra (0..1) em (x, y), com a janela ocupando x ≥ 0, y ≥ 0, w × h. */
export function shadowAlpha(m, x, y, w, h) {
    const k = 1 / (m.sigma * Math.SQRT2);
    const edge = d => 0.5 * (1 + erf(d * k));
    const sy = y - m.offset;
    return edge(x) * edge(w - x) * edge(sy) * edge(h - sy);
}

/** O ponto está dentro do miolo apagado? */
export function insideHole(x, y, w, h) {
    if (x < 1 || y < 1 || x > w - 1 || y > h - 1)
        return false;
    const dx = Math.max(HOLE_RADIUS - x, x - (w - HOLE_RADIUS), 0);
    const dy = Math.max(HOLE_RADIUS - y, y - (h - HOLE_RADIUS), 0);
    return dx * dx + dy * dy < HOLE_RADIUS * HOLE_RADIUS;
}

/**
 * Pixels (RGBA pré-multiplicado, preto) de uma fatia.
 * A janela-modelo é grande o bastante para um canto não afetar o outro.
 */
export function renderSlice(m, x0, y0, width, height) {
    const model = 2 * (m.inner + m.spread) + 64;
    const data = new Uint8Array(width * height * 4);
    for (let j = 0; j < height; j++) {
        for (let i = 0; i < width; i++) {
            let x = x0 + i + 0.5, y = y0 + j + 0.5;
            // Coordenada negativa "do fim": ver sliceRects().
            if (x0 >= m.inner)
                x += model - 2 * m.inner;
            if (y0 >= m.inner)
                y += model - 2 * m.inner;
            if (insideHole(x, y, model, model))
                continue;
            data[(j * width + i) * 4 + 3] = Math.round(255 * shadowAlpha(m, x, y, model, model));
        }
    }
    return data;
}

/**
 * As 8 fatias (sem o miolo): coordenadas relativas à janela-modelo de
 * 2·inner × 2·inner. Na tela, as do meio esticam.
 */
export function sliceRects(m) {
    const n = m.inner, s = m.spread, bottom = s + m.offset;
    const cols = [[-s, s + n], [n, s + n]];   // [início, largura]
    const rows = [[-s, s + n], [n, n + bottom]];
    return {
        tl: [cols[0][0], rows[0][0], cols[0][1], rows[0][1]],
        tr: [cols[1][0], rows[0][0], cols[1][1], rows[0][1]],
        bl: [cols[0][0], rows[1][0], cols[0][1], rows[1][1]],
        br: [cols[1][0], rows[1][0], cols[1][1], rows[1][1]],
        // 1 px que estica no eixo da borda
        t: [n - 1, rows[0][0], 1, rows[0][1]],
        b: [n - 1, rows[1][0], 1, rows[1][1]],
        l: [cols[0][0], n - 1, cols[0][1], 1],
        r: [cols[1][0], n - 1, cols[1][1], 1],
    };
}
