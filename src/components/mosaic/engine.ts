import { createKoi, drawKoi, hitKoi, stepKoi, type Env, type Koi, type KoiSpec, type Pellet } from './koi';
import { C, GlyphAtlas, KOI_GLYPHS, LEDGER_GLYPHS, hash2, hex, mix, rgb, water, type Rgb } from './palette';

/**
 * MosaicPond
 * ──────────
 * Everything is a tile. Each frame:
 *  1. koi are steered (koi.ts) and drawn into a tiny mask canvas, one pixel per tile;
 *  2. a wave-equation heightfield runs on the same tile grid;
 *  3. every tile is painted as a flat square with 1px grout — water shade from the ripple,
 *     koi colour quantised to the mosaic palette, ASCII glyphs on top.
 * Left of `split` (above it, with `axis: 'y'`) the pond renders as a ledger: dark ink tiles where
 * koi swim as digits.
 * `melt` drips columns downward so the pond can pour into the next section.
 */

export interface MosaicOptions {
  koi: KoiSpec[];
  tile?: number;
  night?: boolean;
  /** 0..1 — fraction of the width (or height, see `axis`) shown in "ledger" (before) mode. */
  split?: number;
  /** Which way the seam runs: `x` (default) splits left from right, `y` splits top from bottom. */
  axis?: 'x' | 'y';
  /** 0..1 — columns drip down and away. */
  melt?: number;
  heartbeat?: { x: number; y: number; every: number } | null;
  calm?: boolean;
}

export interface MosaicEvents {
  onHover?: (k: Koi | null) => void;
  onCatch?: (k: Koi) => void;
  onFeed?: () => void;
  onFrame?: (hovered: Koi | null) => void;
}

type Kind = 'orange' | 'cream' | 'red' | 'charcoal' | 'gold' | 'eye';
const LEVELS = 5;

export class MosaicPond {
  private ctx: CanvasRenderingContext2D;
  private mask = document.createElement('canvas');
  private mctx: CanvasRenderingContext2D;
  private hmask = document.createElement('canvas');
  private hctx: CanvasRenderingContext2D;
  private atlas!: GlyphAtlas;

  private T = 20;
  private cols = 1;
  private rows = 1;
  private w = 1;
  private h = 1;
  private dpr = 1;
  private cur = new Float32Array(0);
  private prev = new Float32Array(0);
  private waterFill: string[][] = [];
  private colSpeed = new Float32Array(0);
  private running = false;
  private raf = 0;
  private last = 0;
  private t = 0;
  private simAcc = 0;
  private nextDrop = 1.5;
  private nextBeat = 0.4;

  koi: Koi[] = [];
  pellets: Pellet[] = [];
  hovered: Koi | null = null;
  private pointer = {
    x: -999,
    y: -999,
    active: false,
    speed: 0,
    lastT: 0,
    lastX: 0,
    lastY: 0,
    /** Sim time of the last real movement, and whether the koi have noticed it resting since. */
    movedAt: 0,
    noticed: false,
  };

  constructor(
    private canvas: HTMLCanvasElement,
    private opts: MosaicOptions,
    private events: MosaicEvents = {},
  ) {
    this.ctx = canvas.getContext('2d', { alpha: true })!;
    this.mctx = this.mask.getContext('2d', { willReadFrequently: true })!;
    this.hctx = this.hmask.getContext('2d', { willReadFrequently: true })!;
    this.resize();
    this.setKoi(opts.koi);
  }

