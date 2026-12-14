"""
Tests for who a WebSocket speaks for, and how a lobby seat is kept:
- a socket with no signed-in session is refused (lobby and game)
- the signed-in user is the player, whatever name the URL carries
- a refused socket is closed with CLOSE_CANNOT_JOIN, so its page stops retrying
- away is only shown: a dropped or hidden lobby page keeps its seat, and only Leave gives it up
- the host can free the seat of someone who is away, and nobody else's
- a player back after missing the start is sent on to the game
- mid-game, only Leave puts a player out; a dropped or hidden page shows as away and plays on
- the room's chat reaches everyone but people blocked with the sender, one message a second,
  and not in a random match; the host pins a note; the room says who won the game before
"""

from unittest import mock

from channels.testing import WebsocketCommunicator
from django.contrib.auth.models import User
from django.test import Client, TransactionTestCase

from game.consumers import CLOSE_CANNOT_JOIN
from game.game_manager import ROOMS, GameRoom
from game.models import PlayerProfile
from social.models import Block
from wordhunt.asgi import application


def socket(path, sessionid=None):
    headers = [(b'origin', b'http://testserver')]
    if sessionid:
        headers.append((b'cookie', f'sessionid={sessionid}'.encode()))
    return WebsocketCommunicator(application, path, headers=headers)


async def assert_turned_away(test, ws):
    """The socket is accepted only to be closed with our code, so the page knows not to retry."""
    await ws.connect()
    message = await ws.receive_output()
    test.assertEqual((message['type'], message.get('code')), ('websocket.close', CLOSE_CANNOT_JOIN))


class SocketIdentityTests(TransactionTestCase):
    def setUp(self):
        ROOMS.clear()
        ROOMS['ABC'] = GameRoom('ABC', creator='Alice')
        User.objects.create_user(username='Alice', password='1111')
        bob = User.objects.create_user(username='Bob', password='2222')
        client = Client()
        client.force_login(bob)
        self.bob_session = client.cookies['sessionid'].value

    def tearDown(self):
        ROOMS.clear()

    async def test_lobby_socket_without_session_is_refused(self):
        ws = socket('/ws/lobby/ABC/?username=Alice')
        await assert_turned_away(self, ws)
        self.assertNotIn('Alice', ROOMS['ABC'].players)

    async def test_game_socket_without_session_is_refused(self):
        ws = socket('/ws/game/ABC/?username=Alice')
        await assert_turned_away(self, ws)

    async def test_signed_in_user_is_the_player_whatever_the_url_says(self):
        ws = socket('/ws/lobby/ABC/?username=Alice', self.bob_session)
        connected, _ = await ws.connect()
        self.assertTrue(connected)
        message = await ws.receive_json_from()
        self.assertEqual([p['username'] for p in message['players']], ['Bob'])
        self.assertNotIn('Alice', ROOMS['ABC'].players)
        await ws.disconnect()


