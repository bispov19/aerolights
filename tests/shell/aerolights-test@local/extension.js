// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// Testes do AeroLights, rodando DENTRO de um GNOME Shell descartável
// (scripts/test-shell.sh). Cada verificação imprime ALTEST PASS/FAIL.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const UUID = 'aerolights@bispov19';
const ORLA = 'orla-dock@viniciusbispo19';
const OUT = GLib.getenv('AL_OUT');
const ONLY = (GLib.getenv('AL_ONLY') ?? '').split(',').filter(s => s);

const sleep = ms => new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    r();
    return GLib.SOURCE_REMOVE;
}));
const log = (...a) => console.log('ALTEST', a.join(' '));
const check = (ok, what, detail = '') => log(ok ? 'PASS' : 'FAIL', what, ok ? '' : detail);
const waitFor = async (fn, ms = 8000) => {
    for (let t = 0; t < ms; t += 50) {
        if (fn())
            return true;
        await sleep(50);
    }
    return !!fn();
};
const manager = () => Main.extensionManager.lookup(UUID)?.stateObj?._manager ?? null;
const settings = () => Main.extensionManager.lookup(UUID).stateObj.getSettings();
const deco = w => manager()?.decorationFor(w.get_compositor_private());

async function shot(name) {
    const file = Gio.File.new_for_path(`${OUT}/${name}.png`);
    const stream = file.replace(null, false, Gio.FileCreateFlags.NONE, null);
    await new Promise(r => new Shell.Screenshot().screenshot(false, stream, (o, res) => {
        o.screenshot_finish(res);
        r();
    }));
    stream.close(null);
}

class Mouse {
    constructor() {
        this._dev = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    }

    async move(x, y) {
        this._dev.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
        await sleep(90);
    }

    async press(down) {
        this._dev.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY,
            down ? Clutter.ButtonState.PRESSED : Clutter.ButtonState.RELEASED);
        await sleep(40);
    }

    async click(x, y) {
        await this.move(x, y);
        await this.press(true);
        await this.press(false);
        await sleep(150);
    }

    async doubleClick(x, y) {
        await this.move(x, y);
        for (let i = 0; i < 2; i++) {
            await this.press(true);
            await this.press(false);
        }
        await sleep(400);
    }
}

async function spawn(argv, match = null, env = {}) {
    const before = new Set(global.get_window_actors().map(a => a.meta_window));
    const l = new Gio.SubprocessLauncher({flags: Gio.SubprocessFlags.NONE});
    l.setenv('WAYLAND_DISPLAY', GLib.getenv('AL_WAYLAND'), true);
    l.setenv('XDG_SESSION_TYPE', 'wayland', true);
    l.setenv('XDG_CURRENT_DESKTOP', 'GNOME', true);
    l.setenv('GTK_A11Y', 'none', true);
    for (const [k, v] of Object.entries(env))
        l.setenv(k, v, true);
    const proc = l.spawnv(argv);
    let win = null;
    await waitFor(() => {
        win = global.get_window_actors().map(a => a.meta_window).find(w =>
            !before.has(w) && !w.is_override_redirect() && w.get_frame_rect().width > 50 &&
            (match ? match(w) : w.get_window_type() === Meta.WindowType.NORMAL));
        return win;
    }, 25000);
    await sleep(1200);
    if (Main.overview.visible) {
        Main.overview.hide();
        await sleep(600);
    }
    return {proc, win};
}
const editor = () => spawn(['gnome-text-editor', '--standalone']);

/** Centro de um botão na tela. */
function center(w, kind) {
    const light = deco(w)._lights.lights.find(l => l.kind === kind);
    const b = light.get_transformed_extents();
    return [b.origin.x + b.size.width / 2, b.origin.y + b.size.height / 2];
}

function countActors() {
    let n = 0;
    const walk = a => {
        if (a.name?.startsWith('aerolights'))
            n++;
        a.get_children().forEach(walk);
    };
    walk(global.stage);
    return n;
}
function readStrip(w, dx, width, height) {
    const f = w.get_frame_rect(), b = w.get_buffer_rect();
    const source = deco(w)._mask?._source ?? deco(w)._content();
    return manager().sampler.read(source, {
        x: f.x - b.x + dx - source.x, y: f.y - b.y - source.y, width, height,
    }, global.display.get_monitor_scale(w.get_monitor()));
}
const deforms = w => w.get_compositor_private().get_effects()
    .filter(e => e instanceof Clutter.DeformEffect);

