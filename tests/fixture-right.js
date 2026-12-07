// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// Barra própria com os controles à direita, como a do ONLYOFFICE: logo e abas
// à esquerda, perfil logo antes de minimizar/maximizar/fechar.
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';

Gtk.init();
const win = new Gtk.Window({title: 'AL right', default_width: 1000, default_height: 600, decorated: false});
const area = new Gtk.DrawingArea({hexpand: true, vexpand: true});
area.set_draw_func((_a, cr, w, h) => {
    cr.setSourceRGB(0.2, 0.2, 0.22);
    cr.paint();
    cr.setSourceRGB(0.11, 0.11, 0.12);
    cr.rectangle(0, 36, w, h);
    cr.fill();
    cr.setSourceRGB(0.9, 0.9, 0.9);
    cr.setFontSize(13);
    cr.moveTo(12, 23);
    cr.showText('ONLYOFFICE');
    cr.setSourceRGB(0.3, 0.3, 0.33);
    cr.rectangle(110, 6, 130, 26);
    cr.fill();
    cr.setSourceRGB(0.9, 0.9, 0.9);
    cr.moveTo(122, 23);
    cr.showText('Documento1.docx');
    cr.newPath();
    cr.setSourceRGB(0.85, 0.45, 0.2);
    cr.arc(w - 110, 18, 10, 0, 6.3);
    cr.fill();
    cr.setSourceRGB(0.9, 0.9, 0.9);
    cr.setLineWidth(1.4);
    const [x, y] = [w - 14, 18];
    cr.moveTo(x - 5, y - 5);
    cr.lineTo(x + 5, y + 5);
    cr.moveTo(x + 5, y - 5);
    cr.lineTo(x - 5, y + 5);
    cr.rectangle(x - 33, y - 5, 10, 10);
    cr.moveTo(x - 61, y + 1);
    cr.lineTo(x - 51, y + 1);
    cr.stroke();
    cr.$dispose();
});
win.set_child(area);
win.present();
new GLib.MainLoop(null, false).run();
