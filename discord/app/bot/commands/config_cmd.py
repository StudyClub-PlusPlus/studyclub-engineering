"""The ``config`` commands: show and change the ``DISCORD_CONFIG_*`` settings.

- ``config print`` -- what the bot is running with, and the ``.env`` default of
  every key a captain has changed.
- ``config update <NAME> <VALUE>`` -- point a key at another ID, at once and
  across restarts.
- ``config reset <NAME>`` / ``config reset all`` -- go back to the ``.env`` value.

Only the keys in :data:`app.config.CONFIG_FIELDS` exist here: the Discord IDs the
bot reads. Secrets and URLs are never shown or set from a chat channel. The
values live in SQLite (``app/config_store.py``); ``.env`` is their default.

What each value *is* comes from looking the ID up in the guild, not from the end
of its name. A role ID put in a channel setting then reads as the channel it
really is, instead of as a role that cannot be found.

**Exception to the command channel rule:** a member with Discord's Administrator
permission may run ``config`` in any channel of the guild, and without the
captain role. A wrong ``DISCORD_CONFIG_BOT_CHANNEL_ID`` or
``DISCORD_CONFIG_CAPTAIN_ROLE_ID`` would otherwise lock every captain out of the
command that fixes it. The permission lives in Discord rather than in this
configuration, so no setting can take it away.

The work is done by plain functions so it can be unit tested without a Discord
connection; ``register`` only wires it into the bot.
"""

from __future__ import annotations

import logging
import sqlite3
from typing import Sequence

import discord
from discord.ext import commands

from app.bot.commands import command_channel
from app.config import CONFIG_FIELDS, Settings, set_config
from app.config_store import ConfigStore, Entry, EnvChange

logger = logging.getLogger(__name__)

NOT_ALLOWED = "이 명령은 captain 역할을 가진 멤버나 서버 관리자(Administrator)만 쓸 수 있습니다."
DB_FAILED = "설정 저장소를 읽거나 쓰지 못했습니다. 로그를 확인해 주세요."
NO_CHANGE = "변경 없음"

ROLE, TEXT_CHANNEL, CATEGORY, GUILD = "역할", "텍스트 채널", "카테고리", "서버"
# What each key's ID must be in the guild.
KINDS = {
    "DISCORD_CONFIG_BOT_CHANNEL_ID": TEXT_CHANNEL,
    "DISCORD_CONFIG_GUILD_ID": GUILD,
    "DISCORD_CONFIG_CAPTAIN_ROLE_ID": ROLE,
    "DISCORD_CONFIG_NAVIGATOR_ROLE_ID": ROLE,
    "DISCORD_CONFIG_ALERT_CHANNEL_ID": TEXT_CHANNEL,
    "DISCORD_CONFIG_ANNOUNCEMENT_CHANNEL_ID": TEXT_CHANNEL,
    "DISCORD_CONFIG_BULLETIN_CHANNEL_ID": TEXT_CHANNEL,
    "DISCORD_CONFIG_ANCHOR_CHANNEL_ID": CATEGORY,
}
# Keys whose daily loop is only created at startup when the key is set
# (``bulletin.register``, ``voice_monitor.register``). Set at runtime after
# starting without them, they take effect on the next restart.
STARTUP_ONLY = ("DISCORD_CONFIG_GUILD_ID", "DISCORD_CONFIG_BULLETIN_CHANNEL_ID")
RESTART_NEEDED = "   봇이 이 값 없이 시작해서, 재시작 후 반영됩니다."


def usage(prefix: str) -> str:
    """The reply to a ``config`` command typed wrong."""
    return "\n".join(
        [
            "사용법:",
            f"`{prefix}config print`",
            f"`{prefix}config update <이름> <값>`",
            f"`{prefix}config reset <이름>` · `{prefix}config reset all`",
            "이름: " + ", ".join(f"`{name}`" for name in sorted(CONFIG_FIELDS)),
        ]
    )


def is_admin(ctx: commands.Context) -> bool:
    """Whether ``ctx.author`` has Discord's Administrator permission in this guild."""
    return ctx.guild is not None and ctx.author.guild_permissions.administrator


def is_captain(ctx: commands.Context, settings: Settings) -> bool:
    """Whether ``ctx.author`` is a captain, inside the guild.

    An unset ``DISCORD_CONFIG_CAPTAIN_ROLE_ID`` shuts the door rather than opening it.
    In a DM there is no member and no role, so there is nobody to check.
    """
    if ctx.guild is None or settings.captain_role_id is None:
        return False
    return ctx.author.get_role(settings.captain_role_id) is not None


