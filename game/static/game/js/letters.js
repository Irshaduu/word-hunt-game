/**
 * The lace letters, shared by every page with the Squishy Letters look (design/squishy-letters).
 *
 * A player is the first letter of their name: soft lace, a face, and the ears of their animal.
 * Robo is a ball of blue glass. All of it is drawn here in SVG, with no pictures, and its colours
 * are variables at the top of style.css. Below the drawing are the few things those pages share:
 * the one timer that keeps a page alive (life), the squash of a soft toy (squish), the sounds
 * and the icons.
 *
 * Pages use it as WordHuntLetters. Nothing touches the page until the first drawing, so the
 * rules at the top (lookOf) can be tested without a browser (game/tests/test_letters.py).
 */
(function () {
    'use strict';

    // --- Who looks like what ---

    // The practice opponent (BOT_NAME in game_manager.py). An exact match, so a player called
    // "Robocop" keeps an animal.
    const BOT_NAME = 'Robo';

    // The order matters: it decides which animal a name has had since the first version.
    const ANIMALS = ['cat', 'dog', 'fox', 'rabbit', 'bear', 'panda', 'koala', 'lion', 'frog', 'monkey'];
    const COLOURS = ['pink', 'peach', 'grape', 'sky', 'mint', 'honey'];

    // Friends whose animal and colour were chosen for them: any name that starts like this.
    const CHOSEN = {
        Soo: ['panda', 'mint'],
        Chanie: ['panda', 'mint'],
        Soochan: ['panda', 'mint'],
        Mile: ['cat', 'pink'],
        Kamila: ['cat', 'pink'],
        Poocha: ['cat', 'pink'],
        Neko: ['cat', 'pink'],
    };

    /** A name's animal and colour. They come from the name alone, so everyone sees the same friend. */
    function lookOf(name) {
        if (name === BOT_NAME) return { animal: 'robo', colour: 'robo' };
        const start = Object.keys(CHOSEN).find(key => name.startsWith(key));
        if (start) return { animal: CHOSEN[start][0], colour: CHOSEN[start][1] };
        let hash = 0;
        for (let i = 0; i < name.length; i++) {
            hash = ((hash << 5) - hash + name.charCodeAt(i)) | 0;
        }
        const number = Math.abs(hash);
        return {
            animal: ANIMALS[number % ANIMALS.length],
            colour: COLOURS[Math.floor(number / ANIMALS.length) % COLOURS.length],
        };
    }

    /** The dark colour of a name's badge: the same as the edge of its letter. */
    const badgeOf = name => `var(--${lookOf(name).colour}0)`;

    // --- Drawing a letter ---
    // A drawing is 120 x 120. It is made once; afterwards pages only move it.

    const FONT = "Fredoka, 'Trebuchet MS', sans-serif";

    /* Where the face is: x, y and size. A 1 at the end: the letter's own hole is the mouth. */
    const FACE = {
        A: [60, 52, 0.84], B: [57, 60, 0.96], C: [38, 56, 0.72], D: [58, 38, 0.82, 1], E: [55, 60, 0.94],
        F: [58, 46, 0.96], G: [56, 62, 0.92], H: [60, 60, 1], I: [60, 54, 0.72], J: [70, 46, 0.7],
        K: [55, 60, 0.94], L: [42, 48, 0.74], M: [60, 60, 0.96], N: [60, 60, 1], O: [60, 35, 0.84, 1],
        P: [60, 48, 0.94], Q: [58, 35, 0.84, 1], R: [58, 52, 0.94], S: [60, 60, 0.96], T: [60, 40, 1],
        U: [60, 70, 0.84], V: [60, 66, 0.9], W: [60, 62, 0.94], X: [60, 60, 0.94], Y: [60, 54, 0.9],
        Z: [60, 60, 0.9],
        // A name can start with a digit too.
        0: [60, 58, 0.92], 1: [71, 52, 0.7], 2: [58, 60, 0.94], 3: [61, 60, 0.94], 4: [64, 62, 0.9],
        5: [59, 64, 0.92], 6: [61, 66, 0.88], 7: [61, 41, 0.86], 8: [60, 62, 0.94], 9: [60, 49, 0.9],
        lock: [60, 82, 0.9],
    };

    /* A small hole just where the face goes is filled: x, y and the two radii. */
    const FILL = { R: [57, 45, 12, 9], P: [57, 45, 12, 9], B: [57, 45, 12, 9], 0: [60, 60, 8, 26] };

    /* Where the two ears grow: left x, left y, right x, right y. */
    const EARS_AT = {
        A: [41, 26, 79, 26], B: [36, 14, 74, 15], C: [44, 16, 82, 18], D: [36, 14, 76, 18], E: [38, 13, 80, 13],
        F: [38, 13, 80, 13], G: [44, 16, 82, 18], H: [33, 13, 87, 13], I: [48, 12, 72, 12], J: [57, 13, 83, 13],
        K: [36, 13, 85, 15], L: [31, 12, 57, 12], M: [30, 16, 90, 16], N: [33, 13, 87, 13], O: [39, 17, 81, 17],
        P: [38, 13, 77, 15], Q: [39, 17, 81, 17], R: [37, 13, 77, 15], S: [42, 16, 80, 17], T: [35, 13, 85, 13],
        U: [33, 13, 87, 13], V: [29, 16, 91, 16], W: [24, 21, 96, 21], X: [33, 15, 87, 15], Y: [29, 15, 91, 15],
        Z: [39, 13, 82, 13],
        0: [42, 18, 78, 18], 1: [56, 15, 83, 13], 2: [41, 17, 78, 17], 3: [40, 16, 79, 16], 4: [45, 15, 84, 14],
        5: [39, 13, 81, 13], 6: [48, 20, 83, 17], 7: [36, 13, 84, 13], 8: [41, 17, 79, 17], 9: [40, 18, 80, 17],
    };

    /* One ear, growing up from 0,0 and leaning left. The right one is its mirror. */
    const EAR = {
        cat: '<path d="M-14 8C-18-8-15-23-10-25C-4-26 8-13 13 5Z" fill="#c9a883"/><path d="M-9 3C-11-7-10-15-8-16.5C-4-17 3-9 7 2Z" fill="#f6b3ad"/>',
        bear: '<circle cx="-4" cy="-11" r="14.5" fill="#a0683f"/><circle cx="-3.5" cy="-11.5" r="8" fill="#dba876"/>',
        panda: '<circle cx="-4" cy="-11" r="14.5" fill="#45404f"/><path d="M-13-16a11 11 0 0 1 9-6.5" fill="none" stroke="#847d92" stroke-width="3.2" stroke-linecap="round"/>',
        rabbit: '<path d="M-9 8C-19-12-18-39-9-41C1-42 8-16 9 7Z" style="fill:var(--bunny)"/><path d="M-5.5 4C-12-12-11.5-31-7.5-32.5C-2-33 3-13 4 4Z" style="fill:var(--bunny-in)"/>',
        fox: '<path d="M-16 9C-21-10-17-27-11-29C-5-30 10-14 15 5Z" fill="#f48d3c"/><path d="M-18-10C-18-20-15-28-11-29C-7-29-1-23 4-16C-4-17-12-15-18-10Z" fill="#4b2d35"/><path d="M-9 5C-11-3-10-9-8-10C-4-10 3-5 7 2Z" fill="#ffd7bd"/>',
        dog: '<path d="M9 1C-1-13-17-12-23 1C-28 13-27 34-18.5 36C-10 37-9 22-3.5 11Z" fill="#b56f3c"/><path d="M0-5C-9-9-17-4-19.5 6C-21 13-20 22-18 27C-18.5 14-12 2 0-5Z" fill="#d79a62"/>',
        lion: '<g fill="#d9762f"><circle cx="-14" cy="3" r="10.5"/><circle cx="8" cy="-7" r="11.5"/><circle cx="-5" cy="-9" r="13"/></g><circle cx="-5" cy="-12" r="10.5" fill="#f2b955"/><circle cx="-4.5" cy="-11" r="5.5" fill="#b8612c"/>',
        koala: '<g fill="#949dac"><circle cx="-5" cy="-5" r="15"/><circle cx="-15" cy="-12" r="7.5"/><circle cx="-6" cy="-19" r="7.5"/><circle cx="-18" cy="0" r="6.5"/></g><circle cx="-4" cy="-4" r="9" fill="#f4d3da"/>',
        monkey: '<circle cx="-13" cy="-3" r="14.5" fill="#8a5940"/><circle cx="-13.5" cy="-3.5" r="8.5" fill="#f2c6a0"/>',
        frog: '<circle cx="-2" cy="-10" r="15" fill="#78c863"/><path d="M-10-13q8 7.5 16 0" fill="none" stroke="#2f6a2c" stroke-width="3" stroke-linecap="round"/>',
    };

    const CROWN = '<path d="M-17 11L-20-9L-9 0L0-13L9 0L20-9L17 11Z" fill="#ffd23f" stroke="#a06a05" stroke-width="2.5" stroke-linejoin="round"/>';

    let pen = null;

    /**
     * One letter as lace: seven layers of the same text, from its dark edge up to the light on it.
     *
     * The layers are placed with x, y and a font size, and see-through parts are see-through
     * colours. A transform or an opacity for each would be one more piece for the browser to sort
     * on every frame.
     */
    function lace(ch, colour, size = 78, x = 60, y = 60) {
        pen = pen || document.createElement('canvas').getContext('2d');
        pen.font = `700 100px ${FONT}`;
        const box = pen.measureText(ch);
        const left = -box.actualBoundingBoxLeft;
        const right = box.actualBoundingBoxRight;
        const top = -box.actualBoundingBoxAscent;
        const bottom = box.actualBoundingBoxDescent;
        const grow = size / Math.max(right - left, bottom - top);
        const unit = size / 78;  // the widths below are for a letter of 78

        const layer = (fill, width, dx = 0, dy = 0) => {
            const tx = (x + dx * unit - grow * (left + right) / 2).toFixed(1);
            const ty = (y + dy * unit - grow * (top + bottom) / 2).toFixed(1);
            return `<text x="${tx}" y="${ty}" style="fill:${fill};stroke:${fill}" stroke-width="${(width * unit).toFixed(1)}">${esc(ch)}</text>`;
        };
        const tone = n => `var(--${colour}${n})`;
        const [hx, hy, rx, ry] = (size === 78 && FILL[ch]) || [];
        const filled = rx ? `<ellipse cx="${hx}" cy="${hy}" rx="${rx}" ry="${ry}" style="fill:${tone(3)}"/>` : '';

        return `<g class="lace" font-size="${(100 * grow).toFixed(1)}" stroke-linejoin="round">`
            + layer(tone(0), 26, 0, 6) + layer(tone(1), 25) + layer(tone(2), 18, 0, -1) + layer(tone(3), 12, -1, -2.5)
            + filled + layer('url(#lace-flowers)', 13, -1, -2.5) + layer('url(#lace-light)', 12, -1, -2.5) + '</g>';
    }

    function face(ch) {
        const [x, y, size, hole] = FACE[ch] || [60, 60, 1];
        const ink = '#2a1030';
        const open = [-13.5, 13.5].map(cx => `<ellipse cx="${cx}" cy="-3" rx="5.4" ry="6.5" fill="${ink}"/>`
            + `<circle cx="${cx + 1.6}" cy="-5.7" r="2.1" fill="#fff"/><circle cx="${cx - 2}" cy="-.6" r="1" fill="#fff" fill-opacity=".8"/>`).join('');
        const shut = `<g class="shut" fill="none" stroke="${ink}" stroke-width="2.7" stroke-linecap="round"><path d="M-19-3q5.5 5 11 0M8-3q5.5 5 11 0"/></g>`;
        const smile = hole ? '' : `<path class="smile" d="M-5.5 5.5q2.75 3.8 5.5 0q2.75 3.8 5.5 0" stroke="${ink}" stroke-width="2.7" fill="none" stroke-linecap="round"/>`;
        const cheeks = '<g fill="#ff4f8b" fill-opacity=".5"><ellipse cx="-21" cy="4.5" rx="4.7" ry="2.9"/><ellipse cx="21" cy="4.5" rx="4.7" ry="2.9"/></g>';
        return `<g transform="translate(${x} ${y}) scale(${size})"><g class="look"><g class="open">${open}</g>${shut}</g>${smile}${cheeks}</g>`;
    }

    /** A letter with a face. Options: `animal` (whose ears), `crown`, `plain` (no face). */
    function letter(ch, colour, { animal, crown, plain } = {}) {
        needDefs();
        ch = ch.toUpperCase();
        const [lx, ly, rx, ry] = EARS_AT[ch] || [36, 14, 84, 14];
        const narrow = rx - lx < 34;
        const size = narrow ? 0.8 : 0.92;
        const ears = animal
            ? `<g transform="translate(${lx} ${ly}) scale(${size})">${EAR[animal]}</g><g transform="translate(${rx} ${ry}) scale(${-size} ${size})">${EAR[animal]}</g>`
            : '';
        const floppy = animal === 'dog';  // these hang in front of the letter
        const hat = crown ? `<g transform="translate(${(lx + rx) / 2} ${Math.min(ly, ry) - 10}) scale(${narrow ? 0.82 : 1})">${CROWN}</g>` : '';
        return '<svg class="animal" viewBox="0 0 120 120" aria-hidden="true">'
            + (floppy ? '' : ears) + `<g class="paint">${lace(ch, colour)}</g>` + (plain ? '' : face(ch)) + (floppy ? ears : '') + hat + '</svg>';
    }

    /**
     * The open mouth is its own small element over the letter, so talking moves it without
     * drawing the letter again. Letters whose own hole is the mouth have none.
     */
    function mouth(ch) {
        const [x, y, size, hole] = FACE[ch.toUpperCase()] || [60, 60, 1];
        const part = n => `${(n / 1.2).toFixed(1)}%`;
        return hole ? '' : `<i class="mouth" style="left:${part(x - 6 * size)};top:${part(y + 4.5 * size)};width:${part(12 * size)};height:${part(10 * size)}"></i>`;
    }

    /** The pale lace of a room's code, so nobody takes it for a friend. */
    function codeLetter(ch) {
        needDefs();
        return `<svg viewBox="0 0 88 92" aria-hidden="true">${lace(ch, 'code', 54, 44, 44)}</svg>`;
    }

    /** The letter, or Robo, for a name. `crown`: the host. `pale`: out of the game, so its lace has lost its colour. */
    function person(name, { crown, pale } = {}) {
        const look = lookOf(name);
        return look.animal === 'robo' ? robo() : letter(name[0], pale ? 'code' : look.colour, { animal: look.animal, crown });
    }

    /**
     * Turn a letter's eyes (its .look) towards something. They move in steps, as real eyes do,
     * so the letter is drawn again a few times and not on every frame.
     */
    function turnEyes(look, dx, dy) {
        const far = Math.hypot(dx, dy) || 1;
        const to = `translate(${Math.round(dx / far * 2) * 2} ${Math.round(dy / far * 2) * 2})`;
        if (look.getAttribute('transform') !== to) look.setAttribute('transform', to);
    }

    // --- Robo ---
    // A ball of blue glass with two white eyes. They sit on the
    // ball: when he looks aside they slide round it, lean with its curve and get narrower.

    const ROBO_EYES = [[-17, 18], [17, 18]];  // where on the ball, in degrees from the middle of his face
    const ROBO_AHEAD = [13, 0];               // his usual look: a little to the right

    /* The place of each eye, its lean, and how narrow and low it looks from the front. */
    function roboPose(yaw, pitch) {
        const degree = Math.PI / 180;
        return ROBO_EYES.map(([a, b]) => {
            const x = (a + yaw) * degree;
            const y = (b + pitch) * degree;
            const at = `${(60 + 40 * Math.sin(x) * Math.cos(y)).toFixed(1)}px,${(62 - 40 * Math.sin(y)).toFixed(1)}px`;
            const lean = (-Math.atan(Math.sin(x) * Math.tan(y)) / degree).toFixed(1);
            return `transform:translate(${at});--lean:${lean}deg;--w:${Math.cos(x).toFixed(2)};--h:${Math.cos(y).toFixed(2)}`;
        });
    }

    function robo() {
        needDefs();
        const eye = '<rect class="open" x="-4.6" y="-10.5" width="9.2" height="21" rx="4.6" fill="#fff"/><rect class="shut" x="-5" y="-1.3" width="10" height="2.6" rx="1.3" fill="#fff"/>';
        return '<svg class="animal robo" viewBox="0 0 120 120" aria-hidden="true"><g class="paint">'
            + '<circle cx="60" cy="65" r="50" fill="#123a86"/><circle cx="60" cy="62" r="48.5" fill="url(#robo-ball)"/><ellipse cx="60" cy="36" rx="30" ry="17" fill="url(#robo-gloss)"/>'
            + '<path d="M24 88a46 46 0 0 0 72 0" fill="none" stroke="#9fd0ff" stroke-width="3" stroke-linecap="round" stroke-opacity=".5"/></g>'
            + roboPose(...ROBO_AHEAD).map(pose => `<g class="eye" style="${pose}">${eye}</g>`).join('') + '</svg>';
    }

    /** Turn Robo's eyes towards something, as turnEyes does. 0, 0 is his usual look. */
    function turnRobo(svg, dx, dy) {
        const far = Math.hypot(dx, dy);
        const yaw = far ? Math.round(dx / far * 3) * 12 : ROBO_AHEAD[0];
        const pitch = far ? Math.round(-dy / far * 2) * 6 : ROBO_AHEAD[1];
        const to = `${yaw} ${pitch}`;
        if (svg.dataset.to === to) return;
        svg.dataset.to = to;
        const pose = roboPose(yaw, pitch);
        svg.querySelectorAll('.eye').forEach((eye, i) => { eye.style.cssText = pose[i]; });
    }

    /** A padlock of mint lace, with a face: what it stands beside is safe. Its bow is a part of its own, so it can click shut. */
    function lock() {
        needDefs();
        const tone = n => `var(--mint${n})`;
        const bow = (fill, width, dy = 0) => `<path d="M41 ${66 + dy}V${42 + dy}a19 19 0 0 1 38 0v24" style="stroke:${fill}" stroke-width="${width}"/>`;
        const body = (fill, width, dx = 0, dy = 0) => `<rect x="${34 + dx}" y="${67 + dy}" width="52" height="32" rx="7" style="fill:${fill};stroke:${fill}" stroke-width="${width}"/>`;
        return '<svg class="animal" viewBox="0 0 120 120" aria-hidden="true">'
            + `<g class="lock__bow" fill="none" stroke-linecap="round">${bow(tone(0), 19, 4) + bow(tone(1), 18) + bow(tone(2), 12, -1) + bow(tone(3), 7, -2)}</g>`
            + `<g stroke-linejoin="round">${body(tone(0), 26, 0, 6) + body(tone(1), 25) + body(tone(2), 18, 0, -1) + body(tone(3), 12, -1, -2.5)}`
            + `${body('url(#lace-flowers)', 13, -1, -2.5) + body('url(#lace-light)', 12, -1, -2.5)}</g>${face('lock')}</svg>`;
    }

    // --- What the drawings refer to: the lace pattern, the glass, the icons. Once on the page ---

    const ICONS = {
        leave: '<path d="M14 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8M10 12h11M17.5 8l4 4l-4 4"/>',
        invite: '<circle cx="9.5" cy="8" r="3.6"/><path d="M3 19.5c.6-3.6 3.1-5.5 6.5-5.5s5.9 1.9 6.5 5.5M19 7.5v6M16 10.5h6"/>',
        copy: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="3"/><path d="M15.5 8.5V7A2.5 2.5 0 0 0 13 4.5H7A2.5 2.5 0 0 0 4.5 7v6A2.5 2.5 0 0 0 7 15.5h1.5"/>',
        check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
        pin: '<path d="M8.5 4h7l-1 6l3.5 3.5H6L9.5 10ZM12 13.5V20"/>',
        send: '<path d="M12 19V5.5M6 11.5l6-6l6 6"/>',
        close: '<path d="M6 6l12 12M18 6L6 18"/>',
        more: '<path d="M6 9.5l6 6l6-6"/>',
        share: '<path d="M12 15V4M8 7.5L12 3.5l4 4M6 11.5H5.5a1.5 1.5 0 0 0-1.5 1.5v5.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V13a1.5 1.5 0 0 0-1.5-1.5H18"/>',
        mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
        'mic-off': '<path d="M15 9.5V6a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 4.5 2.6M5.5 11.5a6.5 6.5 0 0 0 10.8 4.9M18.5 11.5a6.5 6.5 0 0 1-.6 2.7M12 18v3M4 4l16 16"/>',
        'hang-up': '<path d="M3.2 14.8c-.9-1.2-.8-2.9.3-3.9c4.7-4.3 12.3-4.3 17 0c1.1 1 1.2 2.7.3 3.9c-.4.6-1.2.7-1.8.4l-2.7-1.4c-.5-.3-.8-.8-.7-1.4l.2-1.4c-2.5-.8-5.1-.8-7.6 0l.2 1.4c.1.6-.2 1.1-.7 1.4L5 15.2c-.6.3-1.4.2-1.8-.4Z"/>',
        speaker: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5ZM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/>',
        menu: '<path d="M4 6.5h16M4 12h16M4 17.5h16"/>',
        back: '<path d="M20 12H4.5M10.5 6l-6 6l6 6"/>',
        dots: '<g fill="currentColor" stroke="none"><circle cx="5.5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="18.5" cy="12" r="1.9"/></g>',
    };

    /* The bigger icons of the home page and the game: thinner lines, and a tint in the first shape. */
    const TINTED = {
        live: ['<circle cx="12" cy="12" r="3"/>', '<path d="M7.4 16.6a6.5 6.5 0 0 1 0-9.2M16.6 7.4a6.5 6.5 0 0 1 0 9.2M4.6 19.4a10.5 10.5 0 0 1 0-14.8M19.4 4.6a10.5 10.5 0 0 1 0 14.8"/>'],
        ranks: ['<path d="M12 3c2.8 2.5 3.9 5.6 3.9 9s-1.1 6.5-3.9 9c-2.8-2.5-3.9-5.6-3.9-9S9.2 5.5 12 3Z"/>', '<circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8"/>'],
        friends: ['<circle cx="12" cy="13" r="3.5"/>', '<path d="M6.8 20c1-2.2 2.9-3.5 5.2-3.5s4.2 1.3 5.2 3.5M15.8 6.3a2.8 2.8 0 1 1 3.8 4.6c1.4.2 2.5.9 3.4 2.1M8.2 6.3a2.8 2.8 0 1 0-3.8 4.6C3 11.1 1.9 11.8 1 13"/>'],
        create: ['<path d="M16 6H8C6 6 4.6 7.2 4.2 9L2.7 16.3c-.5 2.5 2.5 4 4.2 2.3L10.2 15h3.6l3.3 3.6c1.7 1.7 4.7.2 4.2-2.3L19.8 9c-.4-1.8-1.8-3-3.8-3Z"/>', '<path d="M8.5 8.8v3.4M6.8 10.5h3.4M14.3 10.5h3"/>'],
        join: ['<path d="M16.8 8h-3.3l-4.1 4c1.4 1 3.4 1.2 5-.4l4 3.2l1.6-1.1Z"/>', '<path d="M1.6 11.9L4.2 6.5L7 7.9l5-1.4l5 1.4l2.8-1.4l2.6 5.4L19.2 14l-4.6 4.7L8.6 17.2L4 14ZM4 14l3-6M12 21l-3.6-.9l-2.4-1.7"/>'],
        random: ['', '<path d="M2.5 17.5h2.8c1.5 0 2.8-.7 3.7-1.9l6-7.2c.9-1.2 2.2-1.9 3.7-1.9h2.8M2.5 6.5h2.8c1.5 0 2.8.7 3.7 1.9l.5.6M14.5 15l.5.6c.9 1.2 2.2 1.9 3.7 1.9h2.8M19 4l2.5 2.5L19 9M19 15l2.5 2.5L19 20"/>'],
        guest: ['<circle cx="12" cy="9" r="4.8"/>', '<path d="M4 20c1.7-3.2 4.5-5 8-5s6.3 1.8 8 5"/>'],
        search: ['<circle cx="10.5" cy="10.5" r="6.8"/>', '<path d="M15.5 15.5L21 21"/>'],
        timer: ['<path d="M6.5 3.5h11v3.6c0 1-.4 1.8-1.1 2.5L13.6 12l2.8 2.4c.7.7 1.1 1.5 1.1 2.5v3.6h-11v-3.6c0-1 .4-1.8 1.1-2.5l2.8-2.4l-2.8-2.4c-.7-.7-1.1-1.5-1.1-2.5Z"/>', '<path d="M5 3.5h14M5 20.5h14"/>'],
        eyes: ['<ellipse cx="7.2" cy="12" rx="4.4" ry="7"/>', '<ellipse cx="16.8" cy="12" rx="4.4" ry="7"/><path d="M8.6 12.6v1.8M18.2 12.6v1.8" stroke-width="3"/>'],
        tap: ['<path d="M9.2 12.5V5.2a1.6 1.6 0 0 1 3.2 0v5.3a1.6 1.6 0 0 1 3.2 0v.8a1.6 1.6 0 0 1 3.2 0v3.2c0 3.9-2.2 6.3-5.6 6.3c-2.6 0-4.2-1.2-5.6-3.5l-2.3-3.9a1.5 1.5 0 0 1 2.6-1.5Z"/>', '<path d="M12.4 10.5v1.6M15.6 11.3v1.3"/>'],
        sparkle: ['<path d="M11 4.5l1.9 5.1l5.1 1.9l-5.1 1.9L11 18.5l-1.9-5.1L4 11.5l5.1-1.9Z"/>', '<path d="M18.5 3v4M16.5 5h4M19 17v3M17.5 18.5h3"/>'],
        home: ['<path d="M4.5 11L12 4.2L19.5 11v8.5h-5v-5.3h-5v5.3h-5Z"/>', ''],
        again: ['', '<path d="M4.5 10.5a7.8 7.8 0 0 1 13.6-3.6L20 8.8M20 4.5v4.3h-4.3M19.5 13.5a7.8 7.8 0 0 1-13.6 3.6L4 15.2M4 19.5v-4.3h4.3"/>'],
        eye: ['<circle cx="12" cy="12" r="3.2"/>', '<path d="M2.5 12c2-4 5.5-6.3 9.5-6.3s7.5 2.3 9.5 6.3c-2 4-5.5 6.3-9.5 6.3S4.5 16 2.5 12Z"/>'],
    };
    for (const [name, [shape, lines]] of Object.entries(TINTED)) {
        ICONS[name] = `<g stroke-width="1.7"><g fill="currentColor" fill-opacity=".2">${shape}</g>${lines}</g>`;
    }

    const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">
        <defs>
            <linearGradient id="lace-light" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" style="stop-opacity:var(--shine)"/><stop offset=".38" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#3a0c5a" style="stop-opacity:var(--shade)"/></linearGradient>
            <radialGradient id="robo-ball" cx=".5" cy=".42" r=".62"><stop offset="0" stop-color="#6fb8ff"/><stop offset=".55" stop-color="#3a8bff"/><stop offset="1" stop-color="#1f5fd8"/></radialGradient>
            <linearGradient id="robo-gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
            <pattern id="lace-flowers" width="19" height="19" patternUnits="userSpaceOnUse" patternTransform="rotate(14)">
                <g fill="#fff" style="fill-opacity:var(--lace)">${[0, 72, 144, 216, 288].map(a => `<circle cx="${(6.5 + Math.sin(a / 57.3) * 3).toFixed(2)}" cy="${(6.5 - Math.cos(a / 57.3) * 3).toFixed(2)}" r="1.95"/>`).join('')}</g><circle cx="6.5" cy="6.5" r="1.1" fill="#ffb8d4"/>
                <path d="M15.5 0v19M0 16h19" stroke="#fff" stroke-width=".7" stroke-dasharray="1.3 1.5" style="stroke-opacity:var(--lace)"/><circle cx="15.5" cy="16" r="1.3" fill="#fff" style="fill-opacity:var(--lace)"/>
            </pattern>
        </defs>
        ${Object.keys(ICONS).map(name => `<symbol id="icon-${name}" viewBox="0 0 24 24">${ICONS[name]}</symbol>`).join('')}
    </svg>`;

    let hasDefs = false;

    /* Never hidden with display: none. In some browsers the pattern would vanish with it. */
    function needDefs() {
        if (hasDefs) return;
        hasDefs = true;
        document.body.insertAdjacentHTML('afterbegin', DEFS);
    }

    /** An icon, for markup made in a script. A template writes the same line itself. */
    function icon(name) {
        needDefs();
        return `<svg class="icon" aria-hidden="true"><use href="#icon-${name}"/></svg>`;
    }

    /**
     * Run `draw` once the letters' font is here (and the names', which are measured). After three
     * seconds it runs anyway, with the font the phone has, and once more if Fredoka still comes.
     */
    function whenDrawable(draw) {
        const font = document.fonts ? Promise.all([700, 600].map(weight => document.fonts.load(`${weight} 100px ${FONT}`))) : Promise.resolve();
        let late = false;
        const first = new Promise(done => {
            const timer = setTimeout(() => { late = true; done(); }, 3000);
            font.catch(() => {}).then(() => { clearTimeout(timer); done(); });
        });
        font.then(() => { if (late) draw(); }, () => {});
        return first.then(draw);
    }

    // --- Small helpers ---

    const rand = (from, to) => from + Math.random() * (to - from);
    const pick = list => list[Math.floor(Math.random() * list.length)];
    const clamp = (value, from, to) => Math.max(from, Math.min(to, value));
    const esc = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

    /** A typed name as the game keeps it (accounts/names.py): letters and digits, the first one a capital. */
    function tidyName(text) {
        const letters = text.replace(/[^a-zA-Z0-9]/g, '');
        return letters.charAt(0).toUpperCase() + letters.slice(1).toLowerCase();
    }

    /** True for someone who asked their phone for less motion: then things just stand there. */
    const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

    /** The first element of some HTML. */
    function make(html) {
        const box = document.createElement('template');
        box.innerHTML = html.trim();
        return box.content.firstElementChild;
    }

    /** Copy some text. The old way also works where the new one isn't allowed. Says if it worked. */
    async function copyText(text) {
        if (navigator.clipboard && window.isSecureContext) {
            try {
                await navigator.clipboard.writeText(text);
                return true;
            } catch (error) {
                // Not allowed here: the old way below.
            }
        }
        const box = make('<textarea style="position:fixed;top:0;opacity:0;font-size:16px"></textarea>');
        box.value = text;
        document.body.appendChild(box);
        box.select();
        let copied = false;
        try {
            copied = document.execCommand('copy');
        } catch (error) {
            // Nothing more to try.
        }
        box.remove();
        return copied;
    }

    /**
     * What opens over a page, one at a time: a list, a menu, a question. Each is an element with
     * `hidden`. The phone's own Back closes it instead of leaving the page. `onChange(el)` hears
     * what is open now, or null.
     */
    function overlays(onChange = () => {}) {
        let now = null;
        let byTap = false;    // opened by a tap: only then the browser lets Back close it
        let opener = null;    // what had the focus before
        let ownBacks = 0;

        function open(el, tapped = true) {
            if (now === el) return;
            const pushed = byTap;  // one was open already, so Back has its step
            if (now) now.hidden = true;
            now = el;
            el.hidden = false;
            byTap = tapped || pushed;
            if (tapped && !pushed) {
                opener = document.activeElement;
                history.pushState({ over: true }, '');
            }
            onChange(el);
        }

        function close() {
            if (!now) return;
            now.hidden = true;
            now = null;
            const tapped = byTap;
            byTap = false;
            if (tapped && history.state && history.state.over) {
                ownBacks++;
                history.back();
            }
            onChange(null);
            if (tapped && opener) opener.focus({ preventScroll: true });
            opener = null;
        }

        window.addEventListener('popstate', () => {
            if (ownBacks) ownBacks--;
            else close();
        });

        return { open, close, get now() { return now; }, get byTap() { return byTap; } };
    }

    /**
     * What makes a page feel alive while nothing happens: one small thing at a time, a blink or one
     * of `extra`, from a single timer. Between two of them nothing runs at all. The page plays it
     * while it can be seen and stops it when it can't.
     */
    function life(root, extra = [], every = [350, 1000]) {
        let timer = 0;
        const blink = () => {
            const awake = [...root.querySelectorAll('.animal')].filter(a => a.querySelector('.open') && !a.closest('.is-away, [hidden], [data-status="offline"]'));
            const one = pick(awake);
            if (!one) return;
            one.classList.add('is-blink');
            setTimeout(() => one.classList.remove('is-blink'), 130);
        };
        const beat = () => {
            timer = setTimeout(beat, rand(...every));
            (extra.length && Math.random() < 0.35 ? pick(extra) : blink)();
        };
        return {
            play() { if (!timer && !still()) timer = setTimeout(beat, 900); },
            stop() { clearTimeout(timer); timer = 0; },
        };
    }

    /** Squash something like a soft toy. */
    function squish(el, amount = 1) {
        if (!el || still()) return;
        const a = 0.16 * amount;
        el.animate([
            { transform: 'scale(1,1)' },
            { transform: `scale(${1 + a},${1 - a})`, offset: 0.22 },
            { transform: `scale(${1 - a * 0.62},${1 + a * 0.62})`, offset: 0.46 },
            { transform: `scale(${1 + a * 0.3},${1 - a * 0.3})`, offset: 0.7 },
            { transform: 'scale(1,1)' },
        ], { duration: 520, easing: 'ease-out' });
    }

    // --- Sounds, made in code ---
    // They only play within a few seconds of a touch, so a phone lying on the table stays quiet,
    // and the phone's sound hardware sleeps again afterwards. In a game they stay (`stays`).

    const SOUND_AFTER_TOUCH = 3600;
    const NOTES = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760];

    const sound = {
        ctx: null,
        until: 0,
        rest: 0,
        stays: false,    // true in a game: your turn and the last seconds are heard any time

        /** Call it in a tap: from now on, for a few seconds, sounds are heard. */
        wake() {
            this.until = performance.now() + SOUND_AFTER_TOUCH;
            try {
                this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)();
                if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
            } catch (error) {
                this.ctx = null;
            }
            clearTimeout(this.rest);
            if (!this.stays) this.rest = setTimeout(() => { if (this.ctx) this.ctx.suspend(); }, SOUND_AFTER_TOUCH + 1500);
        },

        off() {
            return !this.ctx || this.ctx.state !== 'running' || (!this.stays && performance.now() > this.until);
        },

        /**
         * Play `tune` (a function of tones) as soon as the phone's sound is awake. Waking can take
         * a moment; if it takes longer than that, the tune is no longer worth playing.
         */
        soon(tune) {
            this.wake();
            const asked = performance.now();
            const awake = this.ctx && this.ctx.state !== 'running' ? this.ctx.resume() : Promise.resolve();
            awake.then(() => { if (performance.now() - asked < 500) tune(); }, () => {});
        },

        /** One note. Options: `to` (slide to), `d` (seconds), `v` (loudness), `a` (attack), `at` (start later), `type`. */
        tone(frequency, { to, d = 0.22, v = 0.12, a = 0.008, at = 0, type = 'sine' } = {}) {
            if (this.off()) return;
            const t = this.ctx.currentTime + at;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(frequency, t);
            if (to) osc.frequency.exponentialRampToValueAtTime(to, t + d);
            gain.gain.setValueAtTime(0.0001, t);
            gain.gain.exponentialRampToValueAtTime(v, t + a);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + d);
            osc.connect(gain).connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + d + 0.02);
        },

        /** A soft breath: someone falls asleep. */
        breath() {
            if (this.off()) return;
            const d = 0.5;
            const t = this.ctx.currentTime;
            const noise = this.ctx.createBuffer(1, this.ctx.sampleRate * d, this.ctx.sampleRate);
            const data = noise.getChannelData(0);
            for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
            const source = this.ctx.createBufferSource();
            const filter = this.ctx.createBiquadFilter();
            const gain = this.ctx.createGain();
            source.buffer = noise;
            filter.type = 'bandpass';
            filter.Q.value = 0.8;
            filter.frequency.setValueAtTime(1400, t);
            filter.frequency.exponentialRampToValueAtTime(300, t + d);
            gain.gain.setValueAtTime(0.0001, t);
            gain.gain.exponentialRampToValueAtTime(0.08, t + d * 0.3);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + d);
            source.connect(filter).connect(gain).connect(this.ctx.destination);
            source.start(t);
        },

        pop(n = 0) {
            this.tone(340 + n * 46, { to: 720 + n * 60, d: 0.11, v: 0.13 });
        },

        chime(n = 0) {
            const note = NOTES[n % NOTES.length];
            this.tone(note, { d: 0.7, v: 0.08 });
            this.tone(note * 2, { d: 0.45, v: 0.03 });
        },
    };

    window.WordHuntLetters = {
        lookOf, badgeOf, letter, person, mouth, codeLetter, robo, lock, turnEyes, turnRobo, whenDrawable,
        needDefs, icon, overlays, life, squish, sound, still, rand, pick, clamp, esc, make, copyText, tidyName,
    };
})();
