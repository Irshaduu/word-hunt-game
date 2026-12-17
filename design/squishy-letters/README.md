# Squishy Letters: the look to build

The owner picked this look for the whole app on 17 December 2026, after seeing six rooms and two whole-app themes as live models. This folder has the model, its code, and what was learned while making it.

Open [index.html](index.html) in a browser. Four phones lead to each other: Home, Room, Game, Winner. **Ten friends in the room** shows the fullest the room gets.

## What the owner asked for

- Amazing, premium and very cute, most of all when everyone is together in the room before a game.
- No brain stress: few things on the screen, and each one satisfying to touch.
- Very stable and very smooth. Nothing may feel heavy anywhere.
- Names and messages must never mix. A name is a small badge in its letter's own colour, on the letter. White is only for what people say, in one place above everyone. No name is ever covered.
- They choose by looking. Show each page (pictures, or the running page) and wait for their yes before the next.

## What does not change

The rules, the server, the socket messages, the word board (its words, colours, fonts and sizes), the funny ranks (🥇🥈🥉🥚🩲💩), and "away is only shown". This is work in templates, CSS and JavaScript. If something seems to need the server, ask first.

## What to take, and where it goes

| In `src/` | What it is | Goes into |
|---|---|---|
| `letters.js` | The lace letters: colours, faces, the ears of each animal, the host's crown | A new `game/static/game/js/letters.js`, shared by every page |
| `kit.js` | `life` (the one timer that blinks and twinkles), `squish`, `sound`, small helpers | The same new file, only what is used |
| `room.html` | The room: its styles, its markup, the pile | `lobby.html`, `style.css`, and a script that `lobby.js` drives |
| `said.js` | Messages above everyone, and the list of all of them | `lobby.js` |
| `pages.js`, `pages.css` | Home, the top of the game, the chosen word, GO!, the winner | `landing.html`, `landing_auth.html`, `game.html`, `game.js`, `style.css` |
| `demo.js`, `page.js`, `page.css` | The pretend evening and the page around it | Nothing |

Put the colours in variables at the top of `style.css` (night, panels, lines, the pink jelly, the six lace colours), and use only those. Then another theme, or a Christmas one, is a change in one place. Don't build a theme switch now.

## The room: what the model doesn't show

Suggestions, in the spirit of what the owner liked. Tell them which you used.

- **The same friend looks the same everywhere, to everyone.** Animal and colour come from the name, not from the order of sitting as in the model. Move `getAvatarForName` from `lobby.js` into the shared file, with the same sum, the same order and the same special names, so nobody loses their animal: 🐱 cat, 🐶 dog, 🦊 fox, 🐰 rabbit, 🐻 bear, 🐼 panda, 🐨 koala, 🦁 lion, 🐸 frog, 🐵 monkey. Take the colour from another part of the same number: `Math.floor(Math.abs(hash) / 10) % 6`.
- **`player_update` comes all the time**, each time someone switches apps. Never rebuild the pile. Compare with who is there, and only add, remove, wake or put to sleep what changed.
- **Coming back to the page** must not replay what was missed: whoever came meanwhile is simply there, with no rain of letters and no sounds.
- **Not the host:** the jelly is still the floor, but it says "Waiting for Asha" (the host's name) and can't be pressed. If they become the host, it becomes Start.
- **Someone is asleep when the host wants to start:** it starts anyway, as today. A small line under Start says "1 is sleeping".
- **Removing someone who won't be back** (the host's × of today): the host taps the sleeping letter, and a small "Remove Theo?" asks first.
- **Voice:** `voice.js` draws its own buttons into `#voice-slot`. Keep that slot, beside the text field, in the new style. Put `data-voice="name"` on the letter: `voice.js` sets `is-speaking` on it, which should look like `is-talking` in the model. The `wordhunt:voice` event says who is in voice and who is muted: a small microphone in the name badge.
- **Robo** is not a lace R. He is his own glass ball with his face (`.robo-face`), and a ball fits the pile.
- **Random matches** have no chat and no voice: leave that row out. The jelly says "Starts by itself when everyone is here".
- **Invite (+):** today's share link and the friends who are online, in a sheet like the list of messages.
- **The host's note:** a long one is cut to two lines, and a tap shows all of it. The host also gets the pencil. With no note, the host sees a quiet "Pin a note" there.
- **Who came and went** stays out of the sky: one gathered line in the list. "Last game: Kai won with 12 seconds left" is the first quiet line after a game.
- **The keyboard** covers half a phone. While someone types, rest the pile and show the list of messages just above the field (`visualViewport`), so nothing jumps and everything said can be read.
- **On a computer** the room is a column of about 430 px in the middle of the night sky.
- **Google pictures** have no place on a letter. They stay on the profile and friends pages.
- **The install prompt** (`#pwa-install-prompt` in `base.html`) floats over the bottom of every page, where Start and the text field are now. Keep it to the home page.

