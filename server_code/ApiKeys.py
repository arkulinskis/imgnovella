"""Personal API keys: let a creator's own Claude (the MCP server in McpServer.py, or the HTTP API in ApiRoutes.py)
read their novels and save Claude's versions as new drafts. Pattern from Prepsto's ApiKeys, made simpler.

Security model:
  - A key is "ink_" + 40 random letters and digits (about 238 bits) from the operating system's secure random source.
    Only its SHA-256 fingerprint and first 12 characters are stored; the full key is shown once, when it's made.
  - A key acts as the creator who made it and only ever sees that creator's own novels. A disabled account stops it.
  - "Read only" keys can't save anything. Saving never overwrites the creator's work: Claude's version is a new
    draft (ClaudeKit.save_from_claude); only an unpublished Claude draft may be updated in place.
  - Rate limit RATE requests per WINDOW seconds per key; keys can be revoked at any time on the #claude page.
"""
import hashlib
import random

import anvil.server
from anvil.tables import app_tables
import anvil.tables as tables

from . import common as C

PREFIX = "ink_"
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
MAX_KEYS = 5
RATE, WINDOW = 300, 600  # requests per key per 10 minutes
_rng = random.SystemRandom()


def fingerprint(key):
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def new_key():
    return PREFIX + "".join(_rng.choice(ALPHABET) for _ in range(40))


def key_dict(k):
    return {"id": k.get_id(), "name": k["name"], "prefix": k["prefix"], "can_write": bool(k["can_write"]),
            "created": C.iso(k["created"]), "last_used": C.iso(k["last_used"]), "uses": int(k["uses"] or 0),
            "revoked": C.iso(k["revoked"]), "active": k["revoked"] is None}


@anvil.server.callable(require_user=True)
def list_api_keys():
    me = C.require_user()
    keys = list(app_tables.api_keys.search(tables.order_by("created", ascending=False), owner=me))
    return C.ok(keys=[key_dict(k) for k in keys], max_keys=MAX_KEYS, origin=api_origin())


@anvil.server.callable(require_user=True)
def create_api_key(name, can_write=True):
    """Make a key. The reply is the only time the full key is ever shown."""
    me = C.require_user()
    name = C.text(name, 60)
    if len(name) < 2:
        return C.fail('Give the key a name you\'ll recognise, like "Claude on my laptop".')
    if len([k for k in app_tables.api_keys.search(owner=me) if k["revoked"] is None]) >= MAX_KEYS:
        return C.fail("You already have %d active keys. Revoke one you don't use first." % MAX_KEYS)
    if C.rate_limited("api_key", 20, 3600):
        return C.fail("That's a lot of new keys in one hour. Please try again later.")
    key = new_key()
    row = app_tables.api_keys.add_row(owner=me, name=name, prefix=key[:12], hash=fingerprint(key), can_write=bool(can_write),
                                      created=C.now(), last_used=None, uses=0, revoked=None, window_start=None, window_count=0)
    return C.ok(key=key, api_key=key_dict(row), origin=api_origin())


@anvil.server.callable(require_user=True)
def revoke_api_key(key_id):
    me = C.require_user()
    k = C.row_by_id(app_tables.api_keys, key_id)
    if k is None or k["owner"] != me:
        return C.fail("That key doesn't exist (any more).")
    if k["revoked"] is None:
        k["revoked"] = C.now()
    return C.ok(api_key=key_dict(k))


def api_origin():
    """Where the endpoints answer, e.g. https://imgnovella.arvifun.com/_/api."""
    try:
        return str(anvil.server.get_api_origin()).rstrip("/")
    except Exception as e:  # no request context (tests): the public address
        print("api origin: %r" % (e,))
        return "https://imgnovella.arvifun.com/_/api"


def authenticate(token):
    """(key row, user row, None) for a working key, or (None, None, (status, message))."""
    token = (token or "").strip()
    if not token.startswith(PREFIX) or len(token) != len(PREFIX) + 40:
        return None, None, (401, "This needs your ImgNovella API key (ink_...). Make one on the Claude page: Profile -> Claude & API.")
    k = app_tables.api_keys.get(hash=fingerprint(token))
    if k is None:
        return None, None, (401, "That API key isn't valid. Check it, or make a new one on the Claude page.")
    if k["revoked"] is not None:
        return None, None, (401, "This API key was revoked. Make a new one on the Claude page.")
    u = k["owner"]
    if u is None or u["enabled"] is False:
        return None, None, (403, "The account this key belongs to is disabled.")
    now = C.now()
    start, count = k["window_start"], int(k["window_count"] or 0)
    if start is None or (now - start).total_seconds() >= WINDOW:
        start, count = now, 0
    if count >= RATE:
        return None, None, (429, "Too many requests with this key. Wait a few minutes and try again.")
    k.update(window_start=start, window_count=count + 1, last_used=now, uses=int(k["uses"] or 0) + 1)
    return k, u, None

