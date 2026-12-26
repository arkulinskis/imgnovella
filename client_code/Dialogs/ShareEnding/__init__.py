from anvil import *
from anvil.js import window

from ._anvil_designer import ShareEndingTemplate
from ... import nv, state


class ShareEnding(ShareEndingTemplate):
    """Play page → "Share this ending": a picture drawn in the browser (NVT.endingCard in nv-tools.js) with the cover,
    the novel's title, the kind of ending and how rare it is. The ending's name stays out unless the reader ticks it.
    card = {title, author, cover, kind, ending, pct (None until 5 readers finished), found, total, link}"""

    def __init__(self, card=None, **properties):
        self.card = card or {}
        super().__init__(**properties)

    @handle("", "show")
    def form_show(self, **event_args):
        self._draw()

    def _draw(self):
        canvas = window.NVT.endingCard(nv.js_value(dict(self.card, spoil=bool(self.spoil_box.checked))))
        self.dom_nodes["host"].replaceChildren(canvas)
        self.canvas = canvas

    @handle("spoil_box", "change")
    def spoil_box_change(self, **event_args):
        self._draw()

    @handle("save_button", "click")
    def save_button_click(self, **event_args):
        if window.NVT.saveCard(self.canvas, self.card.get("title") or "ending"):
            state.toast("Saved to your downloads", "ok")
        else:
            state.toast("Your browser wouldn't save the picture. A screenshot works too.", "error")

    @handle("share_button", "click")
    def share_button_click(self, **event_args):
        if not window.NVT.shareCard(self.canvas, self.card.get("title") or "", self.card.get("link") or ""):
            nv.copy_text(self.card.get("link") or "")   # no share sheet on this device: the link, and Save for the picture

    @handle("close_button", "click")
    def close_button_click(self, **event_args):
        self.raise_event("x-close-alert", value=None)
