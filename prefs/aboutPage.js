// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// "About" page: hero card, links and credits. The data comes from prefs.js;
// the card's style (.about-hero) is in prefs.css.

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

function infoRow({icon, title, subtitle, wrap = false}) {
    const row = new Adw.ActionRow({title, subtitle, use_markup: false});
    if (wrap)
        row.subtitle_lines = 0;
    row.add_prefix(new Gtk.Image({icon_name: icon}));
    return row;
}

function linkRow(window, {icon, title, url}) {
    const row = infoRow({icon, title, subtitle: url.replace(/^https?:\/\//, '')});
    row.activatable = true;
    row.add_suffix(new Gtk.Image({icon_name: 'adw-external-link-symbolic'}));
    row.connect('activated', () => {
        new Gtk.UriLauncher({uri: url}).launch(window, null, (launcher, result) => {
            try {
                launcher.launch_finish(result);
            } catch (e) {
                console.error(`AeroLights: could not open ${url}: ${e.message}`);
            }
        });
    });
    return row;
}

function hero(info) {
    const box = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 10,
        css_classes: ['about-hero'],
    });
    box.append(new Gtk.Image({
        gicon: new Gio.FileIcon({file: Gio.File.new_for_path(info.logoPath)}),
        pixel_size: 140,
        margin_bottom: 4,
    }));
    box.append(new Gtk.Label({label: info.name, css_classes: ['title-1']}));
    box.append(new Gtk.Label({
        label: info.description,
        css_classes: ['dim-label'],
        wrap: true,
        justify: Gtk.Justification.CENTER,
        max_width_chars: 48,
    }));
    box.append(new Gtk.Label({
        label: `Versão ${info.version}  •  ${info.license}`,
        css_classes: ['dim-label', 'caption'],
    }));
    return box;
}

export function buildAboutPage({window, info}) {
    const page = new Adw.PreferencesPage({
        title: 'Sobre',
        icon_name: 'aerolights-symbolic',
    });

    const top = new Adw.PreferencesGroup();
    top.add(hero(info));
    page.add(top);

    const links = new Adw.PreferencesGroup({title: 'Links'});
    links.add(linkRow(window, {
        icon: 'web-browser-symbolic',
        title: 'Repositório no GitHub',
        url: info.repoUrl,
    }));
    page.add(links);

    const credits = new Adw.PreferencesGroup({title: 'Créditos'});
    credits.add(infoRow({
        icon: 'avatar-default-symbolic',
        title: info.author.name,
        subtitle: info.author.role,
    }));
    credits.add(infoRow({
        icon: 'text-x-generic-symbolic',
        title: 'Licença',
        subtitle: `${info.license} (LicenseRef-MIT-Attribution). Ao distribuir, mantenha o copyright e mostre o crédito ` +
            `"Based on ${info.name} by Vinícius de Souza Bispo" com o link do repositório.`,
        wrap: true,
    }));
    credits.add(infoRow({
        icon: 'starred-symbolic',
        title: 'Recursos',
        subtitle: info.features.join(' · '),
        wrap: true,
    }));
    credits.add(infoRow({
        icon: 'dialog-information-symbolic',
        title: 'Aviso',
        subtitle: 'AeroLights é um projeto independente e de código aberto.',
        wrap: true,
    }));
    page.add(credits);

    return page;
}
