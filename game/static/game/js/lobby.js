/**
 * The room: where people gather before a game and come back to after it.
 * Seats (who is here, away or talking), the chat, the host's pinned note, and Start,
 * over /ws/lobby/<code>/ (LobbyConsumer in game/consumers.py).
 */

(function() {
    'use strict';

    // --- Constants ---
    const ANIMAL_EMOJIS = ['🐱', '🐶', '🦊', '🐰', '🐻', '🐼', '🐨', '🦁', '🐸', '🐵'];
    const AVATAR_COLORS = [
        'rgba(255,107,157,0.2)', 'rgba(192,132,252,0.2)', 'rgba(103,232,249,0.2)',
        'rgba(251,191,36,0.2)', 'rgba(52,211,153,0.2)', 'rgba(251,113,133,0.2)',
        'rgba(129,140,248,0.2)', 'rgba(34,211,238,0.2)', 'rgba(249,115,22,0.2)',
        'rgba(45,212,191,0.2)',
    ];

    // --- Audio System ---
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    let audioCtx = null;

    function initAudio() {
        if (!audioCtx) audioCtx = new AudioContext();
        if (audioCtx.state === 'suspended') audioCtx.resume();
    }

    document.addEventListener('click', () => { if (!audioCtx) initAudio(); }, { once: true });

    function playEpicStartSound() {
        initAudio();
        if (!audioCtx) return;
        const now = audioCtx.currentTime;
        try {
            // Epic rising chord
            const freqs = [261.63, 329.63, 392.00, 523.25]; // C major chord
            freqs.forEach((freq, i) => {
                const osc = audioCtx.createOscillator();
                const gain = audioCtx.createGain();
                osc.type = 'square';
                osc.frequency.setValueAtTime(freq, now + i * 0.1);
                // pitch bend up
                osc.frequency.exponentialRampToValueAtTime(freq * 2, now + 2.0);
                
                gain.gain.setValueAtTime(0, now + i * 0.1);
                gain.gain.linearRampToValueAtTime(0.15, now + i * 0.1 + 0.1);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 2.5);
                
                osc.connect(gain);
                gain.connect(audioCtx.destination);
                osc.start(now + i * 0.1);
                osc.stop(now + 2.5);
            });
            
            // Bass drop sweep
            const bass = audioCtx.createOscillator();
            const bassGain = audioCtx.createGain();
            bass.type = 'sawtooth';
            bass.frequency.setValueAtTime(150, now);
            bass.frequency.exponentialRampToValueAtTime(40, now + 2.0);
            bassGain.gain.setValueAtTime(0.3, now);
            bassGain.gain.exponentialRampToValueAtTime(0.001, now + 2.0);
            bass.connect(bassGain);
            bassGain.connect(audioCtx.destination);
            bass.start(now);
            bass.stop(now + 2.0);
        } catch(e) {}
    }

    // --- WebSocket Setup ---
    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProtocol}//${window.location.host}/ws/lobby/${ROOM_CODE}/`;

    let ws = null;
    let reconnectAttempts = 0;
    let reconnectTimer = null;
    let intentionalDisconnect = false;
    const MAX_RECONNECT = 10;
    const CLOSE_CANNOT_JOIN = 4004;  // consumers.py: the room can't take this socket, so don't retry

    function connect() {
        clearTimeout(reconnectTimer);
        const socket = new WebSocket(wsUrl);
        ws = socket;

        socket.onopen = () => {
            console.log('Lobby WS connected');
            reconnectAttempts = 0;
            if (document.visibilityState === 'hidden') send({ type: 'hidden' });
        };

        socket.onclose = (e) => {
            console.log('Lobby WS closed:', e.code);
            if (socket !== ws) return;  // an older socket that was already replaced
            if (e.code === CLOSE_CANNOT_JOIN) {
                // The room is gone, full or already playing: the join page says which.
                window.location.href = `/join/${ROOM_CODE}/`;
                return;
            }
            if (!intentionalDisconnect && reconnectAttempts < MAX_RECONNECT) {
                const delay = Math.min(1000 * Math.pow(2, reconnectAttempts), 10000);
                reconnectAttempts++;
                reconnectTimer = setTimeout(connect, delay);
            }
        };

        socket.onerror = (e) => {
            console.error('Lobby WS error:', e);
        };

        socket.onmessage = (event) => {
            const data = JSON.parse(event.data);
            handleMessage(data);
        };
    }

    function send(message) {
        if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
    }

    function handleMessage(data) {
        switch (data.type) {
            case 'player_update':
                if (!data.players.some(p => p.username === USERNAME)) {
                    // The host freed my seat while I was away: sit down again once I'm back.
                    intentionalDisconnect = true;
                    if (ws) ws.close();
                    comeBack();
                    break;
                }
                noteArrivals(data);
                updatePlayerList(data.players, data.creator);
                showNote(data.announcement, USERNAME === data.creator);
                break;
            case 'chat':
                addChat(data.from, data.text);
                break;
            case 'game_starting':
                // Show visual feedback that it's starting
                const btn = document.getElementById('btn-start');
                if (btn) {
                    btn.innerHTML = '<i class="ph-duotone ph-rocket-launch" style="font-size: 1.4rem; margin-right: 8px;"></i> Starting...';
                    btn.disabled = true;
                }
                const msg = document.querySelector('.waiting-message p');
                if (msg) msg.textContent = 'Game is starting! Get ready...';
                
                playEpicStartSound();
                setTimeout(navigateToGame, 2500);
                break;
            case 'match_cancelled': {
                // A random match the others never arrived at: back into the queue.
                const note = document.querySelector('.waiting-message p');
                if (note) note.textContent = "The others didn't arrive. Finding new players…";
                intentionalDisconnect = true;
                setTimeout(() => { window.location.href = '/play/random/'; }, 2000);
                break;
            }
            case 'error':
                showError(data.message);
                break;
        }
    }

    // --- UI Updates ---

    const SPECIAL_AVATARS = {
        "Soo": { emoji: "🐼", color: "rgba(52,211,153,0.2)" },
        "Chanie": { emoji: "🐼", color: "rgba(52,211,153,0.2)" },
        "Soochan": { emoji: "🐼", color: "rgba(52,211,153,0.2)" },
        "Mile": { emoji: "🐱", color: "rgba(255,107,157,0.2)" },
        "Kamila": { emoji: "🐱", color: "rgba(255,107,157,0.2)" },
        "Poocha": { emoji: "🐱", color: "rgba(255,107,157,0.2)" },
        "Neko": { emoji: "🐱", color: "rgba(255,107,157,0.2)" }
    };

    // The practice opponent (BOT_NAME in game_manager.py). An exact match, so a player
    // called "Robocop" keeps an animal. It sits with its own glass face (.robo-face in style.css).
    const BOT_NAME = "Robo";
    const BOT_AVATAR = { emoji: '<span class="robo-face" aria-hidden="true"><i></i></span>', color: "transparent" };

    function getAvatarForName(name) {
        if (name === BOT_NAME) return BOT_AVATAR;
        for (const [key, avatar] of Object.entries(SPECIAL_AVATARS)) {
            if (name.startsWith(key)) {
                return avatar;
            }
        }

        let hash = 0;
        for (let i = 0; i < name.length; i++) {
            hash = ((hash << 5) - hash + name.charCodeAt(i)) | 0;
        }
        const idx = Math.abs(hash) % ANIMAL_EMOJIS.length;
        return {
            emoji: ANIMAL_EMOJIS[idx],
            color: AVATAR_COLORS[idx],
        };
    }

    const SEATS = 10;        // a game holds ten
    let voices = {};         // name -> muted, for everyone in the voice chat (from voice.js)

    function updatePlayerList(players, creator) {
        const listEl = document.getElementById('player-list');
        const countEl = document.getElementById('player-count');
        const isHostNow = (USERNAME === creator);
        // Away is only shown: everyone with a seat plays, and the host can call them back first.
        const away = players.filter(p => !p.is_connected).length;

        countEl.textContent = `${players.length} of ${SEATS}`;

        listEl.innerHTML = '';
        players.forEach(player => {
            const avatar = getAvatarForName(player.username);
            const isYou = player.username === USERNAME;
            const isAway = !player.is_connected;

            const seat = document.createElement('div');
            seat.className = 'seat' + (isAway ? ' is-away' : '') + (isYou ? ' is-you' : '');
            seat.dataset.name = player.username;
            seat.innerHTML = `
                <div class="seat__avatar" style="background: ${avatar.color}">${avatar.emoji}</div>
                <span class="seat__name">${escapeHtml(player.username)}</span>
                <span class="seat__tag">${isAway ? 'Away' : (isYou ? 'You' : '')}</span>
            `;
            const box = seat.querySelector('.seat__avatar');
            box.dataset.voice = player.username;  // voice.js rings it while they speak
            if (player.avatar) {
                // Their Google picture, which the server only ever takes from Google's CDN.
                const img = document.createElement('img');
                img.src = player.avatar;
                img.alt = '';
                img.referrerPolicy = 'no-referrer';
                box.textContent = '';
                box.style.background = 'transparent';
                box.appendChild(img);
            }
            if (player.username === creator) {
                box.insertAdjacentHTML('afterend', '<span class="seat__host" title="Host"><i class="ph-duotone ph-crown-simple"></i></span>');
            }
            if (isHostNow && !isYou && isAway) {
                // For someone who closed the page and won't be back. If they do come back, they sit down again.
                const remove = document.createElement('button');
                remove.type = 'button';
                remove.className = 'seat__remove';
                remove.title = `Remove ${player.username}`;
                remove.setAttribute('aria-label', `Remove ${player.username}`);
                remove.innerHTML = '<i class="ph-bold ph-x"></i>';
                remove.addEventListener('click', () => send({ type: 'remove', name: player.username }));
                seat.appendChild(remove);
            }
            listEl.appendChild(seat);
        });
        for (let i = players.length; i < SEATS; i++) {
            const empty = document.createElement('button');
            empty.type = 'button';
            empty.className = 'seat seat--empty';
            empty.setAttribute('aria-label', 'Invite someone to this seat');
            empty.innerHTML = `<div class="seat__avatar"><i class="ph-bold ph-plus"></i></div><span class="seat__name">${i + 1}</span>`;
            empty.addEventListener('click', invite);
            listEl.appendChild(empty);
        }
        showVoices();

        // Friends already in the room drop out of the invite list.
        const inRoom = players.map(p => p.username);
        document.querySelectorAll('[data-invite]').forEach(button => {
            button.closest('.friend-row').hidden = inRoom.includes(button.dataset.invite);
        });

        // Update host UI dynamically
        const startWrapper = document.getElementById('start-action-wrapper');
        const waitingMsg = document.getElementById('waiting-message');
        
        if (isHostNow && !AUTO_START) {
            if (startWrapper) startWrapper.style.display = 'flex';
            if (waitingMsg) waitingMsg.style.display = 'none';
            
            const startBtn = document.getElementById('btn-start');
            const noteEl = document.getElementById('btn-start-note');
            if (startBtn && noteEl) {
                if (players.length >= 2) {
                    startBtn.disabled = false;
                    noteEl.textContent = away
                        ? `${players.length} players, ${away} away. Call them back, or start anyway.`
                        : `${players.length} players ready!`;
                } else {
                    startBtn.disabled = true;
                    noteEl.textContent = 'Need at least 2 players';
                }
            }
        } else {
            if (startWrapper) startWrapper.style.display = 'none';
            if (waitingMsg) waitingMsg.style.display = 'block';
        }
    }

    function navigateToGame() {
        window.location.href = `/game/${ROOM_CODE}/`;
    }

    function showError(message) {
        alert(message); // Simple for now
    }

    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    // --- Event Listeners ---

    // Start Game button
    const btnStart = document.getElementById('btn-start');
    if (btnStart) {
        btnStart.addEventListener('click', () => {
            send({ type: 'start_game' });
        });
    }

    // --- Who is in the voice chat: a small microphone on their seat (voice/static/voice/voice.js) ---

    function showVoices() {
        document.querySelectorAll('#player-list .seat[data-name]').forEach(seat => {
            const old = seat.querySelector('.seat__mic');
            if (old) old.remove();
            const name = seat.dataset.name;
            if (!(name in voices)) return;
            const mic = document.createElement('span');
            mic.className = 'seat__mic' + (voices[name] ? ' is-muted' : '');
            mic.innerHTML = `<i class="ph-bold ${voices[name] ? 'ph-microphone-slash' : 'ph-microphone'}"></i>`;
            seat.appendChild(mic);
        });
    }

    window.addEventListener('wordhunt:voice', (event) => {
        voices = event.detail.voices;
        showVoices();
    });

    // --- The host's pinned note ---

    const noteBox = document.getElementById('room-note');
    const noteAdd = document.getElementById('btn-note-add');
    const noteEdit = document.getElementById('btn-note-edit');
    let noteText = '';

    function showNote(text, isHost) {
        noteText = text || '';
        document.getElementById('room-note-text').textContent = noteText;
        noteBox.hidden = !noteText;
        noteEdit.hidden = !isHost;
        noteAdd.hidden = !isHost || !!noteText || AUTO_START;
    }

    function changeNote() {
        const text = prompt('A note everyone in the room sees. Leave it empty to take it down.', noteText);
        if (text !== null) send({ type: 'announce', text });
    }
    noteAdd.addEventListener('click', changeNote);
    noteEdit.addEventListener('click', changeNote);

    // --- Chat: passed along by the server, never stored ---

    const chatLines = document.getElementById('chat-lines');
    const chatForm = document.getElementById('chat-form');

    function addLine(build) {
        if (!chatLines) return;
        const line = document.createElement('div');
        line.className = 'chat-line';
        build(line);
        chatLines.appendChild(line);
        while (chatLines.children.length > 200) chatLines.firstChild.remove();
        chatLines.scrollTop = chatLines.scrollHeight;
    }

    function addChat(from, text) {
        addLine(line => {
            const who = document.createElement('b');
            who.textContent = from === USERNAME ? 'You' : from;
            line.append(who, document.createTextNode(' ' + text));
        });
    }

    function addNews(text) {
        addLine(line => {
            line.classList.add('chat-line--news');
            line.textContent = text;
        });
    }

    // Who came and went since the last list, and, the first time, how the game before ended.
    let seated = null;
    function noteArrivals(data) {
        const names = data.players.map(p => p.username);
        if (seated === null) {
            const last = data.last_game;
            if (last && last.winner) addNews(`Last game: ${last.winner} won with ${Math.round(last.seconds)} seconds left.`);
            else addNews(`Welcome to room ${ROOM_CODE}. Chat isn't stored: it's gone once you leave.`);
        } else {
            names.filter(n => !seated.includes(n)).forEach(n => addNews(`${n} joined the room`));
            seated.filter(n => !names.includes(n)).forEach(n => addNews(`${n} left the room`));
        }
        seated = names;
    }

    if (chatForm) {
        chatForm.addEventListener('submit', (event) => {
            event.preventDefault();
            const input = document.getElementById('chat-input');
            if (input.value.trim()) send({ type: 'chat', text: input.value });
            input.value = '';
        });
    }

    // --- Invite: a link that opens this room (the phone's share sheet, or copied) ---

    async function invite() {
        const url = `${location.origin}/join/${ROOM_CODE}/`;
        const text = `Play Word Hunt with me. Room ${ROOM_CODE}:`;
        if (navigator.share) {
            try {
                await navigator.share({ title: 'Word Hunt', text, url });
                return;
            } catch (error) {
                if (error && error.name === 'AbortError') return;  // they closed the share sheet
            }
        }
        const done = () => {
            const btn = document.getElementById('btn-copy');
            btn.innerHTML = '<i class="ph-bold ph-check"></i> Link copied';
            setTimeout(() => { btn.innerHTML = '<i class="ph-duotone ph-share-network"></i> Invite'; }, 2000);
        };
        const byHand = () => {
            const textarea = document.createElement('textarea');
            textarea.value = url;
            textarea.style.position = 'fixed';
            document.body.appendChild(textarea);
            textarea.select();
            try {
                document.execCommand('copy');
                done();
            } catch (error) {
                alert(`Share this link: ${url}`);
            }
            document.body.removeChild(textarea);
        };
        if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(done).catch(byHand);
        else byHand();
    }
    document.getElementById('btn-copy').addEventListener('click', invite);

    // Leave gives the seat up. Nothing else does: going to another app only shows as "Away".
    const btnExitLobby = document.querySelector('.btn-exit-lobby');
    if (btnExitLobby) {
        btnExitLobby.addEventListener('click', () => {
            intentionalDisconnect = true;
            send({ type: 'leave' });
            if (ws) ws.close();
        });
    }

    // Back in front: say so, or reconnect at once if the phone dropped the socket meanwhile.
    function comeBack() {
        if (document.visibilityState !== 'visible') return;
        intentionalDisconnect = false;
        if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
            reconnectAttempts = 0;
            connect();
        } else {
            send({ type: 'visible' });
        }
    }

    // Behind another app or a locked screen, the others see "Away" and can call this player back.
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') send({ type: 'hidden' });
        else comeBack();
    });

    window.addEventListener('pagehide', () => {
        intentionalDisconnect = true;
        if (ws) ws.close();
    });

    // Invite friends: the server sends each a notice with this room's code (social/views.py).
    document.querySelectorAll('[data-invite]').forEach(button => {
        button.addEventListener('click', async () => {
            const result = document.getElementById('invite-result');
            button.disabled = true;
            try {
                const response = await fetch(`/play/invite/${encodeURIComponent(button.dataset.invite)}/`, {
                    method: 'POST',
                    headers: { 'X-CSRFToken': CSRF_TOKEN },
                    body: new URLSearchParams({ room: ROOM_CODE }),
                });
                result.textContent = (await response.json()).message;
            } catch (e) {
                result.textContent = "That invite didn't go through. Try again.";
            }
            setTimeout(() => { button.disabled = false; }, 3000);
        });
    });

    // --- Initialize ---
    connect();

})();
