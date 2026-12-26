/* nv-story3d.js: a novel as an object you can turn (window.NVS). Scenes are framed pictures standing in rings, one ring
   per step from the opening; endings are paper lanterns (lit in their colour, dark when nobody can reach them); every
   route is a ribbon, as thick as the share of test readers who took it, with small beads walking along it.

     var s = NVS.mount(el, graph, {resolve(key) -> url, onPick(sceneId), selected: id})
     s.select(id) · s.route([sceneIds]) (lights one way through, null clears) · s.move(+1/-1) (long novels) · s.dispose()
     NVS.still(graph) -> SVG (what shows before, or without, WebGL) · NVS.example(host, panel) the landing's example

   graph = NVR.graph(data, report, tested) (nv-readers.js). Uses ND.stage (nd-stage.js): it must load first. Everything a
   click does here also exists as a button in the page; drag sideways (or up/down with a mouse) turns it. */
(function () {
  'use strict';
  var NVS = window.NVS = {}, HERE = document.currentScript && document.currentScript.src || location.href;
  var KIND = { 'true': '#F5B820', good: '#4FC4B6', neutral: '#A99CFF', bad: '#F0708C', secret: '#F59A52' };
  NVS.KIND = KIND;

  /* rings: siblings are ordered by where their parents stand, so ribbons cross as little as possible */
  function layout(g) {
    var tiers = [], pos = {}, up = {};
    g.nodes.forEach(function (n) { (tiers[n.tier] = tiers[n.tier] || []).push(n); });
    g.links.forEach(function (l) { (up[l.b] = up[l.b] || []).push(l.a); });
    tiers = tiers.filter(Boolean);
    tiers.forEach(function (row, t) {
      row.forEach(function (n, i) {
        var x = 0, y = 0;
        (up[n.id] || []).forEach(function (a) { var p = pos[a]; if (p && p.t < t) { x += Math.cos(p.a) * (0.2 + p.r); y += Math.sin(p.a) * (0.2 + p.r); } });
        n._w = x || y ? Math.atan2(y, x) : i * 0.01 + t * 1.3;
      });
      row.sort(function (a, b) { return a._w - b._w; });
      var off = 0, k = row.length, r = k === 1 ? 0 : Math.max(1.12, k * 1.16 / (2 * Math.PI));
      row.forEach(function (n, i) { off += Math.atan2(Math.sin(n._w - i * 2 * Math.PI / k), Math.cos(n._w - i * 2 * Math.PI / k)); });
      off /= k;
      row.forEach(function (n, i) { pos[n.id] = { t: t, a: off + i * 2 * Math.PI / k, r: r }; });
    });
    return { pos: pos, tiers: tiers.length, wide: tiers.reduce(function (m, r) { return Math.max(m, r.length); }, 1), radius: Object.keys(pos).reduce(function (m, k) { return Math.max(m, pos[k].r); }, 0) };
  }

  NVS.still = function (g) {
    var L = layout(g), W = Math.max(5, L.tiers) * 90, H = 300, at = {}, out = '';
    g.nodes.forEach(function (n) { var p = L.pos[n.id]; at[n.id] = [45 + p.t * 90, H / 2 + Math.sin(p.a) * Math.min(120, p.r * 52)]; });
    g.links.forEach(function (l) { var a = at[l.a], b = at[l.b]; if (a && b) out += '<path d="M' + a[0] + ' ' + a[1] + ' C' + (a[0] + 45) + ' ' + a[1] + ' ' + (b[0] - 45) + ' ' + b[1] + ' ' + b[0] + ' ' + b[1] + '" stroke-width="' + (1.5 + l.share * 7).toFixed(1) + '"/>'; });
    var dots = g.nodes.map(function (n) { var p = at[n.id]; return n.kind ? '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="13" fill="' + (n.bad ? '#6b7190' : KIND[n.kind] || KIND.neutral) + '"/>' : '<rect x="' + (p[0] - 17) + '" y="' + (p[1] - 12) + '" width="34" height="24" rx="5"/>'; }).join('');
    return '<svg class="n3-still" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><g class="e">' + out + '</g><g class="n">' + dots + '</g></svg>';
  };

  /* The landing's labelled example: a finished novel (nv-example.json, made from the demo novel by tools/make_example.js)
     with a panel below it: the scene you clicked, and a button per ending that lights the way there. */
  NVS.example = function (host, panel) {
    if (host.__ex) return; host.__ex = true;
    fetch(new URL('nv-example.json', HERE)).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (x) {
      var esc = UI.esc, lit = null, sel = null, by = {}; x.graph.nodes.forEach(function (n) { by[n.id] = n; });
      function share(p) { return p < 1 ? 'under 1%' : Math.round(p) + '%'; }
      function note(n) { return x.ways[n.id] ? share(x.ways[n.id].pct) + ' of readers end here' : n.bad ? 'no test reader got here' : share(n.share * 100) + ' of readers come here'; }
      host.innerHTML = '<div class="n3-turn"><button type="button" class="ui-btn icon" data-n3-go="-1" aria-label="Earlier scenes">' + UI.icon('back') + '</button><button type="button" class="ui-btn icon" data-n3-go="1" aria-label="Later scenes">' + UI.icon('back') + '</button></div>';
      var s = NVS.mount(host, x.graph, { resolve: function (k) { return NVT.img(k); }, note: note, onPick: function (id) { if (x.ways[id]) light(id); else { sel = id; s.select(id); draw(); } } });
      function light(id) { lit = lit === id ? null : id; sel = null; s.select(null); s.route(lit ? x.ways[id].scenes : null); draw(); }
      function draw() {
        var n = by[lit || sel];
        panel.innerHTML = '<p role="status">' + (lit ? '<b>' + esc(n.title) + '</b>: ' + share(x.ways[lit].pct) + ' of test readers end here. The way there takes ' + x.ways[lit].picks + ' picks.'
          : n ? '<b>' + esc(n.name) + '</b>: ' + note(n) + '.' : 'Drag to turn it, click a scene, or light the way to an ending:') + '</p><div class="lx-ends">' +
          Object.keys(x.ways).map(function (id) { return '<button type="button" class="ui-btn sm" data-n3-end="' + esc(id) + '" aria-pressed="' + (lit === id) + '"><i style="background:' + (KIND[by[id].kind] || KIND.neutral) + '"></i>' + esc(by[id].title) + '</button>'; }).join('') + '</div>';
      }
      draw();
      host.addEventListener('click', function (e) { var b = e.target.closest('[data-n3-go]'); if (b) s.move(+b.getAttribute('data-n3-go')); });
      panel.addEventListener('click', function (e) { var b = e.target.closest('[data-n3-end]'); if (b) light(b.getAttribute('data-n3-end')); });
    }).catch(function (e) { console.error('example novel: ' + e.message); host.closest('section').hidden = true; });
  };

  NVS.mount = function (el, graph, o) {
    o = o || {};
    if (!window.ND || !el || !graph || !graph.nodes.length) return null;
    var L = layout(graph), byId = {}, api = {}, sel = o.selected || null, path = null, focus = 0, focusTo = 0, build3 = null;
    graph.nodes.forEach(function (n, i) { byId[n.id] = i; });
    el.classList.add('n3'); el.classList.remove('nd-on', 'n3-long');   // a second mount in the same place starts from the still again
    if (!el.querySelector('.nd-still')) el.insertAdjacentHTML('afterbegin', '<div class="nd-still">' + NVS.still(graph) + '</div>');
    var tip = document.createElement('div');
    tip.className = 'n3-tip'; tip.hidden = true; el.appendChild(tip);

    function build(ctx) {
      var T = ctx.THREE, N = graph.nodes.length, scene = ctx.scene, cam = ctx.camera, V = T.Vector3;
      var STEP = 1.72, spin = -0.35, vel = 0, axisX = true, shown = L.tiers, dist = 12, tmp = new V(), m4 = new T.Matrix4(), q = new T.Quaternion(), one = new V(1, 1, 1);
      ctx.renderer.toneMapping = T.NoToneMapping;
      var hemi = new T.HemisphereLight(0xffffff, 0x8f86d8, 1.7), key = new T.DirectionalLight(0xfff4e2, 2.1), rim = new T.DirectionalLight(0x8fe9df, 0.9);
      key.position.set(4, 7, 8); rim.position.set(-6, -2, -5);
      scene.add(hemi, key, rim);
      var world = new T.Group(); scene.add(world);

      /* ---- one picture sheet for all cards: the scene's picture, its name on a strip; endings get a name plate */
      var cw = N <= 80 ? 256 : N <= 200 ? 160 : 96, ch = cw * 0.75, cols = Math.floor(2048 / cw), sheet = document.createElement('canvas');
      sheet.width = 2048; sheet.height = Math.min(2048, Math.pow(2, Math.ceil(Math.log2(Math.ceil(N / cols) * ch))));
      var pen = sheet.getContext('2d'), tex = new T.CanvasTexture(sheet), pics = {};
      tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());
      function clip(text, w) { if (pen.measureText(text).width <= w) return text; while (text.length > 1 && pen.measureText(text + '…').width > w) text = text.slice(0, -1); return text.trim() + '…'; }
      function cell(n, i) {
        var x = i % cols * cw, y = Math.floor(i / cols) * ch, p = 3, im = pics[n.img];
        pen.save(); pen.beginPath(); pen.rect(x, y, cw, ch); pen.clip();
        if (n.kind) {
          pen.fillStyle = n.bad ? '#3a4061' : '#10163A'; pen.fillRect(x, y, cw, ch);
          pen.fillStyle = n.bad ? '#8b91b3' : KIND[n.kind] || KIND.neutral; pen.fillRect(x, y, cw, ch * 0.07);
          pen.fillStyle = '#fff'; pen.textAlign = 'center'; pen.font = '600 ' + Math.round(cw * 0.112) + 'px Sora, sans-serif';
          pen.fillText(clip(n.title || n.name, cw * 0.9), x + cw / 2, y + ch * 0.27);
        } else {
          pen.fillStyle = '#3c3f86'; pen.fillRect(x, y, cw, ch);
          if (im) { var s = Math.max(cw / im.naturalWidth, ch / im.naturalHeight), iw = im.naturalWidth * s, ih = im.naturalHeight * s; pen.drawImage(im, x + (cw - iw) / 2, y + (ch - ih) * 0.45, iw, ih); }
          if (n.tested === false || n.bad) { pen.fillStyle = 'rgba(11,16,38,.62)'; pen.fillRect(x, y, cw, ch); }
          pen.fillStyle = n.id === graph.start ? '#64D8CB' : 'rgba(11,16,38,.88)'; pen.fillRect(x, y + ch * 0.76, cw, ch * 0.24);
          pen.fillStyle = n.id === graph.start ? '#0B1026' : '#fff'; pen.textAlign = 'left'; pen.font = '600 ' + Math.round(cw * 0.1) + 'px Sora, sans-serif';
          pen.fillText(clip(n.name, cw * 0.88), x + cw * 0.06, y + ch * 0.925);
        }
        pen.restore(); void p;
      }
      function drawSheet() { graph.nodes.forEach(cell); tex.needsUpdate = true; }
      drawSheet();
      var keys = {}; graph.nodes.forEach(function (n) { if (n.img && !n.kind) keys[n.img] = 1; });
      Object.keys(keys).forEach(function (k) {
        var url = o.resolve ? o.resolve(k) : k; if (!url) return;
        var im = new Image(); im.crossOrigin = 'anonymous';
        im.onload = function () { if (!im.naturalWidth) return; pics[k] = im; graph.nodes.forEach(function (n, i) { if (n.img === k) cell(n, i); }); tex.needsUpdate = true; api.redraw(); };
        im.src = url;
      });
      if (document.fonts && document.fonts.load) document.fonts.load('600 20px Sora').then(function () { drawSheet(); api.redraw(); });

      /* ---- frames: rounded slabs (one draw), pictures: one sheet of quads just in front of them */
      var CWD = 1.12, CHT = 0.84;
      function slab(w, h, d, r) {
        var s = new T.Shape(), x = -w / 2, y = -h / 2;
        s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
        var ge = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 4 }); ge.translate(0, 0, -d - 0.02); return ge;
      }
      var frames = new T.InstancedMesh(slab(1, 1, 0.055, 0.05), new T.MeshStandardMaterial({ roughness: 0.42, metalness: 0.05 }), N);
      frames.frustumCulled = false; scene.add(frames);
      var qpos = new Float32Array(N * 12), quv = new Float32Array(N * 8), qi = [];
      graph.nodes.forEach(function (n, i) {
        var u0 = i % cols * cw / sheet.width, v1 = 1 - Math.floor(i / cols) * ch / sheet.height, u1 = u0 + cw / sheet.width, v0 = v1 - ch * (n.kind ? 0.42 : 1) / sheet.height;
        quv.set([u0, v0, u1, v0, u1, v1, u0, v1], i * 8); qi.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
      });
      var qg = new T.BufferGeometry();
      qg.setAttribute('position', new T.BufferAttribute(qpos, 3)); qg.setAttribute('uv', new T.BufferAttribute(quv, 2)); qg.setIndex(qi);
      var quads = new T.Mesh(qg, new T.MeshBasicMaterial({ map: tex })); quads.frustumCulled = false; scene.add(quads);

      /* ---- lanterns: ribbed paper, dark caps, a ring to hang from; they always hang straight */
      var ends = graph.nodes.map(function (n, i) { return n.kind ? i : -1; }).filter(function (i) { return i >= 0; }), E = Math.max(1, ends.length);
      var prof = [], RIB = 44;
      for (var i = 0; i <= RIB; i++) { var f = i / RIB, yy = (f - 0.5) * 0.74; prof.push(new T.Vector2(Math.max(0.13, 0.37 * Math.pow(Math.sin(Math.PI * (0.13 + f * 0.74)), 0.62)) + 0.011 * Math.cos(f * Math.PI * 22), yy)); }
      var bodyG = new T.LatheGeometry(prof, 28), pc = bodyG.attributes.position, col = new Float32Array(pc.count * 3);
      for (i = 0; i < pc.count; i++) { var fy = pc.getY(i) / 0.74 + 0.5, li = 0.7 + 0.34 * Math.sin(Math.PI * Math.min(1, fy * 1.05)) - 0.1 * (0.5 - 0.5 * Math.cos(fy * Math.PI * 22)); col[i * 3] = li; col[i * 3 + 1] = li; col[i * 3 + 2] = li; }
      bodyG.setAttribute('color', new T.BufferAttribute(col, 3));
      var body = new T.InstancedMesh(bodyG, new T.MeshBasicMaterial({ vertexColors: true }), E);
      var capG = new T.CylinderGeometry(0.15, 0.16, 0.07, 20), metal = new T.MeshStandardMaterial({ roughness: 0.35, metalness: 0.5, color: 0x2a2f58 });
      var caps = new T.InstancedMesh(capG, metal, E * 2), tasG = new T.TorusGeometry(0.06, 0.016, 8, 18), tas = new T.InstancedMesh(tasG, metal, E);
      [body, caps, tas].forEach(function (x) { x.frustumCulled = false; x.visible = ends.length > 0; scene.add(x); });

      /* ---- ribbons */
      var ribbonM = new T.MeshStandardMaterial({ roughness: 0.5, metalness: 0.05, vertexColors: true }), ribbons = null, curves = [];
      function place(n, out) { var p = L.pos[n.id]; var along = (p.t - (L.tiers - 1) / 2) * STEP, a = Math.cos(p.a) * p.r, b = Math.sin(p.a) * p.r; return axisX ? out.set(along, a, b) : out.set(a, -along, b); }
      var links = graph.links.filter(function (l) { return byId.hasOwnProperty(l.a) && byId.hasOwnProperty(l.b); });
      function makeCurves() {
        curves = links.map(function (l) {
          var na = graph.nodes[byId[l.a]], nb = graph.nodes[byId[l.b]], a = place(na, new V()), b = place(nb, new V()), fwd = nb.tier > na.tier, ax = axisX ? new V(1, 0, 0) : new V(0, -1, 0);
          a.addScaledVector(ax, axisX ? CWD / 2 : na.kind ? 0.5 : CHT / 2); b.addScaledVector(ax, -(nb.kind ? 0.3 : axisX ? CWD / 2 : CHT / 2)); if (nb.kind) b.y += axisX ? 0.17 : 0;   // ribbons join the cards at their edges
          if (fwd) return new T.CubicBezierCurve3(a, a.clone().addScaledVector(ax, STEP * 0.34), b.clone().addScaledVector(ax, -STEP * 0.34), b);
          var ra = a.clone(), rb = b.clone(); if (axisX) { ra.x = 0; rb.x = 0; } else { ra.y = 0; rb.y = 0; }
          if (ra.length() < 0.3) ra.set(axisX ? 0 : 1, axisX ? 1 : 0, 0); if (rb.length() < 0.3) rb.copy(ra);
          return new T.CubicBezierCurve3(a, a.clone().addScaledVector(ax, 0.9).add(ra.setLength(1.5)), b.clone().addScaledVector(ax, -0.9).add(rb.setLength(1.5)), b);
        });
      }
      var tint = {};
      function colours() {
        var dark = ctx.color('--c-bg', '#EEF0FB').getHSL({}).l < 0.4;
        tint = { dark: dark, link: ctx.color('--c-brand', '#9B8CFF'), idle: new T.Color(dark ? '#46538f' : '#b4b8da'), lit: new T.Color(dark ? '#64D8CB' : '#12998B'), frame: new T.Color(dark ? '#dfe3ff' : '#ffffff'), start: new T.Color('#64D8CB'), off: new T.Color(dark ? '#5a6391' : '#a9aecd') };
        hemi.intensity = dark ? 1.35 : 1.9;
      }
      function inPath(l) { if (!path) return false; for (var k = 0; k + 1 < path.length; k++) if (path[k] === l.a && path[k + 1] === l.b) return true; return false; }
      var walked = links.some(function (l) { return l.share > 0; });   // false: no test readers yet, all ribbons alike
      function makeRibbons() {
        var SEG = links.length > 220 ? 14 : 28, SIDE = 7, pos = [], nor = [], cl = [], idx = [], c, fr, r;
        links.forEach(function (l, li) {
          var on = inPath(l); c = path ? (on ? tint.lit : tint.idle) : l.share > 0 || !walked ? tint.link : tint.idle;
          var back = graph.nodes[byId[l.b]].tier <= graph.nodes[byId[l.a]].tier; r = on ? 0.05 : path ? 0.01 : (walked ? 0.008 + 0.05 * Math.sqrt(l.share) : 0.026) * (back ? 0.42 : 1); if (back && !on) c = c.clone().lerp(tint.idle, 0.55);
          fr = curves[li].computeFrenetFrames(SEG, false); var base = pos.length / 3, p = new V();
          for (var s = 0; s <= SEG; s++) {
            curves[li].getPointAt(s / SEG, p); var nn = fr.normals[s], bb = fr.binormals[s];
            for (var k = 0; k < SIDE; k++) { var an = k / SIDE * Math.PI * 2, x = Math.cos(an), y = Math.sin(an), nx = nn.x * x + bb.x * y, ny = nn.y * x + bb.y * y, nz = nn.z * x + bb.z * y; pos.push(p.x + nx * r, p.y + ny * r, p.z + nz * r); nor.push(nx, ny, nz); cl.push(c.r, c.g, c.b);
              if (s < SEG) { var a = base + s * SIDE + k, b = base + s * SIDE + (k + 1) % SIDE; idx.push(a, a + SIDE, b, b, a + SIDE, b + SIDE); } }
          }
        });
        if (ribbons) { world.remove(ribbons); ribbons.geometry.dispose(); }
        var ge = new T.BufferGeometry(); ge.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); ge.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); ge.setAttribute('color', new T.Float32BufferAttribute(cl, 3)); ge.setIndex(idx);
        ribbons = new T.Mesh(ge, ribbonM); ribbons.frustumCulled = false; ribbonM.side = T.DoubleSide; world.add(ribbons);
      }
      function paint() {
        graph.nodes.forEach(function (n, i) { frames.setColorAt(i, n.id === sel ? tint.lit : path && path.indexOf(n.id) >= 0 ? tint.lit : n.bad || n.tested === false ? tint.off : n.id === graph.start ? tint.start : tint.frame); });
        ends.forEach(function (ni, k) { var n = graph.nodes[ni]; body.setColorAt(k, new T.Color(n.bad ? (tint.dark ? '#4a5078' : '#9a9fbd') : KIND[n.kind] || KIND.neutral)); });
        frames.instanceColor.needsUpdate = true; if (ends.length) body.instanceColor.needsUpdate = true;
      }

      /* ---- test readers walking the story */
      var WALK = links.length ? (ctx.still ? 0 : Math.min(ctx.small ? 14 : 26, 6 + links.length)) : 0, from = {}, walkers = [], beads = new T.InstancedMesh(new T.SphereGeometry(0.062, 12, 10), new T.MeshStandardMaterial({ roughness: 0.3, color: 0x64D8CB, emissive: 0x1f8f82, emissiveIntensity: 0.6 }), Math.max(1, WALK));
      links.forEach(function (l, i) { (from[l.a] = from[l.a] || []).push(i); });
      function choose(id) { var a = (from[id] || []).filter(function (i) { return !path || inPath(links[i]); }), sum = 0; a.forEach(function (i) { sum += links[i].share + 0.004; }); var r = Math.random() * sum; for (var k = 0; k < a.length; k++) { r -= links[a[k]].share + 0.004; if (r <= 0) return a[k]; } return a.length ? a[a.length - 1] : -1; }
      for (i = 0; i < WALK; i++) { var w0 = { l: choose(graph.start), t: Math.random(), wait: 0, v: 0.32 + Math.random() * 0.22 }; for (var hop = i % 5; hop > 0; hop--) { var nx0 = choose(links[w0.l] ? links[w0.l].b : graph.start); if (nx0 >= 0) w0.l = nx0; } walkers.push(w0); }
      beads.frustumCulled = false; beads.visible = WALK > 0; world.add(beads);

      var at = graph.nodes.map(function () { return new V(); }), sc = new V(), right = new V(), upv = new V(), fwdv = new V();
      function arrange(t) {
        world.quaternion.setFromAxisAngle(axisX ? tmp.set(1, 0, 0) : tmp.set(0, 1, 0), spin);
        world.position.set(axisX ? -focus * STEP : 0, axisX ? 0 : focus * STEP, 0);
        q.copy(cam.quaternion); right.set(1, 0, 0).applyQuaternion(q); upv.set(0, 1, 0).applyQuaternion(q); fwdv.set(0, 0, 1).applyQuaternion(q);
        graph.nodes.forEach(function (n, i) {
          var p = place(n, at[i]).applyQuaternion(world.quaternion).add(world.position), big = n.id === sel ? 1.18 : 1, w = CWD * big, h = CHT * big;
          if (n.kind) { h = CHT * 0.42 * big; p.y -= 0.56; }
          m4.compose(p, q, sc.set(w + 0.07, h + 0.07, 1)); frames.setMatrixAt(i, m4);
          for (var k = 0; k < 4; k++) { var sx = (k === 1 || k === 2 ? 0.5 : -0.5) * w, sy = (k > 1 ? 0.5 : -0.5) * h, o3 = i * 12 + k * 3; qpos[o3] = p.x + right.x * sx + upv.x * sy + fwdv.x * 0.012; qpos[o3 + 1] = p.y + right.y * sx + upv.y * sy + fwdv.y * 0.012; qpos[o3 + 2] = p.z + right.z * sx + upv.z * sy + fwdv.z * 0.012; }
          if (n.kind) p.y += 0.56;
        });
        var id = new T.Quaternion();
        ends.forEach(function (ni, k) {
          var p = at[ni], sw = ctx.still ? 0 : Math.sin(t * 0.9 + k * 1.7) * 0.05, big = graph.nodes[ni].id === sel ? 1.15 : 1;
          id.setFromAxisAngle(tmp.set(0, 0, 1), sw);
          m4.compose(tmp.copy(p).add(sc.set(0, 0.17, 0)), id, sc.set(big, big, big)); body.setMatrixAt(k, m4);
          m4.compose(tmp.copy(p).add(sc.set(-Math.sin(sw) * 0.4, 0.17 + 0.39 * big, 0)), id, one); caps.setMatrixAt(k * 2, m4);
          m4.compose(tmp.copy(p).add(sc.set(Math.sin(sw) * 0.4, 0.17 - 0.39 * big, 0)), id, one); caps.setMatrixAt(k * 2 + 1, m4);
          m4.compose(tmp.copy(p).add(sc.set(0, 0.17 + 0.47 * big, 0)), id, one); tas.setMatrixAt(k, m4);
        });
        frames.instanceMatrix.needsUpdate = body.instanceMatrix.needsUpdate = caps.instanceMatrix.needsUpdate = tas.instanceMatrix.needsUpdate = true;
        qg.attributes.position.needsUpdate = true;
      }
      function frameUp(w, h) {
        var asp = w / h, was = axisX; axisX = asp > 1.05;
        if (was !== axisX || !ribbons) { makeCurves(); makeRibbons(); }
        var max = axisX ? Math.max(4, Math.round(asp * 4.6)) : 6;
        shown = Math.min(L.tiers, max);
        var len = (shown - 1) * STEP + 1.5, thick = L.radius * 2 + 1.7, tan = Math.tan(cam.fov * Math.PI / 360);
        var needH = axisX ? thick : len + 0.5, needW = axisX ? len : thick;
        dist = Math.max(needH / 2 / tan, needW / 2 / tan / asp) + L.radius * 0.36 + 0.3;
        cam.position.set(0, axisX ? dist * 0.1 : dist * 0.16, dist); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
        limit(); el.classList.toggle('n3-long', L.tiers > shown); if (o.onLong) o.onLong(L.tiers > shown);
      }
      function limit() { var m = Math.max(0, (L.tiers - shown) / 2); focusTo = Math.max(-m, Math.min(m, focusTo)); if (ctx.still || !placed) { focus = focusTo; placed = true; } }
      api.toTier = function (t) { focusTo = t - (L.tiers - 1) / 2; limit(); api.redraw(); };
      api.shift = function (d) { focusTo += d * Math.max(1, shown - 2); limit(); api.redraw(); };
      if (L.tiers > 5) focusTo = -999;   // a long novel opens at its beginning
      var placed = false;
      api.repaint = function () { paint(); makeRibbons(); api.redraw(); };
      colours(); makeCurves(); makeRibbons(); paint();

      /* ---- turning and pointing */
      var grab = null, moved = 0, ray = new T.Raycaster(), over = null, big = new T.Sphere(new V(), 1e4);
      function hitAt(e) {
        var b = el.getBoundingClientRect(); ray.setFromCamera(new T.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), cam);
        frames.boundingSphere = body.boundingSphere = big;
        var h = ray.intersectObjects(ends.length ? [frames, body] : [frames], false)[0];
        return h ? (h.object === frames ? h.instanceId : ends[h.instanceId]) : -1;
      }
      function down(e) { if (e.target.closest('a,button,input,select')) return; grab = { x: e.clientX, y: e.clientY }; moved = 0; vel = 0; }
      function move(e) {
        if (grab) {
          var d = axisX ? (e.clientY - grab.y) + (e.clientX - grab.x) * 0.5 : e.clientX - grab.x;
          moved += Math.abs(e.clientX - grab.x) + Math.abs(e.clientY - grab.y); grab = { x: e.clientX, y: e.clientY };
          spin += d * 0.0085; vel = d * 0.0085; if (ctx.still) api.redraw(); tip.hidden = true; return;
        }
        if (e.pointerType === 'touch') return;
        var i = hitAt(e); over = i;
        el.style.cursor = i >= 0 ? 'pointer' : 'grab';
        if (i < 0) { tip.hidden = true; return; }
        var n = graph.nodes[i], b = el.getBoundingClientRect();
        tip.textContent = (n.kind ? n.title : n.name) + (o.note ? ' · ' + o.note(n) : '');
        tip.hidden = false; tip.style.left = Math.max(8, Math.min(b.width - tip.offsetWidth - 8, e.clientX - b.left + 14)) + 'px'; tip.style.top = Math.max(8, e.clientY - b.top - 40) + 'px';
      }
      function up() { grab = null; }
      function leave() { over = null; tip.hidden = true; }
      function swallow(e) { if (moved > 8 && !e.target.closest('a,button')) { e.stopImmediatePropagation(); e.preventDefault(); } moved = 0; }
      el.addEventListener('pointerdown', down); window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', leave); el.addEventListener('click', swallow, true);
      function gate(e) { if (grab || el.contains(e.target)) move(e); }
      window.removeEventListener('pointermove', move); window.addEventListener('pointermove', gate);
      var skin = new MutationObserver(function () { colours(); paint(); makeRibbons(); api.redraw(); });
      skin.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      frames.boundingSphere = body.boundingSphere = big;
      ctx.pickables.push(frames); if (ends.length) ctx.pickables.push(body);

      build3 = true;
      return {
        frame: function (t, dt) {
          if (!ctx.still) {
            if (!grab) { vel *= Math.pow(0.05, dt); spin += vel * (dt * 60) * 0.6 + (over != null && over >= 0 ? 0 : dt * 0.055); }
            focus += (focusTo - focus) * Math.min(1, dt * 4);
          }
          if (WALK) {
            walkers.forEach(function (w, i) {
              if (w.l < 0) { w.wait -= dt; if (w.wait <= 0) { w.l = choose(graph.start); w.t = 0; } }
              else { w.t += dt * w.v; if (w.t >= 1) { w.l = choose(links[w.l].b); w.t = 0; w.hops = (w.hops || 0) + 1; if (w.l < 0 || w.hops > 60) { w.l = -1; w.hops = 0; w.wait = 0.5 + Math.random() * 2; } } }
              if (w.l >= 0) { curves[w.l].getPoint(w.t, tmp); var r = 1; m4.makeScale(r, r, r).setPosition(tmp); } else m4.makeScale(0, 0, 0);
              beads.setMatrixAt(i, m4);
            });
            beads.instanceMatrix.needsUpdate = true;
          }
          arrange(t);
        },
        pick: function (obj, hit) { var i = obj === frames ? hit.instanceId : ends[hit.instanceId]; if (i >= 0 && o.onPick) o.onPick(graph.nodes[i].id); },
        resize: frameUp,
        dispose: function () {
          skin.disconnect(); window.removeEventListener('pointermove', gate); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
          el.removeEventListener('pointerdown', down); el.removeEventListener('pointerleave', leave); el.removeEventListener('click', swallow, true);
          [frames, body, caps, tas, beads].forEach(function (x) { x.dispose(); }); tip.remove(); build3 = null;
        }
      };
    }
    var h = null;
    api.redraw = function () { if (h) h.redraw(); };
    h = window.ND.stage(el, { fov: 30, camera: [0, 1, 12], look: [0, 0, 0], build: build });
    return {
      select: function (id) { sel = id; if (build3) { api.repaint(); if (id && L.pos[id]) api.toTier(L.pos[id].t); } },
      route: function (ids) { path = ids && ids.length ? ids : null; if (build3) api.repaint(); },
      move: function (d) { if (build3) api.shift(d); },
      dispose: function () { if (h) h.dispose(); tip.remove(); }
    };
  };
})();
