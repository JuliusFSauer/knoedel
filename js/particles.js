'use strict';

/** Chalk / pencil particles. The sprites are generated once at load: wobbly blobs and dashes in the
 *  face colour with a grainy, scratchy texture so they sit in the hand-drawn art style. */
const Chalk = (() => {
  // fill / highlight / hatch colours sampled from the dice art
  const PALETTE = {
    S: { fill: '#f2d1b5', light: '#fce3cd', hatch: '#d9ae8f' },
    M: { fill: '#a02c2b', light: '#cf5a55', hatch: '#6e1a1c' },
    A: { fill: '#716a9e', light: '#9d97c9', hatch: '#4d4778' },
    G: { fill: '#de951f', light: '#f8c467', hatch: '#a8660a' },
    E: { fill: '#7a3086', light: '#a766b5', hatch: '#52205c' },
    P: { fill: '#42261f', light: '#6b4a3f', hatch: '#2a1612' },   // the dark brown of the dice's pips (sticker)
  };
  const SIZE = 64, VARIANTS = 4;
  const rnd = (a, b) => a + Math.random() * (b - a);

  function newCanvas() {
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    return c;
  }

  /** Smooth closed path through jittered points around (cx, cy). */
  function blobPath(g, cx, cy, r, wobble) {
    const n = 9, pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, rr = r * rnd(1 - wobble, 1 + wobble);
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
    g.beginPath();
    g.moveTo((pts[0][0] + pts[n - 1][0]) / 2, (pts[0][1] + pts[n - 1][1]) / 2);
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n];
      g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    }
    g.closePath();
  }

  /** Knocks tiny holes out of what's drawn, so it looks like chalk on rough paper. */
  function grain(g, amount) {
    g.save();
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < amount; i++) {
      g.globalAlpha = rnd(0.35, 0.95);
      g.beginPath();
      g.arc(rnd(4, SIZE - 4), rnd(4, SIZE - 4), rnd(0.5, 1.9), 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  /** A few pencil strokes inside the shape (only paints where something already exists). */
  function hatch(g, color) {
    g.save();
    g.globalCompositeOperation = 'source-atop';
    g.strokeStyle = color; g.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      g.globalAlpha = rnd(0.25, 0.5); g.lineWidth = rnd(1.2, 2.4);
      const y = rnd(14, 50), x = rnd(12, 26);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(18, 28), y - rnd(6, 14)); g.stroke();
    }
    g.restore();
  }

  function makeDot(pal) {
    const c = newCanvas(), g = c.getContext('2d'), m = SIZE / 2, r = rnd(17, 21);
    g.fillStyle = pal.fill;
    g.globalAlpha = 0.5;                                                // fuzzy, uneven chalk edge
    blobPath(g, m + 1, m, r + 2, 0.2); g.fill();
    g.globalAlpha = 0.95;
    blobPath(g, m, m, r, 0.16); g.fill();
    g.fillStyle = pal.light; g.globalAlpha = 0.6;                       // chalky highlight, offset up-left
    blobPath(g, m - 4, m - 4, r * 0.55, 0.25); g.fill();
    hatch(g, pal.hatch);
    grain(g, 70);
    return c;
  }

  function makeDash(pal) {
    const c = newCanvas(), g = c.getContext('2d'), m = SIZE / 2, len = rnd(15, 22);
    const stroke = (width, color, alpha, jitter) => {
      g.strokeStyle = color; g.globalAlpha = alpha; g.lineWidth = width; g.lineCap = 'round';
      g.beginPath();
      g.moveTo(m - len + rnd(-jitter, jitter), m + rnd(-jitter, jitter));
      g.quadraticCurveTo(m + rnd(-4, 4), m + rnd(-5, 5), m + len + rnd(-jitter, jitter), m + rnd(-jitter, jitter));
      g.stroke();
    };
    stroke(13, pal.fill, 0.5, 1.4);
    stroke(10.5, pal.fill, 1, 0.8);
    stroke(4, pal.light, 0.55, 1.2);
    hatch(g, pal.hatch);
    grain(g, 60);
    return c;
  }

  const sprites = {};
  function build() {
    for (const [type, pal] of Object.entries(PALETTE)) {
      sprites[type] = {
        dot: Array.from({ length: VARIANTS }, () => makeDot(pal)),
        dash: Array.from({ length: VARIANTS }, () => makeDash(pal)),
      };
    }
  }

  // ---------------------------------------------------------------------------------------
  const particles = [];

  /** Splurts `count` chalk bits of the given die type ('S' | 'M' | 'A' | 'G' | 'E' | 'P' = pip brown | 'J' = half standard, half mult) out of (x, y). */
  function burst(x, y, type, count, power = 1) {
    if (!sprites.S) build();
    for (let i = 0; i < count; i++) {
      const kind = type === 'J' ? (i % 2 ? 'M' : 'S') : type;      // the joker's chalk: half in the standard die's colour, half in the Mult die's
      const angle = rnd(0, Math.PI * 2), speed = rnd(260, 820) * power;
      const dash = Math.random() < 0.3;
      particles.push({
        canvas: pick(sprites[kind][dash ? 'dash' : 'dot']), dash,
        x: x + Math.cos(angle) * 30, y: y + Math.sin(angle) * 30,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed + 140,
        rot: rnd(0, Math.PI * 2), spin: rnd(-9, 9),
        scale: rnd(0.6, 1.05) * (0.85 + power * 0.15),
        t: 0, life: rnd(0.45, 0.85),
        behind: Math.random() < CFG.BURST_BEHIND_SHARE,
      });
    }
  }
  const pick = list => list[Math.floor(Math.random() * list.length)];

  function update(dt) {
    for (const p of particles) {
      p.t += dt;
      p.vy -= 1500 * dt;                                // gravity (+y is up)
      const drag = Math.exp(-3.4 * dt);
      p.vx *= drag; p.vy *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot = p.dash ? Math.atan2(-p.vy, p.vx) : p.rot + p.spin * dt;
    }
    for (let i = particles.length - 1; i >= 0; i--) if (particles[i].t >= particles[i].life) particles.splice(i, 1);
  }

  /** behind = true draws the chalk that spawned behind the dice, false the rest. */
  function draw(behind) {
    for (const p of particles) {
      if (p.behind !== behind) continue;
      const k = p.t / p.life;
      Gfx.canvas(p.canvas, p.x, p.y, { scale: p.scale * (1 - 0.45 * k * k), rot: p.rot, alpha: k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4 });
    }
  }

  const clear = () => { particles.length = 0; };
  return { burst, update, draw, clear };
})();
