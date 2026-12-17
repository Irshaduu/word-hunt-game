/* The letters of the Word Hunt logo, as living things: lace body, a face where the letter is solid, and the ears of its friend's animal. */
const CANDY = [['#a3124f', '#ff4f97', '#ff9cc4', '#ffd0e3'], ['#a94a0c', '#ff9a45', '#ffc695', '#ffe9d4'], ['#5419a8', '#9d58ff', '#c8a2ff', '#e9daff'], ['#0f4ba3', '#3f94ff', '#93c6ff', '#d4e9ff'], ['#0b7258', '#2fd6a0', '#8cebcb', '#d2f9ec'], ['#a06a05', '#ffc62e', '#ffe07f', '#fff4cc']];
/* x, y and size of the face; a 1 at the end means the letter's own hole is the mouth */
const FACE = { A: [60, 52, .84], B: [57, 60, .96], C: [38, 56, .72], D: [58, 38, .82, 1], E: [55, 60, .94], F: [58, 46, .96], G: [56, 62, .92], H: [60, 60, 1], I: [60, 54, .72], J: [70, 46, .7], K: [55, 60, .94], L: [42, 48, .74], M: [60, 60, .96], N: [60, 60, 1], O: [60, 35, .84, 1], P: [60, 48, .94], Q: [58, 35, .84, 1], R: [58, 52, .94], S: [60, 60, .96], T: [60, 40, 1], U: [60, 70, .84], V: [60, 66, .9], W: [60, 62, .94], X: [60, 60, .94], Y: [60, 54, .9], Z: [60, 60, .9], 0: [60, 36, .7, 1] };
/* Where the two ears grow: left x, left y, right x, right y */
const TOP = { A: [41, 26, 79, 26], B: [36, 14, 74, 15], C: [44, 16, 82, 18], D: [36, 14, 76, 18], E: [38, 13, 80, 13], F: [38, 13, 80, 13], G: [44, 16, 82, 18], H: [33, 13, 87, 13], I: [48, 12, 72, 12], J: [57, 13, 83, 13], K: [36, 13, 85, 15], L: [31, 12, 57, 12], M: [30, 16, 90, 16], N: [33, 13, 87, 13], O: [39, 17, 81, 17], P: [38, 13, 77, 15], Q: [39, 17, 81, 17], R: [37, 13, 77, 15], S: [42, 16, 80, 17], T: [35, 13, 85, 13], U: [33, 13, 87, 13], V: [29, 16, 91, 16], W: [24, 21, 96, 21], X: [33, 15, 87, 15], Y: [29, 15, 91, 15], Z: [39, 13, 82, 13] };

