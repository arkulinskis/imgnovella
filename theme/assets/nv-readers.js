/* nv-readers.js: Test readers (window.NVR). Robots that play a novel the way the player does (nv-runtime.js): same
   conditions, variables, once-only and locked choices, jumps, mini-games won or lost, answers typed in. No server.

     NVR.run(data, {onProgress(0..1)}) -> Promise<report>      (works in slices, so the page stays responsive)
       report = {readers, endings: {sceneId: {hits, pct, route | null, sure}}, scenes: {sceneId: visits}, edges: {"a>b": n},
                 stuck: [{scene, n, route}], stops: [{scene, n, route}], loops: n, never: [{scene, choice, text}],
                 (exact: true when route is certainly the shortest)
                 unseen: [sceneId], minutes, picks, sure, ms}
       route = [{kind: 'choice'|'win'|'lose'|'type', scene, id, label}]   the shortest way there WITH conditions
       sure  = the search looked at every possible state: "no way there" is then a fact, not a guess
     NVR.scenesOf(data, route) -> [sceneId ...]                the scenes a route passes, in order
     NVR.graph(data, report, tested) -> what the 3D story (nv-story3d.js) draws

   Two passes: a complete search over every distinct state (breadth first, so the first way found is the shortest) and
   READERS random readers for the odds. When the player's rules change in nv-runtime.js, change segment() here too. */
