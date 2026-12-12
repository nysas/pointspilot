/**
 * Koi: a little steering-behaviour fish with a verlet-ish spine.
 * Positions are in CSS pixels of the pond element.
 */

export type KoiVariety = 'hi' | 'kohaku' | 'ogon' | 'tancho' | 'showa';

export interface KoiSpec {
  id: string;
  variety: KoiVariety;
  /** Body length in CSS px. */
  length: number;
}

export interface Koi extends KoiSpec {
  x: number;
  y: number;
  angle: number;
  speed: number;
  baseSpeed: number;
  turn: number;
  phase: number;
  spine: { x: number; y: number }[];
  /** 0 = deep and blurry, 1 = at the surface, crisp. */
  surface: number;
  hovered: boolean;
  /** Seconds of "startle" burst remaining. */
  burst: number;
  wanderSeed: number;
  /** Little celebratory glow after being caught. */
  glow: number;
}

export interface Pellet {
  x: number;
  y: number;
  age: number;
  eaten: boolean;
}

const SEGMENTS = 14;
const TAU = Math.PI * 2;

export function createKoi(spec: KoiSpec, w: number, h: number, i: number): Koi {
  const x = w * (0.15 + Math.random() * 0.7);
  const y = h * (0.15 + Math.random() * 0.7);
  const angle = Math.random() * TAU;
  const seg = spec.length / SEGMENTS;
  return {
    ...spec,
    x,
    y,
    angle,
    speed: 0,
    baseSpeed: 26 + Math.random() * 18,
    turn: 0,
    phase: Math.random() * TAU,
    spine: Array.from({ length: SEGMENTS }, (_, s) => ({
      x: x - Math.cos(angle) * seg * s,
      y: y - Math.sin(angle) * seg * s,
    })),
    surface: 0,
    hovered: false,
    burst: 0,
    wanderSeed: i * 17.31 + Math.random() * 100,
    glow: 0,
  };
}

const angleDiff = (a: number, b: number): number => {
  let d = b - a;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
};

export interface Env {
  w: number;
  h: number;
  t: number;
  /** `rest`: seconds the pointer has been still (optional; omitted means "not resting"). */
  pointer: { x: number; y: number; active: boolean; speed: number; rest?: number };
  pellets: Pellet[];
  calm: boolean;
}

