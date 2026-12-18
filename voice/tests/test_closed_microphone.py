"""
Tests for the microphone in voice.js: what a player closed stays closed.
- muted in the room, it is still muted on the game's page, which joins voice by itself
- open in the room, it is open there too

They run the page's own script in Node with a small stand-in for the browser, and are skipped on a machine without Node.
"""

import json
import shutil
import subprocess
from unittest import skipUnless

from django.conf import settings
from django.test import SimpleTestCase

VOICE = settings.BASE_DIR / 'voice' / 'static' / 'voice' / 'voice.js'
BROWSER = """
const kept = new Map([['voice:KQZ', process.argv[2]]]), sent = [], track = { enabled: true, stop() {} };
const element = () => ({ dataset: {}, classList: { toggle() {} }, addEventListener() {}, appendChild() {}, setAttribute() {}, insertAdjacentHTML() {}, remove() {} });
const here = {
    VOICE_ROOM: 'KQZ', VOICE_ME: 'Asha', CustomEvent: class {}, dispatchEvent() {}, WordHuntLetters: { icon: () => '' },
    document: { createElement: element, getElementById: element, querySelectorAll: () => [] },
    sessionStorage: { getItem: key => kept.get(key) || null, setItem: (key, value) => kept.set(key, value), removeItem: key => kept.delete(key) },
    navigator: { mediaDevices: { getUserMedia: async () => ({ getAudioTracks: () => [track], getTracks: () => [track] }) } },
    location: { protocol: 'https:', host: 'game.test' },
    fetch: async () => ({ json: async () => ({ iceServers: [] }) }),
    WebSocket: class { constructor() { this.readyState = 1; setTimeout(() => this.onopen()); } send(text) { sent.push(JSON.parse(text)); } },
};
globalThis.window = globalThis;
for (const name of Object.keys(here)) Object.defineProperty(globalThis, name, { value: here[name], configurable: true, writable: true });
here.WebSocket.OPEN = 1;
require(process.argv[1]);
setTimeout(() => { console.log(JSON.stringify({ open: track.enabled, told: sent, kept: kept.get('voice:KQZ') })); process.exit(0); }, 60);
"""


def next_page(kept):
    """The next page of the room, for someone whose last page kept this."""
    result = subprocess.run(['node', '-e', BROWSER, str(VOICE), kept], capture_output=True, text=True, timeout=30, check=True)
    return json.loads(result.stdout)


@skipUnless(shutil.which('node'), 'needs Node to run the script')
class ClosedMicrophoneTests(SimpleTestCase):
    def test_a_closed_microphone_stays_closed_on_the_next_page(self):
        page = next_page('muted')
        self.assertFalse(page['open'])
        self.assertEqual(page['told'], [{'type': 'mute', 'muted': True}])  # and the others see it
        self.assertEqual(page['kept'], 'muted')  # for the page after that

    def test_an_open_one_stays_open(self):
        self.assertEqual(next_page('on'), {'open': True, 'told': [], 'kept': 'on'})