class LobbySeatTests(TransactionTestCase):
    def setUp(self):
        ROOMS.clear()
        ROOMS['ABC'] = GameRoom('ABC', creator='Alice')
        self.sessions = {}
        for name in ('Alice', 'Bob'):
            user = User.objects.create_user(username=name, password='1111')
            client = Client()
            client.force_login(user)
            self.sessions[name] = client.cookies['sessionid'].value

    def tearDown(self):
        ROOMS.clear()

    async def join(self, name):
        ws = socket('/ws/lobby/ABC/', self.sessions[name])
        connected, _ = await ws.connect()
        self.assertTrue(connected)
        await ws.receive_json_from()  # the player list, with them in it
        return ws

    async def test_a_dropped_socket_keeps_the_seat_shown_as_away(self):
        alice = await self.join('Alice')
        bob = await self.join('Bob')
        await alice.receive_json_from()  # Bob arrived
        await bob.disconnect()
        update = await alice.receive_json_from()
        self.assertEqual([(p['username'], p['is_connected']) for p in update['players']],
                         [('Alice', True), ('Bob', False)])
        self.assertIn('Bob', ROOMS['ABC'].players)
        await alice.disconnect()

    async def test_coming_back_takes_the_same_seat(self):
        alice = await self.join('Alice')
        bob = await self.join('Bob')
        await bob.disconnect()
        bob = await self.join('Bob')
        self.assertEqual([p['username'] for p in ROOMS['ABC'].get_player_list()], ['Alice', 'Bob'])
        self.assertTrue(ROOMS['ABC'].players['Bob'].is_connected)
        await bob.disconnect()
        await alice.disconnect()

    async def test_leave_gives_the_seat_up_at_once(self):
        alice = await self.join('Alice')
        bob = await self.join('Bob')
        await alice.receive_json_from()  # Bob arrived
        await bob.send_json_to({'type': 'leave'})
        update = await alice.receive_json_from()
        self.assertEqual([p['username'] for p in update['players']], ['Alice'])
        await bob.disconnect()
        await alice.disconnect()

    async def test_a_hidden_page_shows_as_away_and_coming_back_shows_as_here(self):
        alice = await self.join('Alice')
        bob = await self.join('Bob')
        await alice.receive_json_from()  # Bob arrived
        await bob.send_json_to({'type': 'hidden'})
        update = await alice.receive_json_from()
        self.assertEqual([p['is_connected'] for p in update['players']], [True, False])
        await bob.receive_json_from()
        await bob.send_json_to({'type': 'visible'})
        update = await alice.receive_json_from()
        self.assertEqual([p['is_connected'] for p in update['players']], [True, True])
        await bob.disconnect()
        await alice.disconnect()

    async def test_the_game_starts_with_someone_away_in_it(self):
        alice = await self.join('Alice')
        bob = await self.join('Bob')
        await alice.receive_json_from()  # Bob arrived
        await bob.disconnect()
        await alice.receive_json_from()  # Bob is away
        await alice.send_json_to({'type': 'start_game'})
        self.assertEqual((await alice.receive_json_from())['type'], 'game_starting')
        self.assertEqual(sorted(ROOMS['ABC'].turn_order), ['Alice', 'Bob'])
        await alice.disconnect()

    async def test_the_host_can_free_the_seat_of_someone_away(self):
        alice = await self.join('Alice')
        bob = await self.join('Bob')
        await alice.receive_json_from()  # Bob arrived
        await alice.send_json_to({'type': 'remove', 'name': 'Bob'})  # Bob is here: nothing happens
        await bob.send_json_to({'type': 'hidden'})
        update = await alice.receive_json_from()
        self.assertEqual([p['username'] for p in update['players']], ['Alice', 'Bob'])
        await alice.send_json_to({'type': 'remove', 'name': 'Bob'})
        update = await alice.receive_json_from()
        self.assertEqual([p['username'] for p in update['players']], ['Alice'])
        await bob.disconnect()
        await alice.disconnect()

    async def test_only_the_host_can_free_a_seat(self):
        alice = await self.join('Alice')
        bob = await self.join('Bob')
        await alice.receive_json_from()  # Bob arrived
        await alice.send_json_to({'type': 'hidden'})
        await alice.receive_json_from()  # Alice is away
        await bob.send_json_to({'type': 'remove', 'name': 'Alice'})
        await bob.send_json_to({'type': 'leave'})  # answered after the remove
        update = await alice.receive_json_from()
        self.assertEqual([p['username'] for p in update['players']], ['Alice'])  # still seated
        await bob.disconnect()
        await alice.disconnect()

    async def test_a_lobby_everyone_dropped_from_stays_for_them(self):
        alice = await self.join('Alice')
        await alice.disconnect()
        self.assertIn('Alice', ROOMS['ABC'].players)

    async def test_back_after_missing_the_start_goes_on_to_the_game(self):
        room = ROOMS['ABC']
        room.add_player('Alice')
        room.add_player('Bob')
        room.start_game()
        bob = socket('/ws/lobby/ABC/', self.sessions['Bob'])
        await bob.connect()
        self.assertEqual((await bob.receive_json_from())['type'], 'game_starting')
        await bob.disconnect()

    async def test_a_google_picture_shows_in_the_lobby(self):
        await PlayerProfile.objects.filter(user__username='Alice').aupdate(avatar_url='https://lh3.googleusercontent.com/a/alice')
        alice = await self.join('Alice')
        self.assertEqual(ROOMS['ABC'].players['Alice'].avatar, 'https://lh3.googleusercontent.com/a/alice')
        await alice.disconnect()

    async def test_a_lobby_that_is_gone_turns_the_socket_away(self):
        ROOMS.clear()
        await assert_turned_away(self, socket('/ws/lobby/ABC/', self.sessions['Alice']))


