from unittest.mock import ANY, AsyncMock, Mock

import discord
import pytest

from app.bot.commands import command_channel, config_cmd
from app.config import CONFIG_FIELDS, Settings
from app.config_store import ConfigStore, EnvChange

GUILD_ID = 100000000000000001
CAPTAIN_ROLE_ID = 100000000000000002
OTHER_ROLE_ID = 100000000000000003
COMMAND_CHANNEL_ID = 300000000000000001
ALERT_CHANNEL_ID = 300000000000000002
ANCHOR_CATEGORY_ID = 300000000000000003
OTHER_TEXT_ID = 300000000000000004
HIDDEN_TEXT_ID = 300000000000000005
BOT_USER_ID = 400000000000000001
USER_ID = 327394882193883136

CAPTAIN = "DISCORD_CONFIG_CAPTAIN_ROLE_ID"
BOT_CHANNEL = "DISCORD_CONFIG_BOT_CHANNEL_ID"
ALERT = "DISCORD_CONFIG_ALERT_CHANNEL_ID"
ANCHOR = "DISCORD_CONFIG_ANCHOR_CHANNEL_ID"
GUILD = "DISCORD_CONFIG_GUILD_ID"
BULLETIN = "DISCORD_CONFIG_BULLETIN_CHANNEL_ID"


def _text(channel_id: int, *, visible: bool = True) -> Mock:
    text = Mock(spec=discord.TextChannel, id=channel_id, mention=f"<#{channel_id}>")
    text.permissions_for.return_value = Mock(view_channel=visible)
    text.send = AsyncMock()
    return text


def _guild() -> Mock:
    """A guild holding two roles, four text channels, one category, and the bot."""
    roles = {CAPTAIN_ROLE_ID: Mock(spec=discord.Role), OTHER_ROLE_ID: Mock(spec=discord.Role)}
    roles[CAPTAIN_ROLE_ID].name = "captain"
    roles[OTHER_ROLE_ID].name = "mentor"

    category = Mock(spec=discord.CategoryChannel)
    category.name = "구분선"
    channels = {
        COMMAND_CHANNEL_ID: _text(COMMAND_CHANNEL_ID),
        ALERT_CHANNEL_ID: _text(ALERT_CHANNEL_ID),
        OTHER_TEXT_ID: _text(OTHER_TEXT_ID),
        HIDDEN_TEXT_ID: _text(HIDDEN_TEXT_ID, visible=False),
        ANCHOR_CATEGORY_ID: category,
    }

    members = {BOT_USER_ID: Mock(spec=discord.Member, display_name="StudyClub Bot")}

    guild = Mock(spec=discord.Guild, id=GUILD_ID)
    guild.name = "StudyClub"
    guild.get_role.side_effect = roles.get
    guild.get_channel.side_effect = channels.get
    guild.get_member.side_effect = members.get
    return guild


def _settings(**overrides) -> Settings:
    return Settings(
        **{
            "guild_id": GUILD_ID,
            "captain_role_id": CAPTAIN_ROLE_ID,
            "command_channel_id": COMMAND_CHANNEL_ID,
            **overrides,
        }
    )


def _ctx(
    *, roles=(CAPTAIN_ROLE_ID,), in_guild=True, channel_id=COMMAND_CHANNEL_ID, admin=False
) -> Mock:
    ctx = Mock()
    ctx.guild = _guild() if in_guild else None
    ctx.bot.get_guild.side_effect = lambda gid: ctx.guild if gid == GUILD_ID else None
    ctx.channel = Mock(id=channel_id)
    ctx.author = Mock(id=USER_ID)
    ctx.author.get_role.side_effect = lambda rid: Mock(id=rid) if rid in roles else None
    ctx.author.guild_permissions.administrator = admin
    ctx.send = AsyncMock()
    return ctx


@pytest.fixture
def store(tmp_path) -> ConfigStore:
    return ConfigStore(str(tmp_path / "discord.sqlite3"))


def _reply(ctx) -> str:
    ctx.send.assert_awaited_once()
    return ctx.send.await_args.args[0]


