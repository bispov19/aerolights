// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// decoration.js — tudo o que o AeroLights põe em UMA janela.
//
// Coordenadas: o window actor começa no buffer rect (que inclui a sombra e as
// margens do cliente). O que se vê é o frame rect. Toda posição aqui é
// "frame dentro do ator" + deslocamento, nunca o buffer direto.
//
// Só reage a sinais da própria janela; nada roda a cada quadro.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';

import {BAR_TOLERANCE, CONTENT_GAP, KINDS, UNFOCUSED, geometry, snap, snappedGeometry} from './metrics.js';
import {findControlsSteps, findFreeSlot, luminance, stillThere} from './detect.js';
import {NativeMask, contentSource, createTitleArea} from './nativeMask.js';
import {VolumeEffect, WindowShadow} from './shadow.js';
import {decide} from './strategy.js';
import {runSteps} from './slices.js';
import {TrafficLights} from './trafficLights.js';
import {isEligible, windowIds} from './windowFilter.js';
import {mergedProfile, profileKey, resolveMetrics} from './profiles.js';

const IDENTITY_PROPS = ['window-type', 'wm-class', 'gtk-application-id', 'skip-taskbar',
    'resizeable', 'decorated'];
const STATE_PROPS = ['fullscreen', 'maximized-horizontally', 'maximized-vertically', 'minimized'];

// Faixa analisada em cada lado do topo da janela.
const STRIP_WIDTH = 220;
// Os controles nativos começam a uns 5 px da barra deles; mais que INSET_MIN da
// borda da janela significa que há outra coisa antes.
const INSET_BASE = 5;
const INSET_MIN = 14;
const STRIP_HEIGHT = 72;
// O app pode mover os controles sem avisar (ex.: abas verticais do Brave).
// Conferimos quando ele redesenha, com um intervalo mínimo: sem timer.
// Enquanto nada é achado, o intervalo dobra a cada tentativa, até o máximo.
const SEARCH_INTERVAL_US = 60 * 1000;
// Janela sem controles próprios: procurar custa mais, então espaça mais.
const MAX_SEARCH_US = 8 * GLib.USEC_PER_SEC;
const VERIFY_INTERVAL_US = 2 * GLib.USEC_PER_SEC;
const SETTLE_US = 90 * 1000;
const QUICK_SETTLE_US = 25 * 1000;     // ainda sem posição firme
// Leituras de confirmação mesmo que o app não redesenhe mais.
const MAX_BLIND_SEARCHES = 6;
// Abrindo: o conteúdo espera os nativos serem cobertos, no máximo isto. Um app
// conhecido já nasce coberto e só espera a primeira leitura.
const FIRST_HOLD_US = 220 * 1000;
const HOLD_KNOWN_MS = 260;
const HOLD_UNKNOWN_MS = 450;
// Por quanto tempo a posição lembrada vale sem o app desenhar os controles.
// Logo depois de abrir, reage mais depressa aos redesenhos.
const OPENING_US = 3 * GLib.USEC_PER_SEC;
const PROVISIONAL_US = 4 * GLib.USEC_PER_SEC;

export class WindowDecoration {
    constructor(manager, actor) {
        this._manager = manager;
        this.actor = actor;
        this.window = actor.meta_window;
        this._shadowHolds = 0;
        this._laterId = 0;
        this._soonId = 0;
        this._controls = {left: null, right: null};
        this._slot = null;
        this._lastSample = 0;
        this._searches = 0;
        this._confirmed = false;
        this._dueId = 0;
        this._sampling = false;
        this._dirty = false;
        this._candidate = null;
        this._held = false;
        this._holdId = 0;
        this._learnId = 0;
        this._provisionalUntil = 0;
        this._openedAt = -Infinity;
        this._surface = null;

        actor.connectObject(
            'destroy', () => this._manager.forget(this),
            // No X11 a superfície da janela chega depois e entraria por cima.
            'child-added', (_a, child) => this._onChildAdded(child),
            'first-frame', () => this.remeasure(),
            // Uma animação (abrir, maximizar…) impedia a medida: agora já dá.
            'transitions-completed', () => this.remeasure(),
            'resource-scale-changed', () => this.remeasure(),
            // Emitido no meio do layout: mexer em atores ali deixaria alguns sem
            // lugar neste quadro. Fica para antes do próximo.
            'notify::size', () => this._remeasureSoon(),
            this);
        for (const prop of IDENTITY_PROPS)
            this.window.connectObject(`notify::${prop}`, () => this.reload(), this);
        for (const prop of STATE_PROPS)
            this.window.connectObject(`notify::${prop}`, () => this._onStateChanged(), this);
        this.window.connectObject(
            'notify::appears-focused', () => this._syncFocus(),
            'size-changed', () => this._onSizeChanged(),
            // Arrastando, o deslocamento fica fixo (re-arredondar a cada passo faria
            // os botões tremerem); no fim do arrasto, acerta no pixel.
            'position-changed', () => {
                if (this._manager.grabbed !== this.window)
                    this._syncGeometry();
            },
            'unmanaging', () => this._disconnectWindow(),
            this);
        this.reload();
    }

