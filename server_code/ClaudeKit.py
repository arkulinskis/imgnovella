"""Work on a novel with your own Claude: the story as a script (NovellaScript) out, Claude's version back in.

Three ways, one set of rules (here):
  1. Download for Claude: a zip with story.novella, CLAUDE.md (the rules) and novella.py (the checker).
     Bring it back with Paste from Claude (the file or its text).
  2. Copy for Claude: the rules and the story on the clipboard, ready to paste into any Claude chat.
  3. A direct connection: the person's Claude uses the ImgNovella MCP server (McpServer.py) or HTTP API (ApiRoutes.py)
     with a personal API key (ApiKeys.py); both call the functions below.

Claude's version never overwrites the person's work: it becomes a NEW draft novel (a copy of the original with its
pictures and sounds) marked with stories.claude = {from, from_title, via, at, summary}. The one exception: a Claude
draft that was never published may be updated in place by the connection (so asking for "one more pass" doesn't
pile up copies).
"""
import difflib
import io
import json
import secrets
import zipfile

import anvil.server
from anvil.tables import app_tables
import anvil.tables as tables

from . import common as C
from . import NovellaScript as N
from . import NovellaToolSource
from . import Stories

VIA = ("file", "paste", "mcp", "api")
APP_URL = "https://imgnovella.arvifun.com"


# ----------------------------------------------------------------------------------------------- shared helpers
def assets_of(r):
    """Pictures and sounds of a novel, as NovellaScript lists them in the script header."""
    imgs = [{"key": i["key"], "name": i["name"] or "", "kind": i["kind"] or "bg"}
            for i in app_tables.images.search(tables.order_by("created"), story=r)] if r is not None else []
    snds = [{"key": s["key"], "name": s["name"] or "", "kind": s["kind"] or "music"}
            for s in app_tables.sounds.search(tables.order_by("created"), story=r)] if r is not None else []
    return {"images": imgs, "sounds": snds}


def meta_of(r):
    return {"title": r["title"], "blurb": r["blurb"] or "", "genre": r["genre"] or "", "rating": r["rating"] or "Everyone",
            "tags": list(r["tags"] or [])}


def script_of(r):
    return N.to_script(r["data"] or Stories.blank_story(), meta_of(r), assets_of(r))


def owned(story_id, me):
    r = C.row_by_id(app_tables.stories, story_id)
    if r is None or r["owner"] != me:
        return None
    return r


def is_claude_draft(r):
    return bool(Stories.claude_info(r)) and r["published"] is None and (r["status"] or "draft") == "draft"


def check_script(text, r=None):
    """(data, meta, problems, parse_errors) for a script; data is cleaned, problems from NovellaScript.check."""
    if not isinstance(text, str) or not text.strip():
        return None, {}, [], ["The story is empty. Paste the whole story.novella Claude gave you."]
    if len(text) > 3 * Stories.MAX_JSON:
        return None, {}, [], ["That's too big for one novel (over 2.7 MB of text)."]
    data, meta, errors = N.parse(text)
    if errors:
        return None, meta, [], errors
    data = Stories.clean_story(data)
    if len(json.dumps(data)) > Stories.MAX_JSON:
        return None, meta, [], ["This story is too big for one novel (over 900 KB). Ask Claude for a shorter version."]
    a = assets_of(r)
    known = {"images": [i["key"] for i in a["images"]], "sounds": [s["key"] for s in a["sounds"]]}
    return data, meta, N.check(data, known), []


def carry_over(base, data):
    """What a script can't say, taken from the novel it came from: the keys of lines that stayed (beta notes and translations
    hang on them), and translations, credits, expressions or episodes when the script has no lines about them at all."""
    old = {s["id"]: s for s in base.get("scenes") or []}

    def plain(st):
        return json.dumps({k: v for k, v in st.items() if k != "k" and v not in (None, "", [])}, sort_keys=True)
    moved = {}
    for s in data["scenes"]:
        prev = list((old.get(s["id"]) or {}).get("steps") or [])
        a, b = [plain(x) for x in prev], [plain(x) for x in s["steps"]]
        m = difflib.SequenceMatcher(None, a, b, autojunk=False)
        fit, taken = {}, set()
        for op, i1, i2, j1, j2 in m.get_opcodes():
            for i, j in zip(range(i1, i2), range(j1, j2)):   # a rewritten line in the same place keeps its key too
                if op in ("equal", "replace") and prev[i].get("k") and prev[i]["t"] == s["steps"][j]["t"]:
                    fit[j] = prev[i]["k"]
                    taken.add(prev[i]["k"])
        for j, st in enumerate(s["steps"]):
            new = fit.get(j)
            while not new or (j not in fit and new in taken):
                new = "k" + secrets.token_hex(4)
            taken.add(new)
            if st.get("k"):
                moved["%s/%s" % (s["id"], st["k"])] = "%s/%s" % (s["id"], new)
            st["k"] = new
    for g in data.get("langs") or []:
        g["lines"] = {("/".join([moved.get("/".join(k.split("/")[:2]), "/".join(k.split("/")[:2]))] + k.split("/")[2:])): v for k, v in g["lines"].items()}
    have = {g["code"] for g in data.get("langs") or []}
    missing = [g for g in base.get("langs") or [] if g["code"] not in have]
    if missing:
        was, now = {}, N.units(data)
        for key, where, text in N.units(base):
            was.setdefault((where, text), key)
            was.setdefault(text, key)
        for g in missing:
            lines = {k: v for k, w, t in now for v in [g["lines"].get(k) or g["lines"].get(was.get((w, t)) or was.get(t) or "")] if v}
            data.setdefault("langs", []).append(dict(g, lines=lines))
    ids = {s["id"] for s in data["scenes"]}
    for k in ("moods", "assets"):
        if base.get(k) and not data.get(k):
            data[k] = base[k]
    if base.get("episodes") and not data.get("episodes"):
        data["episodes"] = [e for e in base["episodes"] if e["scene"] in ids]
        data["settings"]["released"] = (base.get("settings") or {}).get("released") or 1
    return Stories.clean_story(data)


