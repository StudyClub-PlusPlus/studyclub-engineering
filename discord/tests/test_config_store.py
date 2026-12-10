import pytest

from app.config import Settings
from app.config_store import ConfigStore, Entry, EnvChange
from app.main import apply_config_store

ALERT = "DISCORD_CONFIG_ALERT_CHANNEL_ID"
GUILD = "DISCORD_CONFIG_GUILD_ID"
OLD = "300000000000000001"
NEW = "300000000000000002"
MINE = "300000000000000003"
USER_ID = 327394882193883136


@pytest.fixture
def store(tmp_path) -> ConfigStore:
    return ConfigStore(str(tmp_path / "discord.sqlite3"))


# --- sync_with_env: one test per row of the startup table ------------------


def test_sync_seeds_a_key_from_env(store):
    assert store.sync_with_env({ALERT: OLD}) == []

    assert store.rows() == {ALERT: Entry(OLD, OLD, None)}


@pytest.mark.parametrize("raw", ["", "   "])
def test_sync_skips_an_empty_env_value(store, raw):
    """An empty row would block a value added to .env later."""
    store.sync_with_env({ALERT: raw})

    assert store.rows() == {}


def test_sync_ignores_keys_outside_the_configurable_ones(store):
    store.sync_with_env({"DISCORD_CONFIG_BOT_ID": OLD, "DISCORD_TOKEN": "secret"})

    assert store.rows() == {}


def test_sync_leaves_an_unchanged_env_alone(store):
    store.sync_with_env({ALERT: OLD})
    store.set(ALERT, MINE, USER_ID)

    assert store.sync_with_env({ALERT: OLD}) == []
    assert store.rows() == {ALERT: Entry(MINE, OLD, USER_ID)}


def test_sync_applies_an_env_change_to_a_key_that_follows_env(store):
    store.sync_with_env({ALERT: OLD})

    changes = store.sync_with_env({ALERT: NEW})

    assert changes == [EnvChange(ALERT, OLD, NEW, NEW, applied=True)]
    assert store.rows() == {ALERT: Entry(NEW, NEW, None)}


def test_sync_unsets_a_key_that_follows_env_when_env_drops_it(store):
    store.sync_with_env({ALERT: OLD})

    changes = store.sync_with_env({})

    assert changes == [EnvChange(ALERT, OLD, None, None, applied=True)]
    assert store.rows() == {}


def test_sync_keeps_a_captains_value_and_moves_only_the_reset_target(store):
    store.sync_with_env({ALERT: OLD})
    store.set(ALERT, MINE, USER_ID)

    changes = store.sync_with_env({ALERT: NEW})

    assert changes == [EnvChange(ALERT, OLD, NEW, MINE, applied=False)]
    assert store.rows() == {ALERT: Entry(MINE, NEW, USER_ID)}


def test_sync_keeps_a_captains_value_when_env_drops_it(store):
    store.sync_with_env({ALERT: OLD})
    store.set(ALERT, MINE, USER_ID)

    changes = store.sync_with_env({})

    assert changes == [EnvChange(ALERT, OLD, None, MINE, applied=False)]
    assert store.rows() == {ALERT: Entry(MINE, None, USER_ID)}


def test_sync_reports_each_env_change_once(store):
    store.sync_with_env({ALERT: OLD})
    store.set(ALERT, MINE, USER_ID)
    store.sync_with_env({ALERT: NEW})

    assert store.sync_with_env({ALERT: NEW}) == []


def test_sync_quietly_follows_env_again_when_env_catches_up_with_the_captain(store):
    store.sync_with_env({ALERT: OLD})
    store.set(ALERT, MINE, USER_ID)

    assert store.sync_with_env({ALERT: MINE}) == []
    assert store.rows() == {ALERT: Entry(MINE, MINE, None)}


# --- set / reset -----------------------------------------------------------


def test_set_a_key_env_never_had(store):
    store.set(ALERT, MINE, USER_ID)

    assert store.rows() == {ALERT: Entry(MINE, None, USER_ID)}


def test_reset_goes_back_to_the_env_value_and_follows_env_again(store):
    store.sync_with_env({ALERT: OLD})
    store.set(ALERT, MINE, USER_ID)

    store.reset(ALERT)

    assert store.rows() == {ALERT: Entry(OLD, OLD, None)}


def test_reset_leaves_a_key_with_no_env_value(store):
    store.set(ALERT, MINE, USER_ID)

    store.reset(ALERT)

    assert store.rows() == {ALERT: Entry(MINE, None, USER_ID)}


# --- apply_config_store (startup) ------------------------------------------


def test_startup_runs_on_the_stored_value_not_env(store, monkeypatch):
    """After a restart the captain's change wins over .env."""
    store.sync_with_env({ALERT: OLD})
    store.set(ALERT, MINE, USER_ID)
    monkeypatch.setenv(ALERT, OLD)
    settings = Settings(alert_channel_id=int(OLD))

    assert apply_config_store(settings, store) == []
    assert settings.alert_channel_id == int(MINE)


def test_startup_returns_the_env_changes_for_the_alert(store, monkeypatch):
    store.sync_with_env({ALERT: OLD})
    monkeypatch.setenv(ALERT, NEW)
    monkeypatch.delenv(GUILD, raising=False)
    settings = Settings(alert_channel_id=int(NEW))

    assert apply_config_store(settings, store) == [EnvChange(ALERT, OLD, NEW, NEW, applied=True)]
    assert settings.alert_channel_id == int(NEW)
