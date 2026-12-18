"""
Tests for the room's page (templates/game/lobby.html), where everyone is a lace letter:
- it has the pile, the code, Start, the pinned message, the text field and the voice slot
- Start can't be pressed until the server has said who is here
- a random match has no chat, no voice and no list of messages: strangers
- the invite sheet lists friends with their status, and isn't there without friends
- the code in the page is safe to read out, letter by letter
- only the home page asks to install the app; its box would cover Start anywhere else
- the new look stays light: nothing in its styles that a cheap phone can't carry (the game too)
"""

import re

from django.conf import settings
from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from django.urls import reverse

from game.game_manager import ROOMS, GameRoom
from social import rules


class RoomPageTests(TestCase):
    def setUp(self):
        ROOMS.clear()
        self.alice = User.objects.create_user(username='Alice', password='1111')
        self.client.force_login(self.alice)
        ROOMS['KQZ'] = GameRoom('KQZ', creator='Alice')

    def tearDown(self):
        ROOMS.clear()

    def room(self, code='KQZ'):
        return self.client.get(reverse('lobby', args=[code]))

    def test_the_room_has_everything_the_script_needs(self):
        response = self.room()
        for part in ('id="room"', 'class="pile"', 'class="room-jelly"', 'id="btn-start"', 'id="btn-code"', 'id="btn-leave"',
                     'id="btn-invite"', 'id="pinned"', 'id="said"', 'id="chat-form"', 'id="chat-input"', 'id="voice-slot"',
                     'id="messages"', 'id="message-list"', 'id="ask"'):
            self.assertContains(response, part, count=1)
        self.assertNotContains(response, 'room--bare')

    def test_the_letters_are_loaded_before_what_uses_them(self):
        html = self.room().content.decode()
        order = [html.index(f'{name}.') for name in ('js/letters', 'js/pile', 'js/lobby', 'voice/voice')]
        self.assertEqual(order, sorted(order))

    def test_start_waits_for_the_server_to_say_who_is_here(self):
        self.assertContains(self.room(), 'id="btn-start" aria-disabled="true"')

    def test_the_code_is_read_out_letter_by_letter(self):
        self.assertContains(self.room(), 'aria-label="Room code K Q Z . Copy it"')

    def test_a_random_match_has_no_chat_and_no_voice(self):
        ROOMS['KQZ'].matchmade = True
        ROOMS['KQZ'].expected = {'Alice', 'Bob'}
        response = self.room()
        for part in ('id="chat-form"', 'id="voice-slot"', 'id="messages"', 'voice/voice.'):
            self.assertNotContains(response, part)
        self.assertContains(response, 'room--bare')
        self.assertContains(response, 'const AUTO_START = true')

    def test_friends_can_be_invited_from_a_sheet(self):
        self.assertNotContains(self.room(), 'id="invite-sheet"')  # nobody to show yet
        rules._make_friends(self.alice, User.objects.create_user(username='Bob', password='2222'))
        response = self.room()
        self.assertContains(response, 'id="invite-sheet"')
        self.assertContains(response, 'data-friend="Bob" data-status="offline"')  # shown once he is online (style.css)
        self.assertContains(response, 'data-invite="Bob"')

    def test_only_the_home_page_asks_to_install_the_app(self):
        self.assertContains(self.client.get(reverse('landing')), 'id="pwa-install-prompt"')
        for response in (self.room(), self.client.get(reverse('random_match')), self.client.get(reverse('privacy'))):
            self.assertNotContains(response, 'id="pwa-install-prompt"')
            self.assertContains(response, 'beforeinstallprompt')  # and the browser's own banner stays away


class NewLookStaysLightTests(SimpleTestCase):
    """The rules from design/squishy-letters that keep the home page, the room, the game and its
    winner smooth on a cheap phone."""

    def setUp(self):
        css = (settings.BASE_DIR / 'game/static/game/css/style.css').read_text(encoding='utf-8')
        start = css.index('   THE HOME PAGE\n')
        self.css = re.sub(r'/\*.*?\*/', '', css[css.index('*/', start):css.index('   RESPONSIVE ADJUSTMENTS\n')], flags=re.S)

    def test_no_blur_and_no_filters(self):
        self.assertNotIn('filter:', self.css)

    def test_only_someone_who_talks_moves_without_end(self):
        moving = re.findall(r'animation: ([\w-]+)[^;]*infinite', self.css)
        self.assertEqual(set(moving), {'pile-bob', 'pile-chat'})  # in the room and in the game

    def test_only_transform_and_opacity_are_animated(self):
        frames = ''.join(re.findall(r'@keyframes [\w-]+ \{(.*?)\n\}', self.css, flags=re.S))
        self.assertEqual(set(re.findall(r'([\w-]+):', frames)), {'transform', 'opacity'})
