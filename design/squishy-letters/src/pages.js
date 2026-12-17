/* Home, game and winner in the new look. The real pages already have their own scripts (landing_auth.html, game.js):
   take the look and the small movements from here, not the pretend game. */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const CODE = 'KQZ', TEAM = CAST.slice(0, 6).map((p, i) => ({ ...p, i }));
const ph = (name, colour) => `<i class="ph-duotone ph-${name}"${colour ? ` style="color:${colour}"` : ''} aria-hidden="true"></i>`;
const ROBO = '<span class="robo-face" aria-hidden="true"><i></i></span>';
const nameOf = p => p.you ? 'You' : p.name;
const friend = p => laceLetter(p.name[0], CANDY[p.i % CANDY.length], { kind: p.kind, crown: p.host });
const mix = a => { a = [...a]; for (let i = a.length; i--;) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ---------------- Home ---------------- */
/* letter, colour, tilt */
const LOGO = [['W', 0, -9], ['O', 1, 3], ['R', 2, -2], ['D', 3, 7], ['H', 3, -6], ['U', 2, 4], ['N', 0, -3], ['T', 0, 8]];
const DUST = [[10, 14, 5, 0], [88, 17, 6, 3], [18, 52, 4, 2], [92, 46, 4, 1], [6, 38, 4, 3], [80, 57, 5, 0]];
const homePage = () => `<div class="hs">
  <div class="night"></div>
  <div class="dust">${DUST.map(([x, y, s, c]) => `<i style="left:${x}%;top:${y}%;width:${s}px;height:${s}px;background:${CANDY[c][1]};box-shadow:0 0 ${s * 3}px ${CANDY[c][1]}"></i>`).join('')}</div>
  <div class="tops">
    <div><button type="button"><span>${ph('list')}</span>Menu</button></div>
    <div>${[['broadcast', 'Live', '#ff7d7d'], ['globe', 'Ranks', '#69b1ff'], ['users-three', 'Friends', '#43dba8']].map(([i, t, c]) => `<button type="button"><span>${ph(i, c)}</span>${t}</button>`).join('')}<button type="button"><span class="me">${laceLetter('A', CANDY[0], { kind: 'cat' })}</span>Profile</button></div>
  </div>
  <div class="mid">
    <h3 class="logo" aria-label="Word Hunt">${LOGO.map(([c, k, tilt], i) => `<button type="button" tabindex="-1" class="lg" style="--r:${tilt}deg;--i:${i}"><span>${laceLetter(c, CANDY[k])}</span></button>`).join('')}</h3>
    <p class="hello">Welcome back, <b>Asha</b>!<br>Ready to hunt?</p>
    <div class="acts">
      <button type="button" class="jelly-btn" data-go="room">${ph('game-controller')}<span>Create Room</span></button>
      <button type="button" class="lace-btn" style="--c:#ff9a45">${ph('handshake')}<span>Join Room</span></button>
      <button type="button" class="lace-btn" style="--c:#b98aff">${ph('shuffle')}<span>Random match</span></button>
      <button type="button" class="lace-btn" style="--c:#5aabff">${ROBO}<span>Practice <small>with Robo</small></span></button>
    </div>
    <p class="crew">Have fun with your <i>♥</i> Crew<small>In group calls &amp; family gatherings</small></p>
  </div>
</div>`;

function mountHome(root) {
  root.innerHTML = homePage();
  const letters = $$('.lg', root), tune = [523, 587, 659, 784, 659, 784, 880, 1047];
  letters.forEach((b, i) => b.addEventListener('click', () => { sound.wake(); sound.tone(tune[i], { d: .4, v: .12 }); squish(b.firstElementChild, 1.4); }));
  // The eyes follow the finger, 14 times a second at most.
  let finger = null, due = 0;
  const follow = () => { due = 0; for (const b of letters) { const r = b.getBoundingClientRect(); turnEyes($('.look', b), finger.clientX - r.left - r.width / 2, finger.clientY - r.top - r.height / 2); } };
  root.addEventListener('pointermove', e => { finger = e; if (!due) due = setTimeout(follow, 70); });
  const alive = life(root, [
    () => squish(pick($$('.lg span', root)), .7),
    () => pick($$('.dust i', root)).animate([{ opacity: .85, transform: 'none' }, { opacity: .3, transform: 'scale(.7)' }, { opacity: .85, transform: 'none' }], { duration: 1500, easing: 'ease-in-out' }),
  ]);
  return { wakeUp() { root.classList.remove('is-paused'); alive.play(); }, rest() { root.classList.add('is-paused'); alive.stop(); }, enter() {} };
}

/* ---------------- Game ---------------- */
const WORDS = 'apple music window yellow garden river smile happy cloud tiger pocket silver winter ocean bridge candle puzzle rocket summer forest castle pencil guitar mango coffee lemon dream story letter ticket dragon turtle pillow basket button cookie planet island mirror shadow flower thunder monkey market violin camera travel breeze butter circle dinner engine finger golden honey jacket kitten ladder magic napkin orange pepper quick rabbit salmon tunnel umbrella velvet wallet zebra anchor bamboo cactus diamond eagle feather galaxy hammer iceberg jungle kettle lantern mountain noodle olive parrot quiet rainbow sunset teapot unicorn village whisper yogurt zipper brave chess early funny giant house juice kite lucky nest paint robot shell toast'.split(' ');
const TARGETS = ['mango', 'rocket', 'tiger', 'planet', 'kitten', 'lemon', 'magic', 'cookie'];
/* The board's own colours and fonts, as in game/words.py: the board itself doesn't change. */
const INKS = ['#FF6B9D', '#C084FC', '#67E8F9', '#FBBF24', '#34D399', '#FB7185', '#A78BFA', '#38BDF8', '#F59E0B', '#10B981', '#F472B6', '#818CF8', '#22D3EE', '#EAB308', '#6EE7B7', '#E879F9', '#F97316', '#2DD4BF', '#FF8A80', '#B388FF', '#80D8FF', '#FFD180', '#A7FFEB'];
const FACES = ['Fredoka', "'Baloo 2'", "'Bubblegum Sans'", 'Chewy', 'Boogaloo', 'Righteous', 'Nunito'];
function board(target) {
  const words = mix(WORDS.filter(w => w !== target)).slice(0, 70), rows = 20, step = 90 / rows, spots = [];
  for (let r = 0; spots.length < 71; r++) for (const x of r % 2 ? [28, 50, 72] : [18, 39, 61, 82]) if (spots.length < 71) spots.push([x + rand(-4, 4), 4 + r * step + step / 2 + rand(-.3, .3) * step, r]);
  const place = mix(spots), k = place.findIndex(p => p[2] > 1 && p[2] < 8); [place[0], place[k]] = [place[k], place[0]];
  return [target, ...words].map((w, i) => `<button type="button" tabindex="-1" class="arena-word" data-w="${w}" style="left:${place[i][0].toFixed(1)}%;top:${place[i][1].toFixed(1)}%;font-size:${14 + Math.floor(Math.random() * 10)}px;color:${pick(INKS)};font-family:${pick(FACES)},cursive;transform:translate(-50%,-50%) rotate(${Math.round(rand(-25, 25))}deg)">${w}</button>`).join('');
}
const gamePage = () => `<div class="gs">
  <div class="back"></div>
  <div class="gtop"><span class="rm">${ph('magnifying-glass')}${CODE}</span><button type="button" aria-label="Voice">${ph('microphone')}Voice</button><button type="button" aria-label="Exit"><i class="ph-bold ph-x" aria-hidden="true"></i>Exit</button></div>
  <div class="score"></div>
  <div class="ban"><span></span></div>
  <div class="brd"><div class="arena"></div></div>
  <div class="pop"></div><div class="goo"></div><div class="toasts"></div>
</div>`;
const card = p => `<div class="pl"><div class="av"><div class="hop">${friend(p)}</div></div><b class="tm"></b><span class="nm">${esc(nameOf(p))}</span></div>`;
const chosenWord = (word, who) => `<small>${esc(who)} picked</small><div class="wd">${[...word].map((c, i) => `<span style="--i:${i}">${laceLetter(c, CANDY[i % 4], { plain: 1 })}</span>`).join('')}</div><div class="bar"><i></i></div>`;
const goLetters = () => ['G', 'O', '!'].map((c, i) => `<span style="--i:${i}">${laceLetter(c, CANDY[[4, 3, 0][i]], { plain: 1 })}</span>`).join('');
/* The line above the board: an icon and what is happening. */
const LINE = {
  pick: (who, n) => ['hourglass', `${esc(who)} is picking a word… ${n}`], show: word => ['eyes', `Remember <b>${word}</b>`], hunt: word => ['magnifying-glass', `Find <b>${word}</b>!`],
  mine: () => ['confetti', 'You found it!'], over: () => ['sparkle', 'Round over. Next turn…'],
};

/* A pretend round: someone picks, the word shows, everyone hunts. */
class Hunt {
  constructor(root) {
    this.root = root; this.live = false; this.timers = new Set(); this.round = 0; root.innerHTML = gamePage();
    this.team = TEAM.map(p => ({ ...p, el: make(card(p)), found: [3, 4, 2, 2, 3, 1][p.i] })); this.clocks(); $('.score', root).append(...this.team.map(p => p.el));
    this.team.forEach(p => $('.av', p.el).addEventListener('click', () => { sound.wake(); sound.chime(p.i); squish($('.hop', p.el)); }));
    $('.arena', root).addEventListener('click', e => { const w = e.target.closest('.arena-word'); if (w) this.tap(w); });
    this.lay(TARGETS[0]); this.draw(); this.alive = life(root, [], [1600, 3200]);      // the board comes first: up here they only blink, and slowly
  }
  clocks() { this.team.forEach(p => { p.time = [71.4, 64.2, 58.9, 33.5, 80.1, 26.7][p.i]; }); }
  later(ms, fn) { const t = setTimeout(() => { this.timers.delete(t); fn(); }, ms); this.timers.add(t); }
  quiet() { clearInterval(this.tick); this.timers.forEach(clearTimeout); this.timers.clear(); }
  lay(target) { $('.arena', this.root).innerHTML = board(target); }
  /* The cards are made once; after that only what changed is written. */
  draw() {
    for (const p of this.team) {
      const t = $('.tm', p.el), now = p.time.toFixed(1); if (t.textContent !== now) t.textContent = now; t.classList.toggle('low', p.time <= 30);
      p.el.classList.toggle('is-picking', p === this.picker); p.el.classList.toggle('is-found', !!p.hit); p.el.classList.toggle('is-hunting', this.state === 'hunt' && p !== this.picker && !p.hit);
    }
  }
  line(kind, ...a) { const [i, text] = LINE[kind](...a), b = $('.ban', this.root); b.firstElementChild.innerHTML = `${ph(i)}<em>${text}</em>`; b.dataset.k = kind; }
  toast(p, text) { const el = make(`<div class="toast"><span class="ta">${friend(p)}</span><span>${esc(text)}</span></div>`); $('.toasts', this.root).append(el); setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 350); }, 1500); }
  next() {
    if (!this.live) return; this.state = 'pick'; this.word = TARGETS[this.round % TARGETS.length]; this.picker = this.team[1 + this.round % 5]; this.round++; this.team.forEach(p => { p.hit = false; });
    this.lay(this.word); this.draw(); $('.brd', this.root).scrollTop = 0; this.line('pick', this.picker.name, 2); this.later(1000, () => this.line('pick', this.picker.name, 1)); this.later(2000, () => this.show());
  }
  show() {
    this.state = 'show'; this.line('show', this.word); const p = $('.pop', this.root); p.innerHTML = chosenWord(this.word, this.picker.name); p.classList.add('on');
    sound.tone(800, { d: .12, v: .08 }); sound.tone(1200, { d: .2, v: .08, at: .15 }); this.later(3200, () => { p.classList.remove('on'); this.hunt(); });
  }
  hunt() {
    const g = $('.goo', this.root); g.innerHTML = goLetters(); g.classList.add('on'); this.later(800, () => g.classList.remove('on')); sound.chime(4); sound.chime(7);
    this.state = 'hunt'; this.line('hunt', this.word); this.draw(); let last = this.t0 = performance.now();
    this.tick = setInterval(() => { const now = performance.now(), dt = (now - last) / 1000; last = now; for (const p of this.team) if (p !== this.picker && !p.hit) p.time = Math.max(5, p.time - dt); this.draw(); }, 100);
    mix(this.team.filter(p => !p.you && p !== this.picker)).slice(0, 3).forEach((p, i) => this.later(3600 + i * 2300 + rand(0, 900), () => this.hit(p)));
    this.later(6500, () => { if (this.state === 'hunt') this.mark('hint'); }); this.later(15000, () => this.end());
  }
  hit(p) {
    if (this.state !== 'hunt' || p.hit) return; p.hit = true; p.found++; const s = ((performance.now() - this.t0) / 1000).toFixed(1);
    this.toast(p, p.you ? `You found it! ${s}s` : `${p.name} found it! ${s}s`); this.draw(); squish($('.hop', p.el), 1.4); sound.chime(p.i + 2);
  }
  mark(c) { $(`[data-w="${this.word}"]`, this.root)?.classList.add(c); }
  tap(w) {
    if (this.state !== 'hunt' || this.team[0].hit) return; sound.wake();
    if (w.dataset.w !== this.word) { const t = w.style.transform; w.animate([{ transform: t }, { transform: t + ' translateX(-5px)' }, { transform: t + ' translateX(5px)' }, { transform: t }], { duration: 220 }); sound.tone(200, { d: .1, v: .06 }); return; }
    this.hit(this.team[0]); this.mark('found'); this.line('mine'); sound.chime(6); sound.chime(9); this.later(1500, () => { this.end(); this.onwin?.(); });
  }
  end() { this.quiet(); if (this.state === 'hunt') { this.state = 'over'; this.line('over'); this.draw(); } this.later(1900, () => this.next()); }
  wakeUp() { if (this.live) return; this.live = true; this.root.classList.remove('is-paused'); this.alive.play(); this.clocks(); this.next(); }
  rest() { if (!this.live) return; this.live = false; this.alive.stop(); this.quiet(); $$('.pop,.goo', this.root).forEach(x => x.classList.remove('on')); this.root.classList.add('is-paused'); }
  enter() { this.rest(); this.round = 0; this.wakeUp(); }
}

