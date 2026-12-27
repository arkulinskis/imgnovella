/* nv-text.js: the editor's Text tab, drawn for nv-editor.js.

     ED.textTab(env, body)   Proofread: every line of the novel in one document, edited like a text. Nothing touches the game
                             until the writer has seen the list of changes and puts them in (one undo step). The unfinished
                             proof stays in this browser (nv-proof:<id>). A line that was changed in the game meanwhile is
                             shown with both versions and never overwritten by itself.
                             Languages: translations line by line, what is missing or outdated, and whether the words fit the
                             text box in every stage shape. Returns {click, destroy} like the tabs in nv-routes.js.
   The lines themselves, the file format and the measuring are in nv-lines.js. */
(function () {
  'use strict';
  var ED = window.ED, esc = UI.esc;
  var TONGUES = [['en', 'English'], ['fr', 'Français'], ['es', 'Español'], ['pt-BR', 'Português (Brasil)'], ['pt', 'Português'], ['de', 'Deutsch'], ['it', 'Italiano'], ['nl', 'Nederlands'], ['pl', 'Polski'], ['ru', 'Русский'], ['uk', 'Українська'],
    ['lv', 'Latviešu'], ['lt', 'Lietuvių'], ['et', 'Eesti'], ['sv', 'Svenska'], ['da', 'Dansk'], ['no', 'Norsk'], ['fi', 'Suomi'], ['cs', 'Čeština'], ['sk', 'Slovenčina'], ['hu', 'Magyar'], ['ro', 'Română'], ['el', 'Ελληνικά'], ['tr', 'Türkçe'], ['ja', '日本語'], ['ko', '한국어'],
    ['zh-Hans', '简体中文'], ['zh-Hant', '繁體中文'], ['vi', 'Tiếng Việt'], ['id', 'Bahasa Indonesia']];
  var mode = 'proof', lastLang = '';
  var PLAIN = (function () { var d = document.createElement('div'); try { d.contentEditable = 'plaintext-only'; } catch (e) { return 'true'; } return d.contentEditable === 'plaintext-only' ? 'plaintext-only' : 'true'; })();
  function box(attrs, text) { return '<div class="tx-t" contenteditable="' + PLAIN + '" role="textbox" aria-multiline="true" spellcheck="true" ' + attrs + '>' + esc(text) + '</div>'; }
  function words(el) { return (PLAIN === 'true' ? el.innerText : el.textContent).replace(/\u00a0/g, ' ').replace(/\n+$/, ''); }
  function caret(el, at) {
    el.focus({ preventScroll: true });
    var r = document.createRange(), n = el.firstChild;
    if (n && n.nodeType === 3) r.setStart(n, Math.min(at, n.length)); else r.setStart(el, 0);
    r.collapse(true); var s = getSelection(); s.removeAllRanges(); s.addRange(r);
    el.scrollIntoView({ block: 'nearest' });
  }
  function caretAt(el) {   // how far into the text the caret is
    var s = getSelection(); if (!s.rangeCount || !el.contains(s.anchorNode)) return { at: 0, end: 0, len: 0 };
    var r = s.getRangeAt(0), p = r.cloneRange(); p.selectNodeContents(el); p.setEnd(r.startContainer, r.startOffset);
    var at = p.toString().length; return { at: at, end: at + r.toString().length, len: el.textContent.length };
  }
  function save(blob, name) { NVT.download(blob, name); }

  ED.textTab = function (env, body) {
    var part = null, D = env.data();
    function draw() {
      if (part) part.destroy();
      body.innerHTML = '<div class="tx"><div class="ui-seg tx-mode" role="group" aria-label="What to do with the text"><button type="button" data-a="tx-mode" data-m="proof" aria-pressed="' + (mode === 'proof') + '" class="' + (mode === 'proof' ? 'on' : '') + '">Proofread</button>' +
        '<button type="button" data-a="tx-mode" data-m="langs" aria-pressed="' + (mode === 'langs') + '" class="' + (mode === 'langs' ? 'on' : '') + '">Languages</button></div><div data-tx></div></div>';
      part = (mode === 'proof' ? proof : langs)(env, body.querySelector('[data-tx]'));
    }
    draw(); void D;
    return {
      click: function (act, a) {
        if (act === 'tx-mode') { if (a.getAttribute('data-m') !== mode) { mode = a.getAttribute('data-m'); draw(); } return true; }
        return part.click(act, a);
      },
      destroy: function () { part.destroy(); }
    };
  };

  /* ================================================================== PROOFREAD */
  function proof(env, el) {
    var KEY = 'nv-proof:' + env.id, P = { edits: {}, adds: [] }, showStage = true, onlyChanged = false, saveT = 0, sections, rowBy = {}, gone = false;
    try { var old = JSON.parse(localStorage.getItem(KEY) || 'null'); if (old && old.edits && old.adds) P = old; } catch (e) { /* a private window: only this visit */ }

    function D() { return env.data(); }
    function keep() {
      clearTimeout(saveT); saveT = 0;
      try { if (count()) localStorage.setItem(KEY, JSON.stringify(P)); else localStorage.removeItem(KEY); }
      catch (e) { UI.toast('This browser has no room left to keep your proof. Put the changes into the game before you leave.', 'error'); }
    }
    function later() { if (!saveT) saveT = setTimeout(keep, 400); counts(); }
    function count() { return Object.keys(P.edits).length + P.adds.length; }
    function scan() { sections = NVL.rows(D()); rowBy = {}; sections.forEach(function (s) { s.rows.forEach(function (r) { if (r.key) { r.sec = s; rowBy[r.key] = r; } }); }); }
    /* the row as the writer has it now: the game's version with their unfinished change on top */
    function now(r) {
      var e = P.edits[r.key] || {};
      return { text: e.text != null ? e.text : r.text, who: e.who !== undefined ? e.who : r.who, pose: e.who !== undefined ? e.pose : r.pose, del: !!e.del };
    }
    function edit(r, what) {
      var e = P.edits[r.key] || (P.edits[r.key] = { was: r.text, wasWho: r.who || null, wasPose: r.pose || '' });
      Object.assign(e, what);
      if (e.text != null && e.text === e.was) delete e.text;
      if (e.who !== undefined && (e.who || null) === e.wasWho && (e.pose || '') === e.wasPose) { delete e.who; delete e.pose; }
      if (e.text == null && e.who === undefined && !e.del) delete P.edits[r.key];
      later();
    }
    function clash(r) {   // the game's line is no longer the one this change was made on
      var e = P.edits[r.key]; if (!e) return false;
      return (e.text != null && r.text !== e.was && r.text !== e.text) || (e.who !== undefined && ((r.who || null) !== e.wasWho || (r.pose || '') !== e.wasPose) && !((r.who || null) === (e.who || null) && (r.pose || '') === (e.pose || ''))) || (e.del && (r.text !== e.was || (r.who || null) !== e.wasWho));
    }
    function forget() {   // changes the game already has (typed in both places, or put in on another device)
      Object.keys(P.edits).forEach(function (k) {
        var e = P.edits[k], r = rowBy[k]; if (!r) return;
        if (e.text != null && e.text === r.text) delete e.text;
        if (e.who !== undefined && (e.who || null) === (r.who || null) && (e.pose || '') === (r.pose || '')) { delete e.who; delete e.pose; }
        if (e.text == null && e.who === undefined && !e.del) delete P.edits[k];
      });
    }

    /* ---------------- drawing */
    function who(cid, pose) { return esc(NVL.speaker(D(), cid)) + (pose ? ' <i>' + esc(pose) + '</i>' : ''); }
    function mark(r) { var e = P.edits[r.key]; return e ? (clash(r) ? ' clash' : ' ch') : ''; }
    function rowHtml(r) {
      if (r.stage) return showStage ? '<p class="tx-stage">' + esc(r.stage) + '</p>' : '';
      var n = now(r), say = r.kind === 'say';
      if (onlyChanged && !P.edits[r.key]) return '';
      if (n.del) return '<div class="tx-row gone" data-key="' + esc(r.key) + '"><span class="tx-who">' + who(n.who, n.pose) + '</span><div class="tx-t"><del>' + esc(r.text) + '</del></div><button type="button" class="tx-back" data-a="tx-back" data-key="' + esc(r.key) + '">Keep it</button></div>';
      return '<div class="tx-row k-' + r.kind + mark(r) + '" data-key="' + esc(r.key) + '">' + (say ? '<button type="button" class="tx-who" data-a="tx-who" data-key="' + esc(r.key) + '" title="Change the speaker or the face">' + who(n.who, n.pose) + '</button>' : '<span class="tx-who">' + esc(r.name) + '</span>') +
        box('data-key="' + esc(r.key) + '" aria-label="' + esc(say ? NVL.speaker(D(), n.who) : r.name) + '"', n.text) +
        (r.cond || r.to ? '<small class="tx-more">' + (r.cond ? 'only if ' + esc(r.cond) : '') + (r.cond && r.to ? ', ' : '') + (r.to ? 'goes to ' + esc(r.to) : '') + '</small>' : '') +
        '<button type="button" class="tx-back" data-a="tx-back" data-key="' + esc(r.key) + '">Undo this</button></div>';
    }
    function addHtml(a) {
      return '<div class="tx-row k-say ch new" data-key="' + esc(a.id) + '"><button type="button" class="tx-who" data-a="tx-who" data-key="' + esc(a.id) + '" title="Change the speaker or the face">' + who(a.who, a.pose) + '</button>' +
        box('data-key="' + esc(a.id) + '" aria-label="New line, ' + esc(NVL.speaker(D(), a.who)) + '"', a.text) + '<button type="button" class="tx-back" data-a="tx-back" data-key="' + esc(a.id) + '">Remove</button></div>';
    }
    function secHtml(s) {
      var html = '', placed = {};
      function after(key) { P.adds.forEach(function (a) { if (!placed[a.id] && a.scene === s.id && a.after === key) { placed[a.id] = 1; html += addHtml(a); after(a.id); } }); }
      if (s.scene) after('');
      s.rows.forEach(function (r) { html += rowHtml(r); if (r.key) after(r.key); });
      if (s.scene) P.adds.forEach(function (a) { if (a.scene === s.id && !placed[a.id]) { placed[a.id] = 1; html += addHtml(a); after(a.id); } });
      if (onlyChanged && !html) return '';
      return '<h3>' + esc(s.name) + (s.scene ? '<button type="button" class="ui-btn ghost sm" data-a="tx-open" data-id="' + esc(s.id) + '">Open the scene</button>' : '') + '</h3>' + html +
        (s.scene && !onlyChanged && !s.rows.some(function (r) { return r.kind === 'say'; }) ? '<button type="button" class="ui-btn ghost sm" data-a="tx-first" data-id="' + esc(s.id) + '">' + UI.icon('plus') + 'Write a line here</button>' : '');
    }
    function redraw(sid) {
      var s = sections.filter(function (x) { return x.id === sid; })[0], host = el.querySelector('[data-sec="' + CSS.escape(sid) + '"]');
      if (s && host) host.innerHTML = secHtml(s);
      counts();
    }
    function doc() {
      var lost = P.adds.filter(function (a) { return !sections.some(function (s) { return s.id === a.scene; }); }), dead = Object.keys(P.edits).filter(function (k) { return !rowBy[k]; });
      el.querySelector('[data-doc]').innerHTML = (sections.map(function (s) { var h = secHtml(s); return h ? '<section class="tx-sec" data-sec="' + esc(s.id) + '">' + h + '</section>' : ''; }).join('') || '<p class="rr-none">' + (onlyChanged ? 'Nothing is changed yet.' : 'No lines yet. Write your first scene, then read it here from top to bottom.') + '</p>') +
        (lost.length || dead.length ? '<section class="tx-sec"><h3>Without a place</h3><p class="rr-none">The game no longer has the lines or scenes these belong to. Copy what you still need.</p>' + lost.map(function (a) { return '<p>' + esc(a.text) + '</p>'; }).join('') + dead.map(function (k) { return '<p>' + esc(P.edits[k].text || P.edits[k].was) + '</p>'; }).join('') +
          '<button type="button" class="ui-btn sm" data-a="tx-droplost">Throw these away</button></section>' : '');
      counts();
    }
    function counts() {
      var n = count(), b = el.querySelector('[data-n]'), w = 0;
      if (b) { b.disabled = !n; b.innerHTML = UI.icon('check') + (n ? 'Review ' + UI.plural(n, 'change') : 'No changes yet'); }
      Object.keys(P.edits).forEach(function (k) { if (rowBy[k] && clash(rowBy[k])) w++; });
      var c = el.querySelector('[data-clash]'); if (c) c.innerHTML = w ? '<p class="rr-line" role="status"><b class="bad">' + UI.plural(w, 'line') + '</b> you are correcting ' + (w === 1 ? 'was' : 'were') + ' also changed in the game. You choose in the list of changes which version stays.</p>' : '';
    }
    function draw() {
      scan(); forget();
      var st = NVT.stats(D()), sp = NV.langOf(NVL.units(D()).slice(0, 80).map(function (u) { return u.text; }).join(' ')) || '';
      el.innerHTML = '<header class="tx-head"><div><h2>Read it like a book</h2><p>All ' + UI.plural(st.lines, 'line') + ' in one document. Correct it like any text: Enter starts a new line, an emptied line goes away. The game stays as it is until you have seen the list of changes.</p><div data-clash></div></div>' +
        '<div class="tx-acts"><button type="button" class="ui-btn primary" data-a="tx-review" data-n></button><button type="button" class="ui-btn" data-a="tx-send">' + UI.icon('download') + 'Send it to a proofreader</button>' +
        '<label class="ui-btn" style="cursor:pointer">' + UI.icon('upload') + 'Bring the file back<input type="file" class="tx-file" accept=".txt,.docx,text/plain" data-bring></label></div></header>' +
        '<form class="tx-find" data-find><label><span>Find</span><input type="search" name="a" autocomplete="off"></label><label><span>Replace with</span><input type="text" name="b" autocomplete="off"></label><button class="ui-btn sm" type="button" data-a="tx-next">Next</button><button class="ui-btn sm" type="submit">Replace all</button>' +
        '<label class="ui-check"><input type="checkbox" data-stage' + (showStage ? ' checked' : '') + '> Stage directions</label><label class="ui-check"><input type="checkbox" data-only' + (onlyChanged ? ' checked' : '') + '> Only what I changed</label></form><div class="tx-doc" data-doc' + (sp ? ' lang="' + esc(sp) + '"' : '') + '></div>';
      doc();
    }

    /* ---------------- typing */
    function target(key) { return rowBy[key] || P.adds.filter(function (a) { return a.id === key; })[0]; }
    function isNew(key) { return !rowBy[key]; }
    function type(t) {
      var key = t.getAttribute('data-key'), r = target(key); if (!r) return;
      if (isNew(key)) { r.text = words(t); later(); } else edit(r, { text: words(t) });
      var row = t.closest('.tx-row'); if (!isNew(key)) { row.classList.remove('ch', 'clash'); var m = mark(r).trim(); if (m) row.classList.add(m); }
    }
    function addAfter(key, scene, whoId, pose, text) {
      var a = { id: 'new-' + NVT.uid(''), scene: scene, after: key, who: whoId || null, pose: pose || '', text: text || '' };
      P.adds.forEach(function (o) { if (o.scene === scene && o.after === key) o.after = a.id; });
      P.adds.push(a); later(); return a;
    }
    function dropAdd(a) { P.adds.forEach(function (o) { if (o.after === a.id) o.after = a.after; }); P.adds = P.adds.filter(function (o) { return o !== a; }); later(); }
    function fieldOf(key) { return el.querySelector('.tx-t[data-key="' + CSS.escape(key) + '"]'); }
    function step(t, by) { var all = Array.prototype.slice.call(el.querySelectorAll('[data-doc] .tx-t[contenteditable]')), i = all.indexOf(t) + by; return all[i] || null; }
    function onKey(e) {
      var t = e.target.closest && e.target.closest('[data-doc] .tx-t[contenteditable]'); if (!t) return;
      var key = t.getAttribute('data-key'), r = target(key), c = caretAt(t), say = r && (isNew(key) || r.kind === 'say'), scene = isNew(key) ? r.scene : r.sec.id;
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        if (!say) { var nx = step(t, 1); if (nx) caret(nx, 0); return; }
        var text = words(t), tail = text.slice(c.end), n = isNew(key) ? r : now(r);
        t.textContent = text.slice(0, c.at); type(t);
        var a = addAfter(key, scene, n.who, n.pose, tail.replace(/^\s+/, ''));
        redraw(scene); caret(fieldOf(a.id), 0); return;
      }
      if (e.key === 'Enter' && PLAIN === 'true' && !e.isComposing) { e.preventDefault(); document.execCommand('insertText', false, '\n'); return; }
      if (e.key === 'Backspace' && c.at === 0 && c.end === 0 && say) {
        var p = step(t, -1), pk = p && p.getAttribute('data-key'), pr = pk && target(pk), pScene = pr && (isNew(pk) ? pr.scene : pr.sec.id);
        if (!pr || pScene !== scene || !(isNew(pk) || pr.kind === 'say')) return;
        e.preventDefault();
        var a1 = words(p).replace(/\s+$/, ''), b1 = words(t);
        p.textContent = a1 + (a1 && b1 ? ' ' : '') + b1; type(p);
        if (isNew(key)) dropAdd(r); else edit(r, { del: true });
        redraw(scene); caret(fieldOf(pk), a1.length + (a1 && b1 ? 1 : 0)); return;
      }
      if ((e.key === 'ArrowDown' && c.at === c.len) || (e.key === 'ArrowUp' && c.end === 0)) { var o = step(t, e.key === 'ArrowDown' ? 1 : -1); if (o) { e.preventDefault(); caret(o, e.key === 'ArrowDown' ? 0 : words(o).length); } }
    }
    function onInput(e) { if (e.target.matches('[data-doc] .tx-t')) type(e.target); }
    function onPaste(e) { if (PLAIN !== 'true' || !e.target.closest('.tx-t')) return; e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); }
    function onChange(e) {
      var t = e.target;
      if (t.matches('[data-stage]')) { showStage = t.checked; doc(); }
      else if (t.matches('[data-only]')) { onlyChanged = t.checked; doc(); }
      else if (t.matches('[data-bring]') && t.files[0]) { var f = t.files[0]; t.value = ''; bring(f); }
      else if (t.closest('[data-pick]')) {
        var box_ = t.closest('[data-pick]'), key = box_.getAttribute('data-pick'), sel = box_.querySelectorAll('select'), r = target(key);
        var w = sel[0].value || null, pose = t === sel[0] ? '' : sel[1] ? sel[1].value : '';
        if (isNew(key)) { r.who = w; r.pose = pose; later(); } else edit(r, { who: w, pose: pose });
        if (t === sel[0]) pick(key, box_, 0); else redraw(isNew(key) ? r.scene : r.sec.id);
      }
      e.stopPropagation();
    }
    /* the speaker's name turns into two small menus: who, and which face */
    function pick(key, at, focus) {
      var r = target(key), n = isNew(key) ? r : now(r), c = (D().chars || []).filter(function (x) { return x.id === n.who; })[0], moods = c ? (c.poses || []).map(function (p) { return p.name; }) : [];
      (D().moods || []).forEach(function (m) { if (c && moods.indexOf(m) < 0) moods.push(m); });
      if (n.pose && moods.indexOf(n.pose) < 0) moods.push(n.pose);
      function o(v, l, s) { return '<option value="' + esc(v) + '"' + (v === (s || '') ? ' selected' : '') + '>' + esc(l) + '</option>'; }
      var d = document.createElement('div'); d.className = 'tx-pick'; d.setAttribute('data-pick', key);
      d.innerHTML = '<select aria-label="Who speaks">' + o('', 'Narration', n.who) + (D().chars || []).map(function (x) { return o(x.id, NVL.speaker(D(), x.id), n.who); }).join('') + '</select>' + (c ? '<select aria-label="Face">' + o('', 'Same face', n.pose) + moods.map(function (m) { return o(m, m, n.pose); }).join('') + '</select>' : '');
      at.replaceWith(d); d.querySelectorAll('select')[focus].focus();
      d.addEventListener('focusout', function (e) { if (!d.contains(e.relatedTarget)) setTimeout(function () { if (d.isConnected && !d.contains(document.activeElement)) redraw(isNew(key) ? r.scene : r.sec.id); }, 80); });
    }
    function findNext(a) {
      var all = Array.prototype.slice.call(el.querySelectorAll('[data-doc] .tx-t[contenteditable]')), low = a.toLowerCase(), from = all.indexOf(el._hit) + 1;
      for (var i = 0; i < all.length; i++) { var t = all[(from + i) % all.length], at = words(t).toLowerCase().indexOf(low); if (at >= 0) { el._hit = t; t.scrollIntoView({ block: 'center' }); var n = t.firstChild, r = document.createRange(); t.focus({ preventScroll: true }); if (n && n.nodeType === 3 && at + a.length <= n.length) { r.setStart(n, at); r.setEnd(n, at + a.length); var s = getSelection(); s.removeAllRanges(); s.addRange(r); } return; } }
      UI.toast('"' + a + '" is not in your novel');
    }
    function onSubmit(e) {
      if (!e.target.matches('[data-find]')) return;
      e.preventDefault();
      var a = e.target.a.value, b = e.target.b.value, n = 0; if (!a) { e.target.a.focus(); return; }
      function swap(t) { return t.split(/(\[[A-Za-z_][A-Za-z0-9_]*\]|\{[^{}]*\})/).map(function (s, i) { if (i % 2) return s; var c = s.split(a); n += c.length - 1; return c.join(b); }).join(''); }
      Object.keys(rowBy).forEach(function (k) { var r = rowBy[k], w = now(r); if (w.del) return; var t = swap(w.text); if (t !== w.text) edit(r, { text: t }); });
      P.adds.forEach(function (x) { x.text = swap(x.text); });
      doc(); UI.toast(n ? 'Replaced ' + UI.plural(n, 'time') + '. Look at the list of changes before you put them in.' : '"' + a + '" is not in your novel (capital letters count).', n ? 'ok' : '');
    }

    /* ---------------- the list of changes */
    function changes() {
      var out = [];
      sections.forEach(function (s) {
        s.rows.forEach(function (r) {
          var e = r.key && P.edits[r.key]; if (!e) return;
          var c = clash(r), n = now(r), empty = e.text != null && !NVL.norm(e.text);
          if (e.del || (empty && r.kind === 'say')) { out.push({ key: r.key, sec: s, r: r, type: 'del', clash: c }); return; }
          var stop = empty && !/^(hint|end)$/.test(r.kind) && !(r.kind === 'title' && r.name !== 'Ending' && r.name !== 'Episode') ? (r.kind === 'choice' ? 'A choice needs words. To take it away, delete it in Write.' : 'This one can\'t be empty.') : '';
          out.push({ key: r.key, sec: s, r: r, type: 'text', text: e.text, who: e.who, pose: e.pose, clash: c, stop: stop, warn: e.text != null ? NVL.markup(r.text, e.text) : [], n: n });
        });
        P.adds.forEach(function (a) { if (a.scene === s.id && NVL.norm(a.text)) out.push({ key: a.id, sec: s, a: a, type: 'add', warn: NVL.markup('', a.text) }); });
      });
      return out;
    }
    function review(extra) {
      scan(); forget();
      P.adds.slice().forEach(function (a) { if (!NVL.norm(a.text)) dropAdd(a); });
      var list = changes(); if (!list.length) { doc(); UI.toast('Nothing to put in: every line is as it is in the game.'); return; }
      function face(w, p) { return esc(NVL.speaker(D(), w)) + (p ? ', ' + esc(p) : ''); }
      function item(c, i) {
        var r = c.r, what = c.type === 'add' ? 'New line, ' + face(c.a.who, c.a.pose) : c.type === 'del' ? 'Goes away, ' + face(r.who, r.pose) : r.kind === 'say' ? face(r.who, r.pose) : esc(r.name), h = '';
        if (c.type === 'add') h = '<p class="tx-d"><ins>' + esc(c.a.text) + '</ins></p>';
        else if (c.type === 'del') h = '<p class="tx-d"><del>' + esc(r.text) + '</del></p>';
        else {
          if (c.who !== undefined) h += '<p class="tx-d">Spoken by <del>' + face(r.who, r.pose) + '</del> <ins>' + face(c.who, c.pose) + '</ins></p>';
          if (c.text != null) h += c.clash ? '<p class="tx-d"><b>In the game now:</b> ' + esc(r.text) + '</p><p class="tx-d"><b>Your proof:</b> ' + esc(c.text) + '</p>' : '<p class="tx-d">' + NVL.diff(r.text, c.text) + '</p>';
        }
        return '<li' + (c.clash ? ' class="clash"' : '') + '><label><input type="checkbox" data-i="' + i + '"' + (c.stop ? ' disabled' : c.clash ? '' : ' checked') + ' aria-label="Put in: ' + esc(what.replace(/<[^>]*>/g, '')) + '"><span><b>' + what + '</b></span></label>' + h +
          (c.clash ? '<p class="tx-w">This line was changed in the game after you started on it. Tick it to use your version, or leave it to keep the game\'s.</p>' : '') + (c.stop ? '<p class="tx-w">' + c.stop + '</p>' : '') + (c.warn || []).map(function (w) { return '<p class="tx-w">' + esc(w) + '</p>'; }).join('') + '</li>';
      }
      var html = '', sec = null;
      list.forEach(function (c, i) { if (c.sec !== sec) { html += (sec ? '</ul>' : '') + '<h3>' + esc(c.sec.name) + '</h3><ul>'; sec = c.sec; } html += item(c, i); });
      var m = UI.modal('<h2>What will change in the game</h2>' + (extra ? '<p>' + extra + '</p>' : '') + '<div class="tx-list">' + html + '</ul></div><div class="ui-row between tx-foot"><label class="ui-check"><input type="checkbox" data-all> Tick all</label><div class="ui-row"><button type="button" class="ui-btn ghost" data-close>Not yet</button><button type="button" class="ui-btn primary" data-put></button></div></div>', { wide: true });
      m.el.classList.add('tx-modal');
      var ticks = function () { return Array.prototype.slice.call(m.el.querySelectorAll('[data-i]')); };
      function label() { var n = ticks().filter(function (t) { return t.checked; }).length, b = m.el.querySelector('[data-put]'); b.disabled = !n; b.textContent = n ? 'Put ' + UI.plural(n, 'change') + ' into the game' : 'Nothing ticked'; }
      m.el.addEventListener('change', function (e) { if (e.target.matches('[data-all]')) ticks().forEach(function (t) { if (!t.disabled) t.checked = e.target.checked; }); label(); });
      m.el.querySelector('[data-put]').onclick = function () {
        var use = ticks().filter(function (t) { return t.checked; }).map(function (t) { return list[+t.getAttribute('data-i')]; }), todo = [], n = 0;
        use.forEach(function (c) {
          if (c.type === 'add') todo.push({ type: 'add', id: c.a.id, scene: c.a.scene, after: c.a.after, who: c.a.who, pose: c.a.pose, text: c.a.text });
          else if (c.type === 'del') todo.push({ type: 'del', key: c.key });
          else { if (c.text != null) todo.push({ type: 'text', key: c.key, to: c.text }); if (c.who !== undefined) todo.push({ type: 'who', key: c.key, who: c.who, pose: c.pose }); }
        });
        // new lines in reading order: a line after another new line comes once that one is in
        var adds = todo.filter(function (x) { return x.type === 'add'; }), rest = todo.filter(function (x) { return x.type !== 'add'; }), have = {}, sorted = [], left = adds.slice(), guard = 0;
        adds.forEach(function (x) { have[x.id] = 1; });
        while (left.length && guard++ < 5000) { var x = left.shift(); if (have[x.after] === 1) { left.push(x); continue; } sorted.push(x); have[x.id] = 2; }
        env.put(function (doc_) { n = NVL.apply(doc_, rest.concat(sorted, left)); });
        use.forEach(function (c) { if (c.type === 'add') P.adds = P.adds.filter(function (a) { return a.id !== c.key; }); else delete P.edits[c.key]; });
        keep(); m.close(); draw();
        UI.toast(UI.plural(use.length, 'change') + ' in the game. The undo button at the top takes all of it back.', 'ok'); void n;
      };
      label();
    }

    /* ---------------- out to a proofreader and back */
    function send() {
      var m = UI.modal('<h2>Send it to a proofreader</h2><p>A file with every line of <b>' + esc(env.info().story.title) + '</b>. They correct the words and send it back. You bring it in here and see what they changed, line by line.' + (count() ? ' Your own ' + UI.plural(count(), 'unfinished change') + ' from this page ' + (count() === 1 ? 'is' : 'are') + ' not in it yet.' : '') + '</p>' +
        '<div class="tx-ways"><button type="button" class="ui-btn primary" data-w="docx">' + UI.icon('file') + 'Word file (.docx)</button><button type="button" class="ui-btn" data-w="txt">' + UI.icon('file') + 'Plain text (.txt)</button><button type="button" class="ui-btn" data-w="print">' + UI.icon('print') + 'Print it</button></div>' +
        '<p class="small muted">Every line starts with a small code in brackets. That is how the correction finds its way back, even if you go on writing meanwhile. "Track changes" in Word works too.</p>');
      m.el.addEventListener('click', function (e) {
        var b = e.target.closest('[data-w]'); if (!b) return;
        var w = b.getAttribute('data-w'), t = env.info().story.title, name = NVT.slugify(t) + '-proof';
        if (w === 'print') { m.close(); NVT.printPage(t, proofPaper()); return; }
        var lines = NVL.proofLines(D(), t);
        save(w === 'docx' ? NVL.toDocx(lines) : NVL.toTxt(lines), name + '.' + w); m.close(); UI.toast('Saved. Look in your downloads.', 'ok');
      });
    }
    function proofPaper() {
      return '<style>h2{font-size:15pt;margin:9mm 0 2mm;break-after:avoid}table{width:100%;border-collapse:collapse}td{vertical-align:top;padding:1.6mm 0;border-top:.2mm solid #ccc}tr{break-inside:avoid}.n{width:9mm;color:#555;font-size:8.5pt}.w{width:30mm;font-size:9.5pt;font-weight:700;padding-right:3mm;overflow-wrap:anywhere}.t{font-size:11.5pt;line-height:1.75;white-space:pre-wrap}.s{color:#555;font-size:9pt;font-style:italic}</style>' +
        sections.map(function (s) {
          var i = 0; return '<h2>' + esc(s.name) + '</h2><table>' + s.rows.map(function (r) { return r.stage ? (showStage ? '<tr><td></td><td class="s" colspan="2">' + esc(r.stage) + '</td></tr>' : '') : '<tr><td class="n">' + (++i) + '</td><td class="w">' + esc(r.name) + (r.pose ? '<br><span class="s">' + esc(r.pose) + '</span>' : '') + '</td><td class="t">' + esc(r.text) + '</td></tr>'; }).join('') + '</table>';
        }).join('');
    }
    function bring(file) {
      NVL.read(file).then(function (lines) {
        var got = NVL.parse(lines), known = got.filter(function (g) { return !g.isNew; }), n = 0, twice = 0;
        if (!known.length) throw new Error('No line codes in this file. Bring back the file that "Send it to a proofreader" saved.');
        scan();
        if (!known.some(function (g) { return rowBy[g.key]; })) throw new Error('This file belongs to another novel.');
        var seen = {}, names = {}, nowhere = 0;
        (D().chars || []).forEach(function (c) { names[NVL.speaker(D(), c.id).replace(/[\[\]]/g, '').toLowerCase()] = c.id; });
        known.forEach(function (g) {
          if (seen[g.key]) { twice++; return; } seen[g.key] = 1;
          var r = rowBy[g.key]; if (!r) { if (NVL.fp(g.text) !== g.hash) nowhere++; return; }
          if (NVL.fp(g.text) === g.hash || g.text === NVL.norm(r.text)) return;   // untouched, or already the same
          var same = NVL.fp(NVL.norm(r.text)) === g.hash, e = P.edits[r.key];
          P.edits[r.key] = { was: same ? r.text : '\u0000', wasWho: e ? e.wasWho : r.who || null, wasPose: e ? e.wasPose : r.pose || '', text: g.text };
          if (!g.text && r.kind === 'say') { delete P.edits[r.key].text; P.edits[r.key].del = true; }
          n++;
        });
        var lastId = {};
        got.forEach(function (g) {
          if (!g.isNew || !g.text || !g.after) return;
          var at = g.after.isNew ? lastId[got.indexOf(g.after)] : g.after.key, r = rowBy[at], add = r ? null : target(at), scene = r ? r.sec : add && { id: add.scene, scene: 1 };
          if (!scene || !scene.scene) { nowhere++; return; }
          var parts = g.tag.split(','), w = names[parts[0].trim().toLowerCase()] || null;
          if (P.adds.some(function (a) { return a.scene === scene.id && a.text === g.text; })) return;   // the same file twice
          var pose = w && parts[1] ? parts[1].trim() : '', ch = (D().chars || []).filter(function (c) { return c.id === w; })[0];
          if (pose && !(ch.poses || []).some(function (p) { return p.name === pose; })) pose = '';
          lastId[got.indexOf(g)] = addAfter(at, scene.id, w, pose, g.text).id; n++;
        });
        keep(); doc();
        var missing = Object.keys(rowBy).filter(function (k) { return !seen[k]; }).length;
        var say = esc(file.name) + ': ' + UI.plural(n, 'change') + '.' + (nowhere ? ' ' + UI.plural(nowhere, 'correction') + ' belong' + (nowhere === 1 ? 's' : '') + ' to lines the game no longer has, so ' + (nowhere === 1 ? 'it is' : 'they are') + ' left out.' : '') + (missing ? ' ' + UI.plural(missing, 'line') + ' of the game ' + (missing === 1 ? 'is' : 'are') + ' not in the file and stay' + (missing === 1 ? 's' : '') + ' as ' + (missing === 1 ? 'it is' : 'they are') + '.' : '') + (twice ? ' ' + UI.plural(twice, 'line') + ' came twice, the first one counts.' : '');
        if (n) review(say); else UI.toast(file.name + ' has no changes.');
      }).catch(function (e) { UI.toast(e.message, 'error'); });
    }

    el.addEventListener('keydown', onKey); el.addEventListener('input', onInput); el.addEventListener('paste', onPaste); el.addEventListener('change', onChange); el.addEventListener('submit', onSubmit);
    draw();
    return {
      click: function (act, a) {
        var key = a.getAttribute('data-key'), r = key && target(key);
        switch (act) {
          case 'tx-review': review(); return true;
          case 'tx-send': send(); return true;
          case 'tx-who': if (r) pick(key, a, 0); return true;
          case 'tx-next': { var f = el.querySelector('[data-find]').a; if (f.value) findNext(f.value); else f.focus(); return true; }
          case 'tx-open': env.write(a.getAttribute('data-id')); return true;
          case 'tx-first': { var x = addAfter('', a.getAttribute('data-id'), null, '', ''); redraw(x.scene); caret(fieldOf(x.id), 0); return true; }
          case 'tx-droplost': P.adds = P.adds.filter(function (o) { return sections.some(function (s) { return s.id === o.scene; }); }); Object.keys(P.edits).forEach(function (k) { if (!rowBy[k]) delete P.edits[k]; }); keep(); doc(); return true;
          case 'tx-back': if (r) { var sc = isNew(key) ? r.scene : r.sec.id; if (isNew(key)) dropAdd(r); else { delete P.edits[key]; later(); } redraw(sc); } return true;
        }
        return false;
      },
      destroy: function () { if (gone) return; gone = true; if (saveT) keep(); ['keydown', 'input', 'paste', 'change', 'submit'].forEach(function (n, i) { el.removeEventListener(n, [onKey, onInput, onPaste, onChange, onSubmit][i]); }); }
    };
  }

  /* ================================================================== LANGUAGES */
  function langs(env, el) {
    var code = lastLang, filter = 'all', long = null, job = null, timer = 0, busy = 0, gone = false;
    function D() { return env.data(); }
    function list() { return D().langs || []; }
    function L() { return list().filter(function (g) { return g.code === code; })[0] || null; }
    if (!L()) code = (list()[0] || {}).code || '';
    function state(g, u) { var v = g.lines[u.key]; return !v || !v[0] ? 'miss' : v[1] !== NVL.fp(u.text) ? 'old' : 'ok'; }
    function tally(g) { var n = { all: 0, miss: 0, old: 0, ok: 0 }; NVL.units(D()).forEach(function (u) { n.all++; n[state(g, u)]++; }); return n; }
    function label(u) {
      var r = rowBy[u.key]; return r ? r.name + (r.pose ? ', ' + r.pose : '') : '';
    }
    var rowBy = {};
    function fitText(hits) {
      var m = hits.filter(function (h) { return h.size === 'm'; }), use = m.length ? m : hits, rows = Math.max.apply(null, use.map(function (h) { return h.rows; })), names = [];
      use.forEach(function (h) { if (names.indexOf(h.label) < 0) names.push(h.label); });
      return (m.length ? 'Too long by ' : 'With the largest letters: too long by ') + UI.plural(rows, 'row') + ' on ' + (names.length === NVL.SHAPES.length ? 'every shape' : names.join(', '));
    }
    function hitKey(u) { return u.key.indexOf('/c/') > 0 ? u.key.split('/c/')[0] + '/c' : u.key; }
    function head() {
      var g = L(), S = env.info(), max = S.limits.langs || 1, have = list(), t = g && tally(g);
      var bad = long ? Object.keys(long).length : 0;
      return '<header class="tx-head"><div><h2>In another language</h2><p>Readers choose the language on the title screen, and the downloaded game has it too. A line without a translation shows the original, so you can switch a language on before it is finished.</p></div></header>' +
        '<div class="tl-pick"><button type="button" class="ui-btn sm' + (code ? '' : ' primary') + '" data-a="tl-lang" data-c="" aria-pressed="' + !code + '">Original</button>' + have.map(function (x) { return '<button type="button" class="ui-btn sm' + (x.code === code ? ' primary' : '') + '" data-a="tl-lang" data-c="' + esc(x.code) + '" aria-pressed="' + (x.code === code) + '" lang="' + esc(x.code) + '">' + esc(x.name) + '</button>'; }).join('') +
        (have.length < max ? '<label class="tl-add"><span class="ui-sr">Add a language</span><select data-tl-add><option value="">' + (have.length ? 'Add another language' : 'Add a language') + '</option>' + TONGUES.filter(function (x) { return !have.some(function (h) { return h.code === x[0]; }); }).map(function (x) { return '<option value="' + x[0] + '">' + x[1] + '</option>'; }).join('') + '<option value="?">Another one</option></select></label>'
          : S.limits.plan === 'pro' ? '' : '<a href="#pro" data-go="pro">More than one translation comes with Pro</a>') + '</div>' +
        (g ? '<div class="tl-set"><label class="ui-field"><span>The title in this language</span><input type="text" maxlength="80" data-tl-title lang="' + esc(g.code) + '" value="' + esc(g.title || '') + '" placeholder="' + esc(S.story.title) + '"></label>' +
          '<label class="ui-check"><input type="checkbox" data-tl-on' + (g.on ? ' checked' : '') + '> Readers can choose it (from the next time you publish)</label></div>' +
          '<p class="rr-line" role="status"><b>' + t.ok + ' of ' + t.all + '</b> lines translated' + (t.old ? ', <b class="bad">' + t.old + '</b> whose original changed since' : '') + (t.miss ? ', ' + t.miss + ' missing' : '') + '.</p><div class="rr-bar big"><i style="width:' + (t.all ? Math.round(t.ok * 100 / t.all) : 0) + '%"></i></div>' : '') +
        '<div class="tl-tools">' + (g ? '<div class="ui-seg" role="group" aria-label="Show">' + [['all', 'All'], ['miss', 'Missing ' + t.miss], ['old', 'Outdated ' + t.old]].concat(long ? [['long', 'Too long ' + bad]] : []).map(function (f) { return '<button type="button" data-a="tl-filter" data-f="' + f[0] + '" class="' + (filter === f[0] ? 'on' : '') + '" aria-pressed="' + (filter === f[0]) + '">' + f[1] + '</button>'; }).join('') + '</div>' : '') +
        '<button type="button" class="ui-btn' + (long ? '' : ' primary') + '" data-a="tl-test">' + UI.icon('search') + 'Test if it fits</button>' +
        (g ? '<button type="button" class="ui-btn" data-a="tl-send">' + UI.icon('download') + 'Send it to a translator</button><label class="ui-btn" style="cursor:pointer">' + UI.icon('upload') + 'Bring the file back<input type="file" class="tx-file" accept=".txt,.docx,text/plain" data-bring></label><button type="button" class="ui-btn ghost" data-a="claude">' + UI.icon('wand') + 'Have your Claude translate it</button><button type="button" class="ui-btn ghost" data-a="tl-del">' + UI.icon('trash') + 'Remove this language</button>' : '') + '</div>' +
        '<div data-fit>' + fitHtml() + '</div>';
    }
    function fitHtml() {
      if (busy) return '<p class="rr-line" role="status">Trying every line in the real text box, in five shapes and two letter sizes. <b>' + Math.round(busy * 100) + '%</b></p>';
      if (!long) return '';
      var k = Object.keys(long), n = k.filter(function (x) { return long[x].some(function (h) { return h.size === 'm'; }); }).length;
      return '<p class="rr-line" role="status">' + (k.length ? (n ? '<b class="bad">' + UI.plural(n, 'place') + '</b> with more text than the box can show at once. ' : 'Everything fits at the normal letter size. ') + (k.length - n ? UI.plural(k.length - n, 'place') + ' only with the largest letters. ' : '') + 'Readers can still scroll inside the box, but shorter reads better.' : 'Everything fits, in every stage shape and with the largest letters.') + '</p>';
    }
    function draw() {
      rowBy = {}; var secs = NVL.rows(D()); secs.forEach(function (s) { s.rows.forEach(function (r) { if (r.key) rowBy[r.key] = r; }); });
      el.innerHTML = '<div data-tl-head>' + head() + '</div><div class="tx-doc tl-doc" data-tl-doc></div>';
      rows();
    }
    function rows() {
      var g = L(), by = {}, html = '', shown = 0;
      NVL.units(D()).forEach(function (u) { by[u.key] = u; });
      NVL.rows(D()).forEach(function (s) {
        var h = '', toldChoice = false;
        s.rows.forEach(function (r) {
          var u = r.key && by[r.key]; if (!u) return;
          var st = g ? state(g, u) : 'ok', hk = hitKey(u), hits = long && long[hk], choice = r.key.indexOf('/c/') > 0;
          if (g ? (filter === 'miss' && st !== 'miss') || (filter === 'old' && st !== 'old') || (filter === 'long' && !hits) : !hits) return;
          if (g && filter === 'all' && !u) return;
          shown++;
          h += '<div class="tl-row s-' + st + '" data-key="' + esc(r.key) + '"><span class="tx-who">' + esc(label(u)) + '</span><div class="tl-o">' + esc(u.text) + '</div>' + (g ? box('lang="' + esc(g.code) + '" dir="auto" data-key="' + esc(r.key) + '" aria-label="' + esc(g.name + ': ' + label(u)) + '" data-ph="Write it in ' + esc(g.name) + '"', (g.lines[r.key] || [''])[0]) : '') +
            (st === 'old' ? '<p class="tx-w">The original was changed after this was translated. <button type="button" class="ui-btn sm" data-a="tl-fine" data-key="' + esc(r.key) + '">It still fits</button></p>' : '') +
            (hits && !(choice && toldChoice) ? '<p class="tx-w">' + esc((choice ? 'These choices together: ' : '') + fitText(hits)) + ' <button type="button" class="ui-btn sm" data-a="tl-see" data-key="' + esc(r.key) + '">See it</button></p>' : '') + '</div>';
          if (choice && hits) toldChoice = true;
        });
        if (h) html += '<section class="tx-sec"><h3>' + esc(s.name) + '</h3>' + h + '</section>';
      });
      el.querySelector('[data-tl-doc]').innerHTML = html || (g ? '<p class="rr-none">' + (filter === 'miss' ? 'Nothing is missing.' : filter === 'old' ? 'Nothing is outdated.' : filter === 'long' ? 'Everything fits.' : 'No lines yet.') + '</p>' : long ? '' : '<p class="rr-none">Test your original too: it shows which lines are longer than the text box on a phone, a tablet or a computer.</p>');
      void shown;
    }
    function refreshHead() { var h = el.querySelector('[data-tl-head]'); if (h) h.innerHTML = head(); }
    function store(t) {
      var g = L(), key = t.getAttribute('data-key'), text = words(t), u = NVL.units(D()).filter(function (x) { return x.key === key; })[0]; if (!g || !u) return;
      if (text.trim()) g.lines[key] = [text, NVL.fp(u.text)]; else delete g.lines[key];
      var row = t.closest('.tl-row'); row.classList.remove('s-miss', 's-old', 's-ok'); row.classList.add('s-' + state(g, u));
      clearTimeout(timer); timer = setTimeout(flush, 500);
    }
    function flush() { clearTimeout(timer); if (!timer) return; timer = 0; env.touch(); if (!gone) refreshHead(); }
    function test() {
      var g = L(), doc = g ? NV.localize(D(), g.code) : D(), todo = [], vars = ED.sampleVars(D());
      Object.keys(vars).forEach(function (k) { if (vars[k] === '') vars[k] = 'Alexandra'; });   // a name of ordinary length where the reader types one
      (doc.scenes || []).forEach(function (s) {
        (s.steps || []).forEach(function (x) { if (x.t === 'say' && x.k) todo.push({ key: s.id + '/' + x.k, kind: 'say', name: x.who, text: x.text }); });
        if ((s.choices || []).length) todo.push({ key: s.id + '/c', kind: 'choices', list: s.choices.map(function (c) { return c.text; }) });
      });
      if (job) job.stop();
      busy = 0.01; el.querySelector('[data-fit]').innerHTML = fitHtml();
      job = NVL.measure(D().settings, todo, vars, function (p) { busy = Math.min(p, 0.99); var f = el.querySelector('[data-fit]'); if (f) f.innerHTML = fitHtml(); });
      return job.then(function (r) { job = null; busy = 0; if (gone || !r) return; long = r; if (Object.keys(r).length && L()) filter = 'long'; refreshHead(); rows(); }, function (e) { job = null; busy = 0; console.error(e); UI.toast('The test did not work here: ' + e.message, 'error'); refreshHead(); });
    }
    function see(key) {
      var g = L(), sid = key.split('/')[0], choice = key.indexOf('/c/') > 0, hits = long[choice ? sid + '/c' : key], h = hits.filter(function (x) { return x.size === 'm'; })[0] || hits[0];
      var doc = Object.assign({}, g ? NV.localize(D(), g.code) : D()), sc = doc.scenes.filter(function (s) { return s.id === sid; })[0], i = sc.steps.map(function (x) { return x.k; }).indexOf(key.split('/')[1]);
      doc.settings = Object.assign({}, doc.settings, { orientation: h.shape === 'auto' ? 'landscape' : h.shape });
      var m = UI.modal('<h2>' + esc(h.label) + (h.size === 'xl' ? ', largest letters' : '') + '</h2><div class="tl-see" data-see></div>'), host = m.el.querySelector('[data-see]');
      host.style.maxWidth = NV.FORMATS[doc.settings.orientation].p ? '340px' : '620px';
      ED.preview(host, doc, sc, choice ? 9999 : i);
      var root = host.querySelector('.nvp'); root.classList.add('nvp-size-' + h.size, 'nvp-still');
      if (choice) root.querySelector('.nvp-stage').insertAdjacentHTML('beforeend', '<div class="nvp-choices">' + sc.choices.map(function (c, n) { return '<button type="button" tabindex="-1"><b>' + (n + 1) + '</b><span>' + esc(NV.plain(c.text, {})) + '</span></button>'; }).join('') + '</div>');
    }
    function add(c) {
      if (c === '?') {
        var m = UI.modal('<h2>Another language</h2><form class="ui-stack" data-f><label class="ui-field"><span>Its name, as its readers write it</span><input type="text" name="name" maxlength="40" required></label><label class="ui-field"><span>Its code <em>(like ca for Catalan)</em></span><input type="text" name="code" maxlength="12" required pattern="[a-z]{2,3}(-[A-Za-z0-9]{2,8})?"></label><button class="ui-btn primary" type="submit">Add it</button></form>');
        m.el.querySelector('form').onsubmit = function (e) { e.preventDefault(); var n = this.elements.name.value.trim(), k = this.elements.code.value.trim(); if (!n || list().some(function (g) { return g.code === k; })) { UI.toast('You already have that code.', 'error'); return; } m.close(); put(k, n); };
        return;
      }
      put(c, TONGUES.filter(function (x) { return x[0] === c; })[0][1]);
    }
    function put(c, name) { env.put(function (d) { (d.langs = d.langs || []).push({ code: c, name: name, title: '', on: false, lines: {} }); }); code = lastLang = c; filter = 'all'; long = null; draw(); }
    function bring(file) {
      var g = L(); if (!g) return;
      NVL.read(file).then(function (lines) {
        var got = NVL.parse(lines), by = {}, n = 0, old = 0; NVL.units(D()).forEach(function (u) { by[u.key] = u; });
        if (!got.some(function (x) { return by[x.key]; })) throw new Error('No lines of this novel in that file. Bring back the file that "Send it to a translator" saved.');
        var put_ = got.filter(function (x) { var u = by[x.key], v = u && g.lines[x.key]; return u && x.text && (!v || NVL.norm(v[0]) !== x.text); }), over = put_.filter(function (x) { return g.lines[x.key]; }).length;
        if (!put_.length) { UI.toast(file.name + ' has nothing new.'); return; }
        return UI.confirm({ title: 'Put in ' + UI.plural(put_.length, 'line') + '?', text: file.name + ' for ' + g.name + '.' + (over ? ' ' + UI.plural(over, 'line') + ' you already had will be replaced.' : '') + ' The undo button at the top takes it back.', ok: 'Put them in' }).then(function (y) {
          if (!y) return;
          env.put(function (d) { var G = d.langs.filter(function (x) { return x.code === g.code; })[0]; put_.forEach(function (x) { var u = by[x.key], same = NVL.fp(NVL.norm(u.text)) === x.hash; if (!same) old++; G.lines[x.key] = [x.text, same ? NVL.fp(u.text) : 'old']; n++; }); });
          long = null; filter = old ? 'old' : 'all'; draw(); UI.toast(UI.plural(n, 'line') + ' in ' + g.name + (old ? '. ' + old + ' belong to an older original' : ''), 'ok');
        });
      }).catch(function (e) { UI.toast(e.message, 'error'); });
    }
    function onInput(e) { if (e.target.matches('.tx-t')) store(e.target); else if (e.target.matches('[data-tl-title]')) { L().title = e.target.value; clearTimeout(timer); timer = setTimeout(function () { timer = 0; env.touch(); }, 500); } }
    function onChange(e) {
      e.stopPropagation(); var t = e.target;
      if (t.matches('[data-tl-add]') && t.value) add(t.value);
      else if (t.matches('[data-tl-on]')) env.put(function () { L().on = t.checked; });
      else if (t.matches('[data-bring]') && t.files[0]) { var f = t.files[0]; t.value = ''; bring(f); }
    }
    function onKey(e) {
      if (!e.target.matches || !e.target.matches('.tx-t') || e.isComposing) return;
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); var all = Array.prototype.slice.call(el.querySelectorAll('.tx-t')), n = all[all.indexOf(e.target) + 1]; if (n) caret(n, words(n).length); }
    }
    el.addEventListener('input', onInput); el.addEventListener('change', onChange); el.addEventListener('keydown', onKey);
    draw();
    return {
      click: function (act, a) {
        if (timer) flush();
        switch (act) {
          case 'tl-lang': code = lastLang = a.getAttribute('data-c'); filter = 'all'; long = null; draw(); return true;
          case 'tl-filter': filter = a.getAttribute('data-f'); refreshHead(); rows(); return true;
          case 'tl-test': test(); return true;
          case 'tl-see': see(a.getAttribute('data-key')); return true;
          case 'tl-fine': { var k = a.getAttribute('data-key'), u = NVL.units(D()).filter(function (x) { return x.key === k; })[0]; env.put(function () { L().lines[k][1] = NVL.fp(u.text); }); refreshHead(); rows(); return true; }
          case 'tl-send': { var g = L(); save(NVL.toDocx(NVL.proofLines(D(), env.info().story.title, g)), NVT.slugify(env.info().story.title) + '-' + g.code + '.docx'); UI.toast('Saved as a Word file. Look in your downloads.', 'ok'); return true; }
          case 'tl-del': UI.confirm({ title: 'Remove ' + L().name + '?', text: 'Its translations go away. The undo button at the top brings them back until you leave this page.', ok: 'Remove', danger: true }).then(function (y) { if (y) { env.put(function (d) { d.langs = d.langs.filter(function (g) { return g.code !== code; }); if (!d.langs.length) delete d.langs; }); code = lastLang = (list()[0] || {}).code || ''; long = null; draw(); } }); return true;
        }
        return false;
      },
      destroy: function () { flush(); gone = true; if (job) job.stop(); el.removeEventListener('input', onInput); el.removeEventListener('change', onChange); el.removeEventListener('keydown', onKey); }
    };
  }
})();
