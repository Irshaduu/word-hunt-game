"""
Tests for guest accounts and practice games against Robo:
- a practice room seats Robo, so one person can start a game
- Robo never becomes host, never loses its seat to a person, and comes back after Play Again
- a guest picks a free name and is signed in with no PIN; home has Robo's button
- guests are limited per address; they stay, and are deleted only on signing out or after a year
- guests stay off the global leaderboard; nobody can register as Robo
- Robo picks on its turn and finds the word on the hunt (socket code, no real waiting)
- a practice game never touches the leaderboard, and a game ends once
"""

from datetime import timedelta
from unittest import mock

from django.contrib.auth.models import User
from django.core.cache import cache
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from game.consumers import GameConsumer
from game.game_manager import (
    BOT_NAME, ROOMS, GameRoom,
    GAME_OVER, HUNTING, LOBBY, PICKING, ROUND_END, SHOWING,
)


class PracticeRoomTests(TestCase):
    def test_practice_room_seats_robo(self):
        room = GameRoom('PRC', creator='Asha', practice=True)
        self.assertIn(BOT_NAME, room.players)
        self.assertEqual(room.human_count(), 0)

    def test_one_person_can_start_a_practice_game(self):
        room = GameRoom('PRC', creator='Asha', practice=True)
        room.add_player('Asha')
        ok, _ = room.start_game()
        self.assertTrue(ok)
        self.assertEqual(room.state, PICKING)

    def test_a_person_cannot_take_robos_seat(self):
        room = GameRoom('PRC', creator='Asha', practice=True)
        ok, _ = room.add_player(BOT_NAME)
        self.assertFalse(ok)

    def test_host_never_passes_to_robo(self):
        room = GameRoom('PRC', creator='Asha', practice=True)
        room.add_player('Asha')
        room.remove_player('Asha')
        self.assertIsNone(room.creator)
        self.assertEqual(room.human_count(), 0)

    def test_play_again_seats_robo_again(self):
        room = GameRoom('PRC', creator='Asha', practice=True)
        room.add_player('Asha')
        room.start_game()
        room.state = GAME_OVER
        room.reset_to_lobby('Asha')
        self.assertEqual(room.state, LOBBY)
        self.assertIn(BOT_NAME, room.players)
        self.assertEqual(room.creator, 'Asha')

    def test_bot_hunters_skip_the_picker(self):
        room = GameRoom('PRC', creator='Asha', practice=True)
        room.add_player('Asha')
        room.start_game()
        room.current_picker = BOT_NAME
        self.assertEqual(room.bot_hunters(), [])
        room.current_picker = 'Asha'
        self.assertEqual(room.bot_hunters(), [BOT_NAME])

    def test_an_ordinary_room_has_no_bot(self):
        room = GameRoom('ORD', creator='Asha')
        self.assertNotIn(BOT_NAME, room.players)
        self.assertFalse(room.is_bot(BOT_NAME))


