// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// appsPage.js — aba "Apps": orientações, perfis por aplicativo e ignorados.
//
// As orientações são só leitura: a AeroLights nunca escreve na configuração de
// outro app.

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {chooseApp, switchRow} from './rows.js';
import {BUILTIN, MODES, mergedProfile, normalizeId, parseProfiles} from '../lib/profiles.js';

const MODE_NAMES = ['Automático', 'Sem botões'];
const MODE_SHORT = {auto: 'automático', off: 'sem botões'};

export function appsPage(settings, window) {
    const page = new Adw.PreferencesPage({title: 'Apps', icon_name: 'view-app-grid-symbolic'});
    page.add(guideGroup());
    page.add(profilesGroup(settings, window));

    const behavior = new Adw.PreferencesGroup({title: 'Duplo clique'});
    behavior.add(switchRow(settings, 'double-click', 'Duplo clique na faixa do app maximiza',
        'Vale nos apps cujo perfil tem uma faixa. Barras do sistema já fazem isso sozinhas.'));
    page.add(behavior);

    page.add(ignoredGroup(settings, window));
    return page;
}

// ---------- Orientações (só leitura) ----------

function guideGroup() {
    const group = new Adw.PreferencesGroup({
        title: 'Como cada app é tratado',
        description: 'Os botões do app são escondidos e os da AeroLights entram no lugar. Nada é alterado no app.',
    });
    const add = (title, subtitle) => group.add(new Adw.ActionRow({
        title, subtitle, subtitle_lines: 0, use_markup: false,
    }));
    const layout = new Gio.Settings({schema_id: 'org.gnome.desktop.wm.preferences'}).get_string('button-layout');
    add('Posição dos botões nativos', layout.split(':')[0].includes('close')
        ? `À esquerda (${layout}): o espaço deles vira o da AeroLights.`
        : `À direita (${layout}). Para o app reservar espaço à esquerda, use no GNOME Ajustes: botões da barra de título à esquerda.`);
    add('VS Code, Brave, Chromium, Claude e GTK', 'Nenhuma mudança necessária. Se você usar a barra de título ' +
        'nativa do VS Code ou do navegador, por escolha sua, os botões dela também são escondidos.');
    add('Apps com botões à direita', 'Discord, ONLYOFFICE e qualquer outro com os botões à direita: os da AeroLights ficam à ' +
        'direita também, no lugar dos dele, na ordem minimizar, maximizar, fechar. No Discord as setas ← → não são tocadas.');
    return group;
}

// ---------- Perfis ----------