# --- describe --------------------------------------------------------------


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("", "(설정 안 됨)"),
        ("   ", "(설정 안 됨)"),
        (str(GUILD_ID), "StudyClub (server)"),
        (str(CAPTAIN_ROLE_ID), "@captain"),
        (str(ALERT_CHANNEL_ID), f"<#{ALERT_CHANNEL_ID}>"),
        (str(ANCHOR_CATEGORY_ID), "구분선 (category)"),
        (str(BOT_USER_ID), "StudyClub Bot (user)"),
        ("999999999999999999", "⚠️ 서버에서 찾을 수 없음 (999999999999999999)"),
    ],
)
def test_describe_says_what_the_id_is(raw, expected):
    assert config_cmd.describe(_guild(), raw) == expected


def test_describe_does_not_echo_a_value_that_is_not_an_id():
    """Under the safe prefix but not an ID, so there is no telling what it is."""
    assert config_cmd.describe(_guild(), "구분선") == "⚠️ ID 가 아님"


def test_describe_reads_the_guild_id_as_the_guild_not_as_everyone():
    """``@everyone`` shares the guild's ID, so the guild has to win."""
    guild = _guild()
    everyone = Mock(spec=discord.Role)
    everyone.name = "@everyone"
    guild.get_role.side_effect = lambda rid: everyone if rid == GUILD_ID else None

    assert config_cmd.describe(guild, str(GUILD_ID)) == "StudyClub (server)"


# --- build_lines -----------------------------------------------------------


def test_build_lines_shows_every_key_by_name_with_its_live_value():
    lines = config_cmd.build_lines(_guild(), _settings(alert_channel_id=ALERT_CHANNEL_ID), {})

    assert len(lines) == len(CONFIG_FIELDS)
    assert lines == sorted(lines)
    assert f"`{ALERT}`: <#{ALERT_CHANNEL_ID}>" in lines
    assert f"`{CAPTAIN}`: @captain" in lines
    assert f"`{ANCHOR}`: (설정 안 됨)" in lines


def test_build_lines_shows_the_env_default_of_a_changed_key(store):
    store.sync_with_env({ALERT: str(ALERT_CHANNEL_ID)})
    store.set(ALERT, str(OTHER_TEXT_ID), USER_ID)

    lines = config_cmd.build_lines(
        _guild(), _settings(alert_channel_id=OTHER_TEXT_ID), store.rows()
    )

    assert f"`{ALERT}`: <#{OTHER_TEXT_ID}> (변경됨 · `.env`: <#{ALERT_CHANNEL_ID}>)" in lines


def test_build_lines_shows_only_the_configurable_keys():
    """Secrets and URLs are not keys here at all, so they cannot be printed."""
    output = "\n".join(config_cmd.build_lines(_guild(), _settings(api_key="sentinel"), {}))

    assert "sentinel" not in output
    assert {line.split("`")[1] for line in output.splitlines()} == set(CONFIG_FIELDS)


# --- permissions -----------------------------------------------------------


async def test_config_print_sends_the_lines_to_a_captain(store):
    ctx = _ctx()

    await config_cmd.config_print(ctx, _settings(), store)

    ctx.send.assert_awaited_once_with(ANY, allowed_mentions=ANY)
    assert f"`{CAPTAIN}`: @captain" in _reply(ctx)


async def test_config_print_pings_nobody_even_if_a_name_reads_as_a_mention(store):
    """Role and member names are guild-controlled: a role named ``here`` prints as ``@here``."""
    ctx = _ctx()
    here = Mock(spec=discord.Role)
    here.name = "here"
    ctx.guild.get_role.side_effect = lambda rid: here if rid == CAPTAIN_ROLE_ID else None

    await config_cmd.config_print(ctx, _settings(), store)

    assert f"`{CAPTAIN}`: @here" in _reply(ctx)
    allowed = ctx.send.await_args.kwargs["allowed_mentions"]
    assert (allowed.everyone, allowed.users, allowed.roles) == (False, False, False)


async def test_config_refuses_a_member_without_the_captain_role(store):
    ctx = _ctx(roles=())

    await config_cmd.config_print(ctx, _settings(), store)

    ctx.send.assert_awaited_once_with(config_cmd.NOT_ALLOWED)


async def test_config_refuses_when_no_captain_role_is_configured(store):
    """An unset role shuts the door rather than opening it."""
    ctx = _ctx()

    await config_cmd.config_print(ctx, _settings(captain_role_id=None), store)

    ctx.send.assert_awaited_once_with(config_cmd.NOT_ALLOWED)


