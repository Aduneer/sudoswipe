// The LED "profile picture": a tool's command in lit dots, coloured by its language.
// Shared by the cards (SVG) and the share image (canvas).

export const LANG_COLOR = { Rust: '#fb923c', Go: '#22d3ee', Python: '#facc15', C: '#93c5fd', 'C++': '#f472b6', 'C/Lua': '#818cf8', Ruby: '#f87171', Haskell: '#c084fc' };
export const accent = (t) => (t && LANG_COLOR[t.lang]) || '#ff5c93';

// 5-row pixel font, '#' = lit
const FONT = {
  A: ['.#.', '#.#', '###', '#.#', '#.#'], B: ['##.', '#.#', '##.', '#.#', '##.'], C: ['.##', '#..', '#..', '#..', '.##'],
  D: ['##.', '#.#', '#.#', '#.#', '##.'], E: ['###', '#..', '##.', '#..', '###'], F: ['###', '#..', '##.', '#..', '#..'],
  G: ['.##.', '#...', '#.##', '#..#', '.##.'], H: ['#.#', '#.#', '###', '#.#', '#.#'], I: ['###', '.#.', '.#.', '.#.', '###'],
  J: ['..#', '..#', '..#', '#.#', '.#.'], K: ['#.#', '#.#', '##.', '#.#', '#.#'], L: ['#..', '#..', '#..', '#..', '###'],
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#'], N: ['#..#', '##.#', '#.##', '#..#', '#..#'], O: ['.##.', '#..#', '#..#', '#..#', '.##.'],
  P: ['##.', '#.#', '##.', '#..', '#..'], Q: ['.##.', '#..#', '#..#', '#.##', '.###'], R: ['##.', '#.#', '##.', '#.#', '#.#'],
  S: ['.##', '#..', '.#.', '..#', '##.'], T: ['###', '.#.', '.#.', '.#.', '.#.'], U: ['#.#', '#.#', '#.#', '#.#', '###'],
  V: ['#.#', '#.#', '#.#', '#.#', '.#.'], W: ['#...#', '#...#', '#.#.#', '##.##', '#...#'], X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
  Y: ['#.#', '#.#', '.#.', '.#.', '.#.'], Z: ['###', '..#', '.#.', '#..', '###'], 2: ['##.', '..#', '.#.', '#..', '###'],
  9: ['.#.', '#.#', '.##', '..#', '##.'], '-': ['...', '...', '###', '...', '...'],
};

// Lay out `text` on a dot grid that fills w x h, keeping `reserve` px free at the bottom.
// Returns the cell size, grid size and the lit dots (centre x/y, column from the left of the text).
export function ledLayout(text, w, h, reserve = 0, maxCell = 24) {
  const glyphs = [...String(text).toUpperCase()].map((ch) => FONT[ch] || FONT['-']);
  const tw = glyphs.reduce((n, g) => n + g[0].length, 0) + glyphs.length - 1;
  const cell = Math.max(4, Math.min(w / (tw + 4), (h - reserve) / 7, maxCell));
  const cols = Math.max(tw + 2, Math.round(w / cell)), rows = Math.max(7, Math.round(h / cell));
  const free = rows - Math.ceil(reserve / cell);
  const ox = Math.floor((cols - tw) / 2), oy = Math.max(1, Math.floor((free - 5) / 2));
  const dots = [];
  let x = ox;
  for (const g of glyphs) {
    for (let r = 0; r < 5; r++) for (let c = 0; c < g[r].length; c++) {
      if (g[r][c] === '#') dots.push({ x: (x + c + 0.5) * cell, y: (oy + r + 0.5) * cell, c: x + c - ox });
    }
    x += g[0].length + 1;
  }
  return { cell, cols, rows, dots };
}

