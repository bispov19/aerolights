// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// assistant.js — o que o assistente sabe fazer em cada app (sem interface).
//
// Regras: só muda o que dá para desfazer, guarda o valor anterior em `backups`
// e uma cópia do arquivo em ~/.local/state/aerolights antes de escrever.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {GLYPH_DIR, cssBlock, hasBlock, removeBlock, withBlock} from './gtkCss.js';
import {getRaw, removeKey, setRaw} from './jsonc.js';
import {KINDS, glyphSvg} from '../lib/metrics.js';
import {parseProfiles} from '../lib/profiles.js';

const BUTTON_LAYOUT = 'close,minimize,maximize:';
const TITLE_KEY = 'window.titleBarStyle';

const join = (...parts) => GLib.build_filenamev(parts);

export function readText(path) {
    try {
        const [, bytes] = GLib.file_get_contents(path);
        return new TextDecoder('utf-8', {fatal: true}).decode(bytes);
    } catch (e) {
        if (e instanceof GLib.Error && e.matches(GLib.FileError, GLib.FileError.NOENT))
            return null;
        throw e;
    }
}

/** Links simbólicos (dotfiles) são mantidos: escreve no arquivo apontado. */
function writeText(path, text) {
    const file = Gio.File.new_for_path(path);
    const dir = file.get_parent();
    if (!dir.query_exists(null))
        dir.make_directory_with_parents(null);
    const info = file.query_exists(null)
        ? file.query_info('standard::is-symlink,standard::symlink-target',
            Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null) : null;
    const target = info?.get_is_symlink()
        ? dir.resolve_relative_path(info.get_symlink_target()) : file;
    target.replace_contents(new TextEncoder().encode(text), null, false,
        Gio.FileCreateFlags.NONE, null);
}

function backupCopy(path, text) {
    if (text === null)
        return null;
    const dir = join(GLib.get_user_state_dir(), 'aerolights');
    GLib.mkdir_with_parents(dir, 0o700);
    const stamp = GLib.DateTime.new_now_local().format('%Y%m%d-%H%M%S');
    const copy = join(dir, `${stamp}-${GLib.path_get_basename(path)}`);
    GLib.file_set_contents(copy, text);
    GLib.chmod(copy, 0o600);
    return copy;
}

export class Assistant {
    constructor(settings) {
        this.settings = settings;
    }

    // ---------- O que foi mudado ----------

    get backups() {
        return parseProfiles(this.settings.get_string('backups'));
    }

    _setBackup(name, value) {
        const all = this.backups;
        if (value === null)
            delete all[name];
        else
            all[name] = value;
        this.settings.set_string('backups', JSON.stringify(all));
    }

    // ---------- Sistema: botões nativos à esquerda ----------

    get _wm() {
        return new Gio.Settings({schema_id: 'org.gnome.desktop.wm.preferences'});
    }

    get buttonLayout() {
        return this._wm.get_string('button-layout');
    }

    get layoutReady() {
        return this.buttonLayout === BUTTON_LAYOUT;
    }

    applyLayout() {
        const wm = this._wm;
        const before = wm.get_string('button-layout');
        this._setBackup('layout', {before});
        wm.set_string('button-layout', BUTTON_LAYOUT);
        return [`button-layout: "${before}" → "${BUTTON_LAYOUT}"`];
    }

    revertLayout() {
        const saved = this.backups.layout;
        if (!saved)
            return [];
        this._wm.set_string('button-layout', saved.before);
        this._setBackup('layout', null);
        return [`button-layout: "${BUTTON_LAYOUT}" → "${saved.before}"`];
    }

    get doubleClickReady() {
        return this._wm.get_string('action-double-click-titlebar') === 'toggle-maximize';
    }

    applyDoubleClick() {
        const wm = this._wm;
        const before = wm.get_string('action-double-click-titlebar');
        this._setBackup('doubleClick', {before});
        wm.set_string('action-double-click-titlebar', 'toggle-maximize');
        return [`action-double-click-titlebar: "${before}" → "toggle-maximize"`];
    }

    revertDoubleClick() {
        const saved = this.backups.doubleClick;
        if (!saved)
            return [];
        this._wm.set_string('action-double-click-titlebar', saved.before);
        this._setBackup('doubleClick', null);
        return [`action-double-click-titlebar: "toggle-maximize" → "${saved.before}"`];
    }

    // ---------- GTK ----------

    _gtkFiles() {
        return [3, 4].map(v => [v, join(GLib.get_user_config_dir(), `gtk-${v}.0`, 'gtk.css')]);
    }

    get gtkApplied() {
        return this._gtkFiles().some(([, path]) => hasBlock(readText(path) ?? ''));
    }

    /** O bloco instalado ainda é o das opções atuais? */
    get gtkCurrent() {
        return this._gtkFiles().every(([v, path]) =>
            (readText(path) ?? '').includes(this._gtkBlock(v)));
    }

