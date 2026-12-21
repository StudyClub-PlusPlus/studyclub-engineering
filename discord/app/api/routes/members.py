"""Add a user to the guild with their own OAuth2 access token (add-guild-member),
and set a member's server nickname (set-member-nickname).

The backend calls add-guild-member while linking an account: the user granted
the ``guilds.join`` scope, so the bot can put them in the guild in the same step
instead of sending them to an invite link first. The access token is passed
through once and never stored or logged.

The website owns the nickname: set-member-nickname copies it to Discord, and a
rename made in Discord is never read back.
"""

from __future__ import annotations

import logging
from typing import Annotated

import discord
from discord.http import Route
from fastapi import APIRouter, Depends, HTTPException, Path, Request, Response
from pydantic import BaseModel, Field, StringConstraints

from app.api.guild import resolve_guild
from app.api.headers import discord_user_id, idempotency_key, require_api_key
from app.api.routes.roles import UNKNOWN_MEMBER

logger = logging.getLogger(__name__)

router = APIRouter(
    tags=["members"], dependencies=[Depends(require_api_key), Depends(discord_user_id)]
)

# Discord JSON error codes this endpoint tells apart.
BANNED = 40007
TOO_MANY_GUILDS = 30001
INVALID_ACCESS_TOKEN = 50025
INVALID_FORM_BODY = 50035

# Discord's own limit on a server nickname.
MAX_NICKNAME = 32


class AddMemberRequest(BaseModel):
    accessToken: str = Field(min_length=1)


class SetNicknameRequest(BaseModel):
    # Whitespace is stripped before the length is checked.
    nickname: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_NICKNAME)
    ]


def _reason(error: discord.HTTPException) -> str:
    if error.code == BANNED:
        return "BANNED"
    if error.code == TOO_MANY_GUILDS:
        return "TOO_MANY_GUILDS"
    if error.code == INVALID_ACCESS_TOKEN:
        return "INVALID_ACCESS_TOKEN"
    if isinstance(error, discord.Forbidden):
        return "MISSING_PERMISSION"
    return "DISCORD_REJECTED"


@router.put("/members/{discordUserId}")
async def add_guild_member(
    request: Request,
    body: AddMemberRequest,
    discordUserId: str = Path(pattern=r"^[0-9]{17,20}$"),
) -> dict:
    """Put the user in the guild. ``joined`` is false when they were already in it.

    A guild with membership screening keeps the new member pending until they
    accept the rules in Discord; that is Discord's step, not this one.
    """
    guild = resolve_guild(request)
    bot = request.app.state.bot
    route = Route(
        "PUT", "/guilds/{guild_id}/members/{user_id}", guild_id=guild.id, user_id=int(discordUserId)
    )
    try:
        data = await bot.http.request(route, json={"access_token": body.accessToken})
    except discord.HTTPException as error:
        reason = _reason(error)
        logger.warning("add-guild-member user %s: %s (%s)", discordUserId, reason, error.status)
        raise HTTPException(status_code=409, detail=reason) from None
    # 201 carries the new member; 204 (already a member) has no body.
    joined = bool(data)
    logger.info("add-guild-member user %s: joined=%s", discordUserId, joined)
    return {"joined": joined}


@router.put("/members/{discordUserId}/nickname", status_code=204)
async def set_member_nickname(
    request: Request,
    body: SetNicknameRequest,
    discordUserId: str = Path(pattern=r"^[0-9]{17,20}$"),
    key: str = Depends(idempotency_key),
) -> Response:
    """Set the member's server nickname to the website's value.

    Only the user ID is logged: the nickname can carry a real name.
    """
    guild = resolve_guild(request)
    user_id = int(discordUserId)
    try:
        member = guild.get_member(user_id) or await guild.fetch_member(user_id)
        await member.edit(nick=body.nickname)
    except discord.HTTPException as error:
        status = 409
        if error.code == UNKNOWN_MEMBER:
            reason = "NOT_IN_GUILD"
        elif error.code == INVALID_FORM_BODY:
            # Discord can count a character differently from len(), e.g. some emoji.
            status, reason = 400, "INVALID_NICKNAME"
        else:
            reason = _reason(error)
        logger.warning(
            "set-member-nickname %s user %s: %s (%s)", key, discordUserId, reason, error.status
        )
        raise HTTPException(status_code=status, detail=reason) from None
    except Exception as exc:
        # The connection itself; setting the same nickname again is safe.
        logger.exception("set-member-nickname %s user %s: lost discord: %s", key, discordUserId, exc)
        raise HTTPException(status_code=502, detail="discord did not answer") from None
    logger.info("set-member-nickname %s user %s: done", key, discordUserId)
    return Response(status_code=204)
