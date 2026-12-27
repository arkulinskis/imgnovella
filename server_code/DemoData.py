"""Demo content, so the app never looks empty: three fictional creators and ten published novels (built from
DemoStories, using only the built-in art). Loaded automatically the first time anyone opens the app
(ensure_loaded), removed or reloaded from Admin -> Demo data. Removing it is remembered: it doesn't come back.

Demo users have is_demo=True and @example.com emails; they can't sign in (no password). Every demo row is
flagged is_demo=True, so remove() deletes exactly what load() added (plus likes and reports real people left
on the demo novels, which would otherwise point at deleted rows).
"""
import datetime as dt
import time

from anvil.tables import app_tables
import anvil.tables as tables

from . import common as C

DEMO_USERS = [
    ("Mika Rowan", "mika.demo@example.com", "Writes cozy stories about cats, books and spring."),
    ("Jules Okafor", "jules.demo@example.com", "Night trains, small mysteries, big twists."),
    ("Saoirse Vale", "saoirse.demo@example.com", "Comedy first, feelings second. Usually."),
]
# Tables that hold demo rows (each has an is_demo column). Children before parents.
DEMO_TABLES = ["likes", "stories"]


def state():
    return C.get_setting("demo", "never")  # "never" | "loaded" | "removed"


def ensure_loaded():
    """Call from the app's main data callables: loads the demo once, unless an admin removed it. Two first visitors at the
    same moment used to load it twice; now the second one waits for the first."""
    now = state()
    if now == "loaded" and C.get_setting("demo_counts") != "real":
        _real_counts()
    if now != "never":
        return
    if _claim():
        try:
            load()
        except Exception:
            C.set_setting("demo_claim", None)
            raise
        return
    for _ in range(12):
        if state() != "never":
            return
        time.sleep(1)


@tables.in_transaction
def _claim():
    """True for exactly one caller. Every caller writes the same row, so two at once conflict and one runs again."""
    rows = list(app_tables.app_settings.search(key="demo_claim"))
    stamp = C.iso(C.now())
    if rows and rows[0]["value"]:
        old = dt.datetime.fromisoformat(rows[0]["value"])
        if (C.now() - old).total_seconds() < 120:
            return False
    if rows:
        rows[0]["value"] = stamp
    else:
        app_tables.app_settings.add_row(key="demo_claim", value=stamp)
    return True


@tables.in_transaction
def _real_counts():
    """Until 2026-12-26 the ten example novels were loaded with made-up plays, likes and ending counts (2,290 plays, 540
    likes, ...) and shown like real ones. This takes exactly those starting numbers off once; what real readers added stays."""
    from . import DemoStories
    rows = list(app_tables.app_settings.search(key="demo_counts"))
    if rows and rows[0]["value"] == "real":
        return
    seeds = {d[1]: (d[8], d[9]) for d in DemoStories.DEMO}
    for r in app_tables.stories.search(is_demo=True):
        plays, likes = seeds.get(r["title"], (0, 0))
        ends = [s["id"] for s in (r["published"] or {}).get("scenes") or [] if s.get("ending")]
        counts = dict(r["ending_counts"] or {})
        for i, sid in enumerate(ends):
            counts[sid] = max(0, int(counts.get(sid) or 0) - int(plays * 0.7 * [0.42, 0.27, 0.19, 0.12][i % 4]))
        r.update(plays=max(0, int(r["plays"] or 0) - plays), likes=max(0, int(r["likes"] or 0) - likes), ending_counts={k: v for k, v in counts.items() if v})
    if rows:
        rows[0]["value"] = "real"
    else:
        app_tables.app_settings.add_row(key="demo_counts", value="real")


def load():
    from . import DemoStories, Stories
    remove(remember=False)
    users = []
    for name, email, bio in DEMO_USERS:
        u = app_tables.users.get(email=email) or app_tables.users.add_row(email=email, enabled=False)
        u.update(display_name=name, is_demo=True, bio=bio, plan="pro", signed_up=C.now() - dt.timedelta(days=60))
        users.append(u)
    for who, title, blurb, genre, tags, rating, cover, build, _plays, _likes, featured, days in DemoStories.DEMO:
        data = Stories.clean_story(build())
        when = C.now() - dt.timedelta(days=days)
        stats = Stories.story_stats(data)
        app_tables.stories.add_row(owner=users[who], slug=Stories.new_slug(), title=title, blurb=blurb, genre=genre, tags=tags,
                                   rating=rating, cover=cover, data=data, published=data, status="public", stats=stats,
                                   plays=0, likes=0, ending_counts={}, featured=featured, hidden=False,
                                   created=when, updated=when, published_at=when, is_demo=True)
    C.set_setting("demo_counts", "real")   # example novels start at zero like everybody's; only real readers count
    C.set_setting("demo", "loaded")
    return counts()


def remove(remember=True):
    from . import BetaNotes, Episodes, Jams
    for s in app_tables.stories.search(is_demo=True):
        BetaNotes.remove_for(s)
        Episodes.remove_for(s)
        Jams.remove_for(s)
        for t in (app_tables.likes, app_tables.reports, app_tables.images, app_tables.sounds):
            for x in t.search(story=s):
                x.delete()
    for name in DEMO_TABLES:
        for r in getattr(app_tables, name).search(is_demo=True):
            r.delete()
    for u in app_tables.users.search(is_demo=True):
        u.delete()
    if remember:
        C.set_setting("demo", "removed")
    return counts()


def counts():
    out = {"users": len(app_tables.users.search(is_demo=True))}
    for name in DEMO_TABLES:
        out[name] = len(getattr(app_tables, name).search(is_demo=True))
    return out
