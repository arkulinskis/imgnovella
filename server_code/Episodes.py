"""Chapter releases: a novel in episodes, and readers who follow it.

The writer marks the scenes where episode two, three, ... begin and says how many are out (Stories.released_part cuts the
published copy there, so a later episode never leaves the server). Readers press Follow on the novel's page, with or without an
account: without one, a random id made in their browser stands for them (table follows: reader). When the writer releases the
next episode, everybody who follows sees it the next time they open ImgNovella (episode_news).

E-mail is OFF: nothing is sent unless the app setting "episode_email" is "on" (nobody has switched it on; the owner decides).
A signed-in follower can already say yes to it (email_ok, off until they tick it), every message carries a link that stops
them without signing in, and the writer never sees who follows, only how many. ready() is False until the schema is accepted.
"""
import re
import secrets

import anvil.server
import anvil.tables as tables
from anvil.tables import app_tables

from . import ApiKeys
from . import common as C
from . import Stories

READER = re.compile(r"^[a-z0-9]{12,40}$")
SLUG = re.compile(r"^[0-9a-f]{8}$")
NOT_READY = "Following isn't switched on for this site yet. Please try again later."


def ready():
    try:
        return app_tables.follows is not None
    except Exception as e:   # the table arrives with the schema change of 2026-12-26
        print("follows: %r" % (e,))
        return False


def out_now(r):
    """How many episodes readers can play now (1 for a novel without episodes)."""
    return len((r["published"] or {}).get("episodes") or []) + 1


def _title(r, n):
    eps = (r["published"] or {}).get("episodes") or []
    return eps[n - 2]["title"] if 2 <= n <= len(eps) + 1 else ""


def _open(slug):
    r = app_tables.stories.get(slug=slug) if isinstance(slug, str) and SLUG.match(slug) else None
    return r if r is not None and r["status"] in ("public", "unlisted") and r["published"] and not r["hidden"] else None


def _mine(r, me, reader):
    rows = list(app_tables.follows.search(story=r, user=me)) if me is not None else []
    if not rows and isinstance(reader, str) and READER.match(reader):
        rows = [x for x in app_tables.follows.search(story=r, reader=reader) if x["user"] is None or x["user"] == me]
    return rows


def count(r):
    return len(app_tables.follows.search(story=r)) if ready() else 0


def remove_for(r):
    if ready():
        for x in app_tables.follows.search(story=r):
            x.delete()


@anvil.server.callable
def follow_state(slug, reader=None):
    r = _open(slug)
    if r is None or not ready():
        return C.ok(can=False, on=False, email=False, out=1)
    rows = _mine(r, C.me(), reader)
    return C.ok(can=True, on=bool(rows), email=bool(rows and rows[0]["email_ok"]), out=out_now(r))


@anvil.server.callable
def follow_story(slug, reader, on):
    r = _open(slug)
    if r is None:
        return C.fail("This novel isn't available.")
    if not ready():
        return C.fail(NOT_READY)
    me = C.me()
    if me is None and not (isinstance(reader, str) and READER.match(reader)):
        return C.fail("Your browser keeps nothing between visits (private window?), so we can't remember this. Sign in to follow.")
    if C.rate_limited("follow", 60, 3600):
        return C.fail("That's a lot of following in one hour. Please try again later.")
    _set(r.get_id(), me, reader if me is None else None, bool(on), reader)
    return C.ok(on=bool(on), followers=None)


@tables.in_transaction
def _set(rid, me, reader, on, any_reader):
    r = app_tables.stories.get_by_id(rid)
    if r is None:
        return
    rows = _mine(r, me, any_reader)
    if not on:
        for x in rows:
            x.delete()
    elif not rows:
        app_tables.follows.add_row(story=r, user=me, reader=reader or "", seen=out_now(r), mailed=out_now(r), email_ok=False, key=secrets.token_urlsafe(18), created=C.now())


@anvil.server.callable(require_user=True)
def follow_email(slug, on):
    """A follower's own yes (or no) to one e-mail per new episode. Off until they tick it."""
    me = C.require_user()
    r = _open(slug)
    rows = list(app_tables.follows.search(story=r, user=me)) if r is not None and ready() else []
    if not rows:
        return C.fail("Follow the novel first.")
    for x in rows:
        x["email_ok"] = on is True
    return C.ok(email=on is True)


