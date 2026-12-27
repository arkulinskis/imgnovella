from anvil import *
from anvil.js import window

from ._anvil_designer import BetaTemplate
from ... import nv, state

KINDS = ("confusing", "love", "typo", "bug", "idea")


class Beta(BetaTemplate):
    """#beta/<token>: a draft for beta readers (anyone with the creator's link, no account). They play it and pin notes
    to the line they are on (server_code/BetaNotes.py); the creator reads them in the editor's Notes tab. Nothing here
    counts as a play. The link can be closed at any moment: sending then says so."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.token = args[0] if args else ""
        self.slug = ""
        self.at = {}   # the line on screen: {scene, k, line}
        self.sent = 0
        self.read, self.ending, self._waiting = 0, "", False
        self.own = False
        self.reader = state.store_get("beta-reader") or str(window.NVK.randomId())
        state.store_set("beta-reader", self.reader)
        self.main.visible = self.error_box.visible = False
        self.sent_line.visible = False
        self._kind("confusing")
        state.heading(self.title, 1)
        state.set_control_attr(self.note_box, "maxlength", "1000")
        state.set_control_attr(self.name_box, "maxlength", "40")
        self.name_box.text = state.store_get("beta-name") or ""
        r: dict = state.call_quiet("beta_play", self.token) or {"error": "Something went wrong. Please try again."}
        if not r.get("ok"):
            self.error_text.text = str(r.get("error"))
            self.error_box.visible = True
            return
        self.slug = r["slug"]
        self.own = bool(r.get("own"))   # the writer looking at their own link is not a tester
        window.document.title = r["title"] + " · beta · ImgNovella"
        self.title.text = r["title"]
        self.by.text = "A draft by %s · %s" % (r["author"], r["rating"])
        self.ask.text = r["ask"]
        self.ask_box.visible = bool(r["ask"])
        self.main.visible = True
        data: dict = r["data"]
        shape = (data.get("settings") or {}).get("orientation") or "portrait"
        for k in ("landscape", "tablet", "wide", "auto"):
            self.stage.classes[k] = shape == k
        self._show_line()
        self.player.play(r["data"], "beta-" + self.slug, r["title"], r["author"], on_line=self._line, on_scene=self._scene,
                         on_ending=self._ended)

    def leave(self):
        self.player.stop()
        if self._waiting:
            self._tell()

    # ---- the creator sees how far each tester got (the page says so)
    def _soon(self):
        """At most one message every 5 seconds, always with the newest place."""
        if not self._waiting and not self.own:
            self._waiting = True
            window.setTimeout(self._tell, 5000)

    def _tell(self, *args):
        if not self._waiting:
            return
        self._waiting = False
        try:
            state.call_quiet("beta_progress", self.token, self.reader, dict(self.at, lines=self.read, name=(self.name_box.text or "").strip(), ending=self.ending))
        except Exception as e:
            print("beta_progress: %r" % e)   # never disturb the reading

    def _ended(self, scene_id):
        self.ending = str(scene_id or "")
        self._waiting = True
        self._tell()

    # ---- where the reader is
    def _scene(self, scene_id):
        self.at = {"scene": scene_id, "k": "", "line": ""}
        self._show_line()
        self._soon()

    def _line(self, x):
        self.at = {"scene": x.get("scene") or "", "k": x.get("k") or "",
                   "line": ((x.get("who") or "") + ": " if x.get("who") else "") + (x.get("text") or "")}
        self.read += 1
        self._show_line()
        self._soon()

    def _show_line(self):
        line = str(self.at.get("line") or "")
        self.line_text.text = ("It goes with this line: “%s”" % (line if len(line) < 160 else line[:157] + "…") if line
                               else "It goes with the scene you are in." if self.at.get("scene")
                               else "Press Start first, and your note goes with the line you are on.")

    # ---- the note
    def _kind(self, kind):
        self.kind = kind
        for k in KINDS:
            el = getattr(self, "k_" + k)
            el.classes["on"] = k == kind
            state.set_attr(el, "aria-pressed", "true" if k == kind else "false")

    def kind_click(self, event):
        self._kind(event.currentTarget.getAttribute("data-kind"))

    def jump_click(self, event):
        self.note_box.scroll_into_view()
        self.note_box.focus()

    @handle("send_button", "click")
    def send_button_click(self, **event_args):
        name = (self.name_box.text or "").strip()
        r = state.call("beta_note", self.token, dict(self.at, kind=self.kind, text=self.note_box.text or "", name=name))
        if r:
            state.store_set("beta-name", name)
            self.sent += 1
            self.note_box.text = ""
            self.sent_line.text = "Sent, thank you! %s so far. Read on and stop whenever something strikes you." % state.plural(self.sent, "note")
            self.sent_line.visible = True

    @handle("report_button", "click")
    def report_button_click(self, **event_args):
        from ...Dialogs.Report import Report
        alert(Report(slug=self.slug), buttons=[], role="app-dialog", dismissible=True)
