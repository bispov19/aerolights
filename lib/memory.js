// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// memory.js — lembra onde ficam os controles de cada app.
//
// A leitura leva alguns milésimos e, em alguns apps, os controles só são
// desenhados depois do primeiro quadro. Com a posição da última vez, a máscara
// já nasce no lugar; a leitura seguinte confirma ou corrige.
//
// Fica nas opções da própria extensão (chave `learned`).

const MAX_ENTRIES = 300;

export class Memory {
    constructor(settings) {
        this._settings = settings;
        this._entries = new Map();
        try {
            for (const [key, value] of Object.entries(JSON.parse(settings.get_string('learned')))) {
                if (value === null || typeof value === 'object')
                    this._entries.set(key, value);
            }
        } catch {
            // valor inválido: começa do zero
        }
    }

    /** @returns {object|null|undefined} null = sem controles; undefined = nunca visto */
    get(key) {
        return this._entries.get(key);
    }

    set(key, value) {
        const old = this._entries.get(key);
        if (this._same(old, value))
            return;
        this._entries.delete(key);
        this._entries.set(key, value);
        while (this._entries.size > MAX_ENTRIES)
            this._entries.delete(this._entries.keys().next().value);
        this._settings.set_string('learned', JSON.stringify(Object.fromEntries(this._entries)));
    }

    _same(a, b) {
        if (!a || !b)
            return a === b;
        const near = (p, q) => Math.abs(p - q) < 1;
        return a.side === b.side && a.count === b.count && a.traffic === b.traffic &&
            near(a.cy, b.cy) && near(a.flatX, b.flatX) && near(a.bounds.x1, b.bounds.x1) &&
            near(a.bounds.x2, b.bounds.x2) && near(a.nextX ?? -9, b.nextX ?? -9);
    }
}
