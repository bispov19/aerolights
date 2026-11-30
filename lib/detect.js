// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// detect.js — acha os controles nativos de um app nos pixels da barra dele.
//
// Por que por pixels? Num app Wayland com barra própria, o compositor só vê um
// retângulo: nem o Window Controls Overlay do Chromium/Electron nem um
// "frame: false" dizem onde estão os botões. E a posição muda com abas
// verticais, zoom, escala e tema. O que não muda é o desenho: fechar,
// minimizar e maximizar são três símbolos com o mesmo passo, um deles um traço.
//
// Módulo puro: recebe pixels, devolve números (pixels lógicos).

export const COVER_PAD = 2;     // folga em volta do que é coberto
const BUTTON_RADIUS = 14;       // o maior fundo de botão nativo (GTK: 12) + folga
const MAX_PART = 34;            // um botão nativo não passa disto
const THRESHOLDS = [8, 16, 30]; // diferença de cor que conta como desenho
const FLAT_TOLERANCE = 14;       // degradê da barra + ruído
const EDGE = 44;                // um botão sozinho: no máximo a isto da borda
const MAX_CY = 48;              // a barra fica no topo da janela

/** As cores mais comuns da faixa, agrupando tons quase iguais. */
function commonColors(img, count) {
    const seen = new Map();
    for (let y = 0; y < img.height; y += 2) {
        for (let x = 0; x < img.width; x += 2) {
            const o = y * img.stride + x * img.channels;
            if (img.channels === 4 && img.data[o + 3] < 250)
                continue;
            const [r, g, b] = [img.data[o], img.data[o + 1], img.data[o + 2]];
            const key = r >> 3 << 10 | g >> 3 << 5 | b >> 3;
            const entry = seen.get(key) ?? [0, 0, 0, 0];
            entry[0]++;
            entry[1] += r;
            entry[2] += g;
            entry[3] += b;
            seen.set(key, entry);
        }
    }
    return [...seen.values()].sort((a, b) => b[0] - a[0]).slice(0, count)
        .map(([n, r, g, b]) => [r / n, g / n, b / n]);
}

const LOCAL_WINDOW = 34;        // px lógicos para cada lado
const LOCAL_STEP = 6;

/**
 * Fundo local: em cada linha, a mediana da vizinhança. Acompanha degradês
 * (barra do GTK, login do Discord) e barras com áreas de cores diferentes
 * (Firefox, o Window Controls Overlay do Claude).
 */
function* localBackgroundSteps(img) {
    // Usado duas vezes por leitura (findControls e findFreeSlot): guarda.
    if (img.localBackground)
        return img.localBackground;
    const {width: w, height: h, data, stride, channels} = img;
    const step = Math.max(1, Math.round(LOCAL_STEP * img.scale));
    const reach = Math.round(LOCAL_WINDOW * img.scale);
    const skip = Math.max(1, Math.round(img.scale));
    const cols = Math.ceil(w / step) + 1;
    const grid = new Uint8Array(cols * h * 3);
    const bucket = [];
    for (let y = 0; y < h; y++) {
        if (y % 8 === 7)
            yield;
        for (let c = 0; c < cols; c++) {
            const cx = Math.min(w - 1, c * step);
            bucket.length = 0;
            for (let x = Math.max(0, cx - reach); x < Math.min(w, cx + reach); x += skip) {
                const o = y * stride + x * channels;
                if (channels === 4 && data[o + 3] < 250)
                    continue;
                // luminância no alto, posição embaixo: ordena num número só
                bucket.push((data[o] * 77 + data[o + 1] * 150 + data[o + 2] * 29) * 4096 + x);
            }
            if (!bucket.length)
                continue;
            bucket.sort((p, q) => p - q);
            const o = y * stride + (bucket[bucket.length >> 1] % 4096) * channels;
            const g = (y * cols + c) * 3;
            grid[g] = data[o];
            grid[g + 1] = data[o + 1];
            grid[g + 2] = data[o + 2];
        }
    }
    img.localBackground = (x, y, out) => {
        const g = (y * cols + Math.round(x / step)) * 3;
        out[0] = grid[g];
        out[1] = grid[g + 1];
        out[2] = grid[g + 2];
    };
    return img.localBackground;
}

