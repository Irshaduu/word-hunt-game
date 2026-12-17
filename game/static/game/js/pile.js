/**
 * The pile: everyone in the room as a soft letter that falls, squashes and settles on a floor of
 * jelly, which is also the Start button (design/squishy-letters). lobby.js says who is here;
 * everything that moves is in this file.
 *
 * What keeps it light on a cheap phone, and must stay true:
 * - a letter is drawn once, at its biggest; after that only its transform changes;
 * - eyes jump from spot to spot and blink one at a time, so a face is drawn again now and then
 *   and not on every frame;
 * - talking is two CSS animations that the browser runs by itself;
 * - the jelly changes its shape on every frame, so it has a small canvas of its own;
 * - when everything lies still the loop stops, at the latest four seconds after the last thing
 *   that happened, and while the pile can't be seen nothing runs at all.
 */
(function () {
    'use strict';

    const {
        lookOf, badgeOf, person, mouth, turnEyes, turnRobo, icon, life, sound, still, rand, pick, clamp, esc, make,
    } = WordHuntLetters;

    // Sizes, in pixels. A letter's size is half its width, as the radius of a ball.
    const BIG = 58;           // a letter is drawn once, at this size
    const SMALL = 33;         // ten friends on a small phone
    const JELLY = 78;         // how tall the jelly is
    const LIFT = 52;          // its canvas starts this far above it, for the waves
    const UNDER = 80;         // below it: the text field and the microphone (--under in style.css)
    const UNDER_BARE = 24;    // a random match has neither
    const LOW = 680;          // a small phone: there the messages take less room (the same number in style.css)
    const SKY = 226;          // the code, the pinned message and what people say. The pile stays below
    const SKY_LOW = 174;
    const FLAT = 480;         // a phone held sideways: everything at the top is in two rows (style.css)
    const SKY_FLAT = 112;

    const NODES = 30;         // points on the jelly's surface
    const BUBBLES = [[0.14, 46, 6], [0.2, 30, 3], [0.82, 52, 7], [0.88, 32, 3.5], [0.72, 60, 3], [0.3, 60, 4]];

    // Ten stars, one for each seat: x and y in percent, and a 1 for the big ones.
    const STARS = [[76, 27, 1], [15, 33, 1], [50, 24], [88, 37], [30, 27], [64, 34], [8, 44], [93, 48], [38, 36], [82, 43]];
    const STAR_COLOURS = ['pink', 'peach', 'grape', 'sky', 'mint', 'honey'];
    const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5l3 6.7l7.3.7l-5.5 4.8l1.7 7.1L12 17l-6.5 3.8l1.7-7.1L1.7 8.9L9 8.2Z" stroke-width="1.5" stroke-linejoin="round"/></svg>';

    /**
     * Fill `room` with the pile. `onTap(name)` hears of a tap on a letter first, and returns true
     * if it did something with it.
     */
    function mount(room, { onTap = () => false } = {}) {
        const find = selector => room.querySelector(selector);
        const stage = find('.room-stage');
        const pit = find('.pile');
        const sky = find('.room-sky');
        const warm = find('.room-warm');
        const start = find('.room-start');
        const pool = find('.room-jelly');
        const ink = pool.getContext('2d');
        const under = find('.room-foot') ? UNDER : UNDER_BARE;

        const friends = [];                       // everyone here, in the order they came
        const dips = new Float32Array(NODES);     // the jelly's surface: how far down each point is
        const pulls = new Float32Array(NODES);    // and how fast it is moving
        const drawnDips = new Float32Array(NODES);

        let W = 390;
        let H = 800;
        let floor = 640;                          // the top of the jelly
        let size = BIG;                           // how big the letters are now
        let want = BIG;                           // and how big they are going to be
        let clock = 0;                            // seconds the loop has run
        let launched = false;                     // the game starts: no floor any more
        let held = false;                         // the sizes stay as they are (the keyboard is open)
        let tight = 1;                            // under 1: smaller letters, as the pile came too high (tidy)
        let tidied = 0;                           // how often it was tidied since somebody came or went
        let jellyFill = null;
        let jellyLight = null;

        sky.innerHTML = STARS.map(([x, y, big], i) => {
            const colour = STAR_COLOURS[i % STAR_COLOURS.length];
            return `<i class="room-star${big ? ' is-big' : ''}" style="left:${x}%;top:${y}%;--star:var(--${colour});--halo:var(--${colour}-halo)">${STAR}</i>`;
        }).join('');
        const stars = [...sky.children];

        // --- Sizes ---

        const skyline = () => (H > LOW ? SKY : H > FLAT ? SKY_LOW : SKY_FLAT);

        /* As big as they fit, below the place where messages go. */
        function fit() {
            const space = W * Math.max(floor + 6 - skyline(), 0) * 0.47;
            want = clamp(Math.sqrt(space / Math.max(friends.length, 3) / Math.PI) * tight, SMALL * tight, Math.min(BIG, W * 0.15));
        }

        /* How high someone would lie who fell at x: on the jelly, or on whoever is below. */
        function landing(x, faller) {
            let y = floor - want;
            for (const one of friends) {
                if (one === faller) continue;
                const at = one.goal || one;  // still falling: where it is going to lie
                const dx = Math.abs(x - at.x);
                if (dx >= want * 2) continue;
                const steep = Math.sqrt(1 - (dx / want / 2) ** 2);
                const reach = want * (2 + one.ears * clamp((steep - 0.3) / 0.5, 0, 1));
                y = Math.min(y, at.y - Math.sqrt(reach * reach - dx * dx));
            }
            return y;
        }

        /* The lowest free place, so the pile fills up in rows and stays out of the sky. Of several,
           one near the middle: friends sit close together. */
        function bestPlace(faller) {
            const places = [];
            for (let i = 0; i <= 40; i++) {
                const x = want + 4 + (W - 2 * want - 8) * i / 40;
                places.push({ x, y: landing(x, faller), far: Math.abs(x - W / 2) + rand(0, want) });
            }
            const lowest = Math.max(...places.map(p => p.y));
            return places.filter(p => p.y > lowest - want * 0.12).reduce((a, b) => (b.far < a.far ? b : a));
        }

        function measure() {
            if (held) return;
            W = room.clientWidth;
            H = room.clientHeight;
            floor = H - under - JELLY;
            stage.style.height = `${H}px`;

            const sharp = Math.min(2, window.devicePixelRatio || 1);
            pool.width = W * sharp;
            pool.height = pool.offsetHeight * sharp;
            ink.setTransform(sharp, 0, 0, sharp, 0, 0);
            const colour = getComputedStyle(room);
            jellyFill = ink.createLinearGradient(0, LIFT - 6, 0, LIFT + JELLY);
            jellyFill.addColorStop(0, colour.getPropertyValue('--jelly-top').trim());
            jellyFill.addColorStop(0.35, colour.getPropertyValue('--jelly-mid').trim());
            jellyFill.addColorStop(1, colour.getPropertyValue('--jelly-low').trim());
            jellyLight = ink.createLinearGradient(30, 0, W - 30, 0);
            [[0, 0], [0.22, 0.6], [0.78, 0.6], [1, 0]].forEach(([at, a]) => jellyLight.addColorStop(at, `rgba(255,255,255,${a})`));

            tidied = 0;
            tight = 1;
            fit();
            drawJelly();
            draw(0);
            wake();
        }

        // --- The jelly's surface ---

        const node = x => clamp((x - 14) / (W - 28) * (NODES - 1), 0, NODES - 1);

        function dipAt(x) {
            const i = node(x);
            const a = Math.floor(i);
            const b = Math.min(NODES - 1, a + 1);
            return dips[a] + (dips[b] - dips[a]) * (i - a);
        }

        function push(x, force, wide = 2.6) {
            const at = node(x);
            for (let i = 0; i < NODES; i++) pulls[i] += force * Math.exp(-(((i - at) / wide) ** 2));
        }

        // --- One small step of time ---

        function step(dt) {
            // Each point of the jelly is pulled by its neighbours, and back to flat.
            for (let i = 0; i < NODES; i++) {
                const beside = dips[Math.max(0, i - 1)] + dips[Math.min(NODES - 1, i + 1)];
                pulls[i] += ((beside - 2 * dips[i]) * 900 - dips[i] * 190 - pulls[i] * 5.5) * dt;
            }
            for (let i = 0; i < NODES; i++) dips[i] = clamp(dips[i] + pulls[i] * dt, -34, 46);

            // Two or three friends slide to the middle of the jelly together. More than that fill it.
            const few = friends.length < 4 && !launched && !friends.some(one => one.held);
            const aside = few ? W / 2 - friends.reduce((sum, one) => sum + one.x, 0) / friends.length : 0;
            for (const one of friends) {
                one.vx += aside * 12 * dt;
                if (one.held) {
                    one.vx = clamp((one.tx - one.x) * 16, -1700, 1700);
                    one.vy = clamp((one.ty - one.y) * 16, -1700, 1700);
                } else {
                    one.vy += 1900 * dt;
                }
                one.fromX = one.x;
                one.fromY = one.y;
                one.x += one.vx * dt;
                one.y += one.vy * dt;
                one.hit = null;
            }
            for (let round = 0; round < 6; round++) {
                for (let i = 0; i < friends.length; i++) {
                    for (let j = i + 1; j < friends.length; j++) apart(friends[i], friends[j], round === 0);
                }
                for (const one of friends) inside(one, round === 0, dt);
            }
            for (const one of friends) {
                one.vx = (one.x - one.fromX) / dt;
                one.vy = (one.y - one.fromY) / dt;
                if (one.hit) {
                    one.vx -= one.hit.nx * one.hit.speed * 0.3;
                    one.vy -= one.hit.ny * one.hit.speed * 0.34;
                }
                one.vx *= Math.exp(-dt * (one.held ? 0 : 1.5));
                const fast = Math.hypot(one.vx, one.vy);
                if (fast > 2300 && !launched) {
                    one.vx *= 2300 / fast;
                    one.vy *= 2300 / fast;
                }
                // It leans into its movement, and it wobbles after a knock. Asleep, it sinks down a little.
                one.turn += (-one.angle * 70 - one.turn * 6.5 + clamp(one.vx, -700, 700) * 0.05) * dt;
                one.angle = clamp(one.angle + one.turn * dt, -1.2, 1.2);
                one.wobble += (-one.squash * 520 - one.wobble * 13) * dt;
                one.squash = clamp(one.squash + one.wobble * dt, -0.3, 0.34);
                one.up += ((one.away ? 0.74 : 1) - one.up) * Math.min(1, dt * 9);
            }
        }

        /* A sleeper is lower, but not narrower: half its size in the direction nx, ny. */
        const half = (one, nx, ny) => (one.up > 0.99 ? 1 : Math.sqrt(nx * nx + ny * ny * one.up * one.up));

        /* How far apart the middles of two letters must be, when the lower one is in the direction nx, ny. */
        function spaceFor(a, b, nx, ny) {
            // The ears of the lower one need a little room above them.
            const lower = ny > 0 ? b : a;
            const above = clamp((Math.abs(ny) - 0.3) / 0.5, 0, 1);
            return size * (half(a, nx, ny) + half(b, nx, ny) + lower.ears * above);
        }

        /* Two letters never overlap. */
        function apart(a, b, first) {
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const reach = size * 2.65;
            if (dx > reach || dx < -reach || dy > reach || dy < -reach) return;
            const far = Math.sqrt(dx * dx + dy * dy) || 0.01;
            const nx = dx / far;
            const ny = dy / far;
            const gap = spaceFor(a, b, nx, ny) - far;
            if (gap <= 0) return;
            if (first) {
                const speed = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
                if (speed > 110) {
                    knock(a, speed, nx, ny);
                    knock(b, speed, -nx, -ny);
                }
            }
            const share = a.held ? 0.12 : b.held ? 0.88 : 0.5;  // the one in a finger gives way least
            a.x -= nx * gap * share;
            a.y -= ny * gap * share;
            b.x += nx * gap * (1 - share);
            b.y += ny * gap * (1 - share);
        }

        /* The walls, and the jelly that gives way under a letter. */
        function inside(one, first, dt) {
            const left = size + 3;
            const right = W - size - 3;
            if (one.x < left) {
                if (first && one.vx < -150) knock(one, -one.vx, -1, 0);
                one.x = left;
            }
            if (one.x > right) {
                if (first && one.vx > 150) knock(one, one.vx, 1, 0);
                one.x = right;
            }
            const ground = floor + dipAt(one.x) - size * one.up;
            if (one.y <= ground || launched) return;
            if (first) {
                if (one.vy > 130) {
                    knock(one, one.vy, 0, 1);
                    push(one.x, one.vy * 0.34);
                }
                push(one.x, 1800 * dt);  // its weight
            }
            one.y = ground;
        }

        /* Who lies on the jelly, or on someone who does. Everyone else is still in the air. */
        function everyoneLies() {
            const near = 3;
            for (const one of friends) one.lies = one.held || one.y > floor + dipAt(one.x) - size * one.up - near;
            const lying = friends.filter(one => one.lies);
            for (const below of lying) {  // grows while it is gone through
                for (const one of friends) {
                    if (one.lies || one.y > below.y) continue;
                    const dx = below.x - one.x;
                    const dy = below.y - one.y;
                    const far = Math.sqrt(dx * dx + dy * dy) || 0.01;
                    if (far > spaceFor(one, below, dx / far, dy / far) + near) continue;
                    one.lies = true;
                    lying.push(one);
                }
            }
            return lying.length === friends.length;
        }

        function knock(one, speed, nx, ny) {
            if (!one.hit || speed > one.hit.speed) one.hit = { speed, nx, ny };
            one.wobble += clamp(speed / 900, 0, 1.2) * 7 * (Math.abs(ny) > 0.6 ? 1 : -0.8);
            one.turn += nx * -ny * speed * 0.004 + rand(-1, 1) * 0.4;
            one.goal = null;
            if (speed > 320 && clock - one.rang > 0.12) {
                one.rang = clock;
                sound.tone(150 + Math.random() * 40, { to: 78, d: 0.13, v: Math.min(0.16, speed / 6500), type: 'triangle' });
            }
        }

        // --- Drawing: only what moved. It says how far anything went ---

        function draw(dt) {
            let most = 0;
            if (Math.abs(want - size) > 0.04) {
                size += (want - size) * Math.min(1, dt * 4);
                most = 1;
            }
            const scale = size / BIG;
            for (const one of friends) {
                const tall = (1 - one.squash) * (1 - (1 - one.up) * 1.15);
                const wide = (1 + one.squash * 0.8) * (1 + (1 - one.up) * 0.35);
                const y = one.y + size * one.up - size * tall;  // it squashes towards its feet
                const at = one.drawn;  // how it was drawn last
                const far = Math.max(Math.abs(one.x - at.x), Math.abs(y - at.y), Math.abs(one.angle - at.angle) * size,
                    Math.abs(tall - at.tall) * size, Math.abs(scale - at.scale) * size);
                if (far < 0.15) continue;
                most = Math.max(most, far);
                at.x = one.x;
                at.y = y;
                at.angle = one.angle;
                at.tall = tall;
                at.scale = scale;
                one.el.style.transform = `translate(${one.x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${one.angle.toFixed(3)}rad) scale(${(scale * wide).toFixed(3)},${(scale * tall).toFixed(3)})`;
                // The name is a little narrower than its letter at most, so it never reaches a neighbour's.
                const fits = Math.min(1, size * 1.92 / one.nameWidth);
                const width = one.nameWidth * fits;
                one.tag.style.transform = `translate(${clamp(one.x - width / 2, 3, W - width - 3).toFixed(1)}px,${(y + size * tall * 0.6).toFixed(1)}px) scale(${fits.toFixed(3)})`;
            }
            let wave = 0;
            for (let i = 0; i < NODES; i++) wave = Math.max(wave, Math.abs(dips[i] - drawnDips[i]));
            if (wave > 0.25) {
                drawJelly();
                most = Math.max(most, wave);
            }
            return most;
        }

        function drawJelly() {
            drawnDips.set(dips);
            const x = i => 14 + i / (NODES - 1) * (W - 28);
            const y = i => LIFT + dips[i];
            const right = W - 14;
            const low = LIFT + JELLY;
            const surface = () => {
                for (let i = 2; i < NODES - 2; i++) ink.quadraticCurveTo(x(i), y(i), (x(i) + x(i + 1)) / 2, (y(i) + y(i + 1)) / 2);
            };
            ink.clearRect(0, 0, W, LIFT + JELLY + 20);
            ink.beginPath();
            ink.moveTo(x(0) + 22, y(1));
            surface();
            ink.lineTo(right - 22, y(NODES - 2));
            ink.quadraticCurveTo(right + 3, y(NODES - 1) + 2, right + 2, LIFT + 34);
            ink.quadraticCurveTo(right + 1, low, right - 34, low);
            ink.lineTo(48, low);
            ink.quadraticCurveTo(13, low, 12, LIFT + 34);
            ink.quadraticCurveTo(11, y(0) + 2, x(0) + 22, y(1));
            ink.fillStyle = jellyFill;
            ink.fill();
            // Light along its whole edge, and a few bubbles inside.
            ink.save();
            ink.translate(0, 3.5);
            ink.beginPath();
            ink.moveTo(x(2), y(2));
            surface();
            ink.strokeStyle = jellyLight;
            ink.lineWidth = 2.5;
            ink.stroke();
            ink.restore();
            ink.fillStyle = 'rgba(255,255,255,.28)';
            for (const [at, down, r] of BUBBLES) {
                ink.beginPath();
                ink.arc(W * at, LIFT + down + dips[Math.round(at * (NODES - 1))] * 0.4, r, 0, 7);
                ink.fill();
            }
            // The word on it goes along.
            const lift = dips[NODES >> 1] * 0.55;
            start.style.transform = Math.abs(lift) < 0.3 ? '' : `translateY(${lift.toFixed(1)}px)`;
        }

        // --- The loop: awake while something moves, asleep when it all lies still ---

        let raf = 0;
        let last = 0;
        let calm = 0;       // seconds since anything moved
        let stirred = 0;    // when something last happened
        let playing = false;

        function frame(now) {
            const dt = clamp((now - last) / 1000, 0.004, 0.05);
            last = now;
            clock += dt;
            const steps = clamp(Math.round(dt * 120), 1, 5);
            for (let i = 0; i < steps; i++) step(dt / steps);
            const falling = !launched && !everyoneLies();

            // A second and a half after the last thing that happened, everything that lies slows down.
            const since = clock - stirred;
            if (since > 1.5 && !launched) {
                const slow = Math.exp(-dt * 7 * (since - 1.5));
                for (const one of friends) {
                    if (!one.lies) continue;
                    one.vx *= slow;
                    one.vy *= slow;
                    one.turn *= slow;
                    one.wobble *= slow;
                }
                for (let i = 0; i < NODES; i++) pulls[i] *= slow;
            }
            calm = draw(dt) > 0.2 ? 0 : calm + dt;
            if (clock - looked > 0.1) eyes();
            if (falling || (calm < 0.25 && since < 4)) {  // nobody is left hanging in the air
                raf = requestAnimationFrame(frame);
                return;
            }
            stop();
            tidy();
        }

        /*
         * Names and messages never mix: whoever lies so high that a message would cover them (in a
         * pile that grew crooked, or thrown up there) hops down to a lower place. If there is none,
         * everyone gets a little smaller.
         */
        function tidy() {
            if (!friends.length || launched || tidied >= 8 || friends.some(one => one.held)) return;
            const top = one => one.y - size * (one.up + one.ears);
            const highest = friends.reduce((a, b) => (top(b) < top(a) ? b : a));
            if (top(highest) >= skyline()) return;
            tidied++;
            const place = bestPlace(highest);
            const down = place.y - highest.y;
            if (down > size * 0.5) {
                const up = 420;
                const seconds = (up + Math.sqrt(up * up + 2 * 1900 * down)) / 1900;
                highest.goal = place;
                highest.vy = -up;
                highest.vx = (place.x - highest.x) * 1.5 / (1 - Math.exp(-1.5 * seconds));
                highest.wobble += 5;
                watch(highest, 900);
            } else {
                // Right away as small as it takes, by how much it is too high.
                const tall = floor - top(highest);
                tight *= clamp((floor - skyline()) / tall, 0.8, 0.96);
                fit();
            }
            wake();
        }

        function stop() {
            cancelAnimationFrame(raf);
            raf = 0;
            for (const one of friends) {
                one.vx = one.vy = one.turn = one.wobble = 0;
                one.goal = null;
            }
            pulls.fill(0);
        }

        function wake() {
            calm = 0;
            stirred = clock;
            if (raf || !playing) return;
            last = performance.now() - 16;  // a first step of no time at all would count as great speed
            raf = requestAnimationFrame(frame);
        }

        /* Let everything fall into place without showing it. */
        function settle() {
            const loud = sound.until;
            sound.until = 0;
            for (let again = 0; again < 6; again++) {
                size = want;
                for (const one of friends) one.up = one.away ? 0.74 : 1;
                for (let i = 0; i < 100 || (i < 500 && !everyoneLies()); i++) step(0.008);
                if (!friends.length || Math.min(...friends.map(one => one.y - size * (one.up + one.ears))) >= skyline()) break;
                tight *= 0.94;
                fit();
            }
            sound.until = loud;
            stop();
            for (const one of friends) one.angle = one.squash = 0;
            draw(0);
            eyes();
        }

        // --- Eyes: on whoever just came in, is being carried, or speaks ---

        let watched = null;
        let until = 0;
        let looked = 0;

        function watch(one, ms) {
            watched = one;
            until = performance.now() + ms;
            eyes();
            setTimeout(eyes, ms + 20);
        }

        function eyes() {
            looked = clock;
            if (watched && !watched.held && performance.now() > until) watched = null;
            for (const one of friends) {
                const at = watched || one;
                (one.robo ? turnRobo : turnEyes)(one.look, at.x - one.x, at.y - one.y);
            }
        }

        // Between friends coming and going, one small thing at a time: a blink, a star, a breath of
        // sleep, or Robo looking around.
        const alive = life(stage, [
            () => {
                const star = pick(stars.filter(s => s.classList.contains('is-lit')));
                if (star) star.animate([{ opacity: 1, transform: 'none' }, { opacity: 0.45, transform: 'scale(.8)' }, { opacity: 1, transform: 'none' }], { duration: 1300, easing: 'ease-in-out' });
            },
            () => {
                const breath = pick([...pit.querySelectorAll('.is-away .pile__zz')]);
                if (breath) {
                    breath.animate([
                        { opacity: 0.9, transform: 'none' }, { opacity: 0, transform: 'translate(12px,-26px) scale(1.2)', offset: 0.7 },
                        { opacity: 0, transform: 'none', offset: 0.72 }, { opacity: 0.9, transform: 'none' },
                    ], { duration: 2000, easing: 'ease-out' });
                }
            },
            () => {
                const robo = friends.find(one => one.robo);
                if (!robo || watched) return;
                turnRobo(robo.look, pick([-1, 1]), rand(-0.6, 0.4));
                setTimeout(eyes, 1300);
            },
        ]);

        // --- Friends come, go, sleep and wake ---

        /* Draw a letter. Only a new crown, or the font coming late, draws it again. */
        function dress(one) {
            one.body.innerHTML = person(one.name, { crown: one.host }) + (one.robo ? '' : mouth(one.name[0]));
            one.look = one.body.querySelector(one.robo ? '.robo' : '.look');
            one.ears = Math.max(one.robo ? 0.03 : { rabbit: 0.62, fox: 0.4, dog: 0.08 }[one.animal] || 0.3, one.host ? 0.3 : 0);
        }

        /* Its name, with a small microphone for someone who is in the voice chat. */
        function write(one) {
            const mic = one.muted === undefined ? '' : icon(one.muted ? 'mic-off' : 'mic');
            one.tag.innerHTML = `${esc(one.you ? 'You' : one.name)}${mic}`;
            one.nameWidth = one.tag.offsetWidth || 60;
            one.drawn.scale = 0;  // place it again
        }

        /* The same for someone who can't see it. The host can also remove a sleeper from the keyboard. */
        function tell(one) {
            const words = [one.you ? `${one.name}, you` : one.name, one.host && 'host', one.away && 'away'].filter(Boolean).join(', ');
            const button = one.away && !one.you && friends.some(f => f.you && f.host);
            const html = esc(words) + (button ? ` <button type="button">Remove ${esc(one.name)}</button>` : '');
            if (one.told === html) return;
            one.told = html;
            one.words.innerHTML = html;
        }

        function add(who, quiet) {
            const look = lookOf(who.name);
            const one = {
                ...who,
                robo: look.animal === 'robo',
                animal: look.animal,
                el: make(`<div class="pile__letter" role="listitem"><div class="pile__body" aria-hidden="true"></div><span class="pile__zz" aria-hidden="true"><i>z</i>z</span><span class="for-reader"></span></div>`),
                tag: make(`<span class="pile__name${who.you ? ' is-you' : ''}" style="--badge:${badgeOf(who.name)}" aria-hidden="true"></span>`),
                x: W / 2, y: -70, vx: 0, vy: 260, angle: rand(-0.5, 0.5), turn: 0, squash: -0.12, wobble: 0,
                up: who.away ? 0.74 : 1, lies: false, goal: null, rang: 0,
                drawn: { x: 1e4, y: 0, angle: 0, tall: 0, scale: 0 },
            };
            one.body = one.el.querySelector('.pile__body');
            one.words = one.el.querySelector('.for-reader');
            one.el.dataset.voice = one.name;  // voice.js marks it while they speak
            one.el.classList.toggle('is-away', !!one.away);
            one.el.style.transform = one.tag.style.transform = 'translate(-500px,0)';  // nowhere, until it is drawn
            dress(one);
            pit.append(one.el, one.tag);
            write(one);
            friends.push(one);
            const i = friends.length - 1;
            fit();
            if (i) one.goal = bestPlace(one);  // alone, right in the middle
            if (one.goal) one.x = one.goal.x;
            if (quiet) {
                // Right where it is going to lie. settle() does the rest.
                one.y = one.goal ? one.goal.y : floor - want;
                one.vy = one.angle = 0;
                return;
            }
            // Friends who come at the same moment fall one after the other.
            for (const other of friends) {
                if (other !== one && other.y < size * 2) one.y = Math.min(one.y, other.y - size * 2.6);
            }
            sound.pop(i);
            sound.chime(i);
            watch(one, 1300);
        }

        function remove(one, quiet) {
            friends.splice(friends.indexOf(one), 1);
            if (watched === one) watched = null;
            one.tag.remove();
            if (quiet) {
                one.el.remove();
                return;
            }
            // The letter itself stays where it is while its drawing pops like a bubble.
            one.el.setAttribute('aria-hidden', 'true');
            one.body.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(1.16)', opacity: 1, offset: 0.35 }, { transform: 'scale(.2)', opacity: 0 }],
                { duration: 300, easing: 'ease-in', fill: 'forwards' });
            setTimeout(() => one.el.remove(), 320);
            sound.tone(520, { to: 180, d: 0.16, v: 0.08 });
        }

        function setAway(one, quiet) {
            one.el.classList.toggle('is-away', one.away);
            if (quiet) return;
            if (one.away) {
                sound.breath();
            } else {
                one.wobble -= 9;
                one.vy = -300;
                sound.tone(523, { to: 784, d: 0.26, v: 0.08 });
            }
        }

        function count(quiet) {
            stars.forEach((star, i) => {
                const lit = i < friends.length;
                if (lit === star.classList.contains('is-lit')) return;
                star.classList.toggle('is-lit', lit);
                if (lit && !quiet) star.animate([{ transform: 'scale(.3)' }, { transform: 'scale(1.5)', offset: 0.45 }, { transform: 'none' }], { duration: 560, easing: 'ease-out' });
            });
            warm.style.opacity = Math.min(1, friends.length / 6);
        }

        let resettle = false;   // something changed while the page was behind another app

        /**
         * Make the pile match this list: [{name, you, host, away}], in the order they came. The
         * list comes every time somebody switches apps, so only what changed is touched.
         * Returns the names that came and those that left.
         *
         * `quiet`: they were here already when this page (re)connected, so they are simply there.
         * Nobody falls from the sky for something that happened while nobody looked.
         */
        function show(people, quiet) {
            quiet = quiet || !playing || still();
            const came = [];
            const left = [];
            let turned = false;  // someone fell asleep or woke up
            for (const one of [...friends]) {
                if (people.some(p => p.name === one.name)) continue;
                remove(one, quiet);
                left.push(one.name);
            }
            for (const who of people) {
                const one = friends.find(f => f.name === who.name);
                if (!one) {
                    // On a fresh page everyone else is here already, and you drop in.
                    const drop = playing && !still() && who.you;
                    add(who, quiet && !drop);
                    came.push(who.name);
                    continue;
                }
                if (one.host !== who.host) {
                    one.host = who.host;
                    dress(one);
                }
                if (one.away !== who.away) {
                    one.away = who.away;
                    setAway(one, quiet);
                    turned = true;
                }
            }
            friends.forEach(tell);
            if (came.length || left.length) {
                count(quiet);
                tight = 1;
                fit();
            } else if (!turned) {
                return { came, left };
            }
            tidied = 0;
            if (!quiet) wake();
            else if (document.hidden) resettle = true;
            else settleAround();
            return { came, left };
        }

        /* Settle everyone but the one who is just dropping in. */
        function settleAround() {
            const dropping = friends.find(one => one.y < 0);
            if (dropping) friends.splice(friends.indexOf(dropping), 1);
            settle();
            if (!dropping) return;
            friends.push(dropping);
            watch(dropping, 1300);
            wake();
        }

        /** Who is in the voice chat: {name: muted}. */
        function voices(list) {
            for (const one of friends) {
                const muted = one.name in list ? !!list[one.name] : undefined;
                if (muted === one.muted) continue;
                one.muted = muted;
                write(one);
            }
            draw(0);
        }

        /** Someone said something: their letter talks and hops, and the others look. Where it is, or null. */
        function say(name) {
            const one = friends.find(f => f.name === name);
            if (!one || !playing || still()) return null;
            one.el.classList.add('is-talking');
            clearTimeout(one.hush);
            one.hush = setTimeout(() => one.el.classList.remove('is-talking'), 1300);
            watch(one, 1500);
            hop(one, 300);
            sound.tone(700, { to: 880, d: 0.09, v: 0.06 });
            return { x: one.x, y: one.y };
        }

        function hop(one, speed) {
            one.wobble += 6;
            one.vy = -speed;
            one.vx += rand(-40, 40);
            wake();
        }

        /** The game starts: the jelly goes down, then throws everyone into the sky. */
        async function launch() {
            if (still() || !playing) return;
            const wait = ms => new Promise(done => setTimeout(done, ms));
            const bend = force => { for (let i = 0; i < NODES; i++) pulls[i] += force * Math.sin(Math.PI * i / (NODES - 1)); };
            sound.wake();
            sound.tone(300, { to: 70, d: 0.3, v: 0.2, type: 'triangle' });
            bend(620);
            friends.forEach(one => { one.wobble += 8; one.vy += 300; });
            wake();
            await wait(230);
            bend(-1500);
            sound.tone(140, { to: 900, d: 0.5, v: 0.2, type: 'triangle' });
            launched = true;
            wake();
            friends.forEach((one, i) => {
                one.held = false;
                one.vy = -rand(1650, 2250);
                one.vx = rand(-260, 260);
                one.turn = rand(-5, 5);
                one.wobble = -13;
                sound.tone(520 + i * 70, { at: 0.1 + i * 0.04, d: 0.2, v: 0.05 });
            });
            await wait(1050);
        }

        // --- Fingers: pick a letter up, throw it, tap it, or poke the jelly ---

        const point = event => {
            const box = room.getBoundingClientRect();
            return { x: event.clientX - box.left, y: event.clientY - box.top };
        };
        const letterOf = event => friends.find(one => one.el === event.target.closest('.pile__letter'));
        const inHand = event => friends.find(one => one.finger === event.pointerId);

        stage.addEventListener('pointerdown', event => {
            if (launched || event.button > 0) return;
            const one = letterOf(event);
            const at = point(event);
            if (!one) {
                if (at.y > floor && at.y < floor + JELLY && !still()) {
                    push(at.x, 420);
                    sound.tone(190, { to: 120, d: 0.12, v: 0.07, type: 'triangle' });
                    wake();
                }
                return;
            }
            if (still()) return;  // they only stand there: a tap is heard below, as a click
            Object.assign(one, { held: true, finger: event.pointerId, moved: 0, ox: at.x - one.x, oy: at.y - one.y, sx: at.x, sy: at.y, tx: one.x, ty: one.y });
            one.el.style.zIndex = 3;
            one.el.setPointerCapture(event.pointerId);
            watch(one, 1e6);
            wake();
        });

        stage.addEventListener('pointermove', event => {
            const one = inHand(event);
            if (!one) return;
            const at = point(event);
            one.tx = at.x - one.ox;
            one.ty = Math.min(floor - size * 0.6, at.y - one.oy);
            one.moved = Math.max(one.moved, Math.hypot(at.x - one.sx, at.y - one.sy));
            wake();
        });

        const letGo = event => {
            const one = inHand(event);
            if (!one) return;
            one.held = false;
            one.finger = null;
            one.el.style.zIndex = '';
            tidied = 0;
            watch(one, 700);
            wake();
            if (one.moved > 7 || event.type === 'pointercancel' || onTap(one.name)) return;
            hop(one, 560);
            sound.chime(friends.indexOf(one));
        };
        stage.addEventListener('pointerup', letGo);
        stage.addEventListener('pointercancel', letGo);

        // The host's button for a sleeper, from the keyboard (tell), and any tap with less motion.
        pit.addEventListener('click', event => {
            const one = letterOf(event);
            if (one && (still() || event.target.closest('.for-reader button'))) onTap(one.name);
        });

        // --- Ready ---

        new ResizeObserver(measure).observe(room);
        measure();

        return {
            show, voices, say, launch,

            /** Where a letter is: its middle and half its width. */
            at(name) {
                const one = friends.find(f => f.name === name);
                return one ? { x: one.x, y: one.y, size } : null;
            },

            /** The font came late: draw every letter again. */
            redraw() {
                friends.forEach(one => { dress(one); write(one); });
                draw(0);
                eyes();
            },

            /** It can be seen: carry on. Whoever came meanwhile is simply there. */
            play() {
                if (playing) return;
                playing = true;
                if (resettle) settle();
                resettle = false;
                alive.play();
                wake();
            },

            /** Behind another app, or under a list: nothing runs. */
            rest() {
                playing = false;
                stop();
                alive.stop();
            },

            /** While the keyboard is open the room is half as tall. The pile keeps its place under it. */
            hold(on) {
                if (held === on) return;
                held = on;
                if (!on) measure();
            },

            get playing() { return playing; },
            get moving() { return !!raf; },
        };
    }

    window.WordHuntPile = { mount };
})();
