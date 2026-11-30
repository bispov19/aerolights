// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// Janela X11 sem barra própria (a moldura é do sistema), para os testes.
imports.gi.versions.Gtk = '3.0';
const {Gtk} = imports.gi;
Gtk.init(null);
const win = new Gtk.Window({title: 'AL x11', default_width: 700, default_height: 460});
win.connect('destroy', () => Gtk.main_quit());
win.show_all();
Gtk.main();
