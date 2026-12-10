// The site's character layer, the same look as the launch video: a spinning heart made of characters, and a faint
// dot lattice behind the page that ripples on every heartbeat and swipe and carries the KEEP→ / ←NOPE sweeps.
// Flat colours only: brightness is a few fixed steps of one colour, never a gradient.

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const BG = [9, 9, 11];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const shade = (c, k) => `rgb(${c.map((v, i) => Math.round(BG[i] + (v - BG[i]) * k)).join(',')})`;
const LEVELS = 12;
const ramps = new Map();
function ramp(hex) { // LEVELS fixed brightness steps of one colour
  if (!ramps.has(hex)) { const c = rgb(hex); ramps.set(hex, Array.from({ length: LEVELS + 1 }, (_, i) => shade(c, i / LEVELS))); }
  return ramps.get(hex);
}
const lvl = (v) => Math.max(1, Math.min(LEVELS, Math.round(v * LEVELS)));

// ---------- the heart: an implicit surface, ray-marched per character cell and shaded by its normal (donut.c, but a heart) ----------
const HRAMP = '.,-~:;=!*#$@';
const F = (x, y, z) => { const a = x * x + 2.25 * y * y + z * z - 1; return a * a * a - x * x * z * z * z - 0.1125 * y * y * z * z * z; };
const LIGHT = (() => { const v = [-0.45, -0.75, 0.5], n = Math.hypot(...v); return v.map((x) => x / n); })();
function heartCells(cx, cy, R, ry, ang, pulse) {
  const out = [], s = 1 + pulse, ca = Math.cos(ang), sa = Math.sin(ang);
  for (let r = Math.floor(cy - 1.4 * ry * s); r <= cy + 1.3 * ry * s; r++) for (let c = Math.floor(cx - 1.35 * R * s); c <= cx + 1.35 * R * s; c++) {
    const sx = (c + 0.5 - cx) / (R * s), sz = -(r + 0.5 - cy) / (ry * s) + 0.12;
    let hit = null, prev = -1.3, prevIn = false;
    for (let y = -1.3; y <= 1.3; y += 0.05) {
      const inside = F(sx * ca - y * sa, sx * sa + y * ca, sz) < 0;
      if (inside && !prevIn) { let lo = prev, hi = y; for (let k = 0; k < 6; k++) { const m = (lo + hi) / 2; if (F(sx * ca - m * sa, sx * sa + m * ca, sz) < 0) hi = m; else lo = m; } hit = hi; break; }
      prev = y; prevIn = inside;
    }
    if (hit == null) continue;
    const X = sx * ca - hit * sa, Y = sx * sa + hit * ca, e = 0.01;
    const gx = F(X + e, Y, sz) - F(X - e, Y, sz), gy = F(X, Y + e, sz) - F(X, Y - e, sz), gz = F(X, Y, sz + e) - F(X, Y, sz - e);
    const vx = gx * ca + gy * sa, vy = -gx * sa + gy * ca, n = Math.hypot(vx, vy, gz) || 1;
    const lum = Math.max(0, Math.min(1, 0.22 + 0.9 * Math.max(0, (vx * LIGHT[0] + vy * LIGHT[1] + gz * LIGHT[2]) / n)));
    out.push({ c, r, v: lum, ch: HRAMP[Math.min(HRAMP.length - 1, Math.floor(lum * HRAMP.length))] });
  }
  return out;
}

/** A spinning, beating heart in `canvas`. onBeat(x, y) fires on every "lub" with the heart's centre in page coordinates. */
/** clock(), if given, returns the music's position in seconds (or null): the heart then beats on the music's heartbeat. */
export function mountHeart(canvas, { color = '#ff5c93', cols = 44, onBeat = null, period = 1.15, clock = null } = {}) {
  const ctx = canvas.getContext('2d'), pal = ramp(color);
  let raf = 0, t0 = performance.now(), lastLub = -1, running = false, visible = true, W = 0, H = 0, cw = 0, chH = 0, fs = 0;
  const PERIOD = period; // seconds per heartbeat
  const fit = () => {
    const dpr = Math.min(2, devicePixelRatio || 1), r = canvas.getBoundingClientRect();
    W = r.width; H = r.height; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cw = W / cols; fs = cw / 0.6; chH = fs * 1.13;
  };
  const draw = (t, bt = t) => { // t turns the heart, bt beats it
    if (!W) fit();
    const rows = Math.floor(H / chH), R = Math.min(cols * 0.33, (rows * chH) / cw / 3), ry = (R * cw) / chH;
    const beat = ((bt % PERIOD) + PERIOD) % PERIOD, pulse = 0.085 * Math.exp(-beat / 0.11) + (beat > 0.16 ? 0.05 * Math.exp(-(beat - 0.16) / 0.11) : 0);
    const cells = heartCells(cols / 2, rows * 0.47, R, ry, reduced.matches ? 0.35 : (2 * Math.PI * t) / 8, reduced.matches ? 0 : pulse);
    ctx.clearRect(0, 0, W, H);
    ctx.font = `400 ${fs.toFixed(2)}px JBM, ui-monospace, monospace`; ctx.textBaseline = 'middle';
    const groups = new Map();
    for (const cl of cells) { const k = lvl(0.3 + 0.7 * cl.v); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(cl); }
    for (const [k, list] of groups) { ctx.fillStyle = pal[k]; for (const cl of list) ctx.fillText(cl.ch, cl.c * cw, (cl.r + 0.54) * chH); }
  };
  const frame = (now) => {
    raf = 0; if (!running) return;
    const t = (now - t0) / 1000, bt = clock?.() ?? t, n = Math.floor(bt / PERIOD);
    if (visible && !document.hidden) {
      draw(t, bt);
      if (n !== lastLub && onBeat) { lastLub = n; const r = canvas.getBoundingClientRect(); onBeat(r.left + r.width / 2, r.top + r.height * 0.47); }
    }
    raf = requestAnimationFrame(frame);
  };
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
  io.observe(canvas);
  const onResize = () => { fit(); draw((performance.now() - t0) / 1000); };
  addEventListener('resize', onResize);
  return {
    start() { if (running) return; fit(); running = true; if (reduced.matches) { draw(0); return; } raf = requestAnimationFrame(frame); },
    stop() { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; },
  };
}