@anvil.server.callable
def episode_news(reader=None):
    """Novels this person follows that have an episode they haven't opened yet."""
    if not ready():
        return []
    me, rows, out = C.me(), [], []
    if me is not None:
        rows += list(app_tables.follows.search(user=me))
    if isinstance(reader, str) and READER.match(reader):
        rows += [x for x in app_tables.follows.search(reader=reader) if x["user"] is None]
    for x in rows[:200]:
        r = x["story"]
        if r is None or r["hidden"] or r["status"] not in ("public", "unlisted") or not r["published"]:
            continue
        n = out_now(r)
        if n > int(x["seen"] or 1) and r["slug"] not in [o["slug"] for o in out]:
            out.append({"slug": r["slug"], "title": r["title"], "author": C.public_name(r["owner"]), "n": n, "episode": _title(r, n)})
    return out[:20]


@anvil.server.callable
def episode_seen(slug, reader=None):
    r = _open(slug)
    if r is not None and ready():
        for x in _mine(r, C.me(), reader):
            if int(x["seen"] or 0) != out_now(r):
                x["seen"] = out_now(r)
    return C.ok()


# ----------------------------------------------------------------------------------------------- e-mail (off, see the top)
def mail_on():
    return C.get_setting("episode_email") == "on"


def message(r, n, key):
    """The whole e-mail, so the writer can read it before anybody ever gets one."""
    title, app = _title(r, n), re.sub(r"/_/api$", "", str(ApiKeys.api_origin()).rstrip("/"))
    return {"subject": "%s: episode %d is out" % (r["title"], n),
            "text": "Episode %d%s of \"%s\" by %s is out.\n\nRead on from where you stopped:\n%s/#play/%s\n\nYou get this because you follow this novel on ImgNovella "
                    "and said yes to e-mail.\nStop these e-mails (no sign-in needed):\n%s/follow-off/%s\n" % (
                        n, " (%s)" % title if title else "", r["title"], C.public_name(r["owner"]), app, r["slug"], str(ApiKeys.api_origin()).rstrip("/"), key)}


@anvil.server.callable(require_user=True)
def episode_mail_preview(story_id):
    r = Stories._owned(story_id, C.require_user())
    if r is None:
        return C.fail("That novel doesn't exist, or it isn't yours.")
    said_yes = len([x for x in app_tables.follows.search(story=r, email_ok=True)]) if ready() else 0
    return C.ok(mail=message(r, max(2, out_now(r)), "their-own-key"), on=mail_on(), yes=said_yes)


def announce(r):
    """After a new episode is published. Does nothing while e-mail is off."""
    if not ready() or not mail_on():
        return 0
    import anvil.email
    n, sent = out_now(r), 0
    for x in app_tables.follows.search(story=r, email_ok=True):
        if x["user"] is None or not x["user"]["email"] or int(x["mailed"] or 1) >= n:
            continue
        x["mailed"] = n
        m = message(r, n, x["key"])
        anvil.email.send(to=x["user"]["email"], from_name="ImgNovella", subject=m["subject"], text=m["text"])
        sent += 1
    return sent


@anvil.server.http_endpoint("/follow-off/:key", methods=["GET", "POST"])
def follow_off(key, **kw):
    """The link in every e-mail. GET shows one button (mail scanners open links by themselves); POST switches it off."""
    rows = list(app_tables.follows.search(key=key)) if ready() and isinstance(key, str) and re.match(r"^[A-Za-z0-9_-]{16,40}$", key) else []
    done = (anvil.server.request.method or "GET").upper() == "POST"
    if done:
        for x in rows:
            x["email_ok"] = False
    text = "You won't get these e-mails any more." if done or not rows else "Stop e-mails about new episodes of this novel?"
    button = "" if done or not rows else "<form method=\"post\"><button>Stop the e-mails</button></form>"
    html = ("<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\"><meta name=\"robots\" content=\"noindex\">"
            "<title>ImgNovella</title><body style=\"font:18px/1.5 system-ui;max-width:32em;margin:15vh auto;padding:0 20px\"><p>%s</p>%s</body></html>" % (text, button))
    return anvil.server.HttpResponse(200, html, headers={"Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store"})
