// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// slices.js — trabalho pesado em fatias, para nunca segurar um quadro da tela.

import GLib from 'gi://GLib';

const SLICE_US = 3000;

/**
 * Roda um gerador em fatias curtas; entre elas o Shell desenha e responde.
 *
 * @param {Generator} steps
 * @returns {Promise<any>} o que o gerador devolver
 */
export function runSteps(steps) {
    return new Promise((resolve, reject) => {
        GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            const until = GLib.get_monotonic_time() + SLICE_US;
            try {
                do {
                    const {done, value} = steps.next();
                    if (done) {
                        resolve(value);
                        return GLib.SOURCE_REMOVE;
                    }
                } while (GLib.get_monotonic_time() < until);
            } catch (e) {
                reject(e);
                return GLib.SOURCE_REMOVE;
            }
            return GLib.SOURCE_CONTINUE;
        });
    });
}