  // ── setup ────────────────────────────────────────────────────
  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width));
    const h = Math.max(1, Math.round(r.height));
    const sx = this.w > 1 ? w / this.w : 1;
    const sy = this.h > 1 ? h / this.h : 1;
    this.w = w;
    this.h = h;
    this.T = this.opts.tile ?? (w < 700 ? 16 : 20);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.cols = Math.ceil(w / this.T);
    this.rows = Math.ceil(h / this.T);
    for (const m of [this.mask, this.hmask]) {
      m.width = this.cols;
      m.height = this.rows;
    }
    this.cur = new Float32Array(this.cols * this.rows);
    this.prev = new Float32Array(this.cols * this.rows);
    this.colSpeed = Float32Array.from({ length: this.cols }, (_, c) => 0.55 + hash2(c, 7.3) * 0.9);
    this.atlas = new GlyphAtlas(this.T, this.dpr);
    this.buildWater();
    for (const k of this.koi) {
      k.x *= sx;
      k.y *= sy;
      for (const p of k.spine) {
        p.x *= sx;
        p.y *= sy;
      }
    }
  }

  private buildWater(): void {
    const night = !!this.opts.night;
    const light: Rgb = night ? hex('#2b6d73') : hex('#c9efe5');
    const dark: Rgb = night ? hex('#03100f') : hex('#0f5a68');
    this.waterFill = Array.from({ length: LEVELS }, () => new Array<string>(this.cols * this.rows));
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const i = r * this.cols + c;
        const t = Math.min(1, Math.max(0, (c / this.cols + (r / this.rows) * 0.62) / 1.62));
        // Gentle per-tile variation — hand-laid, not printed.
        const base = mix(water(t, night), hash2(c, r) > 0.5 ? light : dark, hash2(r, c) * 0.06);
        this.waterFill[0]![i] = rgb(mix(base, dark, 0.32));
        this.waterFill[1]![i] = rgb(mix(base, dark, 0.14));
        this.waterFill[2]![i] = rgb(base);
        this.waterFill[3]![i] = rgb(mix(base, light, 0.35));
        this.waterFill[4]![i] = rgb(mix(base, light, 0.7));
      }
    }
  }

  setKoi(specs: KoiSpec[]): void {
    const old = new Map(this.koi.map((k) => [k.id, k]));
    this.koi = specs.map((s, i) => {
      const k = old.get(s.id);
      return k ? Object.assign(k, s) : createKoi(s, this.w, this.h, i);
    });
  }

  set(o: Partial<MosaicOptions>): void {
    const nightChanged = o.night !== undefined && o.night !== this.opts.night;
    Object.assign(this.opts, o);
    if (nightChanged) this.buildWater();
    if (!this.running) this.draw();
  }

  // ── interaction ──────────────────────────────────────────────
  drop(x: number, y: number, radius = 1.6, strength = 1): void {
    const gx = x / this.T;
    const gy = y / this.T;
    const r = Math.max(1, radius);
    for (let yy = Math.max(1, Math.floor(gy - r)); yy <= Math.min(this.rows - 2, Math.ceil(gy + r)); yy++) {
      for (let xx = Math.max(1, Math.floor(gx - r)); xx <= Math.min(this.cols - 2, Math.ceil(gx + r)); xx++) {
        const d = Math.hypot(xx - gx, yy - gy) / r;
        if (d < 1) this.prev[yy * this.cols + xx]! -= (Math.cos(d * Math.PI) * 0.5 + 0.5) * strength;
      }
    }
  }

  pointerMove(x: number, y: number, now: number): void {
    const p = this.pointer;
    const dt = Math.max(1, now - p.lastT) / 1000;
    const dist = Math.hypot(x - p.lastX, y - p.lastY);
    p.speed = p.active ? p.speed * 0.6 + (dist / dt) * 0.4 : 0;
    if (p.lastT && dist > this.T * 0.8) this.drop(x, y, 1.2, Math.min(0.5, dist / 120));
    if (!p.active || dist > 2) {
      p.movedAt = this.t;
      p.noticed = false;
    }
    Object.assign(p, { x, y, active: true, lastT: now, lastX: x, lastY: y });
    const hit = this.find(x, y);
    if (!hit && this.hovered && hitKoi(this.hovered, x, y) < 36) return;
    this.setHover(hit);
  }

  pointerLeave(): void {
    this.pointer.active = false;
    this.pointer.lastT = 0;
    this.setHover(null);
  }

  click(x: number, y: number): void {
    const hit = this.find(x, y);
    if (hit) return this.catchKoi(hit.id);
    this.drop(x, y, 2.4, 2.6);
    this.pellets.push({ x, y, age: 0, eaten: false });
    if (this.pellets.length > 10) this.pellets.shift();
    this.events.onFeed?.();
  }

  focusKoi(id: string | null): void {
    this.setHover(id ? (this.koi.find((k) => k.id === id) ?? null) : null);
  }

  catchKoi(id: string): void {
    const k = this.koi.find((f) => f.id === id);
    if (!k) return;
    this.drop(k.x, k.y, 3.2, 3.4);
    k.glow = 1;
    k.burst = 0.4;
    this.events.onCatch?.(k);
  }

  private find(x: number, y: number): Koi | null {
    let best: Koi | null = null;
    let bd = 12;
    for (const k of this.koi) {
      const d = hitKoi(k, x, y);
      if (d < bd) {
        bd = d;
        best = k;
      }
    }
    return best;
  }

  private setHover(k: Koi | null): void {
    if (k === this.hovered) return;
    if (this.hovered) this.hovered.hovered = false;
    this.hovered = k;
    if (k) {
      k.hovered = true;
      this.drop(k.x, k.y, 1.6, 0.9);
    }
    this.events.onHover?.(k);
  }

  // ── loop ─────────────────────────────────────────────────────
  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.step(dt);
      this.draw();
      this.events.onFrame?.(this.hovered);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private simulate(): void {
    const { cols, rows } = this;
    const cur = this.cur;
    const prev = this.prev;
    for (let y = 1; y < rows - 1; y++) {
      let i = y * cols + 1;
      for (let x = 1; x < cols - 1; x++, i++) {
        prev[i] = ((cur[i - 1]! + cur[i + 1]! + cur[i - cols]! + cur[i + cols]!) * 0.5 - prev[i]!) * 0.965;
      }
    }
    this.cur = prev;
    this.prev = cur;
  }

  private step(dt: number): void {
    this.t += dt;
    const calm = !!this.opts.calm;
    if (!calm) {
      this.nextDrop -= dt;
      if (this.nextDrop <= 0) {
        this.drop(Math.random() * this.w, Math.random() * this.h, 1.8, 1.4);
        this.nextDrop = 2 + Math.random() * 3;
      }
    }
    const hb = this.opts.heartbeat;
    if (hb) {
      this.nextBeat -= dt;
      if (this.nextBeat <= 0) {
        this.drop(hb.x * this.w, hb.y * this.h, 2.2, 2.2);
        this.nextBeat = hb.every;
      }
    }
    const p = this.pointer;
    const rest = p.active ? this.t - p.movedAt : 0;
    // The moment a resting cursor is noticed, a faint ring spreads from under it.
    if (p.active && !p.noticed && rest > 0.6) {
      p.noticed = true;
      this.drop(p.x, p.y, 1.2, 0.5);
    }
    const env: Env = {
      w: this.w,
      h: this.h,
      t: this.t,
      pointer: { x: p.x, y: p.y, active: p.active, speed: p.speed, rest },
      pellets: this.pellets,
      calm,
    };
    for (const k of this.koi) {
      const ate = stepKoi(k, this.koi, env, dt);
      if (ate) this.drop(ate.x, ate.y, 1.6, 1.4);
    }
    this.pointer.speed *= 0.9;
    for (const p of this.pellets) p.age += dt;
    this.pellets = this.pellets.filter((p) => !p.eaten && p.age < 14);

    // Waves move one tile per sim step — ~24 steps/s reads as water at this scale.
    this.simAcc += dt;
    while (this.simAcc > 1 / 24) {
      this.simAcc -= 1 / 24;
      this.simulate();
    }
  }

  private classify(r: number, g: number, b: number): Kind {
    if (r < 70 && g < 80) return 'eye';
    if (r < 110 && g < 110 && b < 140) return 'charcoal';
    if (r > 210 && g > 195 && b > 170) return 'cream';
    if (r > 220 && g > 150 && b < 110) return 'gold';
    if (g < 85) return 'red';
    return 'orange';
  }

  draw(): void {
    const { ctx, T, cols, rows, w, h } = this;
    const mc = this.mctx;
    // 1 · koi mask, one pixel per tile
    mc.setTransform(1, 0, 0, 1, 0, 0);
    mc.clearRect(0, 0, cols, rows);
    mc.setTransform(1 / T, 0, 0, 1 / T, 0, 0);
    for (const k of this.koi) if (k !== this.hovered) drawKoi(mc, k, 1);
    const m = mc.getImageData(0, 0, cols, rows).data;
    let hm: Uint8ClampedArray | null = null;
    if (this.hovered) {
      const hc = this.hctx;
      hc.setTransform(1, 0, 0, 1, 0, 0);
      hc.clearRect(0, 0, cols, rows);
      hc.setTransform(1 / T, 0, 0, 1 / T, 0, 0);
      drawKoi(hc, this.hovered, 1);
      hm = hc.getImageData(0, 0, cols, rows).data;
    }

    const vertical = this.opts.axis === 'y';
    const split = (this.opts.split ?? 0) * (vertical ? h : w);
    const melt = this.opts.melt ?? 0;
    const meltK = melt > 0 ? Math.pow(melt, 1.5) : 0;
    const night = !!this.opts.night;
    const tick = Math.floor(this.t * 3);

    ctx.clearRect(0, 0, w, h);
    const g = 1; // grout
    const s = T - g;

    // pellet tiles
    const pelletAt = new Set<number>();
    for (const p of this.pellets) pelletAt.add(Math.floor(p.y / T) * cols + Math.floor(p.x / T));

    const lift: { x: number; y: number; fill: string; glyph?: HTMLCanvasElement }[] = [];

    for (let c = 0; c < cols; c++) {
      const drip = meltK * (this.colSpeed[c]! * h * 1.1);
      const stretch = 1 + meltK * 0.45 * this.colSpeed[c]!;
      for (let r = 0; r < rows; r++) {
        const i = r * cols + c;
        const x = c * T;
        const y = r * T * stretch + drip;
        if (y > h) break;
        const a = m[i * 4 + 3]!;
        const ht = this.cur[i]!;
        // Rows are tested where they sit before the melt drips them, so the seam stays put.
        const before = vertical ? r * T + T / 2 < split : x + T / 2 < split;

        if (before) {
          // Ledger: the same pond, seen as numbers on a statement.
          const lv = Math.abs(ht) > 0.3 ? 1 : 0;
          ctx.fillStyle = night ? (lv ? '#0f2b2d' : '#071a1b') : lv ? '#123f3e' : C.ink;
          ctx.fillRect(x, y, s, s);
          const digit = LEDGER_GLYPHS[Math.floor(hash2(c, r + (a > 90 ? tick : 0)) * 10)]!;
          if (a > 90) ctx.drawImage(this.atlas.get(digit, '#f5f1e6'), x, y, T, T);
          else if (lv) ctx.drawImage(this.atlas.get(digit, 'rgba(144,213,202,.55)'), x, y, T, T);
          else if (hash2(r, c) > 0.86)
            ctx.drawImage(this.atlas.get(digit, 'rgba(144,213,202,.16)'), x, y, T, T);
          continue;
        }

        if (hm && hm[i * 4 + 3]! > 100) {
          const k = this.classify(hm[i * 4]!, hm[i * 4 + 1]!, hm[i * 4 + 2]!);
          const v = Math.floor(hash2(c, r) * 3);
          lift.push({ x, y, fill: tone(k, v), glyph: glyphFor(this.atlas, k, c, r) });
        }

        // shadow of the koi one tile down-right
        const sh = c > 0 && r > 0 ? m[((r - 1) * cols + c - 1) * 4 + 3]! : 0;
        let level = ht > 0.45 ? 4 : ht > 0.16 ? 3 : ht < -0.45 ? 0 : ht < -0.16 ? 1 : 2;
        if (sh > 110 && a <= 110) level = Math.max(0, level - 2);

        if (pelletAt.has(i)) {
          ctx.fillStyle = C.gold[tick % 3]!;
          ctx.fillRect(x, y, s, s);
          ctx.drawImage(this.atlas.get('$', 'rgba(164,70,26,.8)'), x, y, T, T);
        } else if (a > 110) {
          const k = this.classify(m[i * 4]!, m[i * 4 + 1]!, m[i * 4 + 2]!);
          ctx.fillStyle = tone(k, Math.floor(hash2(c, r) * 3));
          ctx.fillRect(x, y, s, s);
          const gl = glyphFor(this.atlas, k, c, r);
          if (gl) ctx.drawImage(gl, x, y, T, T);
        } else {
          ctx.fillStyle = this.waterFill[level]![i]!;
          ctx.fillRect(x, y, s, s);
          if (level === 4 && hash2(c, r) > 0.5)
            ctx.drawImage(this.atlas.get(':', 'rgba(242,255,251,.55)'), x, y, T, T);
        }
      }
    }

    // Hovered fish lifts off the mosaic: shadow tiles, then tiles nudged up-left.
    if (lift.length) {
      ctx.fillStyle = 'rgba(11,50,48,.28)';
      for (const t of lift) ctx.fillRect(t.x + 3, t.y + 4, s, s);
      for (const t of lift) {
        ctx.fillStyle = t.fill;
        ctx.fillRect(t.x - 2, t.y - 3, s, s);
        if (t.glyph) ctx.drawImage(t.glyph, t.x - 2, t.y - 3, T, T);
      }
    }

    // The seam between before and after.
    if (split > 0 && split < (vertical ? h : w)) {
      ctx.fillStyle = night ? '#90d5ca' : '#f5f1e6';
      if (vertical) ctx.fillRect(0, Math.round(split / T) * T - 1, w, 2);
      else ctx.fillRect(Math.round(split / T) * T - 1, 0, 2, h);
    }
  }
}

function tone(k: Kind, v: number): string {
  switch (k) {
    case 'orange':
      return C.orange[v]!;
    case 'cream':
      return C.cream[v]!;
    case 'red':
      return C.red[v]!;
    case 'charcoal':
      return C.charcoal[v]!;
    case 'gold':
      return C.gold[v]!;
    case 'eye':
      return C.eye;
  }
}

function glyphFor(atlas: GlyphAtlas, k: Kind, c: number, r: number): HTMLCanvasElement | undefined {
  if (k === 'eye') return undefined;
  const ch = KOI_GLYPHS[Math.floor(hash2(c * 3.1, r * 1.7) * KOI_GLYPHS.length)]!;
  const color =
    k === 'cream'
      ? 'rgba(160,172,166,.85)'
      : k === 'charcoal'
        ? 'rgba(245,241,230,.45)'
        : 'rgba(255,241,220,.6)';
  return atlas.get(ch, color);
}