/* One ear, growing up from 0,0 and leaning left; the right one is its mirror. */
const EAR = {
  cat: '<path d="M-14 8C-18-8-15-23-10-25C-4-26 8-13 13 5Z" fill="#c9a883"/><path d="M-9 3C-11-7-10-15-8-16.5C-4-17 3-9 7 2Z" fill="#f6b3ad"/>',
  bear: '<circle cx="-4" cy="-11" r="14.5" fill="#a0683f"/><circle cx="-3.5" cy="-11.5" r="8" fill="#dba876"/>',
  panda: '<circle cx="-4" cy="-11" r="14.5" fill="#45404f"/><path d="M-13-16a11 11 0 0 1 9-6.5" fill="none" stroke="#847d92" stroke-width="3.2" stroke-linecap="round"/>',
  rabbit: '<path d="M-9 8C-19-12-18-39-9-41C1-42 8-16 9 7Z" fill="#f6ebee"/><path d="M-5.5 4C-12-12-11.5-31-7.5-32.5C-2-33 3-13 4 4Z" fill="#ffbccb"/>',
  fox: '<path d="M-16 9C-21-10-17-27-11-29C-5-30 10-14 15 5Z" fill="#f48d3c"/><path d="M-18-10C-18-20-15-28-11-29C-7-29-1-23 4-16C-4-17-12-15-18-10Z" fill="#4b2d35"/><path d="M-9 5C-11-3-10-9-8-10C-4-10 3-5 7 2Z" fill="#ffd7bd"/>',
  dog: '<path d="M9 1C-1-13-17-12-23 1C-28 13-27 34-18.5 36C-10 37-9 22-3.5 11Z" fill="#b56f3c"/><path d="M0-5C-9-9-17-4-19.5 6C-21 13-20 22-18 27C-18.5 14-12 2 0-5Z" fill="#d79a62"/>',
  lion: '<g fill="#d9762f"><circle cx="-14" cy="3" r="10.5"/><circle cx="8" cy="-7" r="11.5"/><circle cx="-5" cy="-9" r="13"/></g><circle cx="-5" cy="-12" r="10.5" fill="#f2b955"/><circle cx="-4.5" cy="-11" r="5.5" fill="#b8612c"/>',
  koala: '<g fill="#949dac"><circle cx="-5" cy="-5" r="15"/><circle cx="-15" cy="-12" r="7.5"/><circle cx="-6" cy="-19" r="7.5"/><circle cx="-18" cy="0" r="6.5"/></g><circle cx="-4" cy="-4" r="9" fill="#f4d3da"/>',
  monkey: '<circle cx="-13" cy="-3" r="14.5" fill="#8a5940"/><circle cx="-13.5" cy="-3.5" r="8.5" fill="#f2c6a0"/>',
  frog: '<circle cx="-2" cy="-10" r="15" fill="#78c863"/><path d="M-10-13q8 7.5 16 0" fill="none" stroke="#2f6a2c" stroke-width="3" stroke-linecap="round"/>',
};
const LACE_DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="let-sh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".78"/><stop offset=".38" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#3a0c5a" stop-opacity=".22"/></linearGradient>
  <radialGradient id="robo-ball" cx=".5" cy=".42" r=".62"><stop offset="0" stop-color="#6fb8ff"/><stop offset=".55" stop-color="#3a8bff"/><stop offset="1" stop-color="#1f5fd8"/></radialGradient><linearGradient id="robo-gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <pattern id="let-lace" width="19" height="19" patternUnits="userSpaceOnUse" patternTransform="rotate(14)"><g fill="#fff">${[0, 72, 144, 216, 288].map(a => `<circle cx="${(6.5 + Math.sin(a / 57.3) * 3).toFixed(2)}" cy="${(6.5 - Math.cos(a / 57.3) * 3).toFixed(2)}" r="1.95"/>`).join('')}</g><circle cx="6.5" cy="6.5" r="1.1" fill="#ffb8d4"/><path d="M15.5 0v19M0 16h19" stroke="#fff" stroke-width=".7" stroke-dasharray="1.3 1.5"/><circle cx="15.5" cy="16" r="1.3" fill="#fff"/></pattern></defs></svg>`;
const pen = document.createElement('canvas').getContext('2d');
/* Seven layers of the same letter make the lace. They are placed with x, y and a font size, not with a transform each, and transparency is in the
   colours, not on groups: every transform or opacity inside a drawing is one more piece for the browser to sort, on every frame. */
