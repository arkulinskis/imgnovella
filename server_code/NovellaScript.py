"""ImgNovella story scripts (.novella): a whole novel as plain text that a person and their Claude can read and rewrite.

This one file is the format. The server uses it (Stories / ClaudeKit / McpServer), and the "Download for Claude"
zip ships an exact copy of it as `novella.py`, so someone's Claude can check a rewritten story on their own computer:

    python novella.py check story.novella        -> problems, or "OK: no problems found"
    python novella.py json story.novella         -> the story document as JSON

It is plain Python 3 with no imports outside the standard library and nothing from Anvil.

    to_script(data, meta, assets)  story document (Stories.clean_story shape) -> script text
    parse(text)                    script text -> (story document, meta, errors)   (errors: ["line 12: ..."])
    check(data, assets)            story document -> [{"lvl": "error" | "warn", "msg", "scene"}]
    summarize(old, new)            what changed between two story documents -> {"lines": [...], ...}
    GUIDE                          the format rules (CLAUDE.md in the zip, the MCP get_guide tool, Copy for Claude)

The format, line by line (the full rules with examples are in GUIDE):

    # comment                                  ignored (the header comments list the pictures and sounds you can use)
    !story start=s_start                       which scene the novel starts in
    !meta title="..." genre=Mystery rating=Everyone tags="cozy, cats" blurb="..."
    !settings orientation=portrait textbox=sakura font=rounded accent=#ff4f8b cps=45 ...
    !char id=mira name="Mira" color=#ff4f8b    a character, then its poses:
    !pose char=mira name=happy img=demo:mira-happy
    !var name=trust type=number init=0 note="How much Mira trusts you"
    == s_start "Opening" x=0 y=0               a scene (id, name, map position); everything below belongs to it
    mira [happy]: Hello, [player]!             a line said by a character (optional pose in [ ])
    > The wind picks up.                       narration
    @bg img=demo:bg-sakura-park fx=fade        any other step: @type key=value ...
    [if trust > 2] mira: I trust you.          a condition in front of any step
    * "Hold her hand" -> s_hand if="trust > 1" mode=lock hint="She needs to trust you" once=true set="trust + 1; met = true"
    -> s_next                                  "then go to" when the scene has no choices
    !timer secs=10 pick=c_wait                 readers have 10 seconds to choose, then the choice with id c_wait is picked
    !ending kind=good title="Together" text="..."
    !mood name=happy                           an expression the whole novel uses (every character should have it)
    !episode scene=s_ch2 title="Two"           the scene where the next episode begins
    !credit file=i0a1b... by="Ana" lic=ccby src="https://..."   where a picture or sound came from
    !lang code=fr name="Francais" on=true      a translation, then one !tr line per text:
    !tr lang=fr at=s_start from="Hello!" to="Bonjour !"
"""
import json
import re
import sys

VERSION = 1
ID = re.compile(r"^[A-Za-z0-9_-]{1,40}$")
VAR = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,31}$")
STEP_TYPES = ("say", "bg", "show", "hide", "set", "jump", "cg", "music", "sfx", "fx", "wait", "input", "card", "game", "note")
STEP_ORDER = {  # the order fields are written in (anything else follows)
    "bg": ("img", "fx"), "show": ("char", "pose", "pos", "fx"), "hide": ("char", "fx"), "set": ("var", "op", "val"),
    "jump": ("to",), "cg": ("img",), "music": ("track",), "sfx": ("name",), "fx": ("name",), "wait": ("secs",),
    "input": ("var", "prompt", "dflt"), "card": ("title", "sub"),
    "game": ("game", "diff", "title", "prompt", "win", "lose", "retry", "skip", "var", "c1", "c2", "c3"), "note": ("text",)}
GAMES = ("timing", "tictactoe", "memory", "reaction", "find", "mash", "simon", "whack", "code", "rps")
ENDING_KINDS = ("true", "good", "neutral", "bad", "secret")
FUNCS = ("seen", "ended", "chose")
KEYWORDS = ("and", "or", "not", "true", "false")
EFFECT = re.compile(r"^\s*([A-Za-z_][A-Za-z0-9_]*)\s*(toggle|\+|-|=)\s*(.*?)\s*$")
SAY = re.compile(r"^([A-Za-z0-9_-]{1,40})\s*(?:\[([^\]]{0,40})\])?\s*:(?:\s(.*)|$)")
COND = re.compile(r"^\[if\s+((?:[^\]\"']|\"[^\"]*\"|'[^']*')*)\]\s*")
BARE = re.compile(r"^[A-Za-z_#][A-Za-z0-9_#:./-]*$")
NUM = re.compile(r"^-?\d+(\.\d+)?$")


# ============================================================================================== writing
def _num(v):
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return repr(v) if isinstance(v, float) else str(v)


def val(v):
    """One value as script text: bare when that is unambiguous, otherwise a JSON string."""
    if v is True:
        return "true"
    if v is False:
        return "false"
    if v is None:
        return "null"
    if isinstance(v, (int, float)):
        return _num(v)
    s = str(v)
    if BARE.match(s) and s not in ("true", "false", "null") and not NUM.match(s):
        return s
    return json.dumps(s, ensure_ascii=False)


def _empty(v):
    return v is None or v == "" or v == []


VOICES = ("deep", "low", "high", "child", "old", "quick", "robot", "silent")   # RT.VOICES in nv-runtime.js


def attrs(d, order=(), skip=()):
    keys = [k for k in order if k in d] + sorted(k for k in d if k not in order)
    return " ".join("%s=%s" % (k, val(d[k])) for k in keys if k not in skip and not _empty(d[k]))


def _text(s):
    return str(s or "").replace("\\", "\\\\").replace("\n", "\\n")


def _effects_text(lst):
    out = []
    for e in lst or []:
        op = e.get("op") or "="
        if op == "toggle":
            out.append("%s toggle" % e["var"])
        else:
            out.append("%s %s %s" % (e["var"], op, val(e.get("val"))))
    return "; ".join(out)


