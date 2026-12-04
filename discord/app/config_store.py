"""Runtime DISCORD_CONFIG_* values in SQLite, so ``!config update`` survives a restart.

One row per key in :data:`app.config.CONFIG_FIELDS`. ``value`` is what the bot
uses; ``default_value`` is the ``.env`` value seen at the last startup, which is
both what ``!config reset`` goes back to and how a later startup notices that
``.env`` changed. ``updated_by`` says whose value it is: ``NULL`` while the key
follows ``.env``, a Discord user ID once a captain has changed it.

A key with no row is unset -- ``.env`` had no value for it and nobody has set one.

Timestamps go in as ISO8601 UTC, like the other tables in this file.
"""

from __future__ import annotations

import datetime
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Mapping, NamedTuple

from app.config import CONFIG_FIELDS


class Entry(NamedTuple):
    """One key's row."""

    value: str
    # None when .env has no value for the key, so there is nothing to reset to.
    default_value: str | None
    # None while the key follows .env.
    updated_by: int | None


class EnvChange(NamedTuple):
    """A key whose ``.env`` value differs from the one seen at the last startup."""

    name: str
    old_default: str | None
    new_default: str | None
    # What the bot uses now; None means unset.
    value: str | None
    # True: the key followed .env, so the new value was taken. False: a captain
    # had changed it, so their value was kept.
    applied: bool


def _now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


class ConfigStore:
    """The ``config_setting`` table: one row per DISCORD_CONFIG_* key in use."""

    def __init__(self, path: str) -> None:
        self._path = Path(path)

    def _connect(self) -> sqlite3.Connection:
        # Created on first use, so building the bot never touches the disk.
        self._path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(self._path)
        conn.execute(
            "CREATE TABLE IF NOT EXISTS config_setting ("
            " name TEXT PRIMARY KEY,"
            " value TEXT NOT NULL,"
            " default_value TEXT,"
            " updated_at TEXT NOT NULL,"
            " updated_by INTEGER)"
        )
        return conn

    def rows(self) -> dict[str, Entry]:
        """Every row, by key name."""
        with closing(self._connect()) as conn:
            return {
                name: Entry(value, default_value, updated_by)
                for name, value, default_value, updated_by in conn.execute(
                    "SELECT name, value, default_value, updated_by FROM config_setting"
                )
            }

    def sync_with_env(self, env: Mapping[str, str]) -> list[EnvChange]:
        """Bring the table in line with ``env`` at startup; return what changed.

        - No row: seeded from ``env``, unless ``env`` is empty for it -- an empty
          row would block a value added to ``.env`` later.
        - ``env`` unchanged since the last startup: left alone.
        - Following ``.env``: takes the new value, or loses its row when the new
          value is empty.
        - Changed by a captain: keeps its value; only the reset target moves.
          If the new ``.env`` value is the one already in use, the key simply
          goes back to following ``.env`` -- there is nothing to warn about.

        The reset target moves in every case, so each ``.env`` change is
        reported once rather than on every restart.
        """
        rows = self.rows()
        changes: list[EnvChange] = []
        now = _now()
        with closing(self._connect()) as conn, conn:
            for name in CONFIG_FIELDS:
                new = env.get(name, "").strip() or None
                row = rows.get(name)
                if row is None:
                    if new is not None:
                        conn.execute(
                            "INSERT INTO config_setting (name, value, default_value, updated_at)"
                            " VALUES (?, ?, ?, ?)",
                            (name, new, new, now),
                        )
                    continue
                if new == row.default_value:
                    continue
                if row.updated_by is None or new == row.value:
                    if new is None:
                        conn.execute("DELETE FROM config_setting WHERE name = ?", (name,))
                    else:
                        conn.execute(
                            "UPDATE config_setting SET value = ?, default_value = ?,"
                            " updated_at = ?, updated_by = NULL WHERE name = ?",
                            (new, new, now, name),
                        )
                    if row.updated_by is None:
                        changes.append(EnvChange(name, row.default_value, new, new, applied=True))
                else:
                    conn.execute(
                        "UPDATE config_setting SET default_value = ? WHERE name = ?", (new, name)
                    )
                    changes.append(EnvChange(name, row.default_value, new, row.value, applied=False))
        return changes

    def set(self, name: str, value: str, user_id: int) -> None:
        """Store a captain's ``value`` for ``name``, keeping its reset target."""
        with closing(self._connect()) as conn, conn:
            conn.execute(
                "INSERT INTO config_setting (name, value, updated_at, updated_by) VALUES (?, ?, ?, ?)"
                " ON CONFLICT(name) DO UPDATE SET"
                " value = excluded.value, updated_at = excluded.updated_at,"
                " updated_by = excluded.updated_by",
                (name, value, _now(), user_id),
            )

    def reset(self, name: str) -> None:
        """Put ``name`` back on its ``.env`` value; a key with none is left alone."""
        with closing(self._connect()) as conn, conn:
            conn.execute(
                "UPDATE config_setting SET value = default_value, updated_at = ?, updated_by = NULL"
                " WHERE name = ? AND default_value IS NOT NULL",
                (_now(), name),
            )
