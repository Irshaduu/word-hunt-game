/* The pretend evening that plays in the model: friends come in, someone drifts off and comes back, someone talks, Start.
   Nothing in this file goes into the game: there, lobby.js hears all of it from the server. */
const CAST = [
  { name: 'Asha', kind: 'cat', you: true, host: true }, { name: 'Kai', kind: 'bear' }, { name: 'Mina', kind: 'rabbit' }, { name: 'Noor', kind: 'fox' }, { name: 'Theo', kind: 'dog' },
  { name: 'Yuki', kind: 'panda' }, { name: 'Leo', kind: 'lion' }, { name: 'Valentina', kind: 'koala' }, { name: 'Ravi', kind: 'monkey' }, { name: 'Bea', kind: 'frog' },
];
const LINES = ['hiii', 'ready when you are', 'one more round?', 'wait, getting water', 'so close last time!', 'my cat wants to play too', 'who picks first?', 'finally everyone is here', 'let’s go', 'no mercy today'];

class Party {
  constructor(root) {
    this.root = root; this.people = []; this.timers = new Set(); this.busy = false; this.live = false; this.lines = [...LINES];
    root.innerHTML = ROOM.html; root.classList.add('let'); this.view = ROOM.mount(root); this.said = new Said(root, this.view);
    const on = (sel, what, fn) => root.querySelector(sel).addEventListener(what, fn);
    on('[data-start]', 'click', () => { sound.wake(); this.start(); });
    on('[data-invite]', 'click', () => { sound.wake(); this.join(); });
    on('.note', 'click', e => e.currentTarget.classList.toggle('whole'));
    on('form', 'submit', e => { e.preventDefault(); const box = e.target.querySelector('input'), text = box.value.trim(); if (text && this.people[0]) this.say(this.people[0], text); box.value = ''; box.blur(); });
    on('[data-mic]', 'click', e => { const b = e.currentTarget, live = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', live); sound.wake(); sound.tone(live ? 660 : 440, { d: .12 }); if (live && this.people[0]) this.talk(this.people[0], 1800); });
    this.count();
  }
  later(ms, fn) { const t = setTimeout(() => { this.timers.delete(t); fn(); }, ms); this.timers.add(t); }
  quiet() { this.timers.forEach(clearTimeout); this.timers.clear(); }
  count() { const n = this.people.length; this.root.querySelector('[data-start]').disabled = n < 2; this.view.count(n); }

  join(fast) {
    if (this.busy || this.people.length >= CAST.length) return null;
    const p = { ...CAST[this.people.length], gone: false }; this.people.push(p); this.view.add(p, this.people.length - 1, fast);
    if (!p.you) this.said.came(p.name); if (!fast) sound.pop(this.people.length); this.count(); return p;
  }
  away(p) {
    const others = this.people.filter(x => !x.you), asleep = others.filter(x => x.gone); p = p || (asleep.length ? pick(asleep) : pick(others)); if (!p || this.busy) return;
    p.gone = !p.gone; this.view.away(p, p.gone); sound.tone(p.gone ? 392 : 523, { to: p.gone ? 262 : 784, d: .26, v: .08 });
  }
  talk(p, ms) { if (p.gone) return; p.el.classList.add('is-talking'); this.view.talk(p, ms); clearTimeout(p.hush); p.hush = setTimeout(() => p.el.classList.remove('is-talking'), ms); }
  say(p, text) {
    p = p || pick(this.people.filter(x => !x.gone && !x.you)) || this.people[0]; if (!p || this.busy) return;
    if (p.gone) this.away(p); if (!this.lines.length) this.lines = [...LINES]; text = text || this.lines.splice(Math.floor(Math.random() * this.lines.length), 1)[0];
    this.talk(p, 1300); this.said.add(p, text, this.view.say(p)); sound.tone(700, { to: 880, d: .09, v: .06 });
  }
  async start() {
    if (this.busy || this.people.length < 2) return; this.quiet(); this.people.filter(p => p.gone).forEach(p => this.away(p));
    this.said.close(); this.busy = true; this.root.classList.add('is-starting'); await this.view.start(); this.onstart?.(); await wait(900);
    this.clear(); this.root.classList.remove('is-starting'); this.busy = false; if (this.live) this.open();
  }
  clear() { this.quiet(); this.people = []; this.said.clear(); this.view.clear(); this.count(); }

  /* Everyone at once, one quick step at a time: the fullest the room gets. */
  fill() { if (this.busy) return; this.quiet(); const go = () => { if (this.join()) this.later(230, go); else this.later(5000, () => this.idle(0)); }; go(); }
  /* Friends come in one after another, then the room lives on its own until it leaves the screen. */
  open() { this.quiet(); const go = () => { if (this.people.length < 6) { this.join(); this.later(540, go); } else this.later(900, () => this.idle(0)); }; this.later(250, go); }
  idle(k) {
    if (!this.live || this.busy) return; const asleep = this.people.some(p => p.gone);
    [() => this.say(), () => asleep || this.away(), () => this.say(), () => this.people.length < 9 && this.join(), () => asleep && this.away(), () => this.say()][k % 6]();
    this.later(3400 + (k % 2) * 900, () => this.idle(k + 1));
  }
  wakeUp() { if (this.live) return; this.live = true; this.view.resume(); this.root.classList.remove('is-paused'); if (!this.people.length) this.open(); else if (!this.busy) this.later(800, () => this.idle(1)); }
  rest() { if (!this.live) return; this.live = false; if (!this.busy) this.quiet(); this.view.pause(); this.root.classList.add('is-paused'); }
  enter() {}
}
