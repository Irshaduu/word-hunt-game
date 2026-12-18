/**
 * The other pages: choosing a name, waiting for a random match, profiles, friends, privacy
 * (templates/game/page.html is their parent; their styles are THE OTHER PAGES in style.css).
 *
 * The server writes their words and lists, and their forms work without this file. Here the
 * letters are drawn and stay alive. As everywhere, nothing runs while nothing happens.
 */
(function () {
    'use strict';

    const {
        badgeOf, letter, life, lock, lookOf, make, needDefs, person, robo, sound, squish, still, tidyName, turnEyes, whenDrawable,
    } = WordHuntLetters;
    const get = id => document.getElementById(id);
    const all = selector => [...document.querySelectorAll(selector)];

    const page = document.querySelector('.page');

    needDefs();  // the icons at once; the letters wait for their font
    all('[data-lock]').forEach((el) => { el.innerHTML = lock(); });
    all('.badge').forEach(name => name.style.setProperty('--badge', badgeOf(name.textContent)));

    // --- The letters ---

    /* An empty name is nobody yet: at the top of a page a question mark, in the pale lace of a room's code. */
    const draw = (el) => {
        const name = el.dataset.letter;
        el.innerHTML = name ? person(name) : el.matches('.who__letter') ? letter('?', 'code', { plain: true }) : '';
    };

    // One letter costs a slow phone about 10 ms, so in a list of friends only those are drawn that are seen.
    const inSight = 'IntersectionObserver' in window && new IntersectionObserver((rows) => {
        rows.filter(row => row.isIntersecting).forEach(({ target }) => {
            inSight.unobserve(target);
            draw(target);
        });
    }, { rootMargin: '300px' });

    const ready = whenDrawable(() => {
        all('[data-robo]').forEach((el) => { el.innerHTML = robo(); });
        all('[data-letter]').forEach((el) => {
            if (inSight && el.matches('.friend__face')) inSight.observe(el);
            else draw(el);
        });
    });

    // The letter at the top is a soft toy.
    page.addEventListener('click', (event) => {
        const toy = event.target.closest('[data-squish]');
        if (!toy) return;
        sound.wake();
        sound.chime(4);
        squish(toy.firstElementChild, 1.3);
        const bow = toy.querySelector('.lock__bow');  // the padlock clicks shut once more
        if (bow && !still()) bow.animate([{ transform: 'translateY(-15px)' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,1.6,.5,1)' });
    });

    const alive = life(page, [() => squish(page.querySelector('.who__letter, .seats .is-you'), 0.6)], [900, 2600]);
    const liveOrRest = () => (document.hidden ? alive.stop() : alive.play());
    document.addEventListener('visibilitychange', liveOrRest);
    liveOrRest();

    // --- Typing a name: its letter wakes up in `into` ---

    function wakeAsTyped(input, into) {
        const looks = (name) => {
            const { animal, colour } = lookOf(name);
            return name && name[0] + animal + colour;
        };
        into.dataset.letter = input.value;
        input.classList.toggle('has-face', !!input.value);
        input.addEventListener('input', () => {
            const name = tidyName(input.value);
            const same = looks(name) === looks(into.dataset.letter);
            if (input.value !== name) input.value = name;
            into.dataset.letter = name;
            input.classList.toggle('has-face', !!name);
            if (same) return;  // drawing it again would show nothing new
            ready.then(() => {
                draw(into);
                squish(into.firstElementChild, 1.5);
            });
            sound.wake();
            sound.pop(2);
        });
    }

    const you = get('you');  // choosing a name: your own letter, big
    if (you) wakeAsTyped(get('username'), you);

    const friendsName = get('add-name');  // adding a friend: their letter, in the field
    if (friendsName) {
        const face = make('<span class="name-field__face" aria-hidden="true"></span>');
        friendsName.parentElement.appendChild(face);
        wakeAsTyped(friendsName, face);
    }

    // --- Small things every page may have ---

    // A tap anywhere else closes an open menu, and so does Escape.
    const closeMenus = tapped => all('.more[open]').forEach((menu) => { if (!menu.contains(tapped)) menu.open = false; });
    document.addEventListener('pointerdown', event => closeMenus(event.target));
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeMenus(null); });

    // One tap, one answer: while the server is slow, a second tap sends nothing.
    document.addEventListener('submit', (event) => {
        const form = event.target;
        if (form.dataset.sent) event.preventDefault();
        form.dataset.sent = 'yes';
        setTimeout(() => delete form.dataset.sent, 5000);  // in case the page never left
    });

    // The day of a game in the player's own calendar. The server doesn't know where they live.
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const midnight = day => new Date(day.getFullYear(), day.getMonth(), day.getDate());
    all('.past time').forEach((el) => {
        const day = new Date(el.getAttribute('datetime'));
        const ago = Math.round((midnight(new Date()) - midnight(day)) / 86400000);
        el.textContent = ['Today', 'Yesterday'][ago] || `${day.getDate()} ${MONTHS[day.getMonth()]}`;
    });

    // --- Waiting for a random match: three places light up in turn, and your letter looks at them ---

    const seats = get('seats');
    if (seats) {
        const places = all('#seats span:not(.is-you)');
        const seconds = get('waiting-seconds');
        const started = Date.now();
        const tick = () => {
            if (document.hidden) return;
            const waited = Math.floor((Date.now() - started) / 1000);
            const next = waited % places.length;
            seconds.textContent = waited;
            places.forEach((place, i) => place.classList.toggle('is-next', i === next));
            const look = seats.querySelector('.look');
            if (look && !still()) turnEyes(look, 1 + next, -0.2);
            if (waited >= 20) get('robo-offer').hidden = false;
        };
        tick();
        setInterval(tick, 1000);
        document.addEventListener('visibilitychange', tick);
    }

    // --- What social/me.js hears from the server. It is loaded after this file ---

    document.addEventListener('DOMContentLoaded', () => {
        if (seats) {
            // It holds the page's place in the queue (game/matchmaking.py) for as long as the page is open.
            const join = () => WordHuntMe.send({ type: 'queue_join' });
            WordHuntMe.on('open', join);  // the socket opening, or opening again after a drop
            join();
            WordHuntMe.on('match_found', (message) => { location.href = `/lobby/${message.room}/`; });
        }

        // While the friends page is open, someone may accept, send or answer a request: when the lists
        // differ from the ones shown, show the new ones.
        const lists = get('friends');
        if (lists) {
            const shown = all('.friend[data-friend]').map(row => row.dataset.friend).sort().join();
            WordHuntMe.on('friends', (message) => {
                const now = message.friends.map(friend => friend.name).sort().join();
                if (now !== shown || message.requests !== Number(lists.dataset.requests)) location.reload();
            });
            WordHuntMe.on('friend_request', () => location.reload());
        }
    });
})();
