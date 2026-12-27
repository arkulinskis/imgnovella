from anvil import *
from anvil.js import window

from ._anvil_designer import JamTemplate
from ... import nv, router, state


class Jam(JamTemplate):
    """#jam: start a 48-hour jam (now or at a time you pick), and the ones you know. #jam/<code>: one jam, open to anyone
    with the link: the countdown (the server's clock, NVK.countdown in nv-kit.js), join with a starter scene, publish the entry
    with one tap, read what came out. Server: server_code/Jams.py."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.code = args[0] if args else ""
        self.J = {}
        self._stop = nv.NULL
        self.all_box.visible = self.jam_box.visible = self.error_box.visible = False
        state.heading(self.jam_name, 1)
        me = bool(state.me())
        self.create_box.visible, self.guest_note.visible = me, not me
        for box, n in ((self.name_box, "60"), (self.theme_box, "120"), (self.title_box, "80")):
            state.set_control_attr(box, "maxlength", n)
        if self.code:
            self._load()
        else:
            self.all_box.visible = True
            if me:
                self._mine()

    def leave(self):
        self._halt()

    def _halt(self):
        if self._stop is not None:
            self._stop()
            self._stop = nv.NULL

    # ---- all jams
    def _mine(self):
        d = state.call("my_jams") or {}
        esc = window.UI.esc
        words = {"before": "starts ", "on": "ends ", "over": "ended "}
        self.dom_nodes["mine"].innerHTML = "".join(
            '<li><a href="%s">%s</a><span>%s%s</span></li>' % (router.href("jam", j["code"]), esc(j["name"]), words[j["phase"]],
                                                             esc(window.NVK.when(j["starts"] if j["phase"] == "before" else j["ends"])))
            for j in d.get("jams") or [])
        self.mine_box.visible = bool(d.get("jams"))

    @handle("create_button", "click")
    def create_button_click(self, **event_args):
        starts = None
        if self.later_radio.selected:
            starts = str(window.NVK.localIso(self.dom_nodes["starts"].value))
            if not starts:
                state.toast("Pick the day and the time it starts.", "error")
                return
        r = state.call("jam_create", self.name_box.text or "", self.theme_box.text or "", starts)
        if r:
            router.go("jam", r["jam"]["code"])

    @handle("now_radio", "clicked")
    def now_radio_clicked(self, **event_args):
        self.when_box.visible = self.later_radio.selected

    @handle("later_radio", "clicked")
    def later_radio_clicked(self, **event_args):
        self.when_box.visible = self.later_radio.selected

    # ---- one jam
    def _load(self):
        r = state.call_quiet("jam_get", self.code) or {"error": "Something went wrong. Please try again."}
        if not r.get("ok"):
            self.error_text.text = str(r.get("error"))
            self.error_box.visible = True
            return
        self._show(r["jam"])

    def _show(self, j):
        self.J = j
        esc, me, mine, phase = window.UI.esc, bool(state.me()), j.get("mine") or {}, j["phase"]
        self.jam_box.visible = True
        window.document.title = j["name"] + " · jam · ImgNovella"
        self.jam_name.text = j["name"]
        self.jam_by.text = "Set up by %s. A private get-together, not an official event." % ("you" if j["own"] else j["by"])
        self.theme_line.text = ("Theme: " + j["theme"]) if j["theme"] else ("The theme shows when the clock starts." if j["secret"] else "")
        self.theme_line.visible = bool(self.theme_line.text)
        self.when_line.text = "%s to %s, your time" % (window.NVK.when(j["starts"]), window.NVK.when(j["ends"]))
        self.clock_word.text = {"before": "until it starts", "on": "left to write", "over": "Time is up"}[phase]
        self.dom_nodes["clock"].hidden = phase == "over"
        self._halt()
        if phase != "over":
            self._stop = window.NVK.countdown(self.dom_nodes["clock"], j["now"], j["starts"] if phase == "before" else j["ends"], j["starts"], self._load)
        story = mine.get("story") or {}
        self.join_box.visible = phase == "on" and me and not story
        self.guest_join.visible = not me and phase != "over"
        self.wait_line.visible = phase == "before" and me
        self.entry_box.visible = bool(story)
        if story:
            st = story.get("stats") or {}
            self.entry_line.text = "%s: %s, %s, %s words. %s" % (story["title"], state.plural(st.get("scenes") or 0, "scene"), state.plural(st.get("endings") or 0, "ending"),
                                                               "{:,}".format(st.get("words") or 0), "Published." if story["status"] == "public" else "Not published yet: publishing shows it to everyone on Discover.")
            state.set_attr(self.edit_link, "href", router.href("edit", story["id"], "write"))
            self.publish_button.text = "Publish my latest version" if story["status"] == "public" else "Publish my entry"
        if self.join_box.visible and not self.dom_nodes["starters"].innerHTML:
            self.dom_nodes["starters"].innerHTML = "".join(
                '<label class="jm-st"><input type="radio" name="jm-starter" value="%s"%s><span class="jm-pic"><img alt="" src="%s">%s</span><b>%s</b><small>%s</small></label>' % (
                    esc(s["key"]), " checked" if i == 0 else "", esc(nv.img(s["img"])), '<img class="who" alt="" src="%s">' % esc(nv.img(s["who"])) if s["who"] else "",
                    esc(s["name"]), esc(s["about"])) for i, s in enumerate(j["starters"]))
            self.genre_box.items = j["genres"]
            self.genre_box.placeholder = "Choose a genre"
            self.genre_box.include_placeholder = True
        self.entries_box.visible = bool(j["entries"]) or phase != "before"
        self.people_line.text = "%s joined, %s published." % (state.plural(j["people"], "writer"), len(j["entries"]))
        self.dom_nodes["entries"].innerHTML = "".join(
            '<li><a href="%s">%s<b>%s</b></a><small>by %s, about %d min%s</small></li>' % (
                router.href("play", e["slug"]), '<img alt="" loading="lazy" src="%s">' % esc(nv.img(e["cover"])) if e["cover"] else "", esc(e["title"]), esc(e["author"]),
                e["minutes"] or 1, ", after the bell" if e["late"] else "") for e in j["entries"])
        self.delete_button.visible = bool(j["own"])

    @handle("join_button", "click")
    def join_button_click(self, **event_args):
        picked = self.dom_nodes["starters"].querySelector("input:checked")
        r = state.call("jam_join", self.code, str(getattr(picked, "value", "blank")), self.title_box.text or "", self.genre_box.selected_value or "")
        if r:
            state.toast("You are in. The clock is running!", "ok")
            router.go("edit", r["story_id"], "write")

    @handle("publish_button", "click")
    def publish_button_click(self, **event_args):
        r = state.call("jam_publish", self.code)
        if r:
            state.toast("It's live. Well done!", "ok")
            self._show(r["jam"])

    @handle("copy_button", "click")
    def copy_button_click(self, **event_args):
        nv.copy_text(window.location.origin + window.location.pathname + "#jam/" + self.code)

    @handle("signin_button", "click")
    def signin_button_click(self, **event_args):
        router.remember_after(window.location.hash)
        router.go("auth", "signup")

    @handle("delete_button", "click")
    def delete_button_click(self, **event_args):
        if confirm("The countdown and the list of entries go away. Everybody keeps their novel.", title="Delete this jam?", buttons=[("Cancel", False), ("Delete", True)], role="app-dialog"):
            if state.call("jam_delete", self.code):
                router.go("jam")