def fingerprint(text):
    """A short fingerprint of an original line, kept next to its translation: when it no longer fits, the line was changed.
    Same as NVL.fp in nv-lines.js (FNV-1a over UTF-16 units)."""
    h, raw = 0x811C9DC5, str(text or "").encode("utf-16-le", "surrogatepass")
    for i in range(0, len(raw), 2):
        h = ((h ^ (raw[i] | raw[i + 1] << 8)) * 0x01000193) & 0xFFFFFFFF
    return "%08x" % h


def units(data):
    """Every text a reader sees, in reading order of the document: [(key, where, text)]. where = scene id, "char", "ep" or
    "credits". Same keys as NVL.units in nv-lines.js."""
    out = []

    def add(key, where, text):
        if str(text or "").strip():
            out.append((key, where, str(text)))
    for s in data.get("scenes") or []:
        sid = s["id"]
        for st in s.get("steps") or []:
            base = "%s/%s" % (sid, st.get("k"))
            if st.get("k"):
                if st["t"] == "say":
                    add(base, sid, st.get("text"))
                elif st["t"] == "card":
                    add(base + "/t", sid, st.get("title"))
                    add(base + "/s", sid, st.get("sub"))
                elif st["t"] == "input":
                    add(base + "/p", sid, st.get("prompt"))
                elif st["t"] == "game":
                    add(base + "/t", sid, st.get("title"))
                    add(base + "/p", sid, st.get("prompt"))
        for c in s.get("choices") or []:
            add("%s/c/%s" % (sid, c.get("id")), sid, c.get("text"))
            add("%s/c/%s/h" % (sid, c.get("id")), sid, c.get("hint"))
        if s.get("ending"):
            add(sid + "/e/t", sid, s["ending"].get("title"))
            add(sid + "/e/x", sid, s["ending"].get("text"))
    for c in data.get("chars") or []:
        add("char/" + c["id"], "char", c.get("name"))
    for e in data.get("episodes") or []:
        add("ep/" + e["scene"], "ep", e.get("title"))
    add("credits", "credits", (data.get("settings") or {}).get("credits"))
    return out


def _tr_lines(data):
    out, us = [], units(data)
    for g in data.get("langs") or []:
        out.append("")
        out.append("!lang " + attrs({k: g.get(k) for k in ("code", "name", "title", "on")}, ("code", "name", "title", "on")))
        nth = {}
        for key, where, text in us:
            nth[(where, text)] = n = nth.get((where, text), 0) + 1
            v = (g.get("lines") or {}).get(key)
            if v:
                out.append("!tr " + " ".join("%s=%s" % (k, json.dumps(x, ensure_ascii=False) if k in ("from", "to") else val(x)) for k, x in (
                    ("lang", g["code"]), ("at", where), ("n", n if n > 1 else None), ("old", True if v[1] != fingerprint(text) else None), ("from", text), ("to", v[0])) if x is not None))
    return out


def _place_tr(data, trs):
    """!tr lines -> langs[].lines. Steps need keys for that; they get x1, x2, ... where the script has none."""
    if not data["langs"]:
        return []
    for s in data["scenes"]:
        have = {st.get("k") for st in s["steps"]}
        n = 0
        for st in s["steps"]:
            while not st.get("k"):
                n += 1
                if "x%d" % n not in have:
                    st["k"] = "x%d" % n
        for i, c in enumerate(s["choices"]):
            c.setdefault("id", "cx%d_%d" % (data["scenes"].index(s), i))
    at, any_ = {}, {}
    for key, where, text in units(data):
        at.setdefault((where, text), []).append(key)
        any_.setdefault(text, []).append(key)
    by, lost = {g["code"]: g for g in data["langs"]}, []
    for n, kv in trs:
        g, text = by.get(kv.get("lang")), str(kv.get("from") or "")
        if g is None:
            lost.append("line %d: !tr lang=%s: write its !lang line first" % (n, kv.get("lang")))
            continue
        keys = at.get((str(kv.get("at") or ""), text)) or any_.get(text) or []
        if kv.get("n") and len(keys) >= int(kv["n"]):
            keys = [keys[int(kv["n"]) - 1]]
        for i, k in enumerate(keys):   # the same words twice share their translation, unless one has its own !tr
            if i == 0 or k not in g["lines"]:
                g["lines"][k] = [str(kv.get("to") or ""), "" if kv.get("old") is True else fingerprint(text)]
    return lost


def step_line(st):
    t = st.get("t")
    cond = st.get("if") or ""
    pre = "[if %s] " % cond if cond else ""
    if t == "say":
        who = st.get("who")
        text = _text(st.get("text"))
        if who:
            pose = st.get("pose") or ""
            return pre + who + (" [%s]" % pose if pose else "") + ": " + text
        return pre + "> " + text
    body = attrs(st, STEP_ORDER.get(t, ()), skip=("t", "k", "if"))
    return pre + "@" + str(t) + (" " + body if body else "")


