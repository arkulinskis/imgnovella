/* nv-embed.js: starts the player on the embeddable page (server_code/Embed.py). The novel is JSON in #nv-data. */
(function () {
  'use strict';
  var D = JSON.parse(document.getElementById('nv-data').textContent);
  function url(key) {
    if (/^demo:[a-z0-9-]+$/.test(key || '')) return D.app + '/_/theme/demo-' + key.slice(5) + '.svg';
    if (/^i[0-9a-f]+$/.test(key || '')) return D.api + '/img?k=' + key;
    if (/^a[0-9a-f]+$/.test(key || '')) return D.api + '/audio?k=' + key;
    return '';
  }
  var sent = {};
  function count(what) {   // totals for the creator, once per page view; a failed count must never disturb the story
    if (sent[what]) return;
    sent[what] = 1;
    fetch(D.api + '/embed-count/' + D.slug + '/' + what, { method: 'POST', keepalive: true, credentials: 'omit' }).catch(function (e) { console.warn('embed count: ' + e.message); });
  }
  NV.mount(document.getElementById('nv'), D.story, { resolve: url, storageKey: D.slug, meta: { title: D.title, author: D.author }, branding: true,
    onStart: function () { count('starts'); }, onEnding: function () { count('endings'); } });
})();