let scaled = false;
async function setScales() {
    const scales = (GLib.getenv('AL_SCALES') ?? '').split(',').filter(x => x);
    if (scales.length) {
        const argv = ['gdctl', 'set'];
        scales.forEach((scale, i) => argv.push('--logical-monitor',
            ...i === 0 ? ['--primary'] : ['--right-of', `Meta-${i - 1}`],
            '--monitor', `Meta-${i}`, '--scale', scale));
        const p = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDERR_PIPE);
        const err = await new Promise(r => p.communicate_utf8_async(null, null,
            (o, res) => r(o.communicate_utf8_finish(res)[2])));
        if (err)
            log('INFO gdctl:', err.trim().split('\n').at(-1));
        await sleep(3000);
    }
}

const tests = {
    async basics(mouse) {
        const {proc, win} = await editor();
        win.move_resize_frame(true, 200, 120, 900, 560);
        await sleep(700);
        const d = deco(win);
        check(!!d?._lights, 'janela GTK ganhou botões');
        const f = win.get_frame_rect();
        const [cx, cy] = center(win, 'close');
        check(await waitFor(() => d._controls.left, 4000), 'controles nativos detectados');
        await sleep(300);
        const [, cyNow] = center(win, 'close');
        check(Math.abs(cx - f.x - 19) <= 0.6 && Math.abs(cyNow - f.y - 23) <= 1,
            'margem da referência e centro na altura da barra', `${cx - f.x},${cyNow - f.y}`);
        check(d._mask?.cover.mapped, 'nativos mascarados');
        check(!d._shadow, 'somente botões: sem sombra');
        settings().set_boolean('buttons-only', false);
        await sleep(500);
        check(d._shadow?.visible && d._shadow.opacity > 0, 'somente botões desligado: sombra ligada');

        await mouse.move(...center(win, 'minimize'));
        await sleep(300);
        check(d._lights.lights.every(l => l._glyph.opacity === 255), 'hover mostra os 3 símbolos');
        await shot('hover');
        await mouse.move(f.x + 450, f.y + 300);
        await sleep(400);
        check(d._lights.lights.every(l => l._glyph.opacity === 0), 'sair esconde os símbolos');

        await mouse.click(...center(win, 'maximize'));
        await sleep(700);
        check(win.is_maximized(), 'verde maximiza');
        check(d._shadow.opacity === 0, 'sem sombra quando maximizada');
        await shot('maximized');
        await mouse.click(...center(win, 'maximize'));
        await sleep(700);
        check(!win.is_maximized(), 'verde restaura');

        // Fora dos botões o clique é do app: duplo clique na barra do GTK.
        const f2 = win.get_frame_rect();
        await mouse.doubleClick(f2.x + 640, f2.y + 22);
        check(await waitFor(() => win.is_maximized(), 2500), 'duplo clique na barra do sistema maximiza');
        await mouse.doubleClick(640, win.get_frame_rect().y + 22);
        check(await waitFor(() => !win.is_maximized(), 2500), 'duplo clique na barra do sistema restaura');
        await sleep(600);

        // Arrastar a barra logo ao lado do grupo move a janela.
        const f3 = win.get_frame_rect();
        const right = center(win, 'maximize')[0] + 12 + 4;
        await mouse.move(f3.x + 640, f3.y + 22);
        await mouse.press(true);
        for (let i = 1; i <= 8; i++)
            await mouse.move(f3.x + 640 + i * 10, f3.y + 22 + i * 5);
        await mouse.press(false);
        await sleep(400);
        check(win.get_frame_rect().x > f3.x + 20, 'arrastar a barra move a janela', `${right}`);
        const [mx] = center(win, 'close');
        check(Math.abs(mx - win.get_frame_rect().x - 19) <= 1, 'botões seguem a janela');

        win.make_fullscreen();
        await sleep(700);
        check(!d._lights.visible && d._shadow.opacity === 0, 'tela cheia esconde tudo');
        win.unmake_fullscreen();
        await sleep(700);
        check(d._lights.visible, 'botões voltam depois da tela cheia');

        const other = await editor();
        other.win.move_resize_frame(true, 700, 300, 700, 480);
        await sleep(600);
        check(!d._lights._focused, 'janela sem foco fica cinza');
        check(deco(other.win)._lights._focused, 'janela com foco fica colorida');
        check(d._shadow.opacity < deco(other.win)._shadow.opacity, 'sombra mais fraca sem foco');
        await shot('two-windows');

        other.win.change_workspace_by_index(1, true);
        await sleep(400);
        check(!deco(other.win)._lights.mapped, 'botões somem com a janela em outro workspace');
        other.win.change_workspace_by_index(0, false);
        await sleep(400);
        Main.overview.show();
        await sleep(1200);
        await shot('overview');
        Main.overview.hide();
        await sleep(900);

        Main.activateWindow(other.win);
        await sleep(500);
        await mouse.click(...center(other.win, 'close'));
        check(await waitFor(() => !global.get_window_actors().some(a => a.meta_window === other.win), 4000),
            'vermelho fecha');
        Main.activateWindow(win);
        await sleep(400);
        await mouse.click(...center(win, 'minimize'));
        check(await waitFor(() => win.minimized, 3000), 'amarelo minimiza');
        proc.force_exit();
        other.proc.force_exit();
        settings().reset('buttons-only');
        await sleep(800);
    },

    async genie() {
        const {proc, win} = await editor();
        win.move_resize_frame(true, 300, 120, 800, 520);
        await sleep(600);
        const orlaOn = !!Main.extensionManager.lookup(ORLA);
        const orla = orlaOn ? Main.extensionManager.lookup(ORLA).stateObj.getSettings() : null;
        const run = async (name = null) => {
            let max = 0;
            const names = new Set();
            const watch = async ms => {
                for (let t = 0; t < ms; t += 25) {
                    const list = deforms(win);
                    max = Math.max(max, list.length);
                    list.forEach(e => names.add(e.name));
                    await sleep(25);
                }
            };
            win.minimize();
            if (name) {
                await watch(520);
                await shot(name);
                await watch(1200);
            }
            await watch(800);
            const minimized = win.minimized && !win.get_compositor_private().visible;
            win.unminimize();
            await watch(1400);
            return {max, names: [...names].join(), minimized};
        };
        const d = deco(win);
        settings().set_boolean('buttons-only', false);
        await sleep(300);
        check(!settings().get_boolean('genie-enabled'), 'genie vem desligado por padrão');
        if (!orlaOn) {
            const off = await run();
            check(off.max === 0, 'genie desligado: nenhum efeito', JSON.stringify(off));
        }
        settings().set_boolean('genie-enabled', true);
        // Devagar na primeira vez, para a captura pegar o meio do caminho.
        (orla ?? settings()).set_int(orla ? 'minimize-duration' : 'genie-duration', 1000);
        let r = await run(`genie-${orlaOn ? 'orla' : 'alone'}`);
        (orla ?? settings()).reset(orla ? 'minimize-duration' : 'genie-duration');
        const mine = 'aerolights-genie', theirs = 'orla-genie';
        check(r.max === 1 && r.names === (orlaOn ? theirs : mine),
            `genie ${orlaOn ? 'só da Orla Dock' : 'do AeroLights sozinho'}`, JSON.stringify(r));
        check(r.minimized, 'janela terminou minimizada');
        await sleep(500);
        check(d._shadow.opacity > 0 && !win.minimized, 'sombra voltou depois do genie', `${d._shadow.opacity}`);

        if (orlaOn) {
            orla.set_enum('minimize-effect', 1);
            r = await run();
            check(r.max === 0, 'Orla em Escala: continua sendo da Orla (nenhum genie)', JSON.stringify(r));
            orla.reset('minimize-effect');
        } else {
            settings().set_boolean('genie-enabled', false);
            r = await run();
            check(r.max === 0, 'genie desligado: animação do GNOME', JSON.stringify(r));
            await sleep(400);
            check(d._shadow.opacity > 0, 'sombra voltou depois da animação do GNOME');
        }
        settings().reset('genie-enabled');
        r = await run();
        check(r.names !== 'aerolights-genie', 'de volta ao padrão: sem genie do AeroLights', JSON.stringify(r));
        settings().reset('buttons-only');
        proc.force_exit();
        await sleep(800);
    },

    async dialogs() {
        const {proc, win} = await spawn(['gjs', '-m', `${GLib.getenv('AL_TESTS')}/fixture.js`]);
        await sleep(800);
        const all = global.get_window_actors().map(a => a.meta_window)
            .filter(w => w.get_title()?.startsWith('AL '));
        const dialog = all.find(w => w.get_title() === 'AL dialog');
        check(!!deco(win) && !!dialog, 'janela e diálogo abertos', all.map(w => w.get_title()).join());
        check(dialog && !deco(dialog)?._lights, 'diálogo modal não ganha botões');
        const main = all.find(w => w.get_title() === 'AL main');
        check(!!main && !!deco(main)?._lights, 'janela normal ganha botões');
        proc.force_exit();
        await sleep(800);
    },

    /**
     * Abre os apps e confere, a cada quadro pintado, se algum controle nativo
     * chegou à tela: conteúdo visível sem a máscara em cima deles.
     */
    async opening() {
        const list = (GLib.getenv('AL_APPS') ?? '[]') !== '[]' ? JSON.parse(GLib.getenv('AL_APPS'))
            : [{name: 'editor', argv: ['gnome-text-editor', '--standalone']},
                {name: 'relayout', argv: ['gjs', '-m', `${GLib.getenv('AL_TESTS')}/fixture-relayout.js`, '60']},
                {name: 'controles à direita', argv: ['gjs', '-m', `${GLib.getenv('AL_TESTS')}/fixture-right.js`]}];
        for (const pass of ['primeira vez', 'de novo']) {
            for (const {name, argv, env, wait} of list) {
                const frames = [];
                const seen = new Map();
                let start = 0;
                const id = global.stage.connect('after-paint', () => {
                    for (const actor of global.get_window_actors()) {
                        const d = manager()?._decorations.get(actor);
                        if (!d?._lights || !actor.visible)
                            continue;
                        start ||= GLib.get_monotonic_time();
                        const content = d._content();
                        const shown = !!content && content.opacity > 0 && actor.opacity > 8;
                        const c = d._controls.left ?? d._controls.right;
                        frames.push({t: (GLib.get_monotonic_time() - start) / 1000, shown,
                            x: c ? Math.round(c.flatX) : null, max: actor.meta_window.is_maximized(), conf: d._confirmed, prov: d._provisionalUntil > 0, size: `${actor.width}x${actor.height}`, win: actor.meta_window.get_id()});
                    }
                });
                const r = await spawn(argv, null, env);
                await sleep(wait ?? 2500);
                global.stage.disconnect(id);
                const last = [...manager()._decorations.values()].filter(d => d._lights).at(-1);
                const final = last && (last._controls.left ?? last._controls.right);
                const mine = frames.filter(f => f.win === last?.window.get_id());
                const bare = mine.filter(f => f.shown && final && (f.x === null || Math.abs(f.x - final.flatX) > 4));
                const reveal = mine.find(f => f.shown);
                const first = mine[0]?.t ?? 0;
                log('INFO', name, pass, `quadros ${mine.length}, conteúdo aparece em ${reveal ? Math.round(reveal.t - first) : '?'} ms,`,
                    `quadros com nativo à mostra ${bare.length}${bare.length ? ` (até ${Math.round(bare.at(-1).t - first)} ms)` : ''}, nativos ${final?.side ?? 'nenhum'}`);
                if (bare.length) {
                    let prev = '';
                    log('INFO  ', mine.map(f => [`${Math.round(f.t - first)}ms`, f.shown ? 'v' : '-', f.x, f.max ? 'max' : '', f.conf ? 'conf' : '', f.prov ? 'prov' : '', f.size]).filter(a => {
                        const k = a.slice(1).join();
                        const keep = k !== prev;
                        prev = k;
                        return keep;
                    }).slice(0, 14).map(a => a.join(' ')).join(' | '));
                }
                check(!!final && bare.length === 0 && !!reveal, `abertura ${name} (${pass}): nenhum quadro com nativo à mostra`);
                for (const a of global.get_window_actors())
                    a.meta_window.delete(global.get_current_time());
                await sleep(900);
                r.proc.force_exit();
                await sleep(600);
            }
        }
    },

    async relayout() {
        const {proc, win} = await spawn(['gjs', '-m', `${GLib.getenv('AL_TESTS')}/fixture-relayout.js`, '6']);
        const d = deco(win);
        check(await waitFor(() => d._controls.left, 4000), 'controles achados antes da mudança', JSON.stringify({src: d._content()?.width, b: d.window.get_buffer_rect().width, f: d.window.get_frame_rect().width, s: d._searches, smp: d._sampling, due: d._dueId, conf: d._confirmed, held: d._held, n: d.actor.get_children().map(c => [c.name, c.constructor.name, c.width, c.height, c.x]), scale: d._scale(), vis: d.actor.mapped}));
        const before = d.describe().buttons.x;
        check(Math.abs(before - 11) <= 0.6, 'antes: na margem', `${before}`);
        const moved = await waitFor(() => d._controls.left?.area.x1 > 40, 9000);
        await sleep(300);
        const after = d.describe().buttons.x;
        check(moved && after > 50 && after < 58, 'app ganhou barra lateral: botões acompanham', `${after}`);
        await shot('relayout');
        proc.force_exit();
        await sleep(800);
    },

    async strip(mouse) {
        settings().set_string('profiles', JSON.stringify({
            'org.gnome.texteditor': {strip: 300, corner: 'left'},
        }));
        const {proc, win} = await editor();
        win.move_resize_frame(true, 200, 120, 900, 560);
        await sleep(600);
        const d = deco(win);
        check(!!d._strip, 'perfil com faixa cria a faixa');
        const b = d._strip.get_transformed_extents();
        const [x, y] = [b.origin.x + 200, b.origin.y + 15];
        await mouse.doubleClick(x, y);
        check(win.is_maximized(), 'duplo clique na faixa maximiza');
        await sleep(600);
        const b2 = d._strip.get_transformed_extents();
        await mouse.doubleClick(b2.origin.x + 200, b2.origin.y + 15);
        check(await waitFor(() => !win.is_maximized(), 2000), 'duplo clique na faixa restaura');
        await sleep(900);
        const f = win.get_frame_rect();
        const b3 = d._strip.get_transformed_extents();
        const [sx, sy] = [b3.origin.x + 200, b3.origin.y + 15];
        await mouse.move(sx, sy);
        await mouse.press(true);
        for (let i = 1; i <= 8; i++)
            await mouse.move(sx + i * 10, sy + i * 6);
        await mouse.press(false);
        await sleep(500);
        check(win.get_frame_rect().x > f.x + 20, 'arrastar a faixa move a janela',
            `${f.x} → ${win.get_frame_rect().x}`);
        settings().reset('profiles');
        proc.force_exit();
        await sleep(800);
    },

    async profiles() {
        const {proc, win} = await editor();
        await sleep(500);
        const set = p => settings().set_string('profiles', JSON.stringify({'org.gnome.texteditor': p}));
        set({mode: 'off'});
        await sleep(200);
        check(!deco(win)._lights, 'perfil "off": sem botões');
        set({corner: 'right', dx: 5});
        await sleep(300);
        const f = win.get_frame_rect();
        check(center(win, 'close')[0] > f.x + f.width / 2, 'perfil à direita');
        settings().reset('profiles');
        settings().set_strv('ignored-apps', ['org.gnome.TextEditor']);
        await sleep(200);
        check(!deco(win)._lights && !deco(win)._shadow, 'app ignorado: nada');
        settings().reset('ignored-apps');
        settings().set_boolean('enabled', false);
        await sleep(200);
        check(countActors() === 0, 'desligar tudo remove os atores');
        settings().reset('enabled');
        await sleep(200);
        check(!!deco(win)._lights, 'ligar de novo recria');
        proc.force_exit();
        await sleep(800);
    },

    async monitors(mouse) {
        const n = Main.layoutManager.monitors.length;
        if (n < 2) {
            log('INFO um monitor só; pulando');
            return;
        }
        await setScales();
        const {proc, win} = await editor();
        for (let i = 0; i < n; i++) {
            const m = Main.layoutManager.monitors[i];
            win.move_to_monitor(i);
            win.move_resize_frame(true, m.x + 60, m.y + 80, 700, 460);
            await sleep(800);
            const f = win.get_frame_rect();
            const [cx, cy] = center(win, 'close');
            check(Math.abs(cx - f.x - 19) <= 1 && Math.abs(cy - f.y - 23) <= 1,
                `monitor ${i} (escala ${global.display.get_monitor_scale(i)}): posição certa`, `${cx - f.x},${cy - f.y}`);
            await mouse.click(...center(win, 'maximize'));
            await sleep(700);
            check(win.is_maximized() && win.get_monitor() === i, `monitor ${i}: clique certo`);
            win.unmaximize();
            await sleep(500);
            await shot(`monitor-${i}`);
        }
        proc.force_exit();
        await sleep(800);
    },

    async leaks() {
        const before = countActors();
        for (let i = 0; i < 4; i++) {
            const {proc, win} = await editor();
            win.delete(global.get_current_time());
            await waitFor(() => !global.get_window_actors().some(a => a.meta_window === win), 4000);
            proc.force_exit();
        }
        await sleep(600);
        check(countActors() === before, 'nenhum ator sobra ao fechar janelas', `${before} → ${countActors()}`);
        const known = new Set(global.get_window_actors());
        check([...manager()._decorations.keys()].every(a => known.has(a)), 'nenhuma janela fechada fica na lista');
    },

    async apps() {
        const list = JSON.parse(GLib.getenv('AL_APPS') || '[]');
        if (GLib.getenv('AL_RAW')) {
            // Só para medir os botões nativos: sem os nossos por cima.
            settings().set_boolean('enabled', false);
        }
        for (const {name, argv, env, wait, click, cls, profiles, native} of list) {
            if (profiles)
                settings().set_string('profiles', JSON.stringify(profiles));
            else
                settings().reset('profiles');
            let r;
            try {
                r = await spawn(argv, null, env);
            } catch (e) {
                check(false, `app ${name}: abrir`, e.message);
                continue;
            }
            if (!r.win) {
                check(false, `app ${name}: a janela não abriu`);
                continue;
            }
            await sleep(wait ?? 2500);
            const pick = () => {
                const all = global.get_window_actors().map(a => a.meta_window);
                return all.find(w => cls && w.get_wm_class() === cls && w.resizeable) ??
                    global.display.focus_window ?? r.win;
            };
            let w = pick();
            if (click) {
                const f = w.get_frame_rect();
                await new Mouse().click(f.x + click[0] * f.width, f.y + click[1] * f.height);
                await sleep(5000);
                w = pick();
            }
            if (w.is_maximized())
                w.unmaximize();
            await sleep(500);
            if (GLib.getenv('AL_SCALES') && !scaled) {
                scaled = true;
                await setScales();
            }
            w.move_resize_frame(true, 100, 100, 1000, 620);
            await sleep(1000);
            const d = deco(w), f = w.get_frame_rect();
            log('INFO', name, `cls=${w.get_wm_class()} x11=${w.get_client_type() === Meta.WindowClientType.X11}`,
                `gtk=${w.get_gtk_application_id()} sandbox=${w.get_sandboxed_app_id()}`,
                `frame=${f.x},${f.y},${f.width}x${f.height}`,
                d ? `${d.decision.strategy}: ${d.decision.reason}` : 'sem decoração');
            Main.activateWindow(w);
            await sleep(500);
            if (GLib.getenv('AL_RAW')) {
                await shot(`raw-${name}`);
                for (const a of global.get_window_actors())
                    a.meta_window.delete(global.get_current_time());
                await sleep(1500);
                r.proc.force_exit();
                continue;
            }
            Main.activateWindow(w);
            await sleep(400);
            if (native === 'off') {
                check(d?.decision.strategy === 'none' && !d._lights && !d._mask && !d._shadow, `app ${name}: ignorado, sem nada nosso`);
                await shot(`app-${name}`);
                for (const a of global.get_window_actors())
                    a.meta_window.delete(global.get_current_time());
                await sleep(1200);
                r.proc.force_exit();
                continue;
            }
            if (GLib.getenv('AL_DEBUG')) {
                const a = w.get_compositor_private();
                const v = a.get_paint_volume();
                log('INFO debug', a.get_effects().map(e => `${e.name}:${e.enabled}`).join(), v ? `${v.get_origin().x},${v.get_origin().y} ${v.get_width()}x${v.get_height()}` : 'sem volume',
                    `ator ${a.width}x${a.height}`, a.get_children().map(c => `${c.name ?? c.constructor.name} ${c.x},${c.y}`).join(' | '), 'clip', a.has_clip, 'r', a.get_parent()?.name);
            }
            check(!!d?._lights?.visible && d._lights.mapped, `app ${name}: botões na tela`);
            await waitFor(() => d._controls.left || d._controls.right, 5000);
            await sleep(400);
            const g = d.describe();
            log('INFO geometria', JSON.stringify({app: name, b: g.buttons, n: g.native, strategy: g.strategy}));
            const phys = v => Math.abs(v - Math.round(v)) < 0.02;
            check(phys(g.buttons.physicalSize) && phys(g.buttons.physicalPitch) &&
                Math.abs(g.buttons.size - 16) <= 0.5 && Math.abs(g.buttons.pitch - 26) <= 0.5,
                `app ${name}: D = 16 e passo de 26, em pixels inteiros`);
            check(Math.abs(g.buttons.centerY - g.buttons.expectedCenterY) <= 0.6, `app ${name}: centro na altura da barra`);
            const strips = async suffix => {
                if (!GLib.getenv('AL_STRIPS'))
                    return;
                const GdkPixbuf = (await import('gi://GdkPixbuf')).default;
                const fr = w.get_frame_rect();
                for (const [side, x] of [['left', fr.x], ['right', fr.x + fr.width - 220]]) {
                    const i = await readStrip(w, x - fr.x, 220, 72);
                    GdkPixbuf.Pixbuf.new_from_bytes(new GLib.Bytes(i.data), GdkPixbuf.Colorspace.RGB, i.channels === 4,
                        8, i.width, i.height, i.stride).savev(`${OUT}/strip-${name}${suffix}-${side}.png`, 'png', [], []);
                }
            };
            await strips('');
            if (native !== undefined)
                check((g.native?.side ?? 'none') === native, `app ${name}: nativos ${native}`, JSON.stringify(g.native));
            {
                // Lado: o dos controles do app. À direita, o fechar na ponta e nada
                // à esquerda de onde os controles dele começavam.
                const lights = Object.fromEntries(d._lights.lights.map(l => [l.kind, l.get_transformed_extents().origin.x]));
                const fr = w.get_frame_rect();
                const right = (g.native?.side ?? 'left') === 'right';
                const start = right ? fr.x + fr.width - d._stripWidth + d._controls.right.area.x1 : 0;
                const groupX = d._lights.get_transformed_extents().origin.x + d._lights.inset.x;
                check(right ? lights.minimize < lights.maximize && lights.maximize < lights.close &&
                    groupX >= start - 0.5 && lights.close > fr.x + fr.width - 40
                    : lights.close < lights.minimize && lights.minimize < lights.maximize && groupX < fr.x + 120,
                `app ${name}: botões do lado ${right ? 'direito' : 'esquerdo'}, na ordem certa`, JSON.stringify({lights, start, groupX}));
            }
            await shot(`app-${name}`);
            const mouse = new Mouse();
            if (d._mask) {
                // Os nativos escondidos não podem ser acionados: clica no meio
                // de cada um que não esteja sob um botão nosso.
                const box = d._mask.shield.get_transformed_extents();
                const lights = d._lights.get_transformed_extents();
                const y = box.origin.y + box.size.height / 2;
                for (let i = 0; i < 3; i++) {
                    const x = box.origin.x + box.size.width * (i + 0.5) / 3;
                    if (x > lights.origin.x - 2 && x < lights.origin.x + lights.size.width + 2)
                        continue;
                    await mouse.click(x, y);
                    await sleep(900);
                }
                check(!w.minimized && !w.is_maximized() &&
                    global.get_window_actors().some(a => a.meta_window === w),
                    `app ${name}: nativos escondidos não respondem`);
                await mouse.move(f.x + 500, f.y + 400);
            }
            // Sem foco: cinza, sem símbolos.
            const idle = d._lights.lights.every(l => l._glyph.opacity === 0);
            check(idle, `app ${name}: símbolos só no hover`);
            global.display.unset_input_focus(global.get_current_time());
            await sleep(700);
            check(d._lights.lights.every(l => l._colorArea.opacity === 0), `app ${name}: cinza sem foco`);
            await shot(`app-${name}-unfocused`);
            await mouse.move(...center(w, 'close'));
            await sleep(400);
            check(d._lights.lights.every(l => l._colorArea.opacity === 255 && l._glyph.opacity === 255),
                `app ${name}: hover devolve cor e símbolos`);
            await shot(`app-${name}-hover`);
            Main.activateWindow(w);
            await sleep(500);
            await mouse.click(...center(w, 'maximize'));
            await sleep(900);
            check(w.is_maximized(), `app ${name}: clique no verde maximiza`);
            await sleep(1800);
            await strips('-max');
            const gm = d.describe();
            if (native !== undefined)
                check((gm.native?.side ?? 'none') === native, `app ${name}: nativos ${native} também maximizada`, JSON.stringify(gm.native));
            await shot(`app-${name}-max`);
            await mouse.click(...center(w, 'close'));
            const closed = await waitFor(() => !global.get_window_actors().some(a => a.meta_window === w), 4000);
            check(closed, `app ${name}: clique no vermelho fecha`);
            for (const a of global.get_window_actors())
                a.meta_window.delete(global.get_current_time());
            await sleep(1200);
            r.proc.force_exit();
            await sleep(500);
        }
    },

    /** Abre cada app da lista, mede e fecha, sem clicar em nada. */
    async sweep() {
        const GdkPixbuf = (await import('gi://GdkPixbuf')).default;
        if (GLib.getenv('AL_SCALES'))
            await setScales();
        for (const {name, argv, env, wait, cls} of JSON.parse(GLib.getenv('AL_APPS') || '[]')) {
            let r;
            try {
                r = await spawn(argv, null, env);
            } catch (e) {
                log('SWEEP', name, JSON.stringify({erro: e.message}));
                continue;
            }
            if (!r.win) {
                log('SWEEP', name, JSON.stringify({erro: 'a janela não abriu'}));
                r.proc.force_exit();
                continue;
            }
            await sleep(wait ?? 2500);
            const all = global.get_window_actors().map(a => a.meta_window);
            const w = all.find(x => cls && x.get_wm_class() === cls) ??
                all.filter(x => deco(x)?._lights).at(-1) ?? r.win;
            if (w.is_maximized())
                w.unmaximize();
            await sleep(400);
            w.move_resize_frame(true, 100, 100, 1000, 620);
            Main.activateWindow(w);
            await sleep(2600);
            const d = deco(w), f = w.get_frame_rect();
            log('SWEEP', name, JSON.stringify({cls: w.get_wm_class(), ...d?.describe()}));
            // O leitor vai até 220 × 72: as duas pontas da barra.
            for (const [side, dx] of [['left', 0], ['right', Math.max(0, f.width - 220)]]) {
                const i = await readStrip(w, dx, Math.min(220, f.width), Math.min(72, f.height));
                if (i) {
                    GdkPixbuf.Pixbuf.new_from_bytes(new GLib.Bytes(i.data), GdkPixbuf.Colorspace.RGB, i.channels === 4,
                        8, i.width, i.height, i.stride).savev(`${OUT}/raw-${name}-${side}.png`, 'png', [], []);
                }
            }
            await shot(`sweep-${name}`);
            for (const a of global.get_window_actors())
                a.meta_window.delete(global.get_current_time());
            await sleep(700);
            r.proc.force_exit();
            for (const a of global.get_window_actors())
                a.meta_window.kill();
            await sleep(500);
        }
    },

    /** Mexe na janela de todo jeito; os botões têm de ficar sempre no lugar. */
    async stress() {
        if (GLib.getenv('AL_SCALES'))
            await setScales();
        const list = (GLib.getenv('AL_APPS') ?? '[]') !== '[]' ? JSON.parse(GLib.getenv('AL_APPS'))
            : [{name: 'editor', argv: ['gnome-text-editor', '--standalone']},
                {name: 'controles à direita', argv: ['gjs', '-m', `${GLib.getenv('AL_TESTS')}/fixture-right.js`]}];
        for (const {name, argv, env, wait} of list) {
            const r = await spawn(argv, null, env);
            await sleep(wait ?? 2500);
            const w = [...manager()._decorations.values()].filter(d => d._lights).at(-1)?.window;
            if (!w) {
                check(false, `stress ${name}: a janela não abriu`);
                continue;
            }
            const base = deco(w).describe();
            const same = label => {
                const now = deco(w).describe();
                // À direita, o que não muda é a distância até a borda direita.
                const fromEdge = d => (d.native?.side === 'right' ? d.frame[2] - d.buttons.x : d.buttons.x);
                check(Math.abs(fromEdge(now) - fromEdge(base)) < 1 && now.native?.side === base.native?.side &&
                    Math.abs(now.buttons.centerY - (now.native?.cy ?? now.buttons.centerY)) < 1,
                `stress ${name}: ${label}`, JSON.stringify(now));
            };
            w.move_resize_frame(true, 200, 150, 900, 600);
            await sleep(1500);
            same('mudou de tamanho');
            w.maximize();
            await sleep(1500);
            same('maximizou');
            w.unmaximize();
            await sleep(1500);
            same('restaurou o tamanho');
            w.minimize();
            await sleep(1200);
            w.unminimize();
            await sleep(1800);
            same('minimizou e voltou');
            for (let i = 0; i < 20; i++) {
                w.move_frame(true, 200 + i * 7, 150 + i * 3);
                await sleep(16);
            }
            await sleep(1200);
            same('moveu');
            Main.overview.show();
            await sleep(1200);
            Main.overview.hide();
            await sleep(1500);
            same('Visão Geral');
            for (const a of global.get_window_actors())
                a.meta_window.delete(global.get_current_time());
            await sleep(900);
            r.proc.force_exit();
        }
    },

    async disable() {
        const {proc, win} = await editor();
        check(countActors() > 0, 'há atores com a extensão ligada');
        Main.extensionManager.disableExtension(UUID);
        await sleep(600);
        check(countActors() === 0, 'disable() remove todos os atores');
        check(deforms(win).length === 0, 'disable() não deixa efeitos');
        Main.extensionManager.enableExtension(UUID);
        await sleep(800);
        check(!!deco(win)?._lights, 'enable() de novo funciona');
        proc.force_exit();
    },
};

export default class AeroLightsTests extends Extension {
    enable() {
        this._run().catch(e => log('FAIL exceção', e, e.stack)).finally(() => {
            log('DONE');
            global.context.terminate();
        });
    }

    disable() {}

    async _run() {
        await sleep(5000);
        await waitFor(() => {
            if (Main.overview.visible && !Main.overview.animationInProgress)
                Main.overview.hide();
            return !Main.overview.visible;
        });
        await sleep(800);
        const ext = Main.extensionManager.lookup(UUID);
        check(!!manager(), 'extensão ligada', ext?.error ?? '');
        for (const e of [ORLA, 'soft-corners@viniciusbispo19', 'blur-my-shell@aunetx']) {
            const other = Main.extensionManager.lookup(e);
            if (other)
                log('INFO', e, 'estado', other.state, other.error ?? '');
        }
        const mouse = new Mouse();
        await mouse.move(400, 500);
        for (const [name, fn] of Object.entries(tests)) {
            if (ONLY.length ? !ONLY.includes(name) : ['apps', 'sweep'].includes(name))
                continue;
            log('INFO ---', name);
            try {
                await fn(mouse);
            } catch (e) {
                check(false, `${name}: exceção ${e}`, e.stack);
            }
        }
    }
}
