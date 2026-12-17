/**
 * Voice chat in a game room: peer to peer (WebRTC), up to four players.
 *
 * The server (voice/consumers.py) only introduces players and passes their messages over
 * /ws/voice/<room>/: each pair's offer and answer, and their network candidates. The sound
 * goes straight between browsers, or through a TURN relay (voice/ice.py) when a network won't
 * allow that, never through our server.
 *
 * Being in voice survives moving between the lobby and game pages: the next page rejoins by
 * itself (sessionStorage), and the browser doesn't ask for the microphone again.
 */
(function () {
    'use strict';

    const ROOM = window.VOICE_ROOM;
    const ME = window.VOICE_ME;
    const REMEMBER = `voice:${ROOM}`;   // sessionStorage: 'on' while in this room's voice chat
    const CLOSE_CANNOT_JOIN = 4004;     // the room is gone, voice is full (4), or it's a random match

    let ws = null;
    let mic = null;          // this player's microphone stream
    let iceServers = [];
    let muted = false;
    let state = 'off';
    let note = '';
    let silent = false;      // the browser wants a tap before it plays the others (autoplay rules)
    let audioContext = null;
    const peers = {};        // name -> {pc, audio, pending candidates, muted}
    const levels = {};       // name -> AnalyserNode, to see who is speaking
    const lastHeard = {};    // name -> when they were last loud enough

    // --- The bar: in the page's #voice-slot (the room, the game's header), or floating ---

    const bar = document.createElement('div');
    bar.className = 'voice-bar';
    const slot = document.getElementById('voice-slot');
    if (!slot) {
        bar.classList.add('voice-bar--floating');
        document.body.classList.add('has-floating-voice');  // room below the page for the bar
    }
    (slot || document.body).appendChild(bar);

    function chip(name, isMuted) {
        const el = document.createElement('span');
        el.className = 'voice-chip' + (isMuted ? ' is-muted' : '');
        el.dataset.voice = name;
        el.title = name === ME ? 'You' : name;
        el.textContent = name.charAt(0);
        return el;
    }

    // The room has the new look's icons (letters.js). The game's page still has the icon font.
    const ICON_FONT = { mic: 'ph-microphone', 'mic-off': 'ph-microphone-slash', 'hang-up': 'ph-phone-x', speaker: 'ph-speaker-high' };

    function button(act, icon, label, extra) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'voice-btn' + (extra ? ' ' + extra : '');
        el.dataset.act = act;
        el.title = label;
        el.setAttribute('aria-label', label);
        el.innerHTML = window.WordHuntLetters ? WordHuntLetters.icon(icon) : `<i class="ph-duotone ${ICON_FONT[icon]}"></i>`;
        return el;
    }

    function render() {
        bar.textContent = '';
        if (state === 'on') {
            const mute = button('mute', muted ? 'mic-off' : 'mic', muted ? 'Unmute' : 'Mute', muted ? 'is-muted' : '');
            mute.setAttribute('aria-pressed', String(muted));
            bar.appendChild(mute);
            const people = document.createElement('span');
            people.className = 'voice-people';
            people.appendChild(chip(ME, muted));
            Object.keys(peers).forEach(name => people.appendChild(chip(name, peers[name].muted)));
            bar.appendChild(people);
            bar.appendChild(button('leave', 'hang-up', 'Leave voice', 'voice-btn--leave'));
        } else if (state === 'connecting') {
            const wait = button('wait', 'mic', 'Connecting voice', 'voice-btn--wait');  // keeps the microphone's place
            wait.disabled = true;
            bar.appendChild(wait);
            bar.insertAdjacentHTML('beforeend', '<span class="voice-note" role="status">Connecting voice…</span>');
        } else {
            const join = button('join', 'mic', 'Join voice chat', 'voice-btn--join');
            join.insertAdjacentHTML('beforeend', '<span>Voice</span>');
            bar.appendChild(join);
        }
        if (silent && state === 'on') {
            const hear = button('hear', 'speaker', 'Tap to hear the others', 'voice-btn--hear');
            hear.insertAdjacentHTML('beforeend', '<span>Tap to hear the others</span>');
            bar.appendChild(hear);
        }
        if (note) {
            const words = document.createElement('span');
            words.className = 'voice-note';
            words.setAttribute('role', 'status');
            words.textContent = note;
            bar.appendChild(words);
            // Long enough to read it. Then it goes: in the room it stands over the text field.
            setTimeout(() => words.remove(), 6000);
            note = '';
        }
        // The room draws a microphone by each talker's name (game/static/game/js/pile.js).
        const voices = {};
        if (state === 'on') {
            voices[ME] = muted;
            Object.keys(peers).forEach(name => { voices[name] = peers[name].muted; });
        }
        window.dispatchEvent(new CustomEvent('wordhunt:voice', { detail: { voices } }));
    }

    bar.addEventListener('click', (event) => {
        const act = event.target.closest('[data-act]');
        if (!act) return;
        if (act.dataset.act === 'join') join();
        else if (act.dataset.act === 'mute') toggleMute();
        else if (act.dataset.act === 'leave') leave();
        else if (act.dataset.act === 'hear') hearEveryone();
    });

    // --- Joining and leaving ---

    async function join() {
        state = 'connecting';
        note = '';
        render();
        try {
            const response = await fetch(`/voice/ice/?room=${encodeURIComponent(ROOM)}`);
            iceServers = (await response.json()).iceServers;
            mic = await navigator.mediaDevices.getUserMedia({
                audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
                video: false,
            });
        } catch (error) {
            sessionStorage.removeItem(REMEMBER);
            state = 'off';
            note = error && error.name === 'NotAllowedError' ? 'Allow the microphone to talk.' : "Voice couldn't start.";
            render();
            return;
        }
        mic.getAudioTracks().forEach(track => { track.enabled = !muted; });
        sessionStorage.setItem(REMEMBER, 'on');
        listenTo(ME, mic);
        connect();
    }

    function connect() {
        const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
        const socket = new WebSocket(`${protocol}//${location.host}/ws/voice/${encodeURIComponent(ROOM)}/`);
        ws = socket;
        socket.onopen = () => {
            state = 'on';
            render();
            if (muted) send({ type: 'mute', muted: true });
        };
        socket.onmessage = (event) => handle(JSON.parse(event.data));
        socket.onclose = (event) => {
            if (socket !== ws) return;
            Object.keys(peers).forEach(closePeer);
            if (event.code === CLOSE_CANNOT_JOIN) {
                stopMic();
                sessionStorage.removeItem(REMEMBER);
                state = 'off';
                note = 'Voice is full or not available here.';
                render();
            } else if (mic) {
                state = 'connecting';
                render();
                setTimeout(connect, 2000);  // dropped: back in while still in voice
            }
        };
    }

    function leave() {
        sessionStorage.removeItem(REMEMBER);
        const socket = ws;
        ws = null;
        if (socket) socket.close();
        Object.keys(peers).forEach(closePeer);
        stopMic();
        state = 'off';
        note = '';
        render();
    }

    function stopMic() {
        if (mic) mic.getTracks().forEach(track => track.stop());
        mic = null;
        stopListening(ME);
    }

    function toggleMute() {
        muted = !muted;
        if (mic) mic.getAudioTracks().forEach(track => { track.enabled = !muted; });
        send({ type: 'mute', muted });
        render();
    }

    function send(message) {
        if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
    }

    function signal(to, data) {
        send({ type: 'signal', to, data });
    }

    // --- Talking to each player (one RTCPeerConnection each) ---

    function handle(message) {
        switch (message.type) {
            case 'peers':  // everyone already talking: the newcomer calls each
                message.peers.forEach(call);
                render();
                break;
            case 'peer_joined':  // they'll call us; a page of theirs from before is gone
                closePeer(message.name);
                render();
                break;
            case 'peer_left':
                closePeer(message.name);
                render();
                break;
            case 'signal':
                onSignal(message.from, message.data);
                break;
            case 'peer_muted':
                if (peers[message.name]) {
                    peers[message.name].muted = message.muted;
                    render();
                }
                break;
        }
    }

    function newPeer(name) {
        const pc = new RTCPeerConnection({ iceServers });
        const audio = new Audio();
        audio.autoplay = true;
        const peer = { pc, audio, pending: [], muted: false };
        peers[name] = peer;
        mic.getTracks().forEach(track => pc.addTrack(track, mic));
        pc.onicecandidate = (event) => {
            if (event.candidate) signal(name, { candidate: event.candidate });
        };
        pc.ontrack = (event) => {
            audio.srcObject = event.streams[0];
            audio.play().catch(offerToHear);
            listenTo(name, event.streams[0]);
        };
        pc.onconnectionstatechange = () => {
            // A path that failed (a network change): one side, the same one each time, tries again.
            if (pc.connectionState === 'failed' && ME < name) call(name, true);
        };
        return peer;
    }

    async function call(name, restart) {
        const peer = (restart && peers[name]) || newPeer(name);
        await peer.pc.setLocalDescription(await peer.pc.createOffer({ iceRestart: !!restart }));
        signal(name, { sdp: peer.pc.localDescription });
    }

    async function onSignal(name, data) {
        if (!mic) return;
        let peer = peers[name];
        try {
            if (data.sdp) {
                if (data.sdp.type === 'offer') {
                    peer = peer || newPeer(name);
                    await peer.pc.setRemoteDescription(data.sdp);
                    await peer.pc.setLocalDescription(await peer.pc.createAnswer());
                    signal(name, { sdp: peer.pc.localDescription });
                } else if (peer) {
                    await peer.pc.setRemoteDescription(data.sdp);
                }
                if (peer) {
                    for (const candidate of peer.pending.splice(0)) {
                        await peer.pc.addIceCandidate(candidate).catch(() => {});
                    }
                }
                render();
            } else if (data.candidate && peer) {
                if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(data.candidate).catch(() => {});
                else peer.pending.push(data.candidate);
            }
        } catch (error) {
            console.warn('Voice: could not connect to', name, error);
        }
    }

    function closePeer(name) {
        const peer = peers[name];
        if (!peer) return;
        peer.pc.close();
        peer.audio.srcObject = null;
        delete peers[name];
        stopListening(name);
    }

    // A page that rejoined by itself may not play sound until it's tapped (autoplay rules).
    function offerToHear() {
        silent = true;
        render();
    }

    function hearEveryone() {
        silent = false;
        Object.values(peers).forEach(peer => peer.audio.play().catch(() => {}));
        if (audioContext) audioContext.resume();
        render();
    }

    // --- Who is speaking: a ring on their chip, or their letter talks (anything with data-voice) ---

    const LOUD = 0.02;
    const HOLD = 400;        // a breath between two words isn't silence
    const samples = new Float32Array(512);
    let listening = null;    // the timer, only while there is someone to listen to

    function listenTo(name, stream) {
        try {
            audioContext = audioContext || new (window.AudioContext || window.webkitAudioContext)();
            const analyser = audioContext.createAnalyser();
            analyser.fftSize = 512;
            audioContext.createMediaStreamSource(stream).connect(analyser);
            levels[name] = analyser;
            listening = listening || setInterval(listen, 150);
        } catch (error) {
            // Nobody is seen speaking, but the sound itself still plays.
        }
    }

    function stopListening(name) {
        delete levels[name];
        delete lastHeard[name];
        showSpeaking(name, false);
        if (Object.keys(levels).length) return;
        clearInterval(listening);
        listening = null;
    }

    function listen() {
        const now = performance.now();
        Object.entries(levels).forEach(([name, analyser]) => {
            analyser.getFloatTimeDomainData(samples);
            let sum = 0;
            for (const sample of samples) sum += sample * sample;
            if (Math.sqrt(sum / samples.length) > LOUD) lastHeard[name] = now;
            showSpeaking(name, now - lastHeard[name] < HOLD && !(name === ME && muted));
        });
    }

    function showSpeaking(name, speaking) {
        document.querySelectorAll(`[data-voice="${CSS.escape(name)}"]`).forEach(el => {
            el.classList.toggle('is-speaking', speaking);
        });
    }

    render();
    if (sessionStorage.getItem(REMEMBER) === 'on') join();
})();
