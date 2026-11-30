// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// sampler.js — lê os pixels do topo de uma janela.
//
// Um CLONE do conteúdo da janela é desenhado numa textura nossa, DENTRO de um
// quadro normal da tela. O clone não herda escala, opacidade nem deformação do
// window actor, então a leitura vale até no meio da animação de abrir. Nada
// dele vai para a tela: o efeito desvia o desenho para a textura.
//
// Nunca usar stage.paint_to_content() aqui: ele pinta o PALCO INTEIRO (o vidro
// da Orla Dock, o blur de outras extensões…) de uma vez, fora do quadro, só
// para ler uma faixa; travava a tela no meio das animações dos outros.
//
// Atrás do clone há uma placa magenta: o que sobrar dela é transparente na
// janela (os cantos arredondados).
//
// A textura crua não serve: o Chromium aloca um buffer maior que a janela
// (ex.: 1280 × 1280 para 1243 × 856) e a proporção sairia errada.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const KEY = {red: 255, green: 0, blue: 254};
// A maior faixa pedida (decoration.js), em px lógicos.
const MAX_WIDTH = 220;
const MAX_HEIGHT = 72;
// Sem quadro nenhum por este tempo (tela apagada, jogo em tela cheia): desiste.
const GIVE_UP_MS = 500;

const CaptureEffect = GObject.registerClass(
class AeroLightsCapture extends Clutter.Effect {
    _init() {
        super._init();
        this.scale = 0;         // > 0: capturar no próximo desenho
        this._surface = null;
    }

    /** A textura só cresce: trocá-la deixaria a antiga presa até o próximo GC. */
    _ensure(actor, width, height) {
        const s = this._surface;
        if (s && s.width >= width && s.height >= height)
            return s;
        const cogl = actor.get_context().get_backend().get_cogl_context();
        const texture = Cogl.Texture2D.new_with_size(cogl, width, height);
        // Sem um pipeline que leia a textura, a camada nem desenha os filhos.
        // Na tela, porém, não fica nada: o que já estava lá continua.
        const pipeline = Cogl.Pipeline.new(cogl);
        pipeline.set_layer_texture(0, texture);
        pipeline.set_blend('RGBA = ADD (0, DST_COLOR)');
        this._surface = {width, height, texture, pipeline, framebuffer: Cogl.Offscreen.new_with_texture(texture)};
        return this._surface;
    }

    vfunc_paint_node(node, _paintContext, _flags) {
        const actor = this.get_actor();
        if (!actor || !this.scale)
            return;     // nem o próprio ator vai para a tela
        const s = this._ensure(actor, Math.ceil(MAX_WIDTH * this.scale), Math.ceil(MAX_HEIGHT * this.scale));
        s.framebuffer.orthographic(0, 0, s.width / this.scale, s.height / this.scale, 0, 1);
        s.framebuffer.clear4f(Cogl.BufferBit.COLOR, 0, 0, 0, 0);
        const layer = Clutter.LayerNode.new_to_framebuffer(s.framebuffer, s.pipeline);
        layer.add_texture_rectangle(new Clutter.ActorBox({x1: 0, y1: 0, x2: 1, y2: 1}), 0, 0, 0.001, 0.001);
        layer.add_child(Clutter.ActorNode.new(actor, -1));
        node.add_child(layer);
        this.scale = 0;
        this.captured = s.texture;
    }
});

export class Sampler {
    constructor() {
        this._queue = [];
        this._current = null;
        this._giveUpId = 0;
        this._clone = new Clutter.Clone({name: 'aerolights-probe', reactive: false});
        this._plate = new Clutter.Actor({
            name: 'aerolights-plate', reactive: false, width: MAX_WIDTH, height: MAX_HEIGHT,
            background_color: new Cogl.Color({...KEY, alpha: 255}),
        });
        this._probe = new Clutter.Actor({
            name: 'aerolights-capture', reactive: false, clip_to_allocation: true,
            width: MAX_WIDTH, height: MAX_HEIGHT,
        });
        this._probe._aeroOwned = true;
        this._probe.add_child(this._plate);
        this._probe.add_child(this._clone);
        this._effect = new CaptureEffect();
        this._probe.add_effect(this._effect);
        // Sempre visível, mas sem pedido não desenha nada (mostrar e esconder
        // custaria um layout). No fundo do palco: só a área dele (uma faixa no canto) é redesenhada.
        global.stage.insert_child_at_index(this._probe, 0);
        this._paintId = 0;
    }

