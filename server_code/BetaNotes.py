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
            "notes": [note_dict(n) for n in notes], "reads": reads_of(r), "limits": C.limits(r["owner"])}


def reads_ready():
    try:
        return app_tables.beta_reads is not None
    except Exception as e:   # the table arrives with the schema change of 2026-12-26
        print("beta_reads: %r" % (e,))
        return False


def reads_of(r):
    """How far each tester got: one row per browser that opened the link (a random id, and a name only if they typed one)."""
    if not reads_ready():
        return []
    rows = app_tables.beta_reads.search(tables.order_by("updated", ascending=False), story=r)
    return [{"name": x["name"] or "", "scene": x["scene"] or "", "k": x["line_key"] or "", "line": x["line"] or "", "lines": int(x["lines"] or 0),
             "done": bool(x["finished"]), "ending": x["ending"] or "", "started": _iso(x["started"]), "updated": _iso(x["updated"])} for x in rows[:200]]


def remove_for(r):
    """Deleting a novel deletes its beta link, notes and reads (Stories.delete_story_rows)."""
    if reads_ready():
        for x in app_tables.beta_reads.search(story=r):
            x.delete()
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


@tables.in_transaction
def _opened(link_id):
    row = app_tables.beta_links.get_by_id(link_id)
    if row is not None:
        row["opens"] = int(row["opens"] or 0) + 1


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
        _opened(row.get_id())
    return C.ok(title=r["title"], author=C.public_name(r["owner"]), blurb=r["blurb"] or "", rating=r["rating"] or "Everyone", slug=r["slug"],
                ask=row["ask"] or "", data=Stories.public_doc(r["data"] or {}), own=C.me() is not None and C.me() == r["owner"], version=C.iso(r["updated"]))


def _id(value):
    return value if isinstance(value, str) and Stories.ID.match(value) else ""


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
    scene, key = _id(note.get("scene")), _id(note.get("k"))
    app_tables.beta_notes.add_row(story=r, kind=kind, text=text, name=C.text(note.get("name"), 40), scene=scene, line_key=key,
                                  line=C.text(note.get("line"), 300), done=False, created=C.now())
    return C.ok()


READER = re.compile(r"^[a-z0-9]{12,40}$")


@anvil.server.callable
def beta_progress(token, reader, at):
    """Where this tester is now. Sent by the beta page while they read, so the creator sees the line where they quit.
    reader: a random id made in their browser for this link; no account, no address, nothing else about them."""
    row = _by_token(token)
    if row is None or not reads_ready() or not isinstance(reader, str) or not READER.match(reader):
        return C.ok()
    at = at if isinstance(at, dict) else {}
    if C.rate_limited("beta_progress", 900, 3600):
        return C.ok()
    r = row["story"]
    scenes = {s["id"]: s for s in (r["data"] or {}).get("scenes") or []}
    end = _id(at.get("ending"))
    vals = {"scene": _id(at.get("scene")), "line_key": _id(at.get("k")), "line": C.text(at.get("line"), 160), "lines": int(Stories._num(at.get("lines"), 0, 99999)),
            "name": C.text(at.get("name"), 40), "updated": C.now()}
    if vals["scene"] not in scenes:
        return C.ok()
    if end in scenes and scenes[end].get("ending"):
        vals.update(finished=True, ending=end)
    _progress(row.get_id(), reader, vals)
    return C.ok()


@tables.in_transaction
def _progress(link_id, reader, vals):
    link = app_tables.beta_links.get_by_id(link_id)
    if link is None:
        return
    rows = list(app_tables.beta_reads.search(story=link["story"], reader=reader))
    if rows:
        rows[0].update(**vals)
    elif len(app_tables.beta_reads.search(story=link["story"])) < 500:
        row = app_tables.beta_reads.add_row(story=link["story"], reader=reader, started=C.now(), finished=False, ending="")
        row.update(**vals)
