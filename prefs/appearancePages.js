// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// appearancePages.js — abas "Botões", "Sombra" e "Genie".

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {LightsPreview} from './preview.js';
import {colorRow, resetRow, spinRow, switchRow} from './rows.js';

const ORLA_UUID = 'orla-dock@viniciusbispo19';

function previewGroup(settings) {
    const group = new Adw.PreferencesGroup();
    group.add(new LightsPreview(settings));
    return group;
}

export function buttonsPage(settings) {
    const page = new Adw.PreferencesPage({title: 'Botões', icon_name: 'aerolights-symbolic'});
    page.add(previewGroup(settings));

    const main = new Adw.PreferencesGroup();
    main.add(switchRow(settings, 'enabled', 'Ativar o AeroLights',
        'Desligado, nenhuma janela ganha botões nem sombra'));
    main.add(switchRow(settings, 'buttons-only', 'Somente botões',
        'A AeroLights mexe só nos três botões. Desligado, valem também as abas Sombra e Genie. ' +
        'Em nenhum dos casos ela altera tema, configuração ou arquivo de algum app.'));
    page.add(main);

    const geometry = new Adw.PreferencesGroup({
        title: 'Tamanho e posição',
        description: 'Em pixels lógicos, iguais em qualquer escala de tela. A altura é a da referência; em apps ' +
            'com barra mais baixa, o centro da barra.',
    });
    geometry.add(spinRow(settings, 'button-size', 'Tamanho (D)',
        'Diâmetro de cada botão. Espaço e margens acompanham, na proporção da referência.'));
    geometry.add(spinRow(settings, 'offset-x', 'Deslocamento horizontal', 'Somado em todos os apps'));
    geometry.add(spinRow(settings, 'offset-y', 'Deslocamento vertical', 'Somado em todos os apps'));
    page.add(geometry);

    const colors = new Adw.PreferencesGroup({title: 'Cores'});
    colors.add(colorRow(settings, 'color-close', 'Fechar'));
    colors.add(colorRow(settings, 'color-minimize', 'Minimizar'));
    colors.add(colorRow(settings, 'color-maximize', 'Maximizar'));
    colors.add(colorRow(settings, 'color-unfocused', 'Janela sem foco (padrão: automática, claro ou escuro)'));
    page.add(colors);

    const debug = new Adw.PreferencesGroup({title: 'Depuração'});
    debug.add(switchRow(settings, 'debug-geometry', 'Modo de depuração',
        'Desenha a geometria medida: vermelho a janela, azul o que é coberto, verde a área sem clique, ' +
        'amarelo os botões e o centro da barra. Os números saem em scripts/geometry.sh.'));
    page.add(debug);

    const reset = new Adw.PreferencesGroup();
    reset.add(resetRow(settings, 'Restaurar botões padrão', [
        'button-size', 'offset-x', 'offset-y',
        'color-close', 'color-minimize', 'color-maximize', 'color-unfocused']));
    page.add(reset);
    return page;
}

export function shadowPage(settings) {
    const page = new Adw.PreferencesPage({title: 'Sombra', icon_name: 'weather-clear-night-symbolic'});
    page.add(previewGroup(settings));

    const group = new Adw.PreferencesGroup({
        description: 'Somada à sombra que o próprio app já desenha. Janelas maximizadas e em tela cheia não têm sombra. ' +
            'Só vale com "Somente botões" desligado.',
    });
    group.add(switchRow(settings, 'shadow-enabled', 'Sombra de janela'));
    settings.bind('buttons-only', group, 'sensitive',
        Gio.SettingsBindFlags.GET | Gio.SettingsBindFlags.INVERT_BOOLEAN);
    const details = [
        spinRow(settings, 'shadow-size', 'Alcance', 'Até onde a sombra vai, em pixels'),
        spinRow(settings, 'shadow-offset', 'Deslocamento para baixo'),
        spinRow(settings, 'shadow-focused', 'Força com foco', 'Porcentagem'),
        spinRow(settings, 'shadow-unfocused', 'Força sem foco', 'Porcentagem'),
    ];
    for (const row of details) {
        settings.bind('shadow-enabled', row, 'sensitive', Gio.SettingsBindFlags.GET);
        group.add(row);
    }
    page.add(group);

    const reset = new Adw.PreferencesGroup();
    reset.add(resetRow(settings, 'Restaurar sombra padrão',
        ['shadow-enabled', 'shadow-size', 'shadow-offset', 'shadow-focused', 'shadow-unfocused']));
    page.add(reset);
    return page;
}

