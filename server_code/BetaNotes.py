"""Beta readers: a private link to the current draft, where people without an account pin notes to the exact line.

The creator opens the link in the editor's Notes tab (one secret token per novel, in the table beta_links; closing it
stops the link at once, "New link" makes the old one useless). A beta reader opens #beta/<token>, plays the DRAFT and
sends notes: {kind, text, name (optional), scene, line key, the line itself}. Only the creator (and admins) sees them.
Notes are strangers' text: stored raw and short, always escaped when shown. The page carries "Report this novel", and a
novel an admin took down can't be opened by a beta link either.

Limits: PLANS in common.py (beta_links = novels with an open link at a time, beta_notes = notes kept per novel), so
Pro raises them on the server. Tables: beta_links, beta_notes (new 2026-12-25; ready() is False until the schema is accepted).
"""
import re
import secrets

import anvil.server
from anvil.tables import app_tables
import anvil.tables as tables

from . import common as C
from . import Stories

TOKEN = re.compile(r"^[A-Za-z0-9_-]{16,40}$")
KINDS = ("typo", "confusing", "love", "bug", "idea")
NOT_READY = "Beta links aren't switched on for this site yet. Please try again later."


def ready():
    """Do the two tables exist? (The live database gets them when the owner accepts the schema change.)"""
    try:
        return app_tables.beta_links is not None and app_tables.beta_notes is not None
    except Exception as e:
        print("beta tables: %r" % (e,))
        return False


def _iso(v):
    return C.iso(v)


def note_dict(n):
    return {"id": n.get_id(), "kind": n["kind"], "text": n["text"], "name": n["name"] or "", "scene": n["scene"], "k": n["line_key"],
            "line": n["line"] or "", "done": bool(n["done"]), "created": _iso(n["created"])}


def _state(r):
    link = app_tables.beta_links.get(story=r)
    notes = app_tables.beta_notes.search(tables.order_by("created", ascending=False), story=r)
    return {"token": link["token"] if link is not None else "", "open": bool(link is not None and link["open"]),
            "ask": (link["ask"] or "") if link is not None else "", "opens": int(link["opens"] or 0) if link is not None else 0,
            "notes": [note_dict(n) for n in notes], "limits": C.limits(r["owner"])}


def remove_for(r):
    """Deleting a novel deletes its beta link and notes (Stories.delete_story_rows)."""
    if ready():
        for t in (app_tables.beta_notes, app_tables.beta_links):
            for x in t.search(story=r):
                x.delete()


# ----------------------------------------------------------------------------------------------- the creator
@anvil.server.callable(require_user=True)
def beta_state(story_id):
    me = C.require_user()
    r = Stories._owned(story_id, me)
    if r is None:
        return C.fail("That novel doesn't exist, or it isn't yours.")
    if not ready():
        return C.fail(NOT_READY)
    return C.ok(beta=_state(r))


@anvil.server.callable(require_user=True)
def beta_link(story_id, action, ask=None):
    """action: "open", "close", "new" (a fresh address, the old one stops working) or "ask" (what you want to know)."""
    me = C.require_user()
    r = Stories._owned(story_id, me)
    if r is None:
        return C.fail("That novel doesn't exist, or it isn't yours.")
    if not ready():
        return C.fail(NOT_READY)
    if action not in ("open", "close", "new", "ask"):
        return C.fail("Unknown action.")
    row = app_tables.beta_links.get(story=r)
    if action == "open" and not (row is not None and row["open"]):
        lim = C.limits(r["owner"])
        others = [x for x in app_tables.beta_links.search(owner=r["owner"], open=True) if x["story"] != r]
        if len(others) >= lim["beta_links"]:
            return C.fail("The %s plan has %s at a time. Close the one on \"%s\" first%s." % (
                lim["label"], "one open beta link" if lim["beta_links"] == 1 else "%d open beta links" % lim["beta_links"],
                others[0]["story"]["title"], "" if lim["plan"] == "pro" else ", or go Pro"))
    if row is None:
        row = app_tables.beta_links.add_row(story=r, owner=r["owner"], token=secrets.token_urlsafe(16), open=False, ask="", opens=0, created=C.now())
    if action == "new":
        row["token"] = secrets.token_urlsafe(16)
    elif action in ("open", "close"):
        row["open"] = action == "open"
    if ask is not None:
        row["ask"] = C.text(ask, 400, multiline=True)
    return C.ok(beta=_state(r))


def _note_of(note_id, me):
    n = C.row_by_id(app_tables.beta_notes, note_id) if ready() else None
    if n is None or n["story"] is None or (n["story"]["owner"] != me and not C.is_admin(me)):
        return None
    return n


@anvil.server.callable(require_user=True)
def beta_note_done(note_id, done):
    n = _note_of(note_id, C.require_user())
    if n is None:
        return C.fail("That note doesn't exist any more.")
    n["done"] = bool(done)
    return C.ok(note=note_dict(n))


@anvil.server.callable(require_user=True)
def beta_note_delete(note_id):
    n = _note_of(note_id, C.require_user())
    if n is not None:
        n.delete()
    return C.ok()


# ----------------------------------------------------------------------------------------------- the beta reader (anyone with the link)
def _by_token(token):
    if not isinstance(token, str) or not TOKEN.match(token) or not ready():
        return None
    row = app_tables.beta_links.get(token=token)
    if row is None or not row["open"] or row["story"] is None or row["story"]["hidden"]:
        return None
    return row


CLOSED = "This beta link is closed, or it never existed. Ask the creator for a new one."


@anvil.server.callable
def beta_play(token):
    row = _by_token(token)
    if row is None:
        return C.fail(CLOSED)
    r = row["story"]
    seen = anvil.server.session.get("beta_seen") or []
    if token not in seen:
        getattr(anvil.server, "session")["beta_seen"] = (seen + [token])[-20:]
        row["opens"] = int(row["opens"] or 0) + 1
    return C.ok(title=r["title"], author=C.name_of(r["owner"]), blurb=r["blurb"] or "", rating=r["rating"] or "Everyone", slug=r["slug"],
                ask=row["ask"] or "", data=r["data"] or {}, version=C.iso(r["updated"]))


@anvil.server.callable
def beta_note(token, note):
    row = _by_token(token)
    if row is None:
        return C.fail(CLOSED)
    note = note if isinstance(note, dict) else {}
    text = C.text(note.get("text"), 1000, multiline=True)
    kind = note.get("kind") if note.get("kind") in KINDS else "idea"
    if len(text) < 2 and kind != "love":
        return C.fail("Write a few words first.")
    if C.rate_limited("beta_note", 40, 3600):
        return C.fail("That's a lot of notes in one hour. Thank you! Please carry on a little later.")
    r = row["story"]
    lim = C.limits(r["owner"])
    if len(app_tables.beta_notes.search(story=r)) >= lim["beta_notes"]:
        return C.fail("This novel's notebook is full for now. Tell the creator, so they can make room.")
    scene = note.get("scene") if isinstance(note.get("scene"), str) and Stories.ID.match(note.get("scene")) else ""
    key = note.get("k") if isinstance(note.get("k"), str) and Stories.ID.match(note.get("k")) else ""
    app_tables.beta_notes.add_row(story=r, kind=kind, text=text, name=C.text(note.get("name"), 40), scene=scene, line_key=key,
                                  line=C.text(note.get("line"), 300), done=False, created=C.now())
    return C.ok()
