/**
 * The end of the game: the top three on their jellies, two buttons to make noise, everyone else
 * with their funny ranks, and what next (templates/game/game.html, #win).
 *
 * Everything that moves here comes to an end: the winners hop a few times, the flowers fall
 * twice. After that only a blink or a small squash now and then.
 */
(function () {
    'use strict';

    const { badgeOf, esc, life, lookOf, make, person, pick, rand, sound, squish, still } = WordHuntLetters;
    const get = id => document.getElementById(id);

    const RANKS = ['🥇', '🥈', '🥉', '🥚', '🩲', '💩'];        // and 💩 for everyone after
    const LOUD = 0.5;                                         // the clap is loud as it is
    const NOISE = { airhorn: '🦆', clap: '👏' };               // the duck kept the name that the air horn had on the server
    const REST = 2000;                                        // consumers.py: one sound every two seconds
    const FLOWERS = 24;
    const FLOWERS_AFTER = 350;                                // once the winners stand there
    const COLOURS = ['pink', 'peach', 'grape', 'sky', 'mint', 'honey'];

    const inWords = n => `${n} ${n === 1 ? 'word' : 'words'}`;

    // --- The duck. Made in code: no file to load, and no two laughs are the same ---

    // So a duck really laughs: the first quack is the longest, and each one after it is shorter and
    // quieter. When each starts, how long it is, how high and how loud.
    const LAUGH = [[0, 0.3, 1.1, 1], [0.36, 0.22, 1.04, 0.8], [0.63, 0.19, 0.99, 0.62], [0.87, 0.17, 0.95, 0.46], [1.09, 0.17, 0.92, 0.32]];
    const SOFTLY = 0.46;                                      // just under the clap

    /* A quack: a buzz that falls, through the shapes a beak makes while it opens and closes. */
    function quack(ctx, out, t, length, pitch, loud) {
        const bend = (param, points) => points.forEach(([part, value], i) => {
            if (i) param.linearRampToValueAtTime(value, t + part * length);
            else param.setValueAtTime(value, t);
        });
        const beak = ctx.createGain();
        bend(beak.gain, [[0, 0], [0.14, loud], [0.55, loud * 0.75], [1, 0]]);
        // The voice, and an octave below it the rasp that makes it a duck.
        [[1, 0.7], [0.5, 0.45]].forEach(([octave, share]) => {
            const buzz = ctx.createOscillator();
            const part = ctx.createGain();
            buzz.type = 'sawtooth';
            bend(buzz.frequency, [[0, 240], [0.16, 335], [0.5, 305], [1, 220]].map(([at, hertz]) => [at, hertz * pitch * octave]));
            part.gain.value = share;
            buzz.connect(part);
            part.connect(beak);
            buzz.start(t);
            buzz.stop(t + length);
        });
        // Each shape: closed, open, closing again, how narrow, how loud.
        [[430, 930, 640, 3, 1], [1000, 1750, 1300, 4, 0.75], [2500, 2700, 2500, 5, 0.22]].forEach(([from, open, to, narrow, share]) => {
            const shape = ctx.createBiquadFilter();
            const part = ctx.createGain();
            shape.type = 'bandpass';
            shape.Q.value = narrow;
            bend(shape.frequency, [[0, from], [0.26, open], [1, to]]);
            part.gain.value = share;
            beak.connect(shape);
            shape.connect(part);
            part.connect(out);
        });
    }

    function laugh() {
        const { ctx } = sound;
        const now = ctx.currentTime + 0.02;
        const pitch = rand(0.88, 1.16);
        LAUGH.forEach(([at, length, high, loud]) => quack(ctx, ctx.destination, now + at, length, high * pitch, loud * SOFTLY));
    }

    /** `me`: the player's name. `onSound(name)`: they made some noise. */
    function mount({ me, onSound }) {
        const win = get('win');
        const noise = get('noise');    // not for someone who only watches
        const nameFor = name => (name === me ? 'You' : name);
        let clap = null;               // its sound file, decoded once the game ends

        /* One of the top three: their letter hops on a jelly of its own colour. */
        function place(entry, i) {
            const { colour } = lookOf(entry.username);
            return `<li class="podium__place podium__place--${i + 1}" style="--top:var(--${colour}2);--mid:var(--${colour}1);--low:var(--${colour}0)">
                <div class="podium__hero"><div class="podium__toy">${person(entry.username, { crown: i === 0 })}</div></div>
                <div class="podium__block"><b>${i + 1}</b><span>${esc(nameFor(entry.username))}</span><small>${inWords(entry.words_found)}</small></div>
            </li>`;
        }

        function fill({ winner, time_remaining: seconds, leaderboard }) {
            get('win-title').textContent = !winner ? 'Game over!' : winner === me ? 'You win!' : `${winner} wins!`;
            // A page that comes back after the end can't know the winner's seconds.
            get('win-left').textContent = !winner ? 'Nobody had any time left' : seconds == null ? '' : `${seconds} seconds left`;
            get('podium').innerHTML = leaderboard.slice(0, 3).map(place).join('');
            get('rest').innerHTML = leaderboard.slice(3).map((entry, i) => `<li${entry.username === me ? ' class="is-you"' : ''}>
                <span class="rest__rank emoji" aria-hidden="true">${RANKS[i + 3] || '💩'}</span><b>${esc(nameFor(entry.username))}</b><span>${inWords(entry.words_found)}</span>
            </li>`).join('');
            get('rest').hidden = leaderboard.length < 4;
        }

        /**
         * Lay the page out once, unseen, while nothing else happens: game.js calls it while the
         * first chosen word covers the board. Much of a phone's work happens only the first time,
         * like finding fonts and emoji at each size, and on a slow phone that is a pause of a
         * quarter of a second. Done now, the real end comes without it. Nothing is painted.
         */
        function rehearse(leaderboard) {
            if (!win.hidden || !leaderboard.length) return;
            fill({ winner: leaderboard[0].username, time_remaining: 0, leaderboard });
            win.hidden = false;
            win.getBoundingClientRect();  // the layout, right now, inside this task
            win.hidden = true;
        }

        function show(end) {
            const far = window.innerHeight + 70;  // read before anything changes: then it costs nothing
            fill(end);
            load();
            win.hidden = false;
            setTimeout(() => fall(far), FLOWERS_AFTER);
            liveOrRest();
            document.addEventListener('visibilitychange', liveOrRest);
        }

        /*
         * Lace flowers instead of paper: each falls twice and is gone. A flower is one element
         * painted with circles (style.css), so 24 of them cost the page next to nothing. `far`:
         * how far they fall, in pixels, so the graphics chip can move them alone.
         */
        function fall(far) {
            if (still() || document.hidden) return;
            const sky = get('win-flowers');
            sky.innerHTML = Array.from({ length: FLOWERS }, (_, i) => `<i style="left:${rand(0, 97).toFixed(1)}%;font-size:${rand(11, 21).toFixed(0)}px;--petal:var(--${COLOURS[i % 6]}2)"></i>`).join('');
            [...sky.children].forEach((flower) => {
                flower.animate([{ transform: 'none' }, { transform: `translateY(${far}px) rotate(320deg)` }],
                    { duration: rand(5000, 9000), delay: rand(-4000, 3000), iterations: 2 }).onfinish = () => flower.remove();
            });
        }

        // --- Noise: everyone in the game hears it, and sees whose it was ---

        /*
         * The clap is a file, decoded once for the game's own sound (letters.js). A tap anywhere
         * wakes that for good, while an <audio> would want a tap of its own on an iPhone, every
         * time. It comes from the browser's cache after the first game: its name is hashed.
         */
        function load() {
            const ctx = sound.ctx;
            if (!ctx) return;
            fetch(win.dataset.clap).then(r => r.arrayBuffer()).then((data) => {
                // The older form, with callbacks, is the one every iPhone understands.
                ctx.decodeAudioData(data, (buffer) => { clap = buffer; }, () => {});
            }).catch(() => {});
        }

        function hear(name) {
            if (name === 'airhorn') sound.soon(laugh);
            if (name !== 'clap' || !clap) return;
            sound.soon(() => {
                const ctx = sound.ctx;
                const source = ctx.createBufferSource();
                const gain = ctx.createGain();
                source.buffer = clap;
                gain.gain.value = LOUD;  // an iPhone ignores the volume of a sound file, not this
                source.connect(gain);
                gain.connect(ctx.destination);
                source.start();
            });
        }

        function cheer(name, sender) {
            if (win.hidden || document.hidden) return;  // behind another app nobody hears it or sees it fly
            hear(name);
            if (still()) return;
            const button = noise && noise.querySelector(`[data-sound="${name}"] .jelly-btn`);
            const page = win.querySelector('.win__page');
            const box = page.getBoundingClientRect();
            const from = button ? button.getBoundingClientRect() : { left: box.left + box.width / 2, top: box.top + box.height / 2 };
            const x = from.left - box.left + 14;
            const y = from.top - box.top + 6;
            const side = name === 'airhorn' ? 1 : -1;

            const up = (el, dx, dy, duration) => {
                page.appendChild(el);
                el.animate([
                    { transform: `translate(${x}px,${y}px) scale(.4)`, opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.6 },
                    { transform: `translate(${x + dx}px,${y + dy}px) scale(1)`, opacity: 0 },
                ], { duration, easing: 'cubic-bezier(.2,.7,.4,1)' }).onfinish = () => el.remove();
            };
            for (let i = 0; i < 5; i++) up(make(`<i class="cheer emoji">${NOISE[name]}</i>`), side * rand(-10, 90), -rand(90, 210), rand(900, 1400));
            if (sender === me) return;
            up(make(`<span class="cheer cheer--named"><b class="badge" style="--badge:${badgeOf(sender)}">${esc(sender)}</b> <i class="emoji">${NOISE[name]}</i></span>`), side > 0 ? 26 : -70, -110, 2200);
        }

        if (noise) {
            const buttons = [...noise.querySelectorAll('[data-sound]')];
            buttons.forEach(button => button.addEventListener('click', () => {
                onSound(button.dataset.sound);
                squish(button.querySelector('.jelly-btn'));
                buttons.forEach((b) => { b.disabled = true; });
                setTimeout(() => buttons.forEach((b) => { b.disabled = false; }), REST);
            }));
        }

        get('podium').addEventListener('click', (event) => {
            const toy = event.target.closest('.podium__toy');
            if (!toy) return;
            sound.wake();
            sound.chime([...get('podium').children].indexOf(toy.closest('li')) * 2 + 3);
            squish(toy, 1.3);
        });

        const alive = life(win, [() => squish(pick([...win.querySelectorAll('.podium__toy')]), 0.9)]);
        const liveOrRest = () => (document.hidden ? alive.stop() : alive.play());

        return { show, rehearse, cheer };
    }

    window.WordHuntWinner = { mount };
})();
