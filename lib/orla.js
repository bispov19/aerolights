// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// orla.js — a boa convivência com a Orla Dock (docs/COEXISTENCIA.md).
//
// A Orla conta o que está fazendo (lib/coexist.js dela); nós só lemos. Sem a
// Orla, ou com uma versão antiga dela, tudo aqui vale "nada está acontecendo".

import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';

export const ORLA_UUID = 'orla-dock@viniciusbispo19';

const ANIMATED = ['scale-x', 'scale-y', 'opacity', 'translation-x', 'translation-y', 'x', 'y'];

/** A Orla Dock está ativa? (Então ela é a dona do minimizar e restaurar.) */
export function orlaActive() {
    return Main.extensionManager.lookup(ORLA_UUID)?.state === ExtensionState.ACTIVE;
}

/** Alguma animação da Orla (a dock ou um Gênio) está em andamento? */
export function orlaAnimating() {
    return orlaActive() && Boolean(Main.extensionManager.lookup(ORLA_UUID).stateObj?.coexist?.animating);
}

/** O ator da janela está numa animação, de quem quer que seja? */
export function windowAnimating(actor) {
    return Boolean(actor.meta_window?._orlaAnimating) ||
        ANIMATED.some(prop => actor.get_transition(prop)) ||
        actor.get_effects().some(effect => effect instanceof Clutter.DeformEffect);
}

/**
 * Trabalho que pode esperar: roda quando nada se mexe, uma tarefa por quadro.
 * Confere antes de cada quadro, e só enquanto há o que esperar (sem timer).
 */
export class WhenIdle {
    constructor() {
        this._jobs = new Map();     // chave → função (a última vale)
        this._laterId = 0;
    }

    queue(key, job) {
        this._jobs.set(key, job);
        this._laterId ||= global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => this._run());
    }

    drop(key) {
        this._jobs.delete(key);
    }

    get busy() {
        return orlaAnimating() || Main.overview.animationInProgress ||
            global.get_window_actors().some(windowAnimating);
    }

    _run() {
        if (this._jobs.size && !this.busy) {
            const [[key, job]] = this._jobs;
            this._jobs.delete(key);
            job();
        }
        if (this._jobs.size)
            return true;
        this._laterId = 0;
        return false;
    }

    destroy() {
        if (this._laterId)
            global.compositor.get_laters().remove(this._laterId);
        this._laterId = 0;
        this._jobs.clear();
    }
}