/** Roda os passos até o fim, de uma vez. */
function finish(steps) {
    for (;;) {
        const {done, value} = steps.next();
        if (done)
            return value;
    }
}

const localBackground = img => finish(localBackgroundSteps(img));

/** Quantos dos 9 pixels em volta de (x, y) são desenho. */
function inkNear(map, w, h, x, y) {
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
            const px = x + dx, py = y + dy;
            if (px >= 0 && py >= 0 && px < w && py < h)
                n += map[py * w + px];
        }
    }
    return n;
}

/** Componentes conexos (8 vizinhos) do que difere do fundo. */
function components(img, background, threshold) {
    const {width: w, height: h, data, stride, channels} = img;
    const ink = new Uint8Array(w * h);
    const bg = [0, 0, 0];
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const o = y * stride + x * channels;
            if (channels === 4 && data[o + 3] < 250)
                continue;       // canto arredondado transparente
            background(x, y, bg);
            const d = Math.max(Math.abs(data[o] - bg[0]), Math.abs(data[o + 1] - bg[1]),
                Math.abs(data[o + 2] - bg[2]));
            ink[y * w + x] = d > threshold ? 1 : 0;
        }
    }
    const map = ink.slice();    // o preenchimento abaixo consome o `ink`
    const parts = [];
    const stack = [];
    for (let i = 0; i < ink.length; i++) {
        if (!ink[i])
            continue;
        let x1 = w, y1 = h, x2 = 0, y2 = 0;
        ink[i] = 0;
        stack.push(i);
        while (stack.length) {
            const p = stack.pop();
            const px = p % w, py = (p - px) / w;
            x1 = Math.min(x1, px);
            x2 = Math.max(x2, px);
            y1 = Math.min(y1, py);
            y2 = Math.max(y2, py);
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    const nx = px + dx, ny = py + dy;
                    if (nx < 0 || ny < 0 || nx >= w || ny >= h || !ink[ny * w + nx])
                        continue;
                    ink[ny * w + nx] = 0;
                    stack.push(ny * w + nx);
                }
            }
        }
        const s = img.scale;
        const part = {x1: x1 / s, y1: y1 / s, x2: (x2 + 1) / s, y2: (y2 + 1) / s};
        part.w = part.x2 - part.x1;
        part.h = part.y2 - part.y1;
        part.cx = (part.x1 + part.x2) / 2;
        part.cy = (part.y1 + part.y2) / 2;
        part.isInk = (u, v) => inkNear(map, w, h,
            Math.round(x1 + u * (x2 - x1)), Math.round(y1 + v * (y2 - y1)));
        parts.push(part);
    }
    return parts;
}

const isButtonSized = p => p.w <= MAX_PART && p.h <= MAX_PART && Math.max(p.w, p.h) >= 3.5;
const isSquare = p => p.w / p.h > 0.68 && p.w / p.h < 1.47;
const isDash = p => p.w >= 3.5 && p.h <= 0.45 * p.w;

/** O X de fechar: desenho no meio e nos cantos, nada no meio dos lados. */
function isCross(p) {
    const corners = [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]];
    const sides = [[0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5]];
    return isSquare(p) && p.isInk(0.5, 0.5) >= 3 && corners.every(([u, v]) => p.isInk(u, v) > 0) &&
        sides.every(([u, v]) => p.isInk(u, v) <= 2);
}

/**
 * O fundo em volta da peça é um só? Um vão entre dois círculos tem a cor dos
 * círculos dos lados e a da barra em cima: não é um botão.
 */
function onFlat(img, p) {
    const d = 1.8;
    const around = [[p.x1 - d, p.cy], [p.x2 + d - 1 / img.scale, p.cy], [p.cx, p.y1 - d], [p.cx, p.y2 + d - 1 / img.scale]]
        .map(([x, y]) => pixelAt(img, x, y));
    return around.every(c => c.every((v, i) => Math.abs(v - around[0][i]) <= FLAT_TOLERANCE));
}