def _apply_meta(row, meta):
    """Title, blurb, genre, rating and tags from the script's !meta line (each checked like Settings does)."""
    meta = meta if isinstance(meta, dict) else {}
    upd = {}
    title = C.text(meta.get("title"), 80)
    if len(title) >= 2:
        upd["title"] = title
    if "blurb" in meta:
        upd["blurb"] = C.text(meta.get("blurb"), 600, multiline=True)
    if meta.get("genre") in Stories.GENRES:
        upd["genre"] = meta["genre"]
    if meta.get("rating") in Stories.RATINGS:
        upd["rating"] = meta["rating"]
    if isinstance(meta.get("tags"), list):
        upd["tags"] = [C.text(t, 24).lower() for t in meta["tags"] if C.text(t, 24)][:8]
    if upd:
        row.update(**upd)


def _limit_problem(me):
    lim = C.limits(me)
    if len(app_tables.stories.search(owner=me)) >= lim["novels"]:
        return ("You have %d novels, the most on the %s plan. Delete one (an old Claude draft?), or go Pro for more."
                % (lim["novels"], lim["label"]))
    return None


def save_from_claude(me, text, base_id=None, via="paste", in_place=False):
    """Claude's script -> a draft. base_id: the novel it was rewritten from (its pictures and sounds come along).
    in_place: update base_id itself, allowed only when it is an unpublished Claude draft (otherwise a new copy).
    Returns C.ok(story, summary, problems, mode) or C.fail(error, errors)."""
    via = via if via in VIA else "paste"
    base = None
    if base_id:
        base = owned(base_id, me)
        if base is None:
            return C.fail("That novel doesn't exist, or it isn't yours.")
    data, meta, problems, errors = check_script(text, base)
    if errors:
        r = C.fail("Claude's story has %d problem%s to fix first: %s" % (len(errors), "" if len(errors) == 1 else "s", errors[0]))
        r["errors"] = errors[:40]
        return r
    before = (base["data"] if base is not None else None) or {}
    if base is not None:
        data = carry_over(before, data)
        bad = Stories._too_many_langs(base, data)
        if bad:
            return C.fail(bad)
    elif len(data.get("langs") or []) > C.limits(me)["langs"]:
        return C.fail("The %s plan has %d more language per novel. Take one !lang out, or go Pro." % (C.limits(me)["label"], C.limits(me)["langs"]))
    summary = N.summarize(before, data) if base is not None else N.summarize({}, data)
    info = {"via": via, "at": C.iso(C.now()), "summary": summary["lines"][:12], "from": None, "from_title": None}
    if base is not None:
        prior = Stories.claude_info(base) or {}  # a Claude draft of a Claude draft still names the person's original
        info["from"] = prior.get("from") or base["slug"]
        info["from_title"] = prior.get("from_title") or base["title"]
    if base is not None and in_place and is_claude_draft(base):
        base.update(data=data, stats=Stories.story_stats(data), updated=C.now(), claude=info)
        _apply_meta(base, meta)
        row, mode = base, "updated"
    else:
        lim = _limit_problem(me)
        if lim:
            return C.fail(lim)
        if base is not None:
            row = Stories.copy_story(base, me, C.text(base["title"], 80), data)
        else:
            row = Stories._new_row(me, C.text(meta.get("title"), 80) or "Claude's novel", data,
                                   (data.get("settings") or {}).get("orientation") or "portrait")
        if len(row["title"] or "") < 2:
            row["title"] = "Claude's novel"
        _apply_meta(row, meta)
        row["claude"] = info
        mode = "new"
    return C.ok(story=Stories.card(row, me), summary=summary, mode=mode,
                problems=[p for p in problems if p["lvl"] == "error"][:30] + [p for p in problems if p["lvl"] != "error"][:30],
                errors=len([p for p in problems if p["lvl"] == "error"]), warnings=len([p for p in problems if p["lvl"] != "error"]))


