// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// Janela com um diálogo modal, para os testes.
import Adw from 'gi://Adw?version=1';
import Gtk from 'gi://Gtk?version=4.0';

const app = new Adw.Application({application_id: 'local.aerolights.Fixture'});
app.connect('activate', () => {
    const win = new Adw.ApplicationWindow({application: app, title: 'AL main', default_width: 700, default_height: 500});
    win.set_content(new Adw.ToolbarView());
    win.present();
    new Gtk.Window({title: 'AL dialog', transient_for: win, modal: true, default_width: 360, default_height: 240}).present();
});
app.run([]);
