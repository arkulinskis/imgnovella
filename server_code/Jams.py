"""Jam mode: write a small novel in 48 hours, alone or with friends.

Anybody signed in can start one; it is theirs, not an official event (the page says who set it up). A jam is a name, an
optional theme (hidden until it starts), a start and an end exactly 48 hours later. The clock is the server's: jam_get
sends its own time, and a start time travels as UTC. People join with the link, pick starter scenes and get a normal draft
novel; "Publish my entry" is the ordinary publish_story, so plan limits, reports and take-downs work as everywhere.
Tables: jams, jam_entries (new 2026-12-26; ready() is False until the schema is accepted).
"""
import datetime as dt
import re
import secrets

import anvil.server
import anvil.tables as tables
from anvil.tables import app_tables

from . import common as C
from . import JamStarters
from . import Stories

HOURS = 48
CODE = re.compile(r"^[a-z0-9]{8}$")
NOT_READY = "Jam mode isn't switched on for this site yet. Please try again later."


def ready():
    try:
        return app_tables.jams is not None and app_tables.jam_entries is not None
    except Exception as e:
        print("jams: %r" % (e,))
        return False


def _jam(code):
    return app_tables.jams.get(code=code) if ready() and isinstance(code, str) and CODE.match(code) else None


def _when(v):
    try:
        t = dt.datetime.fromisoformat(str(v).replace("Z", "+00:00"))
    except ValueError:
        return None
    return t.astimezone(dt.timezone.utc) if t.tzinfo is not None else None


def phase(j, now=None):
    now = now or C.now()
    return "before" if now < j["starts"] else "on" if now < j["ends"] else "over"


def remove_for(r):
    if ready():
        for x in app_tables.jam_entries.search(story=r):
            x["story"] = None


def published(r):
    """Stories.publish_story calls this: the moment an entry went out (the first time only)."""
    if ready():
        for x in app_tables.jam_entries.search(story=r):
            if x["published"] is None:
                x["published"] = C.now()


def view(j, me):
    ph, entries, mine = phase(j), [], None
    rows = list(app_tables.jam_entries.search(tables.order_by("joined"), jam=j))
    for x in rows:
        r = x["story"]
        if me is not None and x["user"] == me:
            mine = {"joined": C.iso(x["joined"]), "published": C.iso(x["published"]),
                    "story": {"id": r.get_id(), "title": r["title"], "slug": r["slug"], "status": r["status"], "stats": r["stats"] or {}} if r is not None else None}
        if r is not None and r["status"] == "public" and r["published"] and not r["hidden"]:
            c = Stories.card(r)
            entries.append({"slug": c["slug"], "title": c["title"], "author": c["author"], "cover": c["cover"], "minutes": (c["stats"] or {}).get("minutes"),
                            "at": C.iso(x["published"]), "late": bool(x["published"] and x["published"] > j["ends"])})
    own = me is not None and j["owner"] == me
    return {"code": j["code"], "name": j["name"], "theme": (j["theme"] or "") if ph != "before" or own else "", "secret": bool(j["theme"]) and ph == "before",
            "starts": C.iso(j["starts"]), "ends": C.iso(j["ends"]), "now": C.iso(C.now()), "phase": ph, "by": C.public_name(j["owner"]), "own": own,
            "people": len(rows), "entries": entries, "mine": mine, "starters": JamStarters.menu(), "genres": Stories.GENRES, "ratings": Stories.RATINGS}


@anvil.server.callable
def jam_get(code):
    j = _jam(code)
    if j is None:
        return C.fail("This jam doesn't exist (or was deleted)." if ready() else NOT_READY)
    return C.ok(jam=view(j, C.me()))


@anvil.server.callable(require_user=True)
def jam_create(name, theme="", starts=None):
    """starts: an ISO time with its offset, or None for right now. At most 60 days ahead."""
    me = C.require_user()
    if not ready():
        return C.fail(NOT_READY)
    name = C.text(name, 60)
    if len(name) < 2:
        return C.fail("Give your jam a name (at least 2 characters).")
    now = C.now()
    at = _when(starts) if starts else now
    if at is None:
        return C.fail("That start time isn't one we can read. Pick a day and a time.")
    if at < now - dt.timedelta(minutes=5):
        return C.fail("That start time is in the past.")
    if at > now + dt.timedelta(days=60):
        return C.fail("Pick a start within the next 60 days.")
    if C.rate_limited("jam_create", 6, 3600) or len(app_tables.jams.search(owner=me)) >= 40:
        return C.fail("That's a lot of jams. Please delete one, or try again later.")
    at = max(at, now)
    j = app_tables.jams.add_row(code="".join(secrets.choice("abcdefghjkmnpqrstuvwxyz23456789") for _ in range(8)), owner=me, name=name, theme=C.text(theme, 120),
                                starts=at, ends=at + dt.timedelta(hours=HOURS), people=0, created=now)
    return C.ok(jam=view(j, me))


