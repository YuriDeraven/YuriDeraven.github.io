/* ==========================================================================
   Experiments: Orderflow (new), Pulse and Raven (ported from the first
   portfolio, unchanged in behaviour). Each starts the first time it opens.
   ========================================================================== */
(function () {
  'use strict';

  var ICON = {
    vol: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
    mute: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4z" fill="currentColor"/><path d="m22 9-6 6M16 9l6 6"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>'
  };

  /* ====================== PULSE (ported) ====================== */
        function initPulse() {
            const canvas = document.getElementById('pulse-canvas');
            const root = document.getElementById('pulse-root');
            const stageEl = canvas ? canvas.closest('.pulse-stage') : null;
            if (!canvas || !root || !stageEl) return;

            const COLS = 22, ROWS = 22, PARTICLE_CAP = 140;
            const DIRS = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
            const SPEED_MS = { chill: 145, classic: 105, turbo: 72 };
            const COMBO_WINDOW = 3.2; // seconds to chain a combo
            const SAVE_KEY = 'pulse-save-v1';

            const same = (a, b) => a.x === b.x && a.y === b.y;
            const opposite = (a, b) => a.x === -b.x && a.y === -b.y;
            const cloneCells = cells => cells.map(c => ({ x: c.x, y: c.y }));
            const randInt = n => Math.floor(Math.random() * n);
            const wrapv = (v, max) => ((v % max) + max) % max;
            const clamp = (v, mn, mx) => Math.max(mn, Math.min(mx, v));
            const lerp = (a, b, t) => a + (b - a) * t;

            function hexToRgb(hex) {
                const h = hex.replace('#', '');
                return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
            }
            function lerpColor(a, b, t) {
                const pa = hexToRgb(a), pb = hexToRgb(b);
                const r = Math.round(pa[0] + (pb[0] - pa[0]) * t);
                const g = Math.round(pa[1] + (pb[1] - pa[1]) * t);
                const bl = Math.round(pa[2] + (pb[2] - pa[2]) * t);
                return `rgb(${r},${g},${bl})`;
            }

            // Combo tier colors: cool cyan -> hot amber as the streak climbs
            const TIER_COLORS = ['#22d3ee', '#4f8cff', '#a78bfa', '#f472b6', '#f59e0b'];
            function tierFor(combo) { return clamp(Math.floor((combo - 1) / 2), 0, TIER_COLORS.length - 1); }
            function multiplierFor(combo) { return tierFor(combo) + 1; }

            function loadSave() {
                const defaults = { highScore: 0, wrap: false, speed: 'classic', muted: false, shake: true };
                try {
                    const raw = window.localStorage.getItem(SAVE_KEY);
                    if (!raw) return { ...defaults };
                    const p = JSON.parse(raw);
                    return {
                        highScore: typeof p.highScore === 'number' ? p.highScore : 0,
                        wrap: Boolean(p.wrap),
                        speed: ['chill', 'classic', 'turbo'].includes(p.speed) ? p.speed : 'classic',
                        muted: Boolean(p.muted),
                        shake: p.shake !== false,
                    };
                } catch (e) { return { ...defaults }; }
            }
            function writeSave(data) {
                try { window.localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch (e) {}
            }

            // ---------------- Procedural audio ----------------
            function makeNoiseBuffer(ctx) {
                const length = ctx.sampleRate * 0.3;
                const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
                const data = buffer.getChannelData(0);
                for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
                return buffer;
            }
            function createAudio() {
                let ctx = null, master = null, sfx = null, noise = null, muted = false, lastTurn = 0;
                function ensure() {
                    if (ctx) return;
                    const AC = window.AudioContext || window.webkitAudioContext;
                    if (!AC) return;
                    ctx = new AC({ latencyHint: 'interactive' });
                    master = ctx.createGain(); sfx = ctx.createGain();
                    sfx.gain.value = 0.7; master.gain.value = muted ? 0 : 0.85;
                    sfx.connect(master); master.connect(ctx.destination);
                    noise = makeNoiseBuffer(ctx);
                }
                function resume() { ensure(); if (ctx && ctx.state === 'suspended') void ctx.resume(); }
                function beep(freq, dur, type, gain, when) {
                    if (!ctx || !sfx || muted) return;
                    when = when || 0;
                    const t = ctx.currentTime + when;
                    const osc = ctx.createOscillator(); const g = ctx.createGain();
                    osc.type = type; osc.frequency.setValueAtTime(freq, t);
                    g.gain.setValueAtTime(0.0001, t);
                    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
                    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
                    osc.connect(g); g.connect(sfx);
                    osc.start(t); osc.stop(t + dur + 0.02);
                    osc.onended = () => { osc.disconnect(); g.disconnect(); };
                }
                return {
                    unlock() { resume(); },
                    setMuted(next) { muted = next; if (master && ctx) master.gain.setTargetAtTime(next ? 0 : 0.85, ctx.currentTime, 0.03); },
                    eat(tier) {
                        resume();
                        const base = 440 + tier * 70;
                        beep(base, 0.085, 'triangle', 0.11);
                        beep(base * 1.5, 0.11, 'sine', 0.055, 0.03);
                    },
                    comboUp(tier) {
                        resume();
                        beep(620 + tier * 90, 0.1, 'square', 0.05);
                        beep(930 + tier * 90, 0.14, 'sine', 0.04, 0.04);
                    },
                    die() {
                        resume();
                        if (!ctx || !sfx || !noise || muted) return;
                        const t = ctx.currentTime;
                        beep(170, 0.2, 'sawtooth', 0.08);
                        beep(85, 0.3, 'sine', 0.12, 0.03);
                        const src = ctx.createBufferSource(); const g = ctx.createGain(); const filter = ctx.createBiquadFilter();
                        src.buffer = noise; filter.type = 'lowpass';
                        filter.frequency.setValueAtTime(1000, t);
                        filter.frequency.exponentialRampToValueAtTime(110, t + 0.24);
                        g.gain.setValueAtTime(0.16, t);
                        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
                        src.connect(filter); filter.connect(g); g.connect(sfx);
                        src.start(t); src.stop(t + 0.32);
                    },
                    turn() {
                        const now = performance.now();
                        if (now - lastTurn < 40) return;
                        lastTurn = now; resume();
                        beep(880, 0.025, 'square', 0.018);
                    },
                    start() { resume(); beep(400, 0.09, 'triangle', 0.08); beep(600, 0.12, 'triangle', 0.07, 0.07); beep(900, 0.16, 'sine', 0.05, 0.14); },
                };
            }

            class PulseGame {
                constructor(canvas, onHud) {
                    this.canvas = canvas;
                    this.ctx = canvas.getContext('2d');
                    this.onHud = onHud;
                    this.raf = 0; this.last = 0;
                    this.inputActive = false;
                    this.save = loadSave();
                    this.tickInterval = SPEED_MS[this.save.speed];
                    this.tickProgress = 0; this.acc = 0;
                    this.snake = []; this.prevSnake = []; this.dir = DIRS.right; this.queued = null;
                    this.food = { x: 10, y: 10 };
                    this.score = 0; this.grow = 0; this.phase = 'title';
                    this.combo = 0; this.comboTimer = 0;
                    this.trauma = 0; this.hitstop = 0;
                    this.particles = []; this.floaters = [];
                    this.dustClock = 0; this.time = 0;
                    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                    this.swipe = null;
                    this.audio = createAudio();
                    this.unbind = [];
                    this.onFlash = null;
                    this.resetBoard(true);
                    this.bind();
                    this.resize();
                    this.emitHud();
                }
                start() {
                    this.last = performance.now();
                    const loop = (now) => {
                        this.raf = requestAnimationFrame(loop);
                        let dt = (now - this.last) / 1000; this.last = now;
                        if (dt > 0.1) dt = 0.1;
                        this.update(dt); this.draw();
                    };
                    this.raf = requestAnimationFrame(loop);
                }
                play() {
                    this.audio.unlock();
                    this.resetBoard(false);
                    this.phase = 'playing';
                    this.audio.start();
                    this.emitHud();
                }
                togglePause() {
                    if (this.phase === 'playing') { this.phase = 'paused'; this.emitHud(); }
                    else if (this.phase === 'paused') { this.phase = 'playing'; this.emitHud(); }
                }
                resume() { if (this.phase === 'paused') { this.phase = 'playing'; this.emitHud(); } }
                steer(name) {
                    const next = DIRS[name];
                    const current = this.queued || this.dir;
                    if (this.snake.length > 1 && opposite(current, next)) return;
                    if (same(current, next)) return;
                    this.queued = next;
                    if (this.phase === 'playing') this.audio.turn();
                }
                setMuted(m) { this.save.muted = m; this.audio.setMuted(m); this.persist(); this.emitHud(); }
                setShake(s) { this.save.shake = s; this.persist(); this.emitHud(); }
                setWrap(w) { this.save.wrap = w; this.persist(); this.emitHud(); }
                setSpeed(s) { this.save.speed = s; this.tickInterval = SPEED_MS[s]; this.persist(); this.emitHud(); }
                snapshot() {
                    return {
                        score: this.score, highScore: this.save.highScore, phase: this.phase,
                        combo: this.combo, multiplier: multiplierFor(Math.max(1, this.combo)),
                        wrap: this.save.wrap, speed: this.save.speed, muted: this.save.muted, shake: this.save.shake,
                    };
                }
                persist() { writeSave(this.save); }
                emitHud() { this.onHud(this.snapshot()); }

                bind() {
                    const onKeyDown = (e) => {
                        if (!this.inputActive) return;
                        const gameKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'Enter', 'KeyP', 'Escape', 'KeyM']);
                        if (gameKeys.has(e.code)) e.preventDefault();
                        this.audio.unlock();
                        if (e.code === 'KeyM') this.setMuted(!this.save.muted);
                        if (this.phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) { this.play(); return; }
                        if (this.phase === 'dead' && (e.code === 'Enter' || e.code === 'Space')) { this.play(); return; }
                        if ((e.code === 'KeyP' || e.code === 'Escape') && (this.phase === 'playing' || this.phase === 'paused')) { this.togglePause(); return; }
                        this.readSteerFromCode(e.code);
                    };
                    const onBlur = () => {};
                    const onVis = () => { if (!document.hidden) this.audio.unlock(); };
                    const onResize = () => this.resize();

                    const onPointerDown = (e) => {
                        this.audio.unlock();
                        if (e.pointerType === 'mouse' && e.button !== 0) return;
                        this.swipe = { x: e.clientX, y: e.clientY, id: e.pointerId };
                        try { this.canvas.setPointerCapture(e.pointerId); } catch (err) {}
                    };
                    const onPointerUp = (e) => {
                        if (!this.swipe || this.swipe.id !== e.pointerId) return;
                        const dx = e.clientX - this.swipe.x, dy = e.clientY - this.swipe.y;
                        this.swipe = null;
                        const dist = Math.hypot(dx, dy);
                        if (dist < 24) { if (this.phase === 'title' || this.phase === 'dead') this.play(); return; }
                        if (this.phase !== 'playing') return;
                        if (Math.abs(dx) > Math.abs(dy)) this.steer(dx > 0 ? 'right' : 'left');
                        else this.steer(dy > 0 ? 'down' : 'up');
                    };
                    const onPointerCancel = (e) => { if (this.swipe && this.swipe.id === e.pointerId) this.swipe = null; };

                    window.addEventListener('keydown', onKeyDown);
                    window.addEventListener('blur', onBlur);
                    document.addEventListener('visibilitychange', onVis);
                    window.addEventListener('resize', onResize);
                    this.canvas.addEventListener('pointerdown', onPointerDown);
                    this.canvas.addEventListener('pointerup', onPointerUp);
                    this.canvas.addEventListener('pointercancel', onPointerCancel);

                    this.unbind.push(() => {
                        window.removeEventListener('keydown', onKeyDown);
                        window.removeEventListener('blur', onBlur);
                        document.removeEventListener('visibilitychange', onVis);
                        window.removeEventListener('resize', onResize);
                        this.canvas.removeEventListener('pointerdown', onPointerDown);
                        this.canvas.removeEventListener('pointerup', onPointerUp);
                        this.canvas.removeEventListener('pointercancel', onPointerCancel);
                    });
                }

                readSteerFromCode(code) {
                    if (code === 'ArrowUp' || code === 'KeyW') this.steer('up');
                    else if (code === 'ArrowDown' || code === 'KeyS') this.steer('down');
                    else if (code === 'ArrowLeft' || code === 'KeyA') this.steer('left');
                    else if (code === 'ArrowRight' || code === 'KeyD') this.steer('right');
                }

                resetBoard(attract) {
                    const cx = Math.floor(COLS / 2), cy = Math.floor(ROWS / 2);
                    this.snake = [{ x: cx, y: cy }, { x: cx - 1, y: cy }, { x: cx - 2, y: cy }];
                    this.prevSnake = cloneCells(this.snake);
                    this.dir = DIRS.right; this.queued = null;
                    if (!attract) this.score = 0;
                    this.grow = 0; this.acc = 0; this.tickProgress = 0;
                    this.trauma = 0; this.hitstop = 0;
                    this.combo = 0; this.comboTimer = 0;
                    this.particles = []; this.floaters = [];
                    this.tickInterval = SPEED_MS[this.save.speed];
                    this.placeFood();
                    if (attract) this.phase = 'title';
                }

                placeFood() {
                    const taken = new Set(this.snake.map(c => `${c.x},${c.y}`));
                    const free = [];
                    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (!taken.has(`${x},${y}`)) free.push({ x, y });
                    this.food = free.length ? free[randInt(free.length)] : { x: 0, y: 0 };
                }

                intervalForScore() {
                    const base = SPEED_MS[this.save.speed];
                    if (this.save.speed === 'chill') return base;
                    const step = this.save.speed === 'turbo' ? 1.5 : 1.0;
                    return Math.max(55, base - this.score * step * 0.1);
                }

                update(dt) {
                    this.time += dt;
                    this.updateFx(dt);
                    if (this.phase === 'paused') return;
                    if (this.hitstop > 0) { this.hitstop -= dt; return; }
                    if (this.phase === 'dead') return;

                    if (this.phase === 'playing' && this.combo > 0) {
                        this.comboTimer -= dt;
                        if (this.comboTimer <= 0) { this.combo = 0; this.emitHud(); }
                    }

                    if (this.phase === 'title') this.attractAi();
                    this.tickInterval = this.phase === 'title' ? 150 : this.intervalForScore();
                    this.acc += dt * 1000;
                    while (this.acc >= this.tickInterval) { this.acc -= this.tickInterval; this.step(); }
                    this.tickProgress = this.reducedMotion ? 1 : Math.min(1, this.acc / this.tickInterval);
                }

                attractAi() {
                    const head = this.snake[0];
                    const options = ['up', 'down', 'left', 'right'];
                    const scored = [];
                    for (const name of options) {
                        const dir = DIRS[name];
                        if (this.snake.length > 1 && opposite(this.dir, dir)) continue;
                        let nx = head.x + dir.x, ny = head.y + dir.y;
                        if (this.save.wrap) { nx = wrapv(nx, COLS); ny = wrapv(ny, ROWS); }
                        if (!this.save.wrap && (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS)) continue;
                        if (this.snake.some((c, i) => i !== this.snake.length - 1 && c.x === nx && c.y === ny)) continue;
                        const d = Math.abs(nx - this.food.x) + Math.abs(ny - this.food.y);
                        scored.push({ name, d });
                    }
                    scored.sort((a, b) => a.d - b.d);
                    if (scored[0]) this.queued = DIRS[scored[0].name];
                }

                step() {
                    this.dir = this.queued || this.dir;
                    this.queued = null;
                    this.prevSnake = cloneCells(this.snake);
                    const head = this.snake[0];
                    let nx = head.x + this.dir.x, ny = head.y + this.dir.y;
                    if (this.save.wrap) { nx = wrapv(nx, COLS); ny = wrapv(ny, ROWS); }
                    else if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) { this.die(); return; }
                    const hitSelf = this.snake.some((c, i) => {
                        if (i === this.snake.length - 1 && this.grow <= 0) return false;
                        return c.x === nx && c.y === ny;
                    });
                    if (hitSelf) { this.die(); return; }
                    this.snake.unshift({ x: nx, y: ny });
                    if (nx === this.food.x && ny === this.food.y) {
                        this.grow += 1;
                        if (this.phase === 'playing') {
                            const prevTier = tierFor(Math.max(1, this.combo));
                            this.combo += 1;
                            this.comboTimer = COMBO_WINDOW;
                            const tier = tierFor(this.combo);
                            const mult = multiplierFor(this.combo);
                            const gained = 10 * mult;
                            this.score += gained;
                            if (this.score > this.save.highScore) this.save.highScore = this.score;
                            this.persist();
                            if (tier > prevTier && this.combo > 1) this.audio.comboUp(tier);
                            else this.audio.eat(tier);
                            if (!this.reducedMotion) { this.hitstop = 0.04; this.addTrauma(0.22 + tier * 0.03); }
                            this.burst(nx, ny, tier, this.combo >= 3 ? 20 : 12);
                            this.floaters.push({ x: nx, y: ny, text: mult > 1 ? `+${gained} ×${mult}` : `+${gained}`, life: 0.75, maxLife: 0.75, color: TIER_COLORS[tier] });
                            if (this.onFlash) this.onFlash();
                            this.emitHud();
                        }
                        this.placeFood();
                    }
                    if (this.grow > 0) this.grow -= 1; else this.snake.pop();
                }

                die() {
                    if (this.phase === 'title') { this.resetBoard(true); return; }
                    this.phase = 'dead'; this.audio.die();
                    if (!this.reducedMotion) this.addTrauma(0.8);
                    const head = this.snake[0];
                    this.burst(head.x, head.y, TIER_COLORS.length - 1, 28);
                    this.emitHud();
                }

                addTrauma(amount) { if (!this.save.shake || this.reducedMotion) return; this.trauma = Math.min(1, this.trauma + amount); }
                burst(cx, cy, tier, n) { for (let i = 0; i < n; i++) this.spawnParticle(cx + 0.5, cy + 0.5, tier); }
                spawnParticle(x, y, tier) {
                    let slot = this.particles.find(p => !p.alive);
                    if (!slot) {
                        if (this.particles.length >= PARTICLE_CAP) return;
                        slot = { x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 1, color: TIER_COLORS[0], alive: false };
                        this.particles.push(slot);
                    }
                    const ang = Math.random() * Math.PI * 2;
                    const spd = 1.4 + Math.random() * 3.6;
                    slot.x = x; slot.y = y;
                    slot.vx = Math.cos(ang) * spd; slot.vy = Math.sin(ang) * spd;
                    slot.life = 0.35 + Math.random() * 0.4;
                    slot.maxLife = slot.life;
                    slot.size = 0.1 + Math.random() * 0.15;
                    slot.color = TIER_COLORS[tier] || TIER_COLORS[0];
                    slot.alive = true;
                }

                updateFx(dt) {
                    this.trauma = Math.max(0, this.trauma - dt * 2.0);
                    this.dustClock += dt;
                    if (this.dustClock > 0.3 && this.phase === 'playing' && !this.reducedMotion) {
                        this.dustClock = 0;
                        this.spawnParticle(Math.random() * COLS, Math.random() * ROWS, 0);
                        const s = this.particles[this.particles.length - 1];
                        if (s) { s.size *= 0.4; s.life = 1.2 + Math.random(); s.maxLife = s.life; s.vx *= 0.15; s.vy *= 0.15; s.color = 'rgba(148,163,184,0.35)'; }
                    }
                    for (const p of this.particles) {
                        if (!p.alive) continue;
                        p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94;
                        if (p.life <= 0) p.alive = false;
                    }
                    for (let i = this.floaters.length - 1; i >= 0; i--) {
                        const f = this.floaters[i]; f.life -= dt;
                        if (f.life <= 0) this.floaters.splice(i, 1);
                    }
                }

                resize() {
                    const parent = this.canvas.parentElement;
                    const css = parent ? Math.min(parent.clientWidth, parent.clientHeight) : 480;
                    const size = Math.max(240, css || 480);
                    const dpr = Math.min(window.devicePixelRatio || 1, 2);
                    this.canvas.style.width = `${size}px`;
                    this.canvas.style.height = `${size}px`;
                    this.canvas.width = Math.floor(size * dpr);
                    this.canvas.height = Math.floor(size * dpr);
                }

                cellSize() { return this.canvas.width / COLS; }

                interpCell(i) {
                    const to = this.snake[i] || this.snake[this.snake.length - 1];
                    const from = this.prevSnake[i] || this.prevSnake[this.prevSnake.length - 1] || to;
                    const dx = to.x - from.x, dy = to.y - from.y;
                    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) return { x: to.x, y: to.y };
                    const t = this.phase === 'dead' ? 1 : this.tickProgress;
                    return { x: from.x + dx * t, y: from.y + dy * t };
                }

                draw() {
                    const ctx = this.ctx, w = this.canvas.width, h = this.canvas.height, cs = this.cellSize(), t = this.time;
                    ctx.setTransform(1, 0, 0, 1, 0, 0);
                    ctx.clearRect(0, 0, w, h);
                    ctx.fillStyle = '#03040a';
                    ctx.fillRect(0, 0, w, h);

                    const shake = this.trauma * this.trauma;
                    if (shake > 0) {
                        const mag = shake * cs * 0.2;
                        ctx.translate((Math.random() * 2 - 1) * mag, (Math.random() * 2 - 1) * mag);
                    }

                    // grid
                    ctx.strokeStyle = 'rgba(79,140,255,0.06)';
                    ctx.lineWidth = Math.max(1, cs * 0.016);
                    ctx.beginPath();
                    for (let i = 1; i < COLS; i++) { ctx.moveTo(i * cs, 0); ctx.lineTo(i * cs, h); }
                    for (let j = 1; j < ROWS; j++) { ctx.moveTo(0, j * cs); ctx.lineTo(w, j * cs); }
                    ctx.stroke();

                    // soft moving scan band (premium ambience, cheap to draw)
                    const bandY = ((t * 0.06) % 1.4 - 0.2) * h;
                    const bandGrad = ctx.createLinearGradient(0, bandY - h * 0.18, 0, bandY + h * 0.18);
                    bandGrad.addColorStop(0, 'rgba(79,140,255,0)');
                    bandGrad.addColorStop(0.5, 'rgba(79,140,255,0.045)');
                    bandGrad.addColorStop(1, 'rgba(79,140,255,0)');
                    ctx.fillStyle = bandGrad;
                    ctx.fillRect(0, 0, w, h);

                    this.drawFood(cs, t);
                    this.drawSnake(cs, t);
                    this.drawParticles(cs);
                    this.drawFloaters(cs);

                    // vignette
                    const vg = ctx.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w * 0.72);
                    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.45)');
                    ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);

                    // scanlines
                    if (!this.reducedMotion) {
                        ctx.globalAlpha = 0.05;
                        ctx.fillStyle = '#000';
                        const step = Math.max(2, Math.floor(cs * 0.12));
                        for (let y = 0; y < h; y += step * 2) ctx.fillRect(0, y, w, step);
                        ctx.globalAlpha = 1;
                    }
                }

                drawFood(cs, t) {
                    const ctx = this.ctx;
                    const pulse = this.reducedMotion ? 1 : 0.86 + Math.sin(t * 4.4) * 0.14;
                    const x = (this.food.x + 0.5) * cs, y = (this.food.y + 0.5) * cs;
                    const r = cs * 0.3 * pulse;

                    // orbiting sparkles
                    if (!this.reducedMotion) {
                        for (let i = 0; i < 3; i++) {
                            const a = t * 2.4 + (i * Math.PI * 2) / 3;
                            const ox = Math.cos(a) * r * 1.9, oy = Math.sin(a) * r * 1.9;
                            ctx.beginPath();
                            ctx.fillStyle = 'rgba(244,114,182,0.55)';
                            ctx.arc(x + ox, y + oy, cs * 0.03, 0, Math.PI * 2);
                            ctx.fill();
                        }
                    }

                    ctx.save();
                    ctx.translate(x, y);
                    ctx.shadowColor = '#f472b6';
                    ctx.shadowBlur = cs * 0.5;
                    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
                    grad.addColorStop(0, '#fff6fb');
                    grad.addColorStop(0.45, '#f9a8d4');
                    grad.addColorStop(1, '#db2777');
                    ctx.fillStyle = grad;
                    ctx.beginPath();
                    ctx.arc(0, 0, r, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();
                }

                drawSnake(cs, t) {
                    const ctx = this.ctx; const n = this.snake.length;
                    const tier = tierFor(Math.max(1, this.combo));
                    const headColor = TIER_COLORS[tier];
                    const tailColor = '#0f2547';

                    for (let i = n - 1; i >= 0; i--) {
                        const c = this.interpCell(i);
                        const k = n === 1 ? 1 : 1 - i / (n - 1);
                        const radius = cs * (0.26 + k * 0.2);
                        const x = (c.x + 0.5) * cs, y = (c.y + 0.5) * cs;
                        const color = lerpColor(tailColor, headColor, k);
                        ctx.save();
                        ctx.shadowColor = headColor;
                        ctx.shadowBlur = cs * (0.12 + k * 0.35);
                        ctx.beginPath();
                        ctx.fillStyle = color;
                        ctx.arc(x, y, radius, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.restore();
                    }

                    const head = this.interpCell(0);
                    const hx = (head.x + 0.5) * cs, hy = (head.y + 0.5) * cs;
                    ctx.save();
                    ctx.shadowColor = headColor;
                    ctx.shadowBlur = cs * 0.55;
                    ctx.beginPath();
                    ctx.fillStyle = '#f4fbff';
                    ctx.arc(hx, hy, cs * 0.32, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();

                    const ang = Math.atan2(this.dir.y, this.dir.x);
                    const blink = this.reducedMotion ? 1 : 0.85 + Math.sin(t * 3) * 0.15;
                    this.drawEye(hx, hy, ang, -1, cs, blink);
                    this.drawEye(hx, hy, ang, 1, cs, blink);
                }

                drawEye(hx, hy, ang, side, cs, blink) {
                    const ctx = this.ctx;
                    const ox = Math.cos(ang) * cs * 0.15 - Math.sin(ang) * cs * 0.15 * side;
                    const oy = Math.sin(ang) * cs * 0.15 + Math.cos(ang) * cs * 0.15 * side;
                    ctx.beginPath(); ctx.fillStyle = '#03040a';
                    ctx.ellipse(hx + ox, hy + oy, cs * 0.05, cs * 0.065 * blink, ang, 0, Math.PI * 2); ctx.fill();
                }

                drawParticles(cs) {
                    const ctx = this.ctx;
                    for (const p of this.particles) {
                        if (!p.alive) continue;
                        const a = Math.max(0, p.life / p.maxLife);
                        ctx.globalAlpha = a;
                        ctx.fillStyle = p.color;
                        ctx.beginPath(); ctx.arc(p.x * cs, p.y * cs, p.size * cs, 0, Math.PI * 2); ctx.fill();
                    }
                    ctx.globalAlpha = 1;
                }

                drawFloaters(cs) {
                    const ctx = this.ctx;
                    ctx.font = `700 ${Math.max(11, cs * 0.34)}px 'JetBrains Mono', ui-monospace, monospace`;
                    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                    for (const f of this.floaters) {
                        const k = 1 - f.life / f.maxLife;
                        ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
                        ctx.fillStyle = f.color || '#f4f4f5';
                        ctx.fillText(f.text, (f.x + 0.5) * cs, (f.y - k * 1.0 + 0.2) * cs);
                    }
                    ctx.globalAlpha = 1;
                }
            }

            // ---------------- UI wiring ----------------
            const scoreEl = document.getElementById('pulse-score');
            const bestEl = document.getElementById('pulse-best');
            const comboWrap = document.getElementById('pulse-combo-wrap');
            const comboEl = document.getElementById('pulse-combo');
            const muteBtn = document.getElementById('pulse-mute');
            const pauseBtn = document.getElementById('pulse-pause');
            const overlay = document.getElementById('pulse-overlay');
            const cardEl = document.getElementById('pulse-card');
            const dpad = document.getElementById('pulse-dpad');

            const game = new PulseGame(canvas, renderHud);
            game.onFlash = () => {
                stageEl.classList.add('is-flash');
                setTimeout(() => stageEl.classList.remove('is-flash'), 160);
            };
            game.start();

            root.addEventListener('mouseenter', () => { game.inputActive = true; });
            root.addEventListener('mouseleave', () => { game.inputActive = false; });
            canvas.addEventListener('focus', () => { game.inputActive = true; });
            canvas.addEventListener('blur', () => { game.inputActive = false; });
            canvas.addEventListener('mousedown', () => canvas.focus());
            canvas.addEventListener('touchstart', () => { game.inputActive = true; }, { passive: true });

            dpad.querySelectorAll('button[data-dir]').forEach(btn => {
                btn.addEventListener('pointerdown', (e) => {
                    e.preventDefault();
                    game.audio.unlock();
                    if (game.phase === 'title' || game.phase === 'dead') { game.play(); return; }
                    game.steer(btn.dataset.dir);
                });
            });

            muteBtn.addEventListener('click', () => game.setMuted(!game.snapshot().muted));
            pauseBtn.addEventListener('click', () => game.togglePause());

            function pad4(n) { return String(n).padStart(4, '0'); }

            function renderHud(hud) {
                scoreEl.textContent = pad4(hud.score);
                bestEl.textContent = pad4(hud.highScore);
                muteBtn.innerHTML = hud.muted ? ICON.mute : ICON.vol;
                pauseBtn.hidden = hud.phase !== 'playing' && hud.phase !== 'paused';
                pauseBtn.innerHTML = hud.phase === 'paused' ? ICON.play : ICON.pause;

                if (hud.phase === 'playing' && hud.combo >= 2) {
                    comboWrap.hidden = false;
                    comboEl.textContent = '×' + hud.multiplier;
                } else {
                    comboWrap.hidden = true;
                }

                if (hud.phase === 'playing') {
                    overlay.classList.add('is-hidden');
                    return;
                }
                overlay.classList.remove('is-hidden');

                if (hud.phase === 'title') {
                    cardEl.innerHTML = `
                        <span class="pulse-tag">Portfolio Arcade</span>
                        <h5>PULSE</h5>
                        <p>Chain food fast to build combo multipliers — up to ×5. Canvas-rendered, glow trails, procedural sound.</p>
                        ${hud.highScore > 0 ? `<p style="font-family:'JetBrains Mono',monospace;font-size:0.72rem;color:#71717a;margin-top:0.4rem;">Best ${pad4(hud.highScore)}</p>` : ''}
                        <div class="pulse-btn-row">
                            <button type="button" class="pulse-btn pulse-btn-primary" id="pulse-play-btn">${ICON.play}&nbsp; Play</button>
                            <button type="button" class="pulse-btn pulse-btn-secondary" id="pulse-settings-btn">Settings</button>
                        </div>
                        <p style="font-family:'JetBrains Mono',monospace;font-size:0.68rem;color:#71717a;margin-top:0.8rem;">WASD or arrows. Swipe on touch.</p>
                    `;
                    cardEl.querySelector('#pulse-play-btn').addEventListener('click', () => game.play());
                    cardEl.querySelector('#pulse-settings-btn').addEventListener('click', () => renderSettings());
                } else if (hud.phase === 'paused') {
                    cardEl.innerHTML = `
                        <h5>Paused</h5>
                        <p>Hold here as long as you like — the pulse waits.</p>
                        <div class="pulse-btn-row">
                            <button type="button" class="pulse-btn pulse-btn-primary" id="pulse-resume-btn">Resume</button>
                            <button type="button" class="pulse-btn pulse-btn-secondary" id="pulse-settings-btn">Settings</button>
                        </div>
                    `;
                    cardEl.querySelector('#pulse-resume-btn').addEventListener('click', () => game.resume());
                    cardEl.querySelector('#pulse-settings-btn').addEventListener('click', () => renderSettings());
                } else if (hud.phase === 'dead') {
                    const record = hud.score > 0 && hud.score >= hud.highScore;
                    cardEl.innerHTML = `
                        <span class="pulse-tag">Run over</span>
                        <h5>${record ? 'New best' : 'Pulse lost'}</h5>
                        <div class="pulse-score-grid">
                            <div class="pulse-score-box"><span>Score</span><strong>${pad4(hud.score)}</strong></div>
                            <div class="pulse-score-box"><span>Best</span><strong>${pad4(hud.highScore)}</strong></div>
                        </div>
                        <div class="pulse-btn-row">
                            <button type="button" class="pulse-btn pulse-btn-primary" id="pulse-play-btn">Play again</button>
                        </div>
                    `;
                    cardEl.querySelector('#pulse-play-btn').addEventListener('click', () => game.play());
                }
            }

            function renderSettings() {
                const hud = game.snapshot();
                cardEl.innerHTML = `
                    <h5>Settings</h5>
                    <div class="pulse-field">
                        <span class="pulse-field-label">Speed</span>
                        <div class="pulse-speed-row">
                            ${['chill', 'classic', 'turbo'].map(id => `<button type="button" class="pulse-speed-btn${hud.speed === id ? ' active' : ''}" data-speed="${id}">${id}</button>`).join('')}
                        </div>
                    </div>
                    <label class="pulse-toggle-row">
                        <span>Wrap walls</span>
                        <input type="checkbox" id="pulse-wrap-toggle" ${hud.wrap ? 'checked' : ''}>
                    </label>
                    <label class="pulse-toggle-row">
                        <span>Screen shake</span>
                        <input type="checkbox" id="pulse-shake-toggle" ${hud.shake ? 'checked' : ''}>
                    </label>
                    <div class="pulse-btn-row">
                        <button type="button" class="pulse-btn pulse-btn-primary" id="pulse-done-btn">Done</button>
                    </div>
                `;
                cardEl.querySelectorAll('[data-speed]').forEach(btn => {
                    btn.addEventListener('click', () => { game.setSpeed(btn.dataset.speed); renderSettings(); });
                });
                cardEl.querySelector('#pulse-wrap-toggle').addEventListener('change', (e) => game.setWrap(e.target.checked));
                cardEl.querySelector('#pulse-shake-toggle').addEventListener('change', (e) => game.setShake(e.target.checked));
                cardEl.querySelector('#pulse-done-btn').addEventListener('click', () => renderHud(game.snapshot()));
            }
        }

  /* ====================== RAVEN (ported) ====================== */
        function initRaven() {
            const rvVp = document.getElementById('rv-vp');
            const rvDeck = document.getElementById('rv-deck');
            const rvRail = document.getElementById('rv-rail');
            const rvFill = document.getElementById('rv-fill');
            const rvDot = document.getElementById('rv-dot');
            const rvDot2 = document.getElementById('rv-dot2');
            const rvCnum = document.getElementById('rv-cnum');
            const rvCtot = document.getElementById('rv-ctot');
            const rvPlabel = document.getElementById('rv-plabel');
            const rvExplore = document.getElementById('rv-explore');
            const rvPrev = document.getElementById('rv-prev');
            if (!rvVp || !rvDeck || !rvRail || !rvFill || !rvDot || !rvDot2 || !rvCnum || !rvCtot || !rvPlabel) return;

            const PRODUCTS = [
                { mk: 'lip', name: 'Velvet Rouge', tag: 'LIPS', sub: 'Bullet-matte pigment in a midnight case.', c1: '#ff6f9c', c2: '#c2184b', c3: '#7c0c30', bg1: '#45091f', bg2: '#95204c', glow: '#ff6f9c' },
                { mk: 'serum', name: 'Dew Drop Serum', tag: 'SKIN', sub: 'Golden drops for a lit-from-within glow.', c1: '#ffd48d', c2: '#ef9a3c', c3: '#ef9a3c', bg1: '#0e2a2c', bg2: '#1e6b5f', glow: '#ffd48d' },
                { mk: 'jar', name: 'Cloud Cream', tag: 'HYDRATE', sub: 'Whipped hydration, sealed in frosted glass.', c1: '#dfe9ff', c2: '#9db8e8', c3: '#9db8e8', bg1: '#17294b', bg2: '#4a74c4', glow: '#bcd2ff' },
                { mk: 'comp', name: 'Rosé Compact', tag: 'FACE', sub: 'Silk-touch powder with a rose-gold hinge.', c1: '#f7cdd9', c2: '#d98aa8', c3: '#d98aa8', bg1: '#3c0f2c', bg2: '#8e3a63', glow: '#f2a9c3' },
                { mk: 'masc', name: 'Noir Lash', tag: 'LASH', sub: 'Volume, curled and lacquered at midnight.', c1: '#f4e3ac', c2: '#c9a24b', c3: '#c9a24b', bg1: '#141419', bg2: '#3a3a46', glow: '#8b8b9a' },
                { mk: 'fnd', name: 'Silk Base', tag: 'BASE', sub: 'Second-skin coverage in a satin pump.', c1: '#f0cfa9', c2: '#d9a878', c3: '#d9a878', bg1: '#46281a', bg2: '#b5794a', glow: '#f0cfa9' },
                { mk: 'pal', name: 'Petal Palette', tag: 'CHEEK', sub: 'Three blushes, pressed like fresh petals.', c1: '#ff9fb6', c2: '#e0578a', c3: '#e0578a', bg1: '#54122e', bg2: '#c25173', glow: '#ff9fb6' },
                { mk: 'par', name: 'Amber Parfum', tag: 'SCENT', sub: 'Amber woods in a faceted flacon.', c1: '#ffdca0', c2: '#c98a3a', c3: '#c98a3a', bg1: '#3a2408', bg2: '#a5711f', glow: '#ffd07a' },
                { mk: 'mist', name: 'Rose Mist', tag: 'MIST', sub: 'A rose veil, one spritz at a time.', c1: '#ffb3cd', c2: '#e06a97', c3: '#e06a97', bg1: '#4a112e', bg2: '#b85580', glow: '#ffb3cd' },
                { mk: 'bar', name: 'Cocoa Bar', tag: 'BODY', sub: 'Cold-pressed cocoa for the softest skin.', c1: '#d9a878', c2: '#8a5a33', c3: '#8a5a33', bg1: '#2e1c0e', bg2: '#7c5433', glow: '#d9a878' },
                { mk: 'kohl', name: 'Gold Kohl', tag: 'LINER', sub: 'Gilded liner, drawn in a single stroke.', c1: '#f6e2a4', c2: '#c9a24b', c3: '#c9a24b', bg1: '#191408', bg2: '#6b5322', glow: '#ffe9a8' },
            ];
            const MK = {
                lip: '<i class="rv-l-bullet"></i><i class="rv-l-band"></i><i class="rv-l-case"></i><i class="rv-b rv-b-lip">RAVEN</i>',
                serum: '<i class="rv-s-cap"></i><i class="rv-s-body"></i><i class="rv-b rv-b-ser">RAVEN<span>DEW DROP · 30 ML</span></i>',
                jar: '<i class="rv-j-lid"></i><i class="rv-j-body"></i><i class="rv-b rv-b-jar">RAVEN</i>',
                comp: '<i class="rv-c-ring"></i><i class="rv-c-mirror"></i><i class="rv-b rv-b-comp">RAVEN</i>',
                masc: '<i class="rv-m-cap"></i><i class="rv-m-ring"></i><i class="rv-m-tube"></i><i class="rv-b rv-b-masc">RAVEN</i>',
                fnd: '<i class="rv-f-head"></i><i class="rv-f-neck"></i><i class="rv-f-body"></i><i class="rv-b rv-b-fnd">RAVEN<span>SILK BASE · 04</span></i>',
                pal: '<i class="rv-p-pan rv-p1"></i><i class="rv-p-pan rv-p2"></i><i class="rv-p-pan rv-p3"></i><i class="rv-p-case"></i><i class="rv-b rv-b-pal">RAVEN</i>',
                par: '<i class="rv-p-cap"></i><i class="rv-p-neck"></i><i class="rv-p-body"></i><i class="rv-b rv-b-par">RAVEN</i>',
                mist: '<i class="rv-mi-head"></i><i class="rv-mi-body"></i><i class="rv-b rv-b-mist">RAVEN<span>ROSE VEIL</span></i>',
                bar: '<i class="rv-b-band"></i><i class="rv-b-slab"></i><i class="rv-b rv-b-bar">RAVEN<span>PARIS</span></i>',
                kohl: '<i class="rv-k-stick"></i><i class="rv-b rv-b-kohl">RAVEN</i>',
            };
            const N = PRODUCTS.length;

            const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
            const eo = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
            const ei = t => { t = clamp(t, 0, 1); return t * t * t; };
            const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

            // ---- Build cards ----
            const cards = PRODUCTS.map((p, i) => {
                const el = document.createElement('article');
                el.className = 'rv-card';
                el.style.setProperty('--bg1', p.bg1);
                el.style.setProperty('--bg2', p.bg2);
                el.style.setProperty('--glow', p.glow);
                el.innerHTML =
                    `<div class="rv-cbg"></div><div class="rv-cglow"></div>` +
                    `<div class="rv-art"><div class="rv-mk rv-mk-${p.mk}" style="--c1:${p.c1};--c2:${p.c2};--c3:${p.c3}">${MK[p.mk]}<i class="rv-gsh"></i></div></div>` +
                    `<div class="rv-scrim"></div>` +
                    `<div class="rv-topline"><span class="rv-idx">${String(i + 1).padStart(2, '0')} / ${String(N).padStart(2, '0')}</span><span class="rv-tag">${p.tag}</span></div>` +
                    `<span class="rv-rmark">RAVEN</span>` +
                    `<div class="rv-meta"><span class="rv-prod">PRODUCT ${String(i + 1).padStart(2, '0')}</span><h3>${p.name}</h3><p>${p.sub}</p></div>`;
                rvDeck.appendChild(el);
                return el;
            });
            rvCtot.textContent = '/' + N;

            // ---- Self-contained layout (no page-scroll dependency at all) ----
            let vpH = 0, railH = 1;
            let deckC = 0, halfH = 200, peekY = -300, fallY = 620;

            function layout() {
                vpH = Math.max(320, rvVp.clientHeight);
                railH = rvRail.clientHeight || 1;

                deckC = vpH * 0.52;
                halfH = (cards[0] ? cards[0].offsetHeight : 400) / 2;

                const cos65 = Math.cos(65 * Math.PI / 180);
                peekY = -(halfH * (1 + cos65) + 36);
                fallY = (vpH - deckC) + halfH + 24;

                written = -1;
            }
            let target = 0, disp = 0, written = -1, lastUi = -1;
            layout();
            window.addEventListener('resize', layout);
            window.addEventListener('load', () => { layout(); render(); });
            setTimeout(() => { layout(); render(); }, 400);

            function pose(i) {
                const d = disp - i, c = cards[i];
                let y, z = 0, rx, s = 1, o = 1;

                if (d >= 0) {
                    const b = d;
                    if (b <= 1) {
                        const f = eo(b);
                        rx = -58 * f;
                        y = fallY * f;
                        z = 55 * Math.sin(Math.PI * f);
                        s = 1 - 0.05 * f;
                        o = 1 - clamp((b - 0.55) / 0.42, 0, 1);
                    } else {
                        const b2 = b - 1;
                        rx = -58 - 24 * Math.min(b2, 2);
                        y = fallY + 240 * b2;
                        o = 0;
                    }
                } else {
                    const a = -d;
                    if (a <= 1) {
                        const t = 1 - a, e = ei(t);
                        rx = 65 * (1 - e);
                        y = peekY * (1 - e);
                        z = -60 * (1 - e);
                        s = 0.94 + 0.06 * t;
                        o = 1;
                    } else {
                        const a2 = a - 1;
                        rx = 65 + 5 * a2;
                        y = peekY - 46 * a2;
                        z = -60 - 45 * a2;
                        s = 0.94 - 0.05 * a2;
                        o = clamp(1 - (a2 - 2) / 1.5, 0, 1);
                    }
                }

                c.style.transform = `translate3d(0,${y.toFixed(2)}px,${z.toFixed(2)}px) rotateX(${rx.toFixed(3)}deg) scale(${s.toFixed(4)})`;
                c.style.opacity = o.toFixed(3);
            }
            function render() { for (let i = 0; i < N; i++) pose(i); written = disp; }

            function setUI() {
                const frac = clamp(disp / (N - 1), 0, 1);
                rvFill.style.height = (frac * 100) + '%';
                const top = frac * railH;
                rvDot.style.top = top + 'px';
                rvDot2.style.top = Math.max(0, top - 64) + 'px';
                const idx = Math.round(disp);
                if (idx !== lastUi) {
                    lastUi = idx;
                    rvCnum.textContent = String(idx + 1).padStart(2, '0');
                    rvCnum.classList.remove('rv-tick'); void rvCnum.offsetWidth; rvCnum.classList.add('rv-tick');
                    rvPlabel.textContent = PRODUCTS[idx].name.toUpperCase();
                    rvPlabel.classList.remove('rv-swap'); void rvPlabel.offsetWidth; rvPlabel.classList.add('rv-swap');
                }
            }

            const LERP = reduced ? 1 : 0.16;
            function frame() {
                disp += (target - disp) * LERP;
                if (Math.abs(target - disp) < 0.0005) disp = target;
                if (disp !== written) render();
                setUI();
                requestAnimationFrame(frame);
            }
            render();
            requestAnimationFrame(frame);

            // ---- Input: wheel, drag, buttons, keyboard — all scoped to this widget only ----
            rvVp.addEventListener('wheel', (e) => {
                e.preventDefault();
                const dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? vpH : 1);
                target = clamp(target + dy * 0.0045, 0, N - 1);
            }, { passive: false });

            let hovering = false;
            rvVp.addEventListener('mouseenter', () => { hovering = true; });
            rvVp.addEventListener('mouseleave', () => { hovering = false; });
            rvVp.addEventListener('focus', () => { hovering = true; });
            rvVp.addEventListener('blur', () => { hovering = false; });
            window.addEventListener('keydown', (e) => {
                if (!hovering) return;
                const k = e.key; let h = true;
                if (k === 'ArrowDown' || k === 'ArrowRight' || k === 'PageDown' || k === ' ') target = clamp(Math.round(target) + 1, 0, N - 1);
                else if (k === 'ArrowUp' || k === 'ArrowLeft' || k === 'PageUp') target = clamp(Math.round(target) - 1, 0, N - 1);
                else if (k === 'Home') target = 0;
                else if (k === 'End') target = N - 1;
                else h = false;
                if (h) e.preventDefault();
            });

            let drag = null;
            rvVp.addEventListener('pointerdown', (e) => {
                if (e.target.closest('button')) return;
                drag = { y: e.clientY, x: e.clientX, target };
                rvVp.classList.add('rv-grabbing');
                try { rvVp.setPointerCapture(e.pointerId); } catch (err) {}
            });
            rvVp.addEventListener('pointermove', (e) => {
                if (!drag) return;
                const dy = drag.y - e.clientY;
                target = clamp(drag.target + dy / (vpH * 0.55), 0, N - 1);
            });
            function endDrag() { drag = null; rvVp.classList.remove('rv-grabbing'); }
            rvVp.addEventListener('pointerup', endDrag);
            rvVp.addEventListener('pointercancel', endDrag);

            if (rvExplore) rvExplore.addEventListener('click', () => { target = clamp(Math.round(target) + 1, 0, N - 1); });
            if (rvPrev) rvPrev.addEventListener('click', () => { target = clamp(Math.round(target) - 1, 0, N - 1); });

            let railDrag = false;
            function moveRail(e) {
                const r = rvRail.getBoundingClientRect();
                const frac = clamp((e.clientY - r.top) / Math.max(1, r.height), 0, 1);
                target = frac * (N - 1);
            }
            rvRail.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); railDrag = true; moveRail(e); });
            window.addEventListener('pointermove', (e) => { if (railDrag) moveRail(e); });
            window.addEventListener('pointerup', () => { railDrag = false; });
        }

  /* ====================== ORDERFLOW (new) ====================== */
  function initOrderflow() {
    var $ = function (id) { return document.getElementById(id); };
    var root = $('of-root'), cv = $('of-canvas'), ctx = cv.getContext('2d');
    var LEVELS = 10, PER_CANDLE = 10, MAXC = 60, START = 97420, CASH0 = 100000, FEE = 0.0004;
    var VOL = [0, 0.7, 1.4, 2.4, 3.8, 5.6];
    var fmt = function (n, d) { d = d === undefined ? 2 : d; return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); };
    var money = function (n) { return (n < 0 ? '-$' : '$') + fmt(Math.abs(n)); };
    var signed = function (n) { return (n >= 0 ? '+' : '-') + '$' + fmt(Math.abs(n)); };
    var S;

    function randn() { var u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
    function rndSize(i) { return (0.04 + Math.random() * 0.16) * (1 + i * 0.5); }
    function spread() { return 2 + S.vol * 1.2; }
    function gap() { return 3 + S.vol * 2.2; }
    function levels(side) {
      var half = spread() / 2, g = gap();
      return S.sizes[side].map(function (s, i) { return { p: side === 'ask' ? S.mid + half + i * g : S.mid - half - i * g, s: s }; });
    }

    function pushTick(move) {
      var p = S.mid;
      if (!S.cur) S.cur = { o: p, h: p, l: p, c: p, n: 0, v: 0 };
      var c = S.cur;
      c.h = Math.max(c.h, p); c.l = Math.min(c.l, p); c.c = p; c.v += 1 + Math.abs(move) * 0.8;
      if (++c.n >= PER_CANDLE) { S.candles.push(c); if (S.candles.length > MAXC) S.candles.shift(); S.cur = null; }
    }
    function stepPrice() {
      var v = VOL[S.vol], before = S.mid;
      S.anchor += (S.mid - S.anchor) * 0.02;
      if (Math.random() < 0.015) S.mid += randn() * v * 5;
      S.mid += randn() * v + (S.anchor - S.mid) * 0.01;
      pushTick(S.mid - before);
    }
    function evolveBook() {
      ['ask', 'bid'].forEach(function (side) {
        S.sizes[side] = S.sizes[side].map(function (s, i) { return s + (rndSize(i) - s) * 0.18; });
      });
    }

    function reset() {
      S = { mid: START, anchor: START, vol: S ? S.vol : 2, candles: [], cur: null, paused: false, cash: CASH0, qty: 0, entry: 0, size: S ? S.size : 0.25, sizes: { ask: [], bid: [] }, hover: -1, timer: S ? S.timer : null, log: [], first: START };
      for (var i = 0; i < LEVELS; i++) { S.sizes.ask.push(rndSize(i)); S.sizes.bid.push(rndSize(i)); }
      for (var t = 0; t < MAXC * PER_CANDLE; t++) { stepPrice(); }
      S.first = S.candles.length ? S.candles[0].o : START;
      $('of-log').innerHTML = '';
      setPauseIcon();
      ui(); draw();
    }

    function market(side, qty) {
      var key = side === 'buy' ? 'ask' : 'bid', lv = levels(key), rem = qty, cost = 0, last = lv[0].p, used = 0, i;
      for (i = 0; i < lv.length && rem > 1e-9; i++) {
        var take = Math.min(rem, lv[i].s);
        cost += take * lv[i].p; S.sizes[key][i] = lv[i].s - take; rem -= take; last = lv[i].p; used++;
      }
      if (rem > 1e-9) { var p2 = last + (side === 'buy' ? 1 : -1) * gap(); cost += rem * p2; last = p2; used++; }
      var avg = cost / qty, slip = (side === 'buy' ? avg - S.mid : S.mid - avg) / S.mid, fee = cost * FEE;
      var prev = S.qty, delta = side === 'buy' ? qty : -qty, next = prev + delta;
      S.cash += (side === 'buy' ? -cost : cost) - fee;
      if (prev === 0 || Math.sign(prev) === Math.sign(delta)) S.entry = (Math.abs(prev) * S.entry + qty * avg) / (Math.abs(prev) + qty);
      else if (Math.abs(next) < 1e-9) S.entry = 0;
      else if (Math.sign(next) !== Math.sign(prev)) S.entry = avg;
      S.qty = Math.abs(next) < 1e-9 ? 0 : next;
      S.mid += (side === 'buy' ? 1 : -1) * Math.abs(last - S.mid) * 0.5;
      logFill(side, qty, avg, slip, used, fee);
      ui(); draw();
    }
    function logFill(side, qty, avg, slip, used, fee) {
      var li = document.createElement('li');
      li.innerHTML = '<b class="' + (side === 'buy' ? 'up' : 'dn') + '">' + side.toUpperCase() + '</b> ' + fmt(qty, 2) + ' BTC @ ' + fmt(avg) +
        ' <span class="dim">· slippage ' + (slip * 100).toFixed(3) + '% · ' + used + ' level' + (used === 1 ? '' : 's') + ' · fee ' + money(fee) + '</span>';
      var ul = $('of-log'); ul.insertBefore(li, ul.firstChild);
      while (ul.children.length > 4) ul.removeChild(ul.lastChild);
    }

    /* ---- DOM: order book ---- */
    var bookEl = $('of-book'), rowsA = [], rowsB = [];
    bookEl.innerHTML = '';
    function mkRow(cls) { var r = document.createElement('div'); r.className = 'of-row ' + cls; r.innerHTML = '<i></i><span class="p"></span><span class="s"></span>'; return r; }
    for (var a = 0; a < LEVELS; a++) { var ra = mkRow('ask'); rowsA.push(ra); }
    var midRow = document.createElement('div'); midRow.className = 'of-mid';
    for (var b = 0; b < LEVELS; b++) { rowsB.push(mkRow('bid')); }
    for (var k = LEVELS - 1; k >= 0; k--) bookEl.appendChild(rowsA[k]);
    bookEl.appendChild(midRow);
    rowsB.forEach(function (r) { bookEl.appendChild(r); });

    function ui() {
      var eq = S.cash + S.qty * S.mid, chg = (S.mid - S.first) / S.first * 100;
      $('of-price').textContent = fmt(S.mid);
      var ce = $('of-chg'); ce.textContent = (chg >= 0 ? '+' : '') + chg.toFixed(3) + '%'; ce.className = 'of-chg ' + (chg >= 0 ? 'up' : 'dn');
      $('of-eq').textContent = money(eq);
      var pn = $('of-pnl');
      if (S.qty === 0) { $('of-pos').textContent = 'Flat'; pn.textContent = 'No open position'; pn.className = 'dim'; }
      else {
        var u = S.qty * (S.mid - S.entry);
        $('of-pos').textContent = (S.qty > 0 ? 'Long ' : 'Short ') + fmt(Math.abs(S.qty), 2) + ' BTC';
        pn.textContent = 'Entry ' + fmt(S.entry) + ' · ' + signed(u); pn.className = u >= 0 ? 'up' : 'dn';
      }
      var asks = levels('ask'), bids = levels('bid'), mx = 0;
      asks.concat(bids).forEach(function (l) { mx = Math.max(mx, l.s); });
      asks.forEach(function (l, i) { var r = rowsA[i]; r.children[1].textContent = fmt(l.p); r.children[2].textContent = fmt(l.s, 3); r.children[0].style.width = (l.s / mx * 100) + '%'; });
      bids.forEach(function (l, i) { var r = rowsB[i]; r.children[1].textContent = fmt(l.p); r.children[2].textContent = fmt(l.s, 3); r.children[0].style.width = (l.s / mx * 100) + '%'; });
      midRow.textContent = 'Spread ' + fmt(spread()) + ' · tick ' + fmt(gap(), 1);
    }

    /* ---- Canvas ---- */
    function draw() {
      var css = getComputedStyle(root), col = function (n) { return css.getPropertyValue(n).trim() || '#888'; };
      var W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      var good = col('--good'), bad = col('--bad'), line = col('--line-2'), muted = col('--muted'), accent = col('--accent'), mono = css.getPropertyValue('--font-mono') || 'monospace';
      var cs = S.cur ? S.candles.concat([S.cur]) : S.candles;
      var padR = 64, padT = 14, volH = 46, padB = 6, cw = W - padR, ch = H - padT - volH - padB - 10;
      var lo = Infinity, hi = -Infinity, maxV = 0;
      cs.forEach(function (c) { lo = Math.min(lo, c.l); hi = Math.max(hi, c.h); maxV = Math.max(maxV, c.v); });
      if (S.qty) { lo = Math.min(lo, S.entry); hi = Math.max(hi, S.entry); }
      var pad = (hi - lo) * 0.14 || 1; lo -= pad; hi += pad;
      var y = function (p) { return padT + (hi - p) / (hi - lo) * ch; };
      var step = cw / MAXC, bw = Math.max(2, step * 0.62);
      ctx.font = '10.5px ' + mono; ctx.textBaseline = 'middle'; ctx.lineWidth = 1;
      for (var g = 0; g <= 4; g++) {
        var gp = lo + (hi - lo) * g / 4, gy = Math.round(y(gp)) + 0.5;
        ctx.strokeStyle = line; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(cw, gy); ctx.stroke(); ctx.globalAlpha = 1;
        ctx.fillStyle = muted; ctx.textAlign = 'left'; ctx.fillText(fmt(gp, 1), cw + 8, gy);
      }
      cs.forEach(function (c, i) {
        var x = Math.round(i * step + step / 2) + 0.5, up = c.c >= c.o, colr = up ? good : bad;
        ctx.strokeStyle = colr; ctx.fillStyle = colr;
        ctx.beginPath(); ctx.moveTo(x, y(c.h)); ctx.lineTo(x, y(c.l)); ctx.stroke();
        var top = y(Math.max(c.o, c.c)), hgt = Math.max(1.5, Math.abs(y(c.o) - y(c.c)));
        ctx.fillRect(x - bw / 2, top, bw, hgt);
        ctx.globalAlpha = 0.35; var vh = maxV ? c.v / maxV * (volH - 6) : 0; ctx.fillRect(x - bw / 2, H - padB - vh, bw, vh); ctx.globalAlpha = 1;
      });
      if (S.qty) {
        var ey = Math.round(y(S.entry)) + 0.5;
        ctx.setLineDash([5, 4]); ctx.strokeStyle = accent; ctx.beginPath(); ctx.moveTo(0, ey); ctx.lineTo(cw, ey); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = accent; ctx.textAlign = 'right'; ctx.fillText('ENTRY', cw - 6, ey - 8);
      }
      var ly = Math.round(y(S.mid)) + 0.5, up2 = S.mid >= S.first;
      ctx.setLineDash([2, 3]); ctx.strokeStyle = up2 ? good : bad; ctx.beginPath(); ctx.moveTo(0, ly); ctx.lineTo(cw, ly); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = up2 ? good : bad; ctx.fillRect(cw + 2, ly - 9, padR - 4, 18);
      ctx.fillStyle = '#04120b'; ctx.textAlign = 'center'; ctx.fillText(fmt(S.mid, 1), cw + padR / 2, ly);
      var tip = $('of-tip');
      if (S.hover >= 0 && cs[S.hover]) {
        var h = cs[S.hover], hx = Math.round(S.hover * step + step / 2) + 0.5;
        ctx.strokeStyle = muted; ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.moveTo(hx, padT); ctx.lineTo(hx, H - padB); ctx.stroke(); ctx.globalAlpha = 1;
        tip.textContent = 'O ' + fmt(h.o, 1) + '  H ' + fmt(h.h, 1) + '  L ' + fmt(h.l, 1) + '  C ' + fmt(h.c, 1);
      } else { tip.textContent = 'Candles: 3s · hover for OHLC'; }
    }

    /* ---- Controls ---- */
    function setPauseIcon() { $('of-pause').innerHTML = S.paused ? ICON.play : ICON.pause; $('of-pause').setAttribute('aria-label', S.paused ? 'Resume simulation' : 'Pause simulation'); }
    function tick() { if (S.paused) return; stepPrice(); evolveBook(); ui(); draw(); }
    $('of-buy').addEventListener('click', function () { market('buy', S.size); });
    $('of-sell').addEventListener('click', function () { market('sell', S.size); });
    $('of-close').addEventListener('click', function () { if (S.qty) market(S.qty > 0 ? 'sell' : 'buy', Math.abs(S.qty)); });
    $('of-pause').addEventListener('click', function () { S.paused = !S.paused; setPauseIcon(); });
    $('of-reset').addEventListener('click', reset);
    $('of-vol').addEventListener('input', function (e) { S.vol = +e.target.value; $('of-volv').textContent = ['', 'Calm', 'Normal', 'Active', 'Wild', 'Chaos'][S.vol]; ui(); });
    Array.prototype.forEach.call(root.querySelectorAll('[data-size]'), function (btn) {
      btn.addEventListener('click', function () {
        S.size = parseFloat(btn.getAttribute('data-size'));
        Array.prototype.forEach.call(root.querySelectorAll('[data-size]'), function (x) { x.classList.toggle('is-on', x === btn); x.setAttribute('aria-pressed', String(x === btn)); });
      });
    });
    root.addEventListener('keydown', function (e) {
      if (e.target.tagName === 'INPUT' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'b' || e.key === 'B') { market('buy', S.size); e.preventDefault(); }
      else if (e.key === 's' || e.key === 'S') { market('sell', S.size); e.preventDefault(); }
    });
    cv.addEventListener('pointermove', function (e) {
      var r = cv.getBoundingClientRect(), n = S.cur ? S.candles.length + 1 : S.candles.length, step = (r.width - 64) / MAXC;
      var i = Math.floor((e.clientX - r.left) / step); S.hover = i >= 0 && i < n ? i : -1; draw();
    });
    cv.addEventListener('pointerleave', function () { S.hover = -1; draw(); });
    if (window.ResizeObserver) new ResizeObserver(function () { draw(); }).observe(cv);

    reset();
    return {
      start: function () { if (!S.timer) S.timer = setInterval(tick, 300); draw(); },
      stop: function () { clearInterval(S.timer); S.timer = null; }
    };
  }

  /* ====================== Open-in-place controller ====================== */
  var list = document.getElementById('xlist');
  if (!list) return;
  var inits = { orderflow: initOrderflow, pulse: initPulse, raven: initRaven };
  var apis = {};
  var items = Array.prototype.slice.call(list.querySelectorAll('.xitem'));
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function closeItem(it) {
    var btn = it.querySelector('.xbtn'), panel = it.querySelector('.xpanel'), key = it.getAttribute('data-x');
    btn.setAttribute('aria-expanded', 'false'); panel.hidden = true; it.classList.remove('is-open');
    if (key === 'orderflow' && apis.orderflow) apis.orderflow.stop();
    if (key === 'pulse') { var pb = document.getElementById('pulse-pause'); if (pb && !pb.hidden) pb.click(); }
  }
  function openItem(it) {
    items.forEach(function (o) { if (o !== it && o.classList.contains('is-open')) closeItem(o); });
    var btn = it.querySelector('.xbtn'), panel = it.querySelector('.xpanel'), key = it.getAttribute('data-x');
    panel.hidden = false; it.classList.add('is-open'); btn.setAttribute('aria-expanded', 'true');
    if (!apis[key]) { try { apis[key] = inits[key]() || {}; } catch (err) { if (window.console) console.error(err); apis[key] = {}; } }
    window.dispatchEvent(new Event('resize'));
    if (key === 'orderflow' && apis.orderflow.start) apis.orderflow.start();
    setTimeout(function () { it.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' }); }, 60);
  }
  items.forEach(function (it) {
    it.querySelector('.xbtn').addEventListener('click', function () {
      if (it.classList.contains('is-open')) closeItem(it); else openItem(it);
    });
  });
})();
