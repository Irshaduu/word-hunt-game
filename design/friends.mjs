/* Pretend friends for a room on this computer, to see how it looks when everyone is there. Nothing to install: it needs Node.

     node design/friends.mjs KQZ                    nine friends come into room KQZ on http://localhost:8000
     node design/friends.mjs KQZ 5 --wide           five of them, with names of ten wide letters
     node design/friends.mjs KQZ --at http://localhost:8002

   They come in, say something now and then, fall asleep and wake up, until you press Ctrl+C. Then they leave, and their guest
   accounts are deleted. When the game starts they play too: they pick words and find them, each at their own speed, and make
   some noise at the end. After your Play again they come back to the room. They only ever visit a server at home: never the
   live game. */
const args = process.argv.slice(2), at = args.includes('--at') ? args[args.indexOf('--at') + 1] : 'http://localhost:8000';
const [code, count = '9'] = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--at');
if (!/^[a-z]{3}$/i.test(code || '')) { console.log('Which room? For example: node design/friends.mjs KQZ'); process.exit(1); }
const server = new URL(at);
if (!/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(server.hostname)) { console.log('Only on this computer or at home, please: not ' + server.hostname); process.exit(1); }

const NAMES = args.includes('--wide')
  ? ['Mwmwmwmwmw', 'Wmwmwmwmwm', 'Wwwwwwwwww', 'Mmmmmmmmmm', 'Oooooooooo', 'Gggggggggg', 'Aaaaaaaaaa', 'Dddddddddd', 'Uuuuuuuuuu']
  : ['Kai', 'Mina', 'Noor', 'Theo', 'Yuki', 'Leo', 'Valentina', 'Ravi', 'Bea'];
const LINES = ['hiii', 'ready when you are', 'one more round?', 'wait, getting water', 'so close last time!', 'my cat wants to play too', 'who picks first?', 'finally everyone is here', 'let’s go', 'no mercy today'];
const sleep = ms => new Promise(r => setTimeout(r, ms)), pick = list => list[Math.floor(Math.random() * list.length)];
const cookies = r => r.headers.getSetCookie().map(c => c.split(';')[0]);

/* In as a guest, the way anyone comes in: the home page, then the guest form. */
async function guest(name) {
  for (const tried of [name, ...[2, 3, 4, 5].map(n => name.slice(0, 9) + n)]) {
    const home = await fetch(server), token = /name="csrfmiddlewaretoken" value="(\w+)"/.exec(await home.text())[1];
    // Ten guests an hour may come from one address, so each friend gives another one.
    const address = [10, ...Array.from({ length: 3 }, () => 1 + Math.floor(Math.random() * 250))].join('.');
    const r = await fetch(new URL('/guest/', server), {
      method: 'POST', redirect: 'manual', body: new URLSearchParams({ username: tried, csrfmiddlewaretoken: token }),
      headers: { cookie: cookies(home).join('; '), referer: server.href, 'x-forwarded-for': address },
    });
    const cookie = cookies(r).join('; '), signedIn = await (await fetch(server, { headers: { cookie } })).text();
    if (signedIn.includes('/logout/')) return { name: tried, cookie };
  }
  throw new Error(`The names ${name} and ${name}2 to 5 are all taken.`);
}

const friends = [];
async function come(name) {
  const f = await guest(name), open = path => new WebSocket(new URL(path, at.replace(/^http/, 'ws')), { headers: { cookie: f.cookie, origin: server.origin } });
  f.ws = open(`/ws/lobby/${code.toUpperCase()}/`); f.awake = true; f.send = m => f.ws.readyState === 1 && f.ws.send(JSON.stringify(m));
  await new Promise((ok, no) => { f.ws.onopen = ok; f.ws.onerror = () => no(new Error('The room did not open. Is the server running?')); });
  f.ws.onclose = e => { if (e.code === 4004 && !f.playing) { console.log('That room is gone, full, or already playing.'); leave(); } };
  f.ws.onmessage = e => { if (JSON.parse(e.data).type === 'game_starting') play(f, open); };
  friends.push(f); console.log(`${f.name} is here`);
}