/** Advance one koi; returns a pellet it just ate, if any. */
export function stepKoi(k: Koi, others: Koi[], env: Env, dt: number): Pellet | null {
  const { w, h, t, pointer } = env;
  let desired = k.angle;
  let targetSpeed = k.baseSpeed * (env.calm ? 0.45 : 1);
  let eaten: Pellet | null = null;

  // Wander: smooth pseudo-noise steering.
  const s = k.wanderSeed;
  desired += Math.sin(t * 0.31 + s) * 0.9 + Math.sin(t * 0.13 + s * 2.1) * 0.6;

  // Food: nearest uneaten pellet within reach wins over wandering.
  let food: Pellet | null = null;
  let best = 420 * 420;
  for (const p of env.pellets) {
    if (p.eaten) continue;
    const d = (p.x - k.x) ** 2 + (p.y - k.y) ** 2;
    if (d < best) {
      best = d;
      food = p;
    }
  }
  if (food) {
    desired = Math.atan2(food.y - k.y, food.x - k.x);
    targetSpeed = k.baseSpeed * 2.6;
    if (best < 16 * 16) {
      food.eaten = true;
      eaten = food;
      k.glow = 1;
    }
  }

  // Pointer: hovered fish turns to face you; a fast swipe nearby startles everyone.
  if (pointer.active) {
    const dx = pointer.x - k.x;
    const dy = pointer.y - k.y;
    const d = Math.hypot(dx, dy);
    if (k.hovered) {
      desired = Math.atan2(dy, dx);
      targetSpeed = d > 40 ? 14 : 4;
    } else if (pointer.speed > 1400 && d < 150) {
      k.burst = 0.9;
      k.angle = Math.atan2(-dy, -dx) + (Math.random() - 0.5) * 0.6;
    } else if (!food && (pointer.rest ?? 0) > 0.6 && (pointer.rest ?? 0) < 2.6 && d < 340 && d > 50) {
      // A cursor that comes to rest gets noticed: nearby koi turn to look, slow down, then lose interest.
      desired = k.angle + angleDiff(k.angle, Math.atan2(dy, dx)) * 0.9;
      targetSpeed = k.baseSpeed * 0.45;
    } else if (!food && d < 260 && d > 90) {
      // Curious: drift toward a still cursor.
      desired = desired * 0.6 + Math.atan2(dy, dx) * 0.4;
    }
  }

  // Separation from other koi.
  for (const o of others) {
    if (o === k) continue;
    const dx = k.x - o.x;
    const dy = k.y - o.y;
    const d = Math.hypot(dx, dy);
    const min = (k.length + o.length) * 0.42;
    if (d < min && d > 0.01) {
      desired += angleDiff(desired, Math.atan2(dy, dx)) * 0.35 * (1 - d / min);
    }
  }

  // Soft walls: turn back toward the pond centre near edges.
  const m = Math.min(w, h) * 0.12;
  if (k.x < m || k.x > w - m || k.y < m || k.y > h - m) {
    const toCentre = Math.atan2(h / 2 - k.y, w / 2 - k.x);
    desired = k.angle + angleDiff(k.angle, toCentre) * 0.9;
  }

  if (k.burst > 0) {
    k.burst -= dt;
    targetSpeed = k.baseSpeed * 5;
  }

  // Turn with a max rate so motion stays fluid.
  const maxTurn = (k.hovered ? 2.4 : 1.6) * dt * (k.burst > 0 ? 2 : 1);
  const diff = angleDiff(k.angle, desired);
  const turn = Math.max(-maxTurn, Math.min(maxTurn, diff * 0.08 + Math.sign(diff) * maxTurn * 0.25));
  k.turn = k.turn * 0.85 + turn * 0.15;
  k.angle += turn;
  k.speed += (targetSpeed - k.speed) * Math.min(1, dt * 2.2);

  k.x += Math.cos(k.angle) * k.speed * dt;
  k.y += Math.sin(k.angle) * k.speed * dt;
  k.x = Math.max(-40, Math.min(w + 40, k.x));
  k.y = Math.max(-40, Math.min(h + 40, k.y));

  // Tail beat frequency follows speed.
  k.phase += dt * (3 + k.speed * 0.09);

  // Surface/deep easing; glow decays.
  k.surface += ((k.hovered ? 1 : 0) - k.surface) * Math.min(1, dt * 4);
  k.glow = Math.max(0, k.glow - dt * 0.7);

  // Spine follows the head at fixed spacing.
  const seg = k.length / SEGMENTS;
  const head = k.spine[0]!;
  head.x = k.x;
  head.y = k.y;
  for (let i = 1; i < k.spine.length; i++) {
    const a = k.spine[i - 1]!;
    const b = k.spine[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    b.x = a.x + (dx / d) * seg;
    b.y = a.y + (dy / d) * seg;
  }

  return eaten;
}

/** Distance from point to the koi body, minus body width (negative = inside). */
export function hitKoi(k: Koi, x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i < k.spine.length; i += 2) {
    const p = k.spine[i]!;
    const d = Math.hypot(p.x - x, p.y - y) - k.length * 0.12;
    if (d < best) best = d;
  }
  return best;
}

