# Setup checklist

Everything the code can't do by itself: keys from Google and Cloudflare, and settings on Render.

Each feature stays hidden, or falls back to what worked before, until its key is in. So you can push first and add keys later, in any order. Nothing here costs money.

Render does the rest on every deploy: its build command installs `requirements.txt` (one new package, `PyJWT[crypto]`), collects static files, and runs the database migrations on Neon.

## 1. Merge the work

Done: the phases and the room were merged into `main` on 14 December 2026 (pull request #2), and the new look on 18 December. For later work: a branch, a pull request into `main`, merge when the **Tests** check is green. Then, on Render, **Manual Deploy → Deploy latest commit**: its auto-deploy is off, so a merge alone changes nothing on the live site.

## 2. Sign in with Google (Phase 2, about 10 minutes)

You need a **client ID**. It isn't a secret: it shows in the page source. But don't write it down
here: this repository is public, and a search for the ID would lead from the game to it. You find it
again in Google Cloud Console, under **Clients**.

Done: all seven steps, and signing in works on the live site. Players can see the support email: on Google's
page they tap the app's name. Checked on 18 December 2026: it is a nickname address. Never change it to your own.

`yourapp` below is the name of your service on Render.

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create a project, for example "Word Hunt".
2. **Google Auth Platform → Branding:**
   - App name: Word Hunt.
   - User support email: **a nickname address**. Google can show it to everyone who signs in. Its list has
     only the address you are signed in with, and the Google Groups you manage. So make a group at
     [groups.google.com](https://groups.google.com) with a nickname address, where only owners see the
     members and anyone may write. Then open this page again and choose it.
   - App home page: `https://yourapp.onrender.com`
   - Privacy policy: `https://yourapp.onrender.com/privacy/`
   - Authorized domain: `yourapp.onrender.com`
   - Developer contact: only Google writes to it, so your own address is fine.
3. **Audience:** External, then **Publish app**. The game only asks for Google's basic scopes (openid, email, profile), which need no verification.
4. **Clients → Create client → Web application:**
   - Authorized JavaScript origins:
     - `https://yourapp.onrender.com`
     - for testing on your computer: `http://localhost` and `http://localhost:8000`
   - No redirect URIs: the button hands its result straight to the page.
5. Copy the **Client ID**. It ends in `.apps.googleusercontent.com`.
6. **Render → your service → Environment:** add `GOOGLE_CLIENT_ID` = the client ID, then save. Render redeploys.
7. Check: the home page shows **Sign in** with Google's G. Sign in, choose a name, and you're in. On your profile, a PIN account gets a **Sign in with Google** button to link the two.

To try it on your computer, set the same variable before `python manage.py runserver`.

## 3. Voice relay for mobile networks (about 5 minutes, no card)

Voice in a room works without this wherever phones can connect directly. Some mobile networks
can't, and a relay carries their sound. Metered's Open Relay gives 20 GB a month free and asks
for no card. That is plenty here: most players talk in another app, and a relayed pair uses
roughly 30 to 70 MB an hour.

1. Sign up at [metered.ca/tools/openrelay](https://www.metered.ca/tools/openrelay/) (**Signup for free account**). Pick an app name: it becomes your domain, `yourname.metered.live`.
2. In the dashboard, open **TURN Server** and copy the **API Key**.
3. Render → your service → Environment: add `METERED_TURN_DOMAIN` = `yourname.metered.live` and `METERED_TURN_API_KEY` = the key. Save; Render redeploys.
4. Check: two phones on mobile data (not the same Wi-Fi) join a room, both tap **Voice**, and hear each other.

The key stays on the server. If 20 GB runs out before the month ends, voice goes back to direct
connections only until the 1st; nothing is charged.

**Only if you ever get a card:** Cloudflare's TURN gives 1,000 GB a month free instead.
[Cloudflare dashboard](https://dash.cloudflare.com/) → **Realtime → TURN Server** → **Create**,
then add `CLOUDFLARE_TURN_KEY_ID` and `CLOUDFLARE_TURN_API_TOKEN` on Render. It is used instead
of Metered when both are set. You don't need it.

## Optional: lock the Host header

Render → Environment → `DJANGO_ALLOWED_HOSTS` = `yourapp.onrender.com`

Django then answers other host names with 400. It's off by default because a typo here would answer every request with 400. Check the site right after saving.
