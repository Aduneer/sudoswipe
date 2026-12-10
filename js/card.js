// Draws the 1200x630 share card with canvas. Nothing here touches the network.
import { accent, ledCanvas, ledTitleCanvas } from './led.js';
const W = 1200, H = 630;
const C = { soft: '#d4d4d8', bg: '#09090b', pink: '#ff5c93', text: '#f4f4f5', mute: '#a1a1aa', dim: '#71717a', term: '#0b0b0e', line: '#2a2a30', green: '#86efac', star: '#fbbf24', chip: '#17171b' };

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function heart(ctx, x, y, r, col) {
  ctx.save(); ctx.translate(x, y); ctx.beginPath();
  ctx.moveTo(0, r * 0.9);
  ctx.bezierCurveTo(-r * 1.3, 0, -r * 0.9, -r * 1.1, 0, -r * 0.45);
  ctx.bezierCurveTo(r * 0.9, -r * 1.1, r * 1.3, 0, 0, r * 0.9);
  ctx.fillStyle = col; ctx.fill(); ctx.restore();
}
function wrap(ctx, text, maxW) {
  const words = text.split(/\s+/), lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}
function clampLines(ctx, lines, max, maxW) {
  if (lines.length <= max) return lines;
  const out = lines.slice(0, max);
  let last = out[max - 1];
  while (last.length && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1);
  out[max - 1] = last.trimEnd() + '…';
  return out;
}