def to_script(data, meta=None, assets=None):
    """The story document as a script. meta: {title, blurb, genre, rating, tags}. assets: {"images": [{key, name, kind}],
    "sounds": [{key, name, kind}]}: listed in the header so Claude knows which pictures and sounds exist."""
    data = data or {}
    meta = meta or {}
    assets = assets or {}
    out = ["# ImgNovella story script v%d. Rules: CLAUDE.md (or the get_guide tool). Lines starting with # are comments." % VERSION,
           "# Check it before you bring it back: python novella.py check story.novella", ""]
    imgs = assets.get("images") or []
    if imgs:
        out.append("# Pictures you can use (img=...). Built-in art (demo:...) is listed in CLAUDE.md.")
        for i in imgs:
            out.append("#   picture %s  %s  (%s)" % (i.get("key"), json.dumps(i.get("name") or "", ensure_ascii=False), i.get("kind") or "bg"))
        out.append("")
    snds = assets.get("sounds") or []
    if snds:
        out.append("# Uploaded sounds you can use (@music track=... / @sfx name=...), besides the built-in ones in CLAUDE.md:")
        for s in snds:
            out.append("#   sound %s  %s  (%s)" % (s.get("key"), json.dumps(s.get("name") or "", ensure_ascii=False), s.get("kind") or "music"))
        out.append("")
    m = {k: meta.get(k) for k in ("title", "genre", "rating", "blurb") if not _empty(meta.get(k))}
    if meta.get("tags"):
        m["tags"] = ", ".join(meta["tags"])
    if m:
        out.append("!meta " + attrs(m, ("title", "genre", "rating", "tags", "blurb")))
    out.append("!story start=%s" % val(data.get("start") or ""))
    st = data.get("settings") or {}
    if st:
        out.append("!settings " + attrs(st, ("orientation", "textbox", "font", "accent", "cps")))
    out.append("")
    for c in data.get("chars") or []:
        out.append("!char " + attrs({"id": c.get("id"), "name": c.get("name"), "color": c.get("color"), "voice": c.get("voice")}, ("id", "name", "color", "voice")))
        for p in c.get("poses") or []:
            out.append("!pose " + attrs({"char": c.get("id"), "name": p.get("name"), "img": p.get("img")}, ("char", "name", "img")))
    for m_ in data.get("moods") or []:
        out.append("!mood name=%s" % val(m_))
    for k in sorted(data.get("assets") or {}):
        out.append("!credit " + attrs(dict(data["assets"][k], file=k), ("file", "name", "by", "lic", "src", "note")))
    for e in data.get("episodes") or []:
        out.append("!episode " + attrs({"scene": e.get("scene"), "title": e.get("title")}, ("scene", "title")))
    for v in data.get("vars") or []:
        out.append("!var " + attrs({"name": v.get("name"), "type": v.get("type"), "init": v.get("init"), "note": v.get("note")},
                                   ("name", "type", "init", "note")))
    for sc in data.get("scenes") or []:
        out.append("")
        head = "== %s %s" % (sc.get("id"), json.dumps(sc.get("name") or "", ensure_ascii=False))
        extra = attrs({"x": sc.get("x"), "y": sc.get("y"), "note": sc.get("note")}, ("x", "y", "note"))
        out.append(head + (" " + extra if extra else ""))
        for stp in sc.get("steps") or []:
            out.append(step_line(stp))
        for ch in sc.get("choices") or []:
            line = "* %s" % json.dumps(ch.get("text") or "", ensure_ascii=False)
            if ch.get("to"):
                line += " -> " + ch["to"]
            more = {"if": ch.get("if"), "mode": "lock" if ch.get("mode") == "lock" else None, "hint": ch.get("hint"),
                    "once": True if ch.get("once") else None, "set": _effects_text(ch.get("set")), "id": ch.get("id")}
            a = attrs(more, ("if", "mode", "hint", "once", "set", "id"))
            out.append(line + (" " + a if a else ""))
        if sc.get("next"):
            out.append("-> " + sc["next"])
        if sc.get("timer"):
            out.append("!timer " + attrs({"secs": sc.get("timer"), "pick": sc.get("timeout")}, ("secs", "pick")))
        e = sc.get("ending")
        if e:
            out.append("!ending " + attrs({"kind": e.get("kind"), "title": e.get("title"), "text": e.get("text")}, ("kind", "title", "text")))
    return "\n".join(out + _tr_lines(data)) + "\n"


# ============================================================================================== reading
class _Err(Exception):
    pass


def _scalar(tok):
    """A bare token: true / false / null / a number, otherwise the text itself."""
    if tok == "true":
        return True
    if tok == "false":
        return False
    if tok == "null":
        return None
    if NUM.match(tok):
        f = float(tok)
        return int(f) if f.is_integer() and "." not in tok else f
    return tok


def _string(s, i):
    """A JSON string starting at s[i] == '"' -> (value, index after it)."""
    j = i + 1
    while j < len(s):
        if s[j] == "\\":
            j += 2
            continue
        if s[j] == '"':
            try:
                return json.loads(s[i:j + 1]), j + 1
            except ValueError:
                raise _Err("a broken quoted text: %s" % s[i:j + 1][:40])
        j += 1
    raise _Err("a quoted text that never closes (a \" is missing)")


def tokens(s):
    """'a "b c" k=v k2="x y"' -> (["a", "b c"], {"k": "v", "k2": "x y"}). Quoted values are always text."""
    pos, kv, i = [], {}, 0
    while i < len(s):
        if s[i].isspace():
            i += 1
            continue
        m = re.match(r"([A-Za-z_][A-Za-z0-9_]*)=", s[i:])
        if m:
            k = m.group(1)
            i += m.end()
            if i < len(s) and s[i] == '"':
                v, i = _string(s, i)
            else:
                j = i
                while j < len(s) and not s[j].isspace():
                    j += 1
                v, i = _scalar(s[i:j]), j
            kv[k] = v
            continue
        if s[i] == '"':
            v, i = _string(s, i)
            pos.append(v)
            continue
        j = i
        while j < len(s) and not s[j].isspace():
            j += 1
        pos.append(s[i:j])
        i = j
    return pos, kv


def _unescape(s):
    out, i = [], 0
    while i < len(s):
        if s[i] == "\\" and i + 1 < len(s):
            out.append("\n" if s[i + 1] == "n" else s[i + 1])
            i += 2
        else:
            out.append(s[i])
            i += 1
    return "".join(out)


def _effects(text):
    out = []
    for part in [p for p in str(text or "").split(";") if p.strip()]:
        m = EFFECT.match(part)
        if not m:
            raise _Err('a change I can\'t read: "%s" (write it like trust + 1, met = true or met toggle)' % part.strip())
        var, op, rest = m.groups()
        e = {"var": var, "op": op}
        if op != "toggle":
            if not rest:
                raise _Err('"%s" needs a value after %s' % (part.strip(), op))
            if rest.startswith('"'):
                e["val"] = _string(rest, 0)[0]
            else:
                e["val"] = _scalar(rest)
        else:
            e["val"] = None
        out.append(e)
    return out


