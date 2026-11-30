// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// gtk-style.js — aplica ou remove o estilo GTK pela linha de comando (o mesmo
// que o assistente das preferências faz).
//
//   gjs -m scripts/gtk-style.js apply|remove|status

import Gio from 'gi://Gio';
import System from 'system';

const root = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent().get_path();
const {Assistant} = await import(`file://${root}/prefs/assistant.js`);
const source = Gio.SettingsSchemaSource.new_from_directory(`${root}/schemas`,
    Gio.SettingsSchemaSource.get_default(), false);
const assistant = new Assistant(new Gio.Settings({
    settings_schema: source.lookup('org.gnome.shell.extensions.aerolights', false),
}));

switch (ARGV[0]) {
case 'apply':
    print(assistant.applyGtk().join('\n'));
    break;
case 'remove':
    print(assistant.revertGtk().join('\n'));
    break;
case 'status':
    print(!assistant.gtkApplied ? 'não aplicado' : assistant.gtkCurrent ? 'aplicado' : 'desatualizado');
    break;
default:
    print('uso: gjs -m scripts/gtk-style.js apply|remove|status');
    System.exit(2);
}
Gio.Settings.sync();
