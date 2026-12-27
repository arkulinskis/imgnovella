/* nv-release.js: the editor's Release tab, drawn for nv-editor.js.

     ED.releaseTab(env, body)     Credits: where each picture and sound came from. Episodes: which part readers have.
                                  Shop kit: cover sizes, screenshots, trailer and store text, all from the project itself.
     ED.unknownFiles(data, info)  the writer's own files used in the novel that have no origin yet (Publish and Package ask)
     ED.moodGrid(data)            Cast tab: every mood of the novel against every character, gaps marked
     ED.frame(data, scene, step, o)   one real picture of the player at any size: a canvas. The player's own markup and CSS are
                                  drawn as an SVG foreignObject, with pictures and web fonts packed inside
   Sizes were read on 26 December 2026 from itch.io/docs/creators/getting-started and partner.steamgames.com/doc/store. */
(function () {
  'use strict';
  var ED = window.ED, esc = UI.esc;
  var LICS = [['', 'Choose...'], ['own', 'I made it myself'], ['commission', 'Made for me (commission)'], ['cc0', 'Public domain, CC0'], ['ccby', 'Creative Commons BY'], ['ccbysa', 'Creative Commons BY-SA'], ['ccbynd', 'Creative Commons BY-ND'], ['ccbync', 'Creative Commons BY-NC (not for sale)'], ['paid', 'Bought, with a licence'], ['ai', 'Made with an AI tool'], ['other', 'Something else']];
  function gap(a) {   // what is still missing for one file, '' = fine
    if (!a || !a.lic) return 'Where is this from?';
    if (/^cc(by|bysa|bynd|bync)$/.test(a.lic) && !(a.by && a.src)) return 'This licence asks for the maker\'s name and a link.';
    if (/^(commission|paid|other)$/.test(a.lic) && !a.by) return 'Who made it?';
    return '';
  }
  function files(D, S) {
    var f = NV.filesOf(D), pics = f.pics.slice(); if (S.story.cover && pics.indexOf(S.story.cover) < 0) pics.push(S.story.cover);
    function known(list, k) { return (list || []).filter(function (x) { return x.key === k; })[0]; }
    return { pics: pics.filter(function (k) { return k.indexOf('demo:') !== 0; }).map(function (k) { return { key: k, pic: true, name: (known(S.images, k) || { name: 'A deleted picture' }).name }; }),
      sounds: f.sounds.filter(function (k) { return NVT.isFile(k); }).map(function (k) { return { key: k, name: (known(S.sounds, k) || { name: 'A deleted sound' }).name }; }),
      art: pics.filter(function (k) { return k.indexOf('demo:') === 0; }).length, built: f.sounds.filter(function (k) { return NV.TRACKS[k] || NV.SFX[k]; }).length };
  }
  ED.unknownFiles = function (D, S) { var f = files(D, S); return f.pics.concat(f.sounds).filter(function (x) { return gap((D.assets || {})[x.key]); }); };

  /* ================================================================== moods: named once for the whole novel */
  ED.moodsOf = function (D) {
    var out = (D.moods || []).slice(); if (out.length) return out;
    (D.chars || []).forEach(function (c) { (c.poses || []).forEach(function (p) { if (p.name && out.indexOf(p.name) < 0) out.push(p.name); }); });
    return out;
  };
  ED.moodGrid = function (D) {
    var cast = D.chars || [], moods = D.moods || []; if (!cast.length) return '';
    if (!moods.length) return '<section class="md"><h3>One set of moods for everybody</h3><p class="muted">Name the moods of your novel once, like happy, angry or tired. You then see at a glance who still needs a picture for which mood, and one rename reaches every line.</p><button type="button" class="ui-btn" data-a="mood-start">' + UI.icon('smile') + 'Set up the moods</button></section>';
    var gaps = 0, body = cast.map(function (c, ci) {
      if (!(c.poses || []).some(function (p) { return p.img; })) return '';   // somebody who is never seen, like the reader
      return '<tr><th scope="row">' + esc(NV.plain(c.name, { player: 'You' })) + '</th>' + moods.map(function (m) {
        var i = (c.poses || []).findIndex(function (p) { return p.name === m && p.img; }); if (i < 0) gaps++;
        return '<td>' + (i < 0 ? '<button type="button" class="md-no" data-a="mood-pic" data-i="' + ci + '" data-m="' + esc(m) + '" aria-label="' + esc(NV.plain(c.name, { player: 'You' }) + ' has no picture for ' + m + '. Choose one') + '">' + UI.icon('plus') + '</button>' : '<button type="button" class="md-yes" data-a="mood-pic" data-i="' + ci + '" data-m="' + esc(m) + '" aria-label="' + esc(NV.plain(c.name, { player: 'You' }) + ', ' + m + '. Change the picture') + '"><img alt="" src="' + esc(NVT.img(c.poses[i].img)) + '"></button>') + '</td>';
      }).join('') + '</tr>';
    }).join('');
    return '<section class="md"><h3>The moods of your novel</h3><p class="muted">' + (gaps ? '<b>' + UI.plural(gaps, 'picture') + ' missing.</b> Where one is missing, the player shows the character\'s first picture.' : 'Everybody has every mood.') + ' Change a name here and it changes in every line.</p><div class="md-scroll" tabindex="0" role="region" aria-label="Moods and characters"><table><thead><tr><td></td>' + moods.map(function (m, i) {
      return '<th scope="col"><input type="text" maxlength="40" data-mood="' + i + '" value="' + esc(m) + '" aria-label="Name of this mood"><button type="button" class="ui-btn ghost sm icon" data-a="mood-del" data-i="' + i + '" aria-label="Take ' + esc(m) + ' off the list">' + UI.icon('x') + '</button></th>'; }).join('') + '</tr></thead><tbody>' + body + '</tbody></table></div><button type="button" class="ui-btn sm" data-a="mood-add">' + UI.icon('plus') + 'Another mood</button></section>';
  };
  ED.renameMood = function (D, from, to) {
    (D.chars || []).forEach(function (c) { (c.poses || []).forEach(function (p) { if (p.name === from) p.name = to; }); });
    (D.scenes || []).forEach(function (s) { (s.steps || []).forEach(function (x) { if (x.pose === from) x.pose = to; }); });
    D.moods = (D.moods || []).map(function (m) { return m === from ? to : m; });
  };

  /* ================================================================== a picture of the player, exactly as it looks */
  var packed = {};
  function pack(url) {   // any address as a data: address, kept while the page is open
    if (!url || url.indexOf('data:') === 0) return Promise.resolve(url || '');
    return packed[url] || (packed[url] = fetch(url).then(function (r) { if (!r.ok) throw new Error('a picture could not be loaded'); return r.blob(); }).then(function (b) {
      return new Promise(function (ok, no) { var f = new FileReader(); f.onload = function () { ok(f.result); }; f.onerror = no; f.readAsDataURL(b); }); }).catch(function (e) { delete packed[url]; throw e; }));
  }
  var fontCss = {};
  function fonts(text) {   // only the letters that are needed, so Cyrillic or Latvian come along too
    var css = 'https://fonts.googleapis.com/css2?family=Baloo+2:wght@700;800&family=Nunito:ital,wght@0,400;0,600;0,700;0,800;1,400&display=swap', need = {};
    Array.from(text).forEach(function (c) { need[c.codePointAt(0)] = 1; }); need = Object.keys(need).map(Number);
    if (!fontCss.sheet) fontCss.sheet = fetch(css).then(function (r) { return r.text(); });
    return fontCss.sheet.then(function (t) {
      var faces = (t.match(/@font-face\s*\{[^}]*\}/g) || []).filter(function (f) {
        var r = /unicode-range:\s*([^;]+);/.exec(f); if (!r) return true;
        return r[1].split(',').some(function (p) { var m = /U\+([0-9A-F?]+)(?:-([0-9A-F]+))?/i.exec(p); if (!m) return false; var a = parseInt(m[1].replace(/\?/g, '0'), 16), b = parseInt(m[2] || m[1].replace(/\?/g, 'F'), 16); return need.some(function (c) { return c >= a && c <= b; }); });
      });
      return Promise.all(faces.map(function (f) { var u = /url\(([^)]+)\)/.exec(f)[1].replace(/["']/g, ''); return pack(u).then(function (d) { return f.replace(u, d); }); }));
    }).then(function (a) { return a.join('\n'); }).catch(function () { fontCss = {}; return ''; });   // no connection to the font server: the device's own fonts
  }
  /* o = {w, h, part: 'all'|'stage'|'box', choices: bool, data-less title: {title, sub}} -> Promise<canvas> */
  ED.frame = function (D, scene, step, o) {
    var W = o.w, H = o.h, host = document.createElement('div'); host.className = 'nvl-lab'; host.style.width = W + 'px';
    document.body.appendChild(host);
    var data = Object.assign({}, D, { settings: Object.assign({}, D.settings, { orientation: 'wide' }) });
    ED.preview(host, data, scene, step);
    var root = host.querySelector('.nvp'), stage = root.querySelector('.nvp-stage'), box = root.querySelector('.nvp-box');
    root.classList.add('nvp-still'); root.style.setProperty('--u', (H / 400) + 'px'); root.style.width = W + 'px'; root.style.height = H + 'px';
    stage.style.cssText = 'width:' + W + 'px;height:' + H + 'px;border-radius:0' + (o.part === 'box' ? ';background:none' : '');
    if (o.part === 'stage' && box) box.remove();
    if (o.part === 'box') Array.prototype.forEach.call(stage.children, function (c) { if (!c.classList.contains('nvp-box')) c.style.display = 'none'; });
    if (o.choices && (scene.choices || []).length) { if (box) box.remove(); stage.insertAdjacentHTML('beforeend', '<div class="nvp-choices">' + scene.choices.filter(function (c) { return !c.if; }).slice(0, 5).map(function (c, n) { return '<button type="button"><b>' + (n + 1) + '</b><span>' + esc(NV.plain(c.text, ED.sampleVars(D))) + '</span></button>'; }).join('') + '</div>'); }
    var imgs = Array.prototype.slice.call(root.querySelectorAll('img')), text = root.textContent;
    host.remove();
    return Promise.all([Promise.all(imgs.map(function (im) { return pack(im.getAttribute('src')).then(function (d) { im.setAttribute('src', d); }); })), fonts(text)]).then(function (r) {
      var html = new XMLSerializer().serializeToString(root), css = (r[1] + '\n' + NV.CSS + '\n.nvp *{animation:none!important;transition:none!important}.nvp-choices button{opacity:1!important}').replace(/]]>/g, '');
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="width:' + W + 'px;height:' + H + 'px"><style><![CDATA[' + css + ']]></style>' + html + '</div></foreignObject></svg>';
      return picture('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
    }).then(function (im) { var cv = canvas(W, H); cv.getContext('2d').drawImage(im, 0, 0, W, H); return cv; });
  };
  function canvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function picture(src) { return new Promise(function (ok, no) { var im = new Image(); im.onload = function () { (im.decode ? im.decode().catch(function () {}) : Promise.resolve()).then(function () { ok(im); }); }; im.onerror = function () { no(new Error('This browser could not draw the picture.')); }; im.src = src; }); }
  function png(cv) { return new Promise(function (ok, no) { try { cv.toBlob(function (b) { b ? ok(b) : no(new Error('This browser could not save the picture.')); }, 'image/png'); } catch (e) { no(new Error('This browser does not allow saving this picture. Chrome, Edge and Firefox do.')); } }); }
  function bytes(blob) { return blob.arrayBuffer().then(function (b) { return new Uint8Array(b); }); }

  /* ---------------------------------------------------------------- which moments to show: early ones, never an ending */
  function moments(D) {
    var by = {}, depth = {}, queue = [[D.start, 0]], out = []; (D.scenes || []).forEach(function (s) { by[s.id] = s; });
    var shut = {}; (D.episodes || []).slice(((D.settings || {}).released || 1) - 1).forEach(function (e) { shut[e.scene] = 1; });
    while (queue.length) { var q = queue.shift(); if (!by[q[0]] || depth[q[0]] != null || shut[q[0]]) continue; depth[q[0]] = q[1]; NVT.targets(by[q[0]]).forEach(function (t) { queue.push([t.to, q[1] + 1]); }); }
    var ids = Object.keys(depth), deep = Math.max.apply(null, ids.map(function (i) { return depth[i]; }).concat(1));
    ids.forEach(function (id) {
      var s = by[id]; if (s.ending || (ids.length > 6 && depth[id] > deep * .7)) return;
      (s.steps || []).forEach(function (x, i) {
        if (x.t !== 'say' || x.if) return; var n = NV.plain(x.text, ED.sampleVars(D)).length; if (n < 12) return;
        var st = ED.stateAt(D, s, i), cast = Object.keys(st.chars).length; if (!st.bg && !st.cg) return;
        out.push({ scene: s, i: i, bg: st.cg || st.bg, depth: depth[id], score: (cast ? 3 : 0) + (cast > 1 ? 1 : 0) + (st.cg ? 2 : 0) + (x.who ? 1 : 0) + (x.pose ? 1 : 0) + (n > 30 && n < 130 ? 2 : 0) });
      });
      if ((s.choices || []).filter(function (c) { return !c.if; }).length > 1) { var e = ED.stateAt(D, s, 9999); if (e.bg || e.cg) out.push({ scene: s, i: 9999, choices: true, bg: e.cg || e.bg, depth: depth[id], score: 5 }); }
    });
    return out;
  }
  function choose(all, n) {
    var used = [], bgs = {}, sc = {}, hadChoice = false;
    while (used.length < n && used.length < all.length) {
      var best = null, top = -99;
      all.forEach(function (m) { if (used.indexOf(m) >= 0) return; var v = m.score - (bgs[m.bg] || 0) * 4 - (sc[m.scene.id] || 0) * 3 - (m.choices && hadChoice ? 9 : 0); if (v > top) { top = v; best = m; } });
      used.push(best); bgs[best.bg] = (bgs[best.bg] || 0) + 1; sc[best.scene.id] = (sc[best.scene.id] || 0) + 1; if (best.choices) hadChoice = true;
    }
    return used.sort(function (a, b) { return a.depth - b.depth || a.i - b.i; });
  }
  function fontOf(D) { return { rounded: '"Baloo 2", Nunito, sans-serif', serif: 'Georgia, "Times New Roman", serif', sans: 'system-ui, "Segoe UI", sans-serif', mono: 'ui-monospace, Consolas, monospace' }[(D.settings || {}).font] || '"Baloo 2", sans-serif'; }
  function wrap(g, text, max) { var out = [], row = ''; String(text).split(/\s+/).forEach(function (w) { if (row && g.measureText(row + ' ' + w).width > max) { out.push(row); row = w; } else row = row ? row + ' ' + w : w; }); out.push(row); return out; }
  /* title art at any size: the chosen picture, one character, the title (and nothing else: Steam wants only the title on capsules) */
  function titleArt(D, S, w, h, k) {
    var bg = k.pic || (D.settings || {}).title_img || firstBg(D), c = k.who && (D.chars || []).filter(function (x) { return x.id === k.who; })[0], p = c && ((c.poses || []).filter(function (x) { return x.name === k.mood; })[0] || (c.poses || [])[0]);
    return Promise.all([bg ? pack(NVT.img(bg)).then(picture) : null, p ? pack(NVT.img(p.img)).then(picture) : null, document.fonts ? document.fonts.load('800 40px "Baloo 2"') : null]).then(function (r) {
      var cv = canvas(w, h), g = cv.getContext('2d'), wide = w / h > 1.05, tall = !wide; g.imageSmoothingQuality = 'high';
      g.fillStyle = '#2a2238'; g.fillRect(0, 0, w, h);
      function cover(im, x, y, W, H, fy) { var s = Math.max(W / im.naturalWidth, H / im.naturalHeight), iw = im.naturalWidth * s, ih = im.naturalHeight * s; g.drawImage(im, x + (W - iw) / 2, y + (H - ih) * fy, iw, ih); }
      if (r[0]) cover(r[0], 0, 0, w, h, .5);
      var shade = tall ? g.createLinearGradient(0, h, 0, h * .35) : g.createLinearGradient(0, 0, w * .85, 0); shade.addColorStop(0, 'rgba(16,10,28,.88)'); shade.addColorStop(.55, 'rgba(16,10,28,.5)'); shade.addColorStop(1, 'rgba(16,10,28,0)'); g.fillStyle = shade; g.fillRect(0, 0, w, h);
      if (r[1]) { var im = r[1], ch = tall ? h * .72 : h * 1.5, cw = ch * im.naturalWidth / im.naturalHeight; g.drawImage(im, tall ? w / 2 - cw / 2 : w - cw * .82, tall ? h * .08 : h * .06, cw, ch); if (tall) { g.fillStyle = shade; g.fillRect(0, h * .5, w, h * .5); } }
      var pad = Math.round(Math.min(w, h) * .08), max = r[1] && wide ? w * .52 - pad : w - pad * 2, size = tall ? w * .17 : h * (r[1] ? .27 : .2), lines, t = S.story.title;
      g.lineJoin = 'round'; g.textBaseline = 'alphabetic';
      for (;;) { g.font = '800 ' + Math.round(size) + 'px ' + fontOf(D); lines = wrap(g, t, max); if ((lines.length * size * 1.02 < h * (tall ? .42 : .8) && lines.every(function (l) { return g.measureText(l).width <= max; })) || size < 9) break; size *= .94; }
      var total = lines.length * size * 1.02, y = (tall ? h - pad - total : (h - total) / 2) + size * .84;
      lines.forEach(function (l) { g.strokeStyle = 'rgba(16,10,28,.75)'; g.lineWidth = size * .13; g.strokeText(l, pad, y); g.fillStyle = '#fff'; g.fillText(l, pad, y); y += size * 1.02; });
      return cv;
    });
  }
  function firstBg(D) { var k = ''; NVL.order(D).some(function (s) { return (s.steps || []).some(function (x) { if (x.t === 'bg' && x.img) { k = x.img; return true; } return false; }); }); return k; }

  /* ---------------------------------------------------------------- the store page: only facts the project proves */
  function storeText(D, S, me) {
    var whole = D; D = NVT.forReaders(D);   // count only what readers get: the episodes that are out
    var st = S.story, n = NVT.stats(D), on = (D.langs || []).filter(function (g) { return g.on; }), f = files(D, S), A = D.assets || {}, games = 0, out = [], ai = f.pics.concat(f.sounds).some(function (x) { return (A[x.key] || {}).lic === 'ai'; }), kinds = {};
    D.scenes.forEach(function (s) { (s.steps || []).forEach(function (x) { if (x.t === 'game') games++; }); if (s.ending) kinds[s.id] = 1; });
    out.push(st.title, ''); if (st.blurb) out.push(st.blurb, '');
    out.push('What you get');
    out.push('- ' + (st.genre ? st.genre + ' visual novel' : 'A visual novel') + ', ' + (n.minutes < 60 ? 'about ' + n.minutes + ' minutes' : 'about ' + Math.round(n.minutes / 30) / 2 + ' hours') + ' for one reading, ' + n.words.toLocaleString('en') + ' words in all');
    if (n.choices) out.push('- ' + UI.plural(n.choices, 'choice') + ' and ' + UI.plural(n.endings, 'ending'));
    if ((D.chars || []).length) out.push('- ' + UI.plural(D.chars.length, 'character') + ': ' + D.chars.slice(0, 8).map(function (c) { return NV.plain(c.name, { player: 'you' }); }).join(', '));
    if (games) out.push('- ' + UI.plural(games, 'mini-game') + ' inside the story');
    if (on.length) out.push('- Languages: the original, ' + on.map(function (g) { return g.name; }).join(', '));
    if ((whole.episodes || []).length) { var r = Math.min((whole.settings || {}).released || 1, whole.episodes.length + 1); out.push('- Told in episodes: ' + r + ' of ' + (whole.episodes.length + 1) + ' written ones ' + (r === 1 ? 'is' : 'are') + ' in this version'); }
    out.push('- Saves, history, gallery and a list of the endings you found', '', 'Reading comfort', '- Four text sizes, high contrast, an easy-to-read font, no flashing unless you ask for it, less movement', '- Mouse, touch or keyboard, and lines are announced to screen readers', '- Can read aloud with your device\'s own voices', '');
    if (st.rating) out.push('Rating by the author: ' + st.rating);
    if ((st.tags || []).length) out.push('Tags: ' + st.tags.join(', '));
    if (ai) out.push('Made with AI tools: some pictures or sounds in this novel were made with an AI tool. (Stores ask for this. Tick it in their form too.)');
    out.push('By ' + me.name);
    return out.join('\n');
  }

  /* ================================================================== the tab */
  ED.releaseTab = function (env, body) {
    var gone = false, D, S, kit = { shots: null, all: null, who: undefined, mood: '', pic: '' }, urls = [], player = null, mail = null;
    function me() { return UI.me || { name: S.story.author || 'the author' }; }
    function url(b) { var u = URL.createObjectURL(b); urls.push(u); return u; }

    /* ---------------- credits */
    function creditsHtml() {
      var f = files(D, S), all = f.pics.concat(f.sounds), open = all.filter(function (x) { return gap((D.assets || {})[x.key]); }), A = D.assets || {};
      var own = [f.art ? UI.plural(f.art, 'picture') + ' from the starter art, drawn for ImgNovella novels' : '', f.built ? UI.plural(f.built, 'built-in sound') + ', played live by the ImgNovella player' : ''].filter(Boolean);
      return '<h3>Where everything comes from</h3><p class="rr-line">The credits screen of your novel and of the downloaded game is made from this list, below your own words from Settings.' + (own.length ? ' Already filled in: ' + own.join(' and ') + '.' : '') + '</p>' +
        (all.length ? '<p class="rr-line" role="status">' + (open.length ? '<b class="bad">' + UI.plural(open.length, 'file') + '</b> of yours without a complete origin.' : 'Every file of yours has an origin.') + '</p>' +
          (open.length > 1 ? '<div class="rl-same"><span>All ' + open.length + ' at once:</span><button type="button" class="ui-btn sm" data-a="rl-same">I made them all myself</button></div>' : '') +
          '<div class="rl-files">' + all.map(function (x) {
            var a = A[x.key] || {}, g = gap(a), more = a.lic && a.lic !== 'own';
            return '<div class="rl-file' + (g ? ' open' : '') + '" data-file="' + esc(x.key) + '" data-name="' + esc(x.name) + '">' + (x.pic ? '<img alt="" loading="lazy" src="' + esc(NVT.img(x.key)) + '">' : '<span class="rl-snd">' + UI.icon('music') + '</span>') +
              '<div><b>' + esc(x.name) + '</b>' + (g ? '<small>' + esc(g) + '</small>' : '') + '</div><label><span class="ui-sr">Where ' + esc(x.name) + ' is from</span><select data-as="lic">' + LICS.map(function (l) { return '<option value="' + l[0] + '"' + (l[0] === (a.lic || '') ? ' selected' : '') + '>' + l[1] + '</option>'; }).join('') + '</select></label>' +
              (more ? '<label><span class="ui-sr">Made by</span><input type="text" maxlength="80" data-as="by" placeholder="' + (a.lic === 'ai' ? 'Which tool' : 'Made by') + '" value="' + esc(a.by || '') + '"></label><label><span class="ui-sr">Link</span><input type="url" maxlength="300" data-as="src" placeholder="Link (https://...)" value="' + esc(a.src || '') + '"></label>' : '') +
              (a.lic === 'ccbync' ? '<p class="tx-w">This licence does not allow selling. Swap the file before you charge for the novel.</p>' : a.lic === 'ai' ? '<p class="tx-w">itch.io asks you to tag it, and Steam asks about it in the content survey.</p>' : '') + '</div>';
          }).join('') + '</div>' : '<p class="rr-none">You use no files of your own yet. When you upload some, they show up here.</p>');
    }
    /* ---------------- episodes */
    function epCounts() {   // scenes and minutes that come with each episode
      var by = {}, eps = D.episodes || [], had = {}, out = []; D.scenes.forEach(function (s) { by[s.id] = s; });
      for (var n = 0; n <= eps.length; n++) {
        var shut = {}, q = [D.start], seen = {}; eps.slice(n).forEach(function (e) { shut[e.scene] = 1; });
        while (q.length) { var id = q.pop(); if (seen[id] || !by[id] || shut[id]) continue; seen[id] = 1; NVT.targets(by[id]).forEach(function (t) { q.push(t.to); }); }
        var fresh = Object.keys(seen).filter(function (id) { return !had[id]; }); fresh.forEach(function (id) { had[id] = 1; });
        out.push({ n: fresh.length, m: NVT.stats({ scenes: fresh.map(function (id) { return by[id]; }) }).minutes });
      }
      return out;
    }
    function episodesHtml() {
      var eps = D.episodes || [], out = Math.min((D.settings || {}).released || 1, eps.length + 1), c = epCounts(), taken = {}; eps.forEach(function (e) { taken[e.scene] = 1; });
      var free = NVL.order(D).filter(function (s) { return s.id !== D.start && !taken[s.id]; }), draft = S.story.status === 'draft';
      var add = free.length ? '<label class="rl-add"><span>' + (eps.length ? 'The next episode begins with' : 'Episode two begins with') + '</span><select data-ep-add><option value="">Choose a scene...</option>' + free.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>'; }).join('') + '</select></label>' : '';
      return '<h3>Episodes</h3><p class="rr-line">Publish the beginning now and the rest later. Readers follow your novel, see here in ImgNovella when the next episode is out, and go on from their own save.</p>' +
        (!eps.length ? '<p class="rr-none">Your novel comes out in one piece. To split it, choose where the second part starts.</p>' + add :
          '<ol class="rl-eps">' + [{ scene: D.start, first: true }].concat(eps).map(function (e, i) {
            var s = D.scenes.filter(function (x) { return x.id === e.scene; })[0], isOut = i < out;
            return '<li class="' + (isOut ? 'out' : '') + '"><b>' + (i + 1) + '</b><div>' + (e.first ? '<strong>The beginning</strong>' : '<input type="text" maxlength="80" data-ep-title="' + (i - 1) + '" value="' + esc(e.title || '') + '" placeholder="Title of episode ' + (i + 1) + ' (optional)" aria-label="Title of episode ' + (i + 1) + '">') +
              '<small>starts at ' + esc(s ? s.name : '?') + ', ' + (c[i].n ? UI.plural(c[i].n, 'scene') + ', about ' + c[i].m + ' min' : '<b class="bad">no path from the episode before leads here</b>') + '</small></div><span class="ui-badge ' + (isOut ? 'good' : '') + '">' + (isOut ? (draft ? 'In the next publish' : 'Out') : 'Not out') + '</span>' +
              (e.first ? '' : i === out && c[i].n ? '<button type="button" class="ui-btn sm primary" data-a="ep-out" data-n="' + (i + 1) + '">Bring out episode ' + (i + 1) + '</button>' : i === out - 1 && i > 0 ? '<button type="button" class="ui-btn sm" data-a="ep-out" data-n="' + i + '">Hold back</button>' : '') +
              (e.first ? '' : '<button type="button" class="ui-btn ghost sm icon" data-a="ep-del" data-i="' + (i - 1) + '" aria-label="Join episode ' + (i + 1) + ' with the one before">' + UI.icon('x') + '</button>') + '</li>';
          }).join('') + '</ol>' + add + '<p class="rr-line">' + (S.followers ? '<b>' + UI.plural(S.followers, 'reader') + '</b> follow' + (S.followers === 1 ? 's' : '') + ' this novel.' : 'Nobody follows this novel yet. Readers find the button on its page and at the end of the last episode that is out.') + ' What is not out never leaves the server: no text, no pictures, no character names. The downloaded game contains only the episodes that are out, unless you tick otherwise.</p>' +
          '<details class="rl-mail"><summary>The e-mail to followers (switched off)</summary><div data-mail>' + mailHtml() + '</div></details>');
    }
    function mailHtml() {
      if (!mail) return '<button type="button" class="ui-btn sm" data-a="ep-mail">Show what it would say</button>';
      return '<p class="rr-line">' + (mail.on ? 'E-mail is switched on.' : 'Nothing is sent: ImgNovella has not switched episode e-mails on.') + ' Only readers with an account who said yes would ever get one (' + UI.plural(mail.yes, 'reader') + ' so far), and each has a link to stop them.</p><p><b>' + esc(mail.mail.subject) + '</b></p><pre>' + esc(mail.mail.text) + '</pre>';
    }
    /* ---------------- shop kit */
    function kitHtml() {
      var cast = D.chars || [];
      if (kit.who === undefined) kit.who = (D.settings || {}).title_img ? '' : (cast.filter(function (c) { return (c.poses || []).some(function (p) { return p.img; }); })[0] || {}).id || '';
      var c = cast.filter(function (x) { return x.id === kit.who; })[0], pics = NV.filesOf(D).pics.filter(function (k) { return !(cast.some(function (x) { return (x.poses || []).some(function (p) { return p.img === k; }); })); });
      return '<h3>Shop kit</h3><p class="rr-line">Everything a store page asks for, made from your own novel: the cover, five screenshots, a trailer and the text. Nothing is added that isn\'t in it.</p>' +
        '<div class="rl-kit"><div class="rl-cover"><canvas data-cover width="630" height="500" role="img" aria-label="Your cover"></canvas><div class="rl-pick"><label class="ui-field"><span>Picture</span><select data-k="pic">' + ['<option value="">Title picture</option>'].concat(pics.map(function (k) { var a = NVT.ART.concat(S.images || []).filter(function (x) { return x.key === k; })[0]; return '<option value="' + esc(k) + '"' + (k === kit.pic ? ' selected' : '') + '>' + esc(a ? a.name : 'Picture') + '</option>'; })).join('') + '</select></label>' +
        '<label class="ui-field"><span>Character</span><select data-k="who"><option value="">Nobody</option>' + cast.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === kit.who ? ' selected' : '') + '>' + esc(NV.plain(x.name, { player: 'You' })) + '</option>'; }).join('') + '</select></label>' +
        (c && c.poses.length > 1 ? '<label class="ui-field"><span>Mood</span><select data-k="mood">' + c.poses.map(function (p) { return '<option' + (p.name === kit.mood ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '</select></label>' : '') + '</div></div>' +
        '<div class="rl-shots" data-shots><p class="rr-line" role="status">Taking the screenshots...</p></div></div>' +
        '<div class="rl-trailer" data-trailer><button type="button" class="ui-btn primary" data-a="kit-film">' + UI.icon('play') + 'Make the trailer</button><span class="muted">About 25 seconds, from the same five moments, with your music. It is made here in your browser.</span></div>' +
        '<label class="ui-field"><span>Text for the store page <em>(change what you like, the kit takes it as it is here)</em></span><textarea rows="14" data-kit-text>' + esc(kit.text == null ? storeText(D, S, me()) : kit.text) + '</textarea></label>' +
        '<div class="tx-acts"><button type="button" class="ui-btn primary" data-a="kit-zip">' + UI.icon('download') + 'Download the kit (.zip)</button><button type="button" class="ui-btn" data-a="kit-copy">' + UI.icon('copy') + 'Copy the text</button><button type="button" class="ui-btn" data-a="export">' + UI.icon('box') + 'Package the game</button></div>' +
        '<p class="small muted">Sizes as the stores asked for on 26 December 2026. <a href="https://itch.io/docs/creators/getting-started" target="_blank" rel="noopener">itch.io</a>: cover 630 × 500, three to five screenshots. <a href="https://partner.steamgames.com/doc/store/assets/standard" target="_blank" rel="noopener">Steam</a>: header 920 × 430, small 462 × 174, main 1232 × 706, vertical 748 × 896, at least five screenshots of 1920 × 1080, <a href="https://partner.steamgames.com/doc/store/trailer" target="_blank" rel="noopener">trailer</a> up to 1920 × 1080. Look at the stores\' own pages before you upload: they can change.</p>';
    }
    function cover() { var cv = body.querySelector('[data-cover]'); if (!cv) return; titleArt(D, S, 630, 500, kit).then(function (c) { if (!gone && cv.isConnected) { var g = cv.getContext('2d'); g.clearRect(0, 0, 630, 500); g.drawImage(c, 0, 0); } }, function (e) { console.error(e); }); }
    function shots() {
      var host = body.querySelector('[data-shots]'); if (!host) return;
      kit.all = moments(D); if (!kit.shots) kit.shots = choose(kit.all, 5);
      if (!kit.shots.length) { host.innerHTML = '<p class="rr-none">Screenshots need a scene with a background and a line of text.</p>'; return; }
      host.innerHTML = kit.shots.map(function (m, i) { return '<figure data-shot="' + i + '"><span class="ui-skel"></span><figcaption>' + esc(m.scene.name) + (kit.all.length > kit.shots.length ? ' <button type="button" class="ui-btn ghost sm" data-a="kit-other" data-i="' + i + '">Another moment</button>' : '') + '</figcaption></figure>'; }).join('');
      kit.shots.reduce(function (p, m, i) { return p.then(function () { return gone ? null : shot(m, i); }); }, Promise.resolve());
    }
    function shot(m, i) {
      return shotBlob(m).then(function (b) { var f = body.querySelector('[data-shot="' + i + '"]'); if (!f || gone || kit.shots[i] !== m) return; var im = new Image(); im.alt = 'Screenshot ' + (i + 1) + ': ' + m.scene.name; im.src = url(b); f.replaceChild(im, f.firstChild); },
        function (e) { console.error(e); var f = body.querySelector('[data-shot="' + i + '"]'); if (f && !gone) f.firstChild.outerHTML = '<p class="tx-w">' + esc(e.message) + '</p>'; });
    }
    function shotBlob(m) { return m.blob ? Promise.resolve(m.blob) : ED.frame(D, m.scene, m.i, { w: 1920, h: 1080, choices: m.choices }).then(png).then(function (b) { return (m.blob = b); }); }

    /* ---------------- the trailer: layers of real frames, moved on a canvas and recorded */
    function film(a) {
      var host = body.querySelector('[data-trailer]'), type = !window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream ? '' : ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].filter(function (t) { return MediaRecorder.isTypeSupported(t); })[0];
      if (!type) { UI.toast('This browser cannot record video. Chrome, Edge and Firefox can.', 'error'); return; }
      if (!kit.shots || !kit.shots.length) { UI.toast('The trailer needs at least one moment with a background and a line.', 'error'); return; }
      a.disabled = true; host.innerHTML = '<p class="rr-line" role="status" data-film-s>Drawing the scenes...</p>';
      var W = 1920, H = 1080;
      Promise.all([titleArt(D, S, W, H, kit), kit.shots.reduce(function (p, m) { return p.then(function (l) { return Promise.all([ED.frame(D, m.scene, m.i, { w: W, h: H, part: 'stage' }), m.choices ? ED.frame(D, m.scene, m.i, { w: W, h: H, choices: true }) : ED.frame(D, m.scene, m.i, { w: W, h: H, part: 'box' })]).then(function (x) { l.push({ stage: x[0], box: x[1], full: !!m.choices }); return l; }); }); }, Promise.resolve([]))]).then(function (r) {
        if (gone) return;
        var beats = [{ stage: r[0], ms: 3200 }].concat(r[1].map(function (x) { x.ms = 3600; return x; })), end = canvas(W, H), eg = end.getContext('2d');
        eg.drawImage(r[0], 0, 0); eg.fillStyle = 'rgba(16,10,28,.72)'; eg.fillRect(0, 0, W, H); eg.textAlign = 'center'; eg.fillStyle = '#fff'; eg.font = '800 128px ' + fontOf(D);
        var L = wrap(eg, S.story.title, W * .8), y = H / 2 - (L.length - 1) * 66; L.forEach(function (t) { eg.fillText(t, W / 2, y); y += 132; }); eg.font = '600 52px Nunito, sans-serif'; eg.fillText('by ' + me().name, W / 2, y); beats.push({ stage: end, ms: 3400, still: true });
        var cv = canvas(W, H), g = cv.getContext('2d'), total = beats.reduce(function (s, b) { return s + b.ms; }, 0), fade = 600; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Your trailer, being recorded');
        host.innerHTML = '<div class="rl-film"></div><p class="rr-line" role="status" data-film-s></p>'; host.firstChild.appendChild(cv);
        function draw(t) {
          var at = 0; g.globalAlpha = 1; g.fillStyle = '#100a1c'; g.fillRect(0, 0, W, H);
          beats.forEach(function (b, i) {
            var u = t - at; at += b.ms; if (u < 0 || u > b.ms + fade) return;
            var z = b.still ? 1 : 1 + .05 * u / b.ms; g.globalAlpha = i ? Math.min(1, u / fade) : 1; g.drawImage(b.stage, W * (1 - z) / 2, H * (1 - z) / 2, W * z, H * z);
            if (b.box) { var k = Math.max(0, Math.min(1, (u - 500) / 450)); g.globalAlpha = k * Math.min(1, Math.max(0, (b.ms + fade - u) / fade)); g.drawImage(b.box, 0, b.full ? 0 : (1 - k) * 40); }
          });
          g.globalAlpha = t < 500 ? 1 - t / 500 : t > total - 600 ? Math.max(0, (t - total + 600) / 600) : 0; g.fillStyle = '#100a1c'; if (g.globalAlpha) g.fillRect(0, 0, W, H); g.globalAlpha = 1;
        }
        return sound().then(function (snd) {
          var stream = cv.captureStream(30), chunks = []; if (snd) snd.stream.getAudioTracks().forEach(function (t) { stream.addTrack(t); });
          var rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 9e6 }), t0 = 0, dead = false;
          player = { stop: function () { dead = true; if (rec.state !== 'inactive') rec.stop(); if (snd) snd.stop(); } };
          rec.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
          rec.onstop = function () { stream.getTracks().forEach(function (t) { t.stop(); }); if (snd) snd.stop(); player = null; if (dead || gone) return; done(new Blob(chunks, { type: type.split(';')[0] })); };
          rec.onerror = function (e) { console.error(e); dead = true; if (snd) snd.stop(); fail(new Error('The recording stopped.')); };
          draw(0); rec.start(1000);
          function tick(now) { if (dead) return; if (!t0) t0 = now; var t = now - t0; draw(Math.min(t, total)); var s = host.querySelector('[data-film-s]'); if (s) s.textContent = 'Recording: ' + Math.min(100, Math.round(t * 100 / total)) + '%. Please leave this page open.'; if (t < total) requestAnimationFrame(tick); else setTimeout(function () { if (rec.state !== 'inactive') rec.stop(); }, 120); }
          requestAnimationFrame(tick);
        });
      }).catch(fail);
      function fail(e) { console.error(e); if (!gone) { host.innerHTML = '<p class="tx-w" role="alert">The trailer did not work here: ' + esc(e.message) + '</p><button type="button" class="ui-btn" data-a="kit-film">Try again</button>'; } }
      function done(b) {
        kit.film = b; var mp4 = b.type === 'video/mp4', pro = S.limits.trailer;
        host.innerHTML = '<div class="rl-film"><video controls playsinline src="' + url(b) + '"></video></div><div class="rr-acts">' + (pro ? '<button type="button" class="ui-btn primary" data-a="kit-film-save">' + UI.icon('download') + 'Download (' + (mp4 ? '.mp4' : '.webm') + ', ' + Math.round(b.size / 1048576 * 10) / 10 + ' MB)</button>' : '<a class="ui-btn primary" href="#pro" data-go="pro">' + UI.icon('star') + 'Download it with Pro</a>') +
          '<button type="button" class="ui-btn" data-a="kit-film">Make it again</button></div><p class="small muted">' + (mp4 ? 'Full HD, ready to upload.' : 'This browser saves .webm. For Steam, make it in Chrome or Edge, which save .mp4.') + ' Watching it here is free' + (pro ? '.' : ', and so are the cover, the screenshots and the text.') + '</p>';
      }
    }
    /* the title music, or the first music of the story, straight into the recording */
    function sound() {
      var k = (D.settings || {}).title_music || ''; if (!k) NVL.order(D).some(function (s) { return (s.steps || []).some(function (x) { if (x.t === 'music' && x.track) { k = x.track; return true; } return false; }); });
      if (!k) return Promise.resolve(null);
      if (NV.TRACKS[k]) { NV.audio.music(''); var st = NV.audio.tap(); if (!st) return Promise.resolve(null); NV.audio.music(k); return Promise.resolve({ stream: st.stream, stop: function () { NV.audio.music(''); st.stop(); } }); }
      var ac = new (window.AudioContext || window.webkitAudioContext)();
      return fetch(NVT.img(k)).then(function (r) { return r.arrayBuffer(); }).then(function (b) { return ac.decodeAudioData(b); }).then(function (buf) {
        var s = ac.createBufferSource(), g = ac.createGain(), d = ac.createMediaStreamDestination(); s.buffer = buf; s.loop = true; g.gain.value = .7; s.connect(g); g.connect(d); g.connect(ac.destination); s.start();
        return { stream: d.stream, stop: function () { try { s.stop(); ac.close(); } catch (e) { /* already closed */ } } };
      }).catch(function (e) { console.error(e); UI.toast('Your music could not be read, so the trailer is silent.'); return null; });
    }
    function zip(a) {
      var name = NVT.slugify(S.story.title), list = [], sizes = [['itch-cover-630x500', 630, 500], ['steam-header-920x430', 920, 430], ['steam-small-462x174', 462, 174], ['steam-main-1232x706', 1232, 706], ['steam-vertical-748x896', 748, 896]];
      var work = sizes.reduce(function (p, z) { return p.then(function () { return titleArt(D, S, z[1], z[2], kit); }).then(png).then(bytes).then(function (b) { list.push({ name: 'covers/' + z[0] + '.png', data: b }); }); }, Promise.resolve())
        .then(function () { return (kit.shots || []).reduce(function (p, m, i) { return p.then(function () { return shotBlob(m); }).then(bytes).then(function (b) { list.push({ name: 'screenshots/' + (i + 1) + '-1920x1080.png', data: b }); }); }, Promise.resolve()); })
        .then(function () { return kit.film && S.limits.trailer ? bytes(kit.film).then(function (b) { list.push({ name: 'trailer.' + (kit.film.type === 'video/mp4' ? 'mp4' : 'webm'), data: b }); }) : null; })
        .then(function () {
          list.push({ name: 'store-text.txt', data: '\ufeff' + body.querySelector('[data-kit-text]').value.replace(/\r?\n/g, '\r\n') });
          list.push({ name: 'credits.txt', data: '\ufeff' + [(D.settings || {}).credits || ''].concat(NV.credits(D).map(function (g) { return '\r\n' + g.title + '\r\n' + g.rows.map(function (r) { return '- ' + (r.names.join(', ') || UI.plural(r.n, 'file')) + (r.by ? ' by ' + r.by : '') + (r.lic ? ' (' + r.lic + ')' : '') + (r.src ? ' ' + r.src : ''); }).join('\r\n'); })).join('\r\n') });
          NVT.download(NVT.zip(list), name + '-shop-kit.zip'); UI.toast('Your shop kit is in your downloads', 'ok');
        }, function (e) { console.error(e); UI.toast(e.message, 'error'); });
      UI.busy(a, work);
    }

    /* ---------------- drawing and events */
    function draw() {
      D = env.data(); S = env.info();
      body.innerHTML = '<div class="rr rl"><section data-rl="credits">' + creditsHtml() + '</section><section data-rl="episodes">' + episodesHtml() + '</section><section data-rl="kit">' + kitHtml() + '</section></div>';
      cover(); shots();
    }
    function part(k, html) { D = env.data(); S = env.info(); body.querySelector('[data-rl="' + k + '"]').innerHTML = html(); }
    function asset(key, name, what) { env.put(function (d) { var a = d.assets = d.assets || {}; a[key] = Object.assign({ by: '', lic: '', src: '', note: '' }, a[key], { name: name }, what); if (!a[key].lic && !a[key].by && !a[key].src) delete a[key]; }); }
    function onChange(e) {
      var t = e.target, f = t.closest('[data-file]'); e.stopPropagation();
      if (f && t.hasAttribute('data-as')) {
        var w = t.getAttribute('data-as'), v = t.value.trim(); if (w === 'src' && v && !/^https?:\/\/[^\s"'<>]+$/.test(v)) { if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(v)) v = 'https://' + v; else { UI.toast('A link starts with https://', 'error'); return; } }
        var o = {}; o[w] = v; asset(f.getAttribute('data-file'), f.getAttribute('data-name'), o); var key = f.getAttribute('data-file'); part('credits', creditsHtml);
        var back = body.querySelector('[data-file="' + key + '"] [data-as="' + w + '"]'); if (back && w === 'lic') { var nx = body.querySelector('[data-file="' + key + '"] [data-as="by"]'); (nx && !nx.value ? nx : back).focus(); }
      } else if (t.matches('[data-ep-add]') && t.value) { env.put(function (d) { (d.episodes = d.episodes || []).push({ scene: t.value, title: '' }); d.settings.released = d.settings.released || 1; }); part('episodes', episodesHtml); }
      else if (t.matches('[data-ep-title]')) env.put(function (d) { d.episodes[+t.getAttribute('data-ep-title')].title = t.value.trim(); });
      else if (t.matches('[data-k]')) { kit[t.getAttribute('data-k')] = t.value; if (t.getAttribute('data-k') === 'who') { kit.mood = ''; var keep = body.querySelector('[data-shots]'); part('kit', kitHtml); body.querySelector('[data-shots]').replaceWith(keep); } cover(); }
    }
    function onInput(e) { if (e.target.matches('[data-kit-text]')) kit.text = e.target.value; }
    body.addEventListener('change', onChange); body.addEventListener('input', onInput);
    draw();
    return {
      click: function (act, a) {
        var i = +a.getAttribute('data-i'), n = +a.getAttribute('data-n');
        switch (act) {
          case 'rl-same': ED.unknownFiles(D, S).forEach(function (x) { asset(x.key, x.name, { lic: 'own' }); }); part('credits', creditsHtml); return true;
          case 'ep-out': env.put(function (d) { d.settings.released = n; }); part('episodes', episodesHtml); if (S.story.status !== 'draft') UI.toast('Ready. Press "Publish" and readers get it.', 'ok'); return true;
          case 'ep-del': env.put(function (d) { d.episodes.splice(i, 1); if (!d.episodes.length) { delete d.episodes; delete d.settings.released; } else d.settings.released = Math.min(d.settings.released || 1, d.episodes.length + 1); }); part('episodes', episodesHtml); return true;
          case 'ep-mail': UI.busy(a, env.save().then(function () { return UI.api('episode_mail_preview', env.id); })).then(function (r) { mail = r; var h = body.querySelector('[data-mail]'); if (h) h.innerHTML = mailHtml(); }); return true;
          case 'kit-other': { var others = kit.all.filter(function (m) { return kit.shots.indexOf(m) < 0; }), old = kit.shots[i]; others.sort(function (x, y) { return (y.scene !== old.scene) - (x.scene !== old.scene) || y.score - x.score; }); kit.turn = (kit.turn || 0) + 1; kit.shots[i] = others[kit.turn % others.length]; var fig = body.querySelector('[data-shot="' + i + '"]'); fig.firstChild.outerHTML = '<span class="ui-skel"></span>'; fig.querySelector('figcaption').firstChild.textContent = kit.shots[i].scene.name + ' '; shot(kit.shots[i], i); return true; }
          case 'kit-film': film(a); return true;
          case 'kit-film-save': NVT.download(kit.film, NVT.slugify(S.story.title) + '-trailer.' + (kit.film.type === 'video/mp4' ? 'mp4' : 'webm')); return true;
          case 'kit-copy': ED.copyText(body.querySelector('[data-kit-text]').value, 'Text copied'); return true;
          case 'kit-zip': zip(a); return true;
        }
        return false;
      },
      destroy: function () { gone = true; if (player) player.stop(); urls.forEach(function (u) { URL.revokeObjectURL(u); }); body.removeEventListener('change', onChange); body.removeEventListener('input', onInput); }
    };
  };
})();