    destroy() {
        this._stopWaiting();
        for (const job of [this._current, ...this._queue])
            job?.resolve(null);
        this._current = null;
        this._queue = [];
        this._probe.destroy();
        this._probe = this._clone = this._plate = this._effect = null;
    }

    /**
     * @param {Clutter.Actor} source - o conteúdo da janela
     * @param {object} rect - em px lógicos, relativo a `source`
     * @param {number} scale - a do monitor
     * @returns {Promise<object|null>} no formato que o detect.js recebe
     */
    async read(source, rect, scale) {
        if (!this._probe || source.width < 1 || source.height < 1)
            return null;
        const stream = await new Promise((resolve, reject) => {
            this._queue.push({source, rect, scale, resolve, reject});
            this._next();
        });
        if (!stream)
            return null;
        // Decodifica fora da thread do Shell.
        const pixbuf = await new Promise((resolve, reject) => {
            GdkPixbuf.Pixbuf.new_from_stream_async(Gio.MemoryInputStream.new_from_bytes(stream.steal_as_bytes()), null,
                (_o, result) => {
                    try {
                        resolve(GdkPixbuf.Pixbuf.new_from_stream_finish(result));
                    } catch (e) {
                        reject(e);
                    }
                });
        });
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

    /** Uma captura por quadro. */
    _next() {
        if (this._current || !this._queue.length)
            return;
        const job = this._current = this._queue.shift();
        const {source, rect, scale} = job;
        try {
            const at = Main.layoutManager.primaryMonitor ?? {x: 0, y: 0};
            this._probe.set_position(at.x, at.y);
            this._clone.set_source(source);
            this._clone.set_size(source.width, source.height);
            this._clone.set_translation(-rect.x, -rect.y, 0);
        } catch (e) {
            // A janela fechou enquanto esperava a vez.
            this._current = null;
            job.reject(e);
            this._next();
            return;
        }
        this._effect.captured = null;
        this._effect.scale = scale;
        this._probe.queue_redraw();
        // Busca os pixels um quadro DEPOIS: aí a placa de vídeo já terminou o
        // desenho, e o Shell não fica parado esperando por ela.
        this._paintId = global.stage.connect('after-paint', () => {
            const texture = this._effect.captured;
            if (!texture)
                return;
            if (job.ready) {
                this._finish(texture);
                return;
            }
            job.ready = true;
            this._probe.queue_redraw();
        });
        this._giveUpId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, GIVE_UP_MS, () => {
            this._giveUpId = 0;
            this._finish(null);
            return GLib.SOURCE_REMOVE;
        });
    }

    _stopWaiting() {
        if (this._paintId)
            global.stage.disconnect(this._paintId);
        if (this._giveUpId)
            GLib.source_remove(this._giveUpId);
        this._paintId = this._giveUpId = 0;
        if (this._effect)
            this._effect.scale = 0;
    }

    _finish(texture) {
        this._stopWaiting();
        const job = this._current;
        this._current = null;
        this._clone.set_source(null);
        if (!texture) {
            job.resolve(null);
            this._next();
            return;
        }
        const width = Math.round(job.rect.width * job.scale), height = Math.round(job.rect.height * job.scale);
        const stream = Gio.MemoryOutputStream.new_resizable();
        Shell.Screenshot.composite_to_stream(texture, 0, 0, width, height, 1, null, 0, 0, 1, stream, (_o, result) => {
            try {
                Shell.Screenshot.composite_to_stream_finish(result);
                stream.close(null);
                job.resolve(stream);
            } catch (e) {
                job.reject(e);
            }
        });
        this._next();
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
