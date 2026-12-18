# Word Hunt Game - Architecture & Trade-Offs

This document outlines the core architectural decisions made for the Word Hunt Game. Our primary constraint was creating a real-time, low-latency multiplayer experience with a strict operating cost of **$0 per month**.

## 1. Product Context: The "Zero-Friction" Requirement
This project was built to solve a specific UX problem: enabling immediate, frictionless multiplayer engagement during casual group calls with friends and family. 

Standard multiplayer web apps often suffer from high barriers to entry (app store downloads, email verification, complex lobbies). To ensure players could join a game mid-conversation without breaking the flow of a call, the architecture was driven by a strict "zero-friction" requirement:
- **PWA Integration:** Installable directly to the home screen, avoiding mandatory app-store distribution.
- **Frictionless Authentication:** Lightweight identity using a display name and a PIN of 4 letters or numbers, suitable for the intended casual multiplayer use case.
- **3-Letter Room Codes:** Ultra-short room codes (`XKQ`) specifically designed to be easily spoken out loud over a voice call.

The technical trade-offs detailed below (such as in-memory state and SQLite) were chosen explicitly because they perfectly satisfy this small-scale, high-speed UX requirement without introducing unnecessary backend complexity or cost.

## 2. Zero-Cost Infrastructure Constraint ($0 Philosophy)

Most real-time web applications default to using managed services (e.g., managed Redis, hosted PostgreSQL, Vercel/Supabase). While these are excellent for massive scale, they introduce recurring monthly costs. 

To achieve a true $0 operating cost while supporting our target audience, we made the following intentional design trade-offs:

