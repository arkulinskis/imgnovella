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
  NV.mount(document.getElementById('nv'), D.story, { resolve: url, storageKey: D.slug, meta: { title: D.title, author: D.author }, branding: true });
})();
