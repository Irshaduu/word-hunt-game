/* Joins the parts into one page: node design/squishy-letters/src/build.mjs  ->  design/squishy-letters/index.html */
import { readFileSync, writeFileSync } from 'node:fs';
const here = new URL('./', import.meta.url), get = f => readFileSync(new URL(f, here), 'utf8').replace(/\r\n/g, '\n').trim();
const room = get('room.html'), part = tag => room.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))[1].trim();
const css = [get('colours.css'), get('base.css'), part('style'), get('pages.css'), get('page.css')].join('\n\n');
const js = [get('kit.js'), get('letters.js'), get('said.js'), part('script'), `ROOM.html = ${JSON.stringify(part('template'))}.replace(/\\$\\{(\\w+)\\}/g, (_, name) => icon(name));`, get('demo.js'), get('pages.js'), get('page.js')].join('\n\n');
new Function(js);   // stops here if a script has a mistake
const PHONES = [
  ['home', 'Home', 'The eight letters of your logo, awake. Tap Join Room and type three letters.'],
  ['room', 'Room', 'Names sit on the letters, messages stay above everyone. Tap the code to copy it, or a message to read them all.'],
  ['game', 'Game', 'The same word board. Friends and the chosen word become lace letters.'],
  ['win', 'Winner', 'A jelly podium for the top three, and two buttons to make noise. Your funny ranks stay.'],
];
writeFileSync(new URL('../index.html', here), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Squishy Letters: the look for Word Hunt</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Baloo+2:wght@600;700&family=Boogaloo&family=Bubblegum+Sans&family=Chewy&family=Fredoka:wght@400;500;600;700&family=Nunito:wght@400;600;700;800&family=Righteous&display=swap">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@phosphor-icons/web@2.1.2/src/bold/style.css"><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@phosphor-icons/web@2.1.2/src/duotone/style.css">
<style>
${css}
</style>
</head>
<body>
<header class="a-head"><div class="a-words"><h1>Squishy Letters</h1><p class="a-say">The look for the whole app, as a live model. The big button on each phone leads to the next one.</p></div>
<div class="a-tools"><div class="a-tone" role="group" aria-label="How bright the letters are">${[['', 'Bright'], ['soft', 'Soft'], ['softer', 'Softer']].map(([k, t], i) => `<button type="button" data-tone-pick="${k}" aria-pressed="${!i}">${t}</button>`).join('')}</div><button type="button" class="a-fill" data-fill>Ten friends<span> in the room</span></button></div></header>
<main class="a-strip" tabindex="0" aria-label="Four screens of the app, in order">
${PHONES.map(([id, name, note]) => `<article class="a-phone" id="${id}"><div class="a-case"><div class="a-glass"></div></div><h2>${name}</h2><p>${note}</p></article>`).join('\n')}
</main>
<nav class="a-tabs" aria-label="Screens">${PHONES.map(([, name], i) => `<button type="button" aria-current="${!i}">${name}</button>`).join('')}</nav>
<script>
${js}
</script>
</body>
</html>
`);
console.log(`index.html: ${((css.length + js.length) / 1024).toFixed(0)} KB of styles and script`);