export async function drawShareCard({ persona, liked, picks, SUPER, site, name, friendView, kicker, chips: chipsOverride, noped = [] }) {
  try {
    await Promise.all([
      document.fonts.load('400 20px JBM'),
      document.fonts.load('700 20px JBM'),
    ]);
  } catch { /* fall back to system fonts */ }
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');

  // background
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = C.pink; ctx.fillRect(0, 0, W, 6);

  const LX = 64, LW = 560;
  ctx.textBaseline = 'alphabetic';
  // kicker
  ctx.fillStyle = C.pink; ctx.font = '700 19px JBM, monospace';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '3px';
  ctx.fillText(kicker || (friendView ? "❯ A FRIEND'S TERMINAL PROFILE" : '❯ MY TERMINAL PROFILE'), LX, 96);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

  // title on an LED panel, like the end of the launch video
  let y = 122 + ledTitleCanvas(ctx, persona.title, [persona.color || C.pink, C.text], LX - 6, 122, LW, 196) + 28;

  // blurb
  ctx.font = '400 21px JBM, monospace'; ctx.fillStyle = '#d4d4d8';
  y += 6;
  const room = Math.max(1, Math.floor((478 - 18 - y) / 30) + 1);
  const bl = clampLines(ctx, wrap(ctx, persona.blurb, LW), Math.min(4, room), LW);
  for (const l of bl) { ctx.fillText(l, LX, y); y += 30; }

  // stats chips
  const chips = chipsOverride || [[`${persona.stats.k}`, 'matches'], [`★ ${persona.stats.sup}`, 'would alias'], [`${persona.stats.nope}`, 'left on read'], [`${persona.stats.rust}%`, 'rust']];
  let cx = LX; const cy = 478;
  for (const [big, small] of chips) {
    ctx.font = '700 26px JBM, monospace'; const bw = ctx.measureText(big).width;
    ctx.font = '400 14px JBM, monospace'; const sw = ctx.measureText(small).width;
    const w = Math.max(bw, sw) + 28;
    rr(ctx, cx, cy, w, 66, 6); ctx.fillStyle = C.chip; ctx.fill(); ctx.strokeStyle = C.line; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = big.startsWith('★') ? C.star : C.text; ctx.font = '700 26px JBM, monospace'; ctx.fillText(big, cx + 14, cy + 32);
    ctx.fillStyle = C.mute; ctx.font = '400 14px JBM, monospace'; ctx.fillText(small, cx + 14, cy + 54);
    cx += w + 10;
  }

  // footer brand
  ctx.font = '700 26px JBM, monospace'; ctx.fillStyle = C.pink;
  ctx.fillText('❯ ' + name, LX, 594);
  const nw = ctx.measureText('❯ ' + name).width;
  ctx.font = '400 17px JBM, monospace'; ctx.fillStyle = C.mute;
  ctx.fillText('  a dating app for your terminal · ' + site, LX + nw, 593);

  // LED "profile picture" of the top match, same as on the cards
  const PX = 672, PY = 60, PW = 470, PH = 150;
  const top = liked.find((t) => picks.get(t.id) === SUPER) || liked[0];
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 16;
  rr(ctx, PX, PY, PW, PH, 18); ctx.fillStyle = C.term; ctx.fill();
  ctx.restore();
  ctx.save(); rr(ctx, PX, PY, PW, PH, 18); ctx.clip();
  ledCanvas(ctx, top ? top.cmd : 'null', PX, PY, PW, PH, top ? accent(top) : C.pink, 46);
  ctx.restore();
  rr(ctx, PX, PY, PW, PH, 18); ctx.strokeStyle = C.line; ctx.lineWidth = 1.5; ctx.stroke();
  // icon: 'dot' (language colour), 'heart', 'star' or none
  const pill = (x, label, icon, col) => {
    ctx.font = '400 15px JBM, monospace';
    const w = ctx.measureText(label).width + (icon ? 40 : 24), cy = PY + PH - 27;
    rr(ctx, x, PY + PH - 42, w, 30, 8); ctx.fillStyle = C.chip; ctx.fill(); ctx.strokeStyle = C.line; ctx.lineWidth = 1.5; ctx.stroke();
    if (icon === 'heart') heart(ctx, x + 17, cy, 6.5, C.pink);
    else if (icon === 'star') { ctx.fillStyle = C.star; ctx.font = '700 15px JBM, monospace'; ctx.fillText('★', x + 11, cy + 5); ctx.font = '400 15px JBM, monospace'; }
    else if (icon) { ctx.beginPath(); ctx.arc(x + 17, cy, 4.5, 0, Math.PI * 2); ctx.fillStyle = icon; ctx.fill(); }
    ctx.fillStyle = col || C.text; ctx.fillText(label, x + (icon ? 30 : 12), PY + PH - 22);
    return x + w + 8;
  };
  if (top) {
    const sup = picks.get(top.id) === SUPER;
    const px = pill(PX + 14, top.name, sup ? 'star' : 'heart', C.text);
    if (top.lang) pill(px, top.lang, accent(top), C.soft);
  } else pill(PX + 14, '0 matches', null, C.mute);

  // terminal window
  const TX = 672, TY = 226, TW = 470, TH = 340;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 16;
  rr(ctx, TX, TY, TW, TH, 18); ctx.fillStyle = C.term; ctx.fill();
  ctx.restore();
  rr(ctx, TX, TY, TW, TH, 18); ctx.strokeStyle = C.line; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.save(); rr(ctx, TX, TY, TW, 42, 18); ctx.clip(); ctx.fillStyle = '#131316'; ctx.fillRect(TX, TY, TW, 42); ctx.restore();
  ['#3f3f46', '#3f3f46', '#3f3f46'].forEach((col, i) => { ctx.beginPath(); ctx.arc(TX + 22 + i * 20, TY + 21, 6.5, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill(); });
  ctx.font = '400 15px JBM, monospace'; ctx.fillStyle = C.dim; ctx.fillText('~/matches', TX + 92, TY + 26);

  let ty = TY + 84;
  ctx.font = '700 19px JBM, monospace'; ctx.fillStyle = C.green; ctx.fillText('❯', TX + 24, ty);
  ctx.fillStyle = C.text; ctx.font = '400 19px JBM, monospace'; ctx.fillText(`${name} --matches`, TX + 48, ty);
  ty += 38;
  const max = Math.max(3, Math.floor((TY + TH - 24 - ty) / 32) + 1);
  const shown = liked.slice(0, liked.length > max ? max - 1 : max);
  if (!liked.length) { ctx.fillStyle = C.mute; ctx.fillText('0 matches. 0 dependencies. pure.', TX + 24, ty); ty += 32; }
  for (const t of shown) {
    const sup = picks.get(t.id) === SUPER;
    ctx.font = '700 19px JBM, monospace';
    if (sup) { ctx.fillStyle = C.star; ctx.fillText('★', TX + 24, ty); } else heart(ctx, TX + 32, ty - 7, 8, C.pink);
    ctx.fillStyle = C.text; ctx.fillText(t.name, TX + 50, ty);
    const nameW = ctx.measureText(t.name).width;
    ctx.font = '400 16px JBM, monospace'; ctx.fillStyle = C.dim;
    let r = '→ ' + t.replaces;
    const room = TW - 50 - nameW - 40;
    while (r.length > 3 && ctx.measureText(r).width > room) r = r.slice(0, -2) + '…';
    if (room > 60) ctx.fillText(r, TX + TW - 24 - ctx.measureText(r).width, ty);
    ty += 32;
  }
  if (liked.length > shown.length) { ctx.font = '400 17px JBM, monospace'; ctx.fillStyle = C.mute; ctx.fillText(`+ ${liked.length - shown.length} more`, TX + 50, ty); ty += 32; }
  // fill leftover rows with the ones that got left on read
  const rows = Math.floor((TY + TH - 24 - ty) / 32) + 1;
  if (noped.length && rows >= 3) {
    ty += 8;
    ctx.font = '400 16px JBM, monospace'; ctx.fillStyle = C.dim; ctx.fillText('# left on read', TX + 24, ty); ty += 30;
    const fit = rows - 2, list = noped.slice(0, noped.length > fit ? fit - 1 : fit);
    for (const t of list) {
      ctx.fillStyle = '#ff7b72'; ctx.font = '700 17px JBM, monospace'; ctx.fillText('✕', TX + 26, ty);
      ctx.fillStyle = C.dim; ctx.font = '400 17px JBM, monospace'; ctx.fillText(t.name, TX + 50, ty);
      const w = ctx.measureText(t.name).width; ctx.fillRect(TX + 50, ty - 6, w, 1.5);
      ty += 30;
    }
    if (noped.length > list.length) { ctx.fillStyle = C.dim; ctx.fillText(`+ ${noped.length - list.length} more`, TX + 50, ty); }
  }

  return new Promise((res) => cv.toBlob(res, 'image/png'));
}
