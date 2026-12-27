import json

from anvil import *
import anvil.server
from anvil.js import window

from ._anvil_designer import PlayTemplate
from ... import nv, router, state


MIN_READERS = 5  # "38% of readers chose this" shows once this many readers chose in that scene


def _loose(x):
    """Server replies are plain dicts; this keeps the validator from guessing narrower types."""
    return x


class Play(PlayTemplate):
    """#play/<slug>[/draft]: play a published novel (anyone), or the owner's draft. The player (Components/Player,
    theme/assets/nv-runtime.js), then the details: like, share, edit (creator), how many plays, the endings this reader
    found on this device and how readers' endings split, report, and "More by" the same creator. A play counts when
    the reader presses Start (record_play); drafts never count."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.slug = args[0] if args else ""
        self.draft = len(args) > 1 and args[1] == "draft"
        self.R = _loose(None)
        self._queue, self._sending = _loose([]), False
        self.main.visible = self.more_box.visible = False
        self.error_box.visible = False
        state.heading(self.title, 1)
        try:
            r = _loose(anvil.server.call("get_play", self.slug, self.draft))
        except Exception as e:
            r = _loose({"ok": False, "error": "Something went wrong. Please try again."})
            print("get_play: %r" % e)
        if not r or not r.get("ok"):
            self.error_text.text = str((r or {}).get("error") or "This novel doesn't exist.")
            self.error_box.visible = True
            return
        self.R = r
        c = r["story"]
        window.document.title = c["title"] + " · ImgNovella"
        self.main.visible = True
        shape = (r["data"].get("settings") or {}).get("orientation") or "portrait"
        for k in ("landscape", "tablet", "wide", "auto"):
            self.stage.classes[k] = shape == k
        self.F = _loose({})
        self.follow_box.visible = False
        if c.get("episodes") and not r.get("draft"):
            self._follow_state()
        self._draw()
        self.player.play(r["data"], ("draft-" if r.get("draft") else "") + self.slug, c["title"], c["author"],
                         self._started, self._ended, self._chose, self._choice_pcts(), self._entered, on_follow=self._follow if self.F.get("can") else None,
                         following=self._following)
        self._more()

    def leave(self):
        self.player.stop()

    # ---- the details
    def _mine(self):
        """Endings this reader reached on this device (the player's own storage)."""
        try:
            p = json.loads(window.localStorage.getItem("nvp:" + ("draft-" if self.draft else "") + self.slug) or "{}")
            return p.get("endings") or {}
        except Exception:
            return {}

    def _draw(self):
        R = self.R
        c = R["story"]
        s = c.get("stats") or {}
        self.draft_note.visible = bool(R.get("draft"))
        self.genre.text = c.get("genre") or "Story"
        self.rating.text = c.get("rating") or "Everyone"
        self.featured.visible = bool(c.get("featured"))
        self.title.text = c["title"]
        self.example.visible = bool(c.get("demo"))
        self.by.text = ("An example from ImgNovella, by " if c.get("demo") else "by ") + c["author"]
        self.langs.text = "Also in " + ", ".join(c.get("langs") or [])
        self.langs.visible = bool(c.get("langs"))
        self.bio.text = c.get("author_bio") or ""
        self.bio.visible = bool(c.get("author_bio"))
        self.blurb.text = c.get("blurb") or ""
        self.blurb.visible = bool(c.get("blurb"))
        self.tags.items = c.get("tags") or []
        self.tags.visible = bool(c.get("tags"))
        self._like_button()
        self.edit_link.visible = bool(c.get("can_edit"))
        if c.get("can_edit"):
            state.set_attr(self.edit_link, "href", router.href("edit", c["id"]))
        self.report_button.visible = not c.get("can_edit")
        self.plays.text = "{:,}".format(c.get("plays") or 0)
        self.endings.text = str(s.get("endings") or 0)
        self.minutes.text = "~%d" % (s.get("minutes") or 1)
        self._draw_endings()

    # ---- episodes: following, without an account too (a random id in this browser)
    def _follow_state(self):
        try:
            self.F = _loose(anvil.server.call_s("follow_state", self.slug, nv.reader_id() or None) or {})
            if self.F.get("on"):
                anvil.server.call_s("episode_seen", self.slug, nv.reader_id() or None)
        except Exception as e:
            print("follow_state: %r" % e)
        self.follow_box.visible = bool(self.F.get("can"))
        self._follow_draw()

    def _follow_draw(self):
        on, out = bool(self.F.get("on")), int(self.F.get("out") or 1)
        self.follow_line.text = "%s out. %s" % ("Episode 1 is" if out == 1 else "Episodes 1 to %d are" % out,
                                               "You will see it in ImgNovella when the next one comes." if on else "More to come: follow, and ImgNovella tells you when.")
        self.follow_button.text = "Following" if on else "Follow"
        state.set_control_attr(self.follow_button, "aria-pressed", "true" if on else "false")
        self.mail_box.visible = on and bool(state.me())
        self.mail_box.checked = bool(self.F.get("email"))

    def _following(self, *args):
        return bool(self.F.get("on"))

    def _follow(self, *args):
        r = state.call("follow_story", self.slug, nv.reader_id(make=not state.me()) or None, not self.F.get("on"))
        if r:
            self.F["on"], self.F["email"] = r["on"], False
            self._follow_draw()
        return bool(self.F.get("on"))

    @handle("follow_button", "click")
    def follow_button_click(self, **event_args):
        self._follow()

    @handle("mail_box", "change")
    def mail_box_change(self, **event_args):
        r = state.call("follow_email", self.slug, bool(self.mail_box.checked))
        if r:
            self.F["email"] = r["email"]
            state.toast("Noted. ImgNovella sends these e-mails once they are switched on." if r["email"] else "No e-mails, noted.")

    def _like_button(self):
        R = self.R
        liked = bool(R.get("liked"))
        self.like_button.text = "%s · %d" % ("Liked" if liked else "Like", R["story"].get("likes") or 0)
        self.like_button.role = ["btn", "btn-primary", "pl-liked", "ic-heart"] if liked else ["btn", "ic-heart"]
        state.set_control_attr(self.like_button, "aria-pressed", "true" if liked else "false")

    def _draw_endings(self):
        R = self.R
        scenes = [x for x in (R["data"].get("scenes") or []) if x.get("ending")]
        mine = self._mine()
        counts = R.get("ending_counts") or {}
        total = sum(counts.get(x["id"], 0) for x in scenes)
        kinds = nv.py_value(window.NV.ENDING_KINDS) or {}
        rows = []
        for x in scenes:
            e = x["ending"]
            n = counts.get(x["id"], 0)
            rows.append({"kind": e.get("kind") or "neutral", "kind_label": kinds.get(e.get("kind"), "Ending"),
                         "found": bool(mine.get(x["id"])), "title": str(window.NV.plain(e.get("title") or "", {})),
                         "pct": round(n * 100.0 / total) if total else 0, "total": total})
        self.ends_card.visible = bool(rows)
        self.ends.items = rows
        self._newest(mine, scenes, rows)
        self.found.text = "· you found %d of %d" % (len([r for r in rows if r["found"]]), len(rows))

    def _newest(self, mine, scenes, rows):
        """The ending this reader reached last: "Share this ending" makes a picture of it (Dialogs/ShareEnding)."""
        got = [i for i, x in enumerate(scenes) if mine.get(x["id"])]
        self.share_box.visible = bool(got) and not self.R.get("draft")
        if not got:
            return
        last = _loose(rows[max(got, key=lambda i: mine[scenes[i]["id"]])])
        enough = last["total"] >= MIN_READERS
        c = self.R["story"]
        self.card = {"title": c["title"], "author": c["author"], "cover": c.get("cover"), "kind": last["kind"], "ending": last["title"],
                     "pct": last["pct"] if enough else None, "found": len(got), "total": len(rows),
                     "link": window.location.origin + window.location.pathname + "#play/" + self.slug}
        self.share_line.text = "You reached \u201c%s\u201d.%s" % (last["title"], " %s of readers got this one." % (
            "Under 1%" if last["pct"] < 1 else "%d%%" % last["pct"]) if enough else "")

    @handle("share_ending", "click")
    def share_ending_click(self, **event_args):
        from ...Dialogs.ShareEnding import ShareEnding
        alert(ShareEnding(card=self.card), buttons=[], role="app-dialog", dismissible=True)

    def _more(self):
        try:
            m = state.call_quiet("creator_page", self.slug)
        except Exception:
            m = None
        stories = (m or {}).get("stories") or []
        self.more_box.visible = bool(stories)
        self.more_title.text = "More by " + self.R["story"]["author"]
        self.more.items = stories

    def _choice_pcts(self):
        """How readers chose, per choice: its share of the picks in its scene, once 5 readers have chosen there."""
        counts = self.R.get("choice_counts") or {}
        out = {}
        if not counts or self.R.get("draft"):
            return out
        for sc in self.R["data"].get("scenes") or []:
            ids = [ch.get("id") for ch in (sc.get("choices") or []) if ch.get("id")]
            total = sum(int(counts.get(i) or 0) for i in ids)
            if len(ids) > 1 and total >= MIN_READERS:
                for i in ids:
                    out[i] = round(int(counts.get(i) or 0) * 100.0 / total)
        return out

    # ---- the player's hooks
    def _record(self, *what):
        """Counts go to the server one at a time and in order (they share this visit's memory on the server)."""
        if self.R.get("draft"):
            return
        self._queue.append(what)
        if self._sending:
            return
        self._sending = True
        try:
            while self._queue:
                anvil.server.call_s("record_play", self.slug, *self._queue.pop(0))
        except Exception as e:
            print("record_play: %r" % e)   # counting must never disturb the story
        self._sending = False

    def _chose(self, choice_id):
        if choice_id:
            self._record("choice", str(choice_id))

    def _entered(self, scene_id):
        self._record("scene", scene_id)

    def _started(self):
        self._record("start")

    def _ended(self, scene_id):
        self._draw_endings()
        self._record("ending", scene_id)

    # ---- buttons
    @handle("like_button", "click")
    def like_button_click(self, **event_args):
        if not state.me():
            router.remember_after(window.location.hash)
            state.toast("Sign in to like novels")
            router.go("auth")
            return
        r = state.call("toggle_like", self.slug)
        if r:
            self.R["liked"] = r["liked"]
            self.R["story"]["likes"] = r["likes"]
            self._like_button()

    @handle("share_button", "click")
    def share_button_click(self, **event_args):
        c = self.R["story"]
        link = window.location.origin + window.location.pathname + "#play/" + self.slug
        if getattr(window.navigator, "share", None):
            try:
                window.navigator.share(nv.js_value({"title": c["title"], "text": 'Play "%s" on ImgNovella' % c["title"],
                                                    "url": link}))
            except Exception:
                pass  # the reader closed the share sheet
        else:
            nv.copy_text(link)

    @handle("report_button", "click")
    def report_button_click(self, **event_args):
        from ...Dialogs.Report import Report
        alert(Report(slug=self.slug), buttons=[], role="app-dialog", dismissible=True)
