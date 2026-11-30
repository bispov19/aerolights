// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// nativeMask.js — esconde os controles nativos de um app.
//
// São dois atores:
//   cover  (visual) cobre só o que está desenhado. Ele é um clone AO VIVO de
//          uma coluna de 1 px da própria janela, entre dois botões nativos
//          (ali só há fundo), esticada na horizontal. Assim ele tem sempre a
//          cor exata da barra, linha por linha: tema, foco, degradê e
//          escurecimento por um diálogo aparecem na hora, sem ler pixels.
//   shield (clique) cobre os alvos de clique dos nativos, para um botão
//          escondido nunca ser acionado. Ele se comporta como barra de título:
//          arrastar move, duplo clique maximiza, botão direito abre o menu.
//
// O cover não vai até a borda da janela, para não preencher o canto
// arredondado dela.

import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {COVER_PAD as PAD} from './detect.js';

const DRAG_THRESHOLD = 6;

/** Uma área que age como barra de título. */
export function createTitleArea(name, {window, onDouble, doubleClickTime}) {
    const area = new St.Widget({name, reactive: true});
    let pressX = 0, pressY = 0, pressed = false, lastPress = -Infinity;
    area.connect('button-press-event', (_a, event) => {
        const now = event.get_time();
        [pressX, pressY] = event.get_coords();
        if (event.get_button() === Clutter.BUTTON_SECONDARY) {
            window.activate(now);
            Main.wm._windowMenuManager?.showWindowMenuForWindow?.(window, Meta.WindowMenuType.WM,
                {x: pressX, y: pressY, width: 0, height: 0});
            return Clutter.EVENT_STOP;
        }
        if (event.get_button() !== Clutter.BUTTON_PRIMARY)
            return Clutter.EVENT_STOP;
        const double = now - lastPress < doubleClickTime();
        lastPress = double ? -Infinity : now;
        pressed = !double;
        window.activate(now);
        if (double)
            onDouble();
        return Clutter.EVENT_STOP;
    });
    area.connect('motion-event', (_a, event) => {
        if (!pressed)
            return Clutter.EVENT_PROPAGATE;
        // A soltura pode ter ido para outro ator: sem o botão apertado, não há
        // arrasto (senão a janela grudaria no mouse).
        if (!(event.get_state() & Clutter.ModifierType.BUTTON1_MASK)) {
            pressed = false;
            return Clutter.EVENT_PROPAGATE;
        }
        const [x, y] = event.get_coords();
        if (Math.hypot(x - pressX, y - pressY) < DRAG_THRESHOLD)
            return Clutter.EVENT_STOP;
        pressed = false;
        const backend = global.stage.context.get_backend();
        const sprite = backend.get_sprite(global.stage, event) ?? backend.get_pointer_sprite(global.stage);
        window.begin_grab_op(Meta.GrabOp.MOVING, sprite, event.get_time(), null);
        return Clutter.EVENT_STOP;
    });
    for (const signal of ['button-release-event', 'leave-event']) {
        area.connect(signal, () => {
            pressed = false;
            return Clutter.EVENT_PROPAGATE;
        });
    }
    return area;
}

/**
 * O ator com os pixels do app. Normalmente o recipiente das superfícies (inclui
 * as subsuperfícies); mas logo que a janela abre o Mutter o deixa com largura 0
 * até o próximo layout, e aí serve a superfície principal, dentro dele.
 */
export function contentSource(windowActor) {
    const content = windowActor.get_children().find(c => !c.name?.startsWith('aerolights'));
    const fits = a => a.width >= 1 && a.height >= 1 && Math.abs(a.width - windowActor.width) < 1.5 &&
        Math.abs(a.height - windowActor.height) < 1.5;
    if (!content || fits(content))
        return content ?? null;
    content.queue_relayout();   // sem isto ele pode ficar com largura 0
    // Com subsuperfícies (Firefox, Thunderbird) a principal não tem a imagem
    // toda: espera o recipiente ficar certo.
    const children = content.get_children();
    return children.length === 1 && fits(children[0]) ? children[0] : content;
}

export class NativeMask {
    /**
     * @param {Meta.WindowActor} actor
     * @param {object} titleParams - ver createTitleArea()
     */
    constructor(actor, titleParams) {
        this._actor = actor;
        // O conteúdo do app (com as subsuperfícies), sem os nossos atores.
        this._source = null;
        this.cover = new Clutter.Actor({name: 'aerolights-cover', clip_to_allocation: true, reactive: false});
        this._clone = new Clutter.Clone();
        this.cover.add_child(this._clone);
        this.shield = createTitleArea('aerolights-shield', titleParams);
        this.cover._aeroOwned = this.shield._aeroOwned = true;
        actor.add_child(this.cover);
        actor.add_child(this.shield);
    }

    /**
     * @param {object} c - resultado de findControls()
     * @param {number} x - onde a faixa analisada começa, no window actor
     * @param {number} y
     * @param {object} limits - a janela visível (x1, y1, x2) no window actor
     */
    update(c, x, y, limits) {
        const source = contentSource(this._actor);
        if (source !== this._source) {
            this._source = source;
            this._clone.set_source(source);
        }
        // A folga nunca passa da borda da janela.
        const x1 = Math.max(limits.x1, Math.floor(x + c.bounds.x1 - PAD));
        const y1 = Math.max(limits.y1, Math.floor(y + c.bounds.y1 - PAD));
        const width = Math.min(limits.x2, Math.ceil(x + c.bounds.x2 + PAD)) - x1;
        const height = Math.ceil(y + c.bounds.y2 + PAD) - y1;
        this.cover.set_position(x1, y1);
        this.cover.set_size(width, height);
        if (source) {
            // 1 px da origem ocupa a largura inteira da máscara. Por escala, e
            // não por tamanho: o clone segue sozinho o tamanho da janela.
            this._clone.set_scale(width, 1);
            this._clone.set_position(-(x + c.flatX - 0.5 - source.x) * width, source.y - y1);
        }
        this.shield.set_position(x + c.area.x1, y + c.area.y1);
        this.shield.set_size(c.area.x2 - c.area.x1, c.area.y2 - c.area.y1);
    }

    set visible(visible) {
        this.cover.visible = visible;
        this.shield.visible = visible;
    }

    destroy() {
        this.cover.destroy();
        this.shield.destroy();
    }
}
