"""ICE servers: how two browsers find a way to send each other sound.

STUN (free: Google's and Cloudflare's) tells a phone its public address, and most pairs of
players then connect directly. Some networks, many mobile carriers among them, won't allow
that, and TURN relays the sound instead. Two relays are supported, and either is enough:

- Metered's Open Relay: 20 GB a month free, no card (METERED_TURN_DOMAIN / METERED_TURN_API_KEY).
- Cloudflare's TURN: 1,000 GB a month free, but it asks for a card
  (CLOUDFLARE_TURN_KEY_ID / CLOUDFLARE_TURN_API_TOKEN). Used first if both are set.

The server asks the relay for credentials, so its key never reaches a browser. Without any
keys voice still works wherever direct connections do.
"""

import json
import logging
import time
import urllib.parse
import urllib.request

from django.conf import settings

logger = logging.getLogger(__name__)

STUN = [{'urls': ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478']}]
TTL_SECONDS = 4 * 60 * 60        # each credential lasts four hours...
REFRESH_SECONDS = 60 * 60        # ...and a new one is made every hour, so any game started gets 3+ hours
RETRY_SECONDS = 60               # after the relay fails, STUN alone for a minute

_cache = {'servers': None, 'until': 0.0}


def _relay():
    """The function that fetches the relay that is set up, or None."""
    if settings.CLOUDFLARE_TURN_KEY_ID and settings.CLOUDFLARE_TURN_API_TOKEN:
        return _fetch_cloudflare
    if settings.METERED_TURN_DOMAIN and settings.METERED_TURN_API_KEY:
        return _fetch_metered
    return None


def configured():
    return _relay() is not None


def ice_servers():
    """STUN, plus a TURN relay once its keys are set. Cached: one request to the relay an hour."""
    fetch = _relay()
    if fetch is None:
        return STUN
    now = time.time()
    if now >= _cache['until']:
        try:
            _cache['servers'] = STUN + fetch()
            _cache['until'] = now + REFRESH_SECONDS
        except Exception:
            logger.exception('Could not get TURN credentials from the relay')
            _cache['servers'] = STUN
            _cache['until'] = now + RETRY_SECONDS
    return _cache['servers']


def _fetch_metered():
    """Open Relay's servers for this account. Its credentials don't expire, so they go only to
    players in a room with voice (voice/views.py), like Cloudflare's."""
    domain = settings.METERED_TURN_DOMAIN.removeprefix('https://').strip('/')
    query = urllib.parse.urlencode({'apiKey': settings.METERED_TURN_API_KEY})
    with urllib.request.urlopen(f'https://{domain}/api/v1/turn/credentials?{query}', timeout=5) as response:
        servers = json.load(response)
    return [server for server in servers if server.get('credential')]  # STUN is in the list already


def _fetch_cloudflare():
    request = urllib.request.Request(
        f'https://rtc.live.cloudflare.com/v1/turn/keys/{settings.CLOUDFLARE_TURN_KEY_ID}/credentials/generate-ice-servers',
        data=json.dumps({'ttl': TTL_SECONDS}).encode(),
        headers={
            'Authorization': f'Bearer {settings.CLOUDFLARE_TURN_API_TOKEN}',
            'Content-Type': 'application/json',
        },
        method='POST',
    )
    with urllib.request.urlopen(request, timeout=5) as response:
        servers = json.load(response)['iceServers']
    # Browsers block port 53, so those addresses would only time out (Cloudflare's advice).
    usable = []
    for server in servers:
        urls = [server['urls']] if isinstance(server['urls'], str) else server['urls']
        urls = [url for url in urls if ':53?' not in url and not url.endswith(':53')]
        if urls:
            usable.append({**server, 'urls': urls})
    return usable


def forget():
    """For tests: no cached credentials."""
    _cache.update(servers=None, until=0.0)