const palettes: Record<KoiVariety, { base: string; fin: string; spine: string; patches: string[] }> = {
  hi: { base: '#ff4b1a', fin: 'rgba(255,120,70,0.75)', spine: 'rgba(255,170,110,0.55)', patches: [] },
  kohaku: {
    base: '#f6f1e8',
    fin: 'rgba(255,245,235,0.7)',
    spine: 'rgba(255,255,255,0.6)',
    patches: ['#ef3f16'],
  },
  ogon: { base: '#ffb21f', fin: 'rgba(255,214,120,0.75)', spine: 'rgba(255,240,180,0.65)', patches: [] },
  tancho: { base: '#f7f4ee', fin: 'rgba(255,255,255,0.7)', spine: 'rgba(255,255,255,0.55)', patches: [] },
  showa: {
    base: '#1b1d2a',
    fin: 'rgba(40,40,60,0.7)',
    spine: 'rgba(80,80,110,0.5)',
    patches: ['#f04a18', '#f3eee6'],
  },
};

const width = (t: number): number => {
  if (t < 0.25) return 0.62 + 0.38 * Math.sin((t / 0.25) * (Math.PI / 2));
  const u = (t - 0.25) / 0.75;
  return 0.16 + 0.84 * Math.cos(u * (Math.PI / 2)) ** 1.25;
};

/**
 * Draw a koi into a 2D context already scaled to CSS px.
 * `alpha` lets the same fish be split across the deep and surface layers.
 */
