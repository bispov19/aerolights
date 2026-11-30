// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// preview.js — prévia ao vivo: três janelinhas (com foco, sem foco e com o
// mouse em cima), com os botões e a sombra das opções atuais.

import GObject from 'gi://GObject';
import Gdk from 'gi://Gdk';
import Graphene from 'gi://Graphene';
import Gsk from 'gi://Gsk';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';

import {KINDS, UNFOCUSED, drawDot, drawGlyph, geometry} from '../lib/metrics.js';
import {shadowMetrics} from '../lib/shadowMath.js';

const STATES = [
    {label: 'Com foco', focused: true, hover: false},
    {label: 'Sem foco', focused: false, hover: false},
    {label: 'Mouse em cima', focused: true, hover: true},
];
const HEIGHT = 300;
const TOP = 42;
const WINDOW_HEIGHT = 178;
const GAP = 26;
const TOOLBAR = 46;             // a linha de ícones abaixo da barra
const ICON = 16;                // ícones da referência, para comparar com D

const rect = (x, y, w, h) => new Graphene.Rect().init(x, y, w, h);

function color(text) {
    const rgba = new Gdk.RGBA();
    if (!rgba.parse(text))
        rgba.parse('#8e8e93');
    return rgba;
}

export const LightsPreview = GObject.registerClass(
class AeroLightsPreview extends Gtk.Widget {
    _init(settings) {
        super._init({
            height_request: HEIGHT,
            hexpand: true,
            overflow: Gtk.Overflow.HIDDEN,
            css_classes: ['aerolights-preview'],
        });
        this._settings = settings;
        const id = settings.connect('changed', () => this.queue_draw());
        this.connect('destroy', () => settings.disconnect(id));
    }

    vfunc_snapshot(snapshot) {
        const w = (this.get_width() - GAP * (STATES.length + 1)) / STATES.length;
        STATES.forEach((state, i) => {
            const x = GAP + i * (w + GAP);
            this._drawWindow(snapshot, state, x, TOP, w, WINDOW_HEIGHT);
            const layout = this.create_pango_layout(state.label);
            layout.set_width(w * Pango.SCALE);
            layout.set_alignment(Pango.Alignment.CENTER);
            snapshot.save();
            snapshot.translate(new Graphene.Point({x, y: TOP + WINDOW_HEIGHT + 44}));
            snapshot.append_layout(layout, color('#ffffff'));
            snapshot.restore();
        });
    }

    _drawWindow(snapshot, state, x, y, w, h) {
        const s = this._settings;
        const shape = new Gsk.RoundedRect();
        shape.init_from_rect(rect(x, y, w, h), 10);

        if (s.get_boolean('shadow-enabled') && !s.get_boolean('buttons-only')) {
            const m = shadowMetrics(s.get_int('shadow-size'), s.get_int('shadow-offset'));
            const strength = s.get_int(state.focused ? 'shadow-focused' : 'shadow-unfocused') / 100;
            // O desfoque do GSK é o dobro do sigma.
            snapshot.append_outset_shadow(shape, color(`rgba(0,0,0,${strength})`),
                0, m.offset, 0, m.sigma * 2);
        }

        snapshot.push_rounded_clip(shape);
        snapshot.append_color(color('#242428'), rect(x, y, w, h));
        const g = geometry(s.get_int('button-size'));
        snapshot.append_color(color('#dce7e2'), rect(x, y, w, g.bar));
        snapshot.append_color(color('#f4faf7'), rect(x, y + g.bar, w, h - g.bar));
        this._drawToolbar(snapshot, x, y + g.bar, w);

        // O mesmo desenho do Shell (lib/metrics.js).
        const {size, pitch} = g;
        const left = x + g.left + s.get_int('offset-x');
        const top = y + g.centerY - size / 2 + s.get_int('offset-y');
        const gray = s.get_string('color-unfocused') || UNFOCUSED.light;
        KINDS.forEach((kind, i) => {
            const fill = state.focused ? s.get_string(`color-${kind}`) : gray;
            const cr = snapshot.append_cairo(rect(left + i * pitch, top, size, size));
            cr.translate(left + i * pitch, top);
            drawDot(cr, size, fill);
            if (state.hover)
                drawGlyph(cr, size, kind);
            cr.$dispose();
        });
        snapshot.pop();
    }

    /** ← → ⟳ de 16 px, como na imagem de referência. */
    _drawToolbar(snapshot, x, y, w) {
        const cr = snapshot.append_cairo(rect(x, y, w, TOOLBAR));
        cr.setLineWidth(1.6);
        const cy = y + TOOLBAR / 2;
        const arrow = (ax, dir, alpha) => {
            cr.setSourceRGBA(0.15, 0.25, 0.22, alpha);
            cr.moveTo(ax - dir * ICON / 2, cy);
            cr.lineTo(ax + dir * ICON / 2, cy);
            cr.moveTo(ax + dir * (ICON / 2 - 7), cy - 7);
            cr.lineTo(ax + dir * ICON / 2, cy);
            cr.lineTo(ax + dir * (ICON / 2 - 7), cy + 7);
            cr.stroke();
        };
        arrow(x + 30, -1, 1);
        arrow(x + 78, 1, 0.45);
        cr.setSourceRGBA(0.15, 0.25, 0.22, 1);
        cr.arc(x + 126, cy, 7, 0.3, 5.4);
        cr.stroke();
        cr.$dispose();
    }
});
