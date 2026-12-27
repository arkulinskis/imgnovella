from anvil import *
from anvil.js import window

from ._anvil_designer import LandingTemplate
from ... import lifetime, state

# The app's video on the Addanapp YouTube channel (APP_MAKER/youtube/manifest.json), shown in the Watch section.
YT_VIDEO = "K722MOeIilU"
# The step-by-step how-to video (APP_MAKER/youtube/watch_both.py), the second frame in the Watch section.
YT_HOWTO = "kdLwL79DowY"


class Landing(LandingTemplate):
    """#landing (also "About" for members): the hero IS a visual novel scene (the starter art, Mira, drifting petals,
    the pitch as her dialogue box, the buttons as choices), a real novel as a 3D object to turn (NVS.example, theme/assets/
    nv-story3d.js + nv-example.json), a proof to correct (NVL.demo, nv-lines.js), how it works, test readers, tools, a live shelf, the price, questions, videos. Static copy lives in the
    template; the shelf comes from library()."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        me = bool(state.me())
        for el in (self.cta_member, self.creators_member, self.band_member):
            el.visible = me
        for el in (self.cta_guest, self.creators_guest, self.band_guest):
            el.visible = not me
        self.price_line.visible = lifetime.gate_on()   # the price shows once it can be paid
        self.dom_nodes["yt_cover"].addEventListener("click", self._play)
        self.dom_nodes["yt_cover_howto"].addEventListener("click", self._play_howto)
        self.shelf_empty.visible = False
        try:
            d = state.call_quiet("library", None, None, "popular")
        except Exception as e:
            print("library: %r" % e)
            d = None
        stories = (d or {}).get("stories") or []
        self.shelf.items = stories[:4]
        self.shelf_empty.visible = not stories

    @handle("", "show")
    def form_show(self, **event_args):
        window.NVS.example(self.dom_nodes["story3d"], self.dom_nodes["story_panel"])
        window.NVL.demo(self.dom_nodes["proof"])

    def _play(self, event):
        """Swap the video's cover for YouTube's player (privacy-enhanced); nothing loads from YouTube before this click."""
        self.dom_nodes["yt_frame"].innerHTML = (
            '<iframe src="https://www.youtube-nocookie.com/embed/' + YT_VIDEO + '?autoplay=1&rel=0&playsinline=1" '
            'title="ImgNovella video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen '
            'referrerpolicy="strict-origin-when-cross-origin"></iframe>')


    def _play_howto(self, event):
        """Swap the how-to video's cover for YouTube's player (privacy-enhanced); nothing loads from YouTube before this click."""
        self.dom_nodes["yt_frame_howto"].innerHTML = (
            '<iframe src="https://www.youtube-nocookie.com/embed/' + YT_HOWTO + '?autoplay=1&rel=0&playsinline=1" '
            'title="ImgNovella how-to video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen '
            'referrerpolicy="strict-origin-when-cross-origin"></iframe>')