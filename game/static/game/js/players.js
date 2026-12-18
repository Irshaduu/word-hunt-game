/**
 * The players at the top of the game: each a small lace letter, a clock and a name.
 *
 * The word board comes first, so this must cost next to nothing. A card is made once; after that
 * only its classes and the number on its clock change. A clock has a box of fixed size
 * (style.css), so a new number never makes the browser look at the rest of the page.
 */
(function () {
    'use strict';

    const { esc, icon, life, lookOf, make, mouth, person, squish } = WordHuntLetters;

    const ONE_ROW = 6;      // more than this stand in two rows of smaller cards
    // A phone held sideways has the players in a narrow column: small cards, three in a row.
    // The same words as in style.css, where the board moves to the right.
    const SIDEWAYS = matchMedia('(max-height: 480px) and (min-width: 560px)');
    const TOASTS = 3;       // at once
    const TICK = 100;       // the clocks show tenths of a second

    /**
     * The cards go into `list`, the news of the game into `toasts`. `me`: the player's name.
     * `onLast(second)` hears each of the last five seconds of whoever has the least time left in a
     * hunt. The server is the authority on time: these clocks only show it.
     */
    function mount(list, toasts, { me, onLast = () => {} } = {}) {
        const cards = new Map();    // name -> card
        let drawable = false;       // the letters' font is here
        let talking = {};           // name -> muted, for everyone in the voice chat
        let timer = null;
        let told = 0;               // the second onLast heard last

        function add(name) {
            const el = make(`<li class="player">
                <span class="player__face"><span class="player__toy"></span><i class="player__mic"></i></span>
                <span class="player__clock"><b class="player__time">0.0</b></span>
                <span class="player__name">${esc(name === me ? 'You' : name)}</span>
                <span class="for-reader"></span>
            </li>`);
            const card = {
                el,
                face: el.querySelector('.player__face'),
                toy: el.querySelector('.player__toy'),
                mic: el.querySelector('.player__mic'),
                time: el.querySelector('.player__time'),
                said: el.querySelector('.for-reader'),
                host: false, look: '', shown: '', level: '', classes: '', found: false,
                bank: 0, since: 0, runs: false, out: false,
            };
            card.face.dataset.voice = name;  // voice.js marks it while they speak, and the letter talks
            card.face.addEventListener('click', () => squish(card.face));
            cards.set(name, card);
            list.appendChild(el);
            showMic(name, card);
            return card;
        }

        /* A letter is drawn again only for a new crown, and once its player is out: from then on it is pale. */
        function draw(name, card) {
            const look = card.out ? 'out' : card.host ? 'host' : 'player';
            if (!drawable || card.look === look) return;
            card.look = look;
            card.toy.innerHTML = person(name, { crown: card.host, pale: card.out }) + (lookOf(name).animal === 'robo' ? '' : mouth(name[0]));
        }

        function showMic(name, card) {
            const mic = name in talking ? (talking[name] ? 'mic-off' : 'mic') : '';
            if (card.mic.dataset.mic === mic) return;
            card.mic.dataset.mic = mic;
            card.mic.innerHTML = mic ? icon(mic) : '';
        }

        function write(card, seconds) {
            const text = card.out ? 'OUT' : seconds >= 99.95 ? '100' : seconds.toFixed(1);
            if (text !== card.shown) {
                card.shown = text;
                card.time.firstChild.data = text;
            }
            const level = card.out ? 'is-out' : seconds <= 10 ? 'is-last' : seconds <= 30 ? 'is-low' : '';
            if (level === card.level) return;
            card.level = level;
            card.time.className = `player__time ${level}`;
        }

        const left = (card, now) => (card.runs ? Math.max(0, card.bank - (now - card.since) / 1000) : card.bank);

        function tick() {
            const now = Date.now();  // the wall clock: it keeps counting while a phone sleeps
            let least = Infinity;
            cards.forEach((card) => {
                if (!card.runs) return;
                const seconds = left(card, now);
                write(card, seconds);
                least = Math.min(least, seconds);
            });
            const second = Math.ceil(least);
            if (second === told || second > 5 || second < 1) return;
            told = second;
            onLast(second);
        }

        /* The clocks only run while somebody hunts and the page can be seen. */
        function runOrRest() {
            const run = !document.hidden && [...cards.values()].some(card => card.runs);
            if (run && !timer) timer = setInterval(tick, TICK);
            if (run || !timer) return;
            clearInterval(timer);
            timer = null;
        }

        /**
         * What the server says about everyone: [{username, time_bank, is_eliminated,
         * found_current_word, is_connected}], each time with the time they have left right now.
         */
        /* The cards' size: small with more than six, or with the phone held sideways. */
        function layout(count) {
            const many = count > ONE_ROW;
            list.classList.toggle('is-small', many || SIDEWAYS.matches);
            list.style.setProperty('--per-row', SIDEWAYS.matches ? 3 : many ? Math.ceil(count / 2) : ONE_ROW);
        }

        function show(players, { picker = '', host = '', state = '' } = {}) {
            const now = Date.now();
            const names = new Set(players.map(p => p.username));
            cards.forEach((card, name) => {
                if (names.has(name)) return;
                card.el.remove();
                cards.delete(name);
            });
            layout(players.length);

            players.forEach((p) => {
                const name = p.username;
                const card = cards.get(name) || add(name);
                card.host = name === host;
                card.out = p.is_eliminated;
                draw(name, card);

                const picks = name === picker && !p.is_eliminated;
                const away = !p.is_connected && !p.is_eliminated;  // only shown: their clock runs on
                const found = (state === 'hunting' || state === 'round_end') && p.found_current_word && !p.is_eliminated;
                card.runs = state === 'hunting' && !picks && !p.is_eliminated && !p.found_current_word;
                card.bank = p.time_bank;
                card.since = now;
                write(card, p.time_bank);
                if (found && !card.found && state === 'hunting') squish(card.face, 1.4);
                card.found = found;

                const classes = ['player', name === me && 'is-you', picks && 'is-picking', away && 'is-away', p.is_eliminated && 'is-out', found && 'is-found']
                    .filter(Boolean).join(' ');
                if (classes === card.classes) return;
                card.classes = classes;
                card.el.className = classes;
                card.said.textContent = [picks && 'picks the word', away && 'away', p.is_eliminated && 'out', found && 'found it']
                    .filter(Boolean).join(', ');
            });
            told = 0;
            runOrRest();
        }

        /** Something happened to someone: their letter and a few words, for a moment, under the board. */
        function toast(name, text) {
            const el = make(`<div class="toast"><span class="toast__face"></span><span>${esc(text)}</span></div>`);
            const card = cards.get(name);
            const drawing = card && card.toy.querySelector('svg');
            if (drawing) {
                const copy = drawing.cloneNode(true);
                copy.classList.remove('is-blink');
                el.firstElementChild.appendChild(copy);
            }
            toasts.appendChild(el);
            while (toasts.children.length > TOASTS) toasts.firstElementChild.remove();
            setTimeout(() => {
                el.classList.add('is-gone');
                setTimeout(() => el.remove(), 300);
            }, 1700);
        }

        // Up here they only blink, and slowly.
        const alive = life(list, [], [1600, 3200]);

        function liveOrRest() {
            runOrRest();
            if (document.hidden) alive.stop();
            else alive.play();
        }
        document.addEventListener('visibilitychange', liveOrRest);
        liveOrRest();

        // Turning the phone changes only the cards' size; the clocks keep their time.
        const turned = () => layout(cards.size);
        if (SIDEWAYS.addEventListener) SIDEWAYS.addEventListener('change', turned);
        else SIDEWAYS.addListener(turned);  // older iPhones

        return {
            show, toast,

            /** Who is in the voice chat: {name: muted}. A small microphone by each of them. */
            voices(now) {
                talking = now;
                cards.forEach((card, name) => showMic(name, card));
            },

            /** The letters' font is here, or came late: draw every letter (again). */
            redraw() {
                drawable = true;
                cards.forEach((card, name) => {
                    card.look = '';
                    draw(name, card);
                });
            },

            /** The game is over: nothing up here runs any more. */
            stop() {
                cards.forEach((card) => { card.runs = false; });
                runOrRest();
                alive.stop();
                document.removeEventListener('visibilitychange', liveOrRest);
                if (SIDEWAYS.removeEventListener) SIDEWAYS.removeEventListener('change', turned);
                else SIDEWAYS.removeListener(turned);
            },
        };
    }

    window.WordHuntPlayers = { mount };
})();
