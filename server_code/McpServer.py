"""ImgNovella as an MCP server: a creator's own Claude reads their novels and saves rewritten ones as new drafts.

Streamable HTTP transport, JSON replies only (no server-sent events), stateless:

    POST https://imgnovella.arvifun.com/_/api/mcp            with the header  Authorization: Bearer ink_...
    POST https://imgnovella.arvifun.com/_/api/mcp/ink_...    the key in the address, for apps that can't send headers
                                                              (claude.ai / Claude Desktop custom connectors)

Make the key on the #claude page. Tools: get_guide, list_novels, read_novel, check_novel, save_novel (ClaudeKit does
the work; the same functions back the HTTP API in ApiRoutes.py). Saving never overwrites the creator's novels: see
ClaudeKit.save_from_claude.
"""
import json
import re
import urllib.parse

import anvil.server
from anvil.tables import app_tables
import anvil.tables as tables

from . import common as C
from . import ApiKeys, ClaudeKit, Stories
from . import NovellaScript as N

PROTOCOLS = ("2025-06-18", "2025-03-26", "2024-11-05")
SERVER_INFO = {"name": "imgnovella", "title": "ImgNovella", "version": "1.0.0"}
INSTRUCTIONS = ("ImgNovella makes visual novels. Call get_guide once before writing (it has the story.novella format), "
                "list_novels to find a novel, read_novel to get it as a script, then rewrite the WHOLE script, run "
                "check_novel until it reports no errors, and save_novel. Saving makes a new draft next to the original "
                "(never overwriting it); give the person the edit link from the answer.")


class Problem(Exception):
    def __init__(self, message):
        Exception.__init__(self, message)
        self.message = message


def sid(row_id):
    """Anvil row ids look like "[169207,4096]"; tools get "169207-4096"."""
    m = re.match(r"^\[(\d+),(\d+)\]$", str(row_id or ""))
    return "%s-%s" % m.groups() if m else row_id


def rid(value):
    m = re.match(r"^(\d+)-(\d+)$", str(value or "").strip())
    return "[%s,%s]" % m.groups() if m else str(value or "").strip()


def app_origin():
    try:
        return str(anvil.server.get_app_origin()).rstrip("/")
    except Exception as e:  # no request context (tests)
        print("app origin: %r" % (e,))
        return ClaudeKit.APP_URL


def edit_link(row):
    return app_origin() + "/#edit/" + urllib.parse.quote(row.get_id(), safe="")


def _novel(u, novel_id):
    r = ClaudeKit.owned(rid(novel_id), u)
    if r is None:
        raise Problem("There's no novel with id %s in your studio. Use list_novels to see the ids." % novel_id)
    return r


# ----------------------------------------------------------------------------------------------- the tools
def t_get_guide(k, u, a):
    return {"guide": N.GUIDE}


def t_list_novels(k, u, a):
    out = []
    for r in app_tables.stories.search(tables.order_by("updated", ascending=False), owner=u):
        st = r["stats"] or {}
        info = Stories.claude_info(r) or {}
        out.append({"id": sid(r.get_id()), "title": r["title"], "status": r["status"] or "draft", "genre": r["genre"] or "",
                    "scenes": st.get("scenes", 0), "endings": st.get("endings", 0), "words": st.get("words", 0),
                    "updated": C.iso(r["updated"]), "claude_draft": bool(info),
                    "rewritten_from": info.get("from_title") if info else None})
    return {"novels": out}


def t_read_novel(k, u, a):
    r = _novel(u, a.get("novel_id"))
    return {"id": sid(r.get_id()), "title": r["title"], "script": ClaudeKit.script_of(r), "claude_draft": bool(Stories.claude_info(r)),
            "can_update_in_place": ClaudeKit.is_claude_draft(r)}


def t_check_novel(k, u, a):
    r = _novel(u, a["novel_id"]) if a.get("novel_id") else None
    data, meta, problems, errors = ClaudeKit.check_script(a.get("script"), r)
    if errors:
        return {"valid": False, "errors": errors[:40], "problems": []}
    return {"valid": not [p for p in problems if p["lvl"] == "error"], "errors": [], "problems": problems[:60],
            "changes": N.summarize((r["data"] if r is not None else None) or {}, data)["lines"]}


def t_save_novel(k, u, a):
    if not k["can_write"]:
        raise Problem("This key is read only. Make a key that can save drafts on the Claude page.")
    base = a.get("novel_id")
    res = ClaudeKit.save_from_claude(u, a.get("script"), rid(base) if base else None, "mcp", bool(a.get("update_this_draft")))
    if not res.get("ok"):
        raise Problem(res.get("error") + ("\n" + "\n".join(res.get("errors") or []) if res.get("errors") else ""))
    row = C.row_by_id(app_tables.stories, res["story"]["id"])
    return {"id": sid(row.get_id()), "title": row["title"], "mode": res["mode"], "edit_link": edit_link(row),
            "changes": res["summary"]["lines"], "errors": res["errors"], "warnings": res["warnings"],
            "problems": res["problems"][:20],
            "note": ("Saved as a new draft next to the original." if res["mode"] == "new" else "Updated this Claude draft.") +
                    " The person can open it with the edit link and press Playtest."}


