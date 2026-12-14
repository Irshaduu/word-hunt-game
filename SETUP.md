# Setup checklist

Everything the code can't do by itself: keys from Google and Cloudflare, and settings on Render.

Each feature stays hidden, or falls back to what worked before, until its key is in. So you can push first and add keys later, in any order. Nothing here costs money.

Render does the rest on every deploy: its build command installs `requirements.txt` (one new package, `PyJWT[crypto]`), collects static files, and runs the database migrations on Neon.

## 1. Merge the work

The phases are on the branch `phases-1-to-6`, pushed to GitHub on 28 October 2026 and not merged yet. When you're ready, open a pull request from it into `main` on GitHub. The **Tests** check runs on it. Merge when it's green, and Render deploys `main`.

## 2. Sign in with Google (Phase 2, about 10 minutes)

You need a **client ID**. It isn't a secret: it shows in the page source. There is no client secret to keep.

Done so far (28 October 2026): steps 1, 4 and 5. The "Word Hunt" project has its web client, and
sign-in worked on `http://localhost`. The client ID is
`1047709907473-j8iqafu466f8ia0vt1rl5md7k4j8rnc1.apps.googleusercontent.com`.
Still to do: check that Branding (step 2) is filled in and Audience (step 3) is published, then step 6.

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create a project, for example "Word Hunt".
2. **Google Auth Platform → Branding:**
   - App name: Word Hunt. User support email: your Gmail.
   - App home page: `https://word-hunt-game.onrender.com`
   - Privacy policy: `https://word-hunt-game.onrender.com/privacy/`
   - Authorized domain: `word-hunt-game.onrender.com`
3. **Audience:** External, then **Publish app**. The game only asks for Google's basic scopes (openid, email, profile), which need no verification.
4. **Clients → Create client → Web application:**
   - Authorized JavaScript origins:
     - `https://word-hunt-game.onrender.com`
     - for testing on your computer: `http://localhost` and `http://localhost:8000`
   - No redirect URIs: the button hands its result straight to the page.
5. Copy the **Client ID**. It ends in `.apps.googleusercontent.com`.
6. **Render → word-hunt-game → Environment:** add `GOOGLE_CLIENT_ID` = the client ID, then save. Render redeploys.
7. Check: the home page shows **Continue with Google**. Sign in, choose a name, and you're in. On your profile, a PIN account gets a **Sign in with Google** button to link the two.

To try it on your computer, set the same variable before `python manage.py runserver`.

## 3. Voice relay for mobile networks (about 5 minutes, no card)

Voice in a room works without this wherever phones can connect directly. Some mobile networks
can't, and a relay carries their sound. Metered's Open Relay gives 20 GB a month free and asks
for no card. That is plenty here: most players talk in another app, and a relayed pair uses
roughly 30 to 70 MB an hour.

1. Sign up at [metered.ca/tools/openrelay](https://www.metered.ca/tools/openrelay/) (**Signup for free account**). Pick an app name: it becomes your domain, `yourname.metered.live`.
2. In the dashboard, open **TURN Server** and copy the **API Key**.
3. Render → word-hunt-game → Environment: add `METERED_TURN_DOMAIN` = `yourname.metered.live` and `METERED_TURN_API_KEY` = the key. Save; Render redeploys.
4. Check: two phones on mobile data (not the same Wi-Fi) join a room, both tap **Voice**, and hear each other.

The key stays on the server. If 20 GB runs out before the month ends, voice goes back to direct
connections only until the 1st; nothing is charged.

**Only if you ever get a card:** Cloudflare's TURN gives 1,000 GB a month free instead.
[Cloudflare dashboard](https://dash.cloudflare.com/) → **Realtime → TURN Server** → **Create**,
then add `CLOUDFLARE_TURN_KEY_ID` and `CLOUDFLARE_TURN_API_TOKEN` on Render. It is used instead
of Metered when both are set. You don't need it.

## 4. The old voice rooms (skip this)

The 8-person voice rooms are off the home page since December 2026: the room you get from
**Create Room** replaced them. They still exist at `/rooms/` and would need Cloudflare's Realtime
SFU (and so a card) for voice. Nothing to do here unless you bring them back:

1. [Cloudflare dashboard](https://dash.cloudflare.com/) → **Realtime → Serverless SFU**, and create an app.
2. Copy its **App ID** and **App Secret**.
3. Render → Environment: add `CLOUDFLARE_SFU_APP_ID` and `CLOUDFLARE_SFU_APP_SECRET`.
4. Check: open a room. It shows **Join the voice chat** where it used to say voice isn't switched on yet.

The secret stays on the server: the server makes every call to the SFU.

**Reading reports.** People can report someone in a room. On your computer, set the same `DB_*` variables Render has, then run `python manage.py list_reports`.

## Optional: lock the Host header

Render → Environment → `DJANGO_ALLOWED_HOSTS` = `word-hunt-game.onrender.com`

Django then answers other host names with 400. It's off by default because a typo here would answer every request with 400. Check the site right after saving.
