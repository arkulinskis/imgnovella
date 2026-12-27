from anvil import *
from anvil.js import window

from ._anvil_designer import PlayerTemplate
from ... import nv


class Player(PlayerTemplate):
    """The visual novel player in a page: NV.mount(host, story, opts) from theme/assets/nv-runtime.js (title screen,
    saves, rollback, endings, gallery, mini-games, music). The player keeps its saves in this browser
    (localStorage nvp:<storage key>)."""

    def __init__(self, **properties):
        self.player = nv.NULL
        self._hooks = {}
        super().__init__(**properties)

    def play(self, data, storage_key, title="", author="", on_start=None, on_ending=None, on_choice=None, choice_pcts=None,
             on_scene=None, on_line=None, on_wait=None, on_follow=None, following=None):
        """choice_pcts: {choice id: percent of readers} for "38% of readers chose this" after each pick (or None).
        on_scene(scene id) at every scene; on_line({scene, k, who, text}) at every line shown (beta notes);
        on_wait(episode number) at "To be continued"; on_follow() -> bool toggles following from that card."""
        self.stop()
        self._hooks = {"start": on_start, "ending": on_ending, "choice": on_choice, "scene": on_scene, "line": on_line, "wait": on_wait}
        opts = nv.js_value({"storageKey": storage_key, "meta": {"title": title, "author": author}, "branding": False,
                            "choicePcts": choice_pcts or {}})
        opts.resolve = window.NVT.img
        opts.onStart = self._started
        opts.onEnding = self._ended
        opts.onChoice = self._chose
        if on_scene:
            opts.onScene = self._entered
        if on_line:
            opts.onLine = self._line
        if on_wait:
            opts.onWait = self._waits
        if on_follow:
            opts.onFollow, opts.following = on_follow, following
        self.player = window.NV.mount(self.dom_nodes["host"], nv.js_value(data), opts)

    def _started(self, *args):
        fn = self._hooks.get("start")
        if fn:
            fn()

    def _ended(self, scene_id=None, *args):
        fn = self._hooks.get("ending")
        if fn:
            fn(scene_id)

    def _chose(self, choice_id=None, *args):
        fn = self._hooks.get("choice")
        if fn:
            fn(choice_id)

    def _entered(self, scene_id=None, *args):
        fn = self._hooks.get("scene")
        if fn and scene_id:
            fn(str(scene_id))

    def _line(self, line=None, *args):
        fn = self._hooks.get("line")
        if fn and line is not None:
            fn(nv.py_value(line))

    def _waits(self, n=None, *args):
        fn = self._hooks.get("wait")
        if fn:
            fn(int(n or 2))

    def stop(self):
        if self.player is not None:
            self.player.destroy()
            self.player = nv.NULL

    @handle("", "hide")
    def form_hide(self, **event_args):
        self.stop()
