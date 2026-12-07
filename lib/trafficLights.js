// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// trafficLights.js — o grupo dos três botões de UMA janela (o único
// renderizador do overlay; medidas e desenho vêm do metrics.js).
//
// O grupo é filho do window actor, então anda, encolhe e se deforma junto com
// a janela. Ele não é reativo: só os botões recebem o mouse. A área de clique
// de cada um encosta na do vizinho, então o hover não pisca entre eles.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {HIT_PAD, KINDS, drawDot, drawGlyph} from './metrics.js';

const HOVER_GRACE_MS = 60;      // tolerância ao passar de um botão ao outro
const FADE_MS = 120;
const LABELS = {close: 'Fechar', minimize: 'Minimizar', maximize: 'Maximizar'};

const Light = GObject.registerClass(
class AeroLightsLight extends St.Button {
    _init(kind) {
        super._init({
            reactive: true,
            track_hover: true,
            can_focus: false,
            button_mask: St.ButtonMask.PRIMARY,
            accessible_name: LABELS[kind],
        });
        this.kind = kind;
        this._fill = '#000000';
        this._gray = '#000000';
        // O desenho NÃO é filho do botão: o St.Button alinha o filho em px
        // lógicos inteiros, o que desloca meio pixel físico em escala
        // fracionada. Ele vai direto no grupo; o botão é só a área de clique.
        this.visual = new Clutter.Actor({layout_manager: new Clutter.FixedLayout()});
        const layer = draw => {
            const area = new St.DrawingArea();
            area.connect('repaint', () => {
                const cr = area.get_context();
                draw(cr, area.get_surface_size()[0]);
                cr.$dispose();
            });
            this.visual.add_child(area);
            return area;
        };
        // Cinza embaixo, cor por cima e o símbolo: mudar de estado só anima
        // opacidade, sem redesenhar.
        this._grayArea = layer((cr, size) => drawDot(cr, size, this._gray));
        this._colorArea = layer((cr, size) => drawDot(cr, size, this._fill));
        this._glyph = layer((cr, size) => drawGlyph(cr, size, kind));
        this._glyph.opacity = 0;
        this.connect('notify::pressed', () => (this.visual.opacity = this.pressed ? 185 : 255));
    }

    setGeometry(x, size, pitch, pad) {
        const width = pitch, height = size + 2 * pad;
        this.set_position(x, 0);
        this.set_size(width, height);
        this.visual.set_position(x + (pitch - size) / 2, pad);
        this.visual.set_size(size, size);
        for (const area of [this._grayArea, this._colorArea, this._glyph]) {
            area.set_size(size, size);
            area.queue_repaint();
        }
    }

    setColors(fill, gray) {
        if (this._fill === fill && this._gray === gray)
            return;
        this._fill = fill;
        this._gray = gray;
        this._colorArea.queue_repaint();
        this._grayArea.queue_repaint();
    }

    setLit(lit) {
        this._fade(this._colorArea, lit);
    }

    showGlyph(visible) {
        this._fade(this._glyph, visible);
    }

    _fade(area, visible) {
        const opacity = visible ? 255 : 0;
        area.remove_all_transitions();
        if (area.opacity !== opacity)
            area.ease({opacity, duration: FADE_MS, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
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
        this._aeroOwned = true;
        this._hovered = false;
        this._focused = null;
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
            this.add_child(light.visual);
            this.add_child(light);
            return light;
        });
        this.connect('destroy', () => this._cancelGrace());
    }

    /** Do canto do grupo até o canto do primeiro círculo. */
    get inset() {
        return {x: (this._pitch - this._size) / 2, y: HIT_PAD};
    }

    /**
     * Ordem da esquerda para a direita. À direita da barra o natural é
     * minimizar, maximizar, fechar: o fechar fica na ponta, como o do app.
     */
    setSide(side) {
        const order = side === 'right' ? ['minimize', 'maximize', 'close'] : KINDS;
        if (this._order?.join() === order.join())
            return;
        this._order = order;
        this._layout();
    }

    _layout() {
        if (!this._size)
            return;
        const order = this._order ?? KINDS;
        for (const light of this.lights)
            light.setGeometry(order.indexOf(light.kind) * this._pitch, this._size, this._pitch, HIT_PAD);
    }

    setGeometry(size, pitch) {
        if (this._size === size && this._pitch === pitch)
            return;
        this._size = size;
        this._pitch = pitch;
        this._layout();
        this.set_size(3 * pitch, size + 2 * HIT_PAD);
    }

    setColors(colors, gray) {
        for (const light of this.lights)
            light.setColors(colors[light.kind], gray);
    }

    setFocused(focused) {
        if (this._focused === focused)
            return;
        this._focused = focused;
        this._syncLit();
    }

    /** Ações que a janela não permite ficam cinza e não recebem clique. */
    setAvailable(kinds) {
        this._enabledKinds = kinds;
        for (const light of this.lights)
            light.reactive = kinds.has(light.kind);
        this._syncLit();
    }

    /** A janela está fechando: fica como está, mas não recebe mais cliques. */
    freeze() {
        for (const light of this.lights)
            light.reactive = false;
    }

    _syncLit() {
        for (const light of this.lights)
            light.setLit((this._focused || this._hovered) && this._enabledKinds.has(light.kind));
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
        this._syncLit();
    }
});