async def test_config_refuses_in_a_dm_even_for_an_administrator(store):
    """A DM has no member and no role -- and is never the command channel either."""
    ctx = _ctx(in_guild=False, channel_id=999, admin=True)

    await config_cmd.config_print(ctx, _settings(), store)

    ctx.send.assert_awaited_once_with(command_channel.wrong_channel(COMMAND_CHANNEL_ID))


async def test_config_is_refused_outside_the_command_channel(store):
    """The channel gate comes first, so a refusal there says nothing about roles."""
    ctx = _ctx(channel_id=999)

    await config_cmd.config_print(ctx, _settings(), store)

    ctx.send.assert_awaited_once_with(command_channel.wrong_channel(COMMAND_CHANNEL_ID))


async def test_config_is_refused_everywhere_without_a_command_channel(store):
    """An unset DISCORD_CONFIG_BOT_CHANNEL_ID refuses everywhere rather than allowing anywhere."""
    ctx = _ctx()

    await config_cmd.config_print(ctx, _settings(command_channel_id=None), store)

    ctx.send.assert_awaited_once_with(command_channel.DISABLED)


async def test_an_administrator_passes_both_gates_from_any_channel(store):
    """The way back from a wrong channel or captain setting."""
    ctx = _ctx(roles=(), channel_id=999, admin=True)

    await config_cmd.config_print(ctx, _settings(command_channel_id=None, captain_role_id=None), store)

    assert "`DISCORD_CONFIG_" in _reply(ctx)


# --- update ----------------------------------------------------------------


async def test_update_applies_at_once_stores_and_echoes_the_change(store):
    settings = _settings(alert_channel_id=ALERT_CHANNEL_ID)
    ctx = _ctx()

    await config_cmd.config_update(ctx, settings, store, [ALERT, str(OTHER_TEXT_ID)], frozenset())

    assert settings.alert_channel_id == OTHER_TEXT_ID
    assert store.rows()[ALERT] == (str(OTHER_TEXT_ID), None, USER_ID)
    assert _reply(ctx) == f"`{ALERT}`: <#{ALERT_CHANNEL_ID}> → <#{OTHER_TEXT_ID}>"


async def test_update_is_seen_by_the_next_command(store):
    """The commands share one Settings, so a new captain role works straight away."""
    settings = _settings()
    await config_cmd.config_update(
        _ctx(admin=True), settings, store, [CAPTAIN, str(OTHER_ROLE_ID)], frozenset()
    )

    old_captain = _ctx(roles=(CAPTAIN_ROLE_ID,))
    await config_cmd.config_print(old_captain, settings, store)
    new_captain = _ctx(roles=(OTHER_ROLE_ID,))
    await config_cmd.config_print(new_captain, settings, store)

    old_captain.send.assert_awaited_once_with(config_cmd.NOT_ALLOWED)
    assert f"`{CAPTAIN}`: @mentor" in _reply(new_captain)


@pytest.mark.parametrize(
    "args",
    [[], [ALERT], [ALERT, "1", "2"], ["DISCORD_CONFIG_BOT_ID", str(OTHER_TEXT_ID)], ["DISCORD_TOKEN", "x"]],
)
async def test_update_typed_wrong_gets_the_usage(store, args):
    settings = _settings()
    ctx = _ctx()

    await config_cmd.config_update(ctx, settings, store, args, frozenset())

    ctx.send.assert_awaited_once_with(config_cmd.usage("!"))
    assert store.rows() == {}


@pytest.mark.parametrize(
    ("name", "raw", "expected"),
    [
        (ALERT, "not-an-id", "숫자 ID 가 아닙니다"),
        (ALERT, str(CAPTAIN_ROLE_ID), "텍스트 채널"),
        (ALERT, str(ANCHOR_CATEGORY_ID), "텍스트 채널"),
        (ALERT, "999", "텍스트 채널"),
        (CAPTAIN, str(ALERT_CHANNEL_ID), "역할"),
        (ANCHOR, str(ALERT_CHANNEL_ID), "카테고리"),
        (GUILD, "999", "서버"),
    ],
)
async def test_update_refuses_an_id_of_the_wrong_kind(store, name, raw, expected):
    """Also for an Administrator: a typo is a typo whoever makes it."""
    settings = _settings()
    ctx = _ctx(admin=True)

    await config_cmd.config_update(ctx, settings, store, [name, raw], frozenset())

    assert expected in _reply(ctx)
    assert store.rows() == {}
    assert settings == _settings()