class GuestTests(TestCase):
    def setUp(self):
        cache.clear()
        ROOMS.clear()

    def tearDown(self):
        ROOMS.clear()

    def guest(self, name='Gus', **kwargs):
        return self.client.post(reverse('guest'), {'username': name}, **kwargs)

    def test_a_guest_picks_a_name_and_is_in(self):
        response = self.guest('gus', follow=True)
        guest = User.objects.get(profile__is_guest=True)
        self.assertEqual(guest.username, 'Gus')
        self.assertFalse(guest.has_usable_password())
        self.assertEqual(int(self.client.session['_auth_user_id']), guest.id)
        self.assertTemplateUsed(response, 'game/landing_auth.html')

    def test_a_taken_or_bad_name_is_refused_and_the_guest_form_stays(self):
        User.objects.create_user(username='Asha', password='1234')
        for name, problem in (('asha', 'That name is taken'), (BOT_NAME, 'That name is taken'),
                              ('', 'Use 1-10 letters or digits'), ('a b!', 'Use 1-10 letters or digits')):
            response = self.guest(name, follow=True)
            self.assertContains(response, problem)
            self.assertEqual(response.context['auth_form'], 'guest')
        self.assertFalse(User.objects.filter(profile__is_guest=True).exists())
        # The next visit starts on Register again.
        self.assertEqual(self.client.get(reverse('landing')).context['auth_form'], 'register')

    def test_a_guest_invited_by_link_goes_on_to_the_room(self):
        ROOMS['ABC'] = GameRoom('ABC', creator='Asha')
        self.client.get(reverse('landing'), {'next': '/join/ABC/'})
        response = self.guest(follow=True)
        self.assertTemplateUsed(response, 'game/lobby.html')
        self.assertEqual(response.context['room_code'], 'ABC')

    def test_guest_needs_a_post(self):
        response = self.client.get(reverse('guest'))
        self.assertRedirects(response, reverse('landing'))
        self.assertFalse(User.objects.exists())

    def test_guests_are_limited_per_address(self):
        for n in range(10):
            self.guest(f'Gus{n}')
            self.client.logout()
        response = self.guest('Gus10', follow=True)
        self.assertEqual(User.objects.count(), 10)
        self.assertContains(response, 'Too many guests')

    def test_guests_stay_until_their_year_long_sign_in_has_run_out(self):
        self.guest('Gus')
        self.assertEqual(self.client.session.get_expiry_age(), 365 * 24 * 60 * 60)
        gus = User.objects.get(username='Gus')
        User.objects.filter(id=gus.id).update(date_joined=timezone.now() - timedelta(days=300))
        real = User.objects.create_user(username='Asha', password='1234')
        User.objects.filter(id=real.id).update(date_joined=timezone.now() - timedelta(days=900))
        self.client.logout()

        self.guest('Hal')
        self.assertTrue(User.objects.filter(id=gus.id).exists())

        # Past a year nobody can still be signed in to it, so it goes and the name is free.
        User.objects.filter(id=gus.id).update(date_joined=timezone.now() - timedelta(days=366))
        self.client.logout()
        self.guest('Gus')
        self.assertFalse(User.objects.filter(id=gus.id).exists())
        self.assertTrue(User.objects.filter(id=real.id).exists())
        self.assertTrue(User.objects.filter(username='Gus', profile__is_guest=True).exists())

    def test_signing_out_deletes_a_guest_but_not_a_player(self):
        self.guest('Gus')
        self.client.get(reverse('logout'))
        self.assertFalse(User.objects.filter(username='Gus').exists())

        User.objects.create_user(username='Asha', password='1234')
        self.client.login(username='Asha', password='1234')
        self.client.get(reverse('logout'))
        self.assertTrue(User.objects.filter(username='Asha').exists())

    def test_a_signed_in_player_is_not_made_a_guest(self):
        User.objects.create_user(username='Asha', password='1234')
        self.client.login(username='Asha', password='1234')
        self.assertRedirects(self.guest('Gus'), reverse('landing'))
        self.assertFalse(User.objects.filter(profile__is_guest=True).exists())

    def test_a_wrong_pin_comes_back_to_the_login_form(self):
        User.objects.create_user(username='Asha', password='1234')
        response = self.client.post(reverse('login'), {'username': 'Asha', 'pin': '0000'}, follow=True)
        self.assertEqual(response.context['auth_form'], 'login')

    def test_home_has_the_robo_button(self):
        User.objects.create_user(username='Asha', password='1234')
        self.client.login(username='Asha', password='1234')
        response = self.client.get(reverse('landing'))
        self.assertContains(response, f'href="{reverse("practice_room")}" class="lace-btn act act--robo"')
        self.assertContains(response, 'data-robo')  # his face, drawn by letters.js
        self.assertNotContains(response, '🤖')

    def test_practice_needs_sign_in(self):
        response = self.client.get(reverse('practice_room'))
        self.assertEqual(response.status_code, 302)
        self.assertFalse(ROOMS)

    def test_guests_are_not_on_the_leaderboard(self):
        self.guest('Gus')
        User.objects.create_user(username='Asha', password='1234')
        names = [p['username'] for p in self.client.get(reverse('api_leaderboard')).json()['players']]
        self.assertEqual(names, ['Asha'])

    def test_nobody_can_register_as_robo(self):
        self.client.post(reverse('register'), {'username': 'robo', 'pin': '1234'})
        self.assertFalse(User.objects.filter(username=BOT_NAME).exists())


