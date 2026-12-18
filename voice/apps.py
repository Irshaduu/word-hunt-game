from django.apps import AppConfig


class VoiceConfig(AppConfig):
    """Voice in the room and in the game: peer to peer (WebRTC)."""
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'voice'
