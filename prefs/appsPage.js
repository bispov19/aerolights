// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// appsPage.js — aba "Apps": assistente, perfis por aplicativo e ignorados.

import Adw from 'gi://Adw';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {Assistant} from './assistant.js';
import {chooseApp, switchRow} from './rows.js';
import {BUILTIN, MODES, mergedProfile, normalizeId, parseProfiles} from '../lib/profiles.js';

const MODE_NAMES = ['Automático', 'Barra nativa + AeroLights', 'Forçado por cima', 'Sem botões'];
const MODE_SHORT = {
    auto: 'automático', native: 'barra nativa + AeroLights', forced: 'forçado por cima', off: 'sem botões',
};
const FLATPAK_COMMAND = 'flatpak override --user --filesystem=xdg-config/gtk-4.0:ro --filesystem=xdg-config/gtk-3.0:ro';
const FLATPAK_UNDO = 'flatpak override --user --nofilesystem=xdg-config/gtk-4.0 --nofilesystem=xdg-config/gtk-3.0';

function button(label, onClicked, css = []) {
    const b = new Gtk.Button({label, valign: Gtk.Align.CENTER, css_classes: css});
    b.connect('clicked', onClicked);
    return b;
}

function showChanges(window, title, changes) {
    const dialog = new Adw.AlertDialog({heading: title, body: changes.join('\n')});
    dialog.add_response('ok', 'OK');
    dialog.present(window);
}

export function appsPage(settings, window) {
    const page = new Adw.PreferencesPage({title: 'Apps', icon_name: 'view-app-grid-symbolic'});
    page.add(assistantGroup(settings, window));
    page.add(profilesGroup(settings, window));

    const behavior = new Adw.PreferencesGroup({title: 'Duplo clique'});
    behavior.add(switchRow(settings, 'double-click', 'Duplo clique na faixa do app maximiza',
        'Vale nos apps cujo perfil tem uma faixa. Barras do sistema já fazem isso sozinhas.'));
    page.add(behavior);

    page.add(ignoredGroup(settings, window));
    return page;
}

// ---------- Assistente ----------