/** Seta para cima (1), para baixo (-1) ou nenhuma (0): − e □ em temas como o Breeze. */
function chevron(p) {
    if (p.w < 5 || p.w > 18 || p.h < 0.35 * p.w || p.h > 0.85 * p.w)
        return 0;
    const up = p.isInk(0.5, 0) > 0 && p.isInk(0, 1) > 0 && p.isInk(1, 1) > 0 && p.isInk(0.5, 1) <= 2 &&
        p.isInk(0, 0) === 0 && p.isInk(1, 0) === 0;
    const down = p.isInk(0.5, 1) > 0 && p.isInk(0, 0) > 0 && p.isInk(1, 0) > 0 && p.isInk(0.5, 0) <= 2 &&
        p.isInk(0, 1) === 0 && p.isInk(1, 1) === 0;
    return up ? 1 : down ? -1 : 0;
}

/** Nada mais desenhado em volta: um ícone partido em pedaços não é um traço. */
const isAlone = (p, list) => !list.some(q => q !== p && Math.abs(q.cx - p.cx) < 9 && Math.abs(q.cy - p.cy) < 10);

/** O símbolo dentro de um círculo: 'dash', 'square' ou null. */
function innerGlyph(img, p) {
    const fill = pixelAt(img, p.cx, p.y1 + p.h * 0.17);
    const x1 = p.cx - p.w * 0.3, x2 = p.cx + p.w * 0.3;
    const y1 = p.cy - p.h * 0.3, y2 = p.cy + p.h * 0.3;
    const step = 1 / img.scale;
    let gx1 = Infinity, gx2 = -Infinity, gy1 = Infinity, gy2 = -Infinity;
    for (let y = y1; y <= y2; y += step) {
        for (let x = x1; x <= x2; x += step) {
            const c = pixelAt(img, x, y);
            if (Math.max(...c.map((v, i) => Math.abs(v - fill[i]))) < 24)
                continue;
            gx1 = Math.min(gx1, x);
            gx2 = Math.max(gx2, x);
            gy1 = Math.min(gy1, y);
            gy2 = Math.max(gy2, y);
        }
    }
    const w = gx2 - gx1 + step, h = gy2 - gy1 + step;
    if (!(w >= 4) || w > p.w * 0.58)
        return null;
    return h <= 0.45 * w ? 'dash' : isSquare({w, h}) ? 'square' : null;
}

/**
 * Botões estilo macOS (vermelho, amarelo, verde), com ou sem símbolo: a cor é
 * lida perto do alto do círculo, onde nenhum símbolo chega.
 */
function isTrafficLight(img, [a, b, c]) {
    const [p, q, r] = [a, b, c].map(part => pixelAt(img, part.cx, part.y1 + part.h * 0.17));
    return p[0] > p[1] + 50 && p[0] > p[2] + 50 &&
        q[0] > q[2] + 60 && q[1] > q[2] + 40 && q[0] >= q[1] - 10 &&
        r[1] > r[0] + 40 && r[1] > r[2] + 40;
}

/** Três peças são fechar/minimizar/maximizar? */
function isTriple(img, list, a, b, c) {
    const pitch = (c.cx - a.cx) / 2;
    if (pitch < 14 || pitch > 52 || Math.abs(b.cx - a.cx - pitch) > 1.8)
        return false;
    const group = [a, b, c];
    const dashes = group.filter(isDash);
    const squares = group.filter(isSquare);
    // Símbolos soltos: um traço e dois "quadrados" (x e □) do mesmo tamanho.
    if (dashes.length === 1 && squares.length === 2) {
        // Fechar fica numa ponta; sem um X de verdade ali, são outros ícones.
        return [a, c].filter(isCross).length === 1 &&
            // □ e ❐ são ocos; um vão entre círculos é cheio.
            squares.every(p => isCross(p) || p.isInk(0.5, 0.5) < 9) &&
            // O □ fica de fora: o de restaurar (❐) pode vir em dois pedaços.
            [dashes[0], [a, c].find(isCross)].every(p => isAlone(p, list) && onFlat(img, p)) &&
            Math.abs(squares[0].cy - squares[1].cy) <= 2.5 &&
            Math.abs(squares[0].w - squares[1].w) <= 5 &&
            Math.abs(dashes[0].cy - squares[0].cy) <= 9;
    }
    // Fechar numa ponta e duas setas, uma para cada lado.
    const cross = [a, c].find(isCross);
    if (cross && [a, b, c].filter(p => p !== cross).reduce((sum, p) => sum + chevron(p), 0) === 0 &&
        [a, b, c].filter(p => chevron(p) !== 0).length === 2)
        return group.every(p => isAlone(p, list) && onFlat(img, p) && Math.abs(p.cy - cross.cy) <= 4);
    // Símbolos dentro de círculos (GTK): três iguais e redondos.
    const round = p => p.w >= 11 && Math.abs(p.w - p.h) <= 2;
    const alike = group.every(round) && Math.abs(a.w - c.w) <= 1.5 && Math.abs(a.w - b.w) <= 1.5 &&
        Math.abs(a.cy - b.cy) <= 1.5 && Math.abs(a.cy - c.cy) <= 1.5;
    if (!alike || !group.every(p => onFlat(img, p)))
        return false;
    // Três ícones iguais também são "redondos" (ex.: os de layout do VS Code).
    // A prova é o traço de minimizar dentro de um, e só um, deles.
    const glyphs = group.map(p => innerGlyph(img, p));
    return glyphs.filter(g => g === 'dash').length === 1 &&
        glyphs.filter(g => g === 'square').length === 2 || isTrafficLight(img, group);
}