/** As opções da Orla Dock, se ela estiver instalada. */
function orlaSettings() {
    const dirs = [GLib.get_user_data_dir(), ...GLib.get_system_data_dirs()];
    for (const dir of dirs) {
        const schemas = GLib.build_filenamev([dir, 'gnome-shell', 'extensions', ORLA_UUID, 'schemas']);
        if (!GLib.file_test(GLib.build_filenamev([schemas, 'gschemas.compiled']), GLib.FileTest.EXISTS))
            continue;
        const schema = Gio.SettingsSchemaSource.new_from_directory(schemas,
            Gio.SettingsSchemaSource.get_default(), false)
            .lookup('org.gnome.shell.extensions.orla-dock', false);
        if (schema?.has_key('minimize-effect'))
            return new Gio.Settings({settings_schema: schema});
    }
    return null;
}

export function geniePage(settings, window) {
    const page = new Adw.PreferencesPage({title: 'Genie', icon_name: 'view-restore-symbolic'});
    const shell = new Gio.Settings({schema_id: 'org.gnome.shell'});
    const orla = orlaSettings();

    const notice = new Adw.PreferencesGroup();
    const noticeRow = new Adw.ActionRow({
        title: 'A Orla Dock está cuidando do genie',
        subtitle: 'Ela está ativa e com o Gênio ligado, então o genie do AeroLights fica parado para ' +
            'nunca haver dois ao mesmo tempo. Para usar este, mude o efeito da Orla Dock para Escala.',
        subtitle_lines: 0,
    });
    noticeRow.add_prefix(new Gtk.Image({icon_name: 'dialog-information-symbolic'}));
    notice.add(noticeRow);
    page.add(notice);

    const group = new Adw.PreferencesGroup({
        title: 'Minimizar e restaurar',
        description: 'A janela vai para o ícone do app na dock ou no painel. Sem ícone, vai para o centro inferior da tela. ' +
            'Só vale com "Somente botões" desligado.',
    });
    const enable = switchRow(settings, 'genie-enabled', 'Efeito genie',
        'Desligado, vale a animação do GNOME (ou a da Orla Dock)');
    const duration = spinRow(settings, 'genie-duration', 'Duração', 'Em milissegundos');
    group.add(enable);
    group.add(duration);
    page.add(group);

    const sync = () => {
        const active = orla !== null && orla.get_enum('minimize-effect') === 0 &&
            !shell.get_boolean('disable-user-extensions') &&
            shell.get_strv('enabled-extensions').includes(ORLA_UUID) &&
            !shell.get_strv('disabled-extensions').includes(ORLA_UUID);
        notice.visible = active;
        const only = settings.get_boolean('buttons-only');
        enable.sensitive = !active && !only;
        duration.sensitive = !active && !only && settings.get_boolean('genie-enabled');
    };
    const ids = [
        [shell, shell.connect('changed', sync)],
        [settings, settings.connect('changed::genie-enabled', sync)],
        [settings, settings.connect('changed::buttons-only', sync)],
    ];
    if (orla)
        ids.push([orla, orla.connect('changed::minimize-effect', sync)]);
    window.connect('close-request', () => {
        ids.forEach(([object, id]) => object.disconnect(id));
        return false;
    });
    sync();
    return page;
}
