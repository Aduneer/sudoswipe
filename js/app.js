// sudoswipe: a dating app for your terminal. No backend, no tracking; everything happens in this file.
import { drawShareCard } from './card.js';
import { accent, ledSVG, ledTitle } from './led.js';
import { mountHeart, mountBackground } from './ascii.js';
import { createMusic, HEART_PERIOD } from './music.js';

const CONFIG = {
  name: 'sudoswipe',
  repoUrl: 'https://github.com/Aduneer/sudoswipe',
};
const QUICK = 25;
const NOPE = 1, KEEP = 2, SUPER = 3;
const ICON_HEART = '<svg viewBox="0 0 24 24" width="15" height="15" aria-label="kept" fill="currentColor"><path d="M12 20c-5.9-3.9-8.8-7.2-8.8-10.6A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8.8 2.4c0 3.4-2.9 6.7-8.8 10.6z"/></svg>';
const ICON_STAR = '<svg viewBox="0 0 24 24" width="16" height="16" aria-label="would alias" fill="currentColor"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.2 6.1L12 17l-5.5 2.9 1.2-6.1-4.5-4.2 6.1-.8z"/></svg>';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const fmtStars = (n) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n));

let ALL = [];    // every tool, in tools.json order: share links index into this, so new tools only ever get appended
let TOOLS = [];  // the main deck
let NICHE = [];  // blind dates: underrated tools, unlocked after a round
let BY_ID = {};
const state = { mode: 'quick', deck: [], i: 0, picks: new Map(), history: [], friend: null, seenMatch: false, seenSuper: false };

// ---------- demo markup: {g}green{/} ----------
function mk(s) {
  let out = '', depth = 0, last = 0, m;
  const re = /\{([a-z])\}|\{\/\}/g;
  while ((m = re.exec(s))) {
    out += esc(s.slice(last, m.index));
    if (m[1]) { out += `<span class="t-${m[1]}">`; depth++; }
    else if (depth) { out += '</span>'; depth--; }
    else out += esc(m[0]);
    last = re.lastIndex;
  }
  out += esc(s.slice(last));
  while (depth-- > 0) out += '</span>';
  return out;
}

// ---------- per-tool identity: accent by language, LED "profile picture" of the command (js/led.js) ----------
function renderPhoto(card, t) {
  const el = $('.led', card);
  if (!el || !el.clientWidth || !el.clientHeight) return;
  el.innerHTML = ledSVG(t.cmd, el.clientWidth, el.clientHeight, 34);
}
function makeCard(t, cls) {
  const c = document.createElement('article');
  c.className = 'card ' + cls + (t.niche ? ' niche' : '');
  c.style.setProperty('--accent', accent(t));
  c.innerHTML = cardHTML(t);
  return c;
}

