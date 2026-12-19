from anvil import *
import anvil.media
import anvil.server

from ._anvil_designer import ClaudeKitTemplate
from ... import nv, state


class ClaudeKit(ClaudeKitTemplate):
    """Editor / Studio -> Claude: the novel out (Copy for Claude, Download for Claude zip) and Claude's version back in
    (upload story.novella or the zip, or paste it) as a NEW draft (server_code/ClaudeKit.py). Closes with
    {"open": <new id>} to open the new draft, {"made": <new id>} when one was made, {"go": "claude"}, or None.
    Use open_for(story) below."""

    def __init__(self, story=None, **properties):
        super().__init__(**properties)
        self.story = story or {}
        self._new_id = None
        title = self.story.get("title") or "your novel"
        self.lead.text = ('Ask your own Claude to rewrite "%s": a new genre, more endings, a mini-game before the big '
                          "choice, anything. Claude's version comes back as a new draft you can playtest." % title)
        self.result_box.visible = False

    @handle("copy_button", "click")
    def copy_button_click(self, **event_args):
        r = state.call("claude_copy_text", self.story["id"])
        if r:
            nv.copy_text(r["text"])
            state.toast("Copied (%s). Paste it into Claude and write your request at the top." % state.plural(r["lines"], "line"), "ok")

    @handle("download_button", "click")
    def download_button_click(self, **event_args):
        r = state.call("claude_download", self.story["id"])
        if r:
            anvil.media.download(r["file"])

    @handle("file_loader", "change")
    def file_loader_change(self, file=None, **event_args):
        if not file:
            return
        r = state.call("claude_read_file", file)
        self.file_loader.clear()
        if r:
            self.script_box.text = r["text"]
            state.toast("Loaded %s" % (file.name or "the file"), "ok")
            self.check_button_click()

    def _show(self, title, lines, problems, can_open=False):
        self.result_box.visible = True
        self.result_title.text = title
        self.result_text.text = "\n".join("• " + x for x in lines)
        self.result_text.visible = bool(lines)
        self.problems_text.text = "\n".join(problems)
        self.problems_text.visible = bool(problems)
        self.open_button.visible = can_open
        state.live(self.result_title)

    def _script(self):
        text = (self.script_box.text or "").strip()
        if not text:
            state.toast("Paste Claude's story.novella or upload the file first.", "error")
            state.focus(self.script_box)
            return None
        return text

    @staticmethod
    def _problem_lines(problems):
        errs = [p for p in problems if p["lvl"] == "error"]
        warns = [p for p in problems if p["lvl"] != "error"]
        return ["Error: " + p["msg"] for p in errs[:8]] + ["Note: " + p["msg"] for p in warns[:4]] + (
            ["…and %d more" % (len(problems) - 12)] if len(problems) > 12 else [])

    @handle("check_button", "click")
    def check_button_click(self, **event_args):
        text = self._script()
        if not text:
            return
        r = state.call("claude_check", text, self.story["id"])
        if not r:
            return
        if not r["valid"]:
            self._show("Claude's story can't be read yet. Send these to Claude to fix:", [], r["errors"][:12])
            return
        probs = r["problems"]
        errs = len([p for p in probs if p["lvl"] == "error"])
        head = ("Looks good. Here's what changed:" if not probs else
                "It can be imported, but readers would hit %s. You can fix them in the editor or ask Claude:" % state.plural(errs, "problem")
                if errs else "Looks good, with a few notes. Here's what changed:")
        self._show(head, r["summary"]["lines"], self._problem_lines(probs))

    @handle("import_button", "click")
    def import_button_click(self, **event_args):
        text = self._script()
        if not text:
            return
        r = anvil.server.call("claude_import", text, self.story["id"], "paste")
        if not r.get("ok"):
            self._show(r.get("error") or "That didn't work.", [], (r.get("errors") or [])[1:12])
            return
        self._new_id = r["story"]["id"]
        note = " It has %s to look at in the editor's Check." % state.plural(r["errors"], "problem") if r["errors"] else ""
        self._show("New draft made: \"%s\".%s" % (r["story"]["title"], note), r["summary"]["lines"], [], can_open=True)
        self.import_button.enabled = False
        state.toast("Claude's version is a new draft in your studio", "ok")

    @handle("open_button", "click")
    def open_button_click(self, **event_args):
        self.raise_event("x-close-alert", value={"open": self._new_id})

    @handle("script_box", "change")
    def script_box_change(self, **event_args):
        self.import_button.enabled = True

    def connect_click(self, event):
        event.preventDefault()
        self.raise_event("x-close-alert", value={"go": "claude"})

    @handle("close_button", "click")
    def close_button_click(self, **event_args):
        self.raise_event("x-close-alert", value={"made": self._new_id} if self._new_id else None)


def open_for(story, on_made=None):
    """Show the dialog for one novel ({"id", "title"}) and follow its answer: open the new draft, go to #claude, or
    call on_made() when a draft was made and the dialog just closed (the Studio reloads its list)."""
    from ... import router
    r = alert(ClaudeKit(story=story), buttons=[], role="app-dialog", dismissible=True, large=True)
    if not r:
        return
    if r.get("open"):
        router.go("edit", r["open"], "map")
    elif r.get("go"):
        router.go(r["go"])
    elif r.get("made") and on_made:
        on_made()
