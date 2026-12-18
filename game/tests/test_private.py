"""
Tests for what a player's browser gets: every template, script, style, picture and sound, with the
comments in them. Most players know whoever made the game only by a nickname, so:
- nothing in it names them or leads to them: no name, no mail, no link to the code
- the only pictures are the game's icons
- nothing is loaded from other websites but Google's, as the privacy page says
- the link to share is the address the player came by, not one written down here
"""

import re

from django.conf import settings
from django.test import SimpleTestCase, TestCase
from django.urls import reverse

LEADS_TO_SOMEONE = ('github', 'gitlab', 'linkedin', 'portfolio', 'irshad', 'mohammed', 'gmail', 'mailto:', 'onrender.com')

# The letters' font and the sign-in button. The last one is only the name of a file format: nothing is loaded from it.
OTHER_WEBSITES = {'fonts.googleapis.com', 'fonts.gstatic.com', 'accounts.google.com', 'www.w3.org'}

PICTURES = {'.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.svg', '.ico'}


def what_a_browser_gets():
    for app in ('accounts', 'game', 'social', 'voice'):
        for folder in ('templates', 'static'):
            yield from (path for path in (settings.BASE_DIR / app / folder).rglob('*') if path.is_file())


class NothingLeadsToWhoMadeItTests(SimpleTestCase):
    def test_every_file_is_looked_at(self):
        names = {path.name for path in what_a_browser_gets()}
        self.assertLessEqual({'base.html', 'privacy.html', 'sw.js', 'manifest.json', 'style.css', 'letters.js', 'me.js',
                              'voice.js', 'icon_1.png', 'clap.mp3'}, names)

    def test_no_name_no_mail_and_no_link_to_the_code(self):
        for path in what_a_browser_gets():
            text = path.read_bytes().lower()
            for word in LEADS_TO_SOMEONE:
                self.assertNotIn(word.encode(), text, f'{word} in {path.relative_to(settings.BASE_DIR)}')

    def test_the_only_pictures_are_the_games_icons(self):
        # No test can read what a picture shows, so each new one needs somebody to look at it and add it here.
        pictures = {path.name for path in what_a_browser_gets() if path.suffix.lower() in PICTURES}
        self.assertEqual(pictures, {'icon-144x144.png', 'icon-512x512.png', 'icon_1.png'})

    def test_pages_load_from_google_and_from_no_other_website(self):
        for path in what_a_browser_gets():
            if path.suffix in ('.html', '.js', '.css', '.json'):
                websites = set(re.findall(r'(?:https?:)?//([\w.-]+\.[a-z]{2,})\b', path.read_text(encoding='utf-8')))
                self.assertLessEqual(websites, OTHER_WEBSITES, path.relative_to(settings.BASE_DIR))


class ShareLinkTests(TestCase):
    def test_the_link_to_share_is_the_address_the_player_came_by(self):
        page = self.client.get(reverse('landing'), headers={'host': 'a-game.example'})
        self.assertContains(page, '<span class="share-row__link" id="share-link">http://a-game.example</span>')
        page = self.client.get(reverse('landing'), headers={'host': 'a-game.example', 'x-forwarded-proto': 'https'})
        self.assertContains(page, 'id="share-link">https://a-game.example</span>')
