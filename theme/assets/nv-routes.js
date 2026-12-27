/* nv-routes.js: two editor tabs, drawn for nv-editor.js.

     ED.lab(getData)          the test readers' newest report for this novel: {report, stale, busy, progress, run(), graph()}
     ED.routesTab(env, body)  Routes: 1,000 test readers, the story in 3D, odds + route per ending, dead ends, where
                              real readers stop, how they chose, what you haven't playtested. Returns {click, destroy}
     ED.notesTab(env, body)   Notes: the beta link and the notes beta readers pinned to your lines. Returns the same.

   env = {data(), info() (get_story's reply), id, lab, selected(), select(sceneId), write(sceneId, lineKey), playFrom(sceneId),
          walk(route, title), images}
   Both use the server only through UI.api. All text from readers goes through UI.esc. */
(function () {
  'use strict';
  var ED = window.ED, esc = UI.esc, ENOUGH = 5;

  function pct(hits, of) {
    var p = of ? hits * 100 / of : 0;
    return !hits ? '0%' : p < 1 ? 'under 1%' : Math.round(p) + '%';
  }
  function plain(t) { return NV.plain(t || '', {}); }

  /* ---------------------------------------------------------------- one report, shared by the Routes tab and the 3D map */
  ED.lab = function (getData) {
    var L = { report: null, busy: false, progress: 0, onchange: null }, json = '', job = 0;
    function tell() { if (L.onchange) L.onchange(); }
    L.stale = function () { return !L.report || json !== JSON.stringify(getData()); };
    L.run = function () {
      var mine = ++job, text = JSON.stringify(getData());
      L.busy = true; L.progress = 0; L.error = ''; tell();
      return NVR.run(JSON.parse(text), { onProgress: function (p) {
        if (mine !== job) throw new Error('replaced');   // a newer run (or a closed editor) stops this one
        if (p - L.progress >= 0.01) { L.progress = p; if (L.ontick) L.ontick(p); }
      } }).then(function (r) { if (mine === job) { json = text; L.report = r; L.busy = false; tell(); } }, function (e) {
        if (mine !== job) return;
        L.busy = false; L.error = 'The test readers got lost: ' + e.message; console.error(e); tell();
      });
    };
    L.stop = function () { job++; L.busy = false; };
    L.graph = function (slug) { return NVR.graph(getData(), L.stale() ? null : L.report, NVT.cov(slug).scenes); };
    return L;
  };

  /* what one scene means to readers, in words (tooltip and the line under the 3D story) */
  function sceneNote(env, id) {
    var R = env.lab.report, s = env.data().scenes.filter(function (x) { return x.id === id; })[0];
    if (!s) return '';
    if (!R || env.lab.stale()) return s.ending ? 'an ending' : '';
    var n = R.scenes[id] || 0;
    if (R.unseen.indexOf(id) >= 0) return R.sure ? 'nobody can get here' : 'no test reader got here';
    return pct(n, R.readers) + ' of test readers come here';
  }
  ED.sceneNote = sceneNote;

  /* ---------------------------------------------------------------- ROUTES */
  ED.routesTab = function (env, body) {
    var lab = env.lab, story3d = null, lit = null, D, S;

    function sceneName(id) { var s = D.scenes.filter(function (x) { return x.id === id; })[0]; return s ? s.name : '?'; }
    function routeHtml(route) {
      if (!route.length) return '<p class="rr-way">No choices needed: the story leads here by itself.</p>';
      var long = route.length > 14, show = long ? route.slice(0, 14) : route;
      return '<ol class="rr-way">' + show.map(function (x) {
        return '<li>' + (x.kind === 'win' ? 'Win: ' : x.kind === 'lose' ? 'Lose: ' : x.kind === 'type' ? 'Type: ' : '') + esc(x.label) + '</li>';
      }).join('') + (long ? '<li>and ' + (route.length - 14) + ' more picks</li>' : '') + '</ol>';
    }
    function endingsHtml() {
      var R = lab.report, cov = NVT.cov(S.story.slug), real = S.ending_counts || {}, kinds = NV.ENDING_KINDS;
      var ends = D.scenes.filter(function (s) { return s.ending; }), readers = ends.reduce(function (a, s) { return a + (+real[s.id] || 0); }, 0);
      if (!ends.length) return '<p class="rr-none">No endings yet. In Write, open a scene and mark it as an ending.</p>';
      return '<ul class="rr-list">' + ends.map(function (s) {
        var e = R && R.endings[s.id], seen = (cov.endings || {})[s.id] || cov.scenes[s.id], title = plain(s.ending.title) || s.name;
        var odds = !e ? '' : e.route ? (e.hits ? '<b>' + pct(e.hits, R.readers) + '</b> of test readers end here' : '<b>Well hidden.</b> There is a way, but none of 1,000 readers found it by chance')
          : R.sure ? '<b class="bad">Nobody can get here.</b> Every possible way through was tried' : '<b class="bad">Not found.</b> The test readers saw a lot, but no way here';
        return '<li class="rr-end' + (lit === s.id ? ' on' : '') + '"><i class="rr-dot" style="background:' + (NVS.KIND[s.ending.kind] || NVS.KIND.neutral) + '"></i><div class="rr-main"><h4>' + esc(title) +
          ' <small>' + esc(kinds[s.ending.kind] || 'Ending') + '</small></h4>' + (odds ? '<p>' + odds + (readers >= ENOUGH ? ' · your real readers: ' + pct(+real[s.id] || 0, readers) : '') + (seen ? ' · reached in your playtests' : ' · not playtested by you yet') + '</p>' : '') +
          (e && e.route ? (e.hits || e.route.length ? '<details' + (lit === s.id ? ' open' : '') + '><summary>' + (e.exact ? 'The shortest way' : 'A way') + ': ' + UI.plural(e.route.length, 'pick') + '</summary>' + routeHtml(e.route) + '</details>' : '') : '') + '</div>' +
          '<div class="rr-acts">' + (e && e.route ? '<button class="ui-btn primary sm" data-a="rr-walk" data-id="' + esc(s.id) + '">' + UI.icon('play') + 'Walk this route</button><button class="ui-btn sm" data-a="rr-light" data-id="' + esc(s.id) + '" aria-pressed="' + (lit === s.id) + '">' + (lit === s.id ? 'Hide the way' : 'Show the way') + '</button>' : '') +
          '<button class="ui-btn ghost sm" data-a="rr-write" data-id="' + esc(s.id) + '">' + UI.icon('edit') + 'Write</button></div></li>';
      }).join('') + '</ul>';
    }
    function troubleHtml() {
      var R = lab.report; if (!R) return '';
      var rows = [];
      function row(id, what, more, tone) { rows.push('<li><i class="rr-flag ' + (tone || '') + '"></i><div class="rr-main"><h4>' + esc(sceneName(id)) + '</h4><p>' + what + '</p></div><div class="rr-acts">' + more + '<button class="ui-btn ghost sm" data-a="rr-write" data-id="' + esc(id) + '">' + UI.icon('edit') + 'Write</button></div></li>'); }
      function go(id, kind, i) { return '<button class="ui-btn sm" data-a="rr-walkto" data-k="' + kind + '" data-i="' + i + '">' + UI.icon('play') + 'Walk there</button>'; }
      R.stuck.forEach(function (x, i) { row(x.scene, '<b class="bad">Readers get stuck.</b> Every choice shown here is locked' + (x.n ? ' (' + pct(x.n, R.readers) + ' of test readers)' : '') + '.', go(x.scene, 'stuck', i), 'bad'); });
      R.stops.forEach(function (x, i) { row(x.scene, x.loop ? '<b class="bad">The story runs in circles</b> without anything to choose.' : 'The story simply stops here, without an ending card' + (x.n ? ' (' + pct(x.n, R.readers) + ' of test readers)' : '') + '.', go(x.scene, 'stops', i), x.loop ? 'bad' : ''); });
      R.unseen.forEach(function (id) { if (!R.endings[id]) row(id, R.sure ? '<b class="bad">Nobody can get here.</b> Every possible way through was tried.' : 'No test reader got here. In a novel this big that can be chance.', '', R.sure ? 'bad' : ''); });
      var never = {}; R.never.forEach(function (x) { (never[x.scene] = never[x.scene] || []).push(x.text); });
      Object.keys(never).forEach(function (id) { row(id, (never[id].length > 1 ? 'These choices never show up: ' : 'This choice never shows up: ') + never[id].map(function (t) { return '“' + esc(t) + '”'; }).join(', ') + '. ' + (R.sure ? 'Its condition is never true when readers are here.' : 'No test reader met the condition.'), '', R.sure ? 'bad' : ''); });
      if (!rows.length) return '<p class="rr-none">' + UI.icon('check') + ' No dead ends, no hidden scenes, no choice that never shows.</p>';
      return '<ul class="rr-list">' + rows.slice(0, 40).join('') + '</ul>' + (rows.length > 40 ? '<p class="small muted">and ' + (rows.length - 40) + ' more.</p>' : '');
    }
    function stopHtml() {
      var c = S.scene_counts || {}, been = c.r || {}, last = c.l || {};
      if (S.story.status === 'draft') return '<p class="rr-none">Publish your novel, and this shows the scenes where readers close it before an ending.</p>';
      var rows = D.scenes.filter(function (s) { return (+been[s.id] || 0) >= ENOUGH && (+last[s.id] || 0) > 0; }).map(function (s) { return { s: s, n: +been[s.id], l: Math.min(+last[s.id], +been[s.id]) }; })
        .sort(function (a, b) { return b.l / b.n * Math.sqrt(b.n) - a.l / a.n * Math.sqrt(a.n); }).slice(0, 8);
      if (!rows.length) return '<p class="rr-none">Not enough readers yet. A scene shows up here once ' + ENOUGH + ' readers got to it. Your own reading doesn\'t count.</p>';
      return '<ul class="rr-list">' + rows.map(function (x) {
        return '<li><div class="rr-main"><h4>' + esc(x.s.name) + '</h4><p><b>' + pct(x.l, x.n) + '</b> of the ' + x.n + ' readers who got here stopped here</p><span class="rr-bar"><i style="width:' + Math.round(x.l * 100 / x.n) + '%"></i></span></div>' +
          '<div class="rr-acts"><button class="ui-btn ghost sm" data-a="rr-write" data-id="' + esc(x.s.id) + '">' + UI.icon('edit') + 'Write</button></div></li>';
      }).join('') + '</ul><p class="small muted">People who are still in the middle of reading count as stopped until they go on. Only numbers are kept, nothing about the reader.</p>';
    }
    function choseHtml() {
      var counts = S.choice_counts || {}, R = lab.report;
      var split = D.scenes.map(function (s) { var ch = s.choices || []; return { s: s, ch: ch, total: ch.reduce(function (a, c) { return a + (+counts[c.id] || 0); }, 0) }; })
        .filter(function (x) { return x.ch.length > 1 && x.total > 0; }).sort(function (a, b) { return b.total - a.total; }).slice(0, 12);
      void R;
      if (!split.length) return '<p class="rr-none">' + (S.story.status === 'draft' ? 'Publish your novel, and you will see here which choices your readers pick.' : 'No reader choices yet. Each pick on the published novel counts once per visit. Yours don\'t count.') + '</p>';
      return '<div class="rr-splits">' + split.map(function (x) {
        return '<section><h4>' + esc(x.s.name) + ' <small>' + UI.plural(x.total, 'pick') + '</small></h4><div class="rt-split">' + x.ch.map(function (c) {
          var n = +counts[c.id] || 0, p = Math.round(n * 100 / x.total);
          return '<div><span>' + esc(plain(c.text)) + '</span><b>' + p + '%</b><span class="rt-bar"><i style="width:' + p + '%"></i></span></div>';
        }).join('') + '</div></section>';
      }).join('') + '</div>';
    }
    function untestedHtml() {
      var cov = NVT.cov(S.story.slug), left = D.scenes.filter(function (s) { return !cov.scenes[s.id]; }), seen = D.scenes.length - left.length;
      return '<p class="rr-line">You have seen <b>' + seen + ' of ' + D.scenes.length + '</b> scenes in your own playtests (remembered in this browser).</p>' +
        (left.length ? '<details class="rr-more"' + (left.length <= 12 ? ' open' : '') + '><summary>Show the ' + UI.plural(left.length, 'scene') + ' you haven\'t seen</summary><ul class="rt-untested">' + left.slice(0, 60).map(function (s) { return '<li><button type="button" data-a="play-from" data-id="' + esc(s.id) + '" title="Playtest from this scene">' + UI.icon('play') + esc(s.name) + '</button></li>'; }).join('') + '</ul>' + (left.length > 60 ? '<p class="small muted">and ' + (left.length - 60) + ' more.</p>' : '') + '</details>' : '') +
        '<div class="rt-acts"><button class="ui-btn sm" data-a="play">' + UI.icon('play') + 'Playtest from the start</button>' + (seen ? '<button class="ui-btn ghost sm" data-a="cov-clear">' + UI.icon('refresh') + 'Forget what I played</button>' : '') + '</div>';
    }
    function headHtml() {
      var R = lab.report;
      if (lab.busy) return '<p class="rr-line" role="status">The test readers are reading: <b data-rr-p>' + Math.round(lab.progress * 100) + '%</b></p><div class="rr-bar big"><i data-rr-bar style="width:' + lab.progress * 100 + '%"></i></div>';
      if (lab.error) return '<p class="rr-line" role="alert">' + esc(lab.error) + '</p><button class="ui-btn primary" data-a="rr-run">Try again</button>';
      if (!R) return '<button class="ui-btn primary" data-a="rr-run">' + UI.icon('users') + 'Send in the test readers</button>';
      var ends = Object.keys(R.endings), ok = ends.filter(function (k) { return R.endings[k].route; }).length;
      return '<p class="rr-line" role="status">1,000 test readers finished in about <b>' + R.minutes + ' min</b> of reading and <b>' + UI.plural(R.picks, 'pick') + '</b> each. They found <b>' + ok + ' of ' + UI.plural(ends.length, 'ending') + '</b>.</p>' +
        '<button class="ui-btn sm" data-a="rr-run">' + UI.icon('refresh') + 'Send them in again</button>';
    }
    function pickHtml() {
      var id = env.selected(), s = id && D.scenes.filter(function (x) { return x.id === id; })[0];
      return '<label class="rr-find"><span>Scene</span><select data-rr-scene><option value="">Pick one, or click it in the picture</option>' + D.scenes.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select></label>' +
        (s ? '<p><b>' + esc(s.name) + '</b> ' + esc(sceneNote(env, s.id)) + '</p><div class="rr-acts"><button class="ui-btn primary sm" data-a="rr-write" data-id="' + esc(s.id) + '">' + UI.icon('edit') + 'Write</button><button class="ui-btn sm" data-a="play-from" data-id="' + esc(s.id) + '">' + UI.icon('play') + 'Playtest from here</button></div>' : '');
    }

    function mount3d() {
      if (story3d) story3d.dispose();
      var host = body.querySelector('[data-n3]'); if (!host) return;
      host.innerHTML = '<div class="n3-turn"><button class="ui-btn icon" data-a="rr-prev" aria-label="Earlier scenes">' + UI.icon('back') + '</button><button class="ui-btn icon" data-a="rr-next" aria-label="Later scenes">' + UI.icon('back') + '</button></div>';
      story3d = D.scenes.length ? NVS.mount(host, lab.graph(S.story.slug), { resolve: NVT.img, selected: env.selected(), note: function (n) { return sceneNote(env, n.id); }, onPick: pickScene }) : null;
      if (lit) light(lit);
    }
    function light(id) {
      var e = id && lab.report && lab.report.endings[id];
      lit = e && e.route ? id : null;
      if (story3d) story3d.route(lit ? NVR.scenesOf(D, e.route) : null);
    }
    function pickScene(id) {
      env.select(id); if (story3d) story3d.select(id);
      var p = body.querySelector('[data-rr-pick]'); if (p) p.innerHTML = pickHtml();
    }
    function draw() {
      D = env.data(); S = env.info();
      if (!body.querySelector('.rr')) {
        body.innerHTML = '<div class="rr"><header class="rr-top"><div><h2>Where your story goes</h2><p>A thousand test readers play your draft, right here in your browser. They follow your conditions, win and lose the mini-games and take every kind of turn. Ribbons are as thick as the crowd that took them. Dark pictures are scenes you haven\'t playtested yourself.</p></div><div data-rr-head></div></header>' +
          '<div class="n3-host" data-n3></div><div class="rr-pick" data-rr-pick></div>' +
          '<section><h3>Endings</h3><div data-rr-ends></div></section><section><h3>Worth a look</h3><div data-rr-bad></div></section>' +
          '<div class="rr-two"><section><h3>Where readers stop</h3><div data-rr-stop></div></section><section><h3>Not playtested by you yet</h3><div data-rr-cov></div></section></div>' +
          '<section><h3>How readers chose</h3><div data-rr-chose></div></section></div>';
        mount3d();
      }
      var put = { head: headHtml(), pick: pickHtml(), ends: endingsHtml(), bad: lab.report ? troubleHtml() : '<p class="rr-none">The test readers will report dead ends and scenes nobody can reach.</p>', stop: stopHtml(), cov: untestedHtml(), chose: choseHtml() };
      Object.keys(put).forEach(function (k) { body.querySelector('[data-rr-' + k + ']').innerHTML = put[k]; });
    }
    lab.onchange = function () { if (!lab.busy && lab.report) { draw(); mount3d(); } else draw(); };
    lab.ontick = function (p) { var a = body.querySelector('[data-rr-p]'), b = body.querySelector('[data-rr-bar]'); if (a) a.textContent = Math.round(p * 100) + '%'; if (b) b.style.width = p * 100 + '%'; };
    draw();
    if (env.data().scenes.length && !lab.busy && lab.stale()) lab.run();

    function onSel(e) { if (e.target.matches('[data-rr-scene]')) { e.stopPropagation(); if (e.target.value) pickScene(e.target.value); } }
    body.addEventListener('change', onSel, true);
    return {
      click: function (act, a) {
        var id = a.getAttribute('data-id'), R = lab.report;
        switch (act) {
          case 'rr-run': lab.run(); return true;
          case 'rr-prev': case 'rr-next': if (story3d) story3d.move(act === 'rr-next' ? 1 : -1); return true;
          case 'rr-write': env.write(id); return true;
          case 'rr-walk': env.walk(R.endings[id].route); return true;
          case 'rr-walkto': env.walk(R[a.getAttribute('data-k')][+a.getAttribute('data-i')].route); return true;
          case 'rr-light': light(lit === id ? null : id); draw(); if (lit) body.querySelector('[data-n3]').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' }); return true;
        }
        return false;
      },
      destroy: function () { lab.onchange = lab.ontick = null; body.removeEventListener('change', onSel, true); if (story3d) story3d.dispose(); }
    };
  };

  /* ---------------------------------------------------------------- NOTES (beta readers) */
  var KINDS = { typo: 'Typo', confusing: 'Confusing', love: 'Loved it', bug: 'Broken', idea: 'Idea' };
  ED.NOTE_KINDS = KINDS;
  ED.notesTab = function (env, body) {
    var B = null, showDone = false, gone = false;
    function link() { return location.origin + location.pathname + '#beta/' + B.token; }
    function noteHtml(n, where) {
      return '<li class="bn' + (n.done ? ' done' : '') + '" data-note="' + esc(n.id) + '"><span class="bn-k k-' + esc(n.kind) + '">' + esc(KINDS[n.kind] || 'Note') + '</span><div class="rr-main">' + (n.line ? '<blockquote>' + esc(plain(n.line)) + '</blockquote>' : '') +
        (n.text ? '<p class="bn-t">' + esc(n.text) + '</p>' : '') + '<small>' + esc(n.name || 'A beta reader') + ' · ' + esc(UI.ago(n.created)) + (where || !n.scene ? '' : ' · its scene was deleted') + '</small></div>' +
        '<div class="rr-acts">' + (where ? '<button class="ui-btn sm" data-a="bn-open" data-id="' + esc(n.id) + '">' + UI.icon('edit') + 'Open the line</button>' : '') +
        '<button class="ui-btn sm" data-a="bn-done" data-id="' + esc(n.id) + '">' + (n.done ? 'Not done yet' : UI.icon('check') + 'Done') + '</button><button class="ui-btn ghost sm icon" data-a="bn-del" data-id="' + esc(n.id) + '" aria-label="Delete this note">' + UI.icon('trash') + '</button></div></li>';
    }
    /* one row per tester: where they are, or where they quit */
    function readsHtml() {
      var list = B.reads || []; if (!list.length) return '';
      var D = env.data(), by = {}, n = 0; D.scenes.forEach(function (s) { by[s.id] = s; });
      var words = NVT.stats(D).lines, quit = {}; void words;
      list.forEach(function (x) { if (!x.done && by[x.scene]) quit[x.scene] = (quit[x.scene] || 0) + 1; });
      var worst = Object.keys(quit).sort(function (a, b) { return quit[b] - quit[a]; })[0];
      return '<section><h3>Where your testers are</h3>' + (worst && quit[worst] > 1 ? '<p class="rr-line"><b>' + quit[worst] + '</b> of ' + list.length + ' stopped in <b>' + esc(by[worst].name) + '</b>.</p>' : '') + '<ul class="rr-list bn-reads">' + list.slice(0, 40).map(function (x) {
        var s = by[x.scene], end = x.done && by[x.ending]; n++;
        return '<li><i class="rr-dot" style="background:' + (x.done ? 'var(--c-good)' : 'var(--c-sun)') + '"></i><div class="rr-main"><h4>' + esc(x.name || 'A tester without a name') + '</h4><p>' + (x.done ? '<b>Read to an ending</b>' + (end && end.ending ? ': ' + esc(plain(end.ending.title)) : '') : 'Last seen in <b>' + esc(s ? s.name : 'a scene you deleted') + '</b>') + ', after ' + UI.plural(x.lines, 'line') + ', ' + esc(UI.ago(x.updated)) + '</p>' + (!x.done && x.line ? '<blockquote>' + esc(x.line) + '</blockquote>' : '') + '</div>' +
          (s && !x.done ? '<div class="rr-acts"><button class="ui-btn sm" data-a="bn-line" data-id="' + esc(x.scene) + '" data-k="' + esc(x.k) + '">' + UI.icon('edit') + 'Open the line</button></div>' : '') + '</li>';
      }).join('') + '</ul>' + (list.length > 40 ? '<p class="small muted">and ' + (list.length - 40) + ' more.</p>' : '') + '<p class="small muted">Testers are told that their place is kept. Only the place and the name they typed, nothing else about them.</p></section>';
    }
    function draw() {
      if (gone) return;
      if (!B) { body.innerHTML = '<div class="ui-skel" style="height:220px"></div>'; return; }
      var D = env.data(), open = B.notes.filter(function (n) { return !n.done; }), list = showDone ? B.notes : open, left = list.slice(), groups = '';
      D.scenes.forEach(function (s) {
        var here = left.filter(function (n) { return n.scene === s.id; });
        if (!here.length) return;
        left = left.filter(function (n) { return n.scene !== s.id; });
        var order = {}; (s.steps || []).forEach(function (x, i) { order[x.k] = i; });
        here.sort(function (a, b) { return (order[a.k] == null ? 999 : order[a.k]) - (order[b.k] == null ? 999 : order[b.k]); });
        groups += '<section><h3>' + esc(s.name) + '</h3><ul class="rr-list">' + here.map(function (n) { return noteHtml(n, true); }).join('') + '</ul></section>';
      });
      if (left.length) groups += '<section><h3>About the whole novel</h3><ul class="rr-list">' + left.map(function (n) { return noteHtml(n, false); }).join('') + '</ul></section>';
      body.innerHTML = '<div class="rr bn-tab"><header class="rr-top"><div><h2>Beta readers</h2><p>Give a few people a private link to your draft. They read it without an account, stop at any line and leave a note. You see the note next to the line.</p></div>' +
        '<div class="bn-link">' + (B.open ? '<p class="rr-line">The link is open. It was opened <b>' + UI.plural(B.opens, 'time') + '</b>.</p><div class="share-box"><input type="text" readonly aria-label="The beta link" value="' + esc(link()) + '"><button class="ui-btn primary" data-a="bn-copy">' + UI.icon('copy') + 'Copy</button></div>' +
          '<div class="rr-acts"><a class="ui-btn sm" href="#beta/' + esc(B.token) + '">' + UI.icon('play') + 'See what they see</a><button class="ui-btn sm" data-a="bn-new">' + UI.icon('refresh') + 'New link</button><button class="ui-btn sm" data-a="bn-close">Close the link</button></div>'
          : '<button class="ui-btn primary" data-a="bn-openlink">' + UI.icon('link') + (B.token ? 'Open the link again' : 'Make a beta link') + '</button><p class="small muted">Nobody can open your draft until you do this, and you can close it at any moment.</p>') + '</div></header>' +
        readsHtml() + '<form class="bn-ask" data-bn-ask><label class="ui-field"><span>What do you want to know? <em>(your readers see this first, optional)</em></span><textarea name="ask" rows="2" maxlength="400" placeholder="Is the ending too sudden? Where did you want to stop?">' + esc(B.ask) + '</textarea></label><button class="ui-btn sm" type="submit">Save the question</button></form>' +
        '<div class="bn-bar"><p class="rr-line"><b>' + open.length + '</b> open, ' + (B.notes.length - open.length) + ' done. Your ' + esc(B.limits.label) + ' plan keeps ' + B.limits.beta_notes + ' notes per novel.</p>' + (B.notes.length > open.length ? '<label class="ui-check"><input type="checkbox" data-bn-all' + (showDone ? ' checked' : '') + '> Show finished notes</label>' : '') + '</div>' +
        (list.length ? groups : '<p class="rr-none">' + (B.notes.length ? 'Everything is done.' : B.open ? 'No notes yet. Copy the link and send it to someone who likes stories.' : 'Notes appear here, grouped by scene.') + '</p>') + '</div>';
    }
    function got(r) { B = r.beta; draw(); }
    function call(action, ask) { return UI.api('beta_link', env.id, action, ask == null ? null : ask).then(got); }
    function note(id) { return B.notes.filter(function (n) { return n.id === id; })[0]; }
    draw();
    UI.api('beta_state', env.id).then(got, function (e) { if (!gone) body.innerHTML = '<p class="rr-none" role="alert">' + esc(e.message) + '</p>'; });
    function onSubmit(e) { if (e.target.matches('[data-bn-ask]')) { e.preventDefault(); UI.busy(e.target.querySelector('[type=submit]'), call('ask', e.target.ask.value)).then(function () { UI.toast('Saved', 'ok'); }); } }
    function onChange(e) { if (e.target.matches('[data-bn-all]')) { showDone = e.target.checked; draw(); } }
    body.addEventListener('submit', onSubmit); body.addEventListener('change', onChange);
    return {
      click: function (act, a) {
        var id = a.getAttribute('data-id'), n = id && B && note(id);
        switch (act) {
          case 'bn-copy': ED.copy(link()); return true;
          case 'bn-openlink': UI.busy(a, env.save().then(function () { return call('open'); })); return true;
          case 'bn-close': UI.busy(a, call('close')).then(function () { UI.toast('The link is closed'); }); return true;
          case 'bn-new': UI.confirm({ title: 'Make a new link?', text: 'The old link stops working at once. Notes stay.', ok: 'New link' }).then(function (y) { if (y) call('new'); }); return true;
          case 'bn-line': env.write(id, a.getAttribute('data-k') || null); return true;
          case 'bn-open': if (n) env.write(n.scene, n.k); return true;
          case 'bn-done': if (n) UI.busy(a, UI.api('beta_note_done', id, !n.done)).then(function (r) { n.done = r.note.done; draw(); }); return true;
          case 'bn-del': if (n) UI.confirm({ title: 'Delete this note?', text: 'It is gone for good.', ok: 'Delete', danger: true }).then(function (y) { if (y) UI.api('beta_note_delete', id).then(function () { B.notes = B.notes.filter(function (x) { return x.id !== id; }); draw(); }); }); return true;
        }
        return false;
      },
      destroy: function () { gone = true; body.removeEventListener('submit', onSubmit); body.removeEventListener('change', onChange); }
    };
  };
})();