- **Neon PostgreSQL vs. SQLite:** User profiles, leaderboard stats, and sessions are stored in a managed PostgreSQL instance on [Neon](https://neon.tech) (free tier). This provides true persistence that survives Render service restarts and deployments — the root cause of the original ephemeral data loss on free-tier SQLite. Neon's free tier (1 GB of storage, 100 compute-hours a month) is more than sufficient for the intended user base. [ROADMAP.md](ROADMAP.md) lists every free-tier limit the game has to fit, and the rules that keep it inside them.
- **Local Development Fallback:** When the `DB_HOST` environment variable is absent (i.e., on a developer's machine), `settings.py` automatically falls back to SQLite. This means contributors can clone and run the project locally with zero external setup — no Neon account or credentials required.
- **Versions are pinned, not chased (December 2026).** `requirements.txt` names an exact version of every package, including the ones Daphne pulls in (Twisted, autobahn), so a deploy installs what the tests ran on and a new release can't break the site by itself. `.python-version` (3.12) is read by both Render and CI; Render ignores `runtime.txt`, so until then the live site ran whatever Python was Render's default when the service was made. Django stays on 5.2, the long-term-support line. To update: change a pin, run the tests, deploy.

## 3. In-Memory State Management & YAGNI

The system uses Django Channels with the `InMemoryChannelLayer` and a global Python dictionary (`ROOMS = {}`) to manage the entire game state.

- **Why Not Redis?** Introducing a message broker like Redis is standard practice for horizontal scaling. However, our target scale is **up to 100-200 concurrent users** (friends, family, and extended social circles). Deploying a distributed caching layer for 200 users violates the YAGNI (You Aren't Gonna Need It) principle. 
- **The Trade-Off:** The `InMemoryChannelLayer` locks the application to a **single server instance**. For our specified user base, this single-instance architecture is not a bottleneck; rather, it's a highly efficient design that eliminates network latency between the app server and a cache layer, keeping latency low and avoiding unnecessary infrastructure complexity.
- **Spectators & State Hardening:** Since all room state (including player lists, spectator sets, and active game phases) is tracked purely in memory, we enforce strict state-machine rules (preventing unauthorized re-entry to LOBBY) and utilize dictionary copying during iterations to prevent concurrency issues common in asynchronous WebSocket environments.

## 4. Hybrid Audio System

The game uses two complementary audio strategies:

**Procedural Audio (Web Audio API):** All core game sound effects — the start fanfare, countdown ticks, elimination buzzer, and victory chord — are synthesized mathematically in real-time using the browser's native **Web Audio API**. This requires zero audio files, adds zero latency, and reduces the application's static footprint.

**Soundboard (a duck and a clap):** After a game, everyone can make noise. The clap is a compressed `.mp3` file served by WhiteNoise, because real applause is not feasible to synthesize. It loads when the game ends, from its hashed address, so a browser keeps it for good, and it is decoded once and played through the Web Audio API too: an iPhone wants a tap of its own for every `<audio>` it plays, so a friend's noise was silent there. The duck is made in code (`winner.js`): a falling buzz through the shapes of a beak, five quacks that get shorter and quieter, as ducks really laugh. It took the place of an air horn (December 2026), which annoyed: a 47 KB file that blared for almost three seconds. The duck is soft, a little higher or lower every time, and nothing to load.

**When sounds play.** The game's own sounds come from `sound` in `letters.js`. Elsewhere they play only for a few seconds after a touch, so a phone lying on the table stays quiet. In the game (`sound.stays`) they are heard any time, as before, except behind another app: there only your own turn and its last seconds sound, as the player is most likely on a call.

The two systems co-exist cleanly: the Web Audio API handles all in-game real-time audio, and one static file is the clap after it.

## 5. Real-Time Reconnection Strategy

Real-world mobile networks are flaky. To handle this:
- We don't instantly remove players from a game upon WebSocket disconnect.
- Instead, the server marks them as `is_connected = False`.
- When the client reconnects (using exponential backoff), the server automatically resyncs the entire current game state payload, allowing them to resume exactly where they left off without losing their time bank.
- **Away is only shown (December 2026).** People play while they're on a call in another app, so they leave the page all the time. A page that goes behind another app tells the server (`hidden`, then `visible`), and a lost socket counts the same. The others see "Away" in the lobby and on the scoreboard, and can call the player back. It changes no rule: the seat, the host and the place in the game stay, and a game starts with everyone seated. Only the Leave button gives a seat up. The host can free the seat of someone away who won't be back; if they do come back, their page sits them down again.
- **Pages know when to stop.** A socket that can't join (the room is gone after a restart, full or already playing, or nobody is signed in) is accepted and then closed with code `4004`. The page stops retrying and opens `/join/<code>/`, which says why.
- **Back from the background.** Returning to a lobby or game page reconnects at once instead of waiting out the backoff.
- **Mid-game, only Leave and the clock take a player out.** A player who is away keeps playing: in a hunt their time bank runs down like anyone's who hasn't found the word, and a picker who is away gets a word picked after the usual 20 seconds. Earlier, 30 seconds away put a player out, and a lobby seat was freed after two minutes; both timers interrupted games between friends and are gone. The cost: a round can wait on a player who never comes back, until their clock runs out (100 seconds over the whole game at most). Pages are counted per player (`page_shown`, `page_hidden`), so a second tab, or a page left over from before Play Again, never marks anyone away.

## 6. Soundboard Architecture & Spam Prevention

The post-game soundboard allows all players in a room to trigger shared sound effects (Quack 🦆, Clap 👏) that every connected client hears simultaneously. The design prioritizes fun without compromising server performance:

- **Transport:** Sound trigger events use the existing game WebSocket connection (`game_{room_code}` channel group). No new connections or infrastructure is required.
- **Server-Side Rate Limiting:** Each `GameConsumer` instance tracks `self.last_sound_time`. If a player sends a `play_sound` message within **2 seconds** of their last one, the server silently discards it. This makes spam physically impossible regardless of client-side behavior.
- **Allowlisting:** The server only broadcasts sounds whose names are in the explicit allowlist `['airhorn', 'clap']`, preventing injection of arbitrary sound names. (The duck kept the name of the air horn, so the server didn't change.)
- **Client-Side UX:** The soundboard buttons are visually disabled for 2 seconds after each press, providing immediate feedback and discouraging repeated tapping.
- **Playback:** The clap is decoded once when the game ends. Every noise starts new sources on the game's audio context, so sounds from different players overlap without conflict (`winner.js`).
- **Attribution:** A friend's sound flies up from its button with the friend's name (`winner.js`, December 2026). It was a toast for a second.

## 7. Sign in with Google

Google sign-in uses Google's own button (Google Identity Services) and checks its result on the server, without django-allauth:

- **The page gets an ID token.** After the player picks an account, Google hands the page a JWT and the page posts it to `/auth/google/`. Nothing else from the browser is trusted.
- **The server checks it** (`accounts/google.py`): RS256 signature against Google's published keys (PyJWT's `PyJWKClient`, cached for six hours, so most sign-ins make no request to Google), audience equal to our client ID, issuer Google, not expired. The account is identified by `sub`, which never changes.
- **Names stay the key.** A returning account (`PlayerProfile.google_sub`) is signed in. A PIN player who is signed in links Google instead. Someone new chooses a game name under the same rules as a PIN sign-up (`accounts/names.py`), and gets an account with no usable password.
- **What is stored:** `google_sub`, a number, and nothing else. Google also says the email address, the name and the picture; they are never looked at, except the first name, which is offered once as a game name and then forgotten, also by the session of someone who never chooses (December 2026; until then the picture was saved and shown).
- **Two headers change.** `Cross-Origin-Opener-Policy: same-origin-allow-popups`, because Google's popup reports back to the page that opened it, which Django's default `same-origin` blocks. And `Referrer-Policy: strict-origin-when-cross-origin`, because Google's button checks which site it's on from the Referer, which Django's default `same-origin` leaves out. That is the browsers' own default: other sites get the origin only, never a path.
- **Off until configured:** with no `GOOGLE_CLIENT_ID`, the button isn't rendered and nothing else changes.

Finished games between people are kept as `Match` and `MatchPlayer` rows. They're written in the same transaction as the stats, once per game, so Neon only wakes when a game ends.

## 8. Friends and Who Is Online

Friendships are rows people own, so they live in Postgres (`social/models.py`, rules in `social/rules.py`). Who is online is not, so it stays in memory (`social/presence.py`):

- **One app-wide socket.** `base.html` loads `social/me.js` on every page for a signed-in player, and it keeps `/ws/me/` open. That socket carries friends' status, friend requests and, from Phase 4, invites and match offers. Each player's sockets join one channel-layer group (`user_<id>`), so a message reaches every open page of theirs.
- **Presence is a counter.** A player is online while they have at least one `/ws/me/` open. They're "in a game" while a game page is open too. The last socket closing starts a 10-second grace before friends hear "offline", so moving between pages never flickers.
- **Postgres is read only on events.** The friends list is loaded when a socket opens and when a friendship changes. Nothing is polled, so Neon still sleeps when nobody plays (rule 2 in [ROADMAP.md](ROADMAP.md)).
- **Pages tell each other.** A friend-request button is an ordinary POST. The view writes the row, then `social/notify.py` sends `friend_request` or `friends_changed` to the players' groups, and their open pages update.
- **A restart forgets presence**, and that's fine: every page's socket reconnects within seconds and rebuilds it.

## 9. Invites and Random Matches

- **An invite is only a notice.** The invite view checks friendship and online status, makes a room (or uses the lobby the inviter is in), and sends `invite` with the room code to the friend's `/ws/me/` group. Joining goes through the ordinary `/join/<code>/`. Nothing about invites is stored. Declining is relayed only to someone whose invite actually reached that page, so nobody can be sent declines at random.
- **The queue is a dict in memory** (`game/matchmaking.py`), oldest first. A page joins over `/ws/me/` and leaves when that page closes. Each entry remembers the socket that asked, so closing a second tab doesn't cancel the wait in the first.
- **Matching:** at 4 waiting it matches at once; at 2 or 3 it waits 4 seconds for more. Groups skip pairs who blocked each other, which is read once per match.
- **A random match's room knows who it's for** (`GameRoom.expected`). The lobby socket starts the game when the last of them arrives. A timer started with the room starts it with whoever came after 20 seconds, or closes it and sends a lone player back to the queue. Play Again turns it into an ordinary host-started room. `matchmade` stays set, so strangers never get voice chat (Phase 5).

## 10. Voice in Game Rooms

Voice is WebRTC, peer to peer: the sound goes straight between browsers and never through Render (rule 1 in [ROADMAP.md](ROADMAP.md)).

- **The server only introduces.** `/ws/voice/<room>/` (`voice/consumers.py`) keeps, in memory, who is in each room's voice chat. It passes each pair's offer, answer and ICE candidates only to the player they're addressed to: a few KB per pair. The newcomer calls everyone already talking, so two players never call each other at once.
- **Up to four.** In a mesh, each phone uploads its voice once per listener, so a fifth is turned away. More would need a server in the middle (section 12).
- **ICE servers** (`voice/ice.py`): STUN finds a direct path for most pairs. For networks that won't allow one, many mobile carriers among them, a TURN relay carries the sound. Two are supported, and one is enough: Metered's Open Relay (20 GB a month free, no card) and Cloudflare's TURN (1,000 GB free, but it asks for a card; used first if both are set). The server asks the relay for credentials once an hour, so its key never reaches a browser, and hands them only to players in a room with voice, so nobody can fetch them to relay anything else. Cloudflare's last four hours; Metered's don't expire, which is the price of no card. A relayed pair uses roughly 30 to 70 MB an hour, so 20 GB is some hundreds of relayed pair-hours a month. Without keys, voice works wherever direct paths do.
- **Across pages.** Lobby and game are separate pages (Phase 1 decision), so `voice.js` remembers in `sessionStorage` that the player is in voice, and the next page rejoins without asking for the microphone again. It remembers a closed microphone too: whoever muted themselves in the room is still muted when the game starts. On the server, the newer socket replaces the older one, and the older one's close can't take the player out.
- **One button while you talk.** The red phone that hangs up appears only beside a closed microphone. The first tap has already made you silent, and the microphone keeps its place, so a second tap can't hang up by mistake.
- **Safety.** No voice in random matches. People who blocked each other are never introduced, and their sockets pass nothing between them, even if a page tried.

## 11. The Room (December 2026)

Most players are on a call in another app (HelloTalk, WhatsApp) and switch to Word Hunt to play. So the lobby became one room, laid out like the rooms they already know, and it must cost nothing when they don't use its extras.

- **One page, one socket.** The room is the lobby page (`templates/game/lobby.html`, `lobby.js`) over the lobby socket it already had (`LobbyConsumer`). Who is here, the chat, the host's pinned message and Start all travel on it. After a game, Play Again brings everyone back to the same room, and its first line says who won.
- **Ten places**, because a game holds ten. How everyone looks, sleeps (section 5) and talks is section 14.
- **Chat is passed along, never stored**: 300 characters, one message a second per page, the last 200 lines kept by each page. People who blocked each other don't read each other: each socket reads its player's blocks from Postgres once, when it opens (never on a timer, rule 2).
- **The host's pinned message** is one string on the room, up to 200 characters, sent with the player list. The host pins something that was said; an empty string takes it down.
- **Voice is the game's own** (section 10): peer to peer, up to four talking. `voice.js` tells the page who is in voice with a `wordhunt:voice` event, and marks whoever speaks on any element with their name in `data-voice`, so the room draws both without knowing how voice works.
- **Not in random matches.** Strangers get no chat, as they get no voice: nobody there could be reported.
- **An invite link survives signing in.** `/join/ABC/` opened by someone signed out lands on the home page as `?next=`. The room's code is kept in the session, and the home page sends them on once they're signed in. Only that one shape of link is followed.

## 12. The Old Voice Rooms (gone)

Public rooms where up to eight strangers talked and typed, through Cloudflare's SFU, with an owner's tools and reports: built in October 2026, never switched on (Cloudflare asks for a card), and taken out in December 2026, because the room above replaced them and a public list needs moderation nobody has time for. The last commit that has them is `0ddfd9c`.

## 13. The Home Page and Guests (December 2026)

The owner asked for a home page with no clutter: nothing to read twice, nothing to scroll on a phone.

- **Signed out, one form at a time.** Register, Login or Guest, with placeholders instead of labels. Under them, Google and Guest share a row. After a wrong PIN or a taken guest name the same form comes back (`auth_form` in the session, read once by `landing`).
- **Guest replaced "Try the demo".** A guest picks a free name (the same rules as any name, `accounts/names.py`) and is signed in with no PIN, then lands on the home page like anyone else, or goes on to the room an invite link named. The limits are the demo's: off the leaderboard, no friends, 10 an hour per address.
- **A guest stays, and can be kept.** The profile page offers a guest a PIN (`set_pin`) or Google (the link a PIN player already had). Either one is a way back in, so `is_guest` goes off: same name, same stats, now on the leaderboard and able to add friends. A guest with neither can't be signed in to again, so two things delete it: signing out (the page asks first), and its sign-in running out after a year (cleared when the next guest is made, never on a timer).
- **Google's button is Google's.** It draws itself in an iframe at a fixed width, so `google_button.html` measures its place and tells Google that width. The text is "Sign in", the shortest Google offers, so it fits beside Guest on a 320px phone. Its place is `color-scheme: light`, as Google's page is: in a dark one, browsers paint white corners behind it. On a profile a padlock of mint lace stands beside it. The button is in English there, because in some languages Google's words are wider than the place.
- **For every circle, and not "a children's game".** Family, friends, the office and friends online all play it, parents with their children too. The front page says so with a joke that adults get ("before your friends, your boss and your kids"), and About shows it: four circles, and in the family's a kitten stands beside its mother. It never says "for children": Google doesn't allow its sign-in in apps made mainly for children, laws on children's data would ask for their parents' consent, a room has chat and voice that nobody moderates, and everyone else would take it for a baby game. The words on the board were already chosen for all ages (`test_words.py`).
- **Signed in, four even buttons** in a grid: Create and Join, then Random match and Practice with Robo. Each label is two short lines, so all four read the same.
- **The round buttons at the top** each have a small name under them (Menu, Live, Ranks, Friends, Profile).
- How it looks since December 2026, and how Join works, is in section 14.

## 14. The New Look: Squishy Letters (December 2026)

The owner picked the look from live models. The model, its code, and the rules that keep it light are in [design/squishy-letters](design/squishy-letters/README.md). It moved into the app page by page (Phase 8 in [ROADMAP.md](ROADMAP.md)): the room, the home page, the game, and then every other page. The first look is gone, with its icon font.

- **One file draws everyone** (`js/letters.js`). A player is the first letter of their name: seven layers of the same SVG text make the lace, with a face and the ears of their animal. Robo is a ball of glass. There are no pictures and no library. Animal and colour come from the name alone (`lookOf`), with the sum the room always used, so everyone sees the same friend and nobody lost their animal.
- **Every colour is a variable** at the top of `style.css`, so another theme is a change in one place.
- **The pile** (`js/pile.js`) is a small physics loop: up to ten balls on a surface of thirty points. A letter is drawn once, at its biggest, and after that only its transform changes. The jelly changes its shape on every frame, so it has a canvas of its own. The loop stops when everything lies still, behind another app, and while a list is open over it.
- **Only what changed is touched.** The server sends the whole list each time somebody switches apps. `show()` compares it with who is there, and adds, removes, wakes or puts to sleep. The first list after connecting says who is here, not who just came, so those are placed unseen: nobody falls from the sky for something that happened while nobody looked.
- **Names and messages never mix.** A name is a badge in its letter's colour, never wider than the letter. What people say is in one place above everyone, two lines at most, and the pile stays below it: a newcomer takes the lowest free place, and a letter that still lies too high hops down. If there is no lower place, everyone gets a little smaller (`tidy()`).
- **A start needs no second page.** `game_starting` throws the letters into the sky for 1.3 seconds (it was a wait of 2.5), and then the game opens. A page that was away goes straight on, because the game's clock is running.
- **The keyboard** covers half a phone. While someone types, the pile rests and keeps its place, and the messages stand right above the field. Android makes the page smaller (`interactive-widget=resizes-content`), an iPhone lays the keyboard over it, and `followKeyboard()` in `lobby.js` places both from what `visualViewport` says can be seen.
- **The connection** is retried for as long as the page is open (it gave up after ten tries), at once when the phone is back online or back in front. After a second and a half without it, the jelly says "Reconnecting…", and what was typed waits in the field.
- **Lighter than what it replaced.** Measured as a phone six times slower than the owner's laptop (`design/slow-phone.mjs`, the middle of three runs, plugged in, 18 December 2026):

| | The room before | The lace room |
|---|---|---|
| Work in every second, ten friends just standing there | 101 ms | 12 ms |
| Late frames while nine friends arrive within two seconds | 2% (a list that grew) | 4% (nine letters falling) |
| Late frames while a message comes in | 0% (a line of text) | 2% (it flies, the letter hops) |

The home page:

- **One parent for both** (`home.html`): the eight letters of the name, the round buttons and what opens behind them. `landing_auth.html` and `landing.html` fill in the middle, and `js/home.js` moves all of it. The menu, About, Share and installing the app moved there from `base.html`.
- **Join is today's form.** Three places, and each typed letter wakes up in the pale lace a code has in the room. The third one sends `action=join`. What the server answers about a room (not found, full, already playing) is in the session as before, and the page opens Join again with those words.
- **The field can take the cursor at once.** A phone only opens its keyboard inside the tap itself and only for a field that can be seen, so Join is visible from the first moment and fades in, and all of it stands in the half the keyboard leaves free.
- **Who you would be.** Signed out, your own letter stands in the field as you type a name, because animal and colour come from the name alone. The eight letters watch you type, and look away from your PIN.
- **What opens over a page** is one helper for both pages (`overlays()` in `letters.js`): one thing at a time, and the phone's own Back closes it instead of leaving the page.
- **No icon font.** Home, the room and the game draw their own icons (`ICONS` in `letters.js`), so a first visit loads 70 KB from other websites and not 258. The page itself went from 9.4 to 3.4 KB zipped, since its script is a cached file now.
- **Measured the same way**: left alone, the old home page worked 133 ms in every second signed in and 91 ms signed out, as its background was drawn again forever. The new one works 30 ms and 14 ms.

The game and its winner:

- **The board comes first.** Its words, colours, fonts and places still come from the server (`words.py`). The page builds it in one go and listens for taps on the board, not on each of its 71 words. While people hunt, only the clocks change.
- **A card is made once** (`js/players.js`). Today's page built every card again at each event. Now a card changes only its classes and the number on its clock. That number sits in a box of fixed size (`contain: strict`) inside a wrapper: a box placed straight in a grid or a flex row can't be measured alone, and with ten players that made each tick measure the whole page.
- **No dark letters and no blurry light on the cards.** Whoever picks, or found the word, has the whole card lit in one clear shape, gold or mint. Whoever is away sleeps in full colour with a small "zz". Whoever is out is drawn once more, in pale lace.
- **Ten players** stand in two rows of five small cards: the clock beside the letter and the name under both, so a name has the card's whole width. A phone held sideways shows the same cards, three in a row, on the left, under the line, and they scroll if they must; the board takes the screen's whole height on the right.
- **The clocks count from the wall clock**, so a phone that slept shows the right time, and they stop behind another app. Every list the server sends carries each player's time left at that moment, so each message sets them right. They read "100" before the first hunt, as "100.0" didn't fit a small card.
- **One line says what is going on**: who picks (with the seconds), the word to find in pink jelly, your turn in orange, "You found it!" in mint, and "Reconnecting…" after a second and a half without a connection.
- **The chosen word** is lace letters with a bar that drains for its six seconds. GO! lets taps through to the board. "Your turn!" and "Time's up!" go with a tap, so that tap can't pick a word by mistake. A wrong word wiggles; the page knows the chosen word, so a wrong one isn't sent.
- **Coming back** after the connection dropped marks the words again. If the game ended meanwhile, the winner page is built from the players the server lists (without the winner's seconds, which the server counts its own way). If everyone went back to the room, the page follows them. Today's page showed an empty board in both cases.
- **After the end the page only listens for noise and Play again.** The others may start the room's next game while someone still reads the results; that page stays quiet, and doesn't reconnect, since a new socket would only watch the next game.
- **The winner** is the overlay in `game.html` (`js/winner.js`): the top three on jellies of their own colours, the two sounds right under them, the funny ranks, then Home and Play again, always in sight because only the list scrolls. The flowers fall twice and are gone; each is one element painted with circles.
- **No pause at the end.** A slow phone does much of its work only the first time it meets something, such as each font size or its emoji font. So the winner page is laid out once, unseen, while the first chosen word covers the board (`rehearse()`), and an emoji names the phone's emoji font so the browser needn't search every font for it. The longest frame when the winners appear went from 0.5–1.4 seconds to about 0.05–0.15.
- **Measured the same way**, with the page open from the start of the game like a player's (plugged in, the middle of three runs):

| | Today's game | The lace game |
|---|---|---|
| Work in every second while six friends hunt | 424 ms | 35 ms |
| The same with ten | 317 ms | 47 ms |
| Late frames when someone finds the word (ten) | 0%, longest 33 ms | 0%, longest 33 ms |
| Late frames at a new turn with a new board | 3%, longest 183 ms | 3%, longest 217 ms |
| Late frames when the game ends | 28%, longest 167 ms | 1%, longest 133 ms |

At a new turn both pages spend their longest moment on the same work: laying out the 71 new words in their seven fonts. Traced, it took 150–220 ms on today's page and 175–230 ms on the new one, so the two are the same there.

The other pages (choosing a name, waiting for a random match, profiles, friends, privacy):

- **One parent and one script** (`page.html`, `js/pages.js`). The server writes their words, lists and forms, and the forms work without the script. It draws the letters and colours the names, wakes a letter up while a name is typed, lights the places that wait for strangers, and closes open menus.
- **Only what is seen is drawn.** A letter costs a slow phone about 10 ms, so in a list of friends each is drawn when it comes near the screen.
- **Awake friends stand on top, by CSS alone.** `social/me.js` sets `data-status` on a row, and its order, its closed eyes and its Play button follow. Nothing is moved or drawn again.
- **A game's day is said in the player's own calendar.** The server sends the moment, and the page turns it into "Today", "Yesterday" or the date, because the server doesn't know where anyone lives.
- **A second tap sends nothing** for five seconds, so a slow answer from the server can't make two requests or two accounts.
- **Measured the same way**, left alone, in ms of work a second (plugged in, one run each, 18 December 2026). The old pages never rested, because their background was drawn again forever. While scrolling, no frame came late.

| | Before | Now |
|---|---|---|
| Choosing a name | 198 | 17 |
| Waiting for a random match | 269 | 33 |
| My profile | 196 | 18 |
| Friends | 181 | 12 |
| Privacy | 187 | 3 |

## 15. Private by Design (December 2026)

Most players are online friends from many countries who know whoever made the game only by a nickname, and many are careful themselves. So the door goes one way: the portfolio may lead to the game, the game never leads back.

- **Nothing a browser gets names anyone or links to the code**, comments included. `game/tests/test_private.py` reads every template, script, style, picture and sound. It also fails when a file names a website other than Google's, as the privacy page says there is none.
- **The repository doesn't say where the game runs**, and not its Google client ID either: that one is in the page's source, so a search for it would lead here. The link to share comes from the address the player came by.
- **The privacy page is a promise.** Six short ones, each checked against the code. Whoever changes what the game saves, sends or loads changes the words too. One of them says what is kept of a Google account, because Google asks every app with its button to say so.
- **What is saved, exactly:** the game name, when they joined and last signed in; the PIN as a hash, or Google's number; results, and who was in the same game; friends, requests and blocks; a session, for a year. On the phone: the cookies for the session, the forms and a message to show once, and one that Google's button adds. Never saved: chat, voice, pinned messages, who was online. Who else sees internet addresses: Render, Neon and Google's fonts and button, as for any website; for voice, the others in the call, the STUN servers (Google, Cloudflare) and the relay, which can't open the sound.
- **Deleting an account is the database's work:** every table that points at a player does so with a cascade. The test finds those tables by itself, so one that is added later is checked as well.
- **What this can't do:** the repository is public, so a technical player could search GitHub for a line of the page's script. Only a private repository would close that.

---
*By constraining the system to $0 and acknowledging the <200 user limit, these constraints led to custom state machines and a hybrid audio synthesis model, resulting in a lightweight and efficient MVP without introducing unnecessary infrastructure complexity.*
