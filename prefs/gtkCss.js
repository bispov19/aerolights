// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// gtkCss.js — o bloco que o assistente põe no gtk.css do usuário.
//
// Ele transforma os botões nativos do GTK nos mesmos círculos, no mesmo lugar
// em que o AeroLights desenha os dele. Assim o app reserva o espaço certo e,
// se a extensão for desligada, os botões continuam lá e funcionando.

const BEGIN = '/* >>> AeroLights >>> (gerenciado pelo AeroLights; não edite) */';
const END = '/* <<< AeroLights <<< */';

/** @param {object} o - size, spacing, close, minimize, maximize, unfocused */
export function cssBlock(o, gtkVersion) {
    const button = gtkVersion === 4
        ? kind => `windowcontrols.start > button.${kind}`
        : kind => `headerbar button.titlebutton.${kind}`;
    const all = ['close', 'minimize', 'maximize'].map(button).join(', ');
    const inner = gtkVersion === 4
        ? ['close', 'minimize', 'maximize'].map(k => `${button(k)} > image`).join(', ')
        : all;
    const lines = [BEGIN];
    if (gtkVersion === 4) {
        lines.push(
            // 14 px da borda: 6 do headerbar + 8 daqui (GTK_CSS_X).
            `windowcontrols.start:not(.empty) { border-spacing: ${o.spacing}px; margin: 0 8px; }`);
    }
    lines.push(
        `${all} { min-width: ${o.size}px; min-height: ${o.size}px; padding: 0; ` +
            `margin: 0${gtkVersion === 3 ? ` ${Math.floor(o.spacing / 2)}px` : ''}; ` +
            'background: none; border: none; box-shadow: none; }',
        `${inner} { min-width: ${o.size}px; min-height: ${o.size}px; padding: 0; ` +
            'border-radius: 9999px; border: none; box-shadow: none; color: transparent; ' +
            `-gtk-icon-shadow: none;${gtkVersion === 4 ? ` -gtk-icon-size: ${o.size}px;` : ''} }`);
    for (const kind of ['close', 'minimize', 'maximize']) {
        const target = gtkVersion === 4 ? `${button(kind)} > image` : button(kind);
        lines.push(`${target} { background: ${o[kind]}; }`,
            `${target.replace('button.', 'button:backdrop.')} { background: ${o.unfocused}; }`);
    }
    lines.push(END);
    return lines.join('\n');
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