    _gtkBlock(version) {
        const s = this.settings;
        return cssBlock({
            size: s.get_int('button-size'),
            gap: s.get_int('button-spacing'),
            close: s.get_string('color-close'),
            minimize: s.get_string('color-minimize'),
            maximize: s.get_string('color-maximize'),
            gray: s.get_string('color-unfocused'),
        }, version);
    }

    _glyphPath(cssPath, kind) {
        return join(GLib.path_get_dirname(cssPath), GLYPH_DIR, `${kind}.svg`);
    }

    applyGtk() {
        const changes = [];
        for (const [version, path] of this._gtkFiles()) {
            const text = readText(path);
            if (!hasBlock(text ?? '')) {
                const copy = backupCopy(path, text);
                if (copy)
                    changes.push(`cópia de segurança: ${copy}`);
            }
            for (const kind of KINDS)
                writeText(this._glyphPath(path, kind), glyphSvg(kind));
            writeText(path, withBlock(text ?? '', this._gtkBlock(version)));
            changes.push(`${path}: bloco do AeroLights ${text === null ? '(arquivo criado)' : ''}`.trim());
        }
        return changes;
    }

    revertGtk() {
        const changes = [];
        for (const [, path] of this._gtkFiles()) {
            const text = readText(path);
            if (text === null || !hasBlock(text))
                continue;
            const clean = removeBlock(text);
            if (clean.trim())
                writeText(path, clean);
            else
                Gio.File.new_for_path(path).delete(null);
            // Só os três arquivos que criamos, e a pasta se ficar vazia.
            const dir = Gio.File.new_for_path(this._glyphPath(path, 'close')).get_parent();
            for (const kind of KINDS) {
                const file = Gio.File.new_for_path(this._glyphPath(path, kind));
                if (file.query_exists(null))
                    file.delete(null);
            }
            try {
                dir.delete(null);
            } catch {
                // não existe ou tem arquivos de outra pessoa: fica
            }
            changes.push(`${path}: bloco removido`);
        }
        return changes;
    }

    // ---------- VS Code ----------

    /** Arquivos de configuração que existem (pacote normal, VSCodium, Flatpak). */
    vscodeTargets() {
        const config = GLib.get_user_config_dir();
        const flatpak = join(GLib.get_home_dir(), '.var', 'app');
        return [
            ['VS Code', join(config, 'Code')],
            ['VSCodium', join(config, 'VSCodium')],
            ['VS Code (Flatpak)', join(flatpak, 'com.visualstudio.code', 'config', 'Code')],
            ['VSCodium (Flatpak)', join(flatpak, 'com.vscodium.codium', 'config', 'VSCodium')],
        ].filter(([, dir]) => GLib.file_test(join(dir, 'User'), GLib.FileTest.IS_DIR))
            .map(([name, dir]) => ({name, path: join(dir, 'User', 'settings.json')}));
    }

    /** 'native' ou 'forced', como está no settings.json. */
    vscodeMode(path) {
        return getRaw(readText(path) ?? '', TITLE_KEY) === '"native"' ? 'native' : 'forced';
    }

    vscodeCanRevert(path) {
        return `vscode:${path}` in this.backups;
    }

    applyVscode(path) {
        const text = readText(path) ?? '';
        const before = getRaw(text, TITLE_KEY);
        const next = setRaw(text, TITLE_KEY, '"native"');
        const changes = [];
        const copy = backupCopy(path, text || null);
        if (copy)
            changes.push(`cópia de segurança: ${copy}`);
        writeText(path, next);
        this._setBackup(`vscode:${path}`, {before});
        changes.push(`${path}`, `${TITLE_KEY}: ${before ?? '(padrão: "custom")'} → "native"`);
        return changes;
    }

    revertVscode(path) {
        const saved = this.backups[`vscode:${path}`];
        if (!saved)
            return [];
        const text = readText(path) ?? '';
        writeText(path, saved.before === null
            ? removeKey(text, TITLE_KEY) : setRaw(text, TITLE_KEY, saved.before));
        this._setBackup(`vscode:${path}`, null);
        return [`${path}`, `${TITLE_KEY}: "native" → ${saved.before ?? '(padrão)'}`];
    }

    // ---------- Chromium (só leitura) ----------

    chromiumTargets() {
        const config = GLib.get_user_config_dir();
        return [
            ['Brave Origin', 'BraveSoftware/Brave-Origin', 'brave'],
            ['Brave', 'BraveSoftware/Brave-Browser', 'brave'],
            ['Chromium', 'chromium', 'chromium'],
            ['Google Chrome', 'google-chrome', 'chromium'],
        ].map(([name, dir, key]) => ({name, key, path: join(config, dir, 'Default', 'Preferences')}))
            .filter(t => GLib.file_test(t.path, GLib.FileTest.EXISTS));
    }

    /** A opção "Usar barra de título e bordas do sistema" está ligada? */
    chromiumSystemFrame(path) {
        try {
            return JSON.parse(readText(path)).browser?.custom_chrome_frame === false;
        } catch {
            return false;
        }
    }
}