class RoomChatTests(TransactionTestCase):
    """The room's chat, the host's pinned note, and the last game's result."""

    def setUp(self):
        ROOMS.clear()
        ROOMS['ABC'] = GameRoom('ABC', creator='Alice')
        self.sessions = {}
        self.users = {}
        for name in ('Alice', 'Bob', 'Cara'):
            self.users[name] = User.objects.create_user(username=name, password='1111')
            client = Client()
            client.force_login(self.users[name])
            self.sessions[name] = client.cookies['sessionid'].value

    def tearDown(self):
        ROOMS.clear()

    async def join(self, name):
        ws = socket('/ws/lobby/ABC/', self.sessions[name])
        connected, _ = await ws.connect()
        self.assertTrue(connected)
        return ws

    async def next_of(self, ws, kind):
        """The next message of this kind, skipping the player lists that arrivals send."""
        while True:
            message = await ws.receive_json_from()
            if message['type'] == kind:
                return message

    async def test_chat_reaches_everyone_in_the_room_and_is_cut_to_length(self):
        alice = await self.join('Alice')
        bob = await self.join('Bob')
        await bob.send_json_to({'type': 'chat', 'text': '  ready ' + 'x' * 400})
        for ws in (alice, bob):
            line = await self.next_of(ws, 'chat')
            self.assertEqual(line['from'], 'Bob')
            self.assertTrue(line['text'].startswith('ready x'))
            self.assertEqual(len(line['text']), 300)
        await bob.disconnect()
        await alice.disconnect()

    async def test_one_message_a_second_and_no_empty_ones(self):
        alice = await self.join('Alice')
        bob = await self.join('Bob')
        await bob.send_json_to({'type': 'chat', 'text': '   '})
        await bob.send_json_to({'type': 'chat', 'text': 'first'})
        await bob.send_json_to({'type': 'chat', 'text': 'too soon'})
        await bob.send_json_to({'type': 'hidden'})  # answered after the chat, with a player list
        self.assertEqual((await self.next_of(alice, 'chat'))['text'], 'first')
        self.assertEqual((await alice.receive_json_from())['type'], 'player_update')  # nothing in between
        with mock.patch('game.consumers.CHAT_GAP_SECONDS', 0):
            await bob.send_json_to({'type': 'chat', 'text': 'later'})
            self.assertEqual((await self.next_of(alice, 'chat'))['text'], 'later')
        await bob.disconnect()
        await alice.disconnect()

    async def test_people_blocked_with_each_other_dont_read_each_other(self):
        await Block.objects.acreate(blocker=self.users['Cara'], blocked=self.users['Bob'])
        alice = await self.join('Alice')
        bob = await self.join('Bob')
        cara = await self.join('Cara')
        await bob.send_json_to({'type': 'chat', 'text': 'from Bob'})
        self.assertEqual((await self.next_of(alice, 'chat'))['from'], 'Bob')
        with mock.patch('game.consumers.CHAT_GAP_SECONDS', 0):
            await cara.send_json_to({'type': 'chat', 'text': 'from Cara'})
            self.assertEqual((await self.next_of(alice, 'chat'))['from'], 'Cara')
            self.assertEqual((await self.next_of(cara, 'chat'))['from'], 'Cara')  # Bob's never reached her
            await alice.send_json_to({'type': 'chat', 'text': 'from Alice'})
            self.assertEqual((await self.next_of(bob, 'chat'))['from'], 'Bob')
            self.assertEqual((await self.next_of(bob, 'chat'))['from'], 'Alice')  # Cara's never reached him
        for ws in (cara, bob, alice):
            await ws.disconnect()

    async def test_no_chat_in_a_random_match(self):
        ROOMS['ABC'].matchmade = True
        alice = await self.join('Alice')
        await alice.receive_json_from()
        await alice.send_json_to({'type': 'chat', 'text': 'hello stranger'})
        self.assertTrue(await alice.receive_nothing())
        await alice.disconnect()

    async def test_only_the_host_pins_a_note_and_newcomers_see_it(self):
        alice = await self.join('Alice')
        bob = await self.join('Bob')
        await bob.send_json_to({'type': 'announce', 'text': "Bob's note"})
        await alice.send_json_to({'type': 'announce', 'text': '  We start at 9  '})
        while (await bob.receive_json_from())['announcement'] != 'We start at 9':
            pass  # the lists from the arrivals come first; Bob's own note never shows
        cara = await self.join('Cara')
        self.assertEqual((await cara.receive_json_from())['announcement'], 'We start at 9')
        for ws in (cara, bob, alice):
            await ws.disconnect()

    async def test_the_room_says_who_won_the_game_before(self):
        ROOMS['ABC'].last_game = {'winner': 'Bob', 'seconds': 41.5}
        alice = await self.join('Alice')
        self.assertEqual((await alice.receive_json_from())['last_game'], {'winner': 'Bob', 'seconds': 41.5})
        await alice.disconnect()


