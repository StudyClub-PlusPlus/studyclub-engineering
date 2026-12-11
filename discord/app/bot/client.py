"""Discord bot factory."""

from __future__ import annotations

from typing import Sequence

import discord
from discord.ext import commands

from app.bot import bulletin, role_watch, voice_monitor
from app.bot.commands import (
    attendance_cmd,
    bulletin_cmd,
    config_cmd,
    help_cmd,
    test_cmd,
    voice_monitor_cmd,
)
from app.config import Settings
from app.config_store import EnvChange


def create_bot(settings: Settings, env_changes: Sequence[EnvChange] = ()) -> commands.Bot:
    """Build the Discord bot with the required intents and commands registered.

    ``env_changes`` are the ``.env`` changes found at startup; ``config`` posts
    them to the alert channel once the bot is ready.
    """
    intents = discord.Intents.default()
    intents.message_content = True
    # Keeps the member cache complete, so the role endpoints resolve most
    # targets without a Discord call. Privileged: it must also be switched on
    # in the Developer Portal, or the bot is refused at login.
    intents.members = True

    # Without ``help_command`` discord.py files every command under "No
    # Category" and describes ``!help`` in English, which is what members read.
    # ``CategorizedHelpCommand`` groups them by who may run each one instead.
    # Without ``show_parameter_descriptions=False`` a subcommand's page reads
    # ``!update`` (no ``config``, no ``usage``) above an English "Arguments:" list.
    bot = commands.Bot(
        command_prefix=settings.command_prefix,
        intents=intents,
        help_command=help_cmd.CategorizedHelpCommand(
            command_attrs={"help": "이 도움말을 보여줍니다."},
            show_parameter_descriptions=False,
        ),
    )
    # testCmd, updateBulletin, checkVoiceChannels, and config gate themselves on
    # DISCORD_CONFIG_BOT_CHANNEL_ID; attendance is the documented voice-chat
    # exception, and config lets an Administrator past from any channel.
    test_cmd.register(bot, settings)
    # Hooks the bulletin refresh onto ``setup_hook``; it starts once the bot has
    # logged in, not here.
    bulletin.register(bot, settings)
    bulletin_cmd.register(bot, settings)
    # Listens for joins and leaves from here on; the daily inactivity check is
    # hooked onto ``setup_hook`` the same way the bulletin refresh is.
    voice_monitor.register(bot, settings)
    voice_monitor_cmd.register(bot, settings)
    attendance_cmd.register(bot, settings)
    config_cmd.register(bot, settings, env_changes)
    role_watch.register(bot, settings)
    return bot
