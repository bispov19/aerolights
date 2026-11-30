// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// sampler.js — lê os pixels do topo de uma janela.
//
// paint_to_content() pinta o window actor, já com o recorte (viewport) que o
// cliente pediu. A textura crua não serve: o Chromium aloca um buffer maior que
// a janela (ex.: 1280 × 1280 para 1243 × 856) e a proporção sairia errada.

import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import Mtk from 'gi://Mtk';
import Shell from 'gi://Shell';

/**
 * @param {Meta.WindowActor} actor
 * @param {object} rect - na tela, em px lógicos
 * @param {Clutter.Actor[]} hidden - atores nossos, que não devem sair na foto
 * @returns {Promise<object|null>} no formato que o detect.js recebe
 */
export async function sampleWindow(actor, rect, hidden) {
    const shown = hidden.filter(a => a && a.opacity > 0);
    const saved = shown.map(a => a.opacity);
    let content;
    // Tudo no mesmo instante, entre dois quadros: nada pisca na tela.
    shown.forEach(a => (a.opacity = 0));
    try {
        content = actor.paint_to_content(new Mtk.Rectangle(rect));
    } finally {
        shown.forEach((a, i) => (a.opacity = saved[i]));
    }
    const texture = content?.get_texture();
    if (!texture)
        return null;

    const width = texture.get_width(), height = texture.get_height();
    const stream = Gio.MemoryOutputStream.new_resizable();
    await new Promise((resolve, reject) => {
        Shell.Screenshot.composite_to_stream(texture, 0, 0, width, height, 1, null, 0, 0, 1, stream,
            (_o, result) => {
                try {
                    Shell.Screenshot.composite_to_stream_finish(result);
                    resolve();
                } catch (e) {
                    reject(e);
                }
            });
    });
    stream.close(null);
    const pixbuf = GdkPixbuf.Pixbuf.new_from_stream(
        Gio.MemoryInputStream.new_from_bytes(stream.steal_as_bytes()), null);
    return {
        data: pixbuf.read_pixel_bytes().toArray(),
        width: pixbuf.width,
        height: pixbuf.height,
        stride: pixbuf.rowstride,
        channels: pixbuf.n_channels,
        scale: pixbuf.width / rect.width,
    };
}
