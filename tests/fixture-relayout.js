// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// App com barra própria que, depois de abrir, ganha uma barra lateral e empurra
// os controles (como o Thunderbird). Argumento: segundos até mudar.
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';

Gtk.init();
let inset = 0;
const win = new Gtk.Window({title: 'AL relayout', default_width: 900, default_height: 560, decorated: false});
const area = new Gtk.DrawingArea({hexpand: true, vexpand: true});
area.set_draw_func((_a, cr, w, h) => {
    cr.setSourceRGB(0.17, 0.17, 0.19);
    cr.paint();
    if (inset) {
        cr.setSourceRGB(0.08, 0.08, 0.09);
        cr.rectangle(0, 0, inset, h);
        cr.fill();
        cr.setSourceRGB(0.2, 0.52, 0.89);
        cr.rectangle(7, 9, 30, 30);
        cr.fill();
    }
    cr.setSourceRGB(0.9, 0.9, 0.9);
    cr.setLineWidth(1.6);
    const [x, y] = [inset + 23, 23];
    cr.moveTo(x - 5, y - 5);
    cr.lineTo(x + 5, y + 5);
    cr.moveTo(x + 5, y - 5);
    cr.lineTo(x - 5, y + 5);
    cr.moveTo(x + 32, y + 3);
    cr.lineTo(x + 42, y + 3);
    cr.rectangle(x + 69, y - 5, 10, 10);
    cr.stroke();
    cr.$dispose();
});
win.set_child(area);
win.present();
GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, Number(ARGV[0] ?? 4), () => {
    inset = 45;
    area.queue_draw();
    return GLib.SOURCE_REMOVE;
});
new GLib.MainLoop(null, false).run();