/* ---------------- Winner ---------------- */
const ENDS = [[0, 7], [1, 6], [2, 5], [4, 4], [3, 3], [5, 1]].map(([k, words]) => ({ ...TEAM[k], words }));
const RANK = ['🥇', '🥈', '🥉', '🥚', '🩲', '💩'];
const FLOWER = c => `<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="${c}">${[0, 72, 144, 216, 288].map(a => `<circle cx="${(12 + Math.sin(a / 57.3) * 6).toFixed(1)}" cy="${(12 - Math.cos(a / 57.3) * 6).toFixed(1)}" r="4.8"/>`).join('')}</g><circle cx="12" cy="12" r="3.6" fill="#fff6c9"/></svg>`;
const podium = k => { const p = ENDS[k], c = CANDY[p.i]; return `<div class="st p${k + 1}" style="--a:${c[2]};--b:${c[1]};--d:${c[0]}"><div class="hero">${laceLetter(p.name[0], c, { kind: p.kind, crown: !k })}</div><div class="block"><b>${k + 1}</b><span>${esc(nameOf(p))}</span><small>${p.words} words</small></div></div>`; };
const winPage = () => `<div class="ws">
  <div class="night"></div>
  <div class="conf">${Array.from({ length: 24 }, (_, i) => `<i style="left:${rand(0, 98)}%;width:${rand(11, 21)}px;animation-duration:${rand(5, 9)}s;animation-delay:${rand(-4, 3)}s">${FLOWER(CANDY[i % 6][2])}</i>`).join('')}</div>
  <button type="button" class="snd l" aria-label="Airhorn">${ph('megaphone')}</button><button type="button" class="snd r" aria-label="Clap">${ph('hands-clapping')}</button>
  <h3>Asha wins!</h3><p class="left">12.6 seconds left</p>
  <div class="podium">${[1, 0, 2].map(podium).join('')}</div>
  <ol class="rest">${ENDS.slice(3).map((p, k) => `<li><span class="jk">${RANK[k + 3]}</span><b>${esc(nameOf(p))}</b><span>${p.words} ${p.words === 1 ? 'word' : 'words'}</span></li>`).join('')}</ol>
  <div class="after"><button type="button" class="lace-btn" data-go="home">${ph('house')}Home</button><button type="button" class="jelly-btn" data-go="room">${ph('arrows-clockwise')}Play again</button></div>
</div>`;

