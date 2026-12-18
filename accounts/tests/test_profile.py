"""
Tests for profiles and the privacy page:
- a profile shows the player's numbers and last games, with links to the others in them
- profiles are for signed-in players; your own name opens your own profile
- deleting your account removes it and everything about it, in every table, and only when confirmed
- someone who deleted their account is gone from the others' last games too
- the privacy page is open to everyone, and says what is kept of a Google account
- a guest keeps their account by setting a PIN on their profile; only a guest can
"""

from datetime import timedelta

from django.contrib.auth.models import User
from django.core.cache import cache
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from game.models import Match, MatchPlayer
from social import rules


class ProfileTests(TestCase):
    def setUp(self):
        self.asha = User.objects.create_user(username='Asha', password='1234')
        self.ben = User.objects.create_user(username='Ben', password='1234')
        match = Match.objects.create(room_code='ABC', started_at=timezone.now() - timedelta(minutes=5))
        MatchPlayer.objects.create(match=match, user=self.asha, place=1, words_found=7, seconds_left=42)
        MatchPlayer.objects.create(match=match, user=self.ben, place=2, words_found=5, seconds_left=0)
        self.client.force_login(self.asha)

    def test_your_profile_shows_your_last_games_and_who_was_in_them(self):
        page = self.client.get(reverse('my_profile'))
        self.assertContains(page, '1st of 2<small>7 words · 42 seconds left</small>')
        self.assertContains(page, '<time datetime="')  # pages.js turns it into Today, Yesterday or the date
        self.assertContains(page, f'<a href="{reverse("profile", args=["Ben"])}" class="badge">Ben</a>', html=True)
        self.assertEqual(page.context['games_played'], 1)
        self.assertContains(page, 'Delete my account')

    def test_someone_elses_profile_has_no_account_controls(self):
        page = self.client.get(reverse('profile', args=['Ben']))
        self.assertContains(page, '2nd of 2<small>5 words</small>')
        self.assertNotContains(page, 'Delete my account')
        self.assertNotContains(page, 'Sign out')

    def test_your_own_name_opens_your_own_profile(self):
        self.assertRedirects(self.client.get(reverse('profile', args=['Asha'])), reverse('my_profile'))

    def test_profiles_are_for_signed_in_players(self):
        self.client.logout()
        self.assertEqual(self.client.get(reverse('profile', args=['Ben'])).status_code, 302)
        self.assertEqual(self.client.get(reverse('my_profile')).status_code, 302)

    def test_an_unknown_name_is_not_found(self):
        self.assertEqual(self.client.get(reverse('profile', args=['Nobody'])).status_code, 404)

    def test_deleting_your_account_removes_it_and_its_games(self):
        response = self.client.post(reverse('delete_account'), {'confirm': 'yes'}, follow=True)
        self.assertContains(response, 'everything kept about it are deleted')
        self.assertFalse(User.objects.filter(username='Asha').exists())
        self.assertNotIn('_auth_user_id', self.client.session)

        # Ben's own result stays, and nothing in it says who the other was.
        self.client.force_login(self.ben)
        page = self.client.get(reverse('my_profile'))
        self.assertContains(page, '2nd of 2<small>5 words</small>')
        self.assertContains(page, 'The others have deleted their accounts.')
        self.assertNotContains(page, 'Asha')

    def test_deleting_your_account_leaves_nothing_about_you_in_any_table(self):
        cara, dev, eve, finn = (User.objects.create_user(username=n) for n in ('Cara', 'Dev', 'Eve', 'Finn'))
        rules._make_friends(self.asha, self.ben)
        rules.send_request(self.asha, cara)
        rules.send_request(dev, self.asha)
        rules.block(self.asha, eve)
        rules.block(finn, self.asha)
        # Every table that points at players, also one that is added later.
        tables = [(link.related_model, link.field.name) for link in User._meta.get_fields(include_hidden=True)
                  if link.auto_created and not link.concrete and not link.many_to_many]
        self.assertGreaterEqual(len(tables), 8)
        mine = self.asha.id
        self.client.post(reverse('delete_account'), {'confirm': 'yes'})
        for model, field in tables:
            self.assertFalse(model.objects.filter(**{field: mine}).exists(), f'{model.__name__}.{field}')
        self.assertEqual(User.objects.count(), 5)  # and everyone else is still there

    def test_nothing_is_deleted_without_confirming(self):
        self.client.post(reverse('delete_account'))
        self.assertTrue(User.objects.filter(username='Asha').exists())


class PrivacyTests(TestCase):
    def test_the_privacy_page_is_open_to_everyone(self):
        page = self.client.get(reverse('privacy'))
        self.assertContains(page, 'What is saved')
        self.assertContains(page, 'From Google, only a number')  # Google wants to read this here


class KeepingAGuestAccountTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client.post(reverse('guest'), {'username': 'Gus'})
        self.gus = User.objects.get(username='Gus')

    def test_a_guests_profile_offers_a_pin(self):
        page = self.client.get(reverse('my_profile'))
        self.assertContains(page, 'Keep Gus for good')
        self.assertContains(page, f'action="{reverse("set_pin")}"')
        self.assertContains(page, f'<a href="{reverse("logout")}" class="lace-btn lace-btn--wide" data-guest-signout>')  # it asks first
        self.assertContains(page, 'Delete my account')

    def test_a_pin_makes_the_account_theirs_to_keep(self):
        page = self.client.post(reverse('set_pin'), {'pin': 'ab12'}, follow=True)
        self.assertContains(page, 'This account is yours to keep now.')
        self.assertNotContains(page, 'Keep Gus for good')
        self.assertNotContains(page, 'data-guest-signout>')
        self.gus.refresh_from_db()
        self.assertFalse(self.gus.profile.is_guest)
        self.assertEqual(int(self.client.session['_auth_user_id']), self.gus.id)  # still signed in

        # Signing out no longer deletes it, and the name and PIN sign in again.
        self.client.get(reverse('logout'))
        self.client.post(reverse('login'), {'username': 'gus', 'pin': 'ab12'})
        self.assertEqual(int(self.client.session['_auth_user_id']), self.gus.id)

    def test_a_pin_that_is_not_four_long_is_refused(self):
        for pin in ('', 'ab1', '12345'):
            page = self.client.post(reverse('set_pin'), {'pin': pin}, follow=True)
            self.assertContains(page, 'A PIN needs 4 letters or numbers')
        self.gus.refresh_from_db()
        self.assertTrue(self.gus.profile.is_guest)
        self.assertFalse(self.gus.has_usable_password())

    def test_only_a_guest_sets_a_pin_this_way(self):
        asha = User.objects.create_user(username='Asha', password='1234')
        self.client.force_login(asha)
        self.client.post(reverse('set_pin'), {'pin': '9999'})
        asha.refresh_from_db()
        self.assertTrue(asha.check_password('1234'))
        self.assertNotContains(self.client.get(reverse('my_profile')), reverse('set_pin'))