// ---------- the background: a dot lattice that ripples, and the swipe sweeps ----------
const SWEEP = { keep: ['KEEP→ ', '#34d399'], nope: ['←NOPE ', '#f87171'], super: ['★ ALIAS ', '#fbbf24'] };
export function mountBackground(canvas) {
  const ctx = canvas.getContext('2d'), dotCol = shade([63, 63, 70], 0.6), ringA = ramp('#71717a'), ringB = ramp('#3f3f46');
  const fx = { ripples: [], sweeps: [] };
  let raf = 0, W = 0, H = 0, cw = 8.4, chH = 17, fs = 14, cols = 0, rows = 0;
  const fit = () => {
    const dpr = Math.min(2, devicePixelRatio || 1);
    W = innerWidth; H = innerHeight; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fs = W < 600 ? 12 : 14; cw = fs * 0.6; chH = Math.round(fs * 1.2);
    cols = Math.ceil(W / cw) + 1; rows = Math.ceil(H / chH) + 1;
  };
  const draw = (now) => {
    ctx.clearRect(0, 0, W, H);
    ctx.font = `400 ${fs}px JBM, ui-monospace, monospace`; ctx.textBaseline = 'middle';
    const D = Math.hypot(W, H) * 0.5, live = fx.ripples.map((p) => ({ ...p, age: (now - p.t) / 1000 })).filter((p) => p.age < 1.1);
    fx.ripples = fx.ripples.filter((p) => (now - p.t) / 1000 < 1.1);
    // sweeps take over whole columns (or rows) for a moment
    const bands = fx.sweeps.map((s) => ({ ...s, p: (now - s.t) / 520 })).filter((s) => s.p < 1);
    fx.sweeps = fx.sweeps.filter((s) => (now - s.t) / 520 < 1);
    const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
    const sweepAt = (c, r) => {
      for (const s of bands) {
        const [pat, col] = SWEEP[s.kind], w = s.kind === 'super' ? 3.5 : 7;
        const pos = s.kind === 'super' ? H / chH + 8 - (H / chH + 16) * ease(s.p) : s.kind === 'keep' ? -16 + (cols + 32) * ease(s.p) : cols + 16 - (cols + 32) * ease(s.p);
        const d = s.kind === 'super' ? r - pos : c - pos, a = Math.exp(-((d / w) ** 2));
        if (a > 0.08) return [pat[(((c + r * 3) % pat.length) + pat.length) % pat.length], ramp(col)[lvl(a * 0.85)]];
      }
      return null;
    };
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = c * cw, y = (r + 0.5) * chH;
      if (bands.length) { const sw = sweepAt(c, r); if (sw) { if (sw[0] !== ' ') { ctx.fillStyle = sw[1]; ctx.fillText(sw[0], x, y); } continue; } }
      if ((c + r) % 2) continue; // the lattice sits on every other cell
      let amp = 0;
      for (const p of live) { const d = Math.hypot(x - p.x, y - p.y) / D; amp = Math.max(amp, Math.exp(-(((d - p.age * p.speed) / 0.04) ** 2)) * Math.exp(-p.age / p.decay) * p.k); }
      if (amp > 0.45) { ctx.fillStyle = ringA[lvl(0.5 + 0.5 * amp)]; ctx.fillText('+', x, y); }
      else if (amp > 0.16) { ctx.fillStyle = ringB[lvl(0.6 + 0.4 * amp)]; ctx.fillText(':', x, y); }
      else { ctx.fillStyle = dotCol; ctx.fillRect(x + cw * 0.4, y - 1, 1.6, 1.6); }
    }
  };
  const frame = (now) => { raf = 0; draw(now); if (fx.ripples.length || fx.sweeps.length) raf = requestAnimationFrame(frame); };
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
  fit(); draw(performance.now());
  addEventListener('resize', () => { fit(); draw(performance.now()); });
  return {
    /** A ring of characters from (x, y) in viewport coordinates. */
    ripple(x, y, { k = 1, speed = 1.9, decay = 0.3 } = {}) { if (reduced.matches || document.hidden) return; fx.ripples.push({ x, y, k, speed, decay, t: performance.now() }); kick(); },
    /** keep: KEEP→ left to right · nope: ←NOPE right to left · super: ★ ALIAS bottom to top. */
    sweep(kind) { if (reduced.matches || !SWEEP[kind]) return; fx.sweeps.push({ kind, t: performance.now() }); kick(); },
  };
}
