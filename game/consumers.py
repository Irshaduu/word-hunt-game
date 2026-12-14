"""
WebSocket consumers for Word Hunt.
LobbyConsumer — handles the waiting room before game starts.
GameConsumer — handles all in-game real-time communication.
"""

import json
import asyncio
import logging
import random
import time as time_mod
from datetime import datetime, timezone as dt_timezone
from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer
from django.contrib.auth.models import User
from django.db import transaction
from django.db.models import F, Q
from .game_manager import (
    ROOMS, GameRoom, LOBBY, PICKING, SHOWING, HUNTING, ROUND_END, GAME_OVER,
    bot_pick_delay, bot_find_delay,
)
from social import presence
from social.models import Block
from .matchmaking import start_match
from .models import Match, MatchPlayer, PlayerProfile
from .tasks import spawn

logger = logging.getLogger(__name__)

# Close code for "this socket can't join, don't retry": the room is gone, full or already
# playing, or nobody is signed in. The page then opens /join/<code>/, which says which.
CLOSE_CANNOT_JOIN = 4004

# The room's chat and its host's pinned note. Chat is passed along and never stored.
CHAT_LENGTH = 300
CHAT_GAP_SECONDS = 1       # one message a second per page
ANNOUNCEMENT_LENGTH = 200

# Places 1-5 of a finished game, as PlayerProfile counters.
PLACE_FIELDS = ['first_places', 'second_places', 'third_places', 'fourth_places', 'fifth_places']

async def turn_away(consumer):
    """Refuse a socket so its page stops retrying: accept, then close with CLOSE_CANNOT_JOIN."""
    await consumer.accept()
    await consumer.close(code=CLOSE_CANNOT_JOIN)


@database_sync_to_async
def save_results(room_code, started_at, leaderboard):
    """Keep a finished game: add it to each player's stats, and record it as a Match.

    The stats are added inside the database (F), one UPDATE per player, so two saves can't
    overwrite each other. It is all one transaction.
    """
    users = {u.username: u for u in User.objects.filter(username__in=[e['username'] for e in leaderboard])}
    with transaction.atomic():
        match = Match.objects.create(
            room_code=room_code,
            started_at=datetime.fromtimestamp(started_at or time_mod.time(), tz=dt_timezone.utc),
        )
        results = []
        for place, entry in enumerate(leaderboard):
            user = users.get(entry['username'])
            if user is None:
                continue  # deleted their account mid-game
            changes = {}
            if entry['time_bank'] > 0:
                changes['total_earned_seconds'] = F('total_earned_seconds') + int(entry['time_bank'])
            if place < len(PLACE_FIELDS):
                changes[PLACE_FIELDS[place]] = F(PLACE_FIELDS[place]) + 1
            if changes:
                PlayerProfile.objects.filter(user=user).update(**changes)
            results.append(MatchPlayer(
                match=match, user=user, place=place + 1,
                words_found=entry['words_found'], seconds_left=int(entry['time_bank']),
            ))
        MatchPlayer.objects.bulk_create(results)


@database_sync_to_async
def avatar_of(user):
    """The player's Google picture, if they signed in with Google."""
    return PlayerProfile.objects.filter(user_id=user.id).values_list('avatar_url', flat=True).first() or ''


@database_sync_to_async
def blocked_with(user):
    """Names of everyone this user blocked or was blocked by: they don't read each other's chat."""
    pairs = Block.objects.filter(Q(blocker=user) | Q(blocked=user)).values_list(
        'blocker__username', 'blocked__username')
    return {name for pair in pairs for name in pair if name != user.username}


def get_username_from_scope(scope):
    """The signed-in user's name, from the session (AuthMiddlewareStack), or None.

    Never read from the query string: anyone can type a name into a URL.
    """
    user = scope.get('user')
    if user is not None and user.is_authenticated:
        return user.username
    return None


