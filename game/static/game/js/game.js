/**
 * The game: who picks, the chosen word, the hunt, and the word board.
 *
 * Over /ws/game/<code>/ (GameConsumer in game/consumers.py) it hears everything that happens. The
 * server keeps the time and the rules; this page only shows them. The players at the top are
 * players.js, the end of the game is winner.js.
 *
 * The board comes first: while people hunt, nothing on the page changes but the clocks.
 */
(function () {
    'use strict';

    const { esc, icon, letter, overlays, person, pick, sound, still, whenDrawable } = WordHuntLetters;
    const get = id => document.getElementById(id);

    const game = get('game');
    const arena = get('arena');
    const line = get('line');

    let state = '';        // picking, showing, hunting, round_end or game_over (game_manager.py)
    let people = [];       // everyone in the game, as the server lists them
    let picker = '';
    let host = '';
    let word = '';         // the chosen word, until the next turn
    let pickEnds = 0;      // when the picker's 20 seconds are up (the wall clock)
    let ended = false;

    const hidden = () => document.visibilityState === 'hidden';
    const nameFor = name => (name === USERNAME ? 'You' : name);
    const mine = () => people.find(p => p.username === USERNAME);   // nobody, for someone who only watches
    const playing = () => !!mine() && !mine().is_eliminated;
    const canPick = () => state === 'picking' && playing() && picker === USERNAME;
    const canHunt = () => state === 'hunting' && playing() && picker !== USERNAME && !mine().found_current_word;

    const players = WordHuntPlayers.mount(get('players'), get('toasts'), { me: USERNAME, onLast: () => play('tick') });
    const winner = WordHuntWinner.mount({ me: USERNAME, onSound: name => send({ type: 'play_sound', sound: name }) });

    // The letters wait for their font. The board doesn't: its words are only text.
    whenDrawable(() => {
        players.redraw();
        document.querySelectorAll('.show__me').forEach((el) => { el.innerHTML = person(USERNAME); });
        get('show-go').innerHTML = [['G', 'mint'], ['O', 'sky'], ['!', 'pink']]
            .map(([ch, colour], i) => `<span style="--i:${i}">${letter(ch, colour, { plain: true })}</span>`).join('');
    });

    // --- Sounds ---
    // In a game they matter also long after a touch: your turn, the last seconds. The browser
    // may want one touch on the page first; that is all it takes.

    sound.stays = true;
    sound.wake();
    ['pointerdown', 'click'].forEach(type => document.addEventListener(type, () => sound.wake()));

    const TUNES = {
        turn() { sound.tone(600, { d: 0.12, v: 0.2 }); sound.tone(800, { d: 0.2, v: 0.2, at: 0.1 }); },
        tick() { sound.tone(1000, { d: 0.05, v: 0.1, type: 'triangle' }); },
        showing() { sound.tone(800, { d: 0.12, v: 0.08 }); sound.tone(1200, { d: 0.2, v: 0.08, at: 0.15 }); },
        go() { sound.chime(4); sound.chime(7); },
        found() { sound.chime(6); sound.chime(9); },
        wrong() { sound.tone(200, { d: 0.1, v: 0.06 }); },
        round() { sound.tone(500, { d: 0.1, v: 0.08 }); sound.tone(500, { d: 0.3, v: 0.08, at: 0.15 }); },
        out() { sound.tone(300, { to: 100, d: 0.5, v: 0.15, type: 'triangle' }); },
        over() { [523, 659, 784, 1047].forEach((note, i) => sound.tone(note, { at: i * 0.09, d: 0.5, v: 0.09 })); },
    };

    // Behind another app (on a call, most likely) only your own turn is heard, and its last seconds
    // (countPick). Anything else would only be noise on the call.
    function play(name) {
        if (hidden() && name !== 'turn' && name !== 'tick') return;
        sound.soon(TUNES[name]);
    }

    // --- The connection ---

    const CLOSE_CANNOT_JOIN = 4004;  // consumers.py: the room can't take this socket, so don't retry
    const LONGEST_WAIT = 10000;
    const TRIES_IN_BACK = 15;        // behind another app it gives up after these; in front, never
    const LOST_AFTER = 1500;         // a shorter break isn't worth a word

    let ws = null;
    let attempts = 0;
    let retry = null;
    let lost = false;        // the line says so
    let lostTimer = null;
    let leaving = false;

    function connect() {
        clearTimeout(retry);
        const scheme = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const socket = new WebSocket(`${scheme}//${window.location.host}/ws/game/${ROOM_CODE}/`);
        ws = socket;

        socket.onopen = () => {
            attempts = 0;
            if (hidden()) send({ type: 'hidden' });
        };

        socket.onclose = (event) => {
            if (socket !== ws) return;  // an older socket that was already replaced
            if (event.code === CLOSE_CANNOT_JOIN) {
                // The game is gone (the server restarted, or it ended long ago): the join page says so.
                // Whoever is reading the results keeps them.
                if (!ended) window.location.href = `/join/${ROOM_CODE}/`;
                return;
            }
            // After the end a new socket would only watch the room's next game: Play again goes
            // straight to the room when there is no connection.
            if (leaving || ended || (hidden() && attempts >= TRIES_IN_BACK)) return;
            retry = setTimeout(connect, Math.min(1000 * Math.pow(2, attempts), LONGEST_WAIT));
            attempts++;
            if (!lostTimer) lostTimer = setTimeout(() => { lost = true; showLine(); }, LOST_AFTER);
        };

        socket.onmessage = event => handle(JSON.parse(event.data));
    }

    const connected = () => !!ws && ws.readyState === WebSocket.OPEN;

    function send(message) {
        if (!connected()) return false;
        ws.send(JSON.stringify(message));
        return true;
    }

    /* Back in front: say so, or reconnect at once if the phone dropped the socket meanwhile. */
    function comeBack() {
        if (leaving) return;
        if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
            attempts = 0;
            connect();
        } else {
            send({ type: 'visible' });
        }
    }

    // Behind another app or a locked screen, the others see "Away"; the game goes on either way.
    document.addEventListener('visibilitychange', () => {
        if (hidden()) send({ type: 'hidden' });
        else comeBack();
    });

    window.addEventListener('online', () => {
        if (!connected()) comeBack();
    });

    window.addEventListener('pagehide', () => {
        leaving = true;
        if (ws) ws.close();
    });

    // Back with the browser's Back button: a page it kept from before would show an old game.
    window.addEventListener('pageshow', (event) => {
        if (event.persisted) window.location.reload();
    });

    function handle(message) {
        // After the end this page only hears noise and the way back to the room. The room may soon
        // play its next game, and that is no longer this page's.
        if (ended && message.type !== 'play_sound' && message.type !== 'redirect_to_lobby') return;
        switch (message.type) {
            case 'game_state':
                found();
                sync(message);
                break;
            case 'new_turn':
                play('round');
                sync(message);
                break;
            case 'presence':
                // Someone went to another app, or came back. Only their card changes.
                people = message.players;
                show();
                break;
            case 'word_picked':
                picked(message);
                break;
            case 'hunt_start':
                hunt(message);
                break;
            case 'player_found':
                someoneFound(message);
                break;
            case 'player_eliminated':
                someoneOut(message);
                break;
            case 'round_end':
                state = 'round_end';
                people = message.players;
                show();
                break;
            case 'game_over':
                over(message);
                break;
            case 'play_sound':
                winner.cheer(message.sound, message.sender);
                break;
            case 'redirect_to_lobby':
                goToRoom();
                break;
            case 'spectator_update':
                showWatchers(message.spectators);
                break;
        }
    }

    /* The connection is back: whatever the line said about it goes. */
    function found() {
        clearTimeout(lostTimer);
        lostTimer = null;
        lost = false;
    }

    // --- The whole game at once: on (re)connecting, and at each new turn ---

    function sync(message) {
        if (ended) return;  // the results stay until their reader is done with them
        if (message.state === 'lobby') {
            // Everyone went back to the room while this page was away.
            goToRoom();
            return;
        }
        state = message.state;
        people = message.players;
        picker = message.current_picker || '';
        host = message.creator || '';
        word = message.chosen_word || '';
        pickEnds = Date.now() + (message.pick_time_remaining || 0) * 1000;
        if (message.spectators) showWatchers(message.spectators);
        // The word and GO! belong to a turn that is over. "Time's up!" and "Your turn!" stay
        // their own time: a round often ends right when someone's time runs out.
        if (covering === get('show-word') || covering === get('show-go')) uncover();
        if (state === 'game_over') {
            // It ended while this page was away. The results can be told from the players alone.
            // Only the winner's seconds can't: the server counts those its own way.
            const ranked = [...people].sort((a, b) => a.is_eliminated - b.is_eliminated || b.words_found - a.words_found);
            const left = ranked.find(p => !p.is_eliminated);
            over({ winner: left ? left.username : null, time_remaining: null, leaderboard: ranked }, true);
            return;
        }
        lay(message.board);
        // Coming back: the word this page had marked is marked again.
        const chosen = word && wordOnBoard(word);
        if (chosen && picker === USERNAME) chosen.classList.add('is-chosen');
        if (chosen && playing() && mine().found_current_word) chosen.classList.add('found');
        show();
        // A turn is said once, also to a page that reconnects in the middle of it.
        const turn = `${picker} ${message.board.length ? message.board[0].word : ''}`;
        if (canPick() && toldTurn !== turn) {
            toldTurn = turn;
            yourTurn();
        }
        countPick();
        tellOut();
    }

    /* Each part of the page only changes where something did. */
    function show() {
        players.show(people, { picker, host, state });
        arena.classList.toggle('is-closed', !canPick() && !canHunt());
        showLine();
    }

    // --- The one line that says what is going on ---

    function showLine() {
        const chosen = `<b>${esc(word)}</b>`;
        let kind = '';
        let mark = 'timer';
        let text = '';
        let count = false;
        if (lost) {
            [mark, text] = ['again', 'Reconnecting…'];
        } else if (state === 'picking') {
            count = true;
            if (canPick()) [kind, mark, text] = ['is-yours', 'tap', 'Your turn! Tap a word'];
            else text = `<span class="line__name">${esc(picker)}</span>&nbsp;is picking a word…`;
        } else if (state === 'showing') {
            [mark, text] = ['eyes', picker === USERNAME ? `You picked ${chosen}` : `Remember ${chosen}`];
        } else if (state === 'hunting') {
            if (canHunt()) [kind, mark, text] = ['is-hunt', 'search', `Find ${chosen}!`];
            else if (playing() && mine().found_current_word) [kind, mark, text] = ['is-found', 'sparkle', 'You found it!'];
            else if (playing() && picker === USERNAME) [mark, text] = ['eyes', `You picked ${chosen}. Now watch!`];
            else [mark, text] = ['eyes', `They look for ${chosen}`];
        } else if (state === 'round_end') {
            [mark, text] = ['sparkle', 'Round over. Next turn…'];
        }

        const html = text && `<span class="line__pill">${icon(mark)}<span class="line__text">${text}</span>${count ? '<i aria-hidden="true"></i>' : ''}</span>`;
        if (html !== line.dataset.said) {
            line.dataset.said = html;
            line.className = `line ${kind}`;
            line.innerHTML = html;
        }
        writeCount();
    }

    // --- The picker has 20 seconds ---

    let pickTimer = null;
    let lastTick = 0;

    const secondsToPick = () => Math.floor((pickEnds - Date.now()) / 1000);

    function writeCount() {
        const count = line.querySelector('i');
        const seconds = String(Math.max(1, secondsToPick()));
        if (count && count.textContent !== seconds) count.textContent = seconds;
    }

    /* Once a second, on the second. At zero the picker's page picks any word, as before. */
    function countPick() {
        clearTimeout(pickTimer);
        if (state !== 'picking') return;
        const seconds = secondsToPick();
        if (seconds <= 0) {
            if (canPick()) {
                const words = arena.querySelectorAll('.arena-word');
                if (words.length) send({ type: 'pick_word', word: pick([...words]).dataset.word });
            }
            return;
        }
        writeCount();
        // The last five seconds tick for everyone in front of the game. Behind another app, only
        // for the picker: someone else's turn is no reason to make noise on a call.
        if (seconds <= 5 && seconds !== lastTick && (!hidden() || picker === USERNAME)) {
            lastTick = seconds;
            play('tick');
        }
        pickTimer = setTimeout(countPick, pickEnds - Date.now() - seconds * 1000 + 20);
    }

    // --- The board. Its words, colours, fonts and places come from the server (words.py) ---

    function lay(board) {
        arena.innerHTML = board.map(w => `<div class="arena-word" data-word="${esc(w.word)}" style="left:${w.x}%;top:${w.y}%;font-size:${w.fontSize}px;color:${esc(w.color)};font-family:${esc(w.font || "'Fredoka', cursive")};transform:translate(-50%,-50%) rotate(${w.rotation}deg)">${esc(w.word)}</div>`).join('');
    }

    const wordOnBoard = text => [...arena.children].find(el => el.dataset.word === text);

    /* A word on the board does something small: the transform it stands with stays under it. */
    function nudge(el, frames, duration) {
        if (still()) return;
        const base = el.style.transform;
        el.animate(frames.map(f => ({ transform: `${base} ${f}` })), { duration, easing: 'ease-out' });
    }

    arena.addEventListener('click', (event) => {
        const el = event.target.closest('.arena-word');
        if (!el || arena.classList.contains('is-closed')) return;
        const tapped = el.dataset.word;
        if (canPick()) {
            send({ type: 'pick_word', word: tapped });
        } else if (canHunt() && word && tapped !== word) {
            nudge(el, ['translateX(0)', 'translateX(-5px)', 'translateX(5px)', 'translateX(0)'], 220);
            play('wrong');
        } else if (canHunt() && send({ type: 'found_word', word: tapped })) {
            el.classList.add('found');
            nudge(el, ['scale(1)', 'scale(1.3)', 'scale(1)'], 380);
        }
    });

    // --- What covers the board for a moment: one at a time ---

    let covering = null;
    let coverTimer = null;

    function cover(el, ms) {
        uncover();
        covering = el;
        el.hidden = false;
        if (ms) coverTimer = setTimeout(() => uncover(true), ms);
    }

    function uncover(slowly) {
        clearTimeout(coverTimer);
        const el = covering;
        covering = null;
        if (!el) return;
        if (!slowly || still() || hidden()) {
            el.hidden = true;
            return;
        }
        el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200 }).onfinish = () => {
            if (covering !== el) el.hidden = true;
        };
    }

    // "Your turn!" and "Time's up!" go with a tap, so that tap can't pick a word by mistake.
    ['show-turn', 'show-out'].forEach(id => get(id).addEventListener('click', () => uncover()));

    let toldTurn = '';

    function yourTurn() {
        play('turn');
        cover(get('show-turn'), 2000);
        if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    }

    /* My time is up: said once. */
    let toldOut = false;

    function tellOut() {
        const me = mine();
        if (toldOut || !me || !me.is_eliminated) return;
        toldOut = true;
        cover(get('show-out'), 4000);
    }

    // --- A turn: someone picks, everyone sees the word for six seconds, then the hunt ---

    const WORD_COLOURS = ['pink', 'peach', 'grape', 'sky'];

    /*
     * The winner page is laid out once, unseen, a second into the first chosen word: the word
     * covers the board and nobody can tap. A slow phone would otherwise pause at the end, finding
     * fonts and emoji for the first time (winner.js, rehearse).
     */
    let rehearsed = false;

    function rehearse() {
        if (rehearsed) return;
        rehearsed = true;
        setTimeout(() => { if (!ended) winner.rehearse(people); }, 1000);
    }

    function picked(message) {
        state = 'showing';
        word = message.word;
        picker = message.picker;
        clearTimeout(pickTimer);
        play('showing');
        show();
        const el = wordOnBoard(word);
        if (picker === USERNAME && el) el.classList.add('is-chosen');  // the picker sees it under the hunt

        get('show-who').textContent = `${nameFor(picker)} picked`;
        const letters = get('show-letters');
        letters.style.setProperty('--n', word.length);
        letters.setAttribute('aria-label', word);
        letters.innerHTML = [...word].map((ch, i) => `<span style="--i:${i}">${letter(ch, WORD_COLOURS[i % 4], { plain: true })}</span>`).join('');
        cover(get('show-word'));
        rehearse();
    }

    function hunt(message) {
        state = 'hunting';
        people = message.players;
        play('go');
        cover(get('show-go'), 800);  // taps go through it to the board
        show();
    }

    function someoneFound(message) {
        people = message.players;
        const me = message.username === USERNAME;
        if (me) {
            const el = wordOnBoard(word);
            if (el) el.classList.add('found');
            play('found');
        }
        show();
        players.toast(message.username, `${me ? 'You' : message.username} found it! ${message.time_taken}s`);
    }

    function someoneOut(message) {
        people = message.players;
        show();
        if (message.username === USERNAME) {
            play('out');
            tellOut();
            return;
        }
        players.toast(message.username, message.reason === 'left' ? `${message.username} left the game` : `${message.username} is out of time!`);
    }

    // --- The end ---

    function over(message, late) {
        if (ended) return;
        ended = true;
        state = 'game_over';
        clearTimeout(pickTimer);
        uncover();
        sheets.close();
        players.stop();
        game.hidden = true;
        winner.show(message);
        if (!late) play('over');
    }

    function goToRoom() {
        if (leaving) return;  // on its way already: once more would start the page again
        leaving = true;
        window.location.href = `/lobby/${ROOM_CODE}/`;
    }

    function goHome() {
        leaving = true;
        if (ws) ws.close();
        window.location.href = '/';
    }

    get('btn-home').addEventListener('click', goHome);

    const again = get('btn-again');  // not for someone who only watched
    if (again) {
        again.addEventListener('click', () => {
            again.disabled = true;
            get('again-text').textContent = 'Gathering…';
            // The server opens the room again and says so. Without an answer, go there anyway:
            // the room opens itself again for whoever comes back first.
            send({ type: 'play_again' });
            setTimeout(goToRoom, connected() ? 3000 : 0);
        });
    }

    // --- Exit, and the list of who watches: they open over the game, one at a time ---

    const veil = get('veil');
    const sheets = overlays((open) => {
        veil.hidden = !open;
        get('btn-watchers').setAttribute('aria-expanded', String(open === get('watchers')));
    });

    veil.addEventListener('click', () => sheets.close());
    get('exit-stay').addEventListener('click', () => sheets.close());
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') sheets.close();
    });

    // Leaving puts a player out at once, as the question warns. Going to another app doesn't.
    // Whoever is out already, or only watches, just goes.
    get('btn-exit').addEventListener('click', () => {
        if (!playing()) goHome();
        else sheets.open(get('exit-ask'));
    });

    get('exit-leave').addEventListener('click', () => {
        send({ type: 'leave' });
        goHome();
    });

    const watchers = get('btn-watchers');

    function showWatchers(names) {
        watchers.hidden = !names.length;
        get('watchers-count').textContent = names.length;
        get('watchers-list').innerHTML = names.map(name => `<li>${esc(nameFor(name))}</li>`).join('');
        if (!names.length && sheets.now === get('watchers')) sheets.close();
    }

    watchers.addEventListener('click', () => {
        if (sheets.now === get('watchers')) sheets.close();
        else sheets.open(get('watchers'));
    });

    /* A small microphone by the letter of everyone in the voice chat (voice/static/voice/voice.js). */
    window.addEventListener('wordhunt:voice', event => players.voices(event.detail.voices));

    connect();
})();
