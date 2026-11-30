// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// sampler.js — lê os pixels do topo de uma janela.
//
// Pintamos, numa textura à parte, um CLONE do conteúdo da janela. O clone não
// herda escala, opacidade nem deformação do window actor, então a leitura vale
// até no meio da animação de abrir. Ele só existe no palco durante a pintura,
// entre dois quadros: nunca aparece na tela. (Fora dos limites do palco o
// Clutter não pinta, por isso ele vai para o canto de cima.)
//
// Atrás dele há uma placa magenta: o que sobrar dela é transparente na janela
// (os cantos arredondados).
//
// A textura crua não serve: o Chromium aloca um buffer maior que a janela
// (ex.: 1280 × 1280 para 1243 × 856) e a proporção sairia errada.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import Mtk from 'gi://Mtk';
import Shell from 'gi://Shell';

const KEY = {red: 255, green: 0, blue: 254};

export class Sampler {
    constructor() {
        this._clone = new Clutter.Clone({name: 'aerolights-probe', reactive: false, visible: false});
        this._plate = new Clutter.Actor({
            name: 'aerolights-plate', reactive: false, visible: false,
            background_color: new Cogl.Color({...KEY, alpha: 255}),
        });
        global.stage.add_child(this._plate);
        global.stage.add_child(this._clone);
        this._colorState = Clutter.ColorStateParams.new(global.stage.context,
            Clutter.Colorspace.SRGB, Clutter.TransferFunction.SRGB_PIECEWISE);
    }

    destroy() {
        this._clone.destroy();
        this._plate.destroy();
        this._plate = null;
        this._clone = null;
    }

    /**
     * @param {Clutter.Actor} source - o conteúdo da janela
     * @param {object} rect - em px lógicos, relativo a `source`
     * @param {number} scale - a do monitor
     * @returns {Promise<object|null>} no formato que o detect.js recebe
     */
    async read(source, rect, scale) {
        if (!this._clone || source.width < 1 || source.height < 1)
            return null;
        let texture;
        this._clone.set_source(source);
        const {x, y, width: w, height: h} = rect;
        const place = (actor, x1, y1, x2, y2) => {
            actor.show();
            global.stage.set_child_above_sibling(actor, null);
            // A alocação normal só viria no próximo quadro. As duas formas são
            // necessárias: se o palco refizer o layout no meio da pintura, ele
            // usa a posição e o tamanho fixos.
            actor.set_position(x1, y1);
            actor.set_size(x2 - x1, y2 - y1);
            actor.allocate(new Clutter.ActorBox({x1, y1, x2, y2}));
        };
        try {
            place(this._plate, 0, 0, w, h);
            place(this._clone, -x, -y, source.width - x, source.height - y);
            texture = global.stage.paint_to_content(new Mtk.Rectangle({x: 0, y: 0, width: w, height: h}),
                scale, this._colorState, Clutter.PaintFlag.NO_CURSORS).get_texture();
        } finally {
            this._clone.hide();
            this._plate.hide();
            this._clone.set_source(null);
        }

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
        const data = pixbuf.read_pixel_bytes().toArray();
        if (pixbuf.n_channels === 4)
            keyToAlpha(data);
        return {
            data,
            width: pixbuf.width,
            height: pixbuf.height,
            stride: pixbuf.rowstride,
            channels: pixbuf.n_channels,
            scale: pixbuf.width / rect.width,
        };
    }
}

/** Magenta da placa → transparente; misturado com ela → meio transparente. */
function keyToAlpha(data) {
    for (let i = 0; i < data.length; i += 4) {
        const m = Math.min(data[i], data[i + 2]) - data[i + 1];
        if (m > 200)
            data[i + 3] = 0;
        else if (m > 90)
            data[i + 3] = 128;
    }
}