/**
 * Fechar, minimizar e maximizar. A assinatura é forte (o X, o traço e o
 * quadrado no mesmo passo), então não precisa estar encostada na borda: pode
 * haver uma barra lateral antes (ex.: Thunderbird). Vale a mais perto da borda.
 */
function tripleIn(img, parts, width, side) {
    const list = parts.filter(p => isButtonSized(p) && p.cy <= MAX_CY);
    const fromEdge = p => (side === 'left' ? p.cx : width - p.cx);
    for (const a of [...list].sort((p, q) => fromEdge(p) - fromEdge(q))) {
        const row = list.filter(p => Math.abs(p.cy - a.cy) <= 10 && fromEdge(p) > fromEdge(a))
            .sort((p, q) => fromEdge(p) - fromEdge(q));
        for (let i = 0; i < Math.min(row.length, 3); i++) {
            for (let j = i + 1; j < Math.min(row.length, 5); j++) {
                const triple = [a, row[i], row[j]].sort((p, q) => p.cx - q.cx);
                if (isTriple(img, parts, ...triple))
                    return triple;
            }
        }
    }
    return null;
}

/**
 * Só um ou dois botões (janela que não maximiza, ou layout do GNOME só com
 * fechar). A assinatura é fraca, então vale só encostado na borda, sem nada
 * antes, e só quando é isso que se espera da janela.
 */
function fewIn(img, parts, width, side, count) {
    const list = parts.filter(p => isButtonSized(p) && p.cy <= 34);
    const fromEdge = p => (side === 'left' ? p.cx : width - p.cx);
    const cross = list.filter(p => fromEdge(p) <= EDGE && isCross(p) && isAlone(p, parts) && onFlat(img, p))
        .find(p => !list.some(q => Math.abs(q.cy - p.cy) <= 10 && fromEdge(q) < fromEdge(p)));
    if (!cross || count === 1)
        return cross ? [cross] : null;
    const dash = list.find(p => isDash(p) && isAlone(p, parts) && Math.abs(p.cy - cross.cy) <= 9 &&
        fromEdge(p) - fromEdge(cross) >= 16 && fromEdge(p) - fromEdge(cross) <= 52);
    return dash ? [cross, dash].sort((p, q) => p.cx - q.cx) : null;
}

const flat = color => (_x, _y, out) => {
    [out[0], out[1], out[2]] = color;
};

function pixelAt(img, x, y) {
    const px = Math.min(img.width - 1, Math.max(0, Math.floor(x * img.scale)));
    const py = Math.min(img.height - 1, Math.max(0, Math.floor(y * img.scale)));
    const o = py * img.stride + px * img.channels;
    return [img.data[o], img.data[o + 1], img.data[o + 2]];
}


/**
 * O que a máscara cobre. O símbolo pode ter um fundo redondo quase da cor da
 * barra, abaixo do limiar; por isso cobrimos o botão inteiro, e não só o que
 * foi detectado. Encolhe se encostar no canto transparente da janela.
 */