// ---------- share code: 2 bits per tool, in tools.json order ----------
function encodePicks(picks) {
  const bytes = new Uint8Array(Math.ceil(ALL.length / 4));
  ALL.forEach((t, i) => { const v = picks.get(t.id) || 0; bytes[i >> 2] |= v << ((i & 3) * 2); });
  let end = bytes.length; while (end > 0 && bytes[end - 1] === 0) end--;
  const b64 = btoa(String.fromCharCode(...bytes.slice(0, end))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return '1' + b64;
}
function decodePicks(code) {
  if (!code || code[0] !== '1') return null;
  try {
    const bin = atob(code.slice(1).replace(/-/g, '+').replace(/_/g, '/'));
    const picks = new Map();
    ALL.forEach((t, i) => {
      const byte = i >> 2 < bin.length ? bin.charCodeAt(i >> 2) : 0;
      const v = (byte >> ((i & 3) * 2)) & 3;
      if (v) picks.set(t.id, v);
    });
    return picks.size ? picks : null;
  } catch { return null; }
}
function shareUrl(picks) {
  return location.origin + location.pathname + '#p=' + encodePicks(picks);
}

// ---------- views ----------
function show(view) {
  for (const v of ['landing', 'swipe', 'results']) $('#view-' + v).hidden = v !== view;
  if (view !== 'landing') heroStop();
  syncWins(view);
  window.scrollTo(0, 0);
}
function syncWins(view) {
  document.querySelectorAll('[data-win]').forEach((b) => {
    const w = b.dataset.win;
    if (w === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    b.disabled = w === 'swipe' ? !(state.deck.length && state.i < state.deck.length) : w === 'results' ? !(state.picks.size || view === 'results') : false;
  });
}

function renderLanding() {
  $('#topMeta').textContent = '';
  syncHearts();
  const b = $('#sharedBanner');
  if (state.friend) {
    const p = persona(state.friend);
    b.hidden = false;
    b.innerHTML = `a friend sent you their terminal profile: <b>${esc(p.title)}</b>, ${liked(state.friend).length} matches.<br>swipe your own and we'll tell you how compatible you are. <button class="linkish" id="seeFriend">see their profile first</button>`;
    $('#seeFriend').onclick = () => renderResults(state.friend, { friendView: true });
  } else b.hidden = true;
  show('landing');
  heroStart();
}

// ---------- landing: the heart from the launch video, and the headline typing itself once ----------
let heart = null, bg = null, typedOnce = false;
function heroStop() { heart?.stop(); }
function heroStart() { heart?.start(); typeHeadline(); }
function typeHeadline() {
  const h = $('#headline');
  if (typedOnce || !h || reduced.matches) return;
  typedOnce = true;
  const segs = [['your terminal is ', ''], ['single.', 'p']], total = segs.reduce((n, [x]) => n + x.length, 0);
  h.setAttribute('aria-label', segs.map(([x]) => x).join(''));
  const paint = (n) => { // typed part, a block cursor, and the rest held invisible so nothing reflows
    let html = '', left = n, cursor = n >= total;
    for (const [x, cls] of segs) {
      const k = Math.max(0, Math.min(x.length, left)), a = x.slice(0, k), b = x.slice(k); left -= x.length;
      if (a) html += cls ? `<span class="${cls}">${esc(a)}</span>` : esc(a);
      if (b && !cursor) { html += '<span class="block"></span>'; cursor = true; }
      if (b) html += `<span class="ghost${cls ? ' ' + cls : ''}">${esc(b)}</span>`;
    }
    h.innerHTML = html;
  };
  let n = 0; paint(0);
  const step = () => { n++; paint(n); if (n < total) setTimeout(step, 38 + Math.random() * 42); };
  setTimeout(step, 420);
}
// ---------- music: quiet, made in code, starts with your first date, ♪ in the top bar or m mutes it ----------
const music = createMusic({ onChange: syncMusic });
const EQ = '▁▂▃▄▅▆▇';
let eqRaf = 0, eqLast = 0;
function syncMusic() {
  const b = $('#musicBtn'); if (!b) return;
  const on = music.state !== 'off';
  b.setAttribute('aria-pressed', on); b.classList.toggle('on', on);
  $('.eq', b).textContent = music.state === 'loading' ? '···' : !on ? 'off' : reduced.matches ? 'on' : '▁▁▁';
  if (music.state === 'on' && !reduced.matches && !eqRaf) eqRaf = requestAnimationFrame(eqTick);
}
function eqTick(now) { // three little cava bars, like the video's
  eqRaf = 0;
  if (music.state !== 'on') return;
  if (now - eqLast > 80) { eqLast = now; $('#musicBtn .eq').textContent = music.levels().map((v) => EQ[Math.min(6, Math.floor(v * 7))]).join(''); }
  eqRaf = requestAnimationFrame(eqTick);
}

function syncHearts(picks = state.picks) { const b = $('#hearts b'); if (b) b.textContent = liked(picks).length; }

function start(mode) {
  const blind = mode === 'blind';
  state.mode = mode;
  if (!blind) state.picks = new Map();
  state.deck = mode === 'quick' ? TOOLS.slice(0, QUICK) : blind ? blindDeck(state.picks) : TOOLS.slice();
  state.i = 0; state.history = [];
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  $('#topMeta').textContent = mode === 'quick' ? 'quick date' : blind ? 'blind date' : 'speed dating';
  music.autoStart();
  show('swipe');
  renderStack();
  if (blind) {
    const host = BY_ID[liked(state.picks).filter((t) => !t.niche).sort((a, b) => state.picks.get(b.id) - state.picks.get(a.id))[0]?.id];
    overlay('blind date.', `your matches set you up with ${state.deck.length} tools you probably haven't met.`, null, 'match', host ? `* ${host.cmd} has invited you to #underrated` : '* you have joined #underrated');
  }
}

// ---------- blind dates: niche tools, set up by the main-deck tools you kept (each names its kin) ----------
const BLIND = 12;
const KIN_W = { [SUPER]: 2, [KEEP]: 1, [NOPE]: -0.5 };
function blindDeck(picks) {
  const score = (t) => t.kin.reduce((s, k) => s + (KIN_W[picks.get(k)] || 0), 0);
  // the jitter only reorders tools with the same score (scores move in steps of 0.5)
  return NICHE.filter((t) => !picks.has(t.id)).map((t) => [score(t) + Math.random() * 0.4, t])
    .sort((a, b) => b[0] - a[0]).slice(0, BLIND).map(([, t]) => t);
}
function setupBy(t, picks) {
  return t.kin.filter((k) => picks.get(k) >= KEEP).sort((a, b) => picks.get(b) - picks.get(a)).map((k) => BY_ID[k]);
}
function setupTag(t) {
  const by = setupBy(t, state.picks).slice(0, 2);
  return `<div class="setup"><b>blind date</b>${by.length ? `set up by ${by.map((x) => `<span>${esc(x.name)}</span>`).join(' &amp; ')}` : 'a wildcard. no mutual friends'}</div>`;
}

// ---------- cards ----------
function cardHTML(t) {
  const lang = t.lang ? `<span class="chip"><i></i>${esc(t.lang)}</span>` : '';
  return `
    <div class="photo">${t.niche ? setupTag(t) : ''}<div class="led" aria-hidden="true"></div>
      <div class="photo-meta"><span class="chip">★ ${fmtStars(t.stars)}</span>${lang}<span class="chip">${esc(t.license || '')}</span>${t.linuxOnly ? '<span class="chip">linux only</span>' : ''}${t.omarchy ? '<span class="chip om">omarchy default</span>' : ''}</div>
    </div>
    <div class="card-head">
      <h2 class="card-name">${esc(t.name)}</h2><span class="card-cmd">runs as <code>${esc(t.cmd)}</code></span>
      <span class="replaces"><span>replaces</span><s>${esc(t.replaces)}</s></span>
    </div>
    <p class="pitch">${esc(t.pitch)}</p>
    <div class="term"><div class="term-bar"><i></i><i></i><i></i><span>~/${esc(t.id)}</span></div><pre></pre></div>
    <p class="bio">${esc(t.bio)}</p>
    <div class="flags"><div class="gf"><b>green flag</b>${esc(t.green)}</div><div class="rf"><b>red flag</b>${esc(t.red)}</div></div>
    <div class="stamp keep">KEEP→</div><div class="stamp nope">←NOPE</div><div class="stamp super">★ ALIAS</div>`;
}

function fillDemo(pre, t, animate) {
  const d = t.demo || { cmd: '', out: [] };
  const prompt = '<span class="ps">❯</span> ';
  const lines = d.out.map(mk);
  pre.innerHTML = (d.cmd ? prompt + esc(d.cmd) + '\n' : '') + lines.join('\n') + (d.cmd ? '\n' + prompt + '<span class="caret"> </span>' : '');
  // shrink the font until the widest line fits (phones), then animate from there
  pre.style.fontSize = '';
  if (pre.clientWidth) {
    let fs = parseFloat(getComputedStyle(pre).fontSize);
    while (pre.scrollWidth > pre.clientWidth + 1 && fs > 8) { fs -= 0.5; pre.style.fontSize = fs + 'px'; }
  }
  pre.style.height = '';
  if (pre.scrollHeight) pre.style.height = pre.scrollHeight + 'px';
  if (!animate || reduced.matches) return;
  let typed = 0;
  const token = Symbol(); pre._token = token;
  const step = () => {
    if (pre._token !== token || !pre.isConnected) return;
    if (d.cmd && typed < d.cmd.length) {
      typed++;
      pre.innerHTML = prompt + esc(d.cmd.slice(0, typed)) + '<span class="caret"> </span>';
      setTimeout(step, 22 + Math.random() * 30);
      return;
    }
    let n = 0;
    const head = d.cmd ? prompt + esc(d.cmd) + '\n' : '';
    const more = () => {
      if (pre._token !== token || !pre.isConnected) return;
      n++;
      pre.innerHTML = head + lines.slice(0, n).join('\n') + (n >= lines.length && d.cmd ? '\n' + prompt + '<span class="caret"> </span>' : '');
      if (n < lines.length) setTimeout(more, 70);
    };
    setTimeout(more, d.cmd ? 160 : 0);
  };
  step();
}

function renderStack() {
  const stack = $('#stack');
  stack.innerHTML = '';
  const total = state.deck.length;
  $('#progText').textContent = `${Math.min(state.i + 1, total)}/${total}`;
  const cells = innerWidth < 480 ? 14 : 24, f = Math.round((state.i / total) * cells);
  const pb = $('#progBar');
  pb.innerHTML = `<span class="pb">[</span><span class="pf">${'#'.repeat(f)}</span>${'-'.repeat(cells - f)}<span class="pb">]</span>`;
  pb.setAttribute('aria-valuenow', state.i); pb.setAttribute('aria-valuemax', total);
  $('#btnUndo').disabled = state.history.length === 0;
  syncWins('swipe'); syncHearts();
  if (state.i >= total) { finish(); return; }
  const next = state.deck[state.i + 1];
  if (next) {
    const back = makeCard(next, 'back');
    back.setAttribute('aria-hidden', 'true');
    stack.appendChild(back);
    fillDemo($('pre', back), next, false);
    renderPhoto(back, next);
  }
  const t = state.deck[state.i];
  const card = makeCard(t, 'top');
  card.setAttribute('aria-label', `${t.name}, replaces ${t.replaces}. ${t.pitch}`);
  stack.appendChild(card);
  fillDemo($('pre', card), t, true);
  renderPhoto(card, t);
  attachDrag(card);
}

function attachDrag(card) {
  let sx = 0, sy = 0, dx = 0, dy = 0, dragging = false, id = null;
  const stamps = { keep: $('.stamp.keep', card), nope: $('.stamp.nope', card), super: $('.stamp.super', card) };
  const paint = () => {
    card.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 18}deg)`;
    const up = -dy > Math.abs(dx) ? Math.min(1, -dy / 110) : 0;
    stamps.keep.style.opacity = up ? 0 : Math.max(0, Math.min(1, dx / 100));
    stamps.nope.style.opacity = up ? 0 : Math.max(0, Math.min(1, -dx / 100));
    stamps.super.style.opacity = up;
  };
  card.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    dragging = true; id = e.pointerId; sx = e.clientX; sy = e.clientY; dx = dy = 0;
    card.classList.remove('anim');
    card.setPointerCapture(id);
  });
  card.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== id) return;
    dx = e.clientX - sx; dy = e.clientY - sy;
    paint();
  });
  const end = (e) => {
    if (!dragging || e.pointerId !== id) return;
    dragging = false;
    if (dx > 110) decide(KEEP, dx, dy);
    else if (dx < -110) decide(NOPE, dx, dy);
    else if (dy < -120 && Math.abs(dx) < 90) decide(SUPER, dx, dy);
    else {
      card.classList.add('anim'); dx = dy = 0; paint();
    }
  };
  card.addEventListener('pointerup', end);
  card.addEventListener('pointercancel', (e) => { if (dragging) { dragging = false; card.classList.add('anim'); dx = dy = 0; paint(); } });
}

// ---------- copy ----------
const COPY = {
  keep: ["it's mutual 💘", "they're into you too", 'added to your $PATH (of love)', 'a solid 10 in your .zshrc', 'chemistry: compiled with zero warnings', 'you two should grab a brew ☕', 'exit code 0. it was meant to be'],
  rust: ['rewritten in rust, emotionally available', 'memory-safe and ready to commit', 'blazingly fast. like this relationship'],
  go: ['single static binary. no baggage', 'gopher it 🐹'],
  c: ['old money. been compiling since before you were born'],
  py: ['pip install feelings'],
  nope: ['left on read', "it's not you, it's your man page", 'rm -rf ./situationship', 'maybe in another $SHELL', 'blocked and reported (to /dev/null)', "they'll be fine. they have stars", 'unmatched --force', 'ghosted. like a zombie process'],
  super: ['★ would alias', 'moving into your .zshrc', 'putting a ring on it (a keybinding)'],
  blind: ['your friends were right about this one', 'better in person', 'few stars, all heart', 'liked them before it was cool'],
};
// reactions live in their own row under the card, so they never cover anything
function toast(text, cls = '') {
  const el = $('#reaction');
  if (!el) return;
  el.textContent = text; el.className = 'reaction show ' + cls;
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 2600);
}
function keepLine(t) {
  const l = (t.lang || '').toLowerCase();
  const pool = l === 'rust' ? COPY.rust : l === 'go' ? COPY.go : l === 'python' ? COPY.py : /^c(\+\+)?$/.test(l) ? COPY.c : null;
  if (t.niche && Math.random() < 0.6) return pick(COPY.blind);
  return pool && Math.random() < 0.55 ? pick(pool) : pick(COPY.keep);
}

function overlay(title, sub, code, kind = 'match', irc = '') {
  const o = document.createElement('div');
  o.className = 'match-overlay ' + kind; o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', title);
  o.innerHTML = `<div>${irc ? `<p class="irc">${esc(irc)}</p>` : ''}<h2>${esc(title)}</h2><p>${esc(sub)}</p>${code ? `<code>${esc(code)}</code>` : ''}<p class="hint">tap or press any key to keep swiping</p></div>`;
  bg?.ripple(innerWidth / 2, innerHeight / 2, { k: 1, speed: 1.4, decay: 0.45 });
  const close = () => { o.remove(); removeEventListener('keydown', onKey, true); };
  const onKey = (e) => { e.preventDefault(); e.stopPropagation(); close(); };
  o.addEventListener('click', close);
  addEventListener('keydown', onKey, true);
  document.body.appendChild(o);
  setTimeout(close, 2200);
}

// ---------- decisions ----------
let busy = false;
function decide(kind, dx = 0, dy = 0) {
  if (busy || state.i >= state.deck.length) return;
  const t = state.deck[state.i];
  const card = $('#stack .card.top');
  state.picks.set(t.id, kind);
  state.history.push(t.id);
  state.i++;

  if (kind === KEEP) {
    if (!state.seenMatch) { state.seenMatch = true; overlay("it's mutual.", `you and ${t.name} like each other.`, null, 'match', `* ${t.cmd} has joined #terminal`); }
    else toast(keepLine(t), 'k');
  } else if (kind === SUPER) {
    if (!state.seenSuper) { state.seenSuper = true; overlay('★ would alias.', `${t.name} is moving into your dotfiles.`, t.alias ? `alias ${t.alias}` : t.init ? t.init.zsh : `# ${t.cmd} on speed dial`, 'super', `* ${t.cmd} sets mode +o`); }
    else toast(pick(COPY.super), 's');
  } else toast(pick(COPY.nope), 'n');

  bg?.sweep(kind === KEEP ? 'keep' : kind === NOPE ? 'nope' : 'super');
  if (card) { const r = card.getBoundingClientRect(); bg?.ripple(r.left + r.width / 2, r.top + r.height / 2, { k: 0.8 }); }
  if (!card || reduced.matches) { renderStack(); return; }
  busy = true;
  card.classList.add('anim');
  const flyX = kind === KEEP ? 1.4 * innerWidth : kind === NOPE ? -1.4 * innerWidth : dx;
  const flyY = kind === SUPER ? -1.2 * innerHeight : dy + 40;
  card.style.transform = `translate(${flyX}px, ${flyY}px) rotate(${kind === SUPER ? 0 : flyX / 30}deg)`;
  card.style.opacity = '0.2';
  const s = $(`.stamp.${kind === KEEP ? 'keep' : kind === NOPE ? 'nope' : 'super'}`, card);
  if (s) s.style.opacity = 1;
  setTimeout(() => { busy = false; renderStack(); }, 260);
}
function undo() {
  if (busy || !state.history.length) return;
  const id = state.history.pop();
  state.picks.delete(id);
  state.i = Math.max(0, state.i - 1);
  toast('undone. we all make mistakes (that’s what atuin is for)', 'u');
  renderStack();
}
function finish() {
  renderResults(state.picks, { friendView: false });
}