class StubLayer:
    def __init__(self):
        self.sent = []

    async def group_send(self, group, message):
        self.sent.append(message)


def consumer_for(room):
    consumer = GameConsumer()
    consumer.channel_layer = StubLayer()
    consumer.room_code = room.room_code
    consumer.group_name = f'game_{room.room_code}'
    consumer.username = 'Asha'
    return consumer


def no_background(coro):
    """Stand-in for consumers.spawn: don't start follow-on timers in a test."""
    coro.close()


@mock.patch('game.consumers.spawn', no_background)
@mock.patch('game.consumers.asyncio.sleep', mock.AsyncMock())
class RoboPlaysTests(TestCase):
    def setUp(self):
        ROOMS.clear()
        self.room = GameRoom('PRC', creator='Asha', practice=True)
        self.room.add_player('Asha')
        self.room.start_game()
        ROOMS['PRC'] = self.room

    def tearDown(self):
        ROOMS.clear()

    async def test_robo_picks_on_its_turn(self):
        self.room.current_picker = BOT_NAME
        consumer = consumer_for(self.room)
        await consumer._bot_pick(self.room, self.room.pick_start_time)
        self.assertEqual(self.room.state, SHOWING)
        self.assertEqual(consumer.channel_layer.sent[0]['type'], 'word_picked')
        self.assertEqual(consumer.channel_layer.sent[0]['picker'], BOT_NAME)

    async def test_a_late_pick_never_acts_on_a_later_turn(self):
        self.room.current_picker = BOT_NAME
        consumer = consumer_for(self.room)
        await consumer._bot_pick(self.room, self.room.pick_start_time - 30)
        self.assertEqual(self.room.state, PICKING)
        self.assertEqual(consumer.channel_layer.sent, [])

    def asha_picks_first(self):
        # start_game shuffles the turn order; fix it so the next turn is known.
        self.room.turn_order = ['Asha', BOT_NAME]
        self.room.current_turn_index = 0
        self.room.current_picker = 'Asha'

    async def test_robo_finds_the_word_and_the_round_moves_on(self):
        self.asha_picks_first()
        self.room.pick_word('Asha', self.room.board[0]['word'])
        self.room.start_hunt()
        consumer = consumer_for(self.room)
        await consumer._bot_hunt(self.room, BOT_NAME, self.room.pick_start_time)
        types = [m['type'] for m in consumer.channel_layer.sent]
        self.assertEqual(types[0], 'player_found')
        self.assertEqual(consumer.channel_layer.sent[0]['username'], BOT_NAME)
        self.assertIn('new_turn', types)
        self.assertEqual(self.room.current_picker, BOT_NAME)

    async def test_a_round_ends_once(self):
        self.asha_picks_first()
        self.room.pick_word('Asha', self.room.board[0]['word'])
        self.room.start_hunt()
        consumer = consumer_for(self.room)
        self.room.state = ROUND_END  # someone else already ended it
        await consumer.finish_round(self.room)
        self.assertEqual(consumer.channel_layer.sent, [])

    async def test_practice_never_touches_the_leaderboard_and_ends_once(self):
        asha = await User.objects.acreate(username='Asha')
        consumer = consumer_for(self.room)
        await consumer.broadcast_game_over(self.room, 'Asha')
        await consumer.broadcast_game_over(self.room, 'Asha')
        self.assertEqual([m['type'] for m in consumer.channel_layer.sent], ['game_over'])
        profile = await type(asha.profile).objects.aget(user=asha)
        self.assertEqual(profile.first_places, 0)
        self.assertEqual(self.room.state, GAME_OVER)