async def allowed(ctx: commands.Context, settings: Settings) -> bool:
    """Whether ``ctx`` may run a ``config`` subcommand, telling the caller when not.

    An Administrator passes anywhere in the guild (see the module docstring).
    Anyone else needs the command channel and the captain role, checked in that
    order so a refusal never says who is and is not a captain outside the
    command channel. A DM is never the guild, so it falls to the channel gate.
    """
    if is_admin(ctx):
        logger.info("%s: allowed as Administrator for user %s", ctx.invoked_with, ctx.author.id)
        return True
    if not await command_channel.check(ctx, settings):
        return False
    if not is_captain(ctx, settings):
        logger.info("%s: refused for user %s", ctx.invoked_with, ctx.author.id)
        await ctx.send(NOT_ALLOWED)
        return False
    return True


def describe(guild: discord.Guild, raw: str) -> str:
    """Say what the ID in ``raw`` is in ``guild``.

    Discord IDs are unique across guilds, roles, channels, and users, so the
    first lookup that hits is the answer. The guild comes first because the
    ``@everyone`` role shares its ID. Roles and members are plain names, not
    mentions, so printing the settings pings nobody.

    A value that is not a number is not echoed: it is under the safe prefix, but
    it is not the ID the prefix promises, so there is no telling what it is.
    """
    if not raw.strip():
        return "(설정 안 됨)"
    try:
        id_ = int(raw)
    except ValueError:
        return "⚠️ ID 가 아님"
    if id_ == guild.id:
        return f"{guild.name} (server)"
    if role := guild.get_role(id_):
        return f"@{role.name}"
    if channel := guild.get_channel(id_):
        if isinstance(channel, discord.CategoryChannel):
            return f"{channel.name} (category)"
        return channel.mention
    if member := guild.get_member(id_):
        return f"{member.display_name} (user)"
    return f"⚠️ 서버에서 찾을 수 없음 ({id_})"


def current(settings: Settings, name: str) -> str:
    """The live value of ``name`` as text; empty when unset."""
    value = getattr(settings, CONFIG_FIELDS[name])
    return "" if value is None else str(value)


def build_lines(guild: discord.Guild, settings: Settings, rows: dict[str, Entry]) -> list[str]:
    """One ``NAME: description`` line per key, by name.

    The value is the live one, so this is what the bot is running with. A key a
    captain has changed also shows its ``.env`` default, which is what
    ``config reset`` would bring back.
    """
    lines = []
    for name in sorted(CONFIG_FIELDS):
        line = f"`{name}`: {describe(guild, current(settings, name))}"
        entry = rows.get(name)
        if entry is not None and entry.updated_by is not None:
            line += f" (변경됨 · `.env`: {describe(guild, entry.default_value or '')})"
        lines.append(line)
    return lines


def check_value(ctx: commands.Context, name: str, raw: str) -> str | None:
    """Why ``raw`` cannot be ``name``'s value, or ``None`` if it can.

    It must be an ID, and the ID must be the right kind of thing in this guild:
    a typo would otherwise be stored and silently turn a feature off. Applies to
    Administrators too -- a typo is a typo whoever makes it.
    """
    try:
        id_ = int(raw)
    except ValueError:
        return f"⚠️ `{raw}` 는 숫자 ID 가 아닙니다."
    kind = KINDS[name]
    if kind == GUILD:
        found = id_ == ctx.guild.id
    elif kind == ROLE:
        found = ctx.guild.get_role(id_) is not None
    elif kind == CATEGORY:
        found = isinstance(ctx.guild.get_channel(id_), discord.CategoryChannel)
    else:
        found = isinstance(ctx.guild.get_channel(id_), discord.TextChannel)
    if not found:
        return f"⚠️ `{id_}` 는 이 서버의 {kind}이(가) 아닙니다. `{name}` 에는 {kind} ID 가 필요합니다."
    return None


def lockout_warning(ctx: commands.Context, settings: Settings, name: str) -> str | None:
    """Warn a captain whose change has just shut them out of the command.

    Read after the change, from the live ``settings``. Not refused: an
    Administrator can always undo it, and that is what the warning tells them to
    ask for. An Administrator is never shut out, so they get no warning.
    """
    if is_admin(ctx):
        return None
    if name == "DISCORD_CONFIG_CAPTAIN_ROLE_ID":
        lost = not is_captain(ctx, settings)
    elif name == "DISCORD_CONFIG_BOT_CHANNEL_ID":
        channel = (
            ctx.guild.get_channel(settings.command_channel_id)
            if settings.command_channel_id is not None
            else None
        )
        if channel is None:
            lost = True
        else:
            permissions = channel.permissions_for(ctx.author)
            lost = not permissions.view_channel or not permissions.send_messages
    else:
        return None
    if not lost:
        return None
    return (
        "⚠️ 이 변경으로 당신은 더 이상 봇 명령을 쓸 수 없습니다. "
        f"서버 관리자(Administrator)가 `{settings.command_prefix}config reset {name}` 으로 "
        "되돌릴 수 있습니다."
    )