    _disconnectWindow() {
        // Fechando: os botões acompanham a animação, mas não agem mais.
        this.window?.disconnectObject(this);
        this._disconnectSurface();
        this._cancelDue();
        this._reveal();
        this._cancelLearn();
        this._lights?.freeze();
        this._mask?.shield.set_reactive(false);
        this._manager.idle?.drop(this);
        this._gone = true;
    }

    reload() {
        if (this._gone)
            return;
        const {config} = this._manager;
        this._eligible = isEligible(this.window);
        this._metrics = null;
        this._ignored = true;
        this.decision = {kind: '', strategy: 'none', reason: 'janela não recebe botões'};
        if (this._eligible) {
            const ids = windowIds(this.window);
            this._ignored = ids.some(id => config.ignored.has(id));
            if (this._ignored) {
                this.decision.reason = 'app ignorado';
            } else {
                this._appId = ids[0] ?? null;
                const key = profileKey(ids, config.profiles);
                const profile = key ? mergedProfile(key, config.profiles) : {};
                this.decision = decide(this.window, profile);
                if (this.decision.strategy === 'overlay')
                    this._metrics = resolveMetrics(config, profile);
            }
        }
        this._syncActors();
        this._onStateChanged();
    }

    _syncActors() {
        const overlay = this._metrics !== null;
        if (overlay && !this._lights) {
            this._lights = new TrafficLights();
            this._lights.connect('activated', (_l, kind) => this._activate(kind));
            this.actor.add_child(this._lights);
        } else if (!overlay && this._lights) {
            this._reveal();
            this._lights.destroy();
            this._lights = null;
            this._dropMeasures();
        }

        const wantStrip = overlay && this._metrics.strip > 0 && this._manager.config.doubleClick;
        if (wantStrip && !this._strip) {
            this._strip = createTitleArea('aerolights-strip', this._titleParams());
            this.actor.insert_child_below(this._strip, this._lights);
        } else if (!wantStrip && this._strip) {
            this._strip.destroy();
            this._strip = null;
        }

        const wantShadow = this.decision.strategy !== 'none' && this._manager.textures !== null;
        if (wantShadow && !this._shadow) {
            this._shadow = new WindowShadow();
            this.actor.insert_child_at_index(this._shadow, 0);
        } else if (!wantShadow && this._shadow) {
            this._shadow.destroy();
            this._shadow = null;
        }
        this._shadow?.setTextures(this._manager.textures);
        this._syncVolume();

        const wantDebug = this._eligible && this._manager.config.debug;
        if (wantDebug && !this._debug) {
            this._debug = new St.Widget({name: 'aerolights-debug', reactive: false,
                layout_manager: new Clutter.FixedLayout()});
            this.actor.add_child(this._debug);
        } else if (!wantDebug && this._debug) {
            this._debug.destroy();
            this._debug = null;
        }

        if (this._lights) {
            this._syncColors();
            const kinds = new Set(KINDS);
            if (!this.window.can_close())
                kinds.delete('close');
            if (!this.window.can_minimize())
                kinds.delete('minimize');
            if (!this.window.can_maximize())
                kinds.delete('maximize');
            this._lights.setAvailable(kinds);
        }
    }

    _titleParams() {
        return {
            window: this.window,
            onDouble: () => this.toggleMaximize(),
            doubleClickTime: () => this._manager.config.doubleClickTime,
        };
    }

