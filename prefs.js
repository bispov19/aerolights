// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// prefs.js — janela de preferências.

import Gdk from 'gi://Gdk';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Adw from 'gi://Adw';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {buildAboutPage} from './prefs/aboutPage.js';
import {buttonsPage, geniePage, shadowPage} from './prefs/appearancePages.js';
import {appsPage} from './prefs/appsPage.js';

// Dados da aba "Sobre" (desenhada por prefs/aboutPage.js).
function aboutInfo(metadata, extensionPath) {
    return {
        name: metadata.name,
        description: 'Os botões de janela do macOS por cima de todas as janelas do GNOME Shell.',
        version: metadata['version-name'] ?? String(metadata.version ?? '?'),
        license: 'MIT + Attribution',
        repoUrl: metadata.url,
        logoPath: GLib.build_filenamev([extensionPath, 'icons', 'aerolights-mark.svg']),
        author: {name: 'ViniB19', role: 'Vinícius de Souza Bispo · Web Developer · Autor e mantenedor'},
        features: [
            'Fechar, minimizar e maximizar em qualquer janela',
            'Perfis por aplicativo',
            'Só mexe nos botões: nunca altera outros apps',
            'Sombra suave, mais forte na janela com foco',
            'Efeito genie compartilhado com a Orla Dock',
            'Vários monitores, escalas fracionadas e HiDPI',
        ],
    };
}

/** Carrega o prefs.css; devolve a função que o remove. */
function loadCss(extensionPath) {
    const display = Gdk.Display.get_default();
    const provider = new Gtk.CssProvider();
    provider.load_from_path(GLib.build_filenamev([extensionPath, 'prefs.css']));
    Gtk.StyleContext.add_provider_for_display(display, provider,
        Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
    return () => Gtk.StyleContext.remove_provider_for_display(display, provider);
}

function findWidget(widget, type) {
    if (widget instanceof type)
        return widget;
    for (let c = widget.get_first_child(); c; c = c.get_next_sibling()) {
        const found = findWidget(c, type);
        if (found)
            return found;
    }
    return null;
}

/**
 * Abas sempre embaixo, como nas outras extensões. Se as peças internas do
 * Adw.PreferencesWindow mudarem, as abas simplesmente ficam em cima.
 */
function moveTabsToBottom(window) {
    const bar = findWidget(window, Adw.ViewSwitcherBar);
    const header = findWidget(window, Adw.HeaderBar);
    const top = header && findWidget(header, Adw.ViewSwitcher);
    const titleStack = top?.get_parent();
    if (!bar || !(titleStack instanceof Gtk.Stack))
        return;
    const title = findWidget(titleStack, Adw.WindowTitle);
    if (!title)
        return;
    const apply = () => {
        bar.reveal = true;
        titleStack.visible_child = title;
    };
    titleStack.connect('notify::visible-child', apply);
    bar.connect('notify::reveal', apply);
    apply();
}

export default class AeroLightsPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window._settings = settings;
        window.set_default_size(720, 820);

        const iconTheme = Gtk.IconTheme.get_for_display(Gdk.Display.get_default());
        const iconsDir = GLib.build_filenamev([this.path, 'icons']);
        if (!iconTheme.get_search_path().includes(iconsDir))
            iconTheme.add_search_path(iconsDir);
        const unloadCss = loadCss(this.path);
        window.connect('close-request', () => {
            unloadCss();
            return false;
        });

        window.add(buttonsPage(settings));
        window.add(shadowPage(settings));
        window.add(geniePage(settings, window));
        window.add(appsPage(settings, window));
        window.add(buildAboutPage({window, info: aboutInfo(this.metadata, this.path)}));
        moveTabsToBottom(window);
    }
}