@pytest.mark.parametrize(
    ("name", "raw", "field", "expected"),
    [
        (ANCHOR, str(ANCHOR_CATEGORY_ID), "anchor_channel_id", ANCHOR_CATEGORY_ID),
        (GUILD, str(GUILD_ID), "guild_id", GUILD_ID),
        (CAPTAIN, str(OTHER_ROLE_ID), "captain_role_id", OTHER_ROLE_ID),
    ],
)
async def test_update_accepts_each_kind(store, name, raw, field, expected):
    settings = _settings(guild_id=None)

    await config_cmd.config_update(_ctx(admin=True), settings, store, [name, raw], frozenset())

    assert getattr(settings, field) == expected


async def test_update_to_the_current_value_changes_nothing(store):
    ctx = _ctx()

    await config_cmd.config_update(ctx, _settings(), store, [CAPTAIN, str(CAPTAIN_ROLE_ID)], frozenset())

    assert _reply(ctx) == f"`{CAPTAIN}`: 이미 @captain 입니다."
    assert store.rows() == {}


async def test_update_of_a_startup_only_key_says_it_needs_a_restart(store):
    ctx = _ctx()

    await config_cmd.config_update(
        ctx, _settings(), store, [BULLETIN, str(OTHER_TEXT_ID)], frozenset({BULLETIN})
    )

    assert config_cmd.RESTART_NEEDED in _reply(ctx)


async def test_update_warns_a_captain_who_gives_away_their_role(store):
    ctx = _ctx()

    await config_cmd.config_update(ctx, _settings(), store, [CAPTAIN, str(OTHER_ROLE_ID)], frozenset())

    assert f"`!config reset {CAPTAIN}`" in _reply(ctx)


async def test_update_warns_a_captain_who_moves_commands_where_they_cannot_see(store):
    ctx = _ctx()

    await config_cmd.config_update(ctx, _settings(), store, [BOT_CHANNEL, str(HIDDEN_TEXT_ID)], frozenset())

    assert f"`!config reset {BOT_CHANNEL}`" in _reply(ctx)


async def test_update_does_not_warn_when_the_captain_keeps_access(store):
    ctx = _ctx()

    await config_cmd.config_update(ctx, _settings(), store, [BOT_CHANNEL, str(OTHER_TEXT_ID)], frozenset())

    assert _reply(ctx) == f"`{BOT_CHANNEL}`: <#{COMMAND_CHANNEL_ID}> → <#{OTHER_TEXT_ID}>"


async def test_update_does_not_warn_an_administrator(store):
    ctx = _ctx(admin=True)

    await config_cmd.config_update(ctx, _settings(), store, [CAPTAIN, str(OTHER_ROLE_ID)], frozenset())

    assert "reset" not in _reply(ctx)


# --- reset -----------------------------------------------------------------


async def _changed(store, settings, changes):
    """Every key seeded from .env as ``settings`` has it, then ``changes`` applied."""
    store.sync_with_env({name: config_cmd.current(settings, name) for name in CONFIG_FIELDS})
    for name, value in changes.items():
        await config_cmd.config_update(_ctx(admin=True), settings, store, [name, value], frozenset())


async def test_reset_one_key_goes_back_to_the_env_value(store):
    settings = _settings(alert_channel_id=ALERT_CHANNEL_ID)
    await _changed(store, settings, {ALERT: str(OTHER_TEXT_ID)})
    ctx = _ctx()

    await config_cmd.config_reset(ctx, settings, store, [ALERT])

    assert settings.alert_channel_id == ALERT_CHANNEL_ID
    assert store.rows()[ALERT] == (str(ALERT_CHANNEL_ID), str(ALERT_CHANNEL_ID), None)
    assert _reply(ctx) == f"`{ALERT}`: <#{OTHER_TEXT_ID}> → <#{ALERT_CHANNEL_ID}>"


async def test_reset_all_resets_every_changed_key_and_lists_each(store):
    settings = _settings(alert_channel_id=ALERT_CHANNEL_ID)
    await _changed(store, settings, {ALERT: str(OTHER_TEXT_ID), CAPTAIN: str(OTHER_ROLE_ID)})
    ctx = _ctx(admin=True)

    await config_cmd.config_reset(ctx, settings, store, ["all"])

    assert (settings.alert_channel_id, settings.captain_role_id) == (ALERT_CHANNEL_ID, CAPTAIN_ROLE_ID)
    assert _reply(ctx).splitlines() == [
        f"`{ALERT}`: <#{OTHER_TEXT_ID}> → <#{ALERT_CHANNEL_ID}>",
        f"`{CAPTAIN}`: @mentor → @captain",
    ]