(function () {
  'use strict';
  var NVR = window.NVR = {};
  var READERS = 1000, MAX_STATES = 60000, IN_ORDER = 30000, MAX_HOPS = 400;

  /* ---------------------------------------------------------------- the story, prepared once */
  function prepare(data) {
    var M = { by: {}, start: data.start, vars: {}, defs: {}, scenes: data.scenes || [] }, conds = [];
    M.scenes.forEach(function (s) {
      M.by[s.id] = s;
      (s.steps || []).forEach(function (x) { if (x.if) conds.push(x.if); });
      (s.choices || []).forEach(function (c) { if (c.if) conds.push(c.if); });
    });
    (data.vars || []).forEach(function (d) {
      M.defs[d.name] = d;
      M.vars[d.name] = d.type === 'flag' ? !!d.init : d.type === 'text' ? String(d.init == null ? '' : d.init) : (Number(d.init) || 0);
    });
    // only what a condition looks at makes two states different: everything else is left out of the state's key
    var used = {}, seenArgs = {}, choseArgs = {}, words = {};
    M.usesEnded = false;
    conds.forEach(function (c) {
      NV.check(c).names.forEach(function (n) { used[n] = 1; });
      var rx = /\b(seen|chose|ended)\s*\(\s*(?:"([^"]*)"|'([^']*)')/g, m;
      while ((m = rx.exec(c))) { var a = m[2] != null ? m[2] : m[3]; if (m[1] === 'seen') seenArgs[a] = 1; else if (m[1] === 'chose') choseArgs[a] = 1; else M.usesEnded = true; }
      if (/\bended\s*\(/.test(c)) M.usesEnded = true;
      (c.match(/"[^"]*"|'[^']*'/g) || []).forEach(function (w) { words[w.slice(1, -1)] = 1; });
    });
    M.used = Object.keys(used).sort();
    M.words = Object.keys(words).slice(0, 8);
    M.keepSeen = {}; M.keepChosen = {};
    M.scenes.forEach(function (s) {
      if (seenArgs[s.id] || seenArgs[s.name]) M.keepSeen[s.id] = 1;
      (s.choices || []).forEach(function (c) { if (c.once || choseArgs[c.id]) M.keepChosen[c.id] = 1; });
    });
    return M;
  }
  function fresh(M, ended) {
    return { scene: M.start, i: 0, vars: Object.assign({}, M.vars), seen: {}, chosen: {}, ended: ended || {} };
  }
  function copy(s) { return { scene: s.scene, i: s.i, vars: Object.assign({}, s.vars), seen: Object.assign({}, s.seen), chosen: Object.assign({}, s.chosen), ended: s.ended }; }
  function keyOf(M, s) {
    return s.scene + '|' + s.i + '|' + M.used.map(function (n) { return typeof s.vars[n] + s.vars[n]; }).join('~') + '|' +
      Object.keys(s.seen).filter(function (k) { return M.keepSeen[k]; }).sort().join(',') + '|' + Object.keys(s.chosen).filter(function (k) { return M.keepChosen[k]; }).sort().join(',');
  }
  function fnsOf(M, s) {
    return {
      seen: function (id) { return !!(s.seen[id] || Object.keys(s.seen).some(function (k) { return M.by[k] && M.by[k].name === id; })); },
      ended: function (id) { return !!(s.ended[id] || Object.keys(s.ended).some(function (k) { return M.by[k] && M.by[k].ending && M.by[k].ending.title === id; })); },
      chose: function (id) { return !!s.chosen[id]; }
    };
  }
  function num(v) { return typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : (parseFloat(v) || 0); }
  function applySet(M, s, x) {   // the same sums as applySet in nv-runtime.js
    if (!x.var) return;
    var d = M.defs[x.var], cur = s.vars[x.var], val = x.val;
    if (x.op === '+') s.vars[x.var] = num(cur) + num(val);
    else if (x.op === '-') s.vars[x.var] = num(cur) - num(val);
    else if (x.op === 'toggle') s.vars[x.var] = !cur;
    else s.vars[x.var] = d && d.type === 'number' ? num(val) : d && d.type === 'flag' ? (val === true || val === 'true' || val === 1) : val;
  }

  /* Play on (this changes s) until the reader has something to decide, or the story ends there.
     visit(from, to) is told about every scene change. Returns {end: 'ending'|'stop'|'stuck'|'loop'} or {options: [...]}. */
  function segment(M, s, visit) {
    var fns = fnsOf(M, s), test = function (c) { return NV.test(c, s.vars, fns); };
    if (!s.seen[s.scene]) s.seen[s.scene] = 1;
    function enter(id) { visit(s.scene, id); s.scene = id; s.i = 0; s.seen[id] = 1; }
    for (var hops = 0; hops < MAX_HOPS;) {
      var sc = M.by[s.scene];
      if (!sc) return { end: 'stop' };
      var steps = sc.steps || [], moved = false;
      while (s.i < steps.length) {
        var x = steps[s.i++];
        if (x.if && !test(x.if)) continue;
        if (x.t === 'set') applySet(M, s, x);
        else if (x.t === 'jump' && M.by[x.to]) { enter(x.to); hops++; moved = true; break; }
        else if (x.t === 'input' && x.var) {
          var d0 = String(s.vars[x.var] || x.dflt || '').slice(0, 40), ans = [d0];
          if (M.used.indexOf(x.var) >= 0) M.words.forEach(function (w) { if (w && w !== d0 && w.length <= 40) ans.push(w); });
          return { options: ans.map(function (a) { return { kind: 'type', id: null, value: a, var: x.var, label: a || '(nothing)' }; }) };
        }
        else if (x.t === 'game') {
          var name = x.title || (NV.GAMES[x.game] || ['the mini-game'])[0];
          return { options: [{ kind: 'win', to: x.win, var: x.var, label: name }, { kind: 'lose', to: x.lose, var: x.var, label: name }] };
        }
      }
      if (moved) continue;
      if (sc.ending) return { end: 'ending', scene: sc.id };
      var list = (sc.choices || []).filter(function (c) { return !(c.once && s.chosen[c.id]) && (!c.if || test(c.if) || c.mode === 'lock'); });
      if (list.length) {
        var open = list.filter(function (c) { return !c.if || test(c.if); });
        if (!open.length) return { end: 'stuck', scene: sc.id };
        return { options: open.map(function (c) { return { kind: 'choice', id: c.id, choice: c, label: NV.plain(c.text, s.vars) }; }) };
      }
      if (sc.next && M.by[sc.next]) { enter(sc.next); hops++; continue; }
      return { end: 'stop', scene: sc.id };
    }
    return { end: 'loop', scene: s.scene };
  }
  /* The reader decides. Returns false when the choice leads nowhere (the player shows "The End" then). */
  function take(M, s, o, visit) {
    if (o.kind === 'type') { s.vars[o.var] = o.value; return true; }
    if (o.kind === 'win' || o.kind === 'lose') {
      if (o.var) s.vars[o.var] = o.kind === 'win';
      if (o.to && M.by[o.to]) { visit(s.scene, o.to); s.scene = o.to; s.i = 0; s.seen[o.to] = 1; }
      return true;
    }
    (o.choice.set || []).forEach(function (e) { applySet(M, s, e); });
    s.chosen[o.id] = 1;
    if (!o.choice.to || !M.by[o.choice.to]) return false;
    visit(s.scene, o.choice.to); s.scene = o.choice.to; s.i = 0; s.seen[o.choice.to] = 1;
    return true;
  }

  function slices(work, onStep) {   // work() does a little and returns true while there is more
    return new Promise(function (ok, bad) {
      (function go() {
        try {
          var t0 = performance.now(), more = true;
          while (more && performance.now() - t0 < 24) more = work();
          if (onStep) onStep();
          if (more) setTimeout(go, 0); else ok();
        } catch (e) { bad(e); }
      })();
    });
  }

  NVR.run = function (data, opts) {
    opts = opts || {};
    var t0 = performance.now(), M = prepare(data), nothing = function () {};
    var R = { readers: READERS, endings: {}, scenes: {}, edges: {}, stuck: [], stops: [], loops: 0, never: [], unseen: [], minutes: 0, picks: 0, sure: true, ms: 0 };
    M.scenes.forEach(function (s) { if (s.ending) R.endings[s.id] = { hits: 0, pct: 0, route: null, sure: true }; });
    if (!M.by[M.start]) return Promise.resolve(R);

    /* ---- pass 1: every distinct state, shortest way first */
    var offered = {}, reached = {}, trouble = { stuck: {}, stop: {} }, found = {}, states = 0;
    function wayTo(node) { var out = []; while (node) { if (node.via) out.unshift(node.via); node = node.up; } return out; }
    function search() {
      var ended = Object.assign({}, found), queue = [{ s: fresh(M, ended), up: null, via: null }], at = 0, seen = {};
      reached[M.start] = 1;
      var piles = null, order = [], turn = 0, left = 0, mine = 0;   // big novels: after IN_ORDER states, take turns between scenes so far-off scenes get looked at too
      function next() {
        if (!piles) {
          if (at >= queue.length) return null;
          if (mine < IN_ORDER) { var q = queue[at]; queue[at] = null; at++; return q; }
          piles = {}; for (; at < queue.length; at++) pile(queue[at]);
        }
        if (!left) return null;
        while (!piles[order[turn % order.length]].length) turn++;
        left--;
        return piles[order[turn++ % order.length]].pop();
      }
      function pile(n) { var k = n.s.scene; if (!piles[k]) { piles[k] = []; order.push(k); } piles[k].push(n); left++; }
      return slices(function () {
        if (mine >= MAX_STATES) { R.sure = false; return false; }
        var node = next();
        if (!node) return false;
        states++; mine++;
        var s = node.s, r = segment(M, s, function (a, b) { reached[b] = 1; });
        if (r.end) {
          if (r.end === 'ending') { found[r.scene] = 1; if (!R.endings[r.scene].route) { R.endings[r.scene].route = wayTo(node); R.endings[r.scene].exact = !piles; } }
          else if (r.end === 'loop') { if (!trouble.stop[r.scene]) trouble.stop[r.scene] = { route: wayTo(node), loop: true }; }
          else if (r.scene && !trouble[r.end === 'stuck' ? 'stuck' : 'stop'][r.scene]) trouble[r.end === 'stuck' ? 'stuck' : 'stop'][r.scene] = { route: wayTo(node) };
          return true;
        }
        r.options.forEach(function (o) {
          if (o.kind === 'choice') offered[o.id] = 1;
          var n = copy(s), via = { kind: o.kind, scene: s.scene, id: o.id, label: o.label, value: o.value };
          if (!take(M, n, o, function (a, b) { reached[b] = 1; })) {
            if (!trouble.stop[s.scene]) trouble.stop[s.scene] = { route: wayTo({ up: node, via: via }) };
            return;
          }
          var k = keyOf(M, n);
          if (seen[k]) return;
          seen[k] = 1;
          if (piles) pile({ s: n, up: node, via: via }); else queue.push({ s: n, up: node, via: via });
        });
        return true;
      }, function () { if (opts.onProgress) opts.onProgress(Math.min(0.7, 0.7 * mine / Math.min(MAX_STATES, Math.max(40, mine + (piles ? left : queue.length - at))))); });
    }
    function searchAll(rounds) {   // ended("...") looks at earlier playthroughs: go again with the endings found so far
      var before = Object.keys(found).length;
      return search().then(function () { return M.usesEnded && rounds > 0 && Object.keys(found).length > before ? searchAll(rounds - 1) : null; });
    }

    /* ---- pass 2: the odds. A fixed seed, so the same novel always gives the same numbers */
    var seed = 20261225;
    function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    var wpm = 180, totalWords = 0, totalPicks = 0, done = 0, wordsIn = {}, hit = { stuck: {}, stop: {} };
    M.scenes.forEach(function (s) { wordsIn[s.id] = (s.steps || []).reduce(function (a, x) { return a + (x.t === 'say' ? String(x.text || '').split(/\s+/).length : 0); }, 0); });
    function oneReader() {
      if (done >= READERS) return false;
      done++;
      var s = fresh(M, {}), been = {}, went = {}, trail = [];
      function visit(a, b) { went[a + '>' + b] = 1; been[b] = 1; totalWords += wordsIn[b] || 0; }
      been[s.scene] = 1; totalWords += wordsIn[s.scene] || 0;
      for (var n = 0; n < MAX_HOPS; n++) {
        var r = segment(M, s, visit);
        if (r.end) {
          if (r.end === 'ending') { var en = R.endings[r.scene]; en.hits++; if (!en.route || (!en.exact && trail.length < en.route.length)) { en.route = trail; en.exact = false; } }
          else if (r.end === 'loop') R.loops++;
          else if (r.scene) hit[r.end][r.scene] = (hit[r.end][r.scene] || 0) + 1;
          break;
        }
        var o = r.options[Math.floor(rnd() * r.options.length)];
        if (r.options[0].kind === 'type' && rnd() < 0.8) o = r.options[0];   // most readers keep the suggested answer
        totalPicks++;
        trail.push({ kind: o.kind, scene: s.scene, id: o.id, label: o.label, value: o.value });
        if (!take(M, s, o, visit)) { hit.stop[s.scene] = (hit.stop[s.scene] || 0) + 1; break; }
      }
      if (n >= MAX_HOPS) R.loops++;
      Object.keys(been).forEach(function (k) { R.scenes[k] = (R.scenes[k] || 0) + 1; });
      Object.keys(went).forEach(function (k) { R.edges[k] = (R.edges[k] || 0) + 1; });
      return true;
    }

    return searchAll(3).then(function () { return slices(oneReader, function () { if (opts.onProgress) opts.onProgress(0.7 + 0.3 * done / READERS); }); }).then(function () {
      if (M.usesEnded) R.sure = false;   // depends on earlier playthroughs: never claim more than was tried
      Object.keys(R.endings).forEach(function (id) {
        var e = R.endings[id];
        e.pct = e.hits * 100 / READERS; e.sure = R.sure;
      });
      ['stuck', 'stop'].forEach(function (k) {
        Object.keys(trouble[k]).forEach(function (id) { (k === 'stuck' ? R.stuck : R.stops).push({ scene: id, n: hit[k][id] || 0, route: trouble[k][id].route, loop: !!trouble[k][id].loop }); });
      });
      M.scenes.forEach(function (s) {
        if (!reached[s.id] && !R.scenes[s.id]) R.unseen.push(s.id);
        else (s.choices || []).forEach(function (c) { if (!offered[c.id] && !s.ending) R.never.push({ scene: s.id, choice: c.id, text: NV.plain(c.text, {}) }); });
      });
      R.minutes = Math.max(1, Math.round(totalWords / READERS / wpm + totalPicks / READERS * 0.15));
      R.picks = Math.round(totalPicks / READERS);
      R.states = states; R.ms = Math.round(performance.now() - t0);
      if (opts.onProgress) opts.onProgress(1);
      return R;
    });
  };

  /* Every scene a route passes, in order (to light the way in the 3D story). */
  NVR.scenesOf = function (data, route) {
    var M = prepare(data), s = fresh(M, {}), ids = [s.scene], visit = function (a, b) { ids.push(b); };
    for (var k = 0; k <= route.length; k++) {
      var r = segment(M, s, visit), want = route[k];
      if (r.end || !want) break;
      var o = r.options.filter(function (x) { return x.kind === want.kind && (x.kind === 'choice' ? x.id === want.id : x.kind !== 'type' || x.value === want.value); })[0];
      if (!o || !take(M, s, o, visit)) break;
    }
    return ids;
  };

  /* What the 3D story draws: scenes in tiers (steps from the start), the picture each one opens on, and the links with
     the share of readers that used them. tested = {sceneId: 1} from playtests (NVT.cov), or null for "not shown". */
  NVR.graph = function (data, report, tested) {
    var by = {}, tier = {}, queue = [], out = { nodes: [], links: [], start: data.start }, bg = {};
    (data.scenes || []).forEach(function (s) { by[s.id] = s; });
    if (by[data.start]) { queue.push([data.start, 0, '']); }
    while (queue.length) {
      var q = queue.shift(), id = q[0], s = by[id];
      if (!s || tier.hasOwnProperty(id)) continue;
      tier[id] = q[1];
      var img = q[2];
      (s.steps || []).forEach(function (x) { if (x.t === 'bg' && x.img && (!bg[id])) bg[id] = x.img; if ((x.t === 'bg' || x.t === 'cg') && x.img) img = x.img; });
      if (!bg[id]) bg[id] = img;
      NVT.targets(s).forEach(function (t) { queue.push([t.to, q[1] + 1, img]); });
    }
    var deepest = Object.keys(tier).reduce(function (a, k) { return Math.max(a, tier[k]); }, -1);
    (data.scenes || []).forEach(function (s) {
      var lost = !tier.hasOwnProperty(s.id), first = (s.steps || []).filter(function (x) { return (x.t === 'bg' || x.t === 'cg') && x.img; })[0];
      out.nodes.push({ id: s.id, name: s.name, tier: lost ? deepest + 1 : tier[s.id], lost: lost, img: bg[s.id] || (first ? first.img : ''),
        kind: s.ending ? s.ending.kind : null, title: s.ending ? NV.plain(s.ending.title || s.name, {}) : '',
        share: report ? (report.scenes[s.id] || 0) / report.readers : 0, bad: !!(report && (report.unseen.indexOf(s.id) >= 0 || (s.ending && !(report.endings[s.id] || {}).route))),
        tested: tested ? !!tested[s.id] : null });
      var told = {};
      NVT.targets(s).forEach(function (t) {
        if (!by[t.to] || told[t.to] || t.to === s.id) return;
        told[t.to] = 1;
        out.links.push({ a: s.id, b: t.to, share: report ? (report.edges[s.id + '>' + t.to] || 0) / report.readers : 0 });
      });
    });
    return out;
  };
})();
