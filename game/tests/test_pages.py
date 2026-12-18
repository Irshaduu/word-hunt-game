"""
Tests for the pages besides home, the room and the game (templates/game/page.html): choosing a
name, waiting for a random match, profiles, friends, privacy:
- each has what its script looks for, and the letters are loaded before it (static/game/js/pages.js)
- everyone in them is their letter, and a name stands in a badge exactly as it is
- what the server has to say about something just done is shown, and only once
- Robo is offered on the waiting page, but not at once
"""

import re

from django.conf import settings
from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse

SCRIPT = settings.BASE_DIR / 'game' / 'static' / 'game' / 'js' / 'pages.js'

# Which page has which of the ids that the script looks for.
IDS = {
    'choose_name': {'you', 'username'},
    'random_match': {'seats', 'waiting-seconds', 'robo-offer'},
    'my_profile': set(),
    'friends': {'friends', 'add-name'},
    'privacy': set(),
}


class OtherPagesTests(TestCase):
    def setUp(self):
        self.client.force_login(User.objects.create_user(username='Asha', password='1234'))
        session = self.client.session
        session['google_pending'] = {'sub': 'g-1', 'name': 'Amelia', 'picture': ''}  # so that choosing a name opens too
        session.save()

    def page(self, name):
        return self.client.get(reverse(name))

    def test_each_page_has_what_the_script_looks_for(self):
        looked_for = set(re.findall(r"get\('([\w-]+)'\)", SCRIPT.read_text(encoding='utf-8')))
        self.assertEqual(looked_for, set().union(*IDS.values()))
        for name, ids in IDS.items():
            html = self.page(name).content.decode()
            self.assertEqual({i for i in looked_for if f'id="{i}"' in html}, ids, name)

    def test_the_letters_are_loaded_before_what_uses_them(self):
        for name in IDS:
            html = self.page(name).content.decode()
            self.assertLess(html.index('js/letters.'), html.index('js/pages.'), name)

    def test_you_are_your_letter(self):
        for name in ('random_match', 'my_profile', 'friends'):
            self.assertContains(self.page(name), 'data-letter="Asha"')

    def test_a_badge_holds_the_name_and_nothing_else(self):
        # Its colour comes from the text in it, so a space around the name would change the colour.
        self.assertContains(self.page('my_profile'), '<h1 class="badge who__name">Asha</h1>')

    def test_what_the_server_says_is_shown_once(self):
        page = self.client.post(reverse('add_friend'), {'name': 'Nobody'}, follow=True)
        self.assertContains(page, '<p class="home-note is-bad" role="status">No player is called Nobody.</p>')
        self.assertNotContains(self.page('friends'), 'home-note')

    def test_robo_is_offered_but_not_at_once(self):
        page = self.page('random_match')
        self.assertContains(page, 'id="robo-offer" role="status" hidden')
        self.assertContains(page, f'href="{reverse("practice_room")}"')
