// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// trafficLights.js — o grupo dos três botões de UMA janela.
//
// O grupo é filho do window actor, então anda, encolhe e se deforma junto
// com a janela. O grupo em si não é reativo: só os botões recebem o mouse.
// O resto da barra continua sendo do app (arrastar, clicar, rolar).
//
// A área de clique de cada botão é um pouco maior que o círculo e encosta
// na do vizinho; por isso o hover não pisca ao passar de um para o outro.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

export const KINDS = ['close', 'minimize', 'maximize'];

const MAX_PAD = 4;              // folga da área de clique em volta do círculo
const HOVER_GRACE_MS = 60;      // ao sair de um botão, espera o vizinho
const FADE_MS = 120;

/** Desenha o símbolo (x, −, +) no meio de uma área quadrada. */
function drawGlyph(cr, kind, size) {
    const c = size / 2;
    const r = size * (kind === 'close' ? 0.2 : 0.26);
    cr.setSourceRGBA(0, 0, 0, 0.55);
    cr.setLineWidth(Math.max(1, size * 0.1));
    cr.setLineCap(1);   // pontas redondas
    if (kind === 'close') {
        cr.moveTo(c - r, c - r);
        cr.lineTo(c + r, c + r);
        cr.moveTo(c + r, c - r);
        cr.lineTo(c - r, c + r);
    } else {
        cr.moveTo(c - r, c);
        cr.lineTo(c + r, c);
        if (kind === 'maximize') {
            cr.moveTo(c, c - r);
            cr.lineTo(c, c + r);
        }
    }
    cr.stroke();
}

const Light = GObject.registerClass(
class AeroLightsLight extends St.Button {
    _init(kind) {
        super._init({
            reactive: true,
            track_hover: true,
            can_focus: false,
            button_mask: St.ButtonMask.ONE,
            accessible_name: {close: 'Fechar', minimize: 'Minimizar', maximize: 'Maximizar'}[kind],
        });
        this.kind = kind;
        this._stack = new St.Widget({layout_manager: new Clutter.FixedLayout()});
        this._dot = new St.Widget();
        this._glyph = new St.DrawingArea({opacity: 0});
        this._glyph.connect('repaint', area => {
            const cr = area.get_context();
            drawGlyph(cr, kind, area.get_surface_size()[0]);
            cr.$dispose();
        });
        this._stack.add_child(this._dot);
        this._stack.add_child(this._glyph);
        this.set_child(this._stack);
        // Cursor pressionando: escurece um pouco, como no macOS.
        this.connect('notify::pressed', () => this._syncPressed());
    }

    resize(size, pad) {
        this.set_size(size + 2 * pad.x, size + 2 * pad.y);
        this._stack.set_size(size + 2 * pad.x, size + 2 * pad.y);
        for (const actor of [this._dot, this._glyph]) {
            actor.set_position(pad.x, pad.y);
            actor.set_size(size, size);
        }
        this._radius = size / 2;
        this._glyph.queue_repaint();
        this._restyle();
    }

    set color(color) {
        if (this._color === color)
            return;
        this._color = color;
        this._restyle();
    }

    _restyle() {
        if (!this._color || !this._radius)
            return;
        this._dot.set_style(`background-color: ${this._color};` +
            `border-radius: ${this._radius}px;` +
            'border: 1px solid rgba(0,0,0,0.14);' +
            `transition-duration: ${FADE_MS}ms;`);
    }

    showGlyph(visible) {
        this._glyph.remove_all_transitions();
        this._glyph.ease({
            opacity: visible ? 255 : 0,
            duration: FADE_MS,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
    }

    _syncPressed() {
        this._dot.opacity = this.pressed ? 190 : 255;
    }
});

export const TrafficLights = GObject.registerClass({
    Signals: {
        'activated': {param_types: [GObject.TYPE_STRING]},
        // Etapa 2: o menu de encaixe do botão verde vai ouvir este sinal.
        'zoom-hover': {param_types: [GObject.TYPE_BOOLEAN]},
    },
}, class AeroLightsGroup extends St.Widget {
    _init() {
        super._init({
            name: 'aerolights-buttons',
            layout_manager: new Clutter.FixedLayout(),
            reactive: false,
        });
        this._hovered = false;
        this._graceId = 0;
        this._enabledKinds = new Set(KINDS);
        this.lights = KINDS.map(kind => {
            const light = new Light(kind);
            light.connect('clicked', () => this.emit('activated', kind));
            light.connect('notify::hover', () => {
                this._syncHover();
                if (kind === 'maximize')
                    this.emit('zoom-hover', light.hover);
            });
            this.add_child(light);
            return light;
        });
        this.connect('destroy', () => this._cancelGrace());
    }

    /** Distância entre o canto do grupo e o primeiro círculo. */
    get pad() {
        return this._pad ?? {x: 0, y: 0};
    }

    setLayout({size, spacing}) {
        this._pad = {x: Math.min(MAX_PAD, spacing / 2), y: MAX_PAD};
        this.lights.forEach((light, i) => {
            light.resize(size, this._pad);
            light.set_position(i * (size + spacing), 0);
        });
        this.set_size(3 * size + 2 * spacing + 2 * this._pad.x, size + 2 * this._pad.y);
    }

    /** @param {object} colors - close, minimize, maximize, unfocused */
    setColors(colors) {
        this._colors = colors;
        this._syncColors();
    }

    setFocused(focused) {
        if (this._focused === focused)
            return;
        this._focused = focused;
        this._syncColors();
    }

    /** Ações que a janela não permite ficam cinza e não recebem clique. */
    setAvailable(kinds) {
        this._enabledKinds = kinds;
        for (const light of this.lights)
            light.reactive = kinds.has(light.kind);
        this._syncColors();
    }

    /** A janela está fechando: fica como está, mas não recebe mais cliques. */
    freeze() {
        for (const light of this.lights)
            light.reactive = false;
    }

    _syncColors() {
        if (!this._colors)
            return;
        for (const light of this.lights) {
            // Como no macOS, o hover acende os botões de uma janela sem foco.
            const lit = (this._focused || this._hovered) && this._enabledKinds.has(light.kind);
            light.color = lit ? this._colors[light.kind] : this._colors.unfocused;
        }
    }

    _syncHover() {
        this._cancelGrace();
        if (this.lights.some(light => light.hover)) {
            this._setHovered(true);
            return;
        }
        this._graceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, HOVER_GRACE_MS, () => {
            this._graceId = 0;
            this._setHovered(false);
            return GLib.SOURCE_REMOVE;
        });
    }

    _cancelGrace() {
        if (this._graceId)
            GLib.source_remove(this._graceId);
        this._graceId = 0;
    }

    _setHovered(hovered) {
        if (this._hovered === hovered)
            return;
        this._hovered = hovered;
        for (const light of this.lights)
            light.showGlyph(hovered && this._enabledKinds.has(light.kind));
        this._syncColors();
    }
});
