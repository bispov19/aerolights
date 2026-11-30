// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// Sorteia barras de título (cores, tamanhos, escalas, ícones do app em volta) e
// confere se a detecção acha os controles no lugar certo e, sem controles, não
// acha nada. Sorteio com semente fixa: sempre as mesmas barras.
// Uso: gjs -m fuzz.js <raiz> [quantas] [pasta para salvar as falhas]

import Gdk from 'gi://Gdk?version=4.0';
import Cairo from 'cairo';
import System from 'system';

const [ROOT, COUNT = '1500', SAVE] = ARGV;
const {findControls} = await import(`file://${ROOT}/lib/detect.js`);

let seed = 20261130;
const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
};
const between = (a, b) => a + random() * (b - a);
const pick = list => list[Math.floor(random() * list.length)];
const gray = v => [v, v + between(-0.01, 0.02), v + between(0, 0.03)].map(c => Math.min(1, Math.max(0, c)));

const ICONS = {
    search(cr, x, y, s) {
        cr.newPath();
        cr.arc(x - s * 0.1, y - s * 0.1, s * 0.33, 0, 6.3);
        cr.moveTo(x + s * 0.18, y + s * 0.18);
        cr.lineTo(x + s * 0.5, y + s * 0.5);
        cr.stroke();
    },
    menu(cr, x, y, s) {
        for (const d of [-0.32, 0, 0.32]) {
            cr.moveTo(x - s * 0.45, y + d * s);
            cr.lineTo(x + s * 0.45, y + d * s);
        }
        cr.stroke();
    },
    arrow(cr, x, y, s) {
        cr.moveTo(x + s * 0.2, y - s * 0.45);
        cr.lineTo(x - s * 0.25, y);
        cr.lineTo(x + s * 0.2, y + s * 0.45);
        cr.stroke();
    },
    plus(cr, x, y, s) {
        cr.moveTo(x - s * 0.45, y);
        cr.lineTo(x + s * 0.45, y);
        cr.moveTo(x, y - s * 0.45);
        cr.lineTo(x, y + s * 0.45);
        cr.stroke();
    },
    panel(cr, x, y, s) {
        cr.rectangle(x - s * 0.5, y - s * 0.42, s, s * 0.84);
        cr.moveTo(x - s * 0.15, y - s * 0.42);
        cr.lineTo(x - s * 0.15, y + s * 0.42);
        cr.stroke();
    },
    dots(cr, x, y, s) {
        for (const d of [-0.36, 0, 0.36]) {
            cr.newPath();
            cr.arc(x + d * s, y, s * 0.09, 0, 6.3);
            cr.fill();
        }
    },
    text(cr, x, y, s) {
        cr.setFontSize(s);
        cr.moveTo(x - s, y + s * 0.35);
        cr.showText(pick(['Abrir', 'Arquivo', 'Home', 'xX-', 'Novo']));
    },
};

function makeBar() {
    const scale = pick([1, 1.25, 4 / 3, 1.5, 2, 2]);
    const light = random() < 0.4;
    const bar = gray(light ? between(0.8, 1) : between(0, 0.3));
    const below = gray(random() < 0.5 ? between(0, 0.35) : between(0.7, 1));
    const ink = gray(light ? between(0, 0.35) : between(0.6, 1));
    const height = between(32, 64);
    const cy = Math.min(height / 2, 40);
    return {scale, light, bar, below, ink, height, cy, side: pick(['left', 'left', 'right'])};
}

function drawBase(b) {
    const [w, h] = [Math.round(220 * b.scale), Math.round(72 * b.scale)];
    const surface = new Cairo.ImageSurface(Cairo.Format.ARGB32, w, h);
    const cr = new Cairo.Context(surface);
    cr.scale(b.scale, b.scale);
    cr.setSourceRGB(...b.below);
    cr.paint();
    // Um degradê leve na barra, como nos temas GTK.
    const grade = pick([0, 0, 0.03]);
    for (let y = 0; y < b.height; y++) {
        cr.setSourceRGB(...b.bar.map(c => Math.min(1, c + grade * (1 - y / b.height))));
        cr.rectangle(0, y, 220, Math.min(1.5, b.height - y));
        cr.fill();
    }
    return {surface, cr, w, h};
}

function toImage({surface, cr, w, h}, scale) {
    cr.$dispose();
    const p = Gdk.pixbuf_get_from_surface(surface, 0, 0, w, h);
    return {data: p.read_pixel_bytes().toArray(), width: w, height: h, stride: p.rowstride, channels: p.n_channels, scale, pixbuf: p};
}

