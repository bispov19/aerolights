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

import {DEFAULT_HEADER, KINDS, UNFOCUSED, borderOf, drawDot, drawGlyph} from '../lib/metrics.js';
import {shadowMetrics} from '../lib/shadowMath.js';

const STATES = [
    {label: 'Com foco', focused: true, hover: false},
    {label: 'Sem foco', focused: false, hover: false},
    {label: 'Mouse em cima', focused: true, hover: true},
];
const HEIGHT = 250;
const TOP = 42;
const WINDOW_HEIGHT = 128;
const GAP = 34;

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

        if (s.get_boolean('shadow-enabled')) {
            const m = shadowMetrics(s.get_int('shadow-size'), s.get_int('shadow-offset'));
            const strength = s.get_int(state.focused ? 'shadow-focused' : 'shadow-unfocused') / 100;
            // O desfoque do GSK é o dobro do sigma.
            snapshot.append_outset_shadow(shape, color(`rgba(0,0,0,${strength})`),
                0, m.offset, 0, m.sigma * 2);
        }

        snapshot.push_rounded_clip(shape);
        snapshot.append_color(color('#242428'), rect(x, y, w, h));
        snapshot.append_color(color('#34343a'), rect(x, y, w, DEFAULT_HEADER));

        // O mesmo desenho do Shell (lib/metrics.js).
        const size = s.get_int('button-size');
        const pitch = size + s.get_int('button-spacing');
        const left = x + s.get_int('margin-x') + s.get_int('offset-x');
        const top = y + (DEFAULT_HEADER - size) / 2 + s.get_int('offset-y');
        const gray = s.get_string('color-unfocused') || UNFOCUSED.dark;
        KINDS.forEach((kind, i) => {
            const fill = state.focused ? s.get_string(`color-${kind}`) : gray;
            const cr = snapshot.append_cairo(rect(left + i * pitch, top, size, size));
            cr.translate(left + i * pitch, top);
            drawDot(cr, size, fill, borderOf(fill));
            if (state.hover)
                drawGlyph(cr, size, kind);
            cr.$dispose();
        });
        snapshot.pop();
    }
});