function coverBounds(img, found, pitch, cy) {
    const a = found[0], c = found.at(-1);
    const height = img.height / img.scale, width = img.width / img.scale;
    const glyph = {
        x1: a.x1, x2: c.x2,
        y1: Math.min(...found.map(p => p.y1)), y2: Math.max(...found.map(p => p.y2)),
    };
    const alphaAt = (x, y) => (img.channels < 4 ? 255 : img.data[
        Math.min(img.height - 1, Math.floor(y * img.scale)) * img.stride +
        Math.min(img.width - 1, Math.floor(x * img.scale)) * 4 + 3]);
    for (let r = Math.min(BUTTON_RADIUS, pitch / 2 - 1); r > 6; r--) {
        const b = {
            x1: Math.max(0, Math.min(glyph.x1, a.cx - r)), x2: Math.min(width, Math.max(glyph.x2, c.cx + r)),
            y1: Math.max(0, Math.min(glyph.y1, cy - r)), y2: Math.min(height, Math.max(glyph.y2, cy + r)),
        };
        // Com a folga da máscara incluída.
        const l = Math.max(0, b.x1 - COVER_PAD), t = Math.max(0, b.y1 - COVER_PAD);
        const r2 = Math.min(width - 0.1, b.x2 + COVER_PAD);
        if ([[l, t], [r2, t], [l, b.y2 - 0.1], [r2, b.y2 - 0.1]]
            .every(([x, y]) => alphaAt(x, y) >= 250))
            return b;
    }
    return glyph;
}

/**
 * @param {object} img - {data, width, height, stride, channels, scale}; a faixa
 *   do topo da janela, encostada na borda `side`
 * @param {string} side - 'left' ou 'right'
 * @param {number} count - quantos botões a janela deve ter desse lado (3 = normal)
 * @returns {object|null} em px lógicos relativos à faixa: cy, pitch, bounds
 *   (o que está desenhado), area (os alvos de clique), flatX (coluna só de
 *   fundo, entre dois botões) e bg
 */
export function findControls(img, side, count = 3) {
    return finish(findControlsSteps(img, side, count));
}

/** O mesmo, em passos curtos (um `yield` entre eles): ver runSteps(). */
export function* findControlsSteps(img, side, count = 3) {
    const width = img.width / img.scale;
    const local = yield* localBackgroundSteps(img);
    yield;
    const backgrounds = [local, ...commonColors(img, 3).map(flat)];
    for (const search of count < 3 ? [tripleIn, null] : [tripleIn]) {
        for (const background of backgrounds) {
            for (const threshold of THRESHOLDS) {
                yield;
                const parts = components(img, background, threshold);
                const found = search ? search(img, parts, width, side) : fewIn(img, parts, width, side, count);
                if (!found)
                    continue;
                const result = describe(img, parts, found, side, width);
                if (isCovered(img, parts, result))
                    return result;
            }
        }
    }
    return null;
}

/**
 * A prova final, antes de mascarar:
 *  • a coluna que a máscara estica é de fundo até acima dos botões (se estiver
 *    dentro de um círculo, a cor muda ali e a máscara viraria uma faixa);
 *  • não sobra um X de fechar do lado de fora: ele é sempre o da ponta, então,
 *    se houver um antes do que foi achado, o lugar está errado.
 */
function isCovered(img, parts, c) {
    const inside = pixelAt(img, c.flatX, c.cy), above = pixelAt(img, c.flatX, Math.max(1, c.cy - BUTTON_RADIUS));
    if (inside.some((v, i) => Math.abs(v - above[i]) > FLAT_TOLERANCE))
        return false;
    const outer = p => (c.side === 'left'
        ? p.x2 < c.bounds.x1 && p.cx > c.bounds.x1 - 56
        : p.x1 > c.bounds.x2 && p.cx < c.bounds.x2 + 56);
    return !parts.some(p => outer(p) && isButtonSized(p) && Math.abs(p.cy - c.cy) <= 6 && isCross(p));
}

const LONE_PITCH = 34;          // passo suposto para um botão sozinho

