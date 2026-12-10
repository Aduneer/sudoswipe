// Quiet background music, made in code like the launch video's soundtrack: no samples, no audio files, nothing
// downloaded. The first time it plays, a 32-bar loop (about 74 s) is synthesised in the browser, then it loops with
// no seam; the reverb runs live on top, so its tail carries over the loop point too. Same chords as the video (Dm9, G13, Cmaj9, A7), slowed down to a late-night 104 BPM, with a
// heartbeat on beats 1 and 3 that the ASCII heart on the landing page beats along with.

const BPM = 104, B = 60 / BPM, S16 = B / 4, BARS = 32, SR = 32000, TAIL = 3; // 32 kHz: nothing in here goes above 14 kHz
export const HEART_PERIOD = 2 * B; // one lub-dub every half bar
const DUB = 0.16; // seconds from lub to dub; the heart's second, smaller pulse sits here too
const LOOP_N = Math.round(BARS * 16 * S16 * SR);
const LEVEL = 0.385; // fixed output level, measured: -27 LUFS, peaks near -12 dBFS. Quiet next to anything else you play
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const N = (s) => { const m = /^([A-G])(#|b)?(\d)$/.exec(s); return 12 * (+m[3] + 1) + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); };
function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const SWING = 0.1; // odd 16ths land 10% of a 16th late
const at = (bar, step) => (bar * 16 + step) * S16 + (step % 2 ? SWING * S16 : 0);

// ---------- the score ----------
const CHORDS = [ // one per two bars; the bass plays the root, the piano the rest
  { root: 'D2', ep: ['F3', 'A3', 'C4', 'E4'] }, // Dm9
  { root: 'G1', ep: ['F3', 'B3', 'E4', 'A4'] }, // G13
  { root: 'C2', ep: ['E3', 'G3', 'B3', 'D4'] }, // Cmaj9
  { root: 'A1', ep: ['G3', 'C#4', 'F4', 'A4'] }, // A7(b13)
].map((c) => ({ root: N(c.root), ep: c.ep.map(N) }));
const chordAt = (bar) => CHORDS[Math.floor(bar / 2) % 4];
// a: heart and piano · b: bass and hats come in · c: bells and pad · d: everything thins out back into a
const EP_PAT = { // two bars of [16th step, length in 16ths, velocity]
  sparse: [[0, 12, 0.8], [14, 2, 0.35], [22, 8, 0.6]],
  groove: [[0, 6, 0.8], [6, 2, 0.4], [10, 4, 0.55], [16, 4, 0.7], [22, 2, 0.4], [26, 5, 0.6]],
};
const BASS_PAT = [[0, 0, 6, 1], [10, 0, 3, 0.6], [16, 0, 5, 0.85], [22, 7, 2, 0.5], [28, 12, 3, 0.45]]; // [step, semitones, length, velocity]
const BELLS = [ // [bar, 16th step, note, velocity]: a call over each chord in section c, and its echo near the end
  [16, 0, 'A4'], [16, 3, 'C5'], [16, 6, 'E5'], [16, 10, 'D5'],
  [18, 0, 'B4'], [18, 3, 'D5'], [18, 6, 'F5'], [18, 10, 'E5'],
  [20, 0, 'G4'], [20, 3, 'B4'], [20, 6, 'D5'], [20, 10, 'E5'],
  [22, 0, 'C#5'], [22, 3, 'E5'], [22, 6, 'G5'], [22, 10, 'F5'], [23, 0, 'E5'],
  [28, 0, 'A4', 0.6], [28, 3, 'C5', 0.5], [28, 6, 'E5', 0.4],
];
const EP_CUTOFF = [[0, 650], [8, 1100], [16, 2000], [20, 2600], [24, 1800], [32, 650]]; // [bar, Hz]: the filter breathes once per loop

// ---------- instruments ----------
function env(g, t, peak, a, tc) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setTargetAtTime(0, t + a, tc); }
const tanhCurve = (k) => { const c = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); } return c; };
/** The reverb's impulse response: decaying stereo noise, the same every time. Built for whatever rate `ac` runs at. */
export function reverbIR(ac, secs = 2.8) {
  const r = rng(99), sr = ac.sampleRate, n = Math.floor(sr * secs), buf = ac.createBuffer(2, n, sr), fade = Math.round(sr * 0.009);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (r() * 2 - 1) * (1 - i / n) ** 3.4 * (i < fade ? i / fade : 1); }
  return buf;
}
function delay(ac, out, time, fb) {
  const inp = ac.createGain(), d = ac.createDelay(2), f = ac.createGain(), lp = ac.createBiquadFilter(), p = ac.createStereoPanner();
  d.delayTime.value = time; f.gain.value = fb; lp.type = 'lowpass'; lp.frequency.value = 2400; p.pan.value = 0.35;
  inp.connect(d).connect(lp).connect(f).connect(d); lp.connect(p).connect(out);
  return inp;
}
function epNote(ac, dest, t, m, len, vel, pan) { // FM electric piano: a sine bent by a sine, with a short metallic tine on the attack
  const f = hz(m), car = ac.createOscillator(), mod = ac.createOscillator(), mg = ac.createGain(), tine = ac.createOscillator(), tg = ac.createGain(), amp = ac.createGain(), p = ac.createStereoPanner();
  car.frequency.value = f; mod.frequency.value = f; tine.frequency.value = f * 14;
  mg.gain.setValueAtTime(f * (0.7 + 1.6 * vel), t); mg.gain.exponentialRampToValueAtTime(f * 0.18, t + 1.1);
  tg.gain.setValueAtTime(f * 1.1 * vel, t); tg.gain.exponentialRampToValueAtTime(f * 0.01, t + 0.03);
  mod.connect(mg).connect(car.frequency); tine.connect(tg).connect(car.frequency);
  const end = t + len;
  amp.gain.setValueAtTime(0, t); amp.gain.linearRampToValueAtTime(vel * 0.2, t + 0.004); amp.gain.setTargetAtTime(vel * 0.08, t + 0.004, 0.7); amp.gain.setTargetAtTime(0, end, 0.08);
  p.pan.value = pan; car.connect(amp).connect(p).connect(dest);
  for (const o of [car, mod, tine]) { o.start(t); o.stop(end + 0.6); }
}
function bellNote(ac, dest, t, m, vel, pan) {
  const f = hz(m), car = ac.createOscillator(), mod = ac.createOscillator(), mg = ac.createGain(), amp = ac.createGain(), p = ac.createStereoPanner();
  car.frequency.value = f; mod.frequency.value = f * 3.5;
  mg.gain.setValueAtTime(f * 3.2 * vel, t); mg.gain.exponentialRampToValueAtTime(f * 0.04, t + 0.6);
  mod.connect(mg).connect(car.frequency); env(amp, t, vel * 0.16, 0.002, 0.22);
  p.pan.value = pan; car.connect(amp).connect(p).connect(dest);
  for (const o of [car, mod]) { o.start(t); o.stop(t + 1.6); }
}
function heartbeat(ac, dest, t, dub, noise) { // a low thump with a little body up top so laptop speakers still say "heartbeat"
  const o = ac.createOscillator(), g = ac.createGain(), lp = ac.createBiquadFilter(), sh = ac.createWaveShaper();
  o.frequency.setValueAtTime(dub ? 96 : 80, t); o.frequency.exponentialRampToValueAtTime(dub ? 62 : 52, t + 0.12);
  lp.type = 'lowpass'; lp.frequency.value = 320; sh.curve = tanhCurve(2.2); env(g, t, dub ? 0.6 : 0.9, 0.006, dub ? 0.055 : 0.075);
  o.connect(g).connect(sh).connect(lp).connect(dest); o.start(t); o.stop(t + 0.5);
  const n = ac.createBufferSource(), nl = ac.createBiquadFilter(), ng = ac.createGain(); n.buffer = noise; nl.type = 'lowpass'; nl.frequency.value = 180;
  env(ng, t, dub ? 0.35 : 0.5, 0.004, 0.03); n.connect(nl).connect(ng).connect(dest); n.start(t, 0.5); n.stop(t + 0.2);
}
function hat(ac, dest, t, vel, metal) { // six detuned squares through a band-pass, the 808 way, kept short and soft
  const s = ac.createBufferSource(), bp = ac.createBiquadFilter(), hp = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = metal; bp.type = 'bandpass'; bp.frequency.value = 9800; bp.Q.value = 0.9; hp.type = 'highpass'; hp.frequency.value = 6800;
  env(g, t, vel, 0.0008, 0.014); s.connect(bp).connect(hp).connect(g).connect(dest); s.start(t); s.stop(t + 0.1);
}