async def config_print(ctx: commands.Context, settings: Settings, store: ConfigStore) -> None:
    """Reply with the settings the bot is running with."""
    if not await allowed(ctx, settings):
        return
    try:
        rows = store.rows()
    except sqlite3.Error:
        logger.exception("config print: could not read the config table")
        await ctx.send(DB_FAILED)
        return

    logger.info("config print: requested by user %s", ctx.author.id)
    await ctx.send(
        "\n".join(build_lines(ctx.guild, settings, rows)),
        allowed_mentions=discord.AllowedMentions.none(),
    )


async def config_update(
    ctx: commands.Context,
    settings: Settings,
    store: ConfigStore,
    args: Sequence[str],
    started_without: frozenset[str],
) -> None:
    """Point ``args[0]`` at the ID in ``args[1]``, stored and live, and echo the change.

    The row is written before the live value changes, so a failed write leaves
    the bot as it was rather than running on a value the next start forgets.
    ``started_without`` holds the :data:`STARTUP_ONLY` keys that were unset at
    startup.
    """
    if not await allowed(ctx, settings):
        return
    if len(args) != 2 or args[0] not in CONFIG_FIELDS:
        await ctx.send(usage(settings.command_prefix))
        return
    name, raw = args
    silent = discord.AllowedMentions.none()
    if error := check_value(ctx, name, raw):
        await ctx.send(error, allowed_mentions=silent)
        return

    value = str(int(raw))
    old = current(settings, name)
    if value == old:
        await ctx.send(f"`{name}`: 이미 {describe(ctx.guild, value)} 입니다.", allowed_mentions=silent)
        return
    try:
        store.set(name, value, ctx.author.id)
    except sqlite3.Error:
        logger.exception("config update: could not write %s", name)
        await ctx.send(DB_FAILED)
        return
    set_config(settings, name, value)
    logger.info("config update: %s %s -> %s by user %s", name, old, value, ctx.author.id)

    lines = [f"`{name}`: {describe(ctx.guild, old)} → {describe(ctx.guild, value)}"]
    if name in started_without:
        lines.append(RESTART_NEEDED)
    if warning := lockout_warning(ctx, settings, name):
        lines.append(warning)
    await ctx.send("\n".join(lines), allowed_mentions=silent)


async def config_reset(
    ctx: commands.Context, settings: Settings, store: ConfigStore, args: Sequence[str]
) -> None:
    """Put one key, or ``all`` of them, back on the ``.env`` value and echo each change.

    Only keys a captain changed move: the rest already follow ``.env``. A
    changed key with no ``.env`` value has nowhere to go back to, so it is left
    as it is and the reply says so.
    """
    if not await allowed(ctx, settings):
        return
    if len(args) != 1 or (args[0] != "all" and args[0] not in CONFIG_FIELDS):
        await ctx.send(usage(settings.command_prefix))
        return
    names = sorted(CONFIG_FIELDS) if args[0] == "all" else [args[0]]
    silent = discord.AllowedMentions.none()

    try:
        rows = store.rows()
        lines = []
        for name in names:
            entry = rows.get(name)
            if entry is None or entry.updated_by is None:
                continue
            if entry.default_value is None:
                lines.append(
                    f"`{name}`: `.env` 값이 없어 그대로 둡니다 ({describe(ctx.guild, entry.value)})"
                )
                continue
            old = current(settings, name)
            store.reset(name)
            set_config(settings, name, entry.default_value)
            logger.info(
                "config reset: %s %s -> %s by user %s", name, old, entry.default_value, ctx.author.id
            )
            lines.append(
                f"`{name}`: {describe(ctx.guild, old)} → {describe(ctx.guild, entry.default_value)}"
            )
            if warning := lockout_warning(ctx, settings, name):
                lines.append(warning)
    except sqlite3.Error:
        logger.exception("config reset: could not reset %s", args[0])
        await ctx.send(DB_FAILED)
        return

    await ctx.send("\n".join(lines) or NO_CHANGE, allowed_mentions=silent)