## Light and stable

Measured on 17 December 2026 with ten friends in the room, as a phone six times slower than this computer:

| | First drawing | This package |
|---|---|---|
| Work in every second while everyone just stands there | 930 ms | 18 ms |
| Late frames while ten friends arrive within two seconds | 63% | 9% |
| The longest frame then | 200 ms | 67 ms |

The first row is the middle of three runs. The other two are from one run each, and the package became a little lighter afterwards, so time them again. Plug the computer in first: on a low battery the browser itself drops to 30 frames a second, and every number looks worse.

What made the difference, and must stay true in the game:

1. **When nothing moves, nothing runs.** No endless animations and no loop at rest. One timer (`life`) does one small thing at a time: a blink, a star. The pile stops at the latest four seconds after the last thing that happened.
2. **A letter is drawn once**, at its biggest. After that only `transform` and `opacity` change. Never change its width, a CSS variable it inherits, or anything inside it on every frame.
3. **One animation on an element at a time** (nest two elements for two), with its distances in pixels, not %, `vw` or `cqh`. Otherwise the browser can quietly move the work to the page's own thread. It did here, when the winner's letters hopped and squashed at once.
4. **No `backdrop-filter`, no `filter` on things that move, nothing animated but `transform` and `opacity`.** Today's pages break this: `gradientShift` redraws the background of every page but the game, forever; `confettiFall` moves 60 pieces with `top`; `shrink` animates a width; and blur sits in 14 places. The new look has no use for any of them.
5. **In the game the word board comes first.** Make each player's card once, then change only its number and classes. Today `renderScoreboard` builds all cards again at every event, which would draw every letter again. Give the clock a box of fixed size (`contain: strict`).
6. **A hidden page does nothing:** stop the pile and the timer when the page goes behind another app.
7. **No pictures and no libraries.** The whole look is code, about 23 KB zipped for all four screens (the room alone 15 KB), and cached for good by its hashed name. The airhorn sound alone is 47 KB, so Render's 5 GB are safe.
8. **`prefers-reduced-motion`:** the letters just stand there. No flights, no confetti.

Measure before and after each step, on the running page:

```powershell
node design/slow-phone.mjs http://localhost:8000/
```

It plays a phone six times slower than this computer. Aim for: under 50 ms of work a second when left alone, few late frames while friends arrive, and a game page that is never slower than today's. The `--cookie` option signs it in (the `sessionid` of a local guest).

Easy to miss:

- The letters are text drawn with Fredoka. Wait for `document.fonts.load('700 100px Fredoka')` before the first one (three seconds at most), and draw again if the font comes later.
- `LACE_DEFS` (the lace pattern) must be on the page once. Don't hide it with `display: none`: the pattern disappears in some browsers.
- Write plain, flat CSS, with a fallback for `dvh`. Older phones drop nested rules whole.
- The list of people must also exist for screen readers: each letter says its name and "away".
- `game/tests/test_practice.py` checks the home page's Robo button word for word (its classes too). Change the test together with the button.
- The winner is not a page of its own: it is the overlay in `game.html`, filled by `handleGameOver`.

## The order

One step at a time on a branch, each with small commits, tests, pictures for the owner, and their yes.

1. **The letters and the room.** The biggest step, and the one the owner cares about most.
2. **Home**, signed in and signed out.
3. **The top of the game, the chosen word, GO!, and the winner.** Ten players need two rows of five small letters, or something better: show it.
4. **The rest in the same colours and buttons:** sign-in, choosing a name, the random match waiting page, profile, friends, ranks, privacy. There is no model of these yet: make a quick one first.

Look at every step on 320×568, 360×780, 412×915 and a computer, with 1, 2, 6 and 10 friends, names of ten wide letters, a note of 200 characters and a message of 300. Then on a real phone.

## To change the model

Change the files in `src/`, then:

```powershell
node design/squishy-letters/src/build.mjs
```