@anvil.server.callable(require_user=True)
def jam_delete(code):
    me = C.require_user()
    j = _jam(code)
    if j is None:
        return C.ok()   # already gone
    if j["owner"] != me and not C.is_admin(me):
        return C.fail("Only the person who set up this jam can delete it.")
    for x in app_tables.jam_entries.search(jam=j):
        x.delete()
    j.delete()
    return C.ok()


@anvil.server.callable(require_user=True)
def jam_join(code, starter, title, genre):
    """A new draft with starter scenes, entered in this jam. One entry per person."""
    me = C.require_user()
    j = _jam(code)
    if j is None:
        return C.fail("This jam doesn't exist (or was deleted).")
    ph = phase(j)
    if ph != "on":
        return C.fail("The jam hasn't started yet." if ph == "before" else "This jam is over. You can still start one of your own.")
    title = C.text(title, 80)
    if len(title) < 2:
        return C.fail("Give your entry a working title (at least 2 characters). You can change it any time.")
    if genre not in Stories.GENRES:
        return C.fail("Pick a genre, so you can publish with one tap later.")
    lim = C.limits(me)
    if len(app_tables.stories.search(owner=me)) >= lim["novels"]:
        return C.fail("You have %d novels, the most on the %s plan. Delete one, or go Pro for more." % (lim["novels"], lim["label"]))
    if C.rate_limited("create_story", 20, 3600):
        return C.fail("That's a lot of new novels in one hour. Please try again later.")
    old = _enter(j.get_id(), me)
    if old is not None:
        if old["story"] is not None:
            return C.fail("You already have an entry in this jam.")
        if (C.now() - old["joined"]).total_seconds() < 60:
            return C.fail("Your entry is being set up. Reload the page in a moment.")   # a second tap or window
        entry = old
    else:
        entry = next(x for x in app_tables.jam_entries.search(jam=j, user=me))
    r = Stories._new_row(me, title, Stories.clean_story(JamStarters.build(starter)), "auto")
    r["genre"] = genre
    entry.update(story=r, published=None)
    return C.ok(story_id=r.get_id(), jam=view(j, me))


@tables.in_transaction
def _enter(jid, me):
    """Take this person's seat. Every join writes the jam's own row, so two taps at once can't make two entries."""
    j = app_tables.jams.get_by_id(jid)
    if j is None:
        return None
    rows = list(app_tables.jam_entries.search(jam=j, user=me))
    if rows:
        return rows[0]
    j["people"] = int(j["people"] or 0) + 1
    app_tables.jam_entries.add_row(jam=j, user=me, story=None, joined=C.now(), published=None)
    return None


@anvil.server.callable(require_user=True)
def jam_publish(code):
    """One tap: publish my entry's current draft for everyone."""
    me = C.require_user()
    j = _jam(code)
    rows = list(app_tables.jam_entries.search(jam=j, user=me)) if j is not None else []
    r = rows[0]["story"] if rows else None
    if r is None:
        return C.fail("You have no entry in this jam yet.")
    problems = [p for p in Stories.NovellaScript.check(r["data"] or {}) if p["lvl"] == "error"]
    if problems:
        return C.fail("Readers would get stuck: %s Fix it in the editor, then publish." % problems[0]["msg"])
    res = Stories.publish_story(r.get_id(), "public")
    return C.ok(jam=view(j, me)) if res.get("ok") else res


@anvil.server.callable(require_user=True)
def my_jams():
    """Jams I set up or joined, newest first, for the Jam page."""
    me = C.require_user()
    if not ready():
        return C.ok(jams=[], now=C.iso(C.now()))
    seen, out = set(), []
    for j in list(app_tables.jams.search(owner=me)) + [x["jam"] for x in app_tables.jam_entries.search(user=me)]:
        if j is not None and j["code"] not in seen:
            seen.add(j["code"])
            out.append({"code": j["code"], "name": j["name"], "starts": C.iso(j["starts"]), "ends": C.iso(j["ends"]), "phase": phase(j), "own": j["owner"] == me})
    return C.ok(jams=sorted(out, key=lambda x: x["starts"], reverse=True)[:40], now=C.iso(C.now()))