// ---------- personality ----------
const liked = (picks) => ALL.filter((t) => picks.get(t.id) >= KEEP);
const SETS = {
  fun: ['cava', 'cmatrix', 'lolcat', 'fastfetch', 'onefetch', 'starship'],
  ops: ['k9s', 'kubectx', 'dive', 'lazydocker', 'restic', 'rclone', 'age', 'croc', 'mosh', 'topgrade'],
  data: ['jq', 'yq', 'fx', 'jless', 'gron', 'miller', 'choose', 'sd', 'pgcli'],
  classic: ['htop', 'tmux', 'jq', 'neovim', 'mosh', 'aria2', 'ffmpeg', 'pandoc', 'micro', 'nnn', 'fish', 'cmatrix'],
  big4: ['ripgrep', 'fd', 'bat', 'eza'],
  ai: ['ollama', 'llm'],
};
const OMARCHY_LINE = 'omarchy already ships a bunch of these. you basically swiped yourself an omarchy install.';
function persona(picks) {
  const seen = ALL.filter((t) => picks.has(t.id));
  const K = liked(picks);
  const N = seen.filter((t) => picks.get(t.id) === NOPE);
  const k = K.length, n = seen.length || 1;
  const ids = new Set(K.map((t) => t.id));
  const count = (arr) => arr.filter((x) => ids.has(x)).length;
  const share = (fn) => (k ? K.filter(fn).length / k : 0);
  const rust = share((t) => t.lang === 'Rust'), go = share((t) => t.lang === 'Go');
  const tui = K.filter((t) => t.tui).length;
  const nopedBig = SETS.big4.filter((x) => picks.get(x) === NOPE).length;
  const om = K.filter((t) => t.omarchy).length;
  const nk = K.filter((t) => t.niche).length;
  const stats = { k, nope: N.length, sup: K.filter((t) => picks.get(t.id) === SUPER).length, rust: Math.round(rust * 100) };

  const P = (title, blurb, lf, emoji) => ({ title, blurb, lf, emoji, stats });
  if (k === 0) return P('grep purist, touches grass', 'you swiped left on everything. your .bashrc is from 2009 and it has never once let you down.', 'looking for: nothing. already complete.', '🌱');
  if (nopedBig >= 3 && k <= n * 0.4) return P('grep purist, touches grass', `you said no to ${SETS.big4.filter((x) => picks.get(x) === NOPE).join(', ')}. respect. you probably own a thinkpad older than some of these tools.`, 'looking for: posix compliance and long walks through /usr/bin.', '🌱');
  if (k / n >= 0.85 && n >= 10) return P('the golden retriever', 'you kept basically everything. your $PATH is four screens long. no notes, only love.', 'looking for: yes.', '🐕');
  const cands = [
    [rust >= 0.6 && k >= 5 ? rust * 1.2 : 0, () => P('rust maximalist', `${stats.rust}% of your matches are written in rust. your binaries are memory-safe. your opinions are not.`, 'looking for: someone blazingly fast, with zero unsafe blocks.', '🦀')],
    [go >= 0.5 && k >= 4 ? go * 1.1 : 0, () => P('gopher at heart', 'single static binary energy. you like things simple, fast and a little boring (complimentary).', 'looking for: if err != nil { nope }', '🐹')],
    [tui >= 5 ? (tui / k) * 1.3 : 0, () => P('tui enjoyer', `${tui} of your matches are full-screen tuis. why type a command when you could have a dashboard?`, "looking for: someone with good keybindings. hasn't typed git rebase since 2021.", '🖥️')],
    [count(SETS.fun) >= 3 ? count(SETS.fun) / 4 : 0, () => P('the ricer', 'your terminal is 40% utility, 60% aesthetic. the screenshot is the product.', 'looking for: r/unixporn front page.', '🌈')],
    [count(SETS.ops) >= 3 ? count(SETS.ops) / 4 : 0, () => P('on-call gremlin', 'you kubectl in your sleep. your pager knows your name. your backups are encrypted and probably even tested.', 'looking for: a quiet night with no alerts.', '📟')],
    [count(SETS.data) >= 4 ? count(SETS.data) / 5 : 0, () => P('json whisperer', 'you pipe everything into jq and somehow it works. curl | jq is your love language.', "looking for: well-formed data. won't settle for yaml.", '🧩')],
    [count(SETS.classic) >= 4 && rust < 0.4 ? count(SETS.classic) / 6 : 0, () => P('unix greybeard', 'you keep the classics and you know why they still work. tmux muscle memory, man pages read for fun.', 'looking for: something that will still compile in 2045.', '🧙')],
    [om >= 12 ? (om / 18) * 0.75 : 0, () => P('omarchy speedrunner', OMARCHY_LINE, 'looking for: hyprland, a nice theme, and a keybind for everything.', '⚡')],
    [nk >= 5 && nk / k >= 0.35 ? nk / 7 : 0, () => P('terminal hipster', `${nk} of your matches came from blind dates. you liked them before they had stars.`, 'looking for: a tool with 3k stars and a really good readme.', '📼')],
    [count(SETS.ai) === 2 ? 0.7 : 0, () => P('prompt goblin', 'you pipe your git diff into an llm and call it a commit message. honestly? valid.', 'looking for: a model that fits in my vram.', '🤖')],
  ];
  const best = cands.sort((a, b) => b[0] - a[0])[0];
  if (best[0] > 0) return best[1]();
  if (k <= 3) return P('picky, and proud', `only ${k} match${k === 1 ? '' : 'es'}. you know what you want and it is not another ls replacement.`, 'looking for: the one. (it might be fzf.)', '🧐');
  return P('well-adjusted terminal user', 'a healthy mix of old and new, nothing too wild. suspiciously balanced. are you ok?', 'looking for: tools that just work. radical.', '🙂');
}

