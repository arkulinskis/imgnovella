"""Shared server helpers: time, permissions, input cleaning, rate limits, app settings.

Every other server module imports this as `from . import common as C`.
Rules every callable follows:
  - check who is calling (C.me() / C.require_user() / C.require_admin()) before touching data
  - return JSON-friendly values only (dicts, lists, str, numbers, bools, None); dates via C.iso()
  - expected problems return C.fail("Message the user can read"); the page shows it
"""
import datetime as dt
import re

import anvil.server
import anvil.users
from anvil.tables import app_tables
import anvil.tables as tables


def now():
    return dt.datetime.now(dt.timezone.utc)


def iso(v):
    """date/datetime -> ISO string (datetimes in UTC), anything else unchanged."""
    if isinstance(v, dt.datetime):
        if v.tzinfo is None:
            v = v.replace(tzinfo=dt.timezone.utc)
        return v.astimezone(dt.timezone.utc).isoformat()
    if isinstance(v, dt.date):
        return v.isoformat()
    return v


def fail(message):
    return {"ok": False, "error": message}


def ok(**data):
    data["ok"] = True
    return data


def text(value, limit=200, multiline=False):
    """Clean user text: str, trimmed, length-capped; single-line unless multiline."""
    s = "" if value is None else str(value)
    s = s.replace("\r\n", "\n").strip()
    if not multiline:
        s = re.sub(r"\s+", " ", s)
    else:
        s = re.sub(r"\n{3,}", "\n\n", s)
    return s[:limit]


def me():
    return anvil.users.get_user()


def require_user():
    u = anvil.users.get_user()
    if u is None:
        raise anvil.server.PermissionDenied("Please sign in first.")
    return u


def is_admin(user):
    return bool(user is not None and user["is_admin"])


def require_admin():
    u = require_user()
    if not is_admin(u):
        raise anvil.server.PermissionDenied("Only admins can do that.")
    return u


def name_of(user):
    if user is None:
        return "Someone"
    return user["display_name"] or (user["email"] or "Someone").split("@")[0].capitalize()


def public_name(user):
    """The name OTHER people see. Only a name the person typed: never one made from their e-mail address."""
    typed = (user["display_name"] or "").strip() if user is not None else ""
    return typed or "An ImgNovella creator"


def row_by_id(table, row_id):
    """get_by_id that returns None for a missing or malformed id (ids come from the browser)."""
    if not isinstance(row_id, str) or not row_id:
        return None
    try:
        return table.get_by_id(row_id)
    except tables.TransactionConflict:
        raise   # inside a transaction: Anvil runs it again
    except Exception:
        return None


def rate_limited(key, limit, seconds):
    """True if this browser session already did `key` `limit` times in the last `seconds`."""
    stamp = now()
    store = "rate_" + key
    recent = [t for t in (anvil.server.session.get(store) or [])
              if (stamp - dt.datetime.fromisoformat(t)).total_seconds() < seconds]
    if len(recent) >= limit:
        return True
    getattr(anvil.server, "session")[store] = recent + [stamp.isoformat()]
    return False


def get_setting(key, default=None):
    row = app_tables.app_settings.get(key=key)
    return default if row is None else row["value"]


def set_setting(key, value):
    row = app_tables.app_settings.get(key=key)
    if row is None:
        app_tables.app_settings.add_row(key=key, value=value)
    else:
        row["value"] = value


# ----------------------------------------------------------------------------------------------- plans
# Free creators: pictures fit in 400 x 600 (either way round), 5 novels, 40 pictures per novel, exports carry
# a small "Made with ImgNovella" credit. Pro (granted by an admin in Admin -> Users): bigger pictures, more of
# everything, a beta link on every novel, and the credit can be turned off. Pro is also what the one-time payment buys
# (lifetime_config.py): one offer, one set of limits. Keep in step with Pages/Pro and lifetime_config.PAID.
PLANS = {
    "free": {"label": "Free", "long": 600, "short": 400, "max_kb": 600, "novels": 5, "images": 40, "branding": True,
             "sound_kb": 1024, "sounds": 10, "beta_links": 1, "beta_notes": 60, "langs": 1, "trailer": False},
    "pro": {"label": "Pro", "long": 1800, "short": 1200, "max_kb": 2500, "novels": 100, "images": 300, "branding": False,
            "sound_kb": 4096, "sounds": 60, "beta_links": 100, "beta_notes": 2000, "langs": 12, "trailer": True},
}


def plan_of(user):
    """"pro" when an admin gave it (users.plan) or the person bought it once (Lifetime.py: only while payments are on).
    With payments off nobody gets Pro by itself: the Free limits apply as they always did."""
    if user is None:
        return "free"
    if user["plan"] == "pro":
        return "pro"
    from . import Lifetime
    s = Lifetime.settings()
    return "pro" if Lifetime.gate_on(s) and Lifetime.unlocked(user, s) else "free"


def limits(user):
    plan = plan_of(user)
    d = dict(PLANS[plan])
    d["plan"] = plan
    return d