class LobbyConsumer(AsyncWebsocketConsumer):
    """The room before a game: who is seated, the chat, the host's note, and Start."""

    async def connect(self):
        self.room_code = self.scope['url_route']['kwargs']['room_code'].upper()
        self.group_name = f'lobby_{self.room_code}'
        self.username = get_username_from_scope(self.scope)
        # Looked up before the room, so nothing waits between finding the room and sitting down.
        avatar = await avatar_of(self.scope['user']) if self.username else ''
        self.blocked = await blocked_with(self.scope['user']) if self.username else set()
        self.last_chat = 0

        room = ROOMS.get(self.room_code)
        if self.username is None or room is None:
            await turn_away(self)
            return

        success, error = room.add_player(self.username, avatar=avatar)
        if not success:
            await turn_away(self)
            return
        room.page_shown(self.username, self.channel_name)
        self.seated = True

        # Join channel group
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()

        if room.state != LOBBY:
            # Back after the game started without them looking: straight on to the game.
            await self.send(text_data=json.dumps({
                'type': 'game_starting',
                'turn_order': room.turn_order,
            }))

        await self.broadcast_players(room)

        # A random match starts by itself once everyone it was made for is here.
        here = {u for u, p in room.players.items() if p.is_connected}
        if room.expected and room.state == LOBBY and room.expected <= here:
            await start_match(room)

    async def disconnect(self, close_code):
        if not getattr(self, 'seated', False):
            return  # turned away: never joined the room
        await self.channel_layer.group_discard(self.group_name, self.channel_name)

        room = ROOMS.get(self.room_code)
        if room is None or getattr(self, 'left', False):
            return
        if room.state != LOBBY:
            room.page_moved_on(self.username, self.channel_name)  # off to the game page
        elif room.page_hidden(self.username, self.channel_name):
            # A lost connection: the seat stays theirs, shown as away. Only Leave gives it up.
            await self.broadcast_players(room)

    async def after_leaving(self, room):
        """Someone gave their seat up: close the lobby once no person is left (Robo doesn't count)."""
        if room.state == LOBBY and room.human_count() == 0:
            if ROOMS.get(room.room_code) is room:
                del ROOMS[room.room_code]
            return
        await self.broadcast_players(room)

    async def broadcast_players(self, room):
        await self.channel_layer.group_send(
            self.group_name,
            {
                'type': 'player_update',
                'players': room.get_player_list(),
                'creator': room.creator,
                'announcement': room.announcement,
                'last_game': room.last_game,
            }
        )

    async def receive(self, text_data):
        data = json.loads(text_data)
        msg_type = data.get('type')

        if msg_type == 'leave':
            # The Leave button: the only way a player gives their own seat up.
            room = ROOMS.get(self.room_code)
            if room is not None:
                self.left = True
                room.remove_player(self.username)
                await self.after_leaving(room)
            return

        if msg_type in ('hidden', 'visible'):
            # The page went behind another app, or came back. Shown as away; nothing else changes.
            room = ROOMS.get(self.room_code)
            if room is None or room.state != LOBBY:
                return
            if msg_type == 'visible':
                changed = room.page_shown(self.username, self.channel_name)
            else:
                changed = room.page_hidden(self.username, self.channel_name)
            if changed:
                await self.broadcast_players(room)
            return

        if msg_type == 'remove':
            # The host frees the seat of someone who is away (they closed the page and won't be
            # back). Coming back later just sits them down again (lobby.js).
            room = ROOMS.get(self.room_code)
            name = data.get('name')
            if room is None or room.state != LOBBY or self.username != room.creator:
                return
            player = room.players.get(name)
            if player is None or player.is_connected or name == self.username:
                return
            room.remove_player(name)
            await self.broadcast_players(room)
            return

        if msg_type == 'chat':
            text = str(data.get('text', '')).strip()[:CHAT_LENGTH]
            now = time_mod.time()
            room = ROOMS.get(self.room_code)
            # Not in a random match: strangers get no chat, as they get no voice.
            if not text or now - self.last_chat < CHAT_GAP_SECONDS or room is None or room.matchmade:
                return
            self.last_chat = now
            await self.channel_layer.group_send(
                self.group_name, {'type': 'chat_line', 'from': self.username, 'text': text})
            return

        if msg_type == 'announce':
            # The host's pinned note ("we start at 9"). An empty one takes it down.
            room = ROOMS.get(self.room_code)
            if room is None or self.username != room.creator:
                return
            room.announcement = str(data.get('text', '')).strip()[:ANNOUNCEMENT_LENGTH]
            await self.broadcast_players(room)
            return

        if msg_type == 'start_game':
            if self.room_code not in ROOMS:
                return

            room = ROOMS[self.room_code]
            if self.username != room.creator:
                await self.send(text_data=json.dumps({
                    'type': 'error',
                    'message': 'Only the room creator can start the game',
                }))
                return

            success, error = room.start_game()
            if not success:
                await self.send(text_data=json.dumps({
                    'type': 'error',
                    'message': error,
                }))
                return

            # Broadcast game starting to all lobby members
            await self.channel_layer.group_send(
                self.group_name,
                {
                    'type': 'game_starting',
                    'turn_order': room.turn_order,
                }
            )

    # --- Group message handlers ---

    async def player_update(self, event):
        await self.send(text_data=json.dumps({
            'type': 'player_update',
            'players': event['players'],
            'creator': event['creator'],
            'announcement': event.get('announcement', ''),
            'last_game': event.get('last_game'),
        }))

    async def chat_line(self, event):
        if event['from'] in self.blocked:
            return  # people who blocked each other don't read each other
        await self.send(text_data=json.dumps({'type': 'chat', 'from': event['from'], 'text': event['text']}))

    async def game_starting(self, event):
        await self.send(text_data=json.dumps({
            'type': 'game_starting',
            'turn_order': event['turn_order'],
        }))

    async def match_cancelled(self, event):
        """A random match the others never arrived at (game/matchmaking.py)."""
        await self.send(text_data=json.dumps({'type': 'match_cancelled'}))


