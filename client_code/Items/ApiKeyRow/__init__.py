from anvil import *

from ._anvil_designer import ApiKeyRowTemplate
from ... import state


class ApiKeyRow(ApiKeyRowTemplate):
    """#claude -> Your keys: one API key (name, first characters, read only or saves drafts, last used) and Revoke,
    which goes to the page as an x-revoke event."""

    def __init__(self, **properties):
        super().__init__(**properties)
        k = self.item
        self.name.text = k["name"]
        used = ("last used " + state.ago(k["last_used"])) if k.get("last_used") else "not used yet"
        self.detail.text = "%s… · %s · %s · made %s" % (k["prefix"], "saves drafts" if k["can_write"] else "read only", used,
                                                       state.short_date(k["created"]))
        if k["active"]:
            self.state_badge.text, self.state_badge.role = "Active", ["badge", "badge-good"]
        else:
            self.state_badge.text, self.state_badge.role = "Revoked", ["badge"]
        self.revoke_button.visible = bool(k["active"])

    @handle("revoke_button", "click")
    def revoke_button_click(self, **event_args):
        self.parent.raise_event("x-revoke", key=self.item)
