import logging
from unittest.mock import AsyncMock, Mock

import discord
from fastapi.testclient import TestClient

from app.api.server import create_app
from app.config import Settings

GUILD_ID = 100000000000000001
USER_ID = "327394882193883136"
API_KEY = "test-api-key"
HEADERS = {"X-API-Key": API_KEY, "X-Discord-User-ID": USER_ID}
PATH = f"/api/v1/members/{USER_ID}"


def _bot(response=None, error=None) -> Mock:
    guild = Mock(id=GUILD_ID)
    bot = Mock()
    bot.is_ready.return_value = True
    bot.get_guild.side_effect = lambda gid: guild if gid == GUILD_ID else None
    bot.http.request = AsyncMock(return_value=response, side_effect=error)
    return bot


def _client(bot, tmp_path) -> TestClient:
    settings = Settings(guild_id=GUILD_ID, api_key=API_KEY, db_path=str(tmp_path / "d.sqlite3"))
    return TestClient(create_app(settings, bot))


def _error(cls, status, code):
    return cls(Mock(status=status, reason="x"), {"code": code, "message": "x"})


def test_new_member_is_joined(tmp_path):
    bot = _bot(response={"user": {"id": USER_ID}})
    res = _client(bot, tmp_path).put(PATH, json={"accessToken": "tok"}, headers=HEADERS)

    assert res.status_code == 200
    assert res.json() == {"joined": True}
    route = bot.http.request.call_args.args[0]
    assert route.method == "PUT"
    assert route.path == "/guilds/{guild_id}/members/{user_id}"
    assert bot.http.request.call_args.kwargs["json"] == {"access_token": "tok"}


def test_existing_member_is_not_joined(tmp_path):
    res = _client(_bot(response=""), tmp_path).put(PATH, json={"accessToken": "tok"}, headers=HEADERS)

    assert res.json() == {"joined": False}


def test_banned_user_is_409_with_reason(tmp_path):
    bot = _bot(error=_error(discord.Forbidden, 403, 40007))
    res = _client(bot, tmp_path).put(PATH, json={"accessToken": "tok"}, headers=HEADERS)

    assert res.status_code == 409
    assert res.json()["detail"] == "BANNED"


def test_too_many_guilds_is_409_with_reason(tmp_path):
    bot = _bot(error=_error(discord.HTTPException, 400, 30001))
    res = _client(bot, tmp_path).put(PATH, json={"accessToken": "tok"}, headers=HEADERS)

    assert res.json()["detail"] == "TOO_MANY_GUILDS"


def test_requires_api_key(tmp_path):
    res = _client(_bot(), tmp_path).put(PATH, json={"accessToken": "tok"}, headers={"X-Discord-User-ID": USER_ID})

    assert res.status_code in (401, 403)


NICK_PATH = f"/api/v1/members/{USER_ID}/nickname"
NICK_HEADERS = {**HEADERS, "Idempotency-Key": "9f1c2b3e-7a54-4d61-9c88-0f2b6d5e41aa"}


def _nick_bot(*, cached=True, fetch_error=None, edit_error=None):
    """A bot whose guild holds the target member, in the cache or only on Discord."""
    member = Mock(id=int(USER_ID), edit=AsyncMock(side_effect=edit_error))
    guild = Mock(id=GUILD_ID)
    guild.get_member.return_value = member if cached else None
    guild.fetch_member = AsyncMock(return_value=member, side_effect=fetch_error)
    bot = Mock()
    bot.is_ready.return_value = True
    bot.get_guild.side_effect = lambda gid: guild if gid == GUILD_ID else None
    return bot, guild, member


def _set_nick(client, nickname="홍길동/SWE/서울/백엔드", headers=NICK_HEADERS):
    return client.put(NICK_PATH, json={"nickname": nickname}, headers=headers)


def test_nickname_is_set_on_a_cached_member(tmp_path):
    bot, guild, member = _nick_bot()
    res = _set_nick(_client(bot, tmp_path))

    assert res.status_code == 204
    member.edit.assert_awaited_once_with(nick="홍길동/SWE/서울/백엔드")
    guild.fetch_member.assert_not_awaited()


def test_nickname_fetches_a_member_the_cache_missed(tmp_path):
    bot, guild, member = _nick_bot(cached=False)
    res = _set_nick(_client(bot, tmp_path))

    assert res.status_code == 204
    guild.fetch_member.assert_awaited_once_with(int(USER_ID))
    member.edit.assert_awaited_once_with(nick="홍길동/SWE/서울/백엔드")