/** Controles nativos + conteúdo do app. */
function withControls(b) {
    const base = drawBase(b);
    const {cr} = base;
    const circles = random() < 0.55;
    const diameter = circles ? between(18, 28) : 0;
    const pitch = circles ? between(Math.max(28, diameter + 5), diameter + 22) : between(26, 46);
    const glyph = between(8, Math.min(12, circles ? diameter * 0.55 : 12));
    const inset = random() < 0.2 ? between(30, 60) : 0;
    const first = inset + between(Math.max(13, diameter / 2 + 2), 26);
    const line = between(1.1, 2.2);
    const fill = b.bar.map(c => c + (b.light ? -1 : 1) * between(0.05, 0.12));
    const sign = b.side === 'left' ? x => x : x => 220 - x;
    if (inset) {
        cr.setSourceRGB(...b.bar.map(c => Math.max(0, c - 0.06)));
        cr.rectangle(b.side === 'left' ? 0 : 220 - inset, 0, inset, 72);
        cr.fill();
        cr.setSourceRGB(0.2, 0.5, 0.9);
        cr.rectangle(sign(inset / 2) - inset * 0.33, 8, inset * 0.66, inset * 0.66);
        cr.fill();
    }
    const order = pick([['x', '-', 'o'], ['x', 'o', '-'], ['x', '-', 'o']]);
    const restore = random() < 0.3;     // janela maximizada: ❐
    const centers = [];
    order.forEach((kind, i) => {
        const x = sign(first + i * pitch);
        centers.push(x);
        if (circles) {
            cr.setSourceRGB(...fill);
            cr.arc(x, b.cy, diameter / 2, 0, 6.3);
            cr.fill();
        }
        cr.setSourceRGB(...b.ink);
        cr.setLineWidth(line);
        const r = glyph / 2;
        if (kind === 'x') {
            cr.moveTo(x - r, b.cy - r);
            cr.lineTo(x + r, b.cy + r);
            cr.moveTo(x + r, b.cy - r);
            cr.lineTo(x - r, b.cy + r);
        } else if (kind === '-') {
            const y = b.cy + pick([0, r * 0.7]);
            cr.moveTo(x - r, y);
            cr.lineTo(x + r, y);
        } else if (restore) {
            cr.rectangle(x - r, b.cy - r * 0.35, r * 1.3, r * 1.3);
            cr.moveTo(x - r * 0.35, b.cy - r * 0.5);
            cr.lineTo(x - r * 0.35, b.cy - r);
            cr.lineTo(x + r, b.cy - r);
            cr.lineTo(x + r, b.cy + r * 0.35);
            cr.lineTo(x + r * 0.5, b.cy + r * 0.35);
        } else {
            cr.rectangle(x - r * 0.9, b.cy - r * 0.9, glyph * 0.9, glyph * 0.9);
        }
        cr.stroke();
    });
    let x = first + 2 * pitch + between(diameter / 2 + 24, 56);
    while (x < 205 && random() < 0.75) {
        cr.setSourceRGB(...b.ink);
        cr.setLineWidth(1.6);
        const icon = pick(Object.keys(ICONS));
        ICONS[icon](cr, sign(icon === 'text' ? x + (b.side === 'left' ? 12 : 60) : x), b.cy, between(12, 17));
        x += between(30, 60);
    }
    return {img: toImage(base, b.scale), cy: b.cy, pitch, cx: Math.min(...centers), circles, diameter, inset};
}

/** Só conteúdo do app: nada deve ser achado. */
function withoutControls(b) {
    const base = drawBase(b);
    const {cr} = base;
    const step = between(26, 46);
    for (let x = between(12, 40); x < 208; x += random() < 0.6 ? step : between(24, 60)) {
        cr.setLineWidth(between(1.2, 2));
        if (random() < 0.3) {
            cr.setSourceRGB(...b.bar.map(c => c + (b.light ? -0.08 : 0.08)));
            cr.arc(x, b.cy, between(11, 15), 0, 6.3);
            cr.fill();
        }
        cr.setSourceRGB(...b.ink);
        ICONS[pick(Object.keys(ICONS))](cr, x, b.cy, between(11, 18));
    }
    return {img: toImage(base, b.scale)};
}

const stats = {certo: 0, perdido: 0, ERRADO: 0, 'falso positivo': 0, 'nada (certo)': 0};
const report = (kind, i, t, found) => {
    stats[kind]++;
    if (SAVE && ['perdido', 'ERRADO', 'falso positivo'].includes(kind) && stats[kind] <= 12) {
        t.img.pixbuf.savev(`${SAVE}/${kind.split(' ')[0]}-${i}.png`, 'png', [], []);
        print(kind, i, `escala ${t.img.scale.toFixed(2)} passo ${t.pitch?.toFixed(1)} cx ${t.cx?.toFixed(1)} círculo ${t.diameter?.toFixed(1)} recuo ${t.inset?.toFixed(0)}`,
            found ? `achou cy ${found.cy} passo ${found.pitch} x1 ${found.area.x1}` : '');
    }
};
for (let i = 0; i < Number(COUNT); i++) {
    const b = makeBar();
    if (i % 4 === 3) {
        const t = withoutControls(b);
        const found = findControls(t.img, 'left') ?? findControls(t.img, 'right');
        report(found ? 'falso positivo' : 'nada (certo)', i, t, found);
        continue;
    }
    const t = withControls(b);
    const found = findControls(t.img, b.side);
    if (!found)
        report('perdido', i, t);
    else if (Math.abs(found.pitch - t.pitch) < 1.6 && Math.abs(found.cy - t.cy) < 1.6 &&
        Math.abs(found.flatX - (t.cx + t.pitch / 2)) < 3.5)
        report('certo', i, t);
    else
        report('ERRADO', i, t, found);
}
print(JSON.stringify(stats));
const total = stats.certo + stats.perdido + stats.ERRADO;
// Errar é pior que não achar: errado e falso positivo não são tolerados.
const ok = stats.ERRADO === 0 && stats['falso positivo'] === 0 && stats.perdido / total < 0.02;
print(ok ? 'PASS' : 'FAIL', `sorteio de ${COUNT} barras: ${(100 * stats.certo / total).toFixed(1)}% achados`);
System.exit(ok ? 0 : 1);
