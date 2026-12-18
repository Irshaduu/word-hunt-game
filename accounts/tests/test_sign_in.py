"""
Tests for signing in with Google (the credential check itself is in test_google.py and mocked here):
- a returning Google player is signed in
- someone new chooses a name and gets an account with no PIN
- of what Google says, only the account's number is kept: no email, no name, no picture
- a chosen name follows the same rules as a PIN sign-up, and one is suggested from Google, once
- a PIN player links Google from their profile; a guest who links Google keeps their account
- a bad credential gets an error, not a sign-in
- the Google button shows only once GOOGLE_CLIENT_ID is set, with no white corners, and on a profile with a padlock beside it
"""

import re
from unittest import mock

from django.conf import settings
from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from django.urls import reverse

from accounts import google
from game.models import PlayerProfile


def google_account(sub='g-1', given_name='Asha'):
    return {'sub': sub, 'given_name': given_name, 'name': f'{given_name} Menon', 'email': f'{given_name}@example.com',
            'picture': 'https://lh3.googleusercontent.com/a/photo=s96-c'}


@override_settings(GOOGLE_CLIENT_ID='test-client')
class GoogleSignInTests(TestCase):
    def sign_in(self, account):
        with mock.patch('accounts.google.verify', return_value=account):
            return self.client.post(reverse('google_sign_in'), {'credential': 'signed-by-google'})

    def signed_in_as(self):
        return User.objects.filter(id=self.client.session.get('_auth_user_id')).first()

    def test_a_returning_google_player_is_signed_in(self):
        asha = User.objects.create_user(username='Asha')
        PlayerProfile.objects.filter(user=asha).update(google_sub='g-1')
        response = self.sign_in(google_account())
        self.assertEqual(response.json(), {'next': reverse('landing')})
        self.assertEqual(self.signed_in_as(), asha)

    def test_someone_new_chooses_a_name_and_gets_an_account_with_no_pin(self):
        response = self.sign_in(google_account(sub='g-2', given_name='Ben'))
        self.assertEqual(response.json(), {'next': reverse('choose_name')})
        self.assertIsNone(self.signed_in_as())

        page = self.client.get(reverse('choose_name'))
        self.assertContains(page, 'value="Ben"')  # suggested from their Google name

        response = self.client.post(reverse('choose_name'), {'username': 'ben'})
        self.assertRedirects(response, reverse('landing'))
        ben = User.objects.get(username='Ben')
        self.assertEqual(self.signed_in_as(), ben)
        self.assertFalse(ben.has_usable_password())
        self.assertEqual(ben.profile.google_sub, 'g-2')

    def test_only_the_account_number_is_kept_of_what_google_says(self):
        self.sign_in(google_account(sub='g-2', given_name='Ben'))
        self.assertContains(self.client.get(reverse('choose_name')), 'value="Ben"')
        # Offered once: someone who stops here leaves no name behind.
        self.assertEqual(self.client.session['google_pending'], {'sub': 'g-2'})
        self.assertContains(self.client.get(reverse('choose_name')), 'value=""')

        self.client.post(reverse('choose_name'), {'username': 'Nick'})
        nick = User.objects.get(username='Nick')
        kept = str([User.objects.filter(id=nick.id).values(), PlayerProfile.objects.filter(user=nick).values(),
                    dict(self.client.session)])
        self.assertIn('g-2', kept)
        for said in ('Ben', 'Menon', 'example.com', 'googleusercontent'):
            self.assertNotIn(said, kept)

    def test_a_chosen_name_follows_the_pin_sign_up_rules(self):
        User.objects.create_user(username='Ben', password='1234')
        self.sign_in(google_account(sub='g-2', given_name='Ben'))
        suggestion = self.client.get(reverse('choose_name')).context['name']
        self.assertTrue(suggestion.startswith('Ben') and suggestion != 'Ben')  # Ben is taken

        for name, problem in [('Ben', 'That name is taken'), ('Robo', 'That name is taken'),
                              ('Abcdefghijk', 'Use 1-10 letters or digits'), ('Ben Ten', 'Use 1-10 letters or digits')]:
            response = self.client.post(reverse('choose_name'), {'username': name})
            self.assertContains(response, problem)
        self.assertEqual(User.objects.count(), 1)

    def test_choosing_a_name_needs_a_google_sign_in_first(self):
        self.assertRedirects(self.client.get(reverse('choose_name')), reverse('landing'))

    def test_a_pin_player_links_google_from_their_profile(self):
        cara = User.objects.create_user(username='Cara', password='1234')
        self.client.force_login(cara)
        response = self.sign_in(google_account(sub='g-3'))
        self.assertEqual(response.json(), {'next': reverse('my_profile')})
        cara.profile.refresh_from_db()
        self.assertEqual(cara.profile.google_sub, 'g-3')

    def test_an_account_linked_to_one_google_account_refuses_another(self):
        cara = User.objects.create_user(username='Cara', password='1234')
        PlayerProfile.objects.filter(user=cara).update(google_sub='g-3')
        self.client.force_login(cara)
        response = self.sign_in(google_account(sub='g-4'))
        self.assertEqual(response.status_code, 400)
        self.assertEqual(PlayerProfile.objects.get(user=cara).google_sub, 'g-3')

    def test_a_guest_who_links_google_keeps_their_name_and_is_a_guest_no_more(self):
        self.client.post(reverse('guest'), {'username': 'Gus'})
        response = self.sign_in(google_account(sub='g-5', given_name='Dev'))
        self.assertEqual(response.json(), {'next': reverse('my_profile')})
        profile = PlayerProfile.objects.get(user__username='Gus')
        self.assertEqual((profile.google_sub, profile.is_guest), ('g-5', False))
        self.assertEqual(self.signed_in_as().username, 'Gus')

        # Signed out, Google is their way back in.
        self.client.get(reverse('logout'))
        self.sign_in(google_account(sub='g-5', given_name='Dev'))
        self.assertEqual(self.signed_in_as().username, 'Gus')

    def test_a_bad_credential_gets_an_error_not_a_sign_in(self):
        with mock.patch('accounts.google.verify', side_effect=google.InvalidCredential('expired')):
            response = self.client.post(reverse('google_sign_in'), {'credential': 'old'})
        self.assertEqual(response.status_code, 400)
        self.assertIn('error', response.json())
        self.assertIsNone(self.signed_in_as())

    def test_sign_in_needs_a_post(self):
        self.assertEqual(self.client.get(reverse('google_sign_in')).status_code, 405)