def build_env_report(guild: discord.Guild, changes: Sequence[EnvChange], prefix: str) -> str:
    """The alert-channel message for the ``.env`` changes found at startup."""
    lines = ["봇이 시작하면서 `.env` 의 바뀐 설정을 찾았습니다."]
    for change in changes:
        old = describe(guild, change.old_default or "")
        new = describe(guild, change.new_default or "")
        if change.applied:
            lines.append(f"ℹ️ `{change.name}`: {old} → {new} (적용함)")
            continue
        lines.append(
            f"⚠️ `{change.name}`: {old} → {new}. "
            f"`{prefix}config update` 로 바꾼 {describe(guild, change.value or '')} 를 계속 씁니다."
        )
        if change.new_default is not None:
            lines.append(f"   `.env` 값을 쓰려면 `{prefix}config reset {change.name}`")
    return "\n".join(lines)


async def report_env_changes(
    bot: commands.Bot, settings: Settings, changes: Sequence[EnvChange]
) -> None:
    """Post the startup ``.env`` changes to the alert channel. Never raises.

    Every change was already logged at startup, so a missing guild or alert
    channel only costs the post, and is logged too.
    """
    guild = bot.get_guild(settings.guild_id) if settings.guild_id is not None else None
    if guild is None:
        logger.error("config: guild %s not found, .env changes not posted", settings.guild_id)
        return
    channel = guild.get_channel(settings.alert_channel_id) if settings.alert_channel_id else None
    if not isinstance(channel, discord.TextChannel):
        logger.error(
            "config: alert channel %s not found, .env changes not posted", settings.alert_channel_id
        )
        return
    try:
        await channel.send(
            build_env_report(guild, changes, settings.command_prefix),
            allowed_mentions=discord.AllowedMentions.none(),
        )
    except discord.HTTPException as exc:
        logger.error("config: could not post .env changes in channel %s: %s", channel.id, exc)


def register(bot: commands.Bot, settings: Settings, env_changes: Sequence[EnvChange] = ()) -> None:
    """Attach the ``config`` group and its subcommands to ``bot``.

    ``settings`` has already been put on the stored values by ``app.main``, so
    which :data:`STARTUP_ONLY` keys are unset now is what the bot started with.
    Its own ``ConfigStore``: the class holds a path and opens a connection per
    call, so it is the same table ``app.main`` synced.
    """
    store = ConfigStore(settings.db_path)
    started_without = frozenset(name for name in STARTUP_ONLY if not current(settings, name))

    if env_changes:
        reported = False

        async def on_ready() -> None:  # pragma: no cover - thin wrapper
            # on_ready fires again on every reconnect; the report is for the start.
            nonlocal reported
            if not reported:
                reported = True
                await report_env_changes(bot, settings, env_changes)

        bot.add_listener(on_ready, "on_ready")

    @bot.group(
        name="config",
        invoke_without_command=True,
        help="봇 설정을 보고 바꿉니다. captain · 서버 관리자 전용.",
        extras={"category": "Captain"},
    )
    async def config_group(ctx: commands.Context) -> None:  # pragma: no cover - thin wrapper
        # Bare ``!config`` lists its subcommands; gated like everything else.
        if is_admin(ctx) or await command_channel.check(ctx, settings):
            await ctx.send_help(ctx.command)

    @config_group.command(
        name="print",
        help="봇이 쓰고 있는 DISCORD_CONFIG_* 설정을 보여줍니다.\n"
        "역할은 이름으로, 채널은 링크로 보여주고, 바꾼 값은 .env 기본값도 함께 보여줍니다.",
    )
    async def config_print_command(ctx: commands.Context) -> None:  # pragma: no cover - thin wrapper
        await config_print(ctx, settings, store)

    @config_group.command(
        name="update",
        usage="<이름> <값>",
        help="설정 하나를 바로 바꿉니다. 재시작해도 유지됩니다.\n"
        "이름은 config print 에 나오는 DISCORD_CONFIG_* 이름 그대로 씁니다.\n"
        "값은 그 설정에 맞는 이 서버의 채널 · 역할 · 카테고리 ID 여야 합니다.",
    )
    async def config_update_command(ctx: commands.Context, *args: str) -> None:  # pragma: no cover - thin wrapper
        await config_update(ctx, settings, store, args, started_without)

    @config_group.command(
        name="reset",
        usage="<이름> | all",
        help="바꾼 설정을 .env 값으로 되돌립니다. all 이면 전부 되돌립니다.",
    )
    async def config_reset_command(ctx: commands.Context, *args: str) -> None:  # pragma: no cover - thin wrapper
        await config_reset(ctx, settings, store, args)
