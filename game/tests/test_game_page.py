"""
Tests for the game's page (templates/game/game.html) and its winner, in the lace letters:
- it has everything its scripts look for, for a player and for someone who only watches
- someone who only watches has no buttons to make noise, no Play again and no voice
- the letters are loaded before the scripts that use them
- it draws its own icons: no icon font
- the two noises are the sound files the server keeps, cached for good by their hashed names
- a clock changes in a box of its own, also with ten players (players.js, style.css)
"""

import re

from django.conf import settings
from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from django.urls import reverse

from game.game_manager import ROOMS, GameRoom

JS = settings.BASE_DIR / 'game' / 'static' / 'game' / 'js'
CSS = settings.BASE_DIR / 'game' / 'static' / 'game' / 'css' / 'style.css'

# Only a player has these: someone who only watches can't make noise or play again.
PLAYERS_ONLY = {'noise', 'btn-again', 'again-text'}


def ids_the_scripts_use():
    text = ''.join((JS / name).read_text(encoding='utf-8') for name in ('game.js', 'winner.js'))
    return set(re.findall(r"get\('([\w-]+)'\)", text))


class GamePageTests(TestCase):
    def setUp(self):
        ROOMS.clear()
        for name in ('Alice', 'Bob', 'Carol'):
            User.objects.create_user(username=name, password='1111')
        room = ROOMS['KQZ'] = GameRoom('KQZ', creator='Alice')
        room.add_player('Alice')
        room.add_player('Bob')
        room.start_game()

    def tearDown(self):
        ROOMS.clear()

    def page(self, name, view='game_view'):
        self.client.force_login(User.objects.get(username=name))
        return self.client.get(reverse(view, args=['KQZ']))

    def test_a_player_has_everything_the_scripts_look_for(self):
        html = self.page('Alice').content.decode()
        for name in ids_the_scripts_use():
            self.assertEqual(html.count(f'id="{name}"'), 1, name)

    def test_someone_who_watches_has_the_rest(self):
        response = self.page('Carol', 'spectate_view')
        html = response.content.decode()
        for name in ids_the_scripts_use() - PLAYERS_ONLY:
            self.assertEqual(html.count(f'id="{name}"'), 1, name)
        for name in PLAYERS_ONLY:
            self.assertNotIn(f'id="{name}"', html)
        self.assertContains(response, 'Watching')
        self.assertContains(response, 'const IS_SPECTATOR = true')
        self.assertNotContains(response, 'voice/voice.')

    def test_a_player_has_voice(self):
        self.assertContains(self.page('Alice'), 'voice/voice.')

    def test_the_letters_are_loaded_before_what_uses_them(self):
        html = self.page('Alice').content.decode()
        order = [html.index(f'{name}.') for name in ('js/letters', 'js/players', 'js/winner', 'js/game', 'voice/voice')]
        self.assertEqual(order, sorted(order))

    def test_it_draws_its_own_icons(self):
        self.assertNotContains(self.page('Alice'), 'phosphor-icons')
        self.assertNotContains(self.page('Carol', 'spectate_view'), 'phosphor-icons')

    def test_the_noise_comes_from_the_sound_files(self):
        response = self.page('Alice')
        self.assertContains(response, 'data-airhorn="/static/game/audio/airhorn.')
        self.assertContains(response, 'data-clap="/static/game/audio/clap.')


class ClockTests(SimpleTestCase):
    """Ten times a second only a clock's number changes. The browser looks at nothing else only if
    the number sits in a box of fixed size that is not itself a grid or flex item."""

    def test_the_number_has_a_box_of_its_own(self):
        players = (JS / 'players.js').read_text(encoding='utf-8')
        self.assertIn('<span class="player__clock"><b class="player__time">', players)
        css = CSS.read_text(encoding='utf-8')
        rule = re.search(r'\n\.player__time \{(.*?)\}', css, flags=re.S).group(1)
        self.assertIn('contain: strict', rule)
        self.assertIn('height:', rule)

    def test_with_ten_players_the_wrapper_stands_in_the_grid(self):
        css = CSS.read_text(encoding='utf-8')
        self.assertIn('grid-area: time', re.search(r'\.players\.is-small \.player__clock \{(.*?)\}', css, flags=re.S).group(1))
        self.assertNotIn('grid-area', re.search(r'\.players\.is-small \.player__time \{(.*?)\}', css, flags=re.S).group(1))
