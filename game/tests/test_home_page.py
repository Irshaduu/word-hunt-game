"""
Tests for the home page (templates/game/home.html), signed in and not:
- signed in: Create, Join, Random match and Robo, each where the server expects it
- Join sends today's form; what the server says about a room comes back into Join
- signed out: one form at a time, each to its own address, and Guest beside Google
- Menu and Ranks are for everyone; Live, Friends and Profile only for someone signed in
- About shows who plays it: each circle has the letters that home.js draws in it
"""

import re

from django.conf import settings
from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse

from game.game_manager import ROOMS, GameRoom


class SignedInHomeTests(TestCase):
    def setUp(self):
        ROOMS.clear()
        self.client.force_login(User.objects.create_user(username='Asha', password='1234'))

    def tearDown(self):
        ROOMS.clear()

    def home(self):
        return self.client.get(reverse('landing'))

    def join(self, code):
        return self.client.post(reverse('landing'), {'action': 'join', 'room_code': code}, follow=True)

    def test_the_four_things_to_do(self):
        response = self.home()
        self.assertContains(response, 'name="action" value="create"')
        self.assertContains(response, 'id="btn-join"')
        self.assertContains(response, f'href="{reverse("random_match")}"')
        self.assertContains(response, f'href="{reverse("practice_room")}"')

    def test_create_opens_a_room(self):
        response = self.client.post(reverse('landing'), {'action': 'create'}, follow=True)
        self.assertTemplateUsed(response, 'game/lobby.html')

    def test_join_is_a_form_for_three_letters(self):
        response = self.home()
        self.assertContains(response, '<input type="hidden" name="action" value="join">')
        self.assertContains(response, 'name="room_code" maxlength="3"')
        self.assertNotContains(response, 'data-answer')  # closed, until the server has something to say
        self.assertContains(response, 'Your friend sees it at the top of their room.')

    def test_joining_goes_to_the_room_in_small_letters_too(self):
        ROOMS['KQZ'] = GameRoom('KQZ', creator='Kai')
        response = self.join('kqz')
        self.assertTemplateUsed(response, 'game/lobby.html')
        self.assertEqual(response.context['room_code'], 'KQZ')

    def test_what_the_server_says_about_a_room_comes_back_into_join(self):
        full = ROOMS['FUL'] = GameRoom('FUL', creator='P0')
        for n in range(10):
            full.add_player(f'P{n}')
        busy = ROOMS['BSY'] = GameRoom('BSY', creator='Kai')
        busy.add_player('Kai')
        busy.add_player('Mina')
        busy.start_game()
        for code, words in (('XXX', 'Room &quot;XXX&quot; not found'), ('FUL', 'Room is full'), ('BSY', 'Game already in progress')):
            response = self.join(code)
            self.assertTemplateUsed(response, 'game/landing_auth.html')
            self.assertContains(response, 'data-answer')
            self.assertContains(response, f'role="status">{words}')
            self.assertNotContains(self.home(), 'data-answer')  # said once

    def test_the_round_buttons_open_what_is_there(self):
        response = self.home()
        for sheet in ('menu', 'ranks', 'live', 'profile', 'about', 'share'):
            self.assertContains(response, f'data-opens="{sheet}"', count=1)
            self.assertContains(response, f'id="{sheet}"', count=1)
        self.assertContains(response, 'data-friend-requests')


class SignedOutHomeTests(TestCase):
    def home(self, **query):
        return self.client.get(reverse('landing'), query)

    def shown(self, response):
        """The names of the forms that aren't hidden."""
        html = response.content.decode()
        return [name for name in ('register', 'login', 'guest') if f'id="form-{name}">' in html]

    def test_one_form_at_a_time_each_to_its_own_address(self):
        response = self.home()
        self.assertEqual(self.shown(response), ['register'])
        for name in ('register', 'login', 'guest'):
            self.assertContains(response, f'action="{reverse(name)}" id="form-{name}"')
            self.assertContains(response, f'data-form="{name}"')

    def test_a_wrong_pin_comes_back_to_login_with_the_reason(self):
        response = self.client.post(reverse('login'), {'username': 'Nobody', 'pin': '0000'}, follow=True)
        self.assertEqual(self.shown(response), ['login'])
        self.assertContains(response, 'role="alert">Invalid username or PIN')

    def test_someone_invited_is_told_where_they_go(self):
        self.assertContains(self.home(next='/join/ABC/'), 'straight to room ABC')

    def test_only_menu_and_ranks_without_an_account(self):
        response = self.home()
        self.assertContains(response, 'data-opens="menu"')
        self.assertContains(response, 'data-opens="ranks"')
        for part in ('data-opens="live"', 'data-opens="profile"', 'id="join"', 'id="pwa-install-prompt"'):
            self.assertNotContains(response, part)

    def test_every_circle_in_about_has_its_letters(self):
        script = (settings.BASE_DIR / 'game/static/game/js/home.js').read_text(encoding='utf-8')
        drawn = re.findall(r'^        (\w+): \[\[', script[script.index('const CIRCLES'):], flags=re.M)
        shown = re.findall(r'data-circle="(\w+)"', self.home().content.decode())
        self.assertEqual(shown, ['family', 'friends', 'office', 'online'])
        self.assertEqual(drawn, shown)
