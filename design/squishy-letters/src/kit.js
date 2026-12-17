/* Small helpers, sounds made in code (no files), the one timer that keeps a page alive, the squash, and the icons. */
const still = matchMedia('(prefers-reduced-motion: reduce)');
const rand = (a, b) => a + Math.random() * (b - a);
const pick = list => list[Math.floor(Math.random() * list.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const make = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const wait = ms => new Promise(r => setTimeout(r, ms));


/* Sounds only play within a few seconds of a touch, so a phone lying on the table stays quiet. */
const sound = {
  on: true, ctx: null, until: 0,
  wake() { this.until = performance.now() + 3600; try { this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)(); if (this.ctx.state === 'suspended') this.ctx.resume(); } catch (e) { this.ctx = null; } },
  off() { return !this.on || !this.ctx || this.ctx.state !== 'running' || performance.now() > this.until; },
  tone(f, o = {}) {
    if (this.off()) return;
    const c = this.ctx, t = c.currentTime + (o.at || 0), osc = c.createOscillator(), g = c.createGain(), d = o.d || .22;
    osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(f, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + d);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(o.v || .12, t + (o.a || .008)); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    osc.connect(g).connect(c.destination); osc.start(t); osc.stop(t + d + .02);
  },
  hush(o = {}) {
    if (this.off()) return;
    const c = this.ctx, d = o.d || .4, t = c.currentTime + (o.at || 0), b = c.createBuffer(1, c.sampleRate * d, c.sampleRate), x = b.getChannelData(0);
    for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = b;
    f.type = 'bandpass'; f.Q.value = o.q || .8; f.frequency.setValueAtTime(o.f || 900, t); f.frequency.exponentialRampToValueAtTime(o.to || o.f || 900, t + d);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(o.v || .1, t + d * .3); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    s.connect(f).connect(g).connect(c.destination); s.start(t);
  },
  pop(n = 0) { this.tone(340 + n * 46, { to: 720 + n * 60, d: .11, v: .13 }); },
  boop() { this.tone(rand(460, 560), { to: 240, d: .16, v: .13, type: 'triangle' }); },
  chime(n = 0) { const s = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760][n % 10]; this.tone(s, { d: .7, v: .08 }); this.tone(s * 2, { d: .45, v: .03 }); },
};

/* What makes a page feel alive while nothing happens: one small thing at a time (a blink, or one of `extra`),
   from a single timer, and only while the page is on screen. Between two of them nothing runs at all.
   `every`: the shortest and longest pause between two of them, in milliseconds. */
function life(root, extra = [], every = [350, 1000]) {
  let timer = 0;
  const blink = () => {
    const a = pick([...root.querySelectorAll('.animal')].filter(x => x.querySelector('.open') && !x.closest('.is-away')));
    if (a) { a.classList.add('is-blink'); setTimeout(() => a.classList.remove('is-blink'), 130); }
  };
  const beat = () => { timer = setTimeout(beat, rand(...every)); (extra.length && Math.random() < .35 ? pick(extra) : blink)(); };
  return { play() { if (!timer && !still.matches) timer = setTimeout(beat, 900); }, stop() { clearTimeout(timer); timer = 0; } };
}

/* Squash something like a soft toy. */
function squish(el, amount = 1) {
  if (!el || still.matches) return;
  const a = .16 * amount;
  el.animate([
    { transform: 'scale(1,1)' }, { transform: `scale(${1 + a},${1 - a})`, offset: .22 },
    { transform: `scale(${1 - a * .62},${1 + a * .62})`, offset: .46 }, { transform: `scale(${1 + a * .3},${1 - a * .3})`, offset: .7 }, { transform: 'scale(1,1)' },
  ], { duration: 520, easing: 'ease-out' });
}

/* Copy some text. The old way also works where the new one is not allowed. */
function copyText(text) {
  const old = () => { const t = make('<textarea style="position:fixed;top:0;opacity:0;font-size:16px"></textarea>'); t.value = text; document.body.append(t); t.select(); try { document.execCommand('copy'); } catch (e) { /* nothing more to try */ } t.remove(); };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).catch(old); else old();
}

const ICON = {
  leave: '<path d="M14 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8M10 12h11M17.500 8l4 4l-4 4"/>',
  invite: '<circle cx="9.5" cy="8" r="3.6"/><path d="M3 19.5c.6-3.6 3.1-5.5 6.5-5.5s5.9 1.9 6.5 5.5M19 7.5v6M16 10.5h6"/>',
  copy: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="3"/><path d="M15.5 8.5V7A2.5 2.5 0 0 0 13 4.5H7A2.5 2.5 0 0 0 4.5 7v6A2.5 2.5 0 0 0 7 15.5h1.5"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  pin: '<path d="M8.5 4h7l-1 6l3.5 3.5H6L9.5 10ZM12 13.5V20"/>',
  send: '<path d="M12 19V5.5M6 11.5l6-6l6 6"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  more: '<path d="M6 9.500l6 6l6-6"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>',
};
const icon = (name, w = 2.2) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`;