export function drawKoi(ctx: CanvasRenderingContext2D, k: Koi, alpha: number): void {
  if (alpha <= 0.01) return;
  const pal = palettes[k.variety];
  const n = k.spine.length;
  const L = k.length;
  const amp = L * 0.045 * (0.6 + Math.min(1.6, k.speed / 40));

  // Undulate the spine laterally — stronger toward the tail.
  const pts = k.spine.map((p, i) => {
    const a = k.spine[Math.max(0, i - 1)]!;
    const b = k.spine[Math.min(n - 1, i + 1)]!;
    const tx = b.x - a.x;
    const ty = b.y - a.y;
    const tl = Math.hypot(tx, ty) || 1;
    const nx = -ty / tl;
    const ny = tx / tl;
    const t = i / (n - 1);
    const off = Math.sin(k.phase - i * 0.55) * amp * t * t;
    return { x: p.x + nx * off, y: p.y + ny * off, nx, ny, tx: tx / tl, ty: ty / tl, t };
  });

  ctx.save();
  ctx.globalAlpha = alpha;
  const head = pts[0]!;
  const tail = pts[n - 1]!;

  // Tail fin: two flowing lobes.
  const sway = Math.sin(k.phase - n * 0.55) * 0.5;
  const bx = tail.tx;
  const by = tail.ty;
  const fl = L * 0.26;
  const lobe = (side: number) => ({
    x: tail.x + (bx * Math.cos(sway) - by * Math.sin(sway)) * fl + tail.nx * side * L * 0.13,
    y: tail.y + (by * Math.cos(sway) + bx * Math.sin(sway)) * fl + tail.ny * side * L * 0.13,
  });
  const l1 = lobe(1);
  const l2 = lobe(-1);
  const notch = { x: tail.x + bx * fl * 0.45, y: tail.y + by * fl * 0.45 };
  ctx.fillStyle = pal.fin;
  ctx.beginPath();
  ctx.moveTo(tail.x + tail.nx * L * 0.03, tail.y + tail.ny * L * 0.03);
  ctx.quadraticCurveTo(l1.x - bx * fl * 0.3, l1.y - by * fl * 0.3, l1.x, l1.y);
  ctx.quadraticCurveTo(notch.x, notch.y, notch.x, notch.y);
  ctx.quadraticCurveTo(notch.x, notch.y, l2.x, l2.y);
  ctx.quadraticCurveTo(
    l2.x - bx * fl * 0.3,
    l2.y - by * fl * 0.3,
    tail.x - tail.nx * L * 0.03,
    tail.y - tail.ny * L * 0.03,
  );
  ctx.closePath();
  ctx.fill();

  // Pectoral fins, flapping gently.
  const pf = pts[3]!;
  const flap = Math.sin(k.phase * 0.6) * 0.35;
  for (const side of [1, -1]) {
    ctx.save();
    ctx.translate(pf.x + pf.nx * side * L * 0.08, pf.y + pf.ny * side * L * 0.08);
    ctx.rotate(Math.atan2(pf.ty, pf.tx) + side * (1.0 + flap));
    ctx.beginPath();
    ctx.ellipse(L * 0.06, 0, L * 0.085, L * 0.04, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // Body outline.
  const body = new Path2D();
  const left = pts.map((p) => ({
    x: p.x + p.nx * L * 0.105 * width(p.t),
    y: p.y + p.ny * L * 0.105 * width(p.t),
  }));
  const right = pts.map((p) => ({
    x: p.x - p.nx * L * 0.105 * width(p.t),
    y: p.y - p.ny * L * 0.105 * width(p.t),
  }));
  const nose = { x: head.x - head.tx * L * 0.07, y: head.y - head.ty * L * 0.07 };
  body.moveTo(nose.x, nose.y);
  body.quadraticCurveTo(
    left[0]!.x - head.tx * L * 0.05,
    left[0]!.y - head.ty * L * 0.05,
    left[0]!.x,
    left[0]!.y,
  );
  for (let i = 1; i < n; i++) {
    const a = left[i - 1]!;
    const b = left[i]!;
    body.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
  }
  body.lineTo(left[n - 1]!.x, left[n - 1]!.y);
  body.lineTo(right[n - 1]!.x, right[n - 1]!.y);
  for (let i = n - 2; i >= 0; i--) {
    const a = right[i + 1]!;
    const b = right[i]!;
    body.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
  }
  body.quadraticCurveTo(right[0]!.x - head.tx * L * 0.05, right[0]!.y - head.ty * L * 0.05, nose.x, nose.y);
  body.closePath();

  ctx.fillStyle = pal.base;
  ctx.fill(body);

  ctx.save();
  ctx.clip(body);
  // Pattern patches.
  if (k.variety === 'kohaku' || k.variety === 'showa') {
    const spots = k.variety === 'kohaku' ? [0.12, 0.42, 0.7] : [0.2, 0.5, 0.78];
    spots.forEach((st, si) => {
      const p = pts[Math.round(st * (n - 1))]!;
      const side = si % 2 === 0 ? 1 : -1;
      ctx.fillStyle = pal.patches[si % pal.patches.length]!;
      ctx.beginPath();
      ctx.ellipse(
        p.x + p.nx * side * L * 0.03,
        p.y + p.ny * side * L * 0.03,
        L * 0.13,
        L * 0.075,
        Math.atan2(p.ty, p.tx) + side * 0.3,
        0,
        TAU,
      );
      ctx.fill();
    });
  }
  if (k.variety === 'tancho') {
    const p = pts[1]!;
    ctx.fillStyle = '#ee3412';
    ctx.beginPath();
    ctx.arc(p.x, p.y, L * 0.06, 0, TAU);
    ctx.fill();
  }
  // Soft dorsal highlight along the spine for volume.
  ctx.strokeStyle = pal.spine;
  ctx.lineWidth = L * 0.06;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[1]!.x, pts[1]!.y);
  for (let i = 2; i < n - 2; i++) ctx.lineTo(pts[i]!.x, pts[i]!.y);
  ctx.stroke();
  ctx.restore();

  // Eyes — only legible when the fish surfaces.
  if (k.surface > 0.3) {
    ctx.fillStyle = 'rgba(10,12,20,0.8)';
    for (const side of [1, -1]) {
      ctx.beginPath();
      ctx.arc(
        head.x + head.nx * side * L * 0.055 - head.tx * L * 0.02,
        head.y + head.ny * side * L * 0.055 - head.ty * L * 0.02,
        L * 0.014,
        0,
        TAU,
      );
      ctx.fill();
    }
  }
  ctx.restore();
}
