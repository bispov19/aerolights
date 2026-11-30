// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// genie.js — o efeito Gênio ao minimizar/restaurar.
//
// A animação (GenieDeform, GenieAnimation) e a matemática (genieMath.js) são
// cópias fiéis da Orla Dock; só mudam os nomes registrados no GObject, que
// não podem se repetir entre as duas. O que é nosso: decidir se o efeito roda
// e para onde a janela vai.
//
// Nunca dois genies ao mesmo tempo:
//   1. com a Orla Dock ativa e o Gênio dela ligado, este aqui não faz nada;
//   2. mesmo se os dois chegassem a rodar, quem chega primeiro tira a janela
//      de Main.wm._minimizing, e o segundo não a encontra mais lá.
//
// Main.wm._minimizing/_unminimizing são internos do Shell. Se um dia mudarem,
// o `?.has` detecta e a animação nativa simplesmente roda.

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';

import {Position, genieSetup, genieVertex} from './genieMath.js';

export const ORLA_UUID = 'orla-dock@viniciusbispo19';
const ORLA_GENIE = 0;           // minimize-effect da Orla: 0 = Gênio
const FALLBACK_ICON = 48;

// ---------- Cópia fiel da Orla Dock (lib/minimizeEffects.js) ----------

const ALONG_TILES = 64;     // ladrilhos na direção da dock (onde há curva)
const ACROSS_TILES = 4;     // na outra direção a deformação é reta

const GenieDeform = GObject.registerClass(
class AeroLightsGenieDeform extends Clutter.DeformEffect {
    /** @param {object} setup - resultado de genieSetup() */
    _init(setup) {
        super._init();
        this.progress = 0;
        this._s = setup;
        const vertical = setup.position === Position.LEFT || setup.position === Position.RIGHT;
        if (vertical)
            this.set_n_tiles(ALONG_TILES, ACROSS_TILES);
        else
            this.set_n_tiles(ACROSS_TILES, ALONG_TILES);
    }

    retarget(setup) {
        this._s = setup;
    }

    vfunc_deform_vertex(width, height, v) {
        if (this.progress <= 0)
            return;
        const [x, y] = genieVertex(this._s, v.tx, v.ty, this.progress);
        // A textura pode ter tamanho diferente do ator (sombras da janela).
        v.x = x * width / this._s.w;
        v.y = y * height / this._s.h;
    }

    // A janela deformada sai dos próprios limites; devolver false diz ao
    // Clutter "não sei calcular a área", e ele redesenha o que for preciso.
    vfunc_modify_paint_volume(_volume) {
        return false;
    }
});

class GenieAnimation {
    constructor(actor, iconRect, position, reverse, duration, onDone, tracker = null) {
        this._actor = actor;
        this._reverse = reverse;
        this._onDone = onDone;

        const [x, y] = actor.get_position();
        const [w, h] = actor.get_size();
        // O funil é calculado em relação à janela (que fica parada).
        const setupFor = rect => genieSetup(position, w, h, {
            x: rect.x - x, y: rect.y - y,
            width: rect.width, height: rect.height,
        });
        this._effect = new GenieDeform(setupFor(iconRect));
        this._effect.progress = reverse ? 1 : 0;
        actor.add_effect_with_name('aerolights-genie', this._effect);

        // slow_down_factor: o "câmera lenta" de depuração do GNOME; actor.ease()
        // já respeita, mas um Timeline criado à mão precisa multiplicar.
        this._timeline = new Clutter.Timeline({
            actor,
            duration: duration * St.Settings.get().slow_down_factor,
        });
        this._timeline.connect('new-frame', () => {
            // O ícone pode estar se mexendo (o espaço da
            // miniatura abrindo, a dock se recentralizando, a ampliação),
            // então o funil mira na posição dele AGORA.
            const rect = tracker?.();
            if (rect)
                this._effect.retarget(setupFor(rect));
            const t = this._timeline.get_progress();
            this._effect.progress = reverse ? 1 - t : t;
            this._effect.invalidate();
            actor.get_parent()?.queue_redraw();
        });
        this._timeline.connect('completed', () => this.finish());
        this._timeline.start();
    }

    finish() {
        if (!this._timeline)
            return;
        this._timeline.stop();
        this._timeline = null;
        this._actor.remove_effect(this._effect);
        this._effect = null;
        this._onDone();
    }
}

// ---------- Nosso ----------

/** Respeita "Animações" e "Reduzir movimento" (como a Orla Dock). */
function animationsEnabled() {
    const settings = St.Settings.get();
    return settings.enable_animations &&
        settings.reduced_motion !== St.ReducedMotion.REDUCE;
}