def parse(text):
    """Script text -> (story document, meta, errors). The document still goes through Stories.clean_story on the server."""
    data: dict = {"v": VERSION, "settings": {}, "start": None, "chars": [], "vars": [], "scenes": []}
    meta: dict = {}
    errors: list = []
    chars: dict = {}
    scene: dict = {}
    in_scene = False
    extra: dict = {"moods": [], "langs": [], "assets": {}, "episodes": []}
    trs: list = []
    for n, raw in enumerate(str(text or "").replace("\r\n", "\n").replace("\r", "\n").split("\n"), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        try:
            if line.startswith("=="):
                pos, kv = tokens(line[2:])
                if not pos or not ID.match(str(pos[0])):
                    raise _Err("a scene needs an id made of letters, digits, _ or - (like == s_garden \"The garden\")")
                in_scene = True
                scene = {"id": pos[0], "name": pos[1] if len(pos) > 1 else pos[0], "x": kv.get("x"), "y": kv.get("y"),
                         "note": kv.get("note") or "", "steps": [], "choices": [], "next": None, "ending": None, "timer": 0, "timeout": None}
                data["scenes"].append(scene)
                continue
            if line.startswith("!"):
                word = re.match(r"!([a-z]+)", line)
                kind = word.group(1) if word else ""
                pos, kv = tokens(line[1 + len(kind):])
                if kind == "story":
                    data["start"] = kv.get("start") or (pos[0] if pos else None)
                elif kind == "meta":
                    meta.update(kv)
                    if isinstance(meta.get("tags"), str):
                        meta["tags"] = [t.strip() for t in str(meta["tags"]).split(",") if t.strip()]
                elif kind == "settings":
                    data["settings"].update(kv)
                elif kind == "char":
                    if not kv.get("id"):
                        raise _Err("!char needs id=")
                    c: dict = {"id": str(kv["id"]), "name": kv.get("name") or str(kv["id"]), "color": kv.get("color") or "", "poses": []}
                    if kv.get("voice"):
                        if kv["voice"] not in VOICES:
                            raise _Err("voice=%s is not one of: %s" % (kv["voice"], ", ".join(VOICES)))
                        c["voice"] = kv["voice"]
                    chars[c["id"]] = c
                    data["chars"].append(c)
                elif kind == "pose":
                    owner = chars.get(str(kv.get("char")))
                    if owner is None:
                        raise _Err("!pose char=%s: write the !char line first" % kv.get("char"))
                    poses: list = owner["poses"]
                    poses.append({"name": str(kv.get("name") or ""), "img": kv.get("img") or ""})
                elif kind == "var":
                    if not kv.get("name"):
                        raise _Err("!var needs name=")
                    data["vars"].append({"name": str(kv["name"]), "type": kv.get("type") or "number", "init": kv.get("init"),
                                         "note": kv.get("note") or ""})
                elif kind in ("timer", "ending"):
                    if not in_scene:
                        raise _Err("!%s must come inside a scene (after a == line)" % kind)
                    if kind == "timer":
                        scene["timer"] = kv.get("secs") or 0
                        scene["timeout"] = kv.get("pick") or kv.get("to")
                    else:
                        scene["ending"] = {"kind": kv.get("kind") or "good", "title": kv.get("title") or "The End", "text": kv.get("text") or ""}
                elif kind == "mood":
                    extra["moods"].append(str(kv.get("name") or (pos[0] if pos else "")))
                elif kind == "episode":
                    extra["episodes"].append({"scene": str(kv.get("scene") or (pos[0] if pos else "")), "title": str(kv.get("title") or "")})
                elif kind == "credit":
                    if not kv.get("file"):
                        raise _Err("!credit needs file=")
                    extra["assets"][str(kv["file"])] = {k: v for k, v in kv.items() if k != "file"}
                elif kind == "lang":
                    if not kv.get("code"):
                        raise _Err("!lang needs code= (like code=fr name=\"Français\")")
                    extra["langs"].append({"code": str(kv["code"]), "name": str(kv.get("name") or kv["code"]), "title": str(kv.get("title") or ""), "on": kv.get("on") is True, "lines": {}})
                elif kind == "tr":
                    if kv.get("from") is None or kv.get("to") is None:
                        raise _Err("!tr needs from=\"the original\" and to=\"the translation\"")
                    trs.append((n, kv))
                else:
                    raise _Err("unknown line !%s (known: !story !meta !settings !char !pose !var !timer !ending !mood !episode !credit !lang !tr)" % kind)
                continue
            if not in_scene:
                raise _Err("this line must come inside a scene: start one with == s_id \"Scene name\"")
            if line.startswith("->"):
                scene["next"] = line[2:].strip() or None
                continue
            if line.startswith("*"):
                rest = line[1:].strip()
                if not rest.startswith('"'):
                    raise _Err('a choice\'s text goes in quotes: * "Open the door" -> s_door')
                label, i = _string(rest, 0)
                rest = rest[i:].strip()
                to = None
                if rest.startswith("->"):
                    rest = rest[2:].strip()
                    to = rest.split()[0] if rest else None
                    rest = rest[len(to or ""):]
                _, kv = tokens(rest)
                ch = {"text": label, "to": to, "if": kv.get("if") or "", "mode": "lock" if kv.get("mode") == "lock" else "hide",
                      "hint": kv.get("hint") or "", "once": kv.get("once") is True, "set": _effects(kv.get("set"))}
                if kv.get("id"):
                    ch["id"] = str(kv["id"])
                choices: list = scene["choices"]
                choices.append(ch)
                continue
            cond = ""
            m = COND.match(line)
            if m:
                cond = m.group(1).strip()
                line = line[m.end():]
            if line.startswith("@"):
                word = re.match(r"@([a-z]+)", line)
                t = word.group(1) if word else ""
                if t not in STEP_TYPES or t == "say":
                    raise _Err("unknown step @%s (known: %s)" % (t, ", ".join("@" + x for x in STEP_TYPES if x != "say")))
                _, kv = tokens(line[1 + len(t):])
                st = dict(kv, t=t)
            elif line.startswith(">"):
                st = {"t": "say", "text": _unescape(line[1:].strip())}
            else:
                m = SAY.match(line)
                if not m:
                    raise _Err("I can't read this line. Lines are: who: text, > narration, @step, * \"choice\" -> scene, -> scene, "
                               "!ending, !timer, == scene, or # comment")
                st = {"t": "say", "who": m.group(1), "text": _unescape((m.group(3) or "").strip())}
                if m.group(2):
                    st["pose"] = m.group(2).strip()
            if cond:
                st["if"] = cond
            steps: list = scene["steps"]
            steps.append(st)
        except _Err as e:
            errors.append("line %d: %s" % (n, e))
    if not data["scenes"] and not errors:
        errors.append("there are no scenes (a scene starts with a line like == s_start \"Opening\")")
    _place(data["scenes"])
    errors += _place_tr(dict(data, **extra), trs)
    data.update({k: v for k, v in extra.items() if v})
    return data, meta, errors


def _place(scenes):
    """Scenes Claude added have no map position: put them in rows under the others."""
    placed = [s for s in scenes if isinstance(s.get("x"), (int, float)) and isinstance(s.get("y"), (int, float))]
    y0 = max([s["y"] for s in placed] or [-180]) + 180
    i = 0
    for s in scenes:
        if s in placed:
            continue
        s["x"], s["y"] = (i % 5) * 240, y0 + (i // 5) * 140
        i += 1


# ============================================================================================== checking
def _cond_names(src):
    """Variable names a condition reads (and a syntax problem, if any): a light copy of the player's own parser."""
    names, prob = [], ""
    src = str(src or "")
    toks = re.findall(r"\"[^\"]*\"|'[^']*'|[A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?|==|!=|<=|>=|[<>()+\-*/,]|\S", src)
    depth = 0
    for i, t in enumerate(toks):
        if t == "(":
            depth += 1
        elif t == ")":
            depth -= 1
        elif t in ("=", "!", "&", "|", "&&", "||"):
            prob = 'use == to compare and the words and / or / not (found "%s")' % t
        elif re.match(r"^[A-Za-z_]", t) and t not in KEYWORDS:
            if i + 1 < len(toks) and toks[i + 1] == "(":
                if t not in FUNCS:
                    prob = "unknown function %s() (there are seen(), ended() and chose())" % t
            else:
                names.append(t)
        elif t[0] in "\"'" and len(t) < 2:
            prob = "a quote is not closed"
    if depth != 0:
        prob = prob or "the brackets ( ) don't match"
    return names, prob


def check(data, assets=None):
    """Problems a reader would hit. assets: {"images": [keys], "sounds": [keys]} to also check picture and sound names
    (built-in demo:... art always counts as known)."""
    data = data or {}
    out = []

    def add(lvl, msg, scene=None):
        out.append({"lvl": lvl, "msg": msg, "scene": scene})

    scenes = data.get("scenes") or []
    ids = {s.get("id") for s in scenes}
    names = {s.get("name") for s in scenes}
    chars = {c.get("id"): c for c in data.get("chars") or []}
    vars_ = {v.get("name") for v in data.get("vars") or []}
    choice_ids = {c.get("id") for s in scenes for c in s.get("choices") or [] if c.get("id")}
    imgs = set((assets or {}).get("images") or []) if assets else None
    snds = set((assets or {}).get("sounds") or []) if assets else None
    if not scenes:
        add("error", "The story has no scenes.")
        return out
    if data.get("start") not in ids:
        add("error", "!story start=%s is not a scene." % data.get("start"))

    def target(to, what, sid):
        if to and to not in ids:
            add("error", "%s goes to %s, which is not a scene." % (what, to), sid)

    def cond(src, what, sid):
        if not src:
            return
        used, prob = _cond_names(src)
        if prob:
            add("error", "%s: the condition \"%s\" has a problem: %s." % (what, src, prob), sid)
        for nm in used:
            if nm not in vars_:
                add("error", "%s: the condition \"%s\" uses %s, which is not a !var." % (what, src, nm), sid)
        for fn, arg in re.findall(r"\b(seen|ended|chose)\(\s*[\"']([^\"']*)[\"']\s*\)", str(src)):
            if fn == "chose" and arg not in choice_ids:
                add("warn", "%s: chose(\"%s\") names no choice id." % (what, arg), sid)
            elif fn in ("seen", "ended") and arg not in ids and arg not in names:
                add("warn", "%s: %s(\"%s\") names no scene." % (what, fn, arg), sid)

    def img(key, what, sid):
        if key and imgs is not None and not str(key).startswith("demo:") and key not in imgs:
            add("warn", "%s uses the picture %s, which isn't in this novel." % (what, key), sid)

    for c in chars.values():
        for p in c.get("poses") or []:
            img(p.get("img"), "%s's pose %s" % (c.get("name"), p.get("name")), None)
    for s in scenes:
        sid = s.get("id")
        where = 'Scene "%s"' % (s.get("name") or sid)
        leaves = bool(s.get("choices") or s.get("next") or s.get("ending"))
        for i, st in enumerate(s.get("steps") or []):
            t = st.get("t")
            what = "%s, step %d (%s)" % (where, i + 1, t)
            cond(st.get("if"), what, sid)
            if t in ("say",) and st.get("who") and st["who"] not in chars:
                add("error", "%s: %s is not a !char." % (what, st["who"]), sid)
            if t in ("say", "show") and st.get("pose") and st.get("who", st.get("char")) in chars:
                c = chars[st.get("who", st.get("char"))]
                if c.get("poses") and st["pose"] not in [p.get("name") for p in c["poses"]]:
                    add("warn", "%s: %s has no pose called %s." % (what, c.get("name"), st["pose"]), sid)
            if t in ("show", "hide") and st.get("char") not in chars:
                add("error", "%s: %s is not a !char." % (what, st.get("char")), sid)
            if t in ("set", "input") and st.get("var") not in vars_:
                add("error", "%s: %s is not a !var." % (what, st.get("var")), sid)
            if t == "jump":
                target(st.get("to"), what, sid)
                if not st.get("if"):
                    leaves = True
            if t in ("bg", "cg"):
                img(st.get("img"), what, sid)
            if t in ("music", "sfx"):
                k = st.get("track") if t == "music" else st.get("name")
                if k and snds is not None and re.match(r"^a[0-9a-f]{12,40}$", str(k)) and k not in snds:
                    add("warn", "%s uses the sound %s, which isn't in this novel." % (what, k), sid)
            if t == "game":
                if st.get("game") not in GAMES:
                    add("error", "%s: there is no mini-game called %s." % (what, st.get("game")), sid)
                target(st.get("win"), what + " (win)", sid)
                target(st.get("lose"), what + " (lose)", sid)
                if st.get("var") and st["var"] not in vars_:
                    add("error", "%s: var=%s is not a !var." % (what, st["var"]), sid)
            for k in re.findall(r"\[([A-Za-z_][A-Za-z0-9_]*)\]", str(st.get("text") or "")):
                if k not in vars_:
                    add("warn", "%s shows [%s], which is not a !var." % (what, k), sid)
        for c in s.get("choices") or []:
            what = '%s, choice "%s"' % (where, c.get("text"))
            if not c.get("to"):
                add("error", "%s doesn't go anywhere (add -> scene_id)." % what, sid)
            target(c.get("to"), what, sid)
            cond(c.get("if"), what, sid)
            for e in c.get("set") or []:
                if e.get("var") not in vars_:
                    add("error", "%s changes %s, which is not a !var." % (what, e.get("var")), sid)
        target(s.get("next"), where + " (->)", sid)
        if s.get("timer"):
            if s.get("timeout") and s["timeout"] not in [c.get("id") for c in s.get("choices") or []]:
                add("error", "%s: !timer pick=%s is not the id of one of its choices." % (where, s["timeout"]), sid)
            if not s.get("choices"):
                add("warn", "%s has a !timer but no choices." % where, sid)
        if s.get("ending") and (s.get("choices") or s.get("next")):
            add("warn", "%s is an ending but also has choices or ->: readers will never see the ending." % where, sid)
        if not leaves:
            add("error", "%s is a dead end: give it choices, -> scene_id or !ending." % where, sid)
    for m in data.get("moods") or []:
        lack = [str(c.get("name")) for c in chars.values() if c.get("poses") and m not in [p.get("name") for p in c["poses"]]]
        if lack:
            add("warn", "The expression %s is missing for %s." % (m, ", ".join(lack)))
    for e in data.get("episodes") or []:
        if e.get("scene") not in ids:
            add("error", "!episode scene=%s is not a scene." % e.get("scene"))
    # what can be reached from the start
    by = {s.get("id"): s for s in scenes}
    seen, todo = set(), [data.get("start")]
    while todo:
        sid = todo.pop()
        if sid in seen or sid not in by:
            continue
        seen.add(sid)
        s = by[sid]
        todo += [c.get("to") for c in s.get("choices") or []] + [s.get("next")]
        todo += [st.get(k) for st in s.get("steps") or [] for k in ("to", "win", "lose") if st.get("t") in ("jump", "game")]
    for s in scenes:
        if s.get("id") not in seen:
            add("warn", 'Scene "%s" can\'t be reached from the start.' % (s.get("name") or s.get("id")), s.get("id"))
    if not any(by[i].get("ending") for i in seen):
        add("error", "No ending can be reached from the start (mark at least one scene with !ending).")
    return out


# ============================================================================================== what changed
def _lines(s):
    return [(st.get("who") or "", st.get("text") or "") for st in s.get("steps") or [] if st.get("t") == "say"]


def _words(d):
    n = 0
    for s in d.get("scenes") or []:
        for st in s.get("steps") or []:
            if st.get("t") == "say":
                n += len(str(st.get("text") or "").split())
        for c in s.get("choices") or []:
            n += len(str(c.get("text") or "").split())
    return n


def _plain(s):
    """A scene without map position and step keys, to compare what readers see."""
    t = dict(s)
    t.pop("x", None)
    t.pop("y", None)
    t["steps"] = [{k: v for k, v in st.items() if k != "k" and not _empty(v)} for st in s.get("steps") or []]
    t["choices"] = [{k: v for k, v in c.items() if k != "id"} for c in s.get("choices") or []]
    return json.dumps(t, sort_keys=True, ensure_ascii=False)


def _names(lst, key="name", most=6):
    lst = [str(x.get(key) or x.get("id")) for x in lst]
    return ", ".join('"%s"' % x for x in lst[:most]) + (" and %d more" % (len(lst) - most) if len(lst) > most else "")


def summarize(old, new):
    """What changed from old to new, for people: {"lines": [...], "added": n, "removed": n, "changed": n, ...}."""
    old, new = old or {}, new or {}
    a = {s.get("id"): s for s in old.get("scenes") or []}
    b = {s.get("id"): s for s in new.get("scenes") or []}
    added = [b[i] for i in b if i not in a]
    removed = [a[i] for i in a if i not in b]
    changed = [b[i] for i in b if i in a and _plain(a[i]) != _plain(b[i])]
    la = sum(len(_lines(s)) for s in a.values())
    lb = sum(len(_lines(s)) for s in b.values())
    rewritten = 0
    for s in changed:
        old_l = set(_lines(a[s["id"]]))
        rewritten += len([x for x in _lines(s) if x not in old_l])
    ends_a = [s for s in a.values() if s.get("ending")]
    ends_b = [s for s in b.values() if s.get("ending")]
    ca = {c.get("id"): c for c in old.get("chars") or []}
    cb = {c.get("id"): c for c in new.get("chars") or []}
    va = {v.get("name") for v in old.get("vars") or []}
    vb = {v.get("name") for v in new.get("vars") or []}
    games_a = sum(1 for s in a.values() for st in s.get("steps") or [] if st.get("t") == "game")
    games_b = sum(1 for s in b.values() for st in s.get("steps") or [] if st.get("t") == "game")
    out = []
    if added:
        out.append("New scenes (%d): %s" % (len(added), _names(added)))
    if removed:
        out.append("Removed scenes (%d): %s" % (len(removed), _names(removed)))
    if changed:
        out.append("Changed scenes (%d): %s" % (len(changed), _names(changed)))
    if rewritten or la != lb:
        out.append("Lines: %d before, %d now" % (la, lb) + (" (%d new or rewritten)" % rewritten if rewritten else ""))
    if len(ends_a) != len(ends_b) or set(x.get("id") for x in ends_a) != set(x.get("id") for x in ends_b):
        out.append("Endings: %d before, %d now" % (len(ends_a), len(ends_b)))
    new_chars = [cb[i] for i in cb if i not in ca]
    if new_chars:
        out.append("New characters: %s" % _names(new_chars))
    gone = [ca[i] for i in ca if i not in cb]
    if gone:
        out.append("Characters removed: %s" % _names(gone))
    if vb - va:
        out.append("New variables: %s" % ", ".join(sorted(vb - va)))
    if va - vb:
        out.append("Variables removed: %s" % ", ".join(sorted(va - vb)))
    if games_a != games_b:
        out.append("Mini-games: %d before, %d now" % (games_a, games_b))
    if len(old.get("episodes") or []) != len(new.get("episodes") or []):
        out.append("Episodes: %d before, %d now" % (len(old.get("episodes") or []) + 1, len(new.get("episodes") or []) + 1))
    tr_a = {g["code"]: g.get("lines") or {} for g in old.get("langs") or []}
    for g in new.get("langs") or []:
        n = len([k for k, v in (g.get("lines") or {}).items() if (tr_a.get(g["code"]) or {}).get(k, [None])[0] != v[0]])
        if n:
            out.append("%s: %d lines translated or changed" % (g.get("name") or g["code"], n))
    if (old.get("settings") or {}) != (new.get("settings") or {}):
        out.append("Settings changed")
    if old.get("start") != new.get("start") and old.get("start"):
        out.append("The story now starts in another scene")
    wa, wb = _words(old), _words(new)
    if wa != wb:
        out.append("Words: %s before, %s now" % ("{:,}".format(wa), "{:,}".format(wb)))
    if not out:
        out.append("No changes readers would notice.")
    return {"lines": out, "added": len(added), "removed": len(removed), "changed": len(changed),
            "lines_before": la, "lines_after": lb, "endings_before": len(ends_a), "endings_after": len(ends_b),
            "words_before": wa, "words_after": wb}


# ============================================================================================== the rules
GUIDE = r"""# Rewriting an ImgNovella story with Claude

ImgNovella (https://imgnovella.arvifun.com) makes visual novels: scenes with pictures, characters who speak,
choices that branch, variables that remember what the reader did, mini-games and several endings.
`story.novella` is one whole novel as text. Change it however the person asks, keep it in this format, check it,
then the person brings it back into ImgNovella (Paste from Claude, upload the file, or you save it directly
with the ImgNovella connector). It always arrives as a NEW draft: the original novel is never overwritten.

## Ground rules
1. Keep the format exactly. One thing per line. Lines starting with # are comments.
2. Keep the ids of scenes, characters, variables and choices you didn't mean to change (stats and conditions use them).
   New ids: letters, digits, _ and - only, up to 40 characters (scenes usually start with s_).
3. Every scene must lead somewhere: choices, `-> scene_id`, a `@jump`, or `!ending`.
4. At least one ending must be reachable from the start. Several endings of different kinds make a better novel.
5. Pictures: only use keys that exist: the built-in art below, or the `# picture` keys listed at the top of
   story.novella. You can't make new pictures; the person can upload their own later and swap them in.
6. Check before handing it back: `python novella.py check story.novella` must print no errors.
   (With the connector: the check_novel tool.) Warnings are worth fixing too.
7. Write for readers: short lines (one or two sentences each), clear choices, and give choices consequences.

## The file, top to bottom
```
!meta title="Lantern Night" genre=Mystery rating=Everyone tags="cozy, time loop" blurb="One night, again and again."
!story start=s_start
!settings orientation=portrait textbox=sakura font=rounded accent=#ff4f8b cps=45
!char id=mira name="Mira" color=#ff4f8b
!pose char=mira name=happy img=demo:mira-happy
!var name=trust type=number init=0 note="How much Mira trusts you"
!var name=met type=flag init=false
!var name=player type=text init="Aki" note="The reader's name"
```
- genre: Romance, Mystery, Fantasy, Sci-fi, Slice of life, Comedy, Drama, Horror, Adventure. rating: Everyone, Teen, Mature.
- settings: orientation portrait|tablet|landscape|wide|auto (phone 2:3, tablet 3:4, laptop 3:2, PC 16:9, fits any screen), textbox sakura|midnight|paper|pixel, font rounded|serif|sans|mono,
  accent #rrggbb, cps = letters per second (0 = instant), credits="...", title_img=<picture>, title_music=<track>,
  branding true|false, choice_stats true|false. Leave settings alone unless asked.
- A character named "[player]" shows the reader's own name. Character colours are #rrggbb.
- Optional voice= on !char, for readers who turn on Read aloud: deep, low, high, child, old, quick, robot, silent. Without it the app picks one.
- var types: number, flag (true/false), text.

## Scenes
```
== s_start "Opening" x=0 y=0
@bg img=demo:bg-sakura-park fx=fade
@music track=calm
@show char=mira pose=happy pos=left
mira [happy]: Hi, [player]! You came.
> The petals keep falling.
[if trust > 2] mira: I knew you would.
@set var=trust op=+ val=1
* "Walk with her" -> s_walk set="trust + 1; met = true"
* "Say goodbye" -> s_bye
* "Tell her the secret" -> s_secret if="trust >= 3" mode=lock hint="She doesn't trust you enough yet"
* "Say nothing" -> s_quiet id=c_quiet
!timer secs=10 pick=c_quiet
```
- `== id "Name"` starts a scene. x/y are its place on the story map (leave them off for new scenes).
- `who: text` is a line of dialogue (who = a !char id), `who [pose]: text` also changes their pose,
  `> text` is narration. Use \n for a line break inside one line of text.
- In text: [var] shows a variable, **bold**, *italic*, {if trust > 2}kind words{else}cold words{/if},
  {shake}...{/shake}, {big}...{/big}, {small}...{/small}, {color=#ff0000}...{/color}, {w=1} pauses 1 second.
- `[if condition]` in front of any step runs it only when the condition is true.
- After the steps come the choices (up to 12), or `-> scene_id` to carry on, then optional `!timer` and `!ending`.
- `!timer secs=10 pick=<choice id>` gives readers 10 seconds to choose; then that choice is picked for them
  (leave pick off to pick the first one). Give that choice an id=.
- Choice options: if="condition", mode=lock (show it greyed out with hint="..." instead of hiding it when the
  condition is false), once=true (can only be picked once per playthrough), set="var op value; ..." with op
  + (add), - (subtract), = (set to) or toggle (flip a flag), id=... (keep existing ids).
- An ending: `!ending kind=good title="Together" text="One line about how it ends."`
  kinds: true, good, neutral, bad, secret. An ending scene has no choices and no ->.

## Expressions, episodes, credits, languages (all optional)
```
!mood name=happy
!episode scene=s_ch2 title="The second night"
!credit file=i0a1b2c3d4e5f by="Ana Silva" lic=ccby src="https://example.com/park"
!lang code=fr name="Français" title="Nuit des lanternes" on=true
!tr lang=fr at=s_start from="Hi, [player]! You came." to="Salut, [player] ! Tu es venu."
```
- !mood lines name the expressions the whole novel uses. Give every character a !pose for each, and switch them with
  `who [mood]: text`. An expression somebody has no !pose for shows their first picture, and the checker warns.
- !episode marks the scene where the next episode begins; settings released=N is how many are out. Don't change released.
- !credit says where a file came from (lic: own, commission, cc0, ccby, ccbysa, ccbynd, ccbync, paid, ai, other). Never invent one.
- To translate: write one !lang line, then a !tr line for EVERY text readers see: lines, choices, hints, cards, questions,
  mini-game titles, ending titles and texts (at=<scene id>), character names (at=char), episode titles (at=ep), credits
  (at=credits). from= must be the original text exactly; keep [variables], {if ...} and {w=1} marks as they are in to=.
  Keep to= about as long as from=: long lines can overflow the text box. If the same words appear twice in a scene and
  need different translations, add n=2 for the second. old=true marks a translation whose original changed: redo it and drop old.
- Changing an original line? Its !tr line must get the new from= (and usually a new to=).

## Conditions
Variables, numbers, "text", true/false, == != < > <= >=, + - * /, and, or, not, brackets, and three functions:
seen("scene id or name"), ended("ending scene id"), chose("choice id"). Example: `trust >= 3 and not seen("s_bye")`.

## Steps (@type key=value ...)
| Step | Fields |
|---|---|
| @bg | img=<picture> fx=dissolve\|fade\|none |
| @show | char=<char id> pose=<pose name> pos=farleft\|left\|center\|right\|farright fx=dissolve\|fade\|none |
| @hide | char=<char id> fx=dissolve\|fade\|none |
| @set | var=<var> op=+\|-\|=\|toggle val=<value> |
| @jump | to=<scene id> (usually with [if ...]) |
| @cg | img=<picture> (a full-screen illustration; img="" hides it) |
| @music | track=calm\|romance\|upbeat\|mystery\|tension\|sad\|dreamy\|rain (or an uploaded sound key; track="" stops) |
| @sfx | name=chime\|sparkle\|whoosh\|knock\|bell\|heartbeat\|thud\|pop\|phone\|door |
| @fx | name=shake\|flash\|fade |
| @wait | secs=<0-60> |
| @input | var=<text var> prompt="What's your name?" dflt="Aki" |
| @card | title="Chapter 2" sub="The next morning" |
| @game | game=<mini-game> diff=0\|1\|2 title="..." prompt="..." win=<scene> lose=<scene> retry=true skip=true var=<flag var> |
| @note | text="A note to the writer, readers never see it" |

Mini-games: timing (stop the marker in the zone), tictactoe, memory (find pairs), reaction (quick draw),
find (spot the symbol), mash (tap fast), simon (repeat the pattern), whack (whack-a-mole), code (guess the number),
rps (rock, paper, scissors). diff 0 easy, 1 normal, 2 hard. win/lose: the scene to go to (leave off to carry on);
var= remembers the result in a flag variable. Colours: c1, c2, c3 = #rrggbb (optional).

## Built-in art (img=demo:...)
Backgrounds: bg-sakura-park, bg-sakura-night, bg-classroom, bg-cafe, bg-station-night, bg-rooftop-sunset,
bg-library, bg-bedroom, bg-festival, bg-shrine, bg-beach, bg-spaceship, bg-station-dawn.
Characters (each with -neutral, -happy, -sad, -surprised, -angry, -shy): mira, ren, sol, hana.
More characters: kuro-neutral, kuro-happy, kuro-surprised, stranger-neutral, stranger-smile, byte-neutral, byte-happy,
byte-sad, byte-surprised, yoru-neutral, yoru-happy, yoru-surprised.
Illustrations (for @cg): cg-promise, cg-train, cg-fireworks, cg-lanterns, cg-wishrack.
Covers: cover-cherry, cover-train, cover-rooftop, cover-library, cover-festival, cover-signal, cover-shrine,
cover-cafe, cover-beach, cover-lantern.

## Limits
Up to 400 scenes, 500 steps per scene, 12 choices per scene, 40 characters, 100 variables, about 900 KB in all.
Lines of dialogue up to 2,000 characters, choice text up to 300.
"""


# ============================================================================================== command line
def _main(argv):
    if len(argv) < 3 or argv[1] not in ("check", "json"):
        print("Usage: python novella.py check story.novella   |   python novella.py json story.novella")
        return 2
    with open(argv[2], encoding="utf-8") as f:
        text = f.read()
    data, meta, errors = parse(text)
    if argv[1] == "json":
        print(json.dumps({"meta": meta, "story": data, "errors": errors}, indent=1, ensure_ascii=False))
        return 1 if errors else 0
    known = {"images": re.findall(r"^#\s+picture\s+(\S+)", text, re.M), "sounds": re.findall(r"^#\s+sound\s+(\S+)", text, re.M)}
    probs = [{"lvl": "error", "msg": e, "scene": None} for e in errors] + ([] if errors else check(data, known))
    for p in probs:
        print("%-5s %s" % ("ERROR" if p["lvl"] == "error" else "warn", p["msg"]))
    errs = len([p for p in probs if p["lvl"] == "error"])
    print("OK: no problems found" if not probs else "%d error(s), %d warning(s)" % (errs, len(probs) - errs))
    return 1 if errs else 0


if __name__ == "__main__":
    sys.exit(_main(sys.argv))