class GameConsumer(AsyncWebsocketConsumer):
    """Handles all in-game WebSocket communication."""

    async def connect(self):
        self.room_code = self.scope['url_route']['kwargs']['room_code'].upper()
        self.group_name = f'game_{self.room_code}'
        self.username = get_username_from_scope(self.scope)

        if self.username is None or self.room_code not in ROOMS:
            await turn_away(self)
            return

        room = ROOMS[self.room_code]
        
        if self.username not in room.players:
            self.role = 'spectator'
            room.spectators.add(self.username)
        else:
            self.role = 'player'
            self.was_away = room.page_shown(self.username, self.channel_name)
            await presence.entered_game(self.scope['user'].id)    # friends see "in a game"

        self.last_sound_time = 0

        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()

        if self.role == 'spectator':
            await self.channel_layer.group_send(
                self.group_name,
                {
                    'type': 'spectator_update',
                    'spectators': list(room.spectators),
                }
            )

        if getattr(self, 'was_away', False):
            await self.broadcast_presence(room)  # the others see them back

        # Send current game state to the connecting player
        await self.send(text_data=json.dumps({
            'type': 'game_state',
            **room.get_game_state(),
            'role': self.role,
        }))

        if room.state == PICKING and not getattr(room, 'pick_timer_started', False):
            room.pick_timer_started = True
            spawn(self._auto_pick_timer(room, room.pick_start_time, room.current_picker))
            self._schedule_bot_pick(room)

    async def disconnect(self, close_code):
        if getattr(self, 'role', None) == 'player':
            await presence.left_game(self.scope['user'].id)
        if hasattr(self, 'room_code') and self.room_code in ROOMS:
            room = ROOMS[self.room_code]
            if self.username in room.players:
                # A lost connection mid-game: shown as away, still in the game. Their clock runs
                # on in a hunt as it does for anyone who hasn't found the word.
                if room.page_hidden(self.username, self.channel_name):
                    await self.broadcast_presence(room)
            elif getattr(self, 'role', None) == 'spectator':
                if self.username in room.spectators:
                    room.spectators.remove(self.username)
                await self.channel_layer.group_send(
                    self.group_name,
                    {
                        'type': 'spectator_update',
                        'spectators': list(room.spectators),
                    }
                )

        await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def receive(self, text_data):
        data = json.loads(text_data)
        msg_type = data.get('type')

        if self.room_code not in ROOMS:
            return

        room = ROOMS[self.room_code]
        
        # Spectators cannot send game commands
        if getattr(self, 'role', 'player') == 'spectator':
            return

        if msg_type == 'pick_word':
            await self.handle_pick_word(room, data)
        elif msg_type == 'found_word':
            await self.handle_found_word(room, data)
        elif msg_type == 'play_again':
            if hasattr(room, 'reset_to_lobby'):
                room.reset_to_lobby(self.username)
            await self.send(text_data=json.dumps({
                'type': 'redirect_to_lobby'
            }))
        elif msg_type == 'play_sound':
            await self.handle_play_sound(data)
        elif msg_type == 'leave':
            # The Leave button: out now, as its dialog warns. Nothing else takes a player out
            # but their own clock.
            if room.state not in (LOBBY, GAME_OVER) and room.drop_player(self.username):
                await self.after_drop(room, self.username)
        elif msg_type in ('hidden', 'visible'):
            # The page went behind another app, or came back. Shown as away; nothing else changes.
            if msg_type == 'visible':
                changed = room.page_shown(self.username, self.channel_name)
            else:
                changed = room.page_hidden(self.username, self.channel_name)
            if changed:
                await self.broadcast_presence(room)

    async def broadcast_presence(self, room):
        """Tell the game who is away now. Not during the lobby or after the end: nobody is watching."""
        if room.state in (LOBBY, GAME_OVER):
            return
        await self.channel_layer.group_send(
            self.group_name, {'type': 'presence', 'players': room.get_player_list()})

    async def handle_play_sound(self, data):
        """Handle a player triggering a soundboard sound with rate limiting."""
        now = time_mod.time()
        # Enforce 2-second rate limit per connection
        if now - self.last_sound_time < 2.0:
            return
            
        self.last_sound_time = now
        sound = data.get('sound', '')
        if sound in ['airhorn', 'clap']:
            await self.channel_layer.group_send(
                self.group_name,
                {
                    'type': 'play_sound',
                    'sound': sound,
                    'sender': self.username,
                }
            )

    async def handle_pick_word(self, room, data):
        """Handle a player picking a word from the board."""
        word = data.get('word', '')

        success, error = room.pick_word(self.username, word)
        if not success:
            await self.send(text_data=json.dumps({
                'type': 'error',
                'message': error,
            }))
            return

        # Broadcast: word was picked — show popup to all for 6 seconds
        await self.channel_layer.group_send(
            self.group_name,
            {
                'type': 'word_picked',
                'word': word,
                'picker': self.username,
            }
        )

        # Launch the countdown in the background so it doesn't block the picker's socket
        spawn(self._wait_and_start_hunt(room))

    async def _auto_pick_timer(self, room, pick_start_time, picker_username):
        await asyncio.sleep(20.0)
        if getattr(self, 'room_code', None) not in ROOMS:
            return
        if room.state == PICKING and room.pick_start_time == pick_start_time:
            await self._pick_for(room, picker_username)

    async def _pick_for(self, room, picker_username):
        """Pick a random board word for a picker who hasn't: an idle player, or Robo."""
        board_words = [w['word'] for w in room.board]
        if not board_words:
            return
        random_word = random.choice(board_words)
        success, error = room.pick_word(picker_username, random_word)
        if success:
            await self.channel_layer.group_send(
                self.group_name,
                {
                    'type': 'word_picked',
                    'word': random_word,
                    'picker': picker_username,
                }
            )
            spawn(self._wait_and_start_hunt(room))

    def _schedule_bot_pick(self, room):
        if room.is_bot(room.current_picker):
            spawn(self._bot_pick(room, room.pick_start_time))

    async def _bot_pick(self, room, pick_start_time):
        """Robo's turn: look at the board for a moment, then pick."""
        await asyncio.sleep(bot_pick_delay())
        # pick_start_time names the turn, so a late wake-up never acts on a later one.
        if ROOMS.get(room.room_code) is room and room.state == PICKING and room.pick_start_time == pick_start_time:
            await self._pick_for(room, room.current_picker)

    async def _bot_hunt(self, room, bot_name, pick_start_time):
        """Robo hunts like a player: after a human-ish pause it finds the word."""
        await asyncio.sleep(bot_find_delay())
        if ROOMS.get(room.room_code) is room and room.state == HUNTING and room.pick_start_time == pick_start_time:
            await self._claim_found(room, bot_name, room.chosen_word)

    async def _wait_and_start_hunt(self, room):
        # Wait 6.0 seconds for the popup
        await asyncio.sleep(6.0)
        # The game can end meanwhile, when a player leaves and only one is left.
        if ROOMS.get(room.room_code) is not room or room.state != SHOWING:
            return

        # Transition to hunting phase
        room.start_hunt()

        # Broadcast: hunt begins!
        await self.channel_layer.group_send(
            self.group_name,
            {
                'type': 'hunt_start',
                'players': room.get_player_list(),
            }
        )

        for bot_name in room.bot_hunters():
            spawn(self._bot_hunt(room, bot_name, room.pick_start_time))

        # Start a background task to monitor time-outs
        spawn(self.monitor_timers(room))

    async def monitor_timers(self, room):
        """Background task to check if any player's time bank runs out during a hunt."""
        while room.state == HUNTING:
            await asyncio.sleep(0.5)

            if room.state != HUNTING:
                break

            # Check each hunting player's remaining time
            now = time_mod.time()
            eliminations = []

            for username, player in room.players.items():
                if username == room.current_picker:
                    continue
                if player.is_eliminated or player.found_current_word:
                    continue
                if player.hunt_start_time is not None:
                    elapsed = now - player.hunt_start_time
                    remaining = player.time_bank - elapsed
                    if remaining <= 0:
                        # Eliminate this player
                        player.time_bank = 0
                        player.is_eliminated = True
                        player.hunt_start_time = None
                        eliminations.append(username)

            # Broadcast eliminations
            for uname in eliminations:
                await self.channel_layer.group_send(
                    self.group_name,
                    {
                        'type': 'player_eliminated',
                        'username': uname,
                        'players': room.get_player_list(),
                    }
                )

            # Check if game is over
            is_over, winner = room.check_game_over()
            if is_over:
                await self.broadcast_game_over(room, winner)
                return

            # Check if round is complete (all found or eliminated)
            if room.check_round_complete():
                await self.finish_round(room)
                return

    async def handle_found_word(self, room, data):
        """Handle a player claiming they found the word."""
        error = await self._claim_found(room, self.username, data.get('word', ''))
        if error:
            await self.send(text_data=json.dumps({
                'type': 'error',
                'message': error,
            }))

    async def _claim_found(self, room, username, word):
        """A player (or Robo) found the word: score it and tell the room. Returns an error or None."""
        success, time_taken, error = room.player_found_word(username, word)
        if not success:
            return error

        # Check if this player was eliminated (time ran out right at the buzzer)
        player = room.players[username]

        # Broadcast: player found the word
        await self.channel_layer.group_send(
            self.group_name,
            {
                'type': 'player_found',
                'username': username,
                'time_taken': time_taken,
                'words_found': player.words_found,
                'time_bank': round(player.time_bank, 1),
                'is_eliminated': player.is_eliminated,
                'players': room.get_player_list(),
            }
        )

        if player.is_eliminated:
            await self.channel_layer.group_send(
                self.group_name,
                {
                    'type': 'player_eliminated',
                    'username': username,
                    'players': room.get_player_list(),
                }
            )

        # Check game over
        is_over, winner = room.check_game_over()
        if is_over:
            await self.broadcast_game_over(room, winner)
            return None

        # Check if round is now complete
        if room.check_round_complete():
            await self.finish_round(room)
        return None

    async def after_drop(self, room, username):
        """A player pressed Leave and is out: tell the room, then move the game on if that settles anything."""
        await self.channel_layer.group_send(
            self.group_name,
            {
                'type': 'player_eliminated',
                'username': username,
                'players': room.get_player_list(),
                'reason': 'left',
            }
        )
        is_over, winner = room.check_game_over()
        if is_over:
            await self.broadcast_game_over(room, winner)
        elif room.state == PICKING and room.current_picker == username:
            await self._pick_for(room, username)  # nobody waits out a picker who is gone
        elif room.state == HUNTING and room.check_round_complete():
            await self.finish_round(room)

    async def finish_round(self, room):
        """End the current round, process eliminations, advance to next turn."""
        # A find and the timer loop can both see the round complete; only the first one ends it.
        if room.state != HUNTING:
            return
        newly_eliminated = room.end_round()

        # Broadcast eliminations
        for uname in newly_eliminated:
            await self.channel_layer.group_send(
                self.group_name,
                {
                    'type': 'player_eliminated',
                    'username': uname,
                    'players': room.get_player_list(),
                }
            )

        # Check game over
        is_over, winner = room.check_game_over()
        if is_over:
            await self.broadcast_game_over(room, winner)
            return

        # Broadcast round end
        await self.channel_layer.group_send(
            self.group_name,
            {
                'type': 'round_end',
                'players': room.get_player_list(),
            }
        )

        # Short pause before next turn
        await asyncio.sleep(0.5)

        # Advance to next turn
        next_picker = room.advance_turn()
        if next_picker is None:
            is_over, winner = room.check_game_over()
            await self.broadcast_game_over(room, winner)
            return

        # Broadcast new game state (new board, new picker)
        await self.channel_layer.group_send(
            self.group_name,
            {
                'type': 'new_turn',
                **room.get_game_state(),
            }
        )

        room.pick_timer_started = True
        spawn(self._auto_pick_timer(room, room.pick_start_time, next_picker))
        self._schedule_bot_pick(room)

    async def broadcast_game_over(self, room, winner):
        """Broadcast the game over state with leaderboard."""
        room.state = GAME_OVER
        # Two paths can reach the end at once; the stats and the message go out once.
        if room.game_over_announced:
            return
        room.game_over_announced = True
        winner_time = 0
        if winner and winner in room.players:
            winner_time = round(room.players[winner].time_bank, 1)
        room.last_game = {'winner': winner, 'seconds': winner_time}  # the room says who won, after Play Again

        # Practice games against Robo never touch the global leaderboard.
        if winner and winner in room.players and not room.practice:
            try:
                await save_results(room.room_code, room.started_at, room.get_leaderboard())
            except Exception:
                # The game still ends for everyone; the log says whose results were lost.
                logger.exception('Could not save the results of room %s', room.room_code)

        await self.channel_layer.group_send(
            self.group_name,
            {
                'type': 'game_over',
                'winner': winner,
                'time_remaining': winner_time,
                'leaderboard': room.get_leaderboard(),
            }
        )

    # --- Group message handlers ---

    async def word_picked(self, event):
        await self.send(text_data=json.dumps({
            'type': 'word_picked',
            'word': event['word'],
            'picker': event['picker'],
        }))

    async def hunt_start(self, event):
        await self.send(text_data=json.dumps({
            'type': 'hunt_start',
            'players': event['players'],
        }))

    async def player_found(self, event):
        await self.send(text_data=json.dumps({
            'type': 'player_found',
            'username': event['username'],
            'time_taken': event['time_taken'],
            'words_found': event['words_found'],
            'time_bank': event['time_bank'],
            'is_eliminated': event['is_eliminated'],
            'players': event['players'],
        }))

    async def player_eliminated(self, event):
        await self.send(text_data=json.dumps({
            'type': 'player_eliminated',
            'username': event['username'],
            'players': event['players'],
            'reason': event.get('reason', 'time'),  # 'left': pressed Leave
        }))

    async def round_end(self, event):
        await self.send(text_data=json.dumps({
            'type': 'round_end',
            'players': event['players'],
        }))

    async def new_turn(self, event):
        await self.send(text_data=json.dumps({
            'type': 'new_turn',
            'state': event['state'],
            'players': event['players'],
            'spectators': event.get('spectators', []),
            'turn_order': event['turn_order'],
            'current_picker': event['current_picker'],
            'chosen_word': event.get('chosen_word'),
            'board': event['board'],
            'room_code': event['room_code'],
            'creator': event['creator'],
            'pick_time_remaining': event.get('pick_time_remaining'),
        }))

    async def game_over(self, event):
        await self.send(text_data=json.dumps({
            'type': 'game_over',
            'winner': event['winner'],
            'time_remaining': event['time_remaining'],
            'leaderboard': event['leaderboard'],
        }))

    async def presence(self, event):
        await self.send(text_data=json.dumps({
            'type': 'presence',
            'players': event['players'],
        }))

    async def play_sound(self, event):
        await self.send(text_data=json.dumps({
            'type': 'play_sound',
            'sound': event['sound'],
            'sender': event['sender'],
        }))

    async def game_state(self, event):
        await self.send(text_data=json.dumps({
            'type': 'game_state',
            'state': event['state'],
            'players': event['players'],
            'spectators': event.get('spectators', []),
            'turn_order': event['turn_order'],
            'current_picker': event['current_picker'],
            'chosen_word': event.get('chosen_word'),
            'board': event['board'],
            'room_code': event['room_code'],
            'creator': event['creator'],
        }))

    async def spectator_update(self, event):
        await self.send(text_data=json.dumps({
            'type': 'spectator_update',
            'spectators': event['spectators'],
        }))
