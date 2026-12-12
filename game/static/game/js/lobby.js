/**
 * Lobby WebSocket logic for Word Hunt.
 * Handles player list updates and game start.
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
                updatePlayerList(data.players, data.creator);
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

    function updatePlayerList(players, creator) {
        const listEl = document.getElementById('player-list');
        const countEl = document.getElementById('player-count');
        const isHostNow = (USERNAME === creator);
        // Away is only shown: everyone with a seat plays, and the host can call them back first.
        const away = players.filter(p => !p.is_connected).length;

        countEl.textContent = `(${players.length}/10)`;

        listEl.innerHTML = '';
        players.forEach((player, index) => {
            const avatar = getAvatarForName(player.username);
            const isHost = player.username === creator;
            const isYou = player.username === USERNAME;

            const item = document.createElement('div');
            item.className = player.is_connected ? 'player-item' : 'player-item is-away';
            item.style.animationDelay = `${index * 0.1}s`;

            let badges = '';
            if (isHost) badges += '<span class="player-badge badge-host">Host</span>';
            if (isYou) badges += '<span class="player-badge badge-you">You</span>';
            if (!player.is_connected) badges += '<span class="player-badge badge-away">Away</span>';

            item.innerHTML = `
                <div class="player-avatar" style="background: ${avatar.color}">${avatar.emoji}</div>
                <span class="player-name">${escapeHtml(player.username)}</span>
                ${badges}
            `;
            if (isHostNow && !isYou && !player.is_connected) {
                // For someone who closed the page and won't be back. If they do come back, they sit down again.
                const remove = document.createElement('button');
                remove.type = 'button';
                remove.className = 'btn-remove-seat';
                remove.title = `Remove ${player.username}`;
                remove.setAttribute('aria-label', `Remove ${player.username}`);
                remove.innerHTML = '<i class="ph-bold ph-x"></i>';
                remove.addEventListener('click', () => send({ type: 'remove', name: player.username }));
                item.appendChild(remove);
            }
            if (player.avatar) {
                // Their Google picture, which the server only ever takes from Google's CDN.
                const img = document.createElement('img');
                img.src = player.avatar;
                img.alt = '';
                img.referrerPolicy = 'no-referrer';
                const box = item.querySelector('.player-avatar');
                box.textContent = '';
                box.style.background = 'transparent';
                box.appendChild(img);
            }

            listEl.appendChild(item);
        });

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

    // Copy room code
    document.getElementById('btn-copy').addEventListener('click', () => {
        function success() {
            const btn = document.getElementById('btn-copy');
            btn.innerHTML = '✅ Copied!';
            setTimeout(() => { btn.innerHTML = '<i class="ph-duotone ph-copy"></i> Copy'; }, 2000);
        }

        function fallback() {
            const textarea = document.createElement('textarea');
            textarea.value = ROOM_CODE;
            textarea.style.position = 'fixed';
            document.body.appendChild(textarea);
            textarea.select();
            try {
                document.execCommand('copy');
                success();
            } catch (err) {
                alert("Failed to copy code: " + ROOM_CODE);
            }
            document.body.removeChild(textarea);
        }

        if (navigator.clipboard && window.isSecureContext) {
            navigator.clipboard.writeText(ROOM_CODE).then(success).catch(fallback);
        } else {
            fallback();
        }
    });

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