function strokes(ch, c, o = {}) {
  pen.font = "700 100px Fredoka,'Trebuchet MS',sans-serif"; const q = pen.measureText(ch), L = -q.actualBoundingBoxLeft, R = q.actualBoundingBoxRight, T = -q.actualBoundingBoxAscent, B = q.actualBoundingBoxDescent, k = (o.size || 78) / Math.max(R - L, B - T), x = o.x ?? 60, y = o.y ?? 60, f = (o.size || 78) / 78;
  const t = (fill, w, dx = 0, dy = 0) => `<text x="${(x + dx * f - k * (L + R) / 2).toFixed(1)}" y="${(y + dy * f - k * (T + B) / 2).toFixed(1)}" fill="${fill}" stroke="${fill}" stroke-width="${(w * f).toFixed(1)}">${esc(ch)}</text>`;
  return `<g class="lace" font-size="${(100 * k).toFixed(1)}" stroke-linejoin="round">` + t(c[0], 26, 0, 6) + t(c[1], 25) + t(c[2], 18, 0, -1) + t(c[3], 12, -1, -2.5) + ({ R: 1, P: 1, B: 1 }[ch] && !o.size ? `<ellipse cx="57" cy="45" rx="12" ry="9" fill="${c[3]}"/>` : '') + t('url(#let-lace)', 13, -1, -2.5) + t('url(#let-sh)', 12, -1, -2.5) + '</g>';
}
function laceFace(ch) {
  const [x, y, s, hole] = FACE[ch] || [60, 60, 1], ink = '#2a1030';
  const open = [-13.5, 13.5].map(c => `<ellipse cx="${c}" cy="-3" rx="5.4" ry="6.5" fill="${ink}"/><circle cx="${c + 1.6}" cy="-5.7" r="2.1" fill="#fff"/><circle cx="${c - 2}" cy="-.6" r="1" fill="#fff" fill-opacity=".8"/>`).join('');
  return `<g transform="translate(${x} ${y}) scale(${s})"><g class="look"><g class="open">${open}</g><g class="shut" fill="none" stroke="${ink}" stroke-width="2.7" stroke-linecap="round"><path d="M-19-3q5.5 5 11 0M8-3q5.5 5 11 0"/></g></g>
    ${hole ? '' : `<path class="smile" d="M-5.5 5.5q2.75 3.8 5.5 0q2.75 3.8 5.5 0" stroke="${ink}" stroke-width="2.7" fill="none" stroke-linecap="round"/>`}<g fill="#ff4f8b" fill-opacity=".5"><ellipse cx="-21" cy="4.5" rx="4.7" ry="2.9"/><ellipse cx="21" cy="4.5" rx="4.7" ry="2.9"/></g></g>`;
}
/* Turn a letter's eyes towards something. They move in steps, as real eyes do, so the letter is drawn again a few times and not every frame. */
function turnEyes(look, dx, dy) {
  const d = Math.hypot(dx, dy) || 1, to = [dx, dy].map(n => Math.round(n / d * 2) * 2).join(' ');
  if (look.dataset.to !== to) { look.dataset.to = to; look.setAttribute('transform', `translate(${to})`); }
}
/* The open mouth is its own small element over the letter, so talking moves it without drawing the letter again. */
function openMouth(ch) {
  const [x, y, s, hole] = FACE[ch.toUpperCase()] || [60, 60, 1], at = n => (n / 1.2).toFixed(1) + '%';
  return hole ? '' : `<i class="mouth" style="left:${at(x)};top:${at(y + 4.5 * s)};width:${at(12 * s)};height:${at(10 * s)}"></i>`;
}
/* The lace of a room's code: white, so nobody takes it for a friend. */
const CODE_LACE = ['#7a5aa8', '#cdb8ee', '#e9ddfb', '#ffffff'];

/* Robo, who plays with you when nobody is around: a ball of blue glass with the letters' own eyes, and an antenna where friends have ears.
   His face sits on the ball. When he looks to a side it slides round and gets narrower, as on a real ball, so it never leaves it. */
