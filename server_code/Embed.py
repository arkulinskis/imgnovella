"""The embeddable player: GET /_/api/embed/<slug> is a small page with only the player and one published novel, made for
an <iframe> on a blog, a devlog or itch.io.

Why it is safe in other people's pages, and theirs in ours: the novel arrives as JSON in a non-script tag, every text is
escaped by the player (nv-runtime.js), and the Content-Security-Policy lets the page run only our own two script files:
no inline script, so nothing a creator types can run. The app itself still can't be framed (allow_embedding: false).

Only for novels that are published, not taken down, and whose creator switched on Settings -> "Let other sites show it"
(settings.embed of the working copy, so switching it off stops every embed at once).

Reads here are counted apart from the plays (Stories.embed_counts, only the creator sees them): anyone can call the counting
address, so it must never move a novel up in Discover. Only totals are kept, nothing about the reader or the website.
"""
import json
import re

import anvil.server
from anvil.tables import app_tables

from . import ApiKeys
from . import common as C
from . import Stories

SLUG = re.compile(r"^[0-9a-f]{8}$")


def _esc(s):
    return str(s or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;").replace("'", "&#39;")


def _origins():
    """(the app's own origin for theme files and links, the API address for pictures)."""
    api = str(ApiKeys.api_origin()).rstrip("/")
    return re.sub(r"/_/api$", "", api), api


def allowed(r):
    return (r is not None and r["status"] in ("public", "unlisted") and bool(r["published"]) and not r["hidden"]
            and ((r["data"] or {}).get("settings") or {}).get("embed") is True)


def page(body, app, title, status=200):
    hosts = [m.group(0) for m in (re.match(r"^https?://[^/]+", x) for x in _origins()) if m]
    src = " ".join(sorted(set(hosts))) or "'self'"   # the app and its API can have different addresses
    csp = ("default-src 'none'; base-uri 'none'; form-action 'none'; script-src %s; style-src %s 'unsafe-inline' https://fonts.googleapis.com; "
           "font-src https://fonts.gstatic.com; img-src %s data:; media-src %s; connect-src %s; frame-ancestors *" % (src, src, src, src, src))
    html = ("<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
            "<meta name=\"robots\" content=\"noindex\"><title>%s</title>"
            "<link href=\"https://fonts.googleapis.com/css2?family=Andika:wght@400;700&amp;family=Baloo+2:wght@700;800&amp;family=Nunito:wght@400;700;800&amp;display=swap\" rel=\"stylesheet\">"
            "<link href=\"%s/_/theme/nv-embed.css\" rel=\"stylesheet\"></head><body>%s</body></html>" % (_esc(title), _esc(app), body))
    return anvil.server.HttpResponse(status, html, headers={"Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp,
                                                            "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin",
                                                            "Cache-Control": "public, max-age=60"})


@anvil.server.http_endpoint("/embed/:slug", methods=["GET"])
def embed(slug, **kw):
    app, api = _origins()
    r = app_tables.stories.get(slug=slug) if isinstance(slug, str) and SLUG.match(slug) else None
    if r is None or not allowed(r):
        return page("<div class=\"em-gone\"><p>This novel isn't available here.</p><a href=\"%s/#discover\" target=\"_blank\" rel=\"noopener\">"
                    "Find another one on ImgNovella</a></div>" % _esc(app), app, "ImgNovella", 404)
    data = json.dumps({"story": Stories.public_doc(r["published"]), "slug": r["slug"], "title": r["title"], "author": C.public_name(r["owner"]), "app": app, "api": api})
    data = data.replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    link = "%s/#play/%s" % (app, r["slug"])
    body = ("<div id=\"nv\"></div><p class=\"em-bar\"><a href=\"%s\" target=\"_blank\" rel=\"noopener\">Open on ImgNovella</a>"
            "<a href=\"%s\" target=\"_blank\" rel=\"noopener\">Report</a></p>"
            "<script type=\"application/json\" id=\"nv-data\">%s</script><script src=\"%s/_/theme/nv-runtime.js\"></script>"
            "<script src=\"%s/_/theme/nv-embed.js\"></script>" % (_esc(link), _esc(link), data, _esc(app), _esc(app)))
    return page(body, app, r["title"])


@anvil.server.http_endpoint("/embed-count/:slug/:what", methods=["POST"])
def embed_count(slug, what, **kw):
    r = app_tables.stories.get(slug=slug) if isinstance(slug, str) and SLUG.match(slug) else None
    if what not in ("starts", "endings") or r is None or not allowed(r):
        return anvil.server.HttpResponse(404, "Not found", headers={"Content-Type": "text/plain"})
    Stories.bump_embed(r, what)
    return anvil.server.HttpResponse(200, "ok", headers={"Content-Type": "text/plain", "Cache-Control": "no-store"})
