/* The page around the model: four phones that lead to each other. Only what is on screen plays. Nothing here goes into the game. */
{
  document.body.insertAdjacentHTML('afterbegin', LACE_DEFS);
  const strip = $('.a-strip'), phones = $$('.a-phone'), tabs = $$('.a-tabs button'), NAMES = ['home', 'room', 'game', 'win'];
  let shown = [], due = 0, at = 0;
  const small = () => strip.clientWidth < 561;
  const mark = i => { phones.forEach((p, k) => p.classList.toggle('now', k === i)); tabs.forEach((t, k) => t.setAttribute('aria-current', k === i)); };
  function go(i) {
    at = i; mark(i); const p = phones[i], r = p.getBoundingClientRect();
    if (r.left < 0 || r.right > innerWidth + 1) strip.scrollTo({ left: p.offsetLeft - (parseFloat(getComputedStyle(strip).scrollPaddingLeft) || 0), behavior: still.matches ? 'auto' : 'smooth' });
    setTimeout(() => { watch(); shown[i].enter(); }, small() ? 420 : 160);
  }
  function watch() {
    due = 0;
    phones.forEach((p, i) => {
      const r = $('.a-case', p).getBoundingClientRect(), seen = Math.min(r.right, innerWidth) - Math.max(r.left, 0);
      p.classList.toggle('far', seen <= 0); if (document.hidden || seen <= r.width * .5) return shown[i].rest();
      shown[i].wakeUp(); if (small() && seen > r.width * .8) { at = i; mark(i); }
    });
  }
  /* A phone nobody sees is not drawn at all; while the strip moves, all of them are. */
  const soon = () => { phones.forEach(p => p.classList.remove('far')); if (!due) due = setTimeout(watch, 120); };
  strip.addEventListener('scroll', soon, { passive: true }); addEventListener('resize', soon); document.addEventListener('visibilitychange', () => shown.length && watch());
  tabs.forEach((t, i) => t.addEventListener('click', () => go(i)));
  strip.addEventListener('keydown', e => { const d = e.target === strip && { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); go(clamp(at + d, 0, 3)); } });
  /* How bright the letters are: only the colours change, everyone stays where they are. */
  const tones = $$('[data-tone-pick]'); tones.forEach((b, i) => b.addEventListener('click', () => { document.documentElement.dataset.tone = b.dataset.tonePick; tones.forEach(x => x.setAttribute('aria-pressed', x === b)); sound.wake(); sound.pop(4 - i); }));
  $('[data-fill]').addEventListener('click', () => { sound.wake(); if (at !== 1) go(1); setTimeout(() => shown[1].fill(), 500); });

  // The letters are drawn with Fredoka, so the first one waits for the font (three seconds at most).
  Promise.race([Promise.all([document.fonts.load('700 100px Fredoka'), document.fonts.ready]), wait(3000)]).then(() => {
    shown = [mountHome, root => new Party(root), root => new Hunt(root), mountWin].map((mount, i) => {
      const root = make('<div class="screen is-paused"></div>'); $('.a-glass', phones[i]).append(root); const v = mount(root);
      root.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) { sound.wake(); sound.pop(3); if (b.dataset.go === 'room') shown[1].next = { kind: 'mine' }; go(NAMES.indexOf(b.dataset.go)); } }); return v;
    });
    shown[0].onjoin = code => { shown[1].next = { kind: 'theirs', code }; go(1); }; shown[0].onrobo = () => { sound.wake(); shown[1].next = { kind: 'robo' }; go(1); };
    shown[1].onstart = () => go(2); shown[2].onwin = () => go(3); window.model = shown; watch(); mark(0);
  });
}