const ROBO_BLUE = '#0f4ba3', ROBO_FACE = [[-18, 4], [18, 4], [-32, -9], [32, -9], [0, -13]];      // in degrees on the ball: two eyes, two cheeks, the smile
function roboPose(yaw, pitch) {
  const D = Math.PI / 180;
  return ROBO_FACE.map(([a, b]) => {
    const x = (a + yaw) * D, y = (b + pitch) * D;
    return `translate(${(60 + 40 * Math.sin(x) * Math.cos(y)).toFixed(1)}px,${(62 - 40 * Math.sin(y)).toFixed(1)}px) rotate(${(-Math.atan(Math.sin(x) * Math.tan(y)) / D).toFixed(1)}deg) scale(${Math.cos(x).toFixed(2)},${Math.cos(y).toFixed(2)})`;
  });
}
function robo() {
  const ink = '#1a1030', line = `fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"`, at = roboPose(10, 0);
  const eye = `<g class="open"><ellipse rx="6.6" ry="8" fill="${ink}"/><circle cx="2" cy="-3.2" r="2.6" fill="#fff"/><circle cx="-2.4" cy="2.8" r="1.2" fill="#fff" fill-opacity=".85"/></g><path class="shut" d="M-6.5-1q6.5 6.500 13 0" ${line}/>`.replace('6.500', '6.5');
  const cheek = '<ellipse rx="6" ry="3.7" fill="#ff6fb0" fill-opacity=".75"/>', smile = `<path class="smile" d="M-6 0q3 4.2 6 0q3 4.2 6 0" ${line}/>`;
  return `<svg class="animal robo" viewBox="0 0 120 120" aria-hidden="true"><path d="M60 18V4" stroke="#123a86" stroke-width="6" stroke-linecap="round"/><path d="M60 18V4" stroke="#5aabff" stroke-width="3" stroke-linecap="round"/><circle cx="60" r="8.5" fill="#a06a05"/><circle cx="60" cy="-1" r="7.4" fill="#ffd23f"/><circle cx="57.5" cy="-3.5" r="2.2" fill="#fff" fill-opacity=".9"/>
    <g class="paint"><circle cx="60" cy="65" r="50" fill="#123a86"/><circle cx="60" cy="62" r="48.5" fill="url(#robo-ball)"/><ellipse cx="60" cy="36" rx="30" ry="17" fill="url(#robo-gloss)"/><path d="M24 88a46 46 0 0 0 72 0" fill="none" stroke="#9fd0ff" stroke-width="3" stroke-linecap="round" stroke-opacity=".5"/></g>${[eye, eye, cheek, cheek, smile].map((part, i) => `<g class="on" style="transform:${at[i]}">${part}</g>`).join('')}</svg>`;
}
/* dx and dy say where to look, as for turnEyes; nothing means straight ahead. */
function turnRobo(svg, dx, dy) {
  const d = Math.hypot(dx, dy), yaw = d ? Math.round(dx / d * 3) * 12 : 10, pitch = d ? Math.round(-dy / d * 2) * 6 : 0, key = yaw + ' ' + pitch; if (svg.dataset.to === key) return;
  svg.dataset.to = key; const at = roboPose(yaw, pitch); svg.querySelectorAll('.on').forEach((g, i) => { g.style.transform = at[i]; });
}
const CROWN = '<path d="M-17 11L-20-9L-9 0L0-13L9 0L20-9L17 11Z" fill="#ffd23f" stroke="#a06a05" stroke-width="2.5" stroke-linejoin="round"/>';
/* o: kind (whose ears), crown, plain (no face) */
function laceLetter(ch, c, o = {}) {
  ch = ch.toUpperCase(); const [lx, ly, rx, ry] = TOP[ch] || [36, 14, 84, 14], narrow = rx - lx < 34, k = narrow ? .8 : .92;
  const ears = o.kind ? `<g class="ears"><g class="ear" transform="translate(${lx} ${ly}) scale(${k})">${EAR[o.kind]}</g><g class="ear" transform="translate(${rx} ${ry}) scale(${-k} ${k})">${EAR[o.kind]}</g></g>` : '';
  const floppy = o.kind === 'dog';
  return `<svg class="animal letter" viewBox="0 0 120 120" aria-hidden="true">${floppy ? '' : ears}<g class="paint">${strokes(ch, c)}</g>${o.plain ? '' : laceFace(ch)}${floppy ? ears : ''}${o.crown ? `<g transform="translate(${(lx + rx) / 2} ${Math.min(ly, ry) - 10}) scale(${narrow ? .82 : 1})">${CROWN}</g>` : ''}</svg>`;
}
