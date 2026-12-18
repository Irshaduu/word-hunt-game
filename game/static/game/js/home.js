/**
 * The home page, signed in or not (templates/game/home.html): the eight letters of the name,
 * what opens behind the round buttons, Join, the forms to come in with, and installing the app.
 *
 * Like the room, nothing runs while nothing happens: one timer blinks now and then, and it stops
 * behind another app and under anything that is open.
 */
(function () {
    'use strict';

    const {
        badgeOf, copyText, esc, letter, life, make, overlays, person, pick, rand, robo, sound, squish, still,
        tidyName, turnEyes, turnRobo, whenDrawable,
    } = WordHuntLetters;
    const get = id => document.getElementById(id);
    const all = (selector, root = document) => [...root.querySelectorAll(selector)];

    const home = get('home');
    const ME = home.dataset.me;      // empty when nobody is signed in
    const join = get('join');        // only signed in

    // --- The name of the game: eight lace letters, awake ---

    const NAME = [  // letter, colour, how far it leans
        ['W', 'pink', -9], ['O', 'peach', 3], ['R', 'grape', -2], ['D', 'sky', 7],
        ['H', 'sky', -6], ['U', 'grape', 4], ['N', 'pink', -3], ['T', 'pink', 8],
    ];
    const TUNE = [523, 587, 659, 784, 659, 784, 880, 1047];
    const logo = get('logo');
    let letters = [];
    let roboFace = null;

    const ready = whenDrawable(() => {
        // Coming back with an answer about a room, they are simply there. Otherwise they drop in, one by one.
        logo.classList.toggle('is-dropping', !letters.length && !(join && 'answer' in join.dataset));
        logo.innerHTML = NAME.map(([ch, colour, lean], i) => `<i aria-hidden="true" style="--lean:${lean}deg;--i:${i}"><span>${letter(ch, colour)}</span></i>`).join('');
        letters = [...logo.children].map(el => ({ el, toy: el.firstElementChild, look: el.querySelector('.look') }));
        all('[data-letter]').forEach(el => { el.innerHTML = person(el.dataset.letter); });
        all('[data-robo]').forEach(el => { el.innerHTML = robo(); });
        roboFace = home.querySelector('.act .robo');
    });

    logo.addEventListener('click', (event) => {
        const i = letters.findIndex(one => one.el.contains(event.target));
        if (i < 0) return;
        sound.wake();
        sound.tone(TUNE[i], { d: 0.4 });
        squish(letters[i].toy, 1.4);
    });

    /* All eight look at a point on the screen. Nothing: straight ahead. */
    function lookAt(x, y) {
        for (const { el, look } of letters) {
            if (x === undefined) {
                turnEyes(look, 0, 0);
                continue;
            }
            const box = el.getBoundingClientRect();
            turnEyes(look, x - box.left - box.width / 2, y - box.top - box.height / 2);
        }
    }

    const lookAtMiddle = (el) => {
        const box = el.getBoundingClientRect();
        lookAt(box.left + box.width / 2, box.top + box.height / 2);
    };

    // They follow a finger or a mouse, 14 times a second at most.
    let finger = null;
    let due = 0;
    home.addEventListener('pointermove', (event) => {
        finger = event;
        if (due || over.now || home.contains(document.activeElement) && document.activeElement.matches('input')) return;
        due = setTimeout(() => {
            due = 0;
            lookAt(finger.clientX, finger.clientY);
        }, 70);
    });

    const alive = life(home, [
        () => { if (letters.length) squish(pick(letters).toy, 0.7); },
        () => {
            if (!roboFace || busyWithRobo) return;
            turnRobo(roboFace, pick([-1, 1]), rand(-0.6, 0.4));
            setTimeout(() => { if (!busyWithRobo) turnRobo(roboFace, 0, 0); }, 1300);
        },
        () => pick(all('.home-dust i')).animate([{ opacity: 0.85, transform: 'none' }, { opacity: 0.3, transform: 'scale(.7)' }, { opacity: 0.85, transform: 'none' }], { duration: 1500, easing: 'ease-in-out' }),
    ]);

    const awake = () => document.visibilityState === 'visible' && (!over.now || over.now === join);
    const liveOrRest = () => (awake() ? alive.play() : alive.stop());

    // --- What opens over the page ---

    const veil = get('veil');
    const over = overlays((open) => {
        veil.hidden = !open || open === join;
        home.classList.toggle('is-joining', !!join && open === join);
        all('[data-opens]').forEach(button => button.setAttribute('aria-expanded', String(!!open && open.id === button.dataset.opens)));
        if (open !== join) lookAt();
        liveOrRest();
    });

    document.addEventListener('visibilitychange', liveOrRest);
    veil.addEventListener('click', over.close);
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape') over.close(); });

    const FILLS = { ranks: () => fillRanks(1), live: fillLive, about: wakeCircles };  // what a sheet does as it opens

    home.addEventListener('click', (event) => {
        const opens = event.target.closest('[data-opens]');
        if (event.target.closest('[data-closes]')) over.close();
        if (!opens) return;
        const sheet = get(opens.dataset.opens);
        sound.wake();
        sound.pop(2);
        if (over.now === sheet) {
            over.close();
            return;
        }
        over.open(sheet);
        sheet.tabIndex = -1;
        sheet.focus({ preventScroll: true });  // for the keyboard and a screen reader
        if (FILLS[sheet.id]) FILLS[sheet.id]();
    });

    // Who plays it, in About. A cat with her kitten says "your children too" without a word.
    const CIRCLES = {
        family: [['M', 'pink', 'cat'], ['K', 'pink', 'cat']],
        friends: [['A', 'sky', 'dog'], ['S', 'mint', 'frog']],
        office: [['B', 'grape', 'bear']],
        online: [['O', 'peach', 'fox']],
    };

    /* One circle after another, so that a slow phone never draws them all at once. */
    function wakeCircles() {
        all('[data-circle]').forEach((circle, i) => setTimeout(() => {
            if (!circle.querySelector('svg')) {
                circle.insertAdjacentHTML('afterbegin', CIRCLES[circle.dataset.circle].map(([ch, colour, animal]) => letter(ch, colour, { animal })).join(''));
            }
            squish(circle, 0.8);
        }, 140 + i * 110));
    }

    async function ask(path, note) {
        note.textContent = 'One moment…';
        try {
            const response = await fetch(path);
            const data = await response.json();
            note.textContent = '';
            return data;
        } catch (error) {
            note.textContent = "That didn't load. Close this and try again.";
            return null;
        }
    }

    const MEDALS = ['🥇', '🥈', '🥉'];
    const PLACES = [['first', '🥇', '1st'], ['second', '🥈', '2nd'], ['third', '🥉', '3rd'], ['fourth', '🥚', '4th'], ['fifth', '🩲', '5th']];
    let nextRanks = 1;

    async function fillRanks(page) {
        const list = get('ranks-list');
        if (page === 1) list.textContent = '';
        get('ranks-more').hidden = true;
        const data = await ask(`/api/leaderboard/?page=${page}`, get('ranks-note'));
        if (!data || (page === 1 && list.children.length)) return;  // opened twice: the first answer is there
        const rows = document.createDocumentFragment();
        data.players.forEach((player, i) => {
            const rank = (page - 1) * 25 + i;
            rows.appendChild(make(`<li class="row${player.username === ME ? ' is-you' : ''}">
                <span class="row__rank">${MEDALS[rank] || rank + 1}</span>
                <span class="row__face">${person(player.username)}</span>
                <span class="row__words">
                    <span class="row__name"><b class="badge" style="--badge:${badgeOf(player.username)}">${esc(player.username)}</b>${player.username === ME ? 'you' : ''}<b class="row__seconds">${player.total_earned_seconds}s</b></span>
                    <span class="row__places">${PLACES.map(([key, medal, name]) => `<span title="${name} places">${medal} ${player[key]}</span>`).join('')}</span>
                </span>
            </li>`));
        });
        list.appendChild(rows);
        nextRanks = data.next_page_number;
        get('ranks-more').hidden = !data.has_next;
    }

    get('ranks-more').addEventListener('click', () => fillRanks(nextRanks));

    const STATES = { picking: 'Picking a word', showing: 'Showing the word', hunting: 'Hunting', round_end: 'Between two rounds' };

    async function fillLive() {
        const list = get('live-list');
        const data = await ask('/api/live-games/', get('live-note'));
        if (!data) return;
        list.textContent = '';
        data.games.forEach((game) => {
            list.appendChild(make(`<li><a class="row" href="/spectate/${encodeURIComponent(game.room_code)}/">
                <b class="row__code">${esc(game.room_code)}</b>
                <span class="row__words">${STATES[game.state] || 'Playing'}<small>${game.players_count} of ${game.total_players} still in</small></span>
                <span class="row__go">Watch</span>
            </a></li>`));
        });
        if (!data.games.length) get('live-note').textContent = 'No live games right now.';
    }

    get('share-copy').addEventListener('click', async () => {
        const button = get('share-copy');
        button.textContent = await copyText(get('share-link').textContent) ? 'Copied!' : 'Not copied';
        setTimeout(() => { button.textContent = 'Copy'; }, 1800);
    });

    // --- Join: each letter wakes up as it is typed, in the pale lace a code has in the room ---

    if (join) {
        const box = get('room_code');
        const help = get('join-help');
        const places = all('#join-places span');
        const HINT = 'Your friend sees it at the top of their room.';
        let had = '';
        let sent = false;

        const say = (text, bad) => {
            help.textContent = text;
            help.classList.toggle('is-bad', !!bad);
        };

        const show = () => {
            const now = box.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
            if (box.value !== now) box.value = now;
            places.forEach((place, i) => {
                if (now[i] !== had[i]) {
                    place.innerHTML = now[i] ? letter(now[i], 'code') : '';
                    if (now[i]) {
                        squish(place.firstElementChild, 1.8);
                        sound.wake();
                        sound.pop(i * 2 + 1);
                    }
                }
                place.className = now[i] ? 'is-full' : i === now.length ? 'is-next' : '';
            });
            had = now;
            if (over.now === join) lookAtMiddle(places[Math.min(now.length, 2)]);  // the name watches the place that is next
        };

        const openJoin = (byTap) => {
            // The name hops down, below everything that Join needs.
            const top = logo.getBoundingClientRect().top - home.getBoundingClientRect().top;
            const middle = Math.max(home.clientHeight * 0.73, join.offsetTop + join.offsetHeight + logo.offsetHeight * 0.46);
            home.style.setProperty('--drop', `${Math.round(middle - top - logo.offsetHeight / 2)}px`);
            over.open(join, byTap);
            show();
            setTimeout(show, 600);  // and looks again once it is there
        };

        const empty = () => {
            sent = false;
            box.readOnly = false;
            box.value = '';
            show();
        };

        get('btn-join').addEventListener('click', () => {
            sound.wake();
            sound.pop(2);
            say(HINT);
            empty();
            openJoin(true);
            box.focus({ preventScroll: true });  // in the tap itself, or a phone opens no keyboard
        });

        get('join-back').addEventListener('click', over.close);

        box.addEventListener('input', () => {
            if (sent) return;
            say(HINT);
            show();
            if (had.length === 3) knock();
        });

        // The third letter knocks at the door: today's form, and the server opens the room or says why not.
        function knock() {
            sent = true;
            box.readOnly = true;
            say('Knock, knock…');
            places.forEach((place, i) => setTimeout(() => {
                squish(place.firstElementChild, 1.6);
                sound.chime(i * 2 + 2);
            }, 120 + i * 90));
            setTimeout(() => join.submit(), still() ? 0 : 420);
        }

        join.addEventListener('submit', (event) => {
            event.preventDefault();  // the keyboard's Go with fewer than three letters
            say('A room code has three letters.', true);
        });

        show();
        if ('answer' in join.dataset) {
            openJoin(false);
            ready.then(show);
            if (!still()) places.forEach(place => place.animate([0, -7, 7, -5, 5, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 380 }));
        }

        // Back in this page from the browser's cache: everything can be pressed again.
        window.addEventListener('pageshow', (event) => { if (event.persisted) empty(); });
    }

    // --- Create, and Robo, who looks around while his room opens ---

    let busyWithRobo = false;
    const create = get('create');
    if (create) {
        create.addEventListener('submit', (event) => {
            if (create.dataset.sent) event.preventDefault();  // one tap, one room
            create.dataset.sent = 'yes';
            squish(get('btn-create'));
            setTimeout(() => delete create.dataset.sent, 5000);  // in case the page never left
        });
    }

    const practice = get('btn-practice');
    if (practice) {
        const note = get('practice-note');
        const idle = note.textContent;
        let thinking = null;
        let reset = null;
        const rest = () => {
            clearInterval(thinking);
            clearTimeout(reset);
            busyWithRobo = false;
            practice.removeAttribute('aria-busy');
            note.textContent = idle;
            if (roboFace) turnRobo(roboFace, 0, 0);
        };
        practice.addEventListener('click', (event) => {
            if (busyWithRobo) {
                event.preventDefault();
                return;
            }
            // A Ctrl, Cmd or Shift click opens a new tab or window; this page stays as it is.
            if (event.ctrlKey || event.metaKey || event.shiftKey) return;
            busyWithRobo = true;
            practice.setAttribute('aria-busy', 'true');
            note.textContent = 'opening…';
            let side = 1;
            const think = () => { side = -side; if (roboFace) turnRobo(roboFace, side, -1); };
            think();
            thinking = setInterval(think, 900);
            reset = setTimeout(rest, 10000);  // in case the page never left
        });
        window.addEventListener('pageshow', rest);
    }

    // --- Coming in: a new account, a player who comes back, or a guest ---

    const ways = all('[data-form]');
    ways.forEach(button => button.addEventListener('click', () => {
        ways.forEach(other => other.setAttribute('aria-pressed', String(other === button)));
        all('.way-in form').forEach((form) => {
            form.hidden = form.id !== `form-${button.dataset.form}`;
            if (!form.hidden) form.querySelector('[name="username"]').focus();
        });
    }));

    all('.way-in form').forEach((form) => {
        const name = form.querySelector('[name="username"]');
        const pin = form.querySelector('[name="pin"]');
        const button = form.querySelector('button[type="submit"]');
        const words = button.textContent;

        // Who you would be: your letter sits in the field, with your animal, as soon as you type.
        const face = make('<span class="name-field__face" aria-hidden="true"></span>');
        name.parentElement.appendChild(face);
        const showFace = () => ready.then(() => {
            if (face.dataset.name === name.value) return;
            face.dataset.name = name.value;
            face.innerHTML = name.value ? person(name.value) : '';
            name.classList.toggle('has-face', !!name.value);
        });
        name.addEventListener('input', () => {
            const tidy = tidyName(name.value);
            if (name.value !== tidy) name.value = tidy;
            showFace();
        });
        showFace();  // the browser may bring back what was typed before

        // The name of the game watches you type, and looks away from your PIN.
        name.addEventListener('focus', () => lookAtMiddle(name));
        name.addEventListener('blur', () => lookAt());
        if (pin) {
            pin.addEventListener('focus', () => logo.classList.add('is-away'));
            pin.addEventListener('blur', () => logo.classList.remove('is-away'));
        }

        form.addEventListener('submit', () => setTimeout(() => {
            button.disabled = true;  // a second tap would send it twice
            button.textContent = 'Please wait…';
        }, 0));
        window.addEventListener('pageshow', () => {
            button.disabled = false;
            button.textContent = words;
        });
    });

    // --- Installing the app, when the browser offers it ---

    const prompt = get('pwa-install-prompt');
    const ASKED = 'pwa-install-later-time';
    let offer = null;

    window.addEventListener('beforeinstallprompt', (event) => {
        if (!prompt) return;
        event.preventDefault();
        const later = localStorage.getItem(ASKED);
        if (later && Date.now() - Number(later) < 24 * 60 * 60 * 1000) return;  // said no today
        offer = event;
        setTimeout(() => { prompt.hidden = false; }, 1500);
    });

    if (prompt) {
        let begged = false;
        const words = get('install-words');
        get('install-yes').addEventListener('click', () => {
            prompt.hidden = true;
            if (offer) offer.prompt();
            offer = null;
        });
        get('install-later').addEventListener('click', () => {
            if (begged) {
                prompt.hidden = true;
                localStorage.setItem(ASKED, String(Date.now()));
                return;
            }
            begged = true;
            words.innerHTML = 'What if you die later?<br>Install as App Now please 🥹';
            get('install-yes').textContent = 'Yes';
            get('install-later').textContent = 'NO';
        });
        window.addEventListener('appinstalled', () => { prompt.hidden = true; });
    }

    liveOrRest();
})();
