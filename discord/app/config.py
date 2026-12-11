"""Configuration loading.

Every setting starts from the environment (populated from ``.env`` in
development). The Discord ID settings in :data:`CONFIG_FIELDS` can then be
changed at runtime with ``!config update``; those changes live in SQLite
(``app/config_store.py``) and win over ``.env`` on later starts, so ``.env`` is
their default rather than their source of truth.

Every Discord ID setting -- guild, channels, roles -- is named
``DISCORD_CONFIG_*``. That prefix marks a value as safe to show, so it never
goes on a secret or a URL.

``command_prefix``, ``log_level``, and ``db_path`` are not read from the
environment -- they are effectively fixed for a deployment, so change their
defaults below.
"""

from __future__ import annotations

import logging
import os
from dataclasses import dataclass
from typing import Mapping

logger = logging.getLogger(__name__)


# Not frozen: ``!config update`` and ``!config reset`` set fields on the one
# instance every command, loop, and route holds, so a change applies at once.
@dataclass
class Settings:
    # ``None`` when DISCORD_TOKEN is unset: the API still runs, the bot is skipped.
    discord_token: str | None = None
    command_prefix: str = "!"
    api_host: str = "0.0.0.0"
    # Fixed to match the container's published port. If you change this, also
    # update: Dockerfile (EXPOSE), docker-compose.yml (ports + healthcheck URL),
    # and README.md.
    api_port: int = 4800
    log_level: str = "INFO"
    # DISCORD_CONFIG_BOT_CHANNEL_ID: the one text channel the bot takes commands from.
    # Command usage is kept to a single channel because it is mostly moderators
    # calling them. ``None`` refuses every command everywhere -- a missing
    # setting never means "any channel".
    command_channel_id: int | None = None
    # DISCORD_CONFIG_GUILD_ID: the one guild studies are created in.
    guild_id: int | None = None
    # DISCORD_CONFIG_CAPTAIN_ROLE_ID: the existing role allowed to create studies.
    captain_role_id: int | None = None
    # DISCORD_CONFIG_NAVIGATOR_ROLE_ID: the existing role that, like captain, may read
    # a study's channels.
    navigator_role_id: int | None = None
    # DISCORD_CONFIG_ALERT_CHANNEL_ID: the existing channel operational alerts go to.
    alert_channel_id: int | None = None
    # DISCORD_CONFIG_ANNOUNCEMENT_CHANNEL_ID: the existing channel guild-wide
    # announcements go to.
    announcement_channel_id: int | None = None
    # DISCORD_CONFIG_BULLETIN_CHANNEL_ID: the existing channel holding the one message
    # that links every study's voice channels. ``None`` disables the bulletin
    # refresh loop; nothing else changes.
    bulletin_channel_id: int | None = None
    # DISCORD_CONFIG_ANCHOR_CHANNEL_ID: the existing empty category that divides the
    # studies from the operational categories above it. New studies go right
    # below it, and everything below it is a study to the bulletin and the voice
    # monitor. ``None`` puts new studies at the top of the sidebar, and makes the
    # bulletin and the voice monitor stop and say so in the alert channel.
    anchor_channel_id: int | None = None
    # DISCORD_API_KEY: the X-API-Key callers must send. ``None`` rejects every
    # request to a protected route, so a missing key never means "open".
    api_key: str | None = None
    # API_BASE_URL: the StudyClub backend this bot calls for attendance. Note
    # the direction -- every other setting here is about calls coming *in*.
    # ``None`` makes the attendance command refuse with a clear message rather
    # than posting to nowhere.
    backend_base_url: str | None = None
    # The SQLite file holding study-name reservations, voice channel activity,
    # and the runtime DISCORD_CONFIG_* values. Relative to the working
    # directory, so /app/data in the container -- docker-compose.yml mounts a
    # volume there. If you change this, update that mount too.
    db_path: str = "data/discord.sqlite3"


# The DISCORD_CONFIG_* settings ``!config`` may change at runtime, by the
# ``Settings`` field each one sets. DISCORD_CONFIG_BOT_ID is not here: nothing in
# the bot reads it.
CONFIG_FIELDS: dict[str, str] = {
    "DISCORD_CONFIG_BOT_CHANNEL_ID": "command_channel_id",
    "DISCORD_CONFIG_GUILD_ID": "guild_id",
    "DISCORD_CONFIG_CAPTAIN_ROLE_ID": "captain_role_id",
    "DISCORD_CONFIG_NAVIGATOR_ROLE_ID": "navigator_role_id",
    "DISCORD_CONFIG_ALERT_CHANNEL_ID": "alert_channel_id",
    "DISCORD_CONFIG_ANNOUNCEMENT_CHANNEL_ID": "announcement_channel_id",
    "DISCORD_CONFIG_BULLETIN_CHANNEL_ID": "bulletin_channel_id",
    "DISCORD_CONFIG_ANCHOR_CHANNEL_ID": "anchor_channel_id",
}


def _parse_id(env: Mapping[str, str], name: str) -> int | None:
    """Read the snowflake in ``env[name]``; log and drop it if it is not a number."""
    raw = env.get(name, "").strip()
    if not raw:
        return None
    try:
        return int(raw)
    except ValueError:
        logger.warning("ignoring %s=%r: not a Discord ID", name, raw)
        return None


def load_settings(
    environ: Mapping[str, str] | None = None,
    load_dotenv_file: bool = True,
) -> Settings:
    """Build :class:`Settings` from environment variables.

    Nothing here raises, so a bad value cannot stop the service from starting:
    a missing ``DISCORD_TOKEN`` yields ``discord_token=None`` and the API runs
    without the Discord bot, while an ID that is not a number is logged and
    dropped -- the same unset state as leaving it blank.

    Parameters are injectable so tests never touch the real env.
    """
    if load_dotenv_file:
        from dotenv import load_dotenv

        load_dotenv()

    env: Mapping[str, str] = environ if environ is not None else os.environ

    token = env.get("DISCORD_TOKEN", "").strip()
    api_key = env.get("DISCORD_API_KEY", "").strip()
    # Trailing slashes would double up when the path is appended.
    backend_base_url = env.get("API_BASE_URL", "").strip().rstrip("/")

    return Settings(
        discord_token=token or None,
        **{field: _parse_id(env, name) for name, field in CONFIG_FIELDS.items()},
        api_key=api_key or None,
        backend_base_url=backend_base_url or None,
    )


def set_config(settings: Settings, name: str, value: str | None) -> None:
    """Point the live ``settings`` at ``value`` for the DISCORD_CONFIG_* ``name``.

    Parsed the same way as at startup, so a value that is not an ID is logged
    and dropped rather than raised.
    """
    setattr(settings, CONFIG_FIELDS[name], _parse_id({name: value or ""}, name))