/* In the game: the picker picks a word after a moment, the others find it, each at their own speed. */
function play(f, open) {
  if (f.playing) return;
  f.playing = true; f.speed = 0.6 + Math.random() * 1.2;
  if (f === friends[0]) console.log('The game starts, and your friends play too.');
  const lobby = f.ws; f.ws = open(`/ws/game/${code.toUpperCase()}/`); setTimeout(() => lobby.close(), 500);
  let hunts = 0;
  f.ws.onmessage = (e) => {
    const m = JSON.parse(e.data), me = (m.players || []).find(p => p.username === f.name);
    const words = m.board ? m.board.map(w => w.word) : null;
    if (words) f.words = words;
    if (m.chosen_word) f.word = m.chosen_word;
    if (words && m.state === 'picking' && m.current_picker === f.name) setTimeout(() => f.send({ type: 'pick_word', word: pick(f.words) }), 2500 + Math.random() * 2500);
    if (m.type === 'word_picked') f.word = m.word;
    if (m.type === 'hunt_start' && me && !me.is_eliminated && f.word) {
      const hunt = ++hunts, word = f.word;
      if (Math.random() < 0.12) return;  // now and then someone just doesn't see it
      setTimeout(() => { if (hunts === hunt) f.send({ type: 'found_word', word }); }, (3000 + Math.random() * 9000) * f.speed);
    }
    if (m.type === 'game_over') {
      if (friends.indexOf(f) < 2) setTimeout(() => f.send({ type: 'play_sound', sound: friends.indexOf(f) ? 'airhorn' : 'clap' }), 2500 + friends.indexOf(f) * 1800);
      if (f === friends[0]) console.log('The game is over. Press Play again, and your friends come back to the room after you.');
      comeBack(f);
    }
  };
}

/* After the game they wait for Play again: the room is open again once the spectator page sends them there. */
async function comeBack(f) {
  for (let i = 0; i < 300 && !leaving; i++) {
    await sleep(2000);
    const r = await fetch(new URL(`/spectate/${code.toUpperCase()}/`, server), { headers: { cookie: f.cookie }, redirect: 'manual' }).catch(() => null);
    if (!r || !(r.headers.get('location') || '').includes('/lobby/')) continue;
    f.ws.close(); f.playing = false;
    f.ws = new WebSocket(new URL(`/ws/lobby/${code.toUpperCase()}/`, at.replace(/^http/, 'ws')), { headers: { cookie: f.cookie, origin: server.origin } });
    f.ws.onmessage = e => { if (JSON.parse(e.data).type === 'game_starting') play(f, path => new WebSocket(new URL(path, at.replace(/^http/, 'ws')), { headers: { cookie: f.cookie, origin: server.origin } })); };
    if (f === friends[0]) console.log('Your friends are back in the room.');
    return;
  }
}

let leaving = false;
async function leave() {
  if (leaving) return; leaving = true;
  await Promise.all(friends.map(async f => { f.send({ type: 'leave' }); await fetch(new URL('/logout/', server), { headers: { cookie: f.cookie }, redirect: 'manual' }).catch(() => {}); f.ws.close(); }));
  process.exit(0);
}
process.on('SIGINT', leave); process.on('SIGTERM', leave);

try {
  for (const name of NAMES.slice(0, Math.min(9, +count))) { await come(name); await sleep(400); }
  console.log('Everyone is in. Press Ctrl+C when you have seen enough.');
  for (let n = 0; !leaving; n++) {
    await sleep(3500 + Math.random() * 2500);
    if (friends.some(x => x.playing)) continue;  // in the game they only play
    const awake = friends.filter(f => f.awake), f = n % 3 === 2 ? pick(friends) : pick(awake);
    if (n % 3 === 2 && (awake.length > 1 || !f.awake)) { f.awake = !f.awake; f.send({ type: f.awake ? 'visible' : 'hidden' }); } else if (f.awake) f.send({ type: 'chat', text: LINES[n % LINES.length] });
  }
} catch (error) { console.log(error.message); await leave(); }