function assistantGroup(settings, window) {
    const assistant = new Assistant(settings);
    const group = new Adw.PreferencesGroup({
        title: 'Assistente',
        description: 'Ajusta cada app para os botões encaixarem melhor. Tudo o que é mudado aparece na hora e pode ser desfeito.',
    });
    let rows = [];

    const run = (title, fn) => {
        try {
            const changes = fn();
            rebuild();
            if (changes?.length)
                showChanges(window, title, changes);
        } catch (e) {
            showChanges(window, 'Não deu certo', [String(e.message ?? e)]);
        }
    };
    const add = (title, subtitle, ...suffixes) => {
        const row = new Adw.ActionRow({title, subtitle, subtitle_lines: 0, use_markup: false});
        suffixes.filter(s => s).forEach(s => row.add_suffix(s));
        group.add(row);
        rows.push(row);
    };

    const rebuild = () => {
        rows.forEach(row => group.remove(row));
        rows = [];

        add('Botões nativos à esquerda',
            assistant.layoutReady ? 'Pronto: fechar, minimizar e maximizar à esquerda'
                : `Atual: "${assistant.buttonLayout}". Sem isto, os botões do app ficam em outro canto e o AeroLights não os cobre.`,
            !assistant.layoutReady && button('Aplicar', () => run('Alterado', () => assistant.applyLayout()), ['suggested-action']),
            assistant.backups.layout && button('Desfazer', () => run('Desfeito', () => assistant.revertLayout())));

        add('Duplo clique na barra do sistema',
            assistant.doubleClickReady ? 'Pronto: maximiza e restaura' : 'Hoje o GNOME não maximiza com duplo clique',
            !assistant.doubleClickReady &&
                button('Aplicar', () => run('Alterado', () => assistant.applyDoubleClick()), ['suggested-action']),
            assistant.backups.doubleClick && button('Desfazer', () => run('Desfeito', () => assistant.revertDoubleClick())));

        const gtk = assistant.gtkApplied;
        add('Apps GTK e libadwaita',
            gtk ? 'Modo: barra nativa + AeroLights, com as medidas do macOS. Reabra os apps para ver.'
                : 'Modo: barra nativa, cobrindo os botões do GTK. Aplicar põe um bloco no gtk.css para o espaço ficar igual ao do macOS.',
            gtk && !assistant.gtkCurrent &&
                button('Atualizar', () => run('Atualizado', () => assistant.applyGtk()), ['suggested-action']),
            gtk ? button('Desfazer', () => run('Desfeito', () => assistant.revertGtk()))
                : button('Aplicar', () => run('Alterado', () => assistant.applyGtk()), ['suggested-action']));

        if (gtk) {
            const copy = new Gtk.Button({
                icon_name: 'edit-copy-symbolic', tooltip_text: 'Copiar comando',
                valign: Gtk.Align.CENTER, css_classes: ['flat'],
            });
            copy.connect('clicked', () => window.get_clipboard().set(FLATPAK_COMMAND));
            const done = new Gtk.Switch({
                valign: Gtk.Align.CENTER, active: settings.get_boolean('gtk-css-flatpak'),
                tooltip_text: 'Já rodei o comando',
            });
            done.connect('notify::active', () => settings.set_boolean('gtk-css-flatpak', done.active));
            add('Apps Flatpak',
                'Para eles lerem o gtk.css, rode o comando no terminal, reabra os apps e ligue a chave ao lado:\n' +
                `${FLATPAK_COMMAND}\nPara desfazer: ${FLATPAK_UNDO}`, copy, done);
        } else {
            add('Apps Flatpak', 'Os botões do app ficam cobertos, sem precisar de permissão. O ajuste fino aparece depois de aplicar o estilo GTK.');
        }

        for (const {name, path} of assistant.vscodeTargets()) {
            let native = false, problem = null;
            try {
                native = assistant.vscodeMode(path) === 'native';
            } catch (e) {
                problem = e.message;
            }
            const canRevert = assistant.vscodeCanRevert(path);
            add(name, problem ?? (native
                ? 'Modo: barra nativa + AeroLights. Reinicie o VS Code se acabou de mudar.'
                : 'Modo: forçado por cima (a barra do VS Code, com os botões dele cobertos). ' +
                    'Aplicar usa window.titleBarStyle = "native". Não mexe em window.controlsStyle: ' +
                    'com "hidden", o VS Code tira o espaço dos botões.'),
            !native && !problem && button('Aplicar', () => run('Alterado', () => assistant.applyVscode(path)), ['suggested-action']),
            native && canRevert && button('Desfazer', () => run('Desfeito', () => assistant.revertVscode(path))));
        }

        for (const {name, key, path} of assistant.chromiumTargets()) {
            const scheme = key === 'brave' ? 'brave' : 'chrome';
            add(name, assistant.chromiumSystemFrame(path)
                ? 'A barra do sistema está pedida no navegador. No GNOME/Wayland ela não existe e o modo continua ' +
                    'forçado por cima; via XWayland, o modo é barra nativa + AeroLights.'
                : 'Modo: forçado por cima, cobrindo os botões do navegador. A barra do sistema fica em ' +
                    `${scheme}://settings/appearance → "Usar barra de título e bordas do sistema", mas só tem efeito ` +
                    'via XWayland (abra o navegador com --ozone-platform=x11).');
        }

        if (GLib.file_test(GLib.build_filenamev([GLib.get_user_config_dir(), 'discord']), GLib.FileTest.IS_DIR)) {
            add('Discord', 'Modo: forçado por cima. O Discord cria a janela sem barra (frame: false) e não tem ' +
                'opção para mudar; os botões dele continuam à direita.');
        }
    };

    const ids = ['gtk-css', 'button-size', 'button-spacing', 'color-close', 'color-minimize',
        'color-maximize', 'color-unfocused'].map(key => settings.connect(`changed::${key}`, rebuild));
    window.connect('close-request', () => {
        ids.forEach(id => settings.disconnect(id));
        return false;
    });
    // Quem mudou o titleBarStyle por fora: o perfil acompanha o arquivo.
    syncVscodeProfile(assistant, settings);
    rebuild();
    return group;
}

function syncVscodeProfile(assistant, settings) {
    const [target] = assistant.vscodeTargets();
    if (!target)
        return;
    try {
        const native = assistant.vscodeMode(target.path) === 'native';
        const mode = parseProfiles(settings.get_string('profiles')).vscode?.mode;
        if (native && mode === undefined)
            assistant.setProfileMode('vscode', 'native');
        else if (!native && mode === 'native')
            assistant.setProfileMode('vscode', null);
    } catch (e) {
        console.warn(`AeroLights: ${target.path}: ${e.message}`);
    }
}

// ---------- Perfis ----------

function profilesGroup(settings, window) {
    const group = new Adw.PreferencesGroup({
        title: 'Perfis por aplicativo',
        description: 'O modo e o ajuste fino de cada app. Tamanho 0 e espaçamento −1 usam o valor automático.',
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

        const corner = new Adw.ComboRow({title: 'Canto', model: Gtk.StringList.new(['Esquerdo', 'Direito'])});
        corner.selected = profile.corner === 'right' ? 1 : 0;
        corner.connect('notify::selected', () => write(key, {corner: corner.selected ? 'right' : 'left'}));
        row.add_row(corner);

        for (const [field, title, min, max, fallback] of [
            ['dx', 'Deslocamento horizontal', -400, 400, 0],
            ['dy', 'Deslocamento vertical', -200, 200, 0],
            ['size', 'Tamanho', 0, 32, 0],
            ['spacing', 'Espaçamento', -1, 60, -1],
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