    _syncVolume() {
        const wanted = !!this._shadow &&
            this.window.get_client_type() === Meta.WindowClientType.X11;
        if (!wanted) {
            if (this._volume)
                this.actor.remove_effect(this._volume);
            this._volume = null;
            return;
        }
        const {spread, offset} = this._manager.textures.metrics;
        if (this._volume) {
            this._volume.margin = spread + offset;
            return;
        }
        this._volume = new VolumeEffect(spread + offset);
        // Um efeito só enxerga a área dos que vêm ANTES dele na lista, e o
        // Clutter só deixa pôr no fim. Então os que já estavam lá (ex.: Soft
        // Corners) voltam para depois do nosso, na mesma ordem.
        const others = this.actor.get_effects();
        this.actor.add_effect_with_name('aerolights-volume', this._volume);
        if (!others.some(e => e instanceof Clutter.DeformEffect)) {
            for (const effect of others) {
                this.actor.remove_effect(effect);
                this.actor.add_effect(effect);
            }
        }
    }

    _onChildAdded(child) {
        if (child.name?.startsWith('aerolights'))
            return;
        if (this._held)
            child.opacity = 0;
        this._raiseAll();
        this._connectSurface();
    }

    _raiseAll() {
        for (const child of [this._mask?.cover, this._mask?.shield, this._strip, this._lights, this._debug]) {
            if (child)
                this.actor.set_child_above_sibling(child, null);
        }
    }

    // ---------- Medir a barra do app ----------

    /**
     * A superfície do app avisa quando ele redesenha. O tipo dela não é
     * introspectado, e o GJS não sabe dizer se tem o sinal: só tentando.
     */
    _connectSurface() {
        if (!this._lights || this._surface)
            return;
        const pending = this.actor.get_children();
        while (pending.length) {
            const child = pending.shift();
            if (child.name?.startsWith('aerolights'))
                continue;
            try {
                this._repaintId = child.connect('repaint-scheduled', () => this._onRepaint());
            } catch {
                pending.push(...child.get_children());
                continue;
            }
            this._surface = child;
            this._surfaceDestroyId = child.connect('destroy', () => (this._surface = null));
            return;
        }
    }

    _disconnectSurface() {
        if (this._surface) {
            this._surface.disconnect(this._repaintId);
            this._surface.disconnect(this._surfaceDestroyId);
        }
        this._surface = null;
    }

    /**
     * O app redesenhou: os controles podem ter mudado de lugar. Mede no máximo
     * uma vez por intervalo, e o ÚLTIMO redesenho nunca se perde: a medida
     * fica marcada para o fim do intervalo.
     */
    _onRepaint() {
        if (this._sampling)
            this._dirty = true;     // redesenhou durante a leitura: lê de novo
        if (!this._lights || this._sampling || this._dueId)
            return;
        const opening = GLib.get_monotonic_time() - this._openedAt < OPENING_US;
        const wait = this._confirmed && !opening ? VERIFY_INTERVAL_US
            : this._held ? 0 : Math.min(MAX_SEARCH_US, SEARCH_INTERVAL_US * 2 ** Math.min(8, this._searches));
        // O aviso vem ANTES de o conteúdo novo ser pintado: ler agora traria o
        // quadro velho. Alguns quadros depois, já está na tela.
        const left = Math.max(this._confirmed && !opening ? SETTLE_US : QUICK_SETTLE_US, this._lastSample + wait - GLib.get_monotonic_time());
        this._dueId = GLib.timeout_add(GLib.PRIORITY_DEFAULT_IDLE, Math.ceil(left / 1000), () => {
            this._dueId = 0;
            this._measure();
            return GLib.SOURCE_REMOVE;
        });
    }

    _cancelDue() {
        if (this._dueId)
            GLib.source_remove(this._dueId);
        this._dueId = 0;
    }

