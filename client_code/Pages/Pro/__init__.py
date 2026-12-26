from anvil import *

from ._anvil_designer import ProTemplate
from ... import lifetime, state


class Pro(ProTemplate):
    """#pro: Free vs Pro, one offer. With payments on (lifetime.gate_on()) Pro costs $29 once and "Get Pro" opens the
    checkout dialog. With payments off an admin switches it on: "Ask for Pro" sends a request to the feedback inbox
    (kind "pro"). Both give the same limits: PLANS in server_code/common.py. Keep the copy in step."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        me = state.me()
        is_pro = bool(me and me.get("plan") == "pro")
        sale = lifetime.gate_on()
        s = lifetime.status()
        self.free_guest.visible = not me
        self.free_mine.visible = bool(me) and not is_pro
        self.pro_mine.visible = is_pro
        self.buy_box.visible = sale and not is_pro
        self.pro_guest.visible = not me and not sale
        self.ask_box.visible = bool(me) and not is_pro and not sale
        self.sent_note.visible = False
        if sale:
            self.price.text = "$%g once" % float(s.get("price") or 0)
        if me:
            self.ask_hint.text = ("Pro is in early access: we switch it on by hand and email you at %s."
                                  % (me.get("email") or ""))
            state.set_control_attr(self.msg_box, "aria-label", "Tell us about your project (optional)")

    @handle("buy_button", "click")
    def buy_button_click(self, **event_args):
        lifetime.offer()

    @handle("ask_button", "click")
    def ask_button_click(self, **event_args):
        me = state.me()
        msg = "Pro request from %s (%s). %s" % (me.get("name"), me.get("email"), (self.msg_box.text or "").strip())
        if state.call("submit_feedback", "pro", msg, None, {"page": "#pro"}):
            self.ask_box.visible = False
            self.sent_note.visible = True