const PERSONA_COLOR = { 'rust maximalist': '#fb923c', 'gopher at heart': '#22d3ee', 'grep purist, touches grass': '#34d399', 'omarchy speedrunner': '#a78bfa', 'terminal hipster': '#fbbf24' };

function compat(a, b) {
  let both = 0, agree = 0;
  for (const t of ALL) {
    const x = a.get(t.id), y = b.get(t.id);
    if (!x || !y) continue;
    both++;
    if ((x >= KEEP) === (y >= KEEP)) agree++;
  }
  if (!both) return null;
  const pct = Math.round((agree / both) * 100);
  const line = pct >= 85 ? 'soulmates. share a dotfiles repo.' : pct >= 65 ? "solid match. you'd share a tmux session." : pct >= 45 ? "it's complicated. like your git history." : "opposites attract? no. no they don't.";
  return { pct, both, line };
}

// ---------- install + dotfiles ----------
const PLATFORMS = [
  { id: 'brew', label: 'macOS · brew' },
  { id: 'arch', label: 'arch / omarchy' },
  { id: 'apt', label: 'debian / ubuntu' },
  { id: 'nix', label: 'nix' },
];
function guessPlatform() {
  const ua = navigator.userAgent;
  if (/Mac|iPhone|iPad/.test(ua)) return 'brew';
  if (/Linux/.test(ua) && !/Android/.test(ua)) return 'arch';
  return 'brew';
}
const cm = (s) => `<span class="c-cm">${esc(s)}</span>`;
const kw = (s) => `<span class="c-kw">${esc(s)}</span>`;
function wrapCmd(prefix, names) {
  return kw(prefix) + ' ' + esc(names.join(' '));
}
function installBlock(platform, tools) {
  if (!tools.length) return { html: cm('# no matches, nothing to install. your terminal remains pure.'), text: '' };
  const L = [], T = [];
  const add = (html, text) => { L.push(html); T.push(text); };
  const miss = (arr, why) => { if (arr.length) add(cm(`# ${why}: ${arr.map((t) => t.name).join(', ')}`), `# ${why}: ${arr.map((t) => t.name).join(', ')}`); };
  if (platform === 'brew') {
    const ok = tools.filter((t) => t.pkgs.brew), no = tools.filter((t) => !t.pkgs.brew);
    if (ok.length) add(wrapCmd('brew install', ok.map((t) => t.pkgs.brew)), 'brew install ' + ok.map((t) => t.pkgs.brew).join(' '));
    miss(no.filter((t) => t.linuxOnly), 'linux only, skip on mac');
    miss(no.filter((t) => !t.linuxOnly), 'not in homebrew core, see their readme');
  } else if (platform === 'arch') {
    const off = tools.filter((t) => t.pkgs.pacman), aur = tools.filter((t) => !t.pkgs.pacman && t.pkgs.aur);
    if (off.length) add(wrapCmd('sudo pacman -S --needed', off.map((t) => t.pkgs.pacman)), 'sudo pacman -S --needed ' + off.map((t) => t.pkgs.pacman).join(' '));
    if (aur.length) { add(wrapCmd('yay -S', aur.map((t) => t.pkgs.aur)) + '  ' + cm('# from the AUR'), 'yay -S ' + aur.map((t) => t.pkgs.aur).join(' ') + '  # from the AUR'); }
    const om = tools.filter((t) => t.omarchy);
    if (om.length) add(cm(`# omarchy already ships ${om.length}: ${om.map((t) => t.name).join(', ')} (--needed skips them)`), `# omarchy already ships ${om.length}: ${om.map((t) => t.name).join(', ')} (--needed skips them)`);
  } else if (platform === 'apt') {
    const g = { ubuntu24: [], ubuntu26: [], debian13: [] }, no = [];
    for (const t of tools) (t.pkgs.apt ? g[t.pkgs.aptWhere] : no).push(t);
    if (g.ubuntu24.length) add(wrapCmd('sudo apt install', g.ubuntu24.map((t) => t.pkgs.apt)), 'sudo apt install ' + g.ubuntu24.map((t) => t.pkgs.apt).join(' '));
    if (g.ubuntu26.length) { add(cm('# ubuntu 26.04+ or debian 13+ only:'), '# ubuntu 26.04+ or debian 13+ only:'); add(wrapCmd('sudo apt install', g.ubuntu26.map((t) => t.pkgs.apt)), 'sudo apt install ' + g.ubuntu26.map((t) => t.pkgs.apt).join(' ')); }
    if (g.debian13.length) { add(cm('# debian 13+ only:'), '# debian 13+ only:'); add(wrapCmd('sudo apt install', g.debian13.map((t) => t.pkgs.apt)), 'sudo apt install ' + g.debian13.map((t) => t.pkgs.apt).join(' ')); }
    miss(no, 'not in apt, grab these with brew (works on linux) or nix');
    const renamed = tools.filter((t) => t.aptBin);
    if (renamed.length) add(cm(`# heads up: on debian/ubuntu ${renamed.map((t) => `${t.cmd} runs as ${t.aptBin}`).join(', ')}. the aliases tab handles it.`), `# heads up: on debian/ubuntu ${renamed.map((t) => `${t.cmd} runs as ${t.aptBin}`).join(', ')}`);
  } else if (platform === 'nix') {
    const names = tools.filter((t) => t.pkgs.nix).map((t) => t.pkgs.nix);
    miss(tools.filter((t) => !t.pkgs.nix), 'not in nixpkgs');
    add(wrapCmd('nix profile install', names.map((n) => 'nixpkgs#' + n)), 'nix profile install ' + names.map((n) => 'nixpkgs#' + n).join(' '));
    add('', '');
    add(cm('# or, in home-manager:'), '# or, in home-manager:');
    add(`home.packages = ${kw('with')} pkgs; [ ${esc(names.join(' '))} ];`, `home.packages = with pkgs; [ ${names.join(' ')} ];`);
  }
  return { html: L.join('\n'), text: T.join('\n') };
}
function dotfilesBlock(shell, tools, platform) {
  const file = shell === 'fish' ? '~/.config/fish/config.fish' : shell === 'bash' ? '~/.bashrc' : '~/.zshrc';
  const L = [`# ${file}, matched on ${CONFIG.name}`];
  const seen = new Set();
  const aliases = [], inits = [], git = [];
  for (const t of tools) {
    if (t.alias) {
      let a = t.alias;
      const name = a.split('=')[0];
      if (seen.has(name)) continue;
      seen.add(name);
      if (platform === 'apt' && t.aptBin) a = a.replace(new RegExp(`'${t.cmd}(\\b|')`), `'${t.aptBin}$1`);
      aliases.push(`alias ${a}${name === 'grep' ? '   # brave' : ''}`);
    }
    if (platform === 'apt' && t.aptBin && !t.alias) aliases.push(`alias ${t.cmd}='${t.aptBin}'   # debian renamed it`);
    if (t.init) inits.push(t.init[shell]);
    if (t.git) git.push(...t.git);
  }
  if (platform === 'apt') { for (const t of tools) if (t.aptBin && t.alias && !aliases.some((x) => x.startsWith(`alias ${t.cmd}=`))) aliases.push(`alias ${t.cmd}='${t.aptBin}'`); }
  if (!aliases.length && !inits.length && !git.length) L.push('# nothing to alias. a minimalist. respect.');
  if (aliases.length) L.push('', ...aliases);
  if (inits.length) L.push('', ...inits);
  if (git.length) L.push('', '# run once, not in your rc file:', ...git.map((g) => '# ' + g));
  const text = L.join('\n');
  const html = L.map((l) => (l.startsWith('#') ? cm(l)
    : esc(l).replace(/^(alias|eval|source)\b/, '<span class="c-kw">$1</span>').replace(/( {3}# .*)$/, '<span class="c-cm">$1</span>'))).join('\n');
  return { html, text };
}

// ---------- results ----------
async function renderResults(picks, { friendView }) {
  const p = persona(picks);
  const K = liked(picks).sort((a, b) => (picks.get(b.id) === SUPER) - (picks.get(a.id) === SUPER));
  const N = ALL.filter((t) => picks.get(t.id) === NOPE);
  const url = shareUrl(picks);
  const blindLeft = NICHE.filter((t) => !picks.has(t.id)).length, blindSeen = NICHE.length - blindLeft;
  const suggest = `<a href="${CONFIG.repoUrl}/issues/new?title=${encodeURIComponent('blind date: ')}" target="_blank" rel="noopener">suggest one on github ↗</a> <span class="nw">(opens github.com in a new tab)</span>`;
  const blindPanel = friendView ? '' : blindLeft ? `
    <section class="panel blind">
      <div>
        <h3>${blindSeen ? 'another blind date?' : 'unlocked: blind date'}</h3>
        <p>${Math.min(BLIND, blindLeft)} underrated tools, ${K.some((t) => !t.niche) ? 'set up by the ones you kept' : 'set up at random, since you kept nobody'}. all still maintained, all one install away, none famous yet.</p>
        <p class="fine">${blindSeen ? `${blindLeft} more waiting. ` : ''}know a tool that belongs here? ${suggest}</p>
      </div>
      <button class="btn primary" data-deck="blind">go on a blind date →</button>
    </section>` : `
    <section class="panel blind"><div><h3>blind dates: all ${NICHE.length} met</h3><p class="fine">know another underrated one? ${suggest}</p></div></section>`;
  const c = !friendView && state.friend ? compat(picks, state.friend) : null;
  $('#topMeta').textContent = friendView ? "a friend's profile" : 'your matches';
  const root = $('#view-results');
  root.className = 'results';
  root.innerHTML = `
    <section class="panel persona">
      <div>
        <div class="kicker"><span class="emoji" aria-hidden="true">${p.emoji}</span>${friendView ? "a friend's" : 'your'} terminal profile</div>
        <h1 class="sr-only">${esc(p.title)}</h1>
        <div class="led-title">${ledTitle(p.title, [PERSONA_COLOR[p.title] || '#ff5c93', '#f4f4f5'])}</div>
        <p class="blurb">${friendView ? 'their card says: “' + esc(p.blurb) + '”' : esc(p.blurb)}</p>
        <p class="lf">${esc(p.lf)}</p>
        <p class="statline"><b>${p.stats.k}</b> matches<span>·</span><b>${p.stats.sup}</b> would alias<span>·</span><b>${p.stats.nope}</b> left on read<span>·</span><b>${p.stats.rust}%</b> rust</p>
        ${c ? `<div class="compat">you and your friend: <b>${c.pct}%</b> compatible<br>${esc(c.line)} <span class="fine">(${c.both} tools you both swiped)</span></div>` : ''}
        ${friendView ? `<div class="share-row" style="margin-top:14px"><button class="btn primary" data-deck="quick">swipe your own → compatibility</button><button class="btn" data-deck="full">all ${TOOLS.length} tools</button></div>` : ''}
      </div>
      <div>
        <img class="share-img" id="shareImg" alt="share card: ${esc(p.title)}, ${p.stats.k} matches">
        ${friendView ? '' : `
        <div class="share-row">
          <button class="btn primary" id="btnDl">download png</button>
          <button class="btn" id="btnShare" hidden>share…</button>
          <button class="btn" id="btnCopyLink">copy link</button>
          <a class="btn" id="xLink" target="_blank" rel="noopener">post on x ↗</a>
          <a class="btn" id="bskyLink" target="_blank" rel="noopener">post on bluesky ↗</a>
        </div>
        <p class="share-note">x and bluesky open in a new tab with the text filled in; nothing is sent until you press post there. the link carries your picks in the #hash, nothing is stored anywhere.</p>`}
      </div>
    </section>${blindPanel}
    <section class="panel">
      <h3>install your matches</h3>
      <div class="tabs" role="tablist" id="platTabs">${PLATFORMS.map((x) => `<button class="tab" role="tab" data-plat="${x.id}">${x.label}</button>`).join('')}</div>
      <div class="code"><pre id="installPre"></pre><button class="copy" data-copy="install">copy</button></div>
      <h3 style="margin-top:18px">dotfiles snippet</h3>
      <div class="tabs" role="tablist" id="shellTabs">${['zsh', 'bash', 'fish'].map((s) => `<button class="tab" role="tab" data-shell="${s}">${s}</button>`).join('')}</div>
      <div class="code"><pre id="dotPre"></pre><button class="copy" data-copy="dot">copy</button></div>
    </section>
    <section class="panel">
      <h3>${K.length} match${K.length === 1 ? '' : 'es'}</h3>
      <div class="matches">${K.map((t) => `<div class="m-row"><span class="st ${picks.get(t.id) === SUPER ? 's' : 'h'}">${picks.get(t.id) === SUPER ? ICON_STAR : ICON_HEART}</span><span><span class="nm">${esc(t.name)}</span>${t.niche ? ' <span class="bd">blind date</span>' : ''} <span class="rp">replaces ${esc(t.replaces)}</span></span><a href="https://github.com/${esc(t.repo)}" target="_blank" rel="noopener" aria-label="${esc(t.name)} on github (opens github.com in a new tab)">github ↗</a></div>`).join('') || '<p class="fine">no matches. bold.</p>'}</div>
      ${N.length ? `<p class="nopes">left on read: ${N.map((t) => `<s>${esc(t.name)}</s>`).join(' ')}</p>` : ''}
      <p class="share-note">links open github.com in a new tab.</p>
    </section>
    <div class="again">
      <button class="btn" data-deck="quick">swipe again (quick)</button>
      <button class="btn" data-deck="full">speed dating (all ${TOOLS.length})</button>
      ${friendView ? '' : '<button class="btn" id="btnBack">← keep swiping where i left off</button>'}
    </div>`;
  show('results'); syncHearts(picks);

  let plat = guessPlatform(), shell = /Mac/.test(navigator.userAgent) ? 'zsh' : 'zsh';
  const texts = {};
  const paint = () => {
    const ins = installBlock(plat, K), dot = dotfilesBlock(shell, K, plat);
    $('#installPre').innerHTML = ins.html; texts.install = ins.text;
    $('#dotPre').innerHTML = dot.html; texts.dot = dot.text;
    root.querySelectorAll('[data-plat]').forEach((b) => b.setAttribute('aria-selected', b.dataset.plat === plat));
    root.querySelectorAll('[data-shell]').forEach((b) => b.setAttribute('aria-selected', b.dataset.shell === shell));
  };
  root.querySelectorAll('[data-plat]').forEach((b) => (b.onclick = () => { plat = b.dataset.plat; paint(); }));
  root.querySelectorAll('[data-shell]').forEach((b) => (b.onclick = () => { shell = b.dataset.shell; paint(); }));
  root.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = () => copy(texts[b.dataset.copy], b)));
  root.querySelectorAll('[data-deck]').forEach((b) => (b.onclick = () => start(b.dataset.deck)));
  paint();
  const back = $('#btnBack');
  if (back) {
    back.hidden = state.i >= state.deck.length;
    back.onclick = () => { show('swipe'); renderStack(); };
  }

  const blob = await drawShareCard({ persona: { ...p, color: PERSONA_COLOR[p.title] }, liked: K, noped: N, picks, SUPER, site: location.host + location.pathname.replace(/\/$/, ''), name: CONFIG.name, friendView });
  const img = $('#shareImg');
  if (img && blob) img.src = URL.createObjectURL(blob);
  if (friendView) return;

  const text = `my terminal profile: ${p.title} ${p.emoji}\n${p.stats.k} matches, ${p.stats.sup} would-alias, ${p.stats.nope} left on read.\nswipe yours:`;
  $('#xLink').href = 'https://x.com/intent/tweet?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(url);
  $('#xLink').title = 'opens x.com in a new tab';
  $('#bskyLink').href = 'https://bsky.app/intent/compose?text=' + encodeURIComponent(text + ' ' + url);
  $('#bskyLink').title = 'opens bsky.app in a new tab';
  $('#btnCopyLink').onclick = (e) => copy(url, e.currentTarget, 'link copied');
  $('#btnDl').onclick = () => {
    const a = document.createElement('a');
    a.href = img.src; a.download = `${CONFIG.name}-${p.title.replace(/[^a-z0-9]+/gi, '-')}.png`;
    document.body.appendChild(a); a.click(); a.remove();
  };
  const file = blob && new File([blob], `${CONFIG.name}.png`, { type: 'image/png' });
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    const sb = $('#btnShare');
    sb.hidden = false;
    sb.onclick = () => navigator.share({ files: [file], text: text + ' ' + url }).catch(() => {});
  }
}

async function copy(text, btn, done = 'copied') {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch {}
    ta.remove();
  }
  const old = btn.textContent;
  btn.textContent = done; btn.classList.add('ok');
  setTimeout(() => { btn.textContent = old; btn.classList.remove('ok'); }, 1400);
}

// ---------- wiring ----------
function onKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, textarea')) return;
  if (e.key === 'm' || e.key === 'M') { e.preventDefault(); music.toggle(); return; }
  if ($('#view-swipe').hidden) return;
  const k = e.key;
  if (k === 'ArrowRight' || k === 'l') { e.preventDefault(); decide(KEEP); }
  else if (k === 'ArrowLeft' || k === 'h') { e.preventDefault(); decide(NOPE); }
  else if (k === 'ArrowUp' || k === 'k' || k === 's') { e.preventDefault(); decide(SUPER); }
  else if (k === 'z' || k === 'Backspace' || k === 'u') { e.preventDefault(); undo(); }
}

async function main() {
  const res = await fetch('data/tools.json');
  const data = await res.json();
  ALL = data.tools;
  TOOLS = ALL.filter((t) => !t.niche);
  NICHE = ALL.filter((t) => t.niche);
  BY_ID = Object.fromEntries(ALL.map((t) => [t.id, t]));
  document.querySelectorAll('#toolCount, .n-all').forEach((el) => (el.textContent = TOOLS.length));
  $('#srcLink').href = CONFIG.repoUrl;
  $('#srcLink').title = 'opens github.com in a new tab';
  $('#srcLink').target = '_blank';

  const m = location.hash.match(/p=([A-Za-z0-9_-]+)/);
  if (m) state.friend = decodePicks(m[1]);
  bg = mountBackground($('#bg'));
  heart = mountHeart($('#heartCanvas'), { period: HEART_PERIOD, clock: () => music.time(), onBeat: (x, y) => bg.ripple(x, y, { k: 0.7 }) });
  $('#musicBtn').onclick = () => music.toggle();
  syncMusic();

  document.querySelectorAll('[data-deck]').forEach((b) => (b.onclick = () => start(b.dataset.deck)));
  $('#home').onclick = () => renderLanding();
  document.querySelectorAll('[data-win]').forEach((b) => (b.onclick = () => {
    const w = b.dataset.win;
    if (w === 'landing') renderLanding();
    else if (w === 'swipe' && state.i < state.deck.length) { show('swipe'); renderStack(); }
    else if (w === 'results' && state.picks.size) finish();
  }));
  $('#btnNope').onclick = () => decide(NOPE);
  $('#btnKeep').onclick = () => decide(KEEP);
  $('#btnSuper').onclick = () => decide(SUPER);
  $('#btnUndo').onclick = () => undo();
  $('#doneEarly').onclick = () => finish();
  addEventListener('keydown', onKey);

  if (state.friend) renderResults(state.friend, { friendView: true });
  else renderLanding();
}
main();