TOOLS = [
    ("get_guide", t_get_guide, "The story.novella format and rules. Read it once before writing or changing a novel.", {}, [], True),
    ("list_novels", t_list_novels, "The person's novels in ImgNovella: id, title, status, size, and whether it is a Claude draft.", {}, [], True),
    ("read_novel", t_read_novel, "One novel as a story.novella script (the whole story, plus the pictures and sounds it may use).",
     {"novel_id": {"type": "string", "description": "The novel's id from list_novels."}}, ["novel_id"], True),
    ("check_novel", t_check_novel, "Check a story.novella script without saving: format errors, dead ends, unknown scenes, "
     "characters, variables and pictures, unreachable endings, and what changed compared with novel_id.",
     {"script": {"type": "string", "description": "The whole story.novella text."},
      "novel_id": {"type": "string", "description": "Optional: the novel it was rewritten from (to check its pictures and list the changes)."}},
     ["script"], True),
    ("save_novel", t_save_novel, "Save a story.novella script as a NEW draft novel (a copy of novel_id with its pictures and sounds, "
     "or a brand-new novel without novel_id). The original is never changed. With update_this_draft=true and a novel_id that is "
     "an unpublished Claude draft, that draft is updated instead. Returns the edit link and what changed.",
     {"script": {"type": "string", "description": "The whole story.novella text (check it with check_novel first)."},
      "novel_id": {"type": "string", "description": "The novel this was rewritten from (recommended: keeps its pictures and sounds)."},
      "update_this_draft": {"type": "boolean", "description": "Update novel_id itself; only allowed for an unpublished Claude draft."}},
     ["script"], False),
]
BY_NAME = {t[0]: t for t in TOOLS}


def tool_list():
    out = []
    for name, fn, desc, props, req, ro in TOOLS:
        out.append({"name": name, "description": desc, "inputSchema": {"type": "object", "properties": props, "required": req},
                    "annotations": {"readOnlyHint": ro, "destructiveHint": False, "idempotentHint": ro, "openWorldHint": False}})
    return out


def call_tool(k, u, name, args):
    """MCP tools/call -> a CallToolResult."""
    t = BY_NAME.get(name)
    if t is None:
        return {"content": [{"type": "text", "text": "Unknown tool: %s" % name}], "isError": True}
    try:
        res = t[1](k, u, args if isinstance(args, dict) else {})
    except Problem as p:
        return {"content": [{"type": "text", "text": p.message}], "isError": True}
    if name == "read_novel":
        text = "Novel %s (%s)%s\n\n%s" % (res["id"], res["title"], ", a Claude draft you may update in place" if res["can_update_in_place"] else "",
                                           res["script"])
    elif name == "get_guide":
        text = res["guide"]
    else:
        text = json.dumps(res, ensure_ascii=False, indent=1)
    return {"content": [{"type": "text", "text": text}], "structuredContent": res if name not in ("get_guide",) else None, "isError": False}


# ----------------------------------------------------------------------------------------------- JSON-RPC
def _rpc_error(mid, code, message):
    return {"jsonrpc": "2.0", "id": mid, "error": {"code": code, "message": message}}


def handle(k, u, msg):
    """One JSON-RPC message -> its reply (None for notifications)."""
    if not isinstance(msg, dict) or msg.get("jsonrpc") != "2.0" or not isinstance(msg.get("method"), str):
        return _rpc_error(msg.get("id") if isinstance(msg, dict) else None, -32600, "Invalid request")
    mid, method, params = msg.get("id"), msg["method"], msg.get("params") or {}
    if "id" not in msg:
        return None  # notifications (initialized, cancelled ...) need no answer
    if method == "initialize":
        want = params.get("protocolVersion")
        return {"jsonrpc": "2.0", "id": mid, "result": {
            "protocolVersion": want if want in PROTOCOLS else PROTOCOLS[0], "capabilities": {"tools": {"listChanged": False}},
            "serverInfo": SERVER_INFO, "instructions": INSTRUCTIONS}}
    if method == "ping":
        return {"jsonrpc": "2.0", "id": mid, "result": {}}
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": mid, "result": {"tools": tool_list()}}
    if method == "tools/call":
        res = call_tool(k, u, params.get("name"), params.get("arguments"))
        if res.get("structuredContent") is None:
            res.pop("structuredContent", None)
        return {"jsonrpc": "2.0", "id": mid, "result": res}
    if method in ("resources/list", "prompts/list"):
        return {"jsonrpc": "2.0", "id": mid, "result": {method.split("/")[0]: []}}
    return _rpc_error(mid, -32601, "Method not found: %s" % method)


def _json(status, data, extra=None):
    h = {"Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}
    h.update(extra or {})
    return anvil.server.HttpResponse(status, "" if data is None else json.dumps(data, ensure_ascii=False), headers=h)


def _header(name):
    h = getattr(anvil.server.request, "headers", None) or {}
    for k in h:
        if k.lower() == name:
            return h[k] or ""
    return ""


def serve(token):
    method = (getattr(anvil.server.request, "method", None) or "GET").upper()
    if method != "POST":
        return _json(405, {"error": "This MCP server answers POST requests only (no event stream)."}, {"Allow": "POST"})
    k, u, err = ApiKeys.authenticate(token)
    if err:
        return _json(err[0], _rpc_error(None, -32001, err[1]))
    try:
        b = anvil.server.request.body_json
        body = b() if hasattr(b, "__call__") else b
    except Exception as e:
        print("mcp body: %r" % (e,))
        return _json(400, _rpc_error(None, -32700, "Parse error: send JSON-RPC 2.0 as JSON."))
    if isinstance(body, list):
        out = [r for r in (handle(k, u, m) for m in body) if r is not None]
        return _json(200, out) if out else _json(202, None)
    reply = handle(k, u, body)
    return _json(202, None) if reply is None else _json(200, reply)


@anvil.server.http_endpoint("/mcp", methods=["POST", "GET", "DELETE"])
def mcp(**query):
    auth = _header("authorization")
    return serve(auth[7:] if auth.lower().startswith("bearer ") else _header("x-imgnovella-key"))


@anvil.server.http_endpoint("/mcp/:key", methods=["POST", "GET", "DELETE"])
def mcp_with_key(key, **query):
    return serve(key)
