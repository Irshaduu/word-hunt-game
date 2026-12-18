# Word Hunt 🎯

[![Tests](https://github.com/Irshaduu/word-hunt-game/actions/workflows/tests.yml/badge.svg)](https://github.com/Irshaduu/word-hunt-game/actions/workflows/tests.yml)

A real-time, multiplayer word-finding game built with **Django** and **WebSockets**. Designed for quick, low-friction multiplayer sessions during voice calls and casual gatherings, the project prioritizes a "zero-friction" user experience: offering instant home-screen installation via PWA, utilizing lightweight PIN authentication, and featuring 3-letter room codes for verbal sharing.

It looks soft on purpose. It is made for mixed groups: a family call with children in it, friends in several countries, colleagues after work. So anyone must get it in seconds, on any phone. Under the lace is a real-time system with a server that owns the clock, reconnects that lose nothing, peer-to-peer voice, and a bill of $0 a month.

> 🌐 **It is live**, on Render's free plan. Its address isn't here on purpose: see [Private by design](#private-by-design-). If you would like to try it, ask me.

## Features ✨

- **Real-time Multiplayer:** Powered by Django Channels and WebSockets for instant interactions.
- **Spectator Mode:** Latecomers or extra friends can join in-progress games as live spectators to watch the action unfold in real-time.
- **Dynamic Gameplay:** Up to **10 players** can join a single room. One player secretly picks a word from a chaotic board of **71 randomized words** (varied fonts, sizes, colors, and rotations), and the others scramble to find it.
- **Time Bank System:** Every player starts with **100 seconds**. Time ticks down while you're hunting. If your timer hits zero, you're eliminated!
- **One look, drawn in code:** Everyone is the first letter of their name, in soft lace, with a face and the ears of an animal that come from the name alone. No pictures, no UI library, no icon font. In the room the letters lie on a floor of jelly that is also the Start button.
- **Light on cheap phones:** Nothing runs while nothing happens, only `transform` and `opacity` are animated, and tests keep it that way. Measured on a processor slowed six times, a room with ten friends went from 101 ms of work in every second to 12, and the game while people hunt from 424 to 35.
- **Reconnection Handling:** Players are soft-disconnected on connection loss, allowing safe browser refreshes without being kicked from the game. Clients reconnect with exponential backoff and receive a full state sync.
- **Authentication:** Username + 4-character PIN registration system with persistent player profiles. WebSockets act as the signed-in user from the session cookie (`AuthMiddlewareStack`), never as a name in the URL.
- **Sign in with Google:** One tap, next to the PIN accounts. Only the account's number is kept: no email, no name, no picture.
- **Friends:** Friend requests, blocks, and who is online, live on every page.
- **Play Together:** Invite an online friend into your room, or take a random match; Robo fills in when nobody else is around.
- **Voice in the room and the game:** Up to 4 players talk, browser to browser (WebRTC), with a relay for networks that block direct calls.
- **Guest accounts:** "Guest" on the landing page asks for a name; if it's free, the player is in, with no PIN (so nobody can sign in to it again). The account stays, and its profile page offers a PIN or Google to keep it for good. Until then a guest is off the global leaderboard and has no friends list, and is deleted on signing out (after a warning) or once its year-long sign-in has run out. Each address can make 10 an hour.
- **Practice with Robo 🤖:** A practice room seats Robo, a server-side player that picks a word on its turn and finds yours after 5–14 seconds, so one person can play a real game. Practice games never touch the leaderboard.
- **Player Profiles & Stats:** Tracks total earned seconds, 1st–5th place finishes, and global rank across all games.
- **Global Leaderboard:** Paginated leaderboard showing top hunters worldwide, accessible from the landing page.
- **Installable PWA:** Service worker + web manifest allows players to install Word Hunt as a native-like app on mobile.
- **Screen Wake Lock:** Prevents mobile devices from sleeping during gameplay (requires HTTPS).
- **Procedural Audio:** Core game sound effects (start fanfare, tick countdown, elimination, victory chord) are synthesized in real-time via the Web Audio API — no files required.
- **Soundboard:** Players can trigger shared sound effects (Quack 🦆, Clap 👏) on the game over screen. All players in the room hear it instantly via WebSocket broadcast. A 2-second server-side rate limit per player prevents spam and protects server performance. A friend's sound flies up with the friend's name.
- **Haptic Feedback:** Vibration pattern on "Your Turn!" for mobile devices.
- **Auto-Pick Safety Net:** If the picker doesn't choose a word within 20 seconds, a random word is auto-selected so the game keeps flowing.
- **Stale Room Cleanup:** Rooms in GAME_OVER state are automatically purged after 10 minutes to free memory.

## Private by design 🔒

Most players are online friends who know each other by a nickname, so the game knows as little as they do, and proves it in its tests:

- **Any name is fine.** Nothing asks for an email, a phone number, a real name or a photo. Of what Google says when someone signs in, only the account's number is kept.
- **What is said is gone.** Chat is passed along and never stored, and voice goes straight from phone to phone, or locked through a relay that can't listen.
- **No trackers, no ads.** Pages load from the game itself and from Google (the font and the sign-in button). A test fails if a file names any other website.
- **Deleting means deleting.** One button removes everything about a player. A test checks every table that points at players, also ones that are added later.
- **The game doesn't say who made it, and this page doesn't say where it runs.** Players needn't know the first to trust it, and I needn't give it up to share it. A test reads every file a browser gets, with its comments.
- **In plain words.** The privacy page is six short promises. Whoever changes the code changes those words too.

## The $0 System Philosophy 💸

This game is designed to operate at zero recurring infrastructure cost:

| Component | Choice | Cost |
|-----------|--------|------|
| Hosting | Render Free Tier | $0 |
| Database | Neon PostgreSQL (free tier, cloud-hosted) | $0 |
| Message Broker | InMemoryChannelLayer (no Redis) | $0 |
| Static Files | WhiteNoise (no CDN) | $0 |
| Game Sound Effects | Web Audio API (synthesized, no files) | $0 |
| Soundboard Sounds | A duck made in code, and one small `.mp3` file served via WhiteNoise | $0 |
| SSL/HTTPS | Render provides free TLS | $0 |
| Domain | `*.onrender.com` subdomain | $0 |

The system comfortably supports the intended usage pattern of friends, family, and office gatherings.

## Tech Stack 🛠️

- **Backend:** Python 3.12, Django 5.2 (the long-term-support line), Django Channels 4.3 (WebSockets)
- **ASGI Server:** Daphne (serves both HTTP and WebSocket traffic)
- **State Management:** Pure in-memory — global `ROOMS` dict for game state, `InMemoryChannelLayer` for WebSocket groups. Zero external dependencies.
- **Database:** PostgreSQL (Neon free tier) — used for user accounts, profiles, and session storage. Falls back to SQLite automatically when no `DB_HOST` env var is set (local development).
- **Frontend:** HTML5, Vanilla JavaScript (IIFE pattern), CSS3 with custom properties — no frameworks, no build step.
- **Static Files:** WhiteNoise with `CompressedManifestStaticFilesStorage` for compression and cache-busting.
- **Fonts:** Google Fonts (Fredoka, Baloo 2, Bubblegum Sans, Chewy, Boogaloo, Righteous, Nunito)
- **Icons and characters:** SVG drawn by the page's own script (`letters.js`), no icon font and no pictures
- **Dependencies:** 8 chosen — `Django`, `channels`, `daphne`, `whitenoise`, `psycopg2-binary`, `python-decouple`, `PyJWT` and `cryptography` (they check Google sign-in tokens). Each one, and everything they pull in, is pinned to an exact version in `requirements.txt`, and `.python-version` names the Python that Render and CI both use.

## How to Play 🎮

1. **Register/Login:** Create an account with a username and a 4-character PIN.
2. **Create or Join:** Create a new room or join a friend's room using a 3-letter code (e.g., `XKQ`).
3. **The Picker:** Each turn, one player gets **20 seconds** to secretly pick a word from the chaotic board of 71 words.
4. **The Reveal:** The chosen word is displayed on everyone's screen for **6 seconds** — memorize it!
5. **The Hunt:** The word display disappears and the hunt begins! Find and tap the word on the board as fast as you can.
6. **Survival:** Every second you spend searching drains your time bank. If it hits zero — you're out!
7. **Victory:** The last player standing with time remaining wins the game! 🏆

## Architecture Overview 🏗️

> **Detailed Design Document:** Please read [ARCHITECTURE.md](ARCHITECTURE.md) for a deep dive into the $0 infrastructure constraints, the single-instance state management strategy, and DevOps workarounds.
>
> **Roadmap:** [ROADMAP.md](ROADMAP.md) has each phase (Google sign-in, friends, invites, voice), its status, and where the work stands. [SETUP.md](SETUP.md) lists the keys and settings each one needs.


```
Client (Browser)                    Server (Render)
┌─────────────┐                     ┌──────────────────────┐
│  landing.html│──── HTTP ──────────▶│  views.py            │
│  lobby.html  │                     │  (Auth, Room CRUD)   │
│  game.html   │                     └──────────┬───────────┘
│  page.html   │                                │
│  lobby.js    │──── WebSocket ────▶│  consumers.py         │
│  game.js     │     (wss://)       │  ├─ LobbyConsumer     │
│              │◀─── Broadcasts ────│  └─ GameConsumer      │
└─────────────┘                     └──────────┬───────────┘
                                               │
                                    ┌──────────▼───────────┐
                                    │  game_manager.py      │
                                    │  (GameRoom state      │
                                    │   machine — pure      │
                                    │   Python, no Django)   │
                                    └──────────┬───────────┘
                                               │
                                    ┌──────────▼───────────┐
                                    │  ROOMS = {} (RAM)     │
                                    │  SQLite (users only)  │
                                    └──────────────────────┘
```

## Local Setup 🚀

1. Clone the repository:
   ```bash
   git clone https://github.com/Irshaduu/word-hunt-game.git
   cd word-hunt-game
   ```

2. Create and activate a virtual environment:
   ```bash
   python -m venv venv
   # On Windows:
   venv\Scripts\activate
   # On macOS/Linux:
   source venv/bin/activate
   ```

3. Install the dependencies:
   ```bash
   pip install -r requirements.txt
   ```

4. Configure environment variables:
   ```bash
   cp .env.example .env
   # Edit .env with your values.
   # Leave DB_HOST empty (or unset) to use SQLite locally.
   ```

5. Run database migrations:
   ```bash
   python manage.py migrate
   ```

6. Run the test suite:
   ```bash
   python manage.py collectstatic --noinput
   python manage.py test
   ```

7. Start the development server (uses Daphne for WebSockets):
   ```bash
   python manage.py runserver
   ```

8. Open your browser to `http://127.0.0.1:8000`. Open a second incognito window to test multiplayer!

## Deploy to Render 🌐

1. Push your code to a GitHub repository.
2. Create a new **Web Service** on [Render](https://render.com) and connect your repo.
3. Set the following:
   - **Build Command:** `pip install -r requirements.txt && python manage.py collectstatic --noinput && python manage.py migrate`
   - **Start Command:** `daphne -b 0.0.0.0 -p $PORT wordhunt.asgi:application`
4. Add environment variables in the Render dashboard:
   | Variable | Value |
   |---|---|
   | `DJANGO_SECRET_KEY` | A strong random secret key |
   | `DJANGO_DEBUG` | `False` |
   | `DB_NAME` | Your Neon database name |
   | `DB_USER` | Your Neon database user |
   | `DB_PASSWORD` | Your Neon database password |
   | `DB_HOST` | Your Neon host (e.g. `ep-xxx.aws.neon.tech`) |
   | `DB_PORT` | `5432` |

   Optional, each one turns a feature on (see [SETUP.md](SETUP.md)): `GOOGLE_CLIENT_ID`, `METERED_TURN_DOMAIN` and `METERED_TURN_API_KEY` (or `CLOUDFLARE_TURN_KEY_ID` and `CLOUDFLARE_TURN_API_TOKEN`), `DJANGO_ALLOWED_HOSTS`.
5. Deploy! Render provides free HTTPS which enables WebSocket (`wss://`), Screen Wake Lock, and PWA installation.
6. *(Optional)* To stop the free instance from sleeping, point an uptime pinger at `https://<your-app>.onrender.com/healthz`. It answers `ok` without touching the database, so Neon can still scale to zero, and each ping costs a few bytes of Render's monthly bandwidth instead of a whole page.