class LeavingMidGameTests(TransactionTestCase):
    """Mid-game, only Leave puts a player out. A dropped or hidden page shows as away and plays on."""

    def setUp(self):
        ROOMS.clear()
        self.sessions = {}
        for name in ('Alice', 'Bob'):
            user = User.objects.create_user(username=name, password='1111')
            client = Client()
            client.force_login(user)
            self.sessions[name] = client.cookies['sessionid'].value
        room = GameRoom('ABC', creator='Alice')
        room.add_player('Alice')
        room.add_player('Bob')
        room.start_game()
        ROOMS['ABC'] = room

    def tearDown(self):
        ROOMS.clear()

    async def play(self, name):
        ws = socket('/ws/game/ABC/', self.sessions[name])
        connected, _ = await ws.connect()
        self.assertTrue(connected)
        self.assertEqual((await ws.receive_json_from())['type'], 'game_state')
        return ws

    async def test_leave_puts_the_player_out_at_once(self):
        alice = await self.play('Alice')
        bob = await self.play('Bob')
        await bob.send_json_to({'type': 'leave'})
        out = await alice.receive_json_from()
        self.assertEqual((out['type'], out['username'], out['reason']), ('player_eliminated', 'Bob', 'left'))
        over = await alice.receive_json_from()
        self.assertEqual((over['type'], over['winner']), ('game_over', 'Alice'))
        await bob.disconnect()
        await alice.disconnect()

    async def away_of(self, ws):
        """The next message is who's away now: {name: is away}."""
        message = await ws.receive_json_from()
        self.assertEqual(message['type'], 'presence')
        return {p['username']: not p['is_connected'] for p in message['players']}

    async def test_a_dropped_player_shows_as_away_and_stays_in_the_game(self):
        alice = await self.play('Alice')
        bob = await self.play('Bob')
        await bob.disconnect()
        self.assertEqual(await self.away_of(alice), {'Alice': False, 'Bob': True})
        self.assertFalse(ROOMS['ABC'].players['Bob'].is_eliminated)
        bob = await self.play('Bob')  # back: still playing, and the others see it
        self.assertEqual(await self.away_of(alice), {'Alice': False, 'Bob': False})
        await bob.disconnect()
        await alice.disconnect()

    async def test_a_hidden_game_page_shows_as_away_until_it_is_back(self):
        alice = await self.play('Alice')
        bob = await self.play('Bob')
        await bob.send_json_to({'type': 'hidden'})
        self.assertEqual(await self.away_of(alice), {'Alice': False, 'Bob': True})
        await bob.send_json_to({'type': 'visible'})
        self.assertEqual(await self.away_of(alice), {'Alice': False, 'Bob': False})
        self.assertFalse(ROOMS['ABC'].players['Bob'].is_eliminated)
        await bob.disconnect()
        await alice.disconnect()
