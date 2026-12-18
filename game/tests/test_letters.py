"""
Tests for who looks like what (static/game/js/letters.js):
- a name keeps the animal it has had since the first version
- the friends whose animal was chosen for them keep it
- only Robo is Robo

They run the page's own script in Node, and are skipped on a machine without Node.
"""

import json
import shutil
import subprocess
from unittest import skipUnless

from django.conf import settings
from django.test import SimpleTestCase

LETTERS = settings.BASE_DIR / 'game' / 'static' / 'game' / 'js' / 'letters.js'
RUN = ('globalThis.window = globalThis; require(process.argv[1]);'
       'console.log(JSON.stringify(JSON.parse(process.argv[2]).map(WordHuntLetters.lookOf)))')


def looks(*names):
    """What letters.js says each name looks like."""
    result = subprocess.run(['node', '-e', RUN, str(LETTERS), json.dumps(names)],
                            capture_output=True, text=True, timeout=30, check=True)
    return dict(zip(names, json.loads(result.stdout)))


@skipUnless(shutil.which('node'), 'needs Node to run the script')
class LooksTests(SimpleTestCase):
    def test_a_name_keeps_the_animal_it_always_had(self):
        # What the room showed before the letters, for each of the ten animals.
        before = {
            'Theo': 'cat', 'Asha': 'dog', 'Ravi': 'fox', 'Gus': 'rabbit', 'Noor': 'bear', 'Rosa': 'panda',
            'Hana': 'koala', 'Kai': 'lion', 'Yuki': 'frog', 'Mina': 'monkey', '007': 'dog', 'Valentina': 'frog',
        }
        self.assertEqual({name: look['animal'] for name, look in looks(*before).items()}, before)

    def test_friends_whose_animal_was_chosen_keep_it(self):
        found = looks('Soo', 'Soochan', 'Chanie', 'Mile', 'Kamila', 'Poocha', 'Neko')
        for name in ('Soo', 'Soochan', 'Chanie'):
            self.assertEqual(found[name], {'animal': 'panda', 'colour': 'mint'})
        for name in ('Mile', 'Kamila', 'Poocha', 'Neko'):
            self.assertEqual(found[name], {'animal': 'cat', 'colour': 'pink'})

    def test_only_robo_is_robo(self):
        found = looks('Robo', 'Robocop')
        self.assertEqual(found['Robo']['animal'], 'robo')
        self.assertEqual(found['Robocop']['animal'], 'bear')

    def test_a_colour_comes_from_the_name_too(self):
        # Two friends with the same animal can still have different colours.
        found = looks('Leo', 'Yuki', 'Valentina')
        self.assertEqual({look['animal'] for look in found.values()}, {'frog'})
        self.assertEqual(len({look['colour'] for look in found.values()}), 3)
