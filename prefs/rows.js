// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// rows.js — linhas reutilizadas pelas páginas.

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {normalizeId} from '../lib/profiles.js';

export function switchRow(settings, key, title, subtitle = '') {
    const row = new Adw.SwitchRow({title, subtitle});
    settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

/** Os limites vêm do schema. */
export function spinRow(settings, key, title, subtitle = '') {
    const [, [min, max]] = settings.settings_schema.get_key(key).get_range().recursiveUnpack();
    const row = Adw.SpinRow.new_with_range(min, max, 1);
    row.set({title, subtitle});
    settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

export function colorRow(settings, key, title) {
    const row = new Adw.ActionRow({title});
    const button = new Gtk.ColorDialogButton({
        dialog: new Gtk.ColorDialog({with_alpha: false}),
        valign: Gtk.Align.CENTER,
    });
    const load = () => {
        const rgba = new Gdk.RGBA();
        if (rgba.parse(settings.get_string(key)))
            button.set_rgba(rgba);
    };
    load();
    button.connect('notify::rgba', () => {
        const c = button.get_rgba();
        const hex = `#${[c.red, c.green, c.blue]
            .map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;
        if (hex !== settings.get_string(key))
            settings.set_string(key, hex);
    });
    const id = settings.connect(`changed::${key}`, load);
    row.connect('destroy', () => settings.disconnect(id));
    row.add_suffix(button);
    row.set_activatable_widget(button);
    return row;
}

export function resetRow(settings, title, keys) {
    const row = new Adw.ButtonRow({title});
    row.connect('activated', () => keys.forEach(key => settings.reset(key)));
    return row;
}

/** Lista dos apps instalados, com busca. */
export function chooseApp(parent, onChosen) {
    const apps = Gio.AppInfo.get_all()
        .filter(app => app.should_show() && app.get_id())
        .sort((a, b) => a.get_display_name().localeCompare(b.get_display_name()));
    const dialog = new Adw.Dialog({title: 'Escolher aplicativo', content_width: 420, content_height: 560});
    const search = new Gtk.SearchEntry({
        placeholder_text: 'Buscar aplicativo',
        margin_start: 12, margin_end: 12, margin_top: 6, margin_bottom: 6,
    });
    const list = new Gtk.ListBox({
        selection_mode: Gtk.SelectionMode.NONE,
        css_classes: ['boxed-list'],
        valign: Gtk.Align.START,
        margin_start: 12, margin_end: 12, margin_bottom: 12,
    });
    for (const app of apps) {
        // O StartupWMClass é o que a janela mostra; o id é a segunda opção.
        const id = normalizeId(app.get_startup_wm_class?.() || app.get_id());
        const row = new Adw.ActionRow({
            title: app.get_display_name(), subtitle: id, activatable: true, use_markup: false,
        });
        if (app.get_icon())
            row.add_prefix(new Gtk.Image({gicon: app.get_icon(), pixel_size: 32}));
        row._searchText = `${app.get_display_name()} ${id}`.toLowerCase();
        row.connect('activated', () => {
            onChosen(id, app.get_display_name());
            dialog.close();
        });
        list.append(row);
    }
    list.set_filter_func(row => {
        const query = search.get_text().trim().toLowerCase();
        return !query || row._searchText.includes(query);
    });
    search.connect('search-changed', () => list.invalidate_filter());

    const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL});
    box.append(search);
    box.append(new Gtk.ScrolledWindow({child: list, vexpand: true, hscrollbar_policy: Gtk.PolicyType.NEVER}));
    const toolbar = new Adw.ToolbarView({content: box});
    toolbar.add_top_bar(new Adw.HeaderBar());
    dialog.set_child(toolbar);
    dialog.present(parent);
}