function bassNote(ac, dest, t, m, len, vel) { // a sine pushed into a soft clip, so its overtones carry on small speakers
  const o = ac.createOscillator(), g = ac.createGain(), sh = ac.createWaveShaper(), lp = ac.createBiquadFilter(), end = t + len;
  o.frequency.value = hz(m); sh.curve = tanhCurve(1.6); lp.type = 'lowpass'; lp.frequency.value = 420;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5 * vel, t + 0.01); g.gain.setTargetAtTime(0.32 * vel, t + 0.01, 0.2); g.gain.setTargetAtTime(0, end, 0.03);
  o.connect(g).connect(sh).connect(lp).connect(dest); o.start(t); o.stop(end + 0.2);
}
function padChord(ac, dest, ms, len) { // two detuned saws per note, slow in and out
  for (const m of ms) for (const det of [-8, 8]) {
    const o = ac.createOscillator(), g = ac.createGain(), p = ac.createStereoPanner(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det;
    g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(0.022, 1.2); g.gain.setValueAtTime(0.022, len - 0.2); g.gain.linearRampToValueAtTime(0, len + 0.8);
    p.pan.value = det < 0 ? -0.5 : 0.5; o.connect(g).connect(p).connect(dest); o.start(0); o.stop(len + 0.9);
  }
}
function noiseBuf(ac, secs, seed) { const r = rng(seed), b = ac.createBuffer(1, Math.floor(SR * secs), SR), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1; return b; }
function metalBuf(ac) {
  const b = ac.createBuffer(1, Math.floor(SR * 0.12), SR), d = b.getChannelData(0), fs = [205.3, 304.4, 369.6, 522.7, 540, 800].map((f) => f * 1.6);
  for (let i = 0; i < d.length; i++) { let s = 0; for (const f of fs) s += Math.sin(2 * Math.PI * f * (i / SR) + f) > 0 ? 1 : -1; d[i] = s / 6; }
  return b;
}

// Every distinct sound (one chord stab, one bass note, one heartbeat) is synthesised once, in its own small offline
// context, and copied in plain JS to everywhere it plays. Only the piano's filter and the bells' echo then run over
// the whole loop, and the reverb runs live while it plays. One big graph with every note in it took 13 s to render.
const TOTAL = LOOP_N + TAIL * SR;
const MIX = { ep: 1, bass: 0.13, heart: 0.126, hats: 4.7, bells: 1.9, pad: 0.82 }; // stem levels: the piano leads, bells 3 dB under it in c, bass and heart 5 to 6 dB under, pad and hats far back
function oneShot(secs, channels, build) { const ac = new OfflineAudioContext(channels, Math.ceil(secs * SR), SR); build(ac, ac.destination); return ac.startRendering(); }
function place(stem, buf, t, g) {
  const i0 = Math.round(t * SR);
  for (let ch = 0; ch < 2; ch++) {
    const s = buf.getChannelData(Math.min(ch, buf.numberOfChannels - 1)), d = stem[ch], n = Math.min(s.length, d.length - i0);
    for (let i = 0; i < n; i++) d[i0 + i] += s[i] * g;
  }
}

/** Renders the loop: { dry } (stereo) and { send } (mono, what goes into the reverb), each exactly 32 bars.
 *  `only` solos one stem, for measuring. */
export async function renderLoop({ only = null } = {}) {
  const r = rng(52), hum = (s) => (r() - 0.5) * s; // small timing and level drift, so it sounds played
  const jobs = new Map(), events = []; // events: [stem, sound, time, gain]
  const sound = (key, secs, channels, build) => { if (!jobs.has(key)) jobs.set(key, () => oneShot(secs, channels, build)); return key; };

  // piano: sparse in a and d, a soft groove in b and c
  for (let bar = 0; bar < BARS; bar += 2) {
    const ci = Math.floor(bar / 2) % 4, ch = CHORDS[ci], name = bar < 8 || bar >= 24 ? 'sparse' : 'groove';
    EP_PAT[name].forEach(([s, len, vel], k) => {
      const L = len * S16 * 0.95;
      const key = sound(`ep${ci}${name}${k}`, L + 0.75, 2, (ac, out) => ch.ep.forEach((m, i) => epNote(ac, out, i * 0.006, m, L, vel * (i === 3 ? 1 : 0.82), (i / 3 - 0.5) * 0.5)));
      events.push(['ep', key, Math.max(0, at(bar, s) + hum(0.012)), 1 + hum(0.2)]);
    });
  }
  // bass, bars 4 to 27
  for (let bar = 4; bar < 28; bar += 2) BASS_PAT.forEach(([s, semi, len, vel], k) => {
    const m = chordAt(bar).root + semi, L = len * S16 * 0.9;
    events.push(['bass', sound(`b${m}.${k}`, L + 0.25, 1, (ac, out) => bassNote(ac, out, 0, m, L, vel)), at(bar, s) + hum(0.008), 1]);
  });
  // the heartbeat, all the way through: lub on beats 1 and 3, dub just after
  const lub = sound('lub', 0.5, 1, (ac, out) => heartbeat(ac, out, 0, false, noiseBuf(ac, 1, 5)));
  const dub = sound('dub', 0.5, 1, (ac, out) => heartbeat(ac, out, 0, true, noiseBuf(ac, 1, 6)));
  for (let k = 0; k < BARS * 2; k++) events.push(['heart', lub, k * HEART_PERIOD, 1], ['heart', dub, k * HEART_PERIOD + DUB, 1]);
  // hats on the off-beats, bars 8 to 23
  const h = sound('hat', 0.1, 1, (ac, out) => hat(ac, out, 0, 1, metalBuf(ac)));
  for (let bar = 8; bar < 24; bar++) for (let s = 2; s < 16; s += 4) {
    events.push(['hats', h, at(bar, s) + hum(0.006), (s === 6 || s === 14 ? 0.26 : 0.2) + hum(0.04)]);
    if (s === 14 && r() < 0.5) events.push(['hats', h, at(bar, 15), 0.09]);
  }
  // bells: section c, and an echo of the first call at bar 28
  for (const [bar, s, n, v = 0.8] of BELLS) {
    const pan = Math.round(Math.sin(bar + s) * 4) / 10;
    events.push(['bells', sound(`bell${n}${v}${pan}`, 1.6, 2, (ac, out) => bellNote(ac, out, 0, N(n), v, pan)), at(bar, s) + hum(0.006), 1]);
  }
  // pad, an octave up, bars 16 to 27
  for (let bar = 16; bar < 28; bar += 2) {
    const ci = Math.floor(bar / 2) % 4, len = 32 * S16;
    events.push(['pad', sound(`pad${ci}`, len + 1, 2, (ac, out) => padChord(ac, out, CHORDS[ci].ep.map((m) => m + 12), len)), at(bar, 0), 1]);
  }

  const bufs = new Map(), keys = [...jobs.keys()];
  for (let i = 0; i < keys.length; i += 12) { const part = keys.slice(i, i + 12), done = await Promise.all(part.map((k) => jobs.get(k)())); part.forEach((k, j) => bufs.set(k, done[j])); }
  const stems = {};
  for (const name in MIX) stems[name] = [new Float32Array(TOTAL), new Float32Array(TOTAL)];
  for (const [stem, key, t, g] of events) place(stems[stem], bufs.get(key), t, g);

  // the one pass over the whole loop: the piano's filter and the bells' echo. Channels 0 and 1 are the dry mix,
  // channel 2 the reverb send.
  const ac = new OfflineAudioContext(3, TOTAL, SR), merge = ac.createChannelMerger(3), split = ac.createChannelSplitter(2);
  const dry = ac.createGain(), send = ac.createGain();
  merge.connect(ac.destination); dry.connect(split); split.connect(merge, 0, 0); split.connect(merge, 1, 1);
  send.channelCount = 1; send.channelCountMode = 'explicit'; send.connect(merge, 0, 2);
  const feed = (name) => {
    const b = ac.createBuffer(2, TOTAL, SR), s = ac.createBufferSource(), g = ac.createGain();
    b.copyToChannel(stems[name][0], 0); b.copyToChannel(stems[name][1], 1);
    s.buffer = b; g.gain.value = only && only !== name ? 0 : MIX[name]; s.connect(g); s.start(0); return g;
  };
  const sendOf = (node, level) => { const g = ac.createGain(); g.gain.value = level; node.connect(g).connect(send); };
  const lp = ac.createBiquadFilter(); // the piano's low-pass opens and closes once per loop
  lp.type = 'lowpass'; lp.Q.value = 2.2; lp.frequency.setValueAtTime(EP_CUTOFF[0][1], 0);
  for (const [bar, f] of EP_CUTOFF.slice(1)) lp.frequency.exponentialRampToValueAtTime(f, bar * 16 * S16);
  feed('ep').connect(lp).connect(dry); sendOf(lp, 0.32);
  feed('bass').connect(dry); feed('heart').connect(dry); feed('hats').connect(dry);
  const bl = feed('bells'), echo = delay(ac, dry, 3 * S16, 0.36); // dotted-eighth echo
  bl.connect(dry); sendOf(bl, 0.5); const es = ac.createGain(); es.gain.value = 0.42; bl.connect(es).connect(echo);
  const plp = ac.createBiquadFilter(); plp.type = 'lowpass'; plp.frequency.value = 1100;
  feed('pad').connect(plp).connect(dry); sendOf(plp, 0.5);

  const rendered = await ac.startRendering();
  // fold the tail (the last notes ringing out, the echoes) back onto the start, so bar 32 flows into bar 1
  const out = { dry: ac.createBuffer(2, LOOP_N, SR), send: ac.createBuffer(1, LOOP_N, SR) };
  [[0, out.dry, 0], [1, out.dry, 1], [2, out.send, 0]].forEach(([from, buf, to]) => {
    const d = rendered.getChannelData(from), o = buf.getChannelData(to);
    for (let i = 0; i < LOOP_N; i++) o[i] = d[i] * LEVEL;
    for (let i = 0; i < TAIL * SR; i++) o[i] += d[LOOP_N + i] * LEVEL;
  });
  return out;
}

// ---------- the player ----------
const KEY = 'sudoswipe:music'; // only ever holds "off", and only after you mute; it never leaves your browser
const savedOff = () => { try { return localStorage.getItem(KEY) === 'off'; } catch { return false; } };
const saveOff = (off) => { try { off ? localStorage.setItem(KEY, 'off') : localStorage.removeItem(KEY); } catch { /* private mode */ } };

/** The music player. state: 'off' (silent) · 'loading' (synthesising the loop) · 'on' (playing). */
export function createMusic({ onChange = () => {} } = {}) {
  let ctx = null, gain = null, analyser = null, src = null, startAt = 0, loop = null, rendering = null, want = false;
  const m = { state: 'off', muted: savedOff() };
  const set = (s) => { if (m.state !== s) { m.state = s; onChange(m); } };
  const fade = (to, secs) => { const t = ctx.currentTime; gain.gain.cancelScheduledValues(t); gain.gain.setValueAtTime(gain.gain.value, t); gain.gain.linearRampToValueAtTime(to, t + secs); };

  async function play() { // the first call has to come from a click or a key press: browsers only allow sound after one
    want = true; m.muted = false; saveOff(false);
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      ctx = new AC(); gain = ctx.createGain(); gain.gain.value = 0; analyser = ctx.createAnalyser();
      analyser.fftSize = 512; analyser.smoothingTimeConstant = 0.6;
      gain.connect(analyser); analyser.connect(ctx.destination);
    }
    const resumed = ctx.resume();
    if (!loop) { set('loading'); loop = await (rendering ||= renderLoop()); }
    await resumed;
    if (!want) return;
    if (!src) { // the dry loop, and the reverb send looping through a live reverb, started on the same sample
      const wet = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), conv = ctx.createConvolver();
      src = ctx.createBufferSource(); src.buffer = loop.dry; wet.buffer = loop.send; src.loop = wet.loop = true;
      hp.type = 'highpass'; hp.frequency.value = 300; conv.buffer = reverbIR(ctx);
      src.connect(gain); wet.connect(hp).connect(conv).connect(gain);
      startAt = ctx.currentTime + 0.1; src.start(startAt); wet.start(startAt);
    }
    fade(1, src && ctx.currentTime - startAt < 1 ? 4 : 1.2); // fade in slowly the first time
    set('on');
  }
  function stop({ remember = true } = {}) {
    want = false; if (remember) { m.muted = true; saveOff(true); }
    if (!ctx) { set('off'); return; }
    fade(0, 0.35); set('off');
    setTimeout(() => { if (!want && ctx.state === 'running') ctx.suspend(); }, 400);
  }
  // pause in a background tab, pick up again when you come back
  document.addEventListener('visibilitychange', () => {
    if (!ctx || !src) return;
    if (document.hidden) { if (want) { fade(0, 0.2); setTimeout(() => document.hidden && ctx.suspend(), 250); } }
    else if (want) { ctx.resume().then(() => fade(1, 0.8)); }
  });

  m.toggle = () => (m.state === 'off' ? play() : stop());
  /** Starts the music unless you muted it before. Call it from a click (starting a deck). */
  m.autoStart = () => { if (!m.muted && m.state === 'off') play(); };
  /** Seconds into the loop as you hear it now, or null when nothing is playing. */
  m.time = () => {
    if (m.state !== 'on' || !ctx || ctx.state !== 'running') return null;
    let now = ctx.currentTime - (ctx.outputLatency || 0) - (ctx.baseLatency || 0);
    if (ctx.getOutputTimestamp) { const ts = ctx.getOutputTimestamp(); if (ts.contextTime) now = ts.contextTime + (performance.now() - ts.performanceTime) / 1000; }
    return now < startAt ? null : (now - startAt) % (LOOP_N / SR);
  };
  /** Three levels, 0 to 1: low (heart, bass), mid (piano), high (hats, bells). Each band's range is measured on the loop. */
  const bins = new Float32Array(256), BANDS = [[1, 3, -58, -42], [3, 12, -62, -46], [24, 80, -110, -75]];
  m.levels = () => {
    if (!analyser || m.state !== 'on') return [0, 0, 0];
    analyser.getFloatFrequencyData(bins);
    return BANDS.map(([a, z, lo, hi]) => {
      let e = 0; for (let i = a; i < z; i++) e += 10 ** (bins[i] / 10);
      return Math.max(0, Math.min(1, (10 * Math.log10(e / (z - a) + 1e-30) - lo) / (hi - lo)));
    });
  };
  return m;
}