let ledId = 0;
export function ledSVG(text, w, h, reserve = 0) {
  const { cell, cols, rows, dots } = ledLayout(text, w, h, reserve);
  const on = dots.map((d) => `<circle cx="${d.x.toFixed(1)}" cy="${d.y.toFixed(1)}" r="${(cell * 0.4).toFixed(1)}" style="--c:${d.c}"/>`).join('');
  const W = (cols * cell).toFixed(1), H = (rows * cell).toFixed(1), id = 'led' + ++ledId;
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="xMidYMid slice"><defs><pattern id="${id}" width="${cell}" height="${cell}" patternUnits="userSpaceOnUse"><circle cx="${cell / 2}" cy="${cell / 2}" r="${(cell * 0.15).toFixed(2)}" fill="rgba(255,255,255,.08)"/></pattern></defs><rect width="${W}" height="${H}" fill="url(#${id})"/><g class="on" fill="currentColor">${on}</g></svg>`;
}

// A title on an LED panel, like the end of the launch video: words packed into lines of at most maxPx lit pixels,
// left-aligned, unlit pixels left as faint dots. Line i gets colors[i] (the last colour repeats).
function titleLayout(text, maxPx) {
  const words = String(text).toUpperCase().replace(/[^A-Z29\- ]/g, '').split(/\s+/).filter(Boolean).map((w) => {
    const L = ledLayout(w, 4000, 70, 0, 10), xs = L.dots.map((d) => Math.round(d.x / L.cell - 0.5)), ys = L.dots.map((d) => Math.round(d.y / L.cell - 0.5));
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    return { px: L.dots.map((_, i) => [xs[i] - x0, ys[i] - y0]), w: Math.max(...xs) - x0 + 1 };
  });
  const lines = [];
  for (const w of words) { const l = lines[lines.length - 1]; if (l && l.w + 3 + w.w <= maxPx) { l.words.push([l.w + 3, w]); l.w += 3 + w.w; } else lines.push({ w: w.w, words: [[0, w]] }); }
  const lit = [];
  lines.forEach((l, li) => l.words.forEach(([ox, w]) => w.px.forEach(([x, y]) => lit.push([x + ox + 1, li * 6 + y + 1, li]))));
  return { cols: Math.max(...lines.map((l) => l.w)) + 2, rows: lines.length * 6 + 1, lit };
}
/** The LED title as an SVG string, scaled to its container's width. */
export function ledTitle(text, colors, maxPx = 56) {
  const { cols, rows, lit } = titleLayout(text, maxPx), id = 'ledt' + ++ledId;
  const dots = lit.map(([x, y, li]) => `<circle cx="${x + 0.5}" cy="${y + 0.5}" r=".42" fill="${colors[Math.min(li, colors.length - 1)]}"/>`).join('');
  return `<svg viewBox="0 0 ${cols} ${rows}" width="100%" role="img" aria-hidden="true"><defs><pattern id="${id}" width="1" height="1" patternUnits="userSpaceOnUse"><circle cx=".5" cy=".5" r=".15" fill="rgba(255,255,255,.08)"/></pattern></defs><rect width="${cols}" height="${rows}" fill="url(#${id})"/>${dots}</svg>`;
}
/** The same title drawn into a canvas at (x, y), at most w by h. Returns the height it used. */
export function ledTitleCanvas(ctx, text, colors, x, y, w, h, maxPx = 56) {
  const { cols, rows, lit } = titleLayout(text, maxPx), cell = Math.min(w / cols, h / rows, 14);
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { ctx.beginPath(); ctx.arc(x + (c + 0.5) * cell, y + (r + 0.5) * cell, cell * 0.15, 0, Math.PI * 2); ctx.fill(); }
  for (const [c, r, li] of lit) { ctx.fillStyle = colors[Math.min(li, colors.length - 1)]; ctx.beginPath(); ctx.arc(x + (c + 0.5) * cell, y + (r + 0.5) * cell, cell * 0.42, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
  return rows * cell;
}

// Canvas version for the share image: draws the grid inside (x, y, w, h).
export function ledCanvas(ctx, text, x, y, w, h, color, reserve = 0) {
  const { cell, cols, rows, dots } = ledLayout(text, w, h, reserve, 22);
  const ox = x + (w - cols * cell) / 2, oy = y + (h - rows * cell) / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    ctx.beginPath(); ctx.arc(ox + (c + 0.5) * cell, oy + (r + 0.5) * cell, cell * 0.15, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = color;
  for (const d of dots) { ctx.beginPath(); ctx.arc(ox + d.x, oy + d.y, cell * 0.4, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}