def copy_prompt(r):
    """What Copy for Claude puts on the clipboard: the request, the rules and the story."""
    return ("I'm writing a visual novel in ImgNovella and I'd like your help rewriting it. Below are the format rules, "
            "then the whole story as a story.novella script.\n\n"
            "What I want changed: <WRITE YOUR REQUEST HERE, e.g. \"make it a spooky mystery and add a memory mini-game "
            "before the final choice\">\n\n"
            "Please answer with the WHOLE new story.novella in one code block (not just the changes), keep the format "
            "exactly, keep ids you don't need to change, and check every rule in the guide before you answer: every scene "
            "leads somewhere, at least one ending is reachable, and only the listed pictures are used.\n\n"
            "=== THE RULES (CLAUDE.md) ===\n\n" + N.GUIDE + "\n=== MY STORY (story.novella) ===\n\n```\n" + script_of(r) + "```\n")


def claude_md(title):
    return ("# %s: rewrite it with Claude\n\n" % title +
            "This folder came from ImgNovella's \"Download for Claude\". Open it with Claude (Claude Code, or upload the\n"
            "files to a Claude chat) and say what you'd like changed, e.g. \"turn this into a horror story with two more\n"
            "endings\". Claude edits `story.novella`, then checks it with `python novella.py check story.novella`.\n"
            "Bring it back: ImgNovella -> your novel -> Claude -> Paste from Claude (upload story.novella or paste its text).\n"
            "It arrives as a new draft next to your original, with a list of what changed.\n\n"
            "Files: story.novella (the novel), novella.py (the checker, Python 3, no installs), CLAUDE.md (this).\n\n" + N.GUIDE)


# ----------------------------------------------------------------------------------------------- the page's calls
@anvil.server.callable(require_user=True)
def claude_copy_text(story_id):
    me = C.require_user()
    r = owned(story_id, me)
    if r is None:
        return C.fail("That novel doesn't exist, or it isn't yours.")
    return C.ok(text=copy_prompt(r), lines=len(script_of(r).splitlines()))


@anvil.server.callable(require_user=True)
def claude_download(story_id):
    """The zip for Claude: story.novella + CLAUDE.md + novella.py."""
    me = C.require_user()
    r = owned(story_id, me)
    if r is None:
        return C.fail("That novel doesn't exist, or it isn't yours.")
    buf = io.BytesIO()
    folder = "".join(ch if ch.isalnum() else "-" for ch in r["title"].lower()).strip("-")[:40] or "novel"
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(folder + "/story.novella", script_of(r))
        z.writestr(folder + "/CLAUDE.md", claude_md(r["title"]))
        z.writestr(folder + "/novella.py", NovellaToolSource.SOURCE)
    return C.ok(file=anvil.BlobMedia("application/zip", buf.getvalue(), name=folder + "-for-claude.zip"))


@anvil.server.callable(require_user=True)
def claude_read_file(media):
    """The text of a story.novella file, or of the story.novella inside a zip."""
    C.require_user()
    if media is None:
        return C.fail("Choose a file first.")
    raw = media.get_bytes()
    if len(raw) > 6 * 1024 * 1024:
        return C.fail("That file is too big (over 6 MB).")
    if raw[:2] == b"PK":
        try:
            with zipfile.ZipFile(io.BytesIO(raw)) as z:
                names = [n for n in z.namelist() if n.lower().endswith(".novella")]
                if not names:
                    return C.fail("There's no .novella file in that zip.")
                raw = z.read(sorted(names, key=lambda n: (not n.lower().endswith("story.novella"), len(n)))[0])
        except zipfile.BadZipFile:
            return C.fail("That zip file is damaged. Try the story.novella file on its own.")
    try:
        return C.ok(text=raw.decode("utf-8-sig"))
    except UnicodeDecodeError:
        return C.fail("That file isn't text. Choose the story.novella file Claude made.")


@anvil.server.callable(require_user=True)
def claude_check(text, story_id=None):
    """Check a script without saving it (the dialog shows problems before importing)."""
    me = C.require_user()
    r = owned(story_id, me) if story_id else None
    data, meta, problems, errors = check_script(text, r)
    if errors:
        return C.ok(valid=False, errors=errors[:40], problems=[])
    return C.ok(valid=True, errors=[], problems=problems[:60], summary=N.summarize((r["data"] if r is not None else None) or {}, data))


@anvil.server.callable(require_user=True)
def claude_import(text, story_id=None, via="paste"):
    """Claude's version -> a new draft (a copy of story_id with its pictures, or a brand-new novel)."""
    me = C.require_user()
    if C.rate_limited("create_story", 20, 3600):
        return C.fail("That's a lot of new novels in one hour. Please try again later.")
    return save_from_claude(me, text, story_id, via if via in ("file", "paste") else "paste")


@anvil.server.callable(require_user=True)
def claude_guide():
    C.require_user()
    return C.ok(text=N.GUIDE, tool=NovellaToolSource.SOURCE)