async def test_reset_of_a_key_that_follows_env_changes_nothing(store):
    store.sync_with_env({ALERT: str(ALERT_CHANNEL_ID)})
    ctx = _ctx()

    await config_cmd.config_reset(ctx, _settings(alert_channel_id=ALERT_CHANNEL_ID), store, [ALERT])

    assert _reply(ctx) == config_cmd.NO_CHANGE


async def test_reset_leaves_a_changed_key_with_no_env_value(store):
    settings = _settings()
    await config_cmd.config_update(_ctx(), settings, store, [ALERT, str(OTHER_TEXT_ID)], frozenset())
    ctx = _ctx()

    await config_cmd.config_reset(ctx, settings, store, ["all"])

    assert settings.alert_channel_id == OTHER_TEXT_ID
    assert "`.env` 값이 없어 그대로 둡니다" in _reply(ctx)


@pytest.mark.parametrize("args", [[], ["ALL"], [ALERT, ALERT], ["DISCORD_CONFIG_BOT_ID"]])
async def test_reset_typed_wrong_gets_the_usage(store, args):
    ctx = _ctx()

    await config_cmd.config_reset(ctx, _settings(), store, args)

    ctx.send.assert_awaited_once_with(config_cmd.usage("!"))


async def test_reset_is_gated_like_the_rest(store):
    ctx = _ctx(roles=())

    await config_cmd.config_reset(ctx, _settings(), store, ["all"])

    ctx.send.assert_awaited_once_with(config_cmd.NOT_ALLOWED)


# --- startup .env report ---------------------------------------------------


def test_env_report_says_what_was_applied_and_what_was_kept():
    changes = [
        EnvChange(ALERT, str(ALERT_CHANNEL_ID), str(OTHER_TEXT_ID), str(OTHER_TEXT_ID), applied=True),
        EnvChange(CAPTAIN, str(CAPTAIN_ROLE_ID), None, None, applied=True),
        EnvChange(
            BOT_CHANNEL, str(COMMAND_CHANNEL_ID), str(OTHER_TEXT_ID), str(HIDDEN_TEXT_ID), applied=False
        ),
        EnvChange(ANCHOR, str(ANCHOR_CATEGORY_ID), None, str(ANCHOR_CATEGORY_ID), applied=False),
    ]

    lines = config_cmd.build_env_report(_guild(), changes, "!").splitlines()

    assert lines[1] == f"ℹ️ `{ALERT}`: <#{ALERT_CHANNEL_ID}> → <#{OTHER_TEXT_ID}> (적용함)"
    assert lines[2] == f"ℹ️ `{CAPTAIN}`: @captain → (설정 안 됨) (적용함)"
    assert lines[3].startswith(f"⚠️ `{BOT_CHANNEL}`: <#{COMMAND_CHANNEL_ID}> → <#{OTHER_TEXT_ID}>.")
    assert f"<#{HIDDEN_TEXT_ID}> 를 계속 씁니다" in lines[3]
    assert lines[4] == f"   `.env` 값을 쓰려면 `!config reset {BOT_CHANNEL}`"
    # Nothing to reset to once .env lost the value, so no hint.
    assert lines[5].startswith(f"⚠️ `{ANCHOR}`")
    assert len(lines) == 6


async def test_env_report_goes_to_the_alert_channel():
    guild = _guild()
    bot = Mock()
    bot.get_guild.return_value = guild
    changes = [EnvChange(ALERT, None, str(ALERT_CHANNEL_ID), str(ALERT_CHANNEL_ID), applied=True)]

    await config_cmd.report_env_changes(bot, _settings(alert_channel_id=ALERT_CHANNEL_ID), changes)

    guild.get_channel(ALERT_CHANNEL_ID).send.assert_awaited_once_with(
        config_cmd.build_env_report(guild, changes, "!"), allowed_mentions=ANY
    )


async def test_env_report_without_an_alert_channel_is_only_logged(caplog):
    bot = Mock()
    bot.get_guild.return_value = _guild()

    await config_cmd.report_env_changes(bot, _settings(), [EnvChange(ALERT, None, "1", "1", True)])

    assert "not posted" in caplog.text