function mountWin(root) {
  root.innerHTML = winPage();
  // The hop is on .hero and the squash on the drawing inside it: two animations on one element would run on the page's own thread.
  $$('.hero', root).forEach((h, i) => h.addEventListener('click', () => { sound.wake(); sound.chime(i * 2 + 3); squish($('.animal', h), 1.3); }));
  $('.snd.l', root).addEventListener('click', () => { sound.wake(); [0, .16, .32].forEach(a => sound.tone(466, { type: 'sawtooth', d: a > .3 ? .5 : .13, v: .07, at: a })); });
  $('.snd.r', root).addEventListener('click', () => { sound.wake(); for (let i = 0; i < 9; i++) sound.hush({ at: i * .07, d: .05, f: 1500, v: .12 }); });
  const alive = life(root, [() => squish(pick($$('.hero .animal', root)), .9)]);
  return {
    wakeUp() { root.classList.remove('is-paused'); alive.play(); }, rest() { root.classList.add('is-paused'); alive.stop(); },
    enter() { mountAgain(root); [523, 659, 784, 1047].forEach((f, i) => sound.tone(f, { at: i * .09, d: .5, v: .09 })); },
  };
}
/* The flowers fall twice and are gone; coming back to the page lets them fall again. */
function mountAgain(root) { for (const a of $('.conf', root).getAnimations({ subtree: true })) { a.cancel(); a.play(); } }