    _remeasureSoon() {
        if (this._gone || this._soonId)
            return;
        this._soonId = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            this._soonId = 0;
            this.remeasure();
            return false;
        });
    }

    /** Algo mudou de verdade (tamanho, tema, escala, monitor…): mede de novo. */
    remeasure() {
        if (this._gone)
            return;
        this._searches = 0;
        this._confirmed = false;
        this._cancelDue();
        this._syncGeometry();
        this._connectSurface();
        this._measure();
    }

    /**
     * Abrindo, mede já (a janela espera os nativos serem cobertos). Fora isso,
     * a medida espera toda animação acabar: nem a Orla Dock nem o GNOME perdem
     * um quadro por nossa causa.
     */
    _measure() {
        if (!this._lights || this._gone)
            return;
        if (this._held)
            this._measureNow();
        else
            this._manager.idle.queue(this, () => this._measureNow());
    }

    async _measureNow() {
        if (!this._lights || this._gone)
            return;
        if (this._sampling) {
            this._again = true;     // mudou no meio da leitura: repete ao fim
            return;
        }
        const source = contentSource(this.actor);
        if (!this._canSample(source)) {
            // Ainda sem conteúdo (abrindo, redimensionando): tenta de novo logo.
            if (++this._searches < MAX_BLIND_SEARCHES * 3 && !this.window.minimized && !this.window.is_fullscreen())
                this._onRepaint();
            return;
        }
        this._sampling = true;
        this._again = this._dirty = false;
        this._lastSample = GLib.get_monotonic_time();
        this._searches++;
        try {
            const frame = this.window.get_frame_rect();
            const buffer = this.window.get_buffer_rect();
            const width = Math.min(STRIP_WIDTH, frame.width);
            const height = Math.min(STRIP_HEIGHT, frame.height);
            const x = frame.x - buffer.x - source.x, y = frame.y - buffer.y - source.y;
            const take = dx => this._manager.sampler.read(source,
                {x: Math.round(x + dx), y: Math.round(y), width, height}, this._scale());
            const expected = this._manager.expectedButtons(this.window);
            // Lado fixo à direita: a esquerda nem é lida (lá só há o app).
            const onlyRight = this._metrics.corner === 'right';
            // Abrindo, as duas pontas de uma vez: cada leitura custa um quadro.
            const early = this._held && !onlyRight ? take(frame.width - width) : null;
            const left = onlyRight ? null : await take(0);
            const l = left && await runSteps(findControlsSteps(left, 'left', expected.left));
            // A direita só interessa se não há nada à esquerda.
            const right = l || this._gone ? null : await (early ?? take(frame.width - width));
            const r = right && await runSteps(findControlsSteps(right, 'right', expected.right));
            // Abrindo, o app redesenha a cada quadro: a leitura vale mesmo assim (e
            // outra vem logo atrás). Descartá-la deixaria a janela esperando à toa.
            if (!this._gone && this._lights && (left || right) && (l || right) && (!this._again || this._held))
                this._apply(left, right, l, r, width);
        } catch (e) {
            console.warn(`AeroLights: não foi possível ler a janela: ${e.message}`);
        } finally {
            this._sampling = false;
        }
        if (this._held && this._settled())
            this._reveal();
        if (this._gone || !this._lights)
            return;
        if (this._again)
            this._measure();
        else if (this._dirty || !this._confirmed && this._searches < MAX_BLIND_SEARCHES)
            this._onRepaint();  // marca a próxima leitura, no intervalo
    }

    /** O conteúdo do app (com as subsuperfícies), sem os nossos atores. */
    _content() {
        return this.actor.get_children().find(c => !c.name?.startsWith('aerolights')) ?? null;
    }

    _canSample(source) {
        const buffer = this.window.get_buffer_rect();
        return source && !this.window.minimized && !this.window.is_fullscreen() &&
            // No X11 o tamanho da janela muda antes do conteúdo: espera os dois
            // concordarem, senão a leitura sai deslocada.
            Math.abs(source.width - buffer.width) < 1.5 && Math.abs(source.height - buffer.height) < 1.5 ||
            false;
    }

    // ---------- Abrir sem piscar ----------

    /**
     * A janela vai aparecer agora. O conteúdo fica invisível até os controles
     * nativos estarem cobertos: são poucos milésimos, no começo da animação de
     * abrir, e assim eles nunca chegam à tela.
     */
    onMap() {
        this.reload();
        if (!this._lights || this._gone || this._held)
            return;
        this._recall();
        this._held = true;
        this._openedAt = GLib.get_monotonic_time();
        for (const child of this.actor.get_children()) {
            if (!child.name?.startsWith('aerolights') || child === this._lights)
                child.opacity = 0;
        }
        // Rede de segurança: aconteça o que acontecer, a janela aparece.
        this._holdId = GLib.timeout_add(GLib.PRIORITY_HIGH,
            this._known === undefined ? HOLD_UNKNOWN_MS : HOLD_KNOWN_MS, () => {
                this._holdId = 0;
                this._reveal();
                return GLib.SOURCE_REMOVE;
            });
        this._measure();
    }

    /**
     * Já dá para mostrar? App conhecido: a leitura bate com a memória. Novo: duas
     * leituras iguais e um tempinho a mais, só na primeira vez que o app abre. Alguns apps (Thunderbird) mudam a barra logo depois do
     * primeiro quadro, e mostrar antes disso deixaria os nativos aparecerem.
     */
    _settled() {
        const now = this._controls.left ?? this._controls.right;
        if (this._known === undefined)
            return this._confirmed && GLib.get_monotonic_time() - this._openedAt > FIRST_HOLD_US;
        if (this._known === null || !now)
            return this._known === null;
        return this._provisionalUntil === 0 && now.side === this._known.side &&
            Math.abs(now.flatX - this._known.flatX) < 2 && Math.abs(now.cy - this._known.cy) < 2;
    }

    _reveal() {
        if (this._holdId)
            GLib.source_remove(this._holdId);
        this._holdId = 0;
        if (!this._held)
            return;
        this._held = false;
        // Passada a abertura, uma leitura para a memória.
        this._learnId = GLib.timeout_add(GLib.PRIORITY_LOW, OPENING_US / 1000 + 100, () => {
            this._learnId = 0;
            this._measure();
            return GLib.SOURCE_REMOVE;
        });
        for (const child of this.actor.get_children()) {
            if (!child.name?.startsWith('aerolights') || child === this._lights)
                child.opacity = 255;
        }
    }

    _cancelLearn() {
        if (this._learnId)
            GLib.source_remove(this._learnId);
        this._learnId = 0;
    }

    _memoryKey() {
        const state = this.window.is_maximized() ? 'max' : 'normal';
        return this._appId ? `${this._appId}|${state}|${this._scale().toFixed(2)}` : null;
    }

    /** Aplica o que se sabe deste app, até a primeira leitura. */
    _recall() {
        const key = this._memoryKey();
        this._known = key ? this._manager.memory.get(key) : undefined;
        if (!this._known)
            return;
        const frame = this.window.get_frame_rect();
        this._controls = {left: null, right: null, [this._known.side]: this._known};
        this._stripWidth = Math.min(STRIP_WIDTH, frame.width);
        this._provisionalUntil = GLib.get_monotonic_time() + PROVISIONAL_US;
        this._slot = this._known.slot ?? null;
        this._bg = this._known.bg;
        this._syncColors();
        this._syncMask();
        this._syncVisible();
        this._syncGeometry();
    }

    _learn() {
        // Só o que ficou: a barra de alguns apps ainda muda logo depois de abrir.
        const key = this._memoryKey();
        if (!key || !this._confirmed || GLib.get_monotonic_time() - this._openedAt < OPENING_US)
            return;
        const known = this._controls.left ?? this._controls.right;
        this._manager.memory.set(key, known ? {...known, slot: this._slot} : null);
    }

    _apply(left, right, l, r, stripWidth) {
        const found = !!(l || r);
        // Não achou agora, mas já tinha achado: se continuam no lugar (um diálogo
        // do app só escureceu a barra), vale o que sabia. Senão, o layout mudou.
        if (!l && !r) {
            const {left: oldLeft, right: oldRight} = this._controls;
            const valid = this._stripWidth === stripWidth;
            // Abrindo: o app pode ainda não ter desenhado os controles dele.
            const opening = GLib.get_monotonic_time() < this._provisionalUntil;
            l = valid && left && oldLeft && (opening || stillThere(left, oldLeft)) ? oldLeft : null;
            r = valid && !l && oldRight && (opening || stillThere(right, oldRight)) ? oldRight : null;
        }
        const same = (next, old) => !!next === !!old && (!next || next === old || this._stable(next) !== next);
        // Firme só com duas leituras iguais: a primeira pode ter pegado o app
        // no meio de uma animação dele.
        this._confirmed = found && same(l, this._controls.left) && same(r, this._controls.right);
        // À direita só vale depois de confirmado: ali um engano cobriria botões
        // do app. Até lá, guarda como candidato.
        if (found)
            this._provisionalUntil = 0;
        // Lado fixado à direita no perfil: ali é onde procuramos de propósito.
        const trusted = r && this._metrics.corner === 'right' ||
            r && this._candidate && Math.abs(this._candidate.flatX - r.flatX) < 1.5 ||
            r && this._controls.right ? r : null;
        this._candidate = r;
        // Candidato à direita: confirma logo, sem esperar o intervalo crescer.
        if (r && !trusted)
            this._searches = Math.min(this._searches, 1);
        this._confirmed &&= !r || trusted !== null;
        this._controls = {left: l && this._stable(l), right: trusted && this._stable(trusted)};
        this._stripWidth = stripWidth;
        const known = this._controls.left ?? this._controls.right;
        if (!this._controls.left && left && this._side() === 'left') {
            const g = geometry(this._metrics.size);
            this._slot = findFreeSlot(left, {
                margin: g.left, gap: CONTENT_GAP, size: g.size, width: g.width, cy: known?.cy ?? null,
            });
        } else {
            this._slot = null;
        }
        this._bg = known?.bg ?? this._slot?.bg ?? null;
        this._syncColors();
        this._syncMask();
        this._syncVisible();
        this._syncGeometry();
        this._learn();
    }

    /** Diferenças de meio pixel entre leituras não movem nada. */
    _stable(next) {
        const old = this._controls[next.side];
        return old && old.count === next.count && Math.abs(old.cy - next.cy) < 1 && Math.abs(old.flatX - next.flatX) < 1.5 &&
            (old.nextX === null) === (next.nextX === null) && Math.abs((old.nextX ?? 0) - (next.nextX ?? 0)) < 1.5 &&
            Math.abs(old.bounds.x1 - next.bounds.x1) < 2 && Math.abs(old.bounds.x2 - next.bounds.x2) < 2
            ? {...old, bg: next.bg} : next;
    }

    _dropMeasures() {
        this._disconnectSurface();
        this._cancelDue();
        this._controls = {left: null, right: null};
        this._slot = null;
        this._mask?.destroy();
        this._mask = null;
    }

    _syncMask() {
        const known = this._controls.left ?? this._controls.right;
        if (known && !known.traffic && !this._mask) {
            this._mask = new NativeMask(this.actor, this._titleParams());
            this._syncVisible();
            this._raiseAll();
        } else if ((!known || known.traffic) && this._mask) {
            this._mask.destroy();
            this._mask = null;
        }
    }

    /**
     * Onde os botões ficam, em px lógicos relativos ao frame.
     *
     * O padrão é a referência (metrics.js), sempre a partir do frame. Só muda
     * quando o app exige:
     *   altura      barra de altura comum → centro da barra;
     *   horizontal  conteúdo do app logo depois → recua até caber.
     */
    /**
     * De que lado ficam os botões: o fixado no perfil ou, sem isso, o dos
     * controles do próprio app. Assim um app com os botões à direita (o padrão
     * do Windows e de muitos apps com barra própria) fica com os nossos à
     * direita também, no lugar dos dele, sem cobrir nada do app.
     */
    _side() {
        if (this._metrics?.corner)
            return this._metrics.corner;
        return this._controls.right && !this._controls.left ? 'right' : 'left';
    }

    _placement(frame) {
        const {size, dx, dy} = this._metrics;
        const corner = this._side();
        const g = geometry(size);
        const {left} = this._controls;
        const known = left ?? this._controls.right;
        const bar = known?.cy ?? this._slot?.cy ?? null;
        const cy = bar !== null && bar <= g.centerY * BAR_TOLERANCE ? bar : g.centerY;
        // Uma barra lateral antes dos controles: o grupo começa onde eles começam.
        const inset = left && left.area.x1 > INSET_MIN ? left.area.x1 - INSET_BASE : 0;
        let x = g.left + inset;
        if (corner === 'right') {
            // Espelho da esquerda: o fechar a 1,2 D da borda direita.
            x = frame.width - g.left - g.width;
            // Nunca à esquerda de onde começam os controles do app.
            const right = this._controls.right;
            if (right)
                x = Math.max(x, frame.width - this._stripWidth + right.area.x1);
        }
        else if (left?.nextX)
            x = Math.max(CONTENT_GAP, Math.min(x, left.nextX - CONTENT_GAP - g.width));
        else if (!left && this._slot)
            x = this._slot.x;
        return {x: x + dx, cy: cy + dy, bar};
    }

    _scale() {
        // No modo de layout lógico (padrão do Wayland) o palco usa px lógicos e
        // a escala é a do monitor. No físico, o palco já está em px do monitor.
        const factor = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        return factor > 1 ? 1 : global.display.get_monitor_scale(Math.max(0, this.window.get_monitor()));
    }

    // ---------- Estado e geometria ----------

    _onStateChanged() {
        if (this._gone)
            return;
        const fullscreen = this.window.is_fullscreen();
        const shown = !fullscreen && !this.window.minimized;
        this._syncVisible();
        const flat = fullscreen || this.window.is_maximized();
        // Maximizar e restaurar mudam a barra de alguns apps: já entra com o que
        // se sabe do outro estado.
        if (flat !== this._flat && this._flat !== undefined && this._lights && !fullscreen)
            this._recall();
        this._flat = flat;
        this._syncFocus(false);
        this._syncGeometry();
        if (shown)
            this.remeasure();
    }

    _syncVisible() {
        // Um só grupo por janela: se o app já tem botões estilo macOS à
        // esquerda, os nossos não aparecem.
        const shown = !this.window.is_fullscreen() && !this._controls.left?.traffic;
        for (const item of [this._lights, this._strip, this._mask]) {
            if (item)
                item.visible = shown;
        }
    }

    _onSizeChanged() {
        if (isEligible(this.window) !== this._eligible)
            this.reload();
        else
            this.remeasure();
    }

    _syncGeometry() {
        if (this._gone)
            return;
        const frame = this.window.get_frame_rect();
        const buffer = this.window.get_buffer_rect();
        const left = frame.x - buffer.x;
        const top = frame.y - buffer.y;

        if (this._lights) {
            const scale = this._scale();
            const g = geometry(this._metrics.size);
            const {size, pitch} = snappedGeometry(g.size, g.pitch, scale);
            this._lights.setGeometry(size, pitch);
            this._lights.setSide(this._side());
            const place = this._placement(frame);
            // Arredonda na TELA (não na janela): é lá que está o pixel físico.
            const dotX = snap(frame.x + place.x, scale) - buffer.x;
            // A altura parte do centro e do tamanho já arredondado.
            const dotY = snap(frame.y + place.cy - size / 2, scale) - buffer.y;
            const {inset} = this._lights;
            this._lights.set_position(dotX - inset.x, dotY - inset.y);
            this._dots = {x: dotX - left, y: dotY - top, size, pitch, cy: place.cy, bar: place.bar, scale};
        }
        if (this._mask) {
            const known = this._controls.left ?? this._controls.right;
            const x = known.side === 'left' ? left : left + frame.width - this._stripWidth;
            this._mask.update(known, x, top, {x1: left, y1: top, x2: left + frame.width});
        }
        if (this._strip) {
            this._strip.set_position(this._side() === 'right'
                ? left : this._lights.x + this._lights.width, top);
            this._strip.set_size(Math.min(this._metrics.strip, frame.width), this._dots.cy * 2);
        }
        if (this._shadow && !this._flat)
            this._shadow.setFrame(left, top, frame.width, frame.height);
        this._drawDebug(left, top, frame);
    }

    _syncColors() {
        const {colors, gray, dark} = this._manager.config;
        if (!this._lights)
            return;
        // Claro ou escuro é o da barra do app; sem ela, o do sistema.
        const isDark = this._bg ? luminance(this._bg) < 0.5 : dark;
        this._lights.setColors(colors, gray || (isDark ? UNFOCUSED.dark : UNFOCUSED.light));
    }

    _syncFocus(animate = true) {
        if (this._gone)
            return;
        this._lights?.setFocused(this.window.appears_focused);
        this._fadeShadow(animate);
    }

    // ---------- Depuração ----------

    /** Vermelho: janela. Azul: nativos. Verde: máscara de clique. Amarelo: botões. */
    _drawDebug(left, top, frame) {
        if (!this._debug)
            return;
        this._debug.destroy_all_children();
        const box = (color, x, y, w, h) => this._debug.add_child(new St.Widget({
            style: `border: 1px solid ${color};`, x, y, width: Math.max(1, w), height: Math.max(1, h),
        }));
        box('#ff0000', left, top, frame.width, frame.height);
        const known = this._controls.left ?? this._controls.right;
        if (known) {
            const x = known.side === 'left' ? left : left + frame.width - this._stripWidth;
            const {bounds: b, area: a} = known;
            box('#00a0ff', x + b.x1, top + b.y1, b.x2 - b.x1, b.y2 - b.y1);
            box('#00ff60', x + a.x1, top + a.y1, a.x2 - a.x1, a.y2 - a.y1);
        }
        if (this._dots) {
            const d = this._dots;
            for (let i = 0; i < 3; i++)
                box('#ffff00', left + d.x + i * d.pitch, top + d.y, d.size, d.size);
            box('#ffff00', left, top + d.cy, 120, 1);
        }
        this._raiseAll();
    }

    /** Números para o scripts/geometry.sh (sem o título da janela). */
    describe() {
        const f = this.window.get_frame_rect(), b = this.window.get_buffer_rect();
        const round = v => Math.round(v * 100) / 100;
        const out = {
            app: this.window.get_wm_class(),
            strategy: this.decision.strategy,
            kind: this.decision.kind,
            reason: this.decision.reason,
            frame: [f.x, f.y, f.width, f.height],
            buffer: [b.x, b.y, b.width, b.height],
            scale: round(this._scale()),
            focused: this.window.appears_focused,
        };
        if (this._lights && this._dots) {
            const d = this._dots;
            out.buttons = {
                x: round(d.x), y: round(d.y), size: round(d.size), pitch: round(d.pitch),
                centerY: round(d.y + d.size / 2), expectedCenterY: round(d.cy),
                barCenterY: d.bar === null ? null : round(d.bar),
                physicalSize: round(d.size * d.scale), physicalPitch: round(d.pitch * d.scale),
                visible: this._lights.visible,
            };
            const known = this._controls.left ?? this._controls.right;
            out.native = known ? {
                side: known.side, traffic: known.traffic, pitch: round(known.pitch), cy: round(known.cy),
                masked: !!this._mask?.cover.visible,
                bounds: Object.values(known.bounds).map(round),
            } : null;
        }
        return out;
    }

    // ---------- Sombra ----------

    _fadeShadow(animate) {
        if (!this._shadow)
            return;
        const {shadowFocused, shadowUnfocused} = this._manager.config;
        const hidden = this._flat || this._shadowHolds > 0;
        const strength = hidden ? 0
            : this.window.appears_focused ? shadowFocused : shadowUnfocused;
        this._shadow.fadeTo(strength, animate);
    }

    /**
     * Esconde a sombra durante o genie (o nosso ou o da Orla Dock). Só a
     * opacidade não basta: o Clutter desenha a janela deformada numa textura
     * que cobre também os filhos transparentes, e a imagem sairia encolhida.
     */
    holdShadow() {
        this._shadowHolds = 1;
        this._shadow?.hold(true);
        this._fadeShadow(false);
    }

    releaseShadow() {
        if (!this._shadowHolds)
            return;
        this._shadowHolds = 0;
        if (!this._gone) {
            this._shadow?.hold(false);
            this._fadeShadow(true);
        }
    }

    /** Restaurando: a sombra volta (e a barra é medida) quando a animação termina. */
    releaseWhenSettled() {
        if (this._laterId)
            return;
        // Um efeito removido não emite sinal: conferimos antes de cada quadro,
        // e só enquanto a animação dura. (Dentro dos sinais do Mutter ainda é
        // cedo: um genie pode estar trocando a animação do GNOME pela dele.)
        this._laterId = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            const busy = this.actor.get_effects().some(e => e instanceof Clutter.DeformEffect) ||
                ['scale-x', 'scale-y', 'opacity'].some(p => this.actor.get_transition(p));
            if (busy)
                return true;
            this._laterId = 0;
            if (!this.window.minimized) {
                this.releaseShadow();
                this.remeasure();
            }
            return false;
        });
    }

    _stopSettling() {
        for (const id of [this._laterId, this._soonId]) {
            if (id)
                global.compositor.get_laters().remove(id);
        }
        this._laterId = this._soonId = 0;
    }

    // ---------- Ações ----------

    _activate(kind) {
        if (this._gone)
            return;
        switch (kind) {
        case 'close':
            this.window.delete(global.get_current_time());
            break;
        case 'minimize':
            // Sem animação própria: quem estiver animando (Orla Dock, o nosso
            // genie ou o GNOME) reage ao sinal do Mutter.
            this.window.minimize();
            break;
        case 'maximize':
            this.toggleMaximize();
            break;
        }
    }

    toggleMaximize() {
        if (this.window.is_maximized())
            this.window.unmaximize();
        else if (this.window.can_maximize())
            this.window.maximize();
    }

    destroy() {
        this._reveal();
        this._cancelLearn();
        this._stopSettling();
        this._cancelDue();
        this._disconnectSurface();
        this.window.disconnectObject(this);
        this.actor.disconnectObject(this);
        this._gone = true;
        this._manager.idle?.drop(this);
        this._lights?.destroy();
        this._strip?.destroy();
        this._shadow?.destroy();
        this._mask?.destroy();
        this._debug?.destroy();
        if (this._volume)
            this.actor.remove_effect(this._volume);
        this._forgetActors();
    }

    /** O ator da janela foi destruído (e os nossos filhos com ele). */
    dropped() {
        if (this._holdId)
            GLib.source_remove(this._holdId);
        this._holdId = 0;
        this._held = false;
        this._cancelLearn();
        this._stopSettling();
        this._cancelDue();
        this.window.disconnectObject(this);
        this._gone = true;
        this._manager.idle?.drop(this);
        this._forgetActors();
    }

    _forgetActors() {
        this._lights = this._strip = this._shadow = this._mask = this._debug = null;
        this._volume = this._surface = null;
    }
}
