/* nv-lines.js: every line of a novel as a list, with an identity each (window.NVL). No server calls, no page of its own.

     NVL.rows(data)            the whole novel in reading order: [{scene, rows: [row]}], then names, episodes and credits.
                               row = {key, kind, text, who, pose, name (what it is), x (the step, choice ...), f (its field)}
                               or {stage: 'Background: Cafe', k} for everything that isn't text
     NVL.units(data), NVL.fp   the texts readers see + a short fingerprint. The server has the same two in
                               server_code/NovellaScript.py (units, fingerprint): change them together
     NVL.keys(data)            gives steps without a key one (old novels)
     NVL.diff(a, b)            words that went and came, as safe HTML
     NVL.markup(a, b)          placeholders and {if} blocks an edit lost
     NVL.apply(data, changes)  puts proof changes into the document: [{type: text|who|add|del, ...}]
     NVL.proofLines / toTxt / toDocx / read / parse    the proof as a file (text or Word) and back */
(function () {
  'use strict';
  var NVL = window.NVL = {}, esc = UI.esc;

  NVL.fp = function (text) {
    var h = 0x811C9DC5; text = String(text || '');
    for (var i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
    return ('0000000' + h.toString(16)).slice(-8);
  };
  /* the same words, whatever a word processor did to the blanks */
  NVL.norm = function (t) { return String(t == null ? '' : t).replace(/\u00a0/g, ' ').replace(/\r\n?/g, '\n').replace(/[ \t]*\n[ \t]*/g, '\n').trim(); };

  NVL.keys = function (data) {
    var added = 0;
    (data.scenes || []).forEach(function (s) {
      var have = {};
      (s.steps || []).forEach(function (x) { if (!x.k || have[x.k]) { x.k = NVT.uid('k'); added++; } have[x.k] = 1; });
    });
    return added;
  };
  NVL.order = function (data) {
    return (data.scenes || []).slice().sort(function (a, b) { return (a.id === data.start ? -1 : 0) - (b.id === data.start ? -1 : 0) || a.y - b.y || a.x - b.x; });
  };

  function said(c) { return c ? NV.plain(c.name, { player: 'You' }) : 'Narration'; }
  NVL.speaker = function (data, who) { return said((data.chars || []).filter(function (c) { return c.id === who; })[0]); };
  function stage(x, data, names) {
    var sc = function (id) { return names[id] || '?'; }, on = x.if ? ' (only if ' + x.if + ')' : '';
    var pic = function (k) { var a = NVT.ART.filter(function (p) { return p.key === k; })[0]; return a ? a.name : k ? 'your picture' : 'none'; };
    switch (x.t) {
      case 'bg': return 'Background: ' + pic(x.img) + on;
      case 'show': return NVL.speaker(data, x.char) + ' appears' + (x.pose ? ', ' + x.pose : '') + on;
      case 'hide': return NVL.speaker(data, x.char) + ' leaves' + on;
      case 'cg': return (x.img ? 'Illustration: ' + pic(x.img) : 'Illustration ends') + on;
      case 'music': return (x.track ? 'Music: ' + ((NV.TRACKS[x.track] || {}).name || 'your track') : 'Music stops') + on;
      case 'sfx': return 'Sound: ' + (NV.SFX[x.name] || 'your sound') + on;
      case 'fx': return 'Effect: ' + x.name + on;
      case 'wait': return 'Pause: ' + x.secs + ' s' + on;
      case 'set': return 'Remember: ' + x.var + ' ' + (x.op === 'toggle' ? 'flips' : (x.op || '=') + ' ' + x.val) + on;
      case 'jump': return 'Jump to ' + sc(x.to) + on;
      case 'note': return 'Your note: ' + (x.text || '');
    }
    return '';
  }
  NVL.rows = function (data) {
    var names = {}, out = [];
    (data.scenes || []).forEach(function (s) { names[s.id] = s.name; });
    NVL.order(data).forEach(function (s) {
      var rows = [], id = s.id + '/';
      function add(key, kind, x, f, name, more) { rows.push(Object.assign({ key: key, kind: kind, x: x, f: f, text: String(x[f] || ''), name: name }, more || {})); }
      (s.steps || []).forEach(function (x) {
        var k = id + x.k, cond = x.if ? { cond: x.if } : null;
        if (x.t === 'say') add(k, 'say', x, 'text', NVL.speaker(data, x.who), Object.assign({ who: x.who || null, pose: x.pose || '', k: x.k }, cond));
        else if (x.t === 'card') { add(k + '/t', 'title', x, 'title', 'Chapter card', cond); if (x.sub) add(k + '/s', 'title', x, 'sub', 'Under it', cond); }
        else if (x.t === 'input') add(k + '/p', 'ask', x, 'prompt', 'Question', cond);
        else if (x.t === 'game') {
          if (x.title) add(k + '/t', 'title', x, 'title', 'Mini-game', cond);
          if (x.prompt) add(k + '/p', 'ask', x, 'prompt', 'How to play', cond);
          if (!x.title && !x.prompt) rows.push({ stage: 'Mini-game: ' + (NV.GAMES[x.game] || ['?'])[0], k: x.k });
        } else rows.push({ stage: stage(x, data, names), k: x.k });
      });
      (s.choices || []).forEach(function (c, i) {
        add(id + 'c/' + c.id, 'choice', c, 'text', 'Choice ' + (i + 1), { to: names[c.to] || '', cond: c.if || '' });
        if (c.mode === 'lock' && c.hint) add(id + 'c/' + c.id + '/h', 'hint', c, 'hint', 'Locked hint');
      });
      if (s.ending) { add(id + 'e/t', 'title', s.ending, 'title', 'Ending'); add(id + 'e/x', 'end', s.ending, 'text', 'Last words'); }
      out.push({ id: s.id, scene: s, name: s.name, rows: rows });
    });
    var rest = [];
    (data.chars || []).forEach(function (c) { rest.push({ key: 'char/' + c.id, kind: 'name', x: c, f: 'name', text: c.name || '', name: 'Name' }); });
    if (rest.length) out.push({ id: 'char', name: 'Names on the text box', rows: rest });
    if ((data.episodes || []).length) out.push({ id: 'ep', name: 'Episode titles', rows: data.episodes.map(function (e) { return { key: 'ep/' + e.scene, kind: 'title', x: e, f: 'title', text: e.title || '', name: 'Episode' }; }) });
    var S = data.settings || {};
    if (S.credits) out.push({ id: 'credits', name: 'Credits', rows: [{ key: 'credits', kind: 'end', x: S, f: 'credits', text: S.credits, name: 'Your credits' }] });
    return out;
  };
  /* what a reader sees, one text per key (blank ones left out). Hints count even when the choice is hidden: same as the server */
  NVL.units = function (data) {
    var out = [];
    function add(key, where, text) { if (String(text || '').trim()) out.push({ key: key, where: where, text: String(text) }); }
    (data.scenes || []).forEach(function (s) {
      (s.steps || []).forEach(function (x) {
        if (!x.k) return;
        var k = s.id + '/' + x.k;
        if (x.t === 'say') add(k, s.id, x.text);
        else if (x.t === 'card') { add(k + '/t', s.id, x.title); add(k + '/s', s.id, x.sub); }
        else if (x.t === 'input') add(k + '/p', s.id, x.prompt);
        else if (x.t === 'game') { add(k + '/t', s.id, x.title); add(k + '/p', s.id, x.prompt); }
      });
      (s.choices || []).forEach(function (c) { add(s.id + '/c/' + c.id, s.id, c.text); add(s.id + '/c/' + c.id + '/h', s.id, c.hint); });
      if (s.ending) { add(s.id + '/e/t', s.id, s.ending.title); add(s.id + '/e/x', s.id, s.ending.text); }
    });
    (data.chars || []).forEach(function (c) { add('char/' + c.id, 'char', c.name); });
    (data.episodes || []).forEach(function (e) { add('ep/' + e.scene, 'ep', e.title); });
    add('credits', 'credits', (data.settings || {}).credits);
    return out;
  };

  /* ---------------------------------------------------------------- comparing */
  NVL.diff = function (a, b) {
    var x = String(a || '').split(/(\s+)/), y = String(b || '').split(/(\s+)/), i, j;
    if (x.length * y.length > 250000) return '<del>' + esc(a) + '</del> <ins>' + esc(b) + '</ins>';
    var L = []; for (i = x.length; i >= 0; i--) { L[i] = []; for (j = y.length; j >= 0; j--) L[i][j] = i === x.length || j === y.length ? 0 : x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]); }
    var out = [], tag = '', buf = '';
    function put(t, w) { if (t !== tag) { flush(); tag = t; } buf += w; }
    function flush() { if (buf) out.push(tag ? '<' + tag + '>' + esc(buf) + '</' + tag + '>' : esc(buf)); buf = ''; }
    i = j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) { put('', x[i]); i++; j++; }
      else if (i < x.length && (j >= y.length || L[i + 1][j] >= L[i][j + 1])) put('del', x[i++]);
      else put('ins', y[j++]);
    }
    flush();
    return out.join('');
  };
  function tokens(t) { return String(t || '').match(/\[[A-Za-z_][A-Za-z0-9_]*\]|\{[^{}]*\}/g) || []; }
  NVL.markup = function (was, now) {
    var a = tokens(was), b = tokens(now), gone = a.filter(function (t) { var i = b.indexOf(t); if (i >= 0) { b.splice(i, 1); return false; } return true; }), out = [];
    if (gone.length) out.push('It no longer has ' + gone.join(' ') + '.');
    if ((String(now).match(/\{if\b/g) || []).length !== (String(now).match(/\{\/if\}/g) || []).length) out.push('An {if ...} needs a {/if} after it.');
    return out;
  };

  /* ---------------------------------------------------------------- putting changes in */
  NVL.find = function (data, key) {
    var hit = null;
    NVL.rows(data).some(function (s) { return s.rows.some(function (r) { if (r.key === key) { hit = r; hit.scene = s.scene; return true; } return false; }); });
    return hit;
  };
  NVL.apply = function (data, changes) {
    var by = {}, made = {}, n = 0;
    NVL.rows(data).forEach(function (s) { s.rows.forEach(function (r) { if (r.key) { r.scene = s.scene; by[r.key] = r; } }); });
    changes.forEach(function (c) {
      var r = by[c.key];
      if (c.type === 'text' && r) { r.x[r.f] = c.to; n++; }
      if (c.type === 'who' && r && r.kind === 'say') { r.x.who = c.who || null; r.x.pose = c.pose || ''; n++; }
    });
    changes.forEach(function (c) {   // new lines, in the order they were written
      if (c.type !== 'add') return;
      var s = (data.scenes || []).filter(function (x) { return x.id === c.scene; })[0]; if (!s) return;
      var after = made[c.after] || (c.after || '').split('/')[1], at = s.steps.length;
      if (c.after === '') at = 0;
      else s.steps.some(function (x, i) { if (x.k === after) { at = i + 1; return true; } return false; });
      var k = NVT.uid('k'); made[c.id] = k;
      s.steps.splice(at, 0, { t: 'say', k: k, who: c.who || null, pose: c.pose || '', text: c.text }); n++;
    });
    changes.forEach(function (c) {
      if (c.type !== 'del' || !by[c.key] || by[c.key].kind !== 'say') return;
      var s = by[c.key].scene, i = s.steps.indexOf(by[c.key].x);
      if (i >= 0) { s.steps.splice(i, 1); n++; }
    });
    return n;
  };

  /* ---------------------------------------------------------------- the proof as a file. One line of the file = one line of the
     novel: [code#fingerprint Speaker] words. A line break inside a line is written as a return sign, so Word and mail can't
     tell it from the end of the line. */
  var CODE = /^\s*\[([A-Za-z0-9_\-]+(?:\/[A-Za-z0-9_\-]+)*)#([0-9a-f]{8})(?:\s([^\]]*))?\]\s?(.*)$/, NEW = /^\s*\[\+\s*([^\]]*)\]\s?(.*)$/;
  function flat(t) { return String(t || '').replace(/[ \t]*\r?\n[ \t]*/g, ' \u23ce '); }
  function unflat(t) { return NVL.norm(String(t).replace(/\s*\u23ce\s*/g, '\n')); }
  function tag(r) { return (r.name + (r.pose ? ', ' + r.pose : '')).replace(/[\[\]\r\n]/g, ''); }
  NVL.proofLines = function (data, title, lang) {
    var L = lang && lang.lines || null, out = [{ h: 1, text: title + (lang ? ': ' + lang.name : '') }];
    (lang ? ['Write the ' + lang.name + ' text after each bracket. The original stands above it, after the > sign.', 'Leave the brackets as they are: they tell ImgNovella which line it is. Words like [player] and {if ...} belong to the game, please keep them too.']
      : ['Correct the words freely. Leave the brackets at the start of each line as they are: they tell ImgNovella which line it is.', 'Words like [player] and {if ...} inside a line belong to the game, please keep them. A return sign \u23ce is a new row inside the same text box.',
        'New line? Start it with a plus and the speaker, for example: [+ Narration] It was raining again.']).forEach(function (t) { out.push({ help: 1, text: t }); });
    var said = {}; if (lang) NVL.units(data).forEach(function (u) { said[u.key] = 1; });
    NVL.rows(data).forEach(function (s) {
      var rows = s.rows.filter(function (r) { return r.key && (!lang || said[r.key]); });
      if (!rows.length) return;
      out.push({ h: 2, text: s.name });
      rows.forEach(function (r) {
        if (lang) out.push({ was: 1, text: '> ' + flat(r.text) });
        out.push({ code: '[' + r.key + '#' + NVL.fp(NVL.norm(r.text)) + ' ' + tag(r) + ']', text: flat(lang ? (L[r.key] || [''])[0] : r.text) });
      });
    });
    return out;
  };
  NVL.toTxt = function (lines) {
    return new Blob(['\ufeff' + lines.map(function (l) { return l.h ? (l.h === 2 ? '\r\n## ' : '# ') + l.text : l.code ? l.code + ' ' + l.text : l.text; }).join('\r\n') + '\r\n'], { type: 'text/plain;charset=utf-8' });
  };
  NVL.toDocx = function (lines) {
    function x(t) { return String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
    function run(t, pr) { return '<w:r><w:rPr>' + (pr || '') + '</w:rPr><w:t xml:space="preserve">' + x(t) + '</w:t></w:r>'; }
    var ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', small = '<w:color w:val="7A7A7A"/><w:sz w:val="14"/>';
    var body = lines.map(function (l) {
      if (l.h) return '<w:p><w:pPr><w:keepNext/><w:spacing w:before="' + (l.h === 1 ? 0 : 360) + '" w:after="120"/></w:pPr>' + run(l.h === 1 ? '# ' : '## ', small) + run(l.text, '<w:b/><w:sz w:val="' + (l.h === 1 ? 36 : 26) + '"/>') + '</w:p>';
      if (l.help) return '<w:p><w:pPr><w:spacing w:after="80"/></w:pPr>' + run(l.text, '<w:i/><w:sz w:val="20"/>') + '</w:p>';
      if (l.was) return '<w:p><w:pPr><w:keepNext/><w:spacing w:before="120" w:after="0"/></w:pPr>' + run(l.text, '<w:color w:val="5A5A5A"/><w:sz w:val="20"/>') + '</w:p>';
      return '<w:p><w:pPr><w:spacing w:after="120"/></w:pPr>' + run(l.code + ' ', small + '<w:lang w:val="zxx"/>') + run(l.text, '<w:sz w:val="22"/>') + '</w:p>';
    }).join('');
    return new Blob([NVT.zip([
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
      { name: 'word/document.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ' + ns + '><w:body>' + body + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>' }
    ])], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  };
  /* a .txt or .docx back to its lines */
  NVL.read = function (file) {
    if (file.size > 12e6) return Promise.reject(new Error('That file is too big for a proof (12 MB at most).'));
    return file.arrayBuffer().then(function (buf) {
      var b = new Uint8Array(buf);
      if (b[0] === 0x50 && b[1] === 0x4b) return docx(b);
      if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b).split(/\r?\n/);
      var t = new TextDecoder('utf-8').decode(b);
      if (t.indexOf('\ufffd') >= 0) t = new TextDecoder('windows-1252').decode(b);
      return t.replace(/^\ufeff/, '').split(/\r?\n/);
    });
  };
  function docx(b) {
    var v = new DataView(b.buffer, b.byteOffset, b.byteLength), end = -1, i;
    for (i = b.length - 22; i >= 0 && i > b.length - 66000; i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
    var bad = new Error('That Word file could not be read. Save it as .txt and try again.');
    if (end < 0) return Promise.reject(bad);
    var at = v.getUint32(end + 16, true), count = v.getUint16(end + 10, true), dec = new TextDecoder();
    for (i = 0; i < count && at + 46 <= b.length; i++) {
      var size = v.getUint32(at + 20, true), nl = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true), how = v.getUint16(at + 10, true);
      if (dec.decode(b.subarray(at + 46, at + 46 + nl)) === 'word/document.xml') {
        var from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true), part = b.slice(from, from + size);
        var text = how === 0 ? Promise.resolve(dec.decode(part)) : !window.DecompressionStream ? Promise.reject(bad) :
          new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
        return text.then(function (xml) {
          var doc = new DOMParser().parseFromString(xml, 'application/xml'), W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', out = [];
          if (doc.getElementsByTagName('parsererror').length) throw bad;
          Array.prototype.forEach.call(doc.getElementsByTagNameNS(W, 'p'), function (p) {
            var s = '';   // words struck out with "track changes" are delText, so they stay out by themselves
            Array.prototype.forEach.call(p.getElementsByTagNameNS(W, '*'), function (n) {
              if (n.localName === 't') s += n.textContent; else if (n.localName === 'br' || n.localName === 'cr') s += ' \u23ce '; else if (n.localName === 'noBreakHyphen') s += '-'; else if (n.localName === 'tab' && n.parentNode.localName === 'r') s += ' ';
            });
            out.push(s);
          });
          return out;
        });
      }
      at += 46 + nl + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    }
    return Promise.reject(bad);
  }
  /* [{key, hash, tag, text}] and new lines {isNew, tag, text, after}. Text without a bracket goes on with the line above it. */
  NVL.parse = function (lines) {
    var out = [], cur = null, blank = false;
    lines.forEach(function (l) {
      var m = CODE.exec(l), n = !m && NEW.exec(l);
      if (m) { cur = { key: m[1], hash: m[2], tag: (m[3] || '').trim(), text: m[4] }; out.push(cur); }
      else if (n) { cur = { isNew: true, tag: n[1].trim(), text: n[2], after: out.length ? out[out.length - 1] : null }; out.push(cur); }
      else if (/^\s*(#{1,2} |> )/.test(l)) cur = null;
      else if (!l.trim()) blank = true;
      else if (cur && !blank) cur.text += ' ' + l.trim();
      if (l.trim()) blank = false;
    });
    out.forEach(function (o) { o.text = unflat(o.text); });
    return out;
  };

  /* The landing page's proof: five lines to correct, the list of changes, and the player's own box that shows the result */
  NVL.demo = function (host) {
    var L = [['Mira', 'You came back. I didnt think you would.', '#ff4f8b'], ['', 'The lanterns goes out, one by one.', ''], ['Mira', 'If you {if trust >= 2}still trust me{else}can forgive me{/if}, come with me.', '#ff4f8b'], ['Choice', 'Take her hand', ''], ['Choice', 'Stay were you are', '']];
    var game = L.map(function (l) { return l[1]; }), last = 0;
    NV.injectCss();
    host.innerHTML = '<div class="px-proof"><div class="px-doc">' + L.map(function (l, i) { return '<div class="px-line"><span>' + (l[0] || 'Narration') + '</span><div contenteditable="true" role="textbox" spellcheck="false" aria-label="' + (l[0] || 'Narration') + ', line ' + (i + 1) + '" data-i="' + i + '">' + esc(l[1]) + '</div></div>'; }).join('') + '</div>' +
      '<div class="px-side"><div class="px-game" aria-hidden="true"><div class="nvp nvp-tb-sakura nvp-font-rounded nvp-landscape nvp-still" style="--u:1px;--acc:#ff4f8b;--acc-ink:#221a2e"><div class="nvp-stage"><div class="nvp-bg"><img alt="" style="opacity:1" src="_/theme/demo-bg-festival.svg"></div><div class="nvp-ch" style="left:70%"><img alt="" src="_/theme/demo-mira-happy.svg"></div><div class="nvp-box"><div class="nvp-name" style="--who:#ff4f8b;--who-ink:#221a2e"></div><div class="nvp-text"></div></div></div></div></div><div class="px-list" role="status"></div><button type="button" class="ui-btn primary">Put it into the game</button></div></div>';
    var list = host.querySelector('.px-list'), btn = host.querySelector('button'), f = host.querySelectorAll('[data-i]');
    function show() { var l = L[last], n = host.querySelector('.nvp-name'); n.hidden = !l[0]; n.textContent = l[0]; host.querySelector('.nvp-text').textContent = NV.plain(game[last], { trust: 3 }); }
    function changes() {
      var out = []; Array.prototype.forEach.call(f, function (e, i) { var t = NVL.norm(e.textContent); if (t !== game[i]) out.push({ i: i, t: t }); });
      list.innerHTML = out.length ? out.map(function (c) { return '<p><b>' + (L[c.i][0] || 'Narration') + '</b> ' + NVL.diff(game[c.i], c.t) + NVL.markup(game[c.i], c.t).map(function (w) { return '<small>' + esc(w) + '</small>'; }).join('') + '</p>'; }).join('') : '<p>No changes yet. There are three mistakes to find.</p>';
      btn.disabled = !out.length; return out;
    }
    host.addEventListener('input', changes);
    host.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.hasAttribute('data-i')) { e.preventDefault(); var n = f[+e.target.getAttribute('data-i') + 1]; if (n) n.focus(); } });
    host.addEventListener('paste', function (e) { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\s+/g, ' ')); });
    btn.onclick = function () { changes().forEach(function (c) { game[c.i] = c.t; last = c.i; }); show(); changes(); list.innerHTML = '<p>In the game. That is the whole idea.</p>'; };
    show(); changes();
  };

  /* ---------------------------------------------------------------- does it fit? The player's own text box, in every stage shape */
  /* the tightest stage each shape can give: "fits any screen" is a squarish phone and a squarish window */
  NVL.SHAPES = [['portrait', 'Phone', 400, 600, 1], ['tablet', 'Tablet', 400, 533, 1], ['landscape', 'Laptop', 600, 400, 0], ['wide', 'Widescreen', 711, 400, 0], ['auto', 'Any screen, upright', 400, 533, 1], ['auto', 'Any screen, sideways', 533, 400, 0]];
  /* list = [{key, kind: 'say', name, text} | {key, kind: 'choices', list: [text]}]. -> {key: [{shape, size, rows}]}, rows = how many rows too many */
  NVL.measure = function (settings, list, vars, onProgress) {
    NV.injectCss();
    var host = document.createElement('div'), S = settings || {}, out = {}, tests = [], stop = false;
    host.className = 'nvl-lab'; host.setAttribute('aria-hidden', 'true'); document.body.appendChild(host);
    NVL.SHAPES.forEach(function (sh) { ['m', 'xl'].forEach(function (z) { tests.push([sh, z]); }); });
    function step(t) {
      var sh = tests[t][0], z = tests[t][1];
      host.innerHTML = '<div class="nvp nvp-still nvp-tb-' + esc(S.textbox || 'sakura') + ' nvp-font-' + esc(S.font || 'rounded') + (sh[4] ? ' nvp-portrait' : ' nvp-landscape') + ' nvp-size-' + z + '" style="--u:1px;--acc:#ff4f8b;--acc-ink:#fff"><div class="nvp-stage" style="width:' + sh[2] + 'px;height:' + sh[3] + 'px">' +
        '<div class="nvp-box"><div class="nvp-name">Name</div><div class="nvp-text"></div></div><div class="nvp-choices"></div></div></div>';
      var box = host.querySelector('.nvp-box'), nm = host.querySelector('.nvp-name'), tx = host.querySelector('.nvp-text'), ch = host.querySelector('.nvp-choices');
      list.forEach(function (o) {
        var over = 0;
        if (o.kind === 'choices') {
          ch.innerHTML = o.list.map(function (c, i) { return '<button type="button"><b>' + (i + 1) + '</b><span></span></button>'; }).join('');
          Array.prototype.forEach.call(ch.querySelectorAll('span'), function (e, i) { e.textContent = NV.plain(o.list[i], vars); });
          over = ch.scrollHeight - ch.clientHeight;
        } else {
          box.classList.toggle('narration', !o.name); nm.style.display = o.name ? '' : 'none';
          if (/\{(big|small)/.test(o.text)) tx.innerHTML = NV.html(o.text, vars).replace(/class="nvp-c"/g, 'class="nvp-c on"'); else tx.textContent = NV.plain(o.text, vars);
          over = tx.scrollHeight - tx.clientHeight;
        }
        if (over > 3) (out[o.key] = out[o.key] || []).push({ shape: sh[0], label: sh[1], size: z, rows: Math.max(1, Math.round(over / (parseFloat(getComputedStyle(o.kind === 'choices' ? ch.firstChild : tx).lineHeight) || 24))) });
      });
    }
    var run = (document.fonts && document.fonts.ready || Promise.resolve()).then(function () {
      return tests.reduce(function (p, _, t) { return p.then(function () { return new Promise(function (ok) { setTimeout(function () { if (!stop) { step(t); if (onProgress) onProgress((t + 1) / tests.length); } ok(); }, 0); }); }); }, Promise.resolve());
    }).then(function () { host.remove(); return stop ? null : out; }, function (e) { host.remove(); throw e; });
    run.stop = function () { stop = true; };
    return run;
  };
})();
