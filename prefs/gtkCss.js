// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// gtkCss.js — o bloco do gtk.css: os mesmos botões, desenhados pelo próprio GTK.
//
// Com ele o AeroLights não põe overlay nos apps GTK (ver lib/strategy.js). O
// app centra os botões no cabeçalho dele, e continuam funcionando mesmo com a
// extensão desligada. Medidas e cores vêm de lib/metrics.js.

import {KINDS, MARGIN, UNFOCUSED, borderOf} from '../lib/metrics.js';

const BEGIN = '/* >>> AeroLights >>> (gerenciado pelo AeroLights; não edite) */';
const END = '/* <<< AeroLights <<< */';

/** Pasta dos símbolos, ao lado do gtk.css (um Flatpak com acesso também a lê). */
export const GLYPH_DIR = 'aerolights';

// O que o GTK já põe antes do primeiro botão, medido sem nenhuma margem nossa.
const GTK4_HEADERBAR_INSET = 6;     // padding do headerbar (Adwaita)
const GTK4_FRAME_INSET = 4;         // moldura das janelas X11 (mutter-x11-frames)
const GTK3_HEADERBAR_INSET = 6;
const GTK3_BOX_SPACING = 6;         // fixo no código do GTK3

const url = kind => `url("${GLYPH_DIR}/${kind}.svg")`;
const dot = (fill, border) => `background-color: ${fill}; box-shadow: inset 0 0 0 0.5px ${border};`;

function gtk4(o) {
    const button = kind => `windowcontrols.start > button.${kind}`;
    const image = kind => `${button(kind)} > image`;
    const all = KINDS.map(button).join(', ');
    const images = KINDS.map(image).join(', ');
    const lines = [
        `windowcontrols.start:not(.empty) { border-spacing: ${o.gap}px; padding: 0; ` +
            `margin: 0 ${MARGIN}px 0 ${MARGIN - GTK4_HEADERBAR_INSET}px; }`,
        '.default-decoration windowcontrols.start:not(.empty) { ' +
            `margin-left: ${MARGIN - GTK4_FRAME_INSET}px; }`,
        `${all} { min-width: ${o.size}px; min-height: ${o.size}px; padding: 0; margin: 0; ` +
            'border: none; background: none; box-shadow: none; outline: none; }',
        `${images} { min-width: ${o.size}px; min-height: ${o.size}px; padding: 0; margin: 0; ` +
            `border: none; border-radius: 9999px; color: transparent; -gtk-icon-size: ${o.size}px; ` +
            '-gtk-icon-shadow: none; background: none; background-repeat: no-repeat; ' +
            'background-position: center; background-size: 100% 100%; transition: none; }',
    ];
    for (const kind of KINDS) {
        lines.push(
            `${image(kind)} { ${dot(o[kind], borderOf(o[kind]))} }`,
            `${button(kind)}:backdrop > image { ${dot(o.grayLight, borderOf(o.grayLight))} }`);
    }
    lines.push('@media (prefers-color-scheme: dark) {');
    for (const kind of KINDS)
        lines.push(`  ${button(kind)}:backdrop > image { ${dot(o.grayDark, borderOf(o.grayDark))} }`);
    lines.push('}');
    // Mouse no GRUPO: os três símbolos, e a cor mesmo sem foco.
    for (const kind of KINDS) {
        lines.push(
            `windowcontrols.start:hover > button.${kind} > image, ` +
            `windowcontrols.start:hover > button.${kind}:backdrop > image ` +
            `{ ${dot(o[kind], borderOf(o[kind]))} background-image: ${url(kind)}; }`,
            `${button(kind)}:active > image { filter: brightness(0.75); }`);
    }
    return lines;
}

function gtk3(o) {
    // O GTK3 não sabe do hover do grupo (a caixa não recebe esse estado): o
    // símbolo aparece só no botão sob o mouse. O espaço entre botões é fixo no
    // código dele (6 px); o resto vem de margens.
    const button = kind => `headerbar .titlebutton.${kind}`;
    const all = KINDS.map(button).join(', ');
    const images = KINDS.map(k => `${button(k)} image`).join(', ');
    const side = (o.gap - GTK3_BOX_SPACING) / 2;
    // Um cinza só serve para claro e escuro misturando as cores do tema: dá
    // #CECECE no Adwaita claro e #4D4D4D no escuro.
    const gray = o.customGray ? o.grayLight
        : 'shade(mix(@theme_bg_color, @theme_fg_color, 0.15), 0.954)';
    const lines = [
        `${all} { min-width: ${o.size}px; min-height: ${o.size}px; padding: 0; ` +
            `margin: 0 ${side}px; border: none; border-radius: 9999px; outline: none; ` +
            'text-shadow: none; -gtk-icon-shadow: none; transition: none; }',
        // O ícone de 16 px não pode alargar o botão.
        `${images} { color: transparent; min-width: 0; min-height: 0; ` +
            `margin: ${(o.size - 16) / 2}px; -gtk-icon-transform: scale(0); }`,
        `${button('close')} { margin-left: ${MARGIN - GTK3_HEADERBAR_INSET}px; }`,
    ];
    for (const kind of KINDS) {
        const fill = `background: none; ${dot(o[kind], borderOf(o[kind]))}`;
        lines.push(
            `${button(kind)}, ${button(kind)}:active { ${fill} }`,
            `${button(kind)}:backdrop { background: none; background-color: ${gray}; ` +
                `box-shadow: inset 0 0 0 0.5px shade(${gray}, 0.88); }`,
            `${button(kind)}:hover { ${fill} background-image: ${url(kind)}; ` +
                'background-size: 100% 100%; background-repeat: no-repeat; }');
    }
    return lines;
}

/**
 * @param {object} o - size, gap, close, minimize, maximize e gray ('' = automático)
 * @param {number} version - 3 ou 4
 */
export function cssBlock(o, version) {
    const full = {
        ...o,
        customGray: !!o.gray,
        grayLight: o.gray || UNFOCUSED.light,
        grayDark: o.gray || UNFOCUSED.dark,
    };
    return [BEGIN, ...version === 4 ? gtk4(full) : gtk3(full), END].join('\n');
}

export const hasBlock = text => text.includes(BEGIN);

export function removeBlock(text) {
    const start = text.indexOf(BEGIN);
    if (start < 0)
        return text;
    const end = text.indexOf(END, start);
    const after = end < 0 ? '' : text.slice(end + END.length).replace(/^\n/, '');
    return text.slice(0, start).replace(/\n\n$/, '\n') + after;
}

export function withBlock(text, block) {
    const clean = removeBlock(text);
    return `${clean}${clean && !clean.endsWith('\n') ? '\n' : ''}${clean ? '\n' : ''}${block}\n`;
}