class GoogleButtonTests(TestCase):
    @override_settings(GOOGLE_CLIENT_ID='test-client')
    def test_the_button_shows_once_a_client_id_is_set(self):
        self.assertContains(self.client.get(reverse('landing')), 'data-client_id="test-client"')

    @override_settings(GOOGLE_CLIENT_ID='')
    def test_without_one_the_page_is_as_before(self):
        self.assertNotContains(self.client.get(reverse('landing')), 'g_id_onload')

    def test_it_has_no_white_corners(self):
        # Google's page inside ours is light. If its place says dark, as our pages do, browsers paint white behind it.
        css = (settings.BASE_DIR / 'game/static/game/css/style.css').read_text(encoding='utf-8')
        place = re.search(r'^\.google-sign-in \.g_id_signin \{(.*?)^\}', css, flags=re.S | re.M).group(1)
        self.assertRegex(place, r'(?m)^ +color-scheme: light;')

    @override_settings(GOOGLE_CLIENT_ID='test-client')
    def test_on_a_profile_a_padlock_stands_beside_it(self):
        self.assertNotContains(self.client.get(reverse('landing')), 'data-lock')  # there it shares its row with Guest
        self.client.post(reverse('guest'), {'username': 'Gus'})
        self.assertContains(self.client.get(reverse('my_profile')), 'data-lock', count=1)
        cara = User.objects.create_user(username='Cara', password='1234')
        self.client.force_login(cara)
        self.assertContains(self.client.get(reverse('my_profile')), 'data-lock', count=1)
        PlayerProfile.objects.filter(user=cara).update(google_sub='g-3')  # linked: no button any more, so no padlock
        self.assertNotContains(self.client.get(reverse('my_profile')), 'data-lock')
