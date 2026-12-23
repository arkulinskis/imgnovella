import json

from anvil import *
import anvil.server

from ._anvil_designer import NewNovelTemplate
from ... import nv, state

HINTS = {
    "starter": 'The starter story is "Cherry Blossom Promise": 9 scenes, 3 endings, variables and a timed choice, '
               "so you learn by remixing.",
    "blank": "A blank page has one scene and a background.",
    "twine": "Bring a story you wrote in Twine and give it pictures, characters and music.",
    "claude": "Have your own Claude write the whole novel, then playtest and polish it here.",
}


class NewNovel(NewNovelTemplate):
    """Studio -> New novel: a title, the starter story, a blank page an import from Twine (Twee text or a
    published Twine 2 .html, parsed by server_code/TwineImport.py), or a story.novella your Claude wrote
    (server_code/ClaudeKit.py), and its stage shape (fits any screen, phone, tablet, laptop or widescreen).
    Closes with {"id", "template", "info"} of the new novel, or None."""

    def __init__(self, **properties):
        super().__init__(**properties)
        state.set_control_attr(self.title_box, "maxlength", "80")
        for rb in (self.starter_radio, self.blank_radio, self.twine_radio, self.claude_radio):
            rb.add_event_handler("clicked", self._mode)
        self._mode()

    def _template(self):
        if self.twine_radio.selected:
            return "twine"
        if self.claude_radio.selected:
            return "claude"
        return "starter" if self.starter_radio.selected else "blank"

    def _mode(self, **event_args):
        t = self._template()
        self.twine_box.visible = t == "twine"
        self.claude_box.visible = t == "claude"
        self.tpl_hint.text = HINTS[t]
        self.create_button.text = "Import" if t in ("twine", "claude") else "Create"

    @handle("rules_button", "click")
    def rules_button_click(self, **event_args):
        r = state.call("claude_guide")
        if r:
            nv.copy_text("Please write a visual novel for ImgNovella: <YOUR IDEA HERE>.\nAnswer with the whole story.novella "
                         "in one code block, following these rules exactly.\n\n" + r["text"])
            state.toast("Rules copied. Paste them into Claude with your idea.", "ok")

    @handle("claude_file", "change")
    def claude_file_change(self, file=None, **event_args):
        if not file:
            return
        r = state.call("claude_read_file", file)
        self.claude_file.clear()
        if r:
            self.claude_text.text = r["text"]
            state.toast("Loaded %s" % (file.name or "your file"), "ok")

    @handle("twine_file", "change")
    def twine_file_change(self, file=None, **event_args):
        if not file:
            return
        try:
            self.twine_text.text = file.get_bytes().decode("utf-8", "replace")
            state.toast("Loaded %s" % (file.name or "your file"), "ok")
        except Exception:
            state.toast("We couldn't read that file. Try exporting it as Twee.", "error")
        self.twine_file.clear()

    @handle("cancel_button", "click")
    def cancel_button_click(self, **event_args):
        self.raise_event("x-close-alert", value=None)

    @handle("title_box", "pressed_enter")
    def title_box_pressed_enter(self, **event_args):
        self.create_button_click()

    @handle("create_button", "click")
    def create_button_click(self, **event_args):
        title = (self.title_box.text or "").strip()
        template = self._template()
        shape = next((r.value for r in (self.auto_radio, self.portrait_radio, self.tablet_radio, self.landscape_radio,
                                        self.wide_radio) if r.selected), "auto")
        if template == "claude":
            text = (self.claude_text.text or "").strip()
            if not text:
                state.toast("Paste Claude's story.novella or upload it first.", "error")
                return
            if title:  # a title typed here wins over Claude's (a later !meta line overrides an earlier one)
                text += "\n!meta title=%s\n" % json.dumps(title)
            r = anvil.server.call("claude_import", text, None, "paste")
            if not r.get("ok"):
                alert("\n".join([r.get("error") or "That didn't work."] + (r.get("errors") or [])[1:10]),
                      title="Claude's story needs a fix first", role="app-dialog")
                return
            self.raise_event("x-close-alert", value={"id": r["story"]["id"], "template": template})
            return
        if template == "twine":
            text = self.twine_text.text or ""
            if not text.strip():
                state.toast("Paste your Twee text or choose a Twine file first.", "error")
                return
            r = state.call("import_twine", title, text, shape)
            if r:
                self.raise_event("x-close-alert", value={"id": r["story"]["id"], "template": template, "info": r.get("info") or {}})
            return
        if len(title) < 2:
            state.toast("Please give your novel a title.", "error")
            return
        r = state.call("create_story", title, template, shape)
        if r:
            self.raise_event("x-close-alert", value={"id": r["story"]["id"], "template": template})