function profilesGroup(settings, window) {
    const group = new Adw.PreferencesGroup({
        title: 'Perfis por aplicativo',
        description: 'Ajuste fino, se quiser. Tamanho, espaço e altura são iguais em todos os apps; o perfil só desloca na horizontal, troca o canto ou desliga.',
    });
    const addButton = new Gtk.Button({
        icon_name: 'list-add-symbolic', tooltip_text: 'Adicionar aplicativo',
        valign: Gtk.Align.CENTER, css_classes: ['flat'],
    });
    group.set_header_suffix(addButton);

    const read = () => parseProfiles(settings.get_string('profiles'));
    const write = (key, changes) => {
        const all = read();
        all[key] = {...all[key] ?? {}, ...changes};
        settings.set_string('profiles', JSON.stringify(all));
    };
    const forget = key => {
        const all = read();
        delete all[key];
        settings.set_string('profiles', JSON.stringify(all));
    };

    let rows = new Map();
    const subtitle = profile => `Modo: ${MODE_SHORT[profile.mode ?? 'auto']}`;

    const buildRow = key => {
        const profile = mergedProfile(key, read());
        const row = new Adw.ExpanderRow({
            title: profile.name ?? key, subtitle: subtitle(profile), use_markup: false,
        });

        const mode = new Adw.ComboRow({title: 'Modo', model: Gtk.StringList.new(MODE_NAMES)});
        mode.selected = Math.max(0, MODES.indexOf(profile.mode ?? 'auto'));
        mode.connect('notify::selected', () => write(key, {mode: MODES[mode.selected]}));
        row.add_row(mode);

        const sides = [null, 'left', 'right'];
        const corner = new Adw.ComboRow({
            title: 'Lado', subtitle: 'Automático: o lado dos botões do próprio app',
            model: Gtk.StringList.new(['Automático', 'Esquerdo', 'Direito']),
        });
        corner.selected = Math.max(0, sides.indexOf(profile.corner ?? null));
        corner.connect('notify::selected', () => write(key, {corner: sides[corner.selected]}));
        row.add_row(corner);

        for (const [field, title, min, max, fallback] of [
            ['dx', 'Deslocamento horizontal', -400, 400, 0],
            ['strip', 'Faixa de duplo clique', 0, 2000, 0],
        ]) {
            const spin = Adw.SpinRow.new_with_range(min, max, 1);
            spin.title = title;
            if (field === 'strip')
                spin.subtitle = 'Largura, ao lado dos botões. Nela o clique é da janela, não do app. 0 desliga.';
            spin.value = profile[field] ?? fallback;
            spin.connect('notify::value', () => write(key, {[field]: spin.value}));
            row.add_row(spin);
        }

        const reset = new Adw.ButtonRow({title: BUILTIN[key] ? 'Voltar ao perfil pronto' : 'Remover perfil'});
        reset.connect('activated', () => {
            forget(key);
            rebuild();
        });
        row.add_row(reset);
        return row;
    };

    const rebuild = () => {
        for (const row of rows.values())
            group.remove(row);
        rows = new Map();
        for (const key of new Set([...Object.keys(BUILTIN), ...Object.keys(read())])) {
            const row = buildRow(key);
            group.add(row);
            rows.set(key, row);
        }
    };
    addButton.connect('clicked', () => chooseApp(window, (id, name) => {
        const key = Object.keys(BUILTIN).find(k => BUILTIN[k].ids.includes(id)) ?? id;
        if (!BUILTIN[key])
            write(key, {name});
        rebuild();
        rows.get(key).expanded = true;
    }));
    // O assistente também muda o modo: mantém o texto em dia.
    const id = settings.connect('changed::profiles', () => {
        for (const [key, row] of rows)
            row.subtitle = subtitle(mergedProfile(key, read()));
    });
    window.connect('close-request', () => {
        settings.disconnect(id);
        return false;
    });
    rebuild();
    return group;
}

// ---------- Ignorados ----------

function ignoredGroup(settings, window) {
    const group = new Adw.PreferencesGroup({
        title: 'Apps ignorados',
        description: 'Não ganham botões nem sombra. Informe o WM_CLASS ou o app-id.',
    });
    const choose = new Gtk.Button({
        icon_name: 'list-add-symbolic', tooltip_text: 'Escolher aplicativo',
        valign: Gtk.Align.CENTER, css_classes: ['flat'],
    });
    group.set_header_suffix(choose);
    const entry = new Adw.EntryRow({title: 'Adicionar WM_CLASS ou app-id', show_apply_button: true});
    group.add(entry);

    const get = () => settings.get_strv('ignored-apps');
    const add = raw => {
        const id = normalizeId(raw);
        if (id && !get().includes(id))
            settings.set_strv('ignored-apps', [...get(), id]);
    };
    choose.connect('clicked', () => chooseApp(window, id => add(id)));
    entry.connect('apply', () => {
        add(entry.text);
        entry.text = '';
    });

    let rows = [];
    const rebuild = () => {
        rows.forEach(row => group.remove(row));
        rows = get().map(id => {
            const row = new Adw.ActionRow({title: id, use_markup: false});
            const remove = new Gtk.Button({
                icon_name: 'user-trash-symbolic', tooltip_text: 'Remover',
                valign: Gtk.Align.CENTER, css_classes: ['flat'],
            });
            remove.connect('clicked', () => settings.set_strv('ignored-apps', get().filter(e => e !== id)));
            row.add_suffix(remove);
            group.add(row);
            return row;
        });
    };
    const changed = settings.connect('changed::ignored-apps', rebuild);
    window.connect('close-request', () => {
        settings.disconnect(changed);
        return false;
    });
    rebuild();
    return group;
}