def test_nickname_is_trimmed(tmp_path):
    bot, _, member = _nick_bot()
    _set_nick(_client(bot, tmp_path), "  홍길동/SWE  ")

    member.edit.assert_awaited_once_with(nick="홍길동/SWE")


def test_nickname_of_32_characters_is_accepted(tmp_path):
    bot, _, member = _nick_bot()
    res = _set_nick(_client(bot, tmp_path), "가" * 32)

    assert res.status_code == 204
    member.edit.assert_awaited_once_with(nick="가" * 32)


def test_nickname_over_32_characters_is_400_before_discord(tmp_path):
    bot, _, member = _nick_bot()
    res = _set_nick(_client(bot, tmp_path), "가" * 33)

    assert res.status_code == 400
    member.edit.assert_not_awaited()


def test_nickname_of_32_characters_inside_whitespace_is_accepted(tmp_path):
    bot, _, member = _nick_bot()
    res = _set_nick(_client(bot, tmp_path), " " + "a" * 32 + " ")

    assert res.status_code == 204
    member.edit.assert_awaited_once_with(nick="a" * 32)


def test_blank_nickname_is_400(tmp_path):
    bot, _, member = _nick_bot()
    client = _client(bot, tmp_path)

    assert _set_nick(client, "").status_code == 400
    assert _set_nick(client, "   ").status_code == 400
    assert client.put(NICK_PATH, json={"nickname": None}, headers=NICK_HEADERS).status_code == 400
    assert client.put(NICK_PATH, json={}, headers=NICK_HEADERS).status_code == 400
    member.edit.assert_not_awaited()


def test_nickname_of_user_outside_the_guild_is_409(tmp_path):
    bot, _, _ = _nick_bot(cached=False, fetch_error=_error(discord.NotFound, 404, 10007))
    res = _set_nick(_client(bot, tmp_path))

    assert res.status_code == 409
    assert res.json()["detail"] == "NOT_IN_GUILD"


def test_nickname_the_bot_may_not_change_is_409(tmp_path):
    bot, _, _ = _nick_bot(edit_error=_error(discord.Forbidden, 403, 50013))
    res = _set_nick(_client(bot, tmp_path))

    assert res.status_code == 409
    assert res.json()["detail"] == "MISSING_PERMISSION"


def test_nickname_discord_refuses_as_invalid_is_400(tmp_path):
    bot, _, _ = _nick_bot(edit_error=_error(discord.HTTPException, 400, 50035))
    res = _set_nick(_client(bot, tmp_path))

    assert res.status_code == 400
    assert res.json()["detail"] == "INVALID_NICKNAME"


def test_nickname_other_discord_failure_is_409(tmp_path):
    bot, _, _ = _nick_bot(edit_error=_error(discord.HTTPException, 500, 0))
    res = _set_nick(_client(bot, tmp_path))

    assert res.status_code == 409
    assert res.json()["detail"] == "DISCORD_REJECTED"


def test_nickname_lost_connection_is_502(tmp_path):
    bot, _, _ = _nick_bot(edit_error=OSError("connection reset"))
    res = _set_nick(_client(bot, tmp_path))

    assert res.status_code == 502


def test_nickname_is_not_logged(tmp_path, caplog):
    caplog.set_level(logging.INFO)
    bot, _, _ = _nick_bot(edit_error=_error(discord.Forbidden, 403, 50013))
    _set_nick(_client(bot, tmp_path))
    _set_nick(_client(_nick_bot()[0], tmp_path))

    assert USER_ID in caplog.text
    assert "홍길동" not in caplog.text


def test_nickname_requires_idempotency_key(tmp_path):
    bot, _, member = _nick_bot()
    res = _set_nick(_client(bot, tmp_path), headers=HEADERS)

    assert res.status_code == 400
    member.edit.assert_not_awaited()


def test_nickname_requires_api_key(tmp_path):
    bot, _, member = _nick_bot()
    headers = {k: v for k, v in NICK_HEADERS.items() if k != "X-API-Key"}
    res = _set_nick(_client(bot, tmp_path), headers=headers)

    assert res.status_code == 401
    member.edit.assert_not_awaited()