function describe(img, parts, found, side, width) {
    const a = found[0], c = found.at(-1);
    const pitch = found.length > 1 ? (c.cx - a.cx) / (found.length - 1) : LONE_PITCH;
    // O traço fica abaixo do meio em vários temas: o centro vem dos outros.
    const centers = found.filter(p => !isDash(p));
    const cy = centers.reduce((sum, p) => sum + p.cy, 0) / centers.length;
    const half = Math.max(pitch / 2, 12);
    const flatX = found.length > 1 ? (a.x2 + found[1].x1) / 2
        : a.cx + (side === 'left' ? 1 : -1) * (BUTTON_RADIUS + 4);
    // O primeiro conteúdo do app depois dos controles, na mesma linha.
    const next = side === 'left'
        ? parts.filter(p => p.x1 > c.x2 + 2 && p.h >= 5 && p.h <= 48 &&
            // encostado no topo não é conteúdo, é outra área da barra
            p.y1 >= 2 && Math.abs(p.cy - cy) <= 12).map(p => p.x1) : [];
    return {
        side, pitch, cy, flatX,
        count: found.length,
        glyphWidth: Math.max(...found.map(p => p.w)),
        bg: pixelAt(img, flatX, cy),
        nextX: next.length ? Math.min(...next) : null,
        traffic: side === 'left' && found.length === 3 && found.every(isSquare) && isTrafficLight(img, found),
        glyphs: found.map(({x1, y1, x2, y2}) => ({x1, y1, x2, y2})),
        bounds: coverBounds(img, found, pitch, cy),
        area: {
            x1: Math.max(0, a.cx - pitch / 2), x2: Math.min(width, c.cx + pitch / 2),
            y1: Math.max(0, cy - half), y2: cy + half,
        },
    };
}

/**
 * Os controles achados antes ainda estão no mesmo lugar? Usado quando a busca
 * não acha nada: um diálogo do app pode só ter escurecido a barra (continuam
 * lá, com pouco contraste), ou o app pode ter mudado de layout (não estão).
 */
export function stillThere(img, old) {
    return old.glyphs.every(g => {
        let ink = 0, total = 0;
        for (let y = g.y1; y < g.y2; y += 1 / img.scale) {
            const ref = pixelAt(img, old.flatX, y);
            for (let x = g.x1; x < g.x2; x += 1 / img.scale) {
                total++;
                ink += Math.max(...pixelAt(img, x, y).map((v, i) => Math.abs(v - ref[i]))) > 4 ? 1 : 0;
            }
        }
        // Um traço enche a própria caixa; um X ou □ não. Cheio demais é outra coisa.
        const dash = g.y2 - g.y1 <= 0.45 * (g.x2 - g.x1);
        return total > 0 && ink / total > 0.08 && (dash || ink / total < 0.93);
    });
}

/**
 * Sem controles à esquerda: o primeiro espaço livre para os nossos, sem cobrir
 * nada do app (ex.: as setas ← → do Discord).
 *
 * @returns {object} {x, cy, bg}; cy é null se não houver o que alinhar
 */
export function findFreeSlot(img, {margin, gap, width, size, cy}) {
    const [bg] = commonColors(img, 1);
    if (!bg)
        return {x: margin, cy: cy ?? null, bg: null};
    // Pelo fundo local E pela cor geral: um botão do app maior que a vizinhança
    // (ex.: "Sair") passaria por fundo.
    const content = [localBackground(img), flat(bg)].flatMap(b => components(img, b, THRESHOLDS[0]));
    const parts = content.filter(isButtonSized);
    const center = cy ?? parts.filter(p => p.cy <= 40 && p.h >= 7)
        .sort((a, b) => a.cy - b.cy)[0]?.cy ?? null;
    if (center === null)
        return {x: margin, cy: null, bg};
    const row = content.filter(p => p.w >= 3 && p.w <= 150 && p.h <= 48 && p.y1 >= 1 && p.y2 > center - size && p.y1 < center + size)
        .sort((a, b) => a.x1 - b.x1);
    let x = margin;
    for (const p of row) {
        if (p.x1 < x + width + gap && p.x2 > x - gap)
            x = p.x2 + gap;
    }
    const limit = img.width / img.scale - width - gap;
    return {x: x <= limit ? x : margin, cy: center, bg};
}

/** Luminância 0..1 de uma cor [r, g, b]. */
export const luminance = ([r, g, b]) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
