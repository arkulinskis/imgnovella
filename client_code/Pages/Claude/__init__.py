from anvil import *

from ._anvil_designer import ClaudeTemplate
from ... import nv, state


class Claude(ClaudeTemplate):
    """#claude: how to work with your own Claude (copy/paste, download/upload, a direct connection), personal API keys
    (server_code/ApiKeys.py) and the ready-to-paste connector address / Claude Code command for the MCP server
    (server_code/McpServer.py). A new key is shown once, right after it's made."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        state.heading(self.heading, 1)
        state.set_control_attr(self.name_box, "maxlength", "60")
        self.keys.add_event_handler("x-revoke", self._revoke)
        self.new_box.visible = False
        self._origin = ""
        self.load()

    def load(self):
        r = state.call("list_api_keys")
        if not r:
            return
        self._origin = r["origin"]
        active = [k for k in r["keys"] if k["active"]]
        self.keys.items = r["keys"]
        self.empty_line.visible = not r["keys"]
        self.make_button.enabled = len(active) < r["max_keys"]
        o = self._origin
        self.dev_text.text = "\n".join([
            "MCP server (Streamable HTTP, JSON replies):",
            "  POST %s/mcp            Authorization: Bearer ink_..." % o,
            "  POST %s/mcp/ink_...    (key in the address, for connector settings without headers)" % o,
            "  tools: get_guide, list_novels, read_novel, check_novel, save_novel",
            "",
            "HTTP API (Authorization: Bearer ink_...):",
            "  GET  %s/v1/guide            the story.novella rules" % o,
            "  GET  %s/v1/novels           your novels" % o,
            "  GET  %s/v1/novels/<id>      one novel as story.novella" % o,
            "  POST %s/v1/check            {\"script\", \"novel_id\"?}" % o,
            "  POST %s/v1/novels           {\"script\", \"novel_id\"?, \"update_this_draft\"?} -> a new draft" % o,
        ])

    @handle("name_box", "pressed_enter")
    def name_box_pressed_enter(self, **event_args):
        self.make_button_click()

    @handle("make_button", "click")
    def make_button_click(self, **event_args):
        name = (self.name_box.text or "").strip()
        if len(name) < 2:
            state.toast('Give the key a name, like "Claude on my laptop".', "error")
            state.focus(self.name_box)
            return
        r = state.call("create_api_key", name, bool(self.write_box.checked))
        if not r:
            return
        key, o = r["key"], r["origin"]
        self.url_text.text = "%s/mcp/%s" % (o, key)
        self.cc_text.text = 'claude mcp add --transport http imgnovella %s/mcp --header "Authorization: Bearer %s"' % (o, key)
        self.key_text.text = key
        self.new_box.visible = True
        self.name_box.text = ""
        state.live(self.url_text)
        self.load()

    @handle("copy_url", "click")
    def copy_url_click(self, **event_args):
        nv.copy_text(self.url_text.text)

    @handle("copy_cc", "click")
    def copy_cc_click(self, **event_args):
        nv.copy_text(self.cc_text.text)

    @handle("copy_key", "click")
    def copy_key_click(self, **event_args):
        nv.copy_text(self.key_text.text)

    def _revoke(self, key=None, **event_args):
        if not key:
            return
        if confirm("Claude (or any tool) using it loses access straight away. You can make a new key any time.",
                   title='Revoke "%s"?' % key["name"], buttons=[("Cancel", False), ("Revoke", True)], role="app-dialog"):
            if state.call("revoke_api_key", key["id"]):
                state.toast("Key revoked", "ok")
                self.load()