/** A borda do monitor mais perto do ícone (a Orla sabe; nós deduzimos). */
function nearestEdge(rect, monitor) {
    const cx = rect.x + rect.width / 2, cy = rect.y + rect.height / 2;
    const distances = [
        [Position.BOTTOM, monitor.y + monitor.height - cy],
        [Position.TOP, cy - monitor.y],
        [Position.LEFT, cx - monitor.x],
        [Position.RIGHT, monitor.x + monitor.width - cx],
    ];
    return distances.reduce((a, b) => (b[1] < a[1] ? b : a))[0];
}

export class GenieEffect {
    constructor(settings) {
        this._settings = settings;
        this._running = new Map();   // ator da janela → GenieAnimation
        this._orlaSettings = null;

        Main.extensionManager.connectObject('extension-state-changed', (_m, extension) => {
            if (extension.uuid === ORLA_UUID)
                this._orlaSettings = null;
        }, this);
        global.window_manager.connectObject(
            'minimize', (_wm, actor) => this._onMinimize(actor),
            'unminimize', (_wm, actor) => this._onUnminimize(actor),
            'kill-window-effects', (_wm, actor) => this._finish(actor),
            'destroy', (_wm, actor) => this._finish(actor),
            this);
    }

    destroy() {
        Main.extensionManager.disconnectObject(this);
        global.window_manager.disconnectObject(this);
        for (const actor of [...this._running.keys()])
            this._finish(actor);
        this._orlaSettings = null;
    }

    isAnimating(actor) {
        return this._running.has(actor);
    }

    /** A Orla Dock está ativa e com o Gênio dela ligado? */
    orlaGenieActive() {
        const orla = Main.extensionManager.lookup(ORLA_UUID);
        if (orla?.state !== ExtensionState.ACTIVE)
            return false;
        try {
            this._orlaSettings ??= orla.stateObj.getSettings();
            return this._orlaSettings.get_enum('minimize-effect') === ORLA_GENIE;
        } catch {
            // Sem como saber: na dúvida, deixa com ela.
            return true;
        }
    }

    _useGenie() {
        return this._settings.get_boolean('enabled') &&
            !this._settings.get_boolean('buttons-only') &&
            this._settings.get_boolean('genie-enabled') &&
            animationsEnabled() && !this.orlaGenieActive();
    }

    _onMinimize(actor) {
        if (!this._useGenie() || !Main.wm._minimizing?.has(actor))
            return;
        Main.wm._minimizing.delete(actor);
        this._resetActor(actor);
        this._start(actor, false, () => global.window_manager.completed_minimize(actor));
    }

    _onUnminimize(actor) {
        if (!this._useGenie() || !Main.wm._unminimizing?.has(actor))
            return;
        Main.wm._unminimizing.delete(actor);
        this._resetActor(actor);
        this._start(actor, true, () => global.window_manager.completed_unminimize(actor));
    }

    /** Desfaz o que a animação nativa já tinha começado (como na Orla Dock). */
    _resetActor(actor) {
        actor.remove_all_transitions();
        actor.set_scale(1, 1);
        actor.set_pivot_point(0, 0);
        actor.opacity = 255;
        const rect = actor.meta_window.get_buffer_rect();
        actor.set_position(rect.x, rect.y);
    }

    /**
     * Para onde a janela vai: o ícone informado por uma dock ou painel, o
     * ícone no Dash (se estiver na tela) ou o centro inferior do monitor.
     */
    _iconRect(window, monitor) {
        const [ok, rect] = window.get_icon_geometry();
        if (ok && rect.width > 0 && rect.height > 0)
            return {x: rect.x, y: rect.y, width: rect.width, height: rect.height};

        const app = Shell.WindowTracker.get_default().get_window_app(window);
        const dash = Main.overview.dash;
        if (app && dash?.mapped) {
            const item = dash._box?.get_children()
                .find(child => child.child?._delegate?.app === app);
            if (item?.mapped) {
                const box = item.child.get_transformed_extents();
                return {
                    x: box.origin.x, y: box.origin.y,
                    width: box.size.width, height: box.size.height,
                };
            }
        }
        return {
            x: monitor.x + (monitor.width - FALLBACK_ICON) / 2,
            y: monitor.y + monitor.height - FALLBACK_ICON / 2,
            width: FALLBACK_ICON,
            height: FALLBACK_ICON,
        };
    }

    _start(actor, reverse, done) {
        const window = actor.meta_window;
        const monitor = Main.layoutManager.monitors[window.get_monitor()] ??
            Main.layoutManager.primaryMonitor;
        const icon = this._iconRect(window, monitor);
        const position = nearestEdge(icon, monitor);
        // A dock pode se mexer durante a animação: mira no ícone AGORA.
        const tracker = () => this._iconRect(window, monitor);
        const duration = this._settings.get_int('genie-duration');
        this._running.set(actor, new GenieAnimation(actor, icon, position, reverse, duration, () => {
            this._running.delete(actor);
            done();
        }, tracker));
    }

    _finish(actor) {
        this._running.get(actor)?.finish();
    }
}
