"""The ImgNovella HTTP API for a creator's own tools (scripts, Claude Code with curl). Same rules and functions as the
MCP server (McpServer.py); key from the #claude page:

    Authorization: Bearer ink_...

    GET  /_/api/v1/guide                 the story.novella rules (text/markdown)
    GET  /_/api/v1/novels                your novels
    GET  /_/api/v1/novels/<id>           one novel as a story.novella script (text/plain)
    POST /_/api/v1/check                 {"script", "novel_id"?} -> problems and what changed, nothing saved
    POST /_/api/v1/novels                {"script", "novel_id"?, "update_this_draft"?} -> a new draft (needs a key that can save)

Ids look like "169207-4096". Answers are JSON {"ok": true, ...} or {"ok": false, "error": "..."} with a 4xx code.
"""
import json

import anvil.server

from . import ApiKeys, McpServer as M


def _json(status, data):
    return anvil.server.HttpResponse(status, json.dumps(data, ensure_ascii=False),
                                     headers={"Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
                                              "X-Content-Type-Options": "nosniff"})


def _text(text, kind="text/plain"):
    return anvil.server.HttpResponse(200, text, headers={"Content-Type": kind + "; charset=utf-8", "Cache-Control": "no-store",
                                                          "X-Content-Type-Options": "nosniff"})


def _body():
    try:
        b = anvil.server.request.body_json
        b = b() if hasattr(b, "__call__") else b
    except Exception as e:
        print("api body: %r" % (e,))
        raise M.Problem("The request body must be JSON.")
    if not isinstance(b, dict):
        raise M.Problem("The request body must be a JSON object.")
    return b


def _serve(fn, raw=None):
    auth = M._header("authorization")
    k, u, err = ApiKeys.authenticate(auth[7:] if auth.lower().startswith("bearer ") else M._header("x-imgnovella-key"))
    if err:
        return _json(err[0], {"ok": False, "error": err[1]})
    try:
        out = fn(k, u)
    except M.Problem as p:
        status = 403 if "read only" in p.message else 404 if "no novel with id" in p.message else 400
        return _json(status, {"ok": False, "error": p.message})
    if raw:
        return _text(out[raw], "text/markdown" if raw == "guide" else "text/plain")
    return _json(200, dict(out, ok=True))


@anvil.server.http_endpoint("/v1/guide", methods=["GET"])
def guide(**q):
    return _serve(lambda k, u: M.t_get_guide(k, u, {}), raw="guide")


@anvil.server.http_endpoint("/v1/novels", methods=["GET", "POST"])
def novels(**q):
    if (anvil.server.request.method or "GET").upper() == "POST":
        return _serve(lambda k, u: M.t_save_novel(k, u, _body()))
    return _serve(lambda k, u: M.t_list_novels(k, u, {}))


@anvil.server.http_endpoint("/v1/check", methods=["POST"])
def novels_check(**q):
    return _serve(lambda k, u: M.t_check_novel(k, u, _body()))


@anvil.server.http_endpoint("/v1/novels/:novel_id", methods=["GET"])
def novel(novel_id, **q):
    return _serve(lambda k, u: M.t_read_novel(k, u, {"novel_id": novel_id}), raw="script")
