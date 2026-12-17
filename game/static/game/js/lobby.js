/**
 * The room: where people gather before a game and come back to after it.
 *
 * Over /ws/lobby/<code>/ (LobbyConsumer in game/consumers.py) it hears who is here, what they
 * say, the host's pinned message, and the start. The letters on the jelly are pile.js; this file
 * tells them who is here and does everything around them.
 */
(function () {
    'use strict';

    const { badgeOf, codeLetter, copyText, esc, icon, make, person, sound, squish, still, whenDrawable } = WordHuntLetters;
    const get = id => document.getElementById(id);

    const room = get('room');
    const start = get('btn-start');
    const field = get('chat-input');       // not in a random match: strangers have no chat and no voice
    const messages = get('messages');      // and so no list of messages

    let people = [];       // [{name, you, host, away}], in the order they came
    let host = '';
    let seated = false;    // the first list has come
    let fresh = true;      // the next list is the first since (re)connecting: it says who is here, not who just came
    let starting = false;
    let voices = {};       // name -> muted, for everyone in the voice chat (from voice.js)

    const iAmHost = () => host === USERNAME;
    const hidden = () => document.visibilityState === 'hidden';

    // --- The jelly at once, and the letters when their font is here ---

    const pile = WordHuntPile.mount(room, { onTap: askToRemove });
    if (!hidden()) pile.play();

    const ready = whenDrawable(() => {
        get('code-letters').innerHTML = [...ROOM_CODE].map(codeLetter).join('');
        pile.redraw();
    });

    // Sounds are only heard for a few seconds after a touch.
    ['pointerdown', 'click'].forEach(type => room.addEventListener(type, () => sound.wake()));

    // --- The connection ---

    const CLOSE_CANNOT_JOIN = 4004;  // consumers.py: the room can't take this socket, so don't retry
    const LONGEST_WAIT = 10000;
    const LOST_AFTER = 1500;         // a shorter break isn't worth a word

    let ws = null;
    let attempts = 0;
    let retry = null;
    let lost = false;        // the jelly says so
    let lostTimer = null;
    let leaving = false;

    function connect() {
        clearTimeout(retry);
        const scheme = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const socket = new WebSocket(`${scheme}//${window.location.host}/ws/lobby/${ROOM_CODE}/`);
        let listed = false;  // this connection has said who is here
        ws = socket;
        fresh = true;

        socket.onopen = () => {
            attempts = 0;
            if (hidden()) send({ type: 'hidden' });
        };

        socket.onclose = (event) => {
            if (socket !== ws) return;  // an older socket that was already replaced
            if (event.code === CLOSE_CANNOT_JOIN) {
                // The room is gone, full or already playing: the join page says which.
                window.location.href = `/join/${ROOM_CODE}/`;
                return;
            }
            if (leaving || hidden()) return;  // behind another app nobody needs it: comeBack() connects at once
            retry = setTimeout(connect, Math.min(1000 * Math.pow(2, attempts), LONGEST_WAIT));
            attempts++;
            if (!lostTimer) mayBeLost();
        };

        socket.onmessage = (event) => {
            const message = JSON.parse(event.data);
            if (message.type === 'player_update') listed = true;
            // A start before any list: it started while this page was away, and its clock is running.
            if (message.type === 'game_starting' && !listed) goToGame();
            else ready.then(() => handle(message));
        };
    }

    function mayBeLost() {
        clearTimeout(lostTimer);
        lost = false;
        lostTimer = setTimeout(() => { lost = true; showStart(); }, LOST_AFTER);
    }

    const connected = () => !!ws && ws.readyState === WebSocket.OPEN;

    function send(message) {
        if (connected()) ws.send(JSON.stringify(message));
    }

    function handle(message) {
        switch (message.type) {
            case 'player_update':
                clearTimeout(lostTimer);
                lostTimer = null;
                lost = false;
                showPeople(message);
                break;
            case 'chat':
                heard(message.from, message.text);
                break;
            case 'game_starting':
                startGame();
                break;
            case 'match_cancelled':
                // A random match the others never arrived at: back into the queue.
                leaving = true;
                showStart("The others didn't arrive. Finding new players…");
                setTimeout(() => { window.location.href = '/play/random/'; }, 2000);
                break;
            case 'error':
                pressedAt = 0;
                WordHuntMe.toast(message.message);
                break;
        }
    }

    /* Back in front: say so, or reconnect at once if the phone dropped the socket meanwhile. */
    function comeBack() {
        if (hidden()) return;
        leaving = false;
        if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
            attempts = 0;
            mayBeLost();
            connect();
        } else {
            send({ type: 'visible' });
        }
    }

    // Behind another app or a locked screen, the others see this letter asleep and can call the
    // player back. Here nothing runs meanwhile, and whoever came is simply there afterwards.
    document.addEventListener('visibilitychange', () => {
        if (hidden()) {
            send({ type: 'hidden' });
            pile.rest();
        } else {
            comeBack();
            if (!sheet) pile.play();
        }
    });

    window.addEventListener('online', () => {
        if (!connected()) comeBack();
    });

    window.addEventListener('pagehide', () => {
        leaving = true;
        if (ws) ws.close();
    });

    // Back with the browser's Back button: a page it kept from before may show a game's start.
    window.addEventListener('pageshow', (event) => {
        if (event.persisted) window.location.reload();
    });

    // Leave gives the seat up. Nothing else does: going to another app only shows as asleep.
    get('btn-leave').addEventListener('click', () => {
        leaving = true;
        send({ type: 'leave' });
        if (ws) ws.close();
    });

    // --- Who is here ---

    function showPeople({ players, creator, announcement, last_game: lastGame }) {
        if (!players.some(p => p.username === USERNAME)) {
            // The host freed my seat while I was away: sit down again once I'm back.
            leaving = true;
            if (ws) ws.close();
            comeBack();
            return;
        }
        host = creator;
        people = players.map(p => ({
            name: p.username, you: p.username === USERNAME, host: p.username === creator, away: !p.is_connected,
        }));
        room.classList.toggle('is-host', iAmHost());
        const { came, left } = pile.show(people, fresh);
        if (came.length) pile.voices(voices);
        if (seated) tellNews(came, left);
        else welcome(lastGame);
        showPinned(announcement || '');
        seated = true;
        fresh = false;

        const inRoom = people.map(p => p.name);
        document.querySelectorAll('.invite-row').forEach(row => { row.hidden = inRoom.includes(row.dataset.friend); });
        if (asked && !people.some(p => p.name === asked && p.away)) closeAsk();
        showStart();
    }

    /* A small microphone by the name of everyone in the voice chat (voice/static/voice/voice.js). */
    window.addEventListener('wordhunt:voice', (event) => {
        voices = event.detail.voices;
        pile.voices(voices);
    });

    // --- Start: the jelly says what is going on, and the host presses it ---

    let pressedAt = 0;

    function showStart(instead) {
        const asleep = people.filter(p => p.away).length;
        const can = iAmHost() && !AUTO_START && people.length > 1 && !lost && !instead;
        let text = 'Start';
        if (instead) text = instead;
        else if (lost) text = 'Reconnecting…';
        else if (AUTO_START) text = 'Starts by itself when everyone is here';
        else if (!iAmHost()) text = `Waiting for ${host || 'the host'}`;
        else if (!can) text = 'One more friend';
        // Away is only shown: everyone with a seat plays, and the host can call them back first.
        const note = can && asleep ? `${asleep} ${asleep === 1 ? 'is' : 'are'} sleeping` : '';

        if (get('start-text').textContent !== text) get('start-text').textContent = text;
        if (get('start-note').textContent !== note) get('start-note').textContent = note;
        start.setAttribute('aria-disabled', String(!can));
    }

    start.addEventListener('click', () => {
        // A second tap while the first is on its way would start the game twice.
        if (start.getAttribute('aria-disabled') === 'true' || !connected() || Date.now() - pressedAt < 3000) return;
        pressedAt = Date.now();
        send({ type: 'start_game' });
    });

    const goToGame = () => { window.location.href = `/game/${ROOM_CODE}/`; };

    function startGame() {
        if (starting) return;
        starting = true;
        if (hidden()) {
            goToGame();
            return;
        }
        setTimeout(goToGame, 2500);  // whatever happens below
        closeAsk();
        if (typing) field.blur();
        closeSheet();
        room.classList.add('is-starting');
        pile.launch().then(goToGame);
    }

    // --- What people say: above everyone, so it never covers a name ---

    const said = get('said');
    const SHOWN = 2;             // lines at once
    const QUIET_AFTER = 7000;    // then the newest one stays, quietly, for whoever was in another app
    let quietTimer = null;

    const nameFor = name => (name === USERNAME ? 'You' : name);
    const badge = name => `<b class="badge" style="--badge:${badgeOf(name)}">${esc(nameFor(name))}</b>`;

    function heard(from, text) {
        keep(from, text);
        const line = make(`<button type="button" class="said__line"><span>${badge(from)} ${esc(text)}</span>${icon('more')}</button>`);
        showLine(line);
        // It flies up from whoever said it, if their letter can be seen.
        const at = pile.say(from);
        if (at) {
            const a = line.getBoundingClientRect();
            const b = room.getBoundingClientRect();
            const x = at.x - (a.left + a.width / 2 - b.left);
            const y = at.y - (a.top + a.height / 2 - b.top);
            line.animate([{ transform: `translate(${x}px,${y}px) scale(.2)`, opacity: 0 }, { opacity: 1, offset: 0.35 }, { transform: 'none', opacity: 1 }],
                { duration: 440, easing: 'cubic-bezier(.3,1.2,.5,1)' });
        }
        clearTimeout(quietTimer);
        quietTimer = setTimeout(hush, QUIET_AFTER);
    }

    function showLine(line) {
        slide(() => {
            said.querySelectorAll('.said__line--news').forEach(news => news.remove());
            said.classList.remove('is-quiet');
            said.appendChild(line);
            while (said.children.length > SHOWN) said.firstElementChild.remove();
        });
    }

    function hush() {
        slide(() => {
            while (said.children.length > 1) said.firstElementChild.remove();
            said.classList.add('is-quiet');
        });
    }

    /* Change the lines, and let those that stay slide to their new place. */
    function slide(change) {
        const before = [...said.children].map(line => [line, line.offsetTop]);
        change();
        if (still() || hidden()) return;
        before.forEach(([line, y]) => {
            if (!line.isConnected || line.offsetTop === y) return;
            line.animate([{ transform: `translateY(${y - line.offsetTop}px)` }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
        });
    }

    /* How the game before ended is the first quiet line of the room. */
    function welcome(lastGame) {
        keepNews("Messages aren't stored: they are gone once you leave.");
        if (!lastGame || !lastGame.winner) return;
        const text = `Last game: ${lastGame.winner} won with ${Math.round(lastGame.seconds)} seconds left`;
        keepNews(text);
        // In a random match there is no list to open, so there it is only a line.
        const line = make(messages ? '<button type="button"></button>' : '<div></div>');
        line.className = 'said__line said__line--news';
        line.innerHTML = `<span>${esc(text)}</span>${messages ? icon('more') : ''}`;
        showLine(line);
        said.classList.add('is-quiet');
    }

    // --- Everything that was said: a tap on a line opens it. Passed along by the server, never stored ---

    const KEPT = 200;
    const PIN_LENGTH = 200;      // consumers.py, ANNOUNCEMENT_LENGTH
    const list = get('message-list');

    function keepRow(row) {
        if (!list) return;
        // Whoever scrolled up to read stays there. Closed, the list isn't measured at all.
        const atEnd = !messages.hidden && list.scrollHeight - list.scrollTop - list.clientHeight < 60;
        list.appendChild(row);
        while (list.children.length > KEPT) list.firstElementChild.remove();
        if (atEnd) toEnd();
    }

    const toEnd = () => { list.scrollTop = list.scrollHeight; };

    /* The host sees a pin beside each message. */
    const pinnable = text => [...text].slice(0, PIN_LENGTH).join('');

    function keep(from, text) {
        const row = make(`<li>${badge(from)}<span>${esc(text)}</span><button type="button" class="sheet__pin" aria-label="Pin this for everyone">${icon('pin')}</button></li>`);
        const pin = row.querySelector('.sheet__pin');
        pin.value = pinnable(text);
        pin.setAttribute('aria-pressed', String(pin.value === note));
        gathered = null;
        keepRow(row);
    }

    function keepNews(text) {
        const row = make(`<li class="is-news">${esc(text)}</li>`);
        keepRow(row);
        return row;
    }

    /* Who came and who left is one gathered line in the list, not one each, and never in the sky. */
    let gathered = null;

    function tellNews(came, left) {
        if (!came.length && !left.length) return;
        if (!gathered) gathered = { came: [], left: [], row: keepNews('') };
        const without = (names, gone) => names.filter(name => !gone.includes(name));
        gathered.came = without(without(gathered.came, left), came).concat(came);
        gathered.left = without(without(gathered.left, came), left).concat(left);
        gathered.row.textContent = [
            gathered.came.length && `${inWords(gathered.came)} came in`,
            gathered.left.length && `${inWords(gathered.left)} left`,
        ].filter(Boolean).join(', ');
    }

    function inWords(names) {
        if (names.length === 1) return names[0];
        if (names.length < 4) return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
        return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
    }

    // --- The host's pinned message ---

    const pinned = get('pinned');
    let note = '';

    function showPinned(text) {
        if (text === note) return;
        note = text;
        get('pinned-words').textContent = text;
        pinned.hidden = !text;
        openPinned(false);
        room.classList.toggle('has-pin', !!text);
        if (list) list.querySelectorAll('.sheet__pin').forEach(pin => pin.setAttribute('aria-pressed', String(pin.value === text)));
        if (seated && text) squish(pinned, 0.5);
    }

    function openPinned(open) {
        pinned.classList.toggle('is-open', open);
        get('pinned-text').setAttribute('aria-expanded', String(open));
    }

    const announce = text => send({ type: 'announce', text });  // an empty one takes it down

    get('pinned-text').addEventListener('click', () => openPinned(!pinned.classList.contains('is-open')));
    get('pinned-off').addEventListener('click', () => announce(''));

    // --- What opens over the room: the messages, or the friends to invite ---

    let sheet = null;      // the one that is open
    let byTap = false;     // opened by a tap, and not only for as long as someone types
    let opener = null;     // what had the focus before
    let ownBacks = 0;

    function openSheet(el, tapped) {
        if (sheet === el) return;
        closeSheet();
        sheet = el;
        byTap = tapped;
        el.hidden = false;
        room.classList.add('has-sheet');
        pile.rest();
        if (!tapped) return;
        opener = document.activeElement;
        el.querySelector('.sheet__list').focus({ preventScroll: true });
        // The phone's own Back then closes it, instead of leaving the room.
        history.pushState({ sheet: true }, '');
    }

    function closeSheet() {
        if (!sheet) return;
        sheet.hidden = true;
        sheet = null;
        room.classList.remove('has-sheet');
        if (byTap && history.state && history.state.sheet) {
            ownBacks++;
            history.back();
        }
        if (!hidden()) pile.play();
        if (byTap && opener) opener.focus({ preventScroll: true });
        byTap = false;
        opener = null;
    }

    window.addEventListener('popstate', () => {
        if (ownBacks) ownBacks--;
        else closeSheet();
    });
    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        if (asked) closeAsk();
        else if (typing) field.blur();
        else closeSheet();
    });

    function openMessages(tapped) {
        openSheet(messages, tapped);
        toEnd();
    }

    if (messages) {
        said.addEventListener('click', (event) => {
            if (event.target.closest('.said__line')) openMessages(true);
        });
        messages.querySelector('.sheet__close').addEventListener('click', () => {
            if (typing) field.blur();
            closeSheet();
        });
        list.addEventListener('click', (event) => {
            const button = event.target.closest('.sheet__pin');
            if (button) announce(button.value === note ? '' : button.value);
        });
    }

    // --- Saying something ---

    const MESSAGE_GAP = 1200;    // the server takes one message a second, and drops a quicker one
    let sayAt = 0;

    function say(text) {
        const now = Date.now();
        sayAt = Math.max(now, sayAt + MESSAGE_GAP);
        setTimeout(() => send({ type: 'chat', text }), sayAt - now);
    }

    const form = get('chat-form');
    if (form) {
        const showArrow = () => form.classList.toggle('has-text', !!field.value.trim());
        form.addEventListener('input', showArrow);
        form.addEventListener('submit', (event) => {
            event.preventDefault();
            const text = field.value.trim();
            if (!text) return;
            if (!connected()) {
                WordHuntMe.toast('No connection right now. Your message waits here.');
                return;
            }
            say(text);
            field.value = '';
            showArrow();
            if (typing) field.blur();  // the keyboard goes, and the words fly up from your letter
        });
        showArrow();  // the browser may bring back what was typed before a reload
    }

    // --- The keyboard ---
    // It covers half a phone. While someone types, the pile rests and keeps its place, and the
    // list of messages stands right above the field: nothing jumps, and all of it can be read.

    const KEYBOARD = 120;        // anything lower is the browser's own address bar
    const view = window.visualViewport;
    const foot = get('room-foot');
    let typing = false;
    let tallest = 0;             // how much of the page is seen without a keyboard
    let width = 0;
    let letGoTimer = null;

    function followKeyboard() {
        const seen = view ? view.height : window.innerHeight;
        if (width !== window.innerWidth) tallest = 0;  // the phone was turned
        width = window.innerWidth;
        tallest = Math.max(tallest, seen);
        const up = tallest - seen > KEYBOARD;
        const now = up && document.activeElement === field;
        if (now) {
            const started = !typing;
            if (started) {
                typing = true;
                clearTimeout(letGoTimer);
                pile.hold(true);
                messages.classList.add('is-typing');
                openMessages(false);
            }
            // An iPhone's keyboard lies over the page; Android's makes the page smaller. On a tablet
            // the room is not as tall as the page, so what counts is where it really is.
            const box = room.getBoundingClientRect();
            const top = (view ? view.offsetTop : 0) - box.top;
            const covered = Math.max(0, box.height - top - seen);
            const atEnd = started || list.scrollHeight - list.scrollTop - list.clientHeight < 60;
            foot.style.bottom = `${covered + 10}px`;
            messages.style.top = `${top + 10}px`;
            messages.style.bottom = `${covered + 72}px`;
            if (atEnd) toEnd();  // whoever scrolled up to read stays there
        } else if (typing) {
            typing = false;
            if (document.activeElement === field) field.blur();  // put away with the phone's own key
            foot.style.bottom = messages.style.top = messages.style.bottom = '';
            messages.classList.remove('is-typing');
            if (!byTap) closeSheet();
            letGoTimer = setTimeout(letGo, 1000);
        }
        if (!up) letGo();
    }

    /* The page is tall again: the pile may take its sizes from it. */
    function letGo() {
        clearTimeout(letGoTimer);
        if (!typing) pile.hold(false);
    }

    if (field && matchMedia('(pointer: coarse)').matches) {
        ready.then(() => {
            followKeyboard();
            if (view) {
                view.addEventListener('resize', followKeyboard);
                view.addEventListener('scroll', followKeyboard);
            }
            window.addEventListener('resize', followKeyboard);
            field.addEventListener('blur', followKeyboard);
        });
        // A tap on a button must not take the cursor out of the field: the keyboard would go, and
        // the button would move away under the finger.
        room.addEventListener('mousedown', (event) => {
            if (typing && event.target !== field) event.preventDefault();
        });
    }

    // --- The code, and Invite: a link that opens this room ---

    let copiedTimer = null;

    get('btn-code').addEventListener('click', async () => {
        if (!await copyText(ROOM_CODE)) return;
        const button = get('btn-code');
        const tell = (copied) => {
            button.classList.toggle('is-copied', copied);
            get('copy-text').textContent = copied ? 'Copied!' : 'Copy code';
        };
        tell(true);
        clearTimeout(copiedTimer);
        copiedTimer = setTimeout(() => tell(false), 1800);
        button.querySelectorAll('.room-code__letters svg').forEach((letter, i) => setTimeout(() => {
            squish(letter, 1.3);
            sound.tone(659 + i * 130, { d: 0.22, v: 0.08 });
        }, i * 80));
    });

    /* The phone's share sheet. Where there is none, the link is copied. */
    async function share() {
        const url = `${location.origin}/join/${ROOM_CODE}/`;
        if (navigator.share) {
            try {
                await navigator.share({ title: 'Word Hunt', text: `Play Word Hunt with me. Room ${ROOM_CODE}:`, url });
                return;
            } catch (error) {
                if (error && error.name === 'AbortError') return;  // they closed the share sheet
            }
        }
        if (await copyText(url)) {
            get('invite-text').textContent = 'Copied!';
            setTimeout(() => { get('invite-text').textContent = 'Invite'; }, 2000);
            tellInvite('Link copied. Paste it in your chat.');
        } else {
            window.prompt('Share this link:', url);
        }
    }

    const invites = get('invite-sheet');

    function tellInvite(text) {
        if (invites) get('invite-result').textContent = text;
    }

    // With friends online, Invite shows them and the link. Without, it shares the link right away.
    get('btn-invite').addEventListener('click', () => {
        if (!invites || !invites.querySelector('.invite-row[data-status="online"]:not([hidden])')) {
            share();
            return;
        }
        invites.querySelectorAll('.invite-row').forEach((row) => {
            const face = row.querySelector('.invite-row__face');
            if (!face.firstChild) face.innerHTML = person(row.dataset.friend);
        });
        tellInvite('');
        openSheet(invites, true);
    });

    if (invites) {
        get('btn-share').addEventListener('click', share);
        invites.querySelector('.sheet__close').addEventListener('click', closeSheet);
        invites.querySelectorAll('.invite-row .badge').forEach(name => name.style.setProperty('--badge', badgeOf(name.textContent)));
        // The server sends each friend a notice with this room's code (social/views.py).
        invites.querySelectorAll('[data-invite]').forEach(button => button.addEventListener('click', async () => {
            button.disabled = true;
            try {
                const response = await fetch(`/play/invite/${encodeURIComponent(button.dataset.invite)}/`, {
                    method: 'POST',
                    headers: { 'X-CSRFToken': CSRF_TOKEN },
                    body: new URLSearchParams({ room: ROOM_CODE }),
                });
                tellInvite((await response.json()).message);
            } catch (error) {
                tellInvite("That invite didn't go through. Try again.");
            }
            setTimeout(() => { button.disabled = false; }, 3000);
        }));
    }

    // --- The host frees the seat of someone who closed the page and won't be back ---
    // If they do come back, they sit down again.

    const ask = get('ask');
    let asked = '';        // who the question is about

    /* A tap on a letter. True if it became a question: only for the host, about someone asleep. */
    function askToRemove(name) {
        closeAsk();
        if (!iAmHost() || starting || !people.some(p => p.name === name && p.away && !p.you)) return false;
        asked = name;
        get('ask-words').textContent = `Remove ${name}?`;
        ask.hidden = false;
        // Right above the sleeper, inside the screen.
        const at = pile.at(name);
        const left = Math.max(10, Math.min(room.clientWidth - ask.offsetWidth - 10, at.x - ask.offsetWidth / 2));
        ask.style.left = `${left}px`;
        ask.style.top = `${Math.max(112, at.y - at.size - ask.offsetHeight - 14)}px`;
        get('ask-keep').focus({ preventScroll: true });
        return true;
    }

    function closeAsk() {
        asked = '';
        ask.hidden = true;
    }

    get('ask-keep').addEventListener('click', closeAsk);
    get('ask-remove').addEventListener('click', () => {
        send({ type: 'remove', name: asked });
        closeAsk();
    });
    document.addEventListener('pointerdown', (event) => {
        if (asked && !ask.contains(event.target)) closeAsk();
        if (pinned.classList.contains('is-open') && !pinned.contains(event.target)) openPinned(false);
    });

    connect();
})();
