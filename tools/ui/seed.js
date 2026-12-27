/* For screenshots of member pages: sign up a fresh account, copy the longest example novel into it, publish it, open a
   beta link and pin a few notes. Resolves to window.SEED = {key: address} (New Dawn's nd.py check --member "key,..."). */
(async function () {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, what, ms) {
    const end = Date.now() + (ms || 30000);
    while (Date.now() < end) { try { const v = fn(); if (v) return v; } catch (e) {} await sleep(150); }
    throw new Error('timed out waiting for: ' + what);
  }
  const $ = (s) => document.querySelector(s), $$ = (s) => Array.from(document.querySelectorAll(s));
  function type(input, value) {
    input.focus(); input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  try {
    if (location.hash !== '#auth/signup') window.UI_READY = false;
    location.hash = '#auth/signup';
    await until(() => window.UI_READY && $$('.au-card input').length >= 3, 'sign-up');
    const inputs = $$('.au-card input[type=text], .au-card input[type=email], .au-card input[type=password]');
    type(inputs[0], 'Sam Rivera'); type(inputs[1], 'shots' + Date.now() + '@example.com'); type(inputs[2], 'Hb-' + Math.random().toString(36).slice(2) + '-Kq7');
    const tick = $('.au-card input[type=checkbox]'); if (tick && !tick.checked) tick.click();
    $$('.anvil-role-btn-block button').find((b) => /Create account/.test(b.textContent)).click();
    await until(() => location.hash.length > 1 && !/^#auth/.test(location.hash) && window.UI_READY, 'the first page after sign-up', 60000);
    const lib = await UI.api('library'), lantern = lib.stories.find((x) => /Lantern Night/.test(x.title)) || lib.stories[0];
    const src = (await UI.api('get_play', lantern.slug, false)).data;
    const id = (await UI.api('create_story', 'Lantern Night, my version', 'blank', 'auto')).story.id;
    src.settings.embed = true; src.settings.depth = true; src.settings.orientation = 'auto';
    await UI.api('save_story', id, src);
    await UI.api('update_story_meta', id, { title: 'Lantern Night, my version', blurb: 'One festival night, over and over, until you get it right.', genre: lantern.genre, rating: 'Everyone', tags: ['festival', 'loop'], cover: lantern.cover });
    const slug = (await UI.api('publish_story', id, 'unlisted', src)).story.slug;
    await UI.api('beta_link', id, 'open', 'Does the second night feel different enough? Where did you want to stop?');
    const token = (await UI.api('beta_state', id)).beta.token;
    const says = []; src.scenes.forEach((s) => s.steps.forEach((x) => { if (x.t === 'say') says.push({ scene: s.id, k: x.k, line: NV.plain(x.text, {}) }); }));
    const notes = [['confusing', 'I did not know who was talking here.', 'Mika', 6], ['love', 'This line got me. Please keep it.', '', 24], ['typo', 'There is a word missing, I think.', 'Jonas', 60]];
    for (const n of notes) await UI.api('beta_note', token, Object.assign({ kind: n[0], text: n[1], name: n[2] }, says[n[3] % says.length]));
    // two testers on the way, a translation with gaps, moods, two episodes, a jam
    for (const [who, i, end] of [['Mika', 30, ''], ['Jonas', 31, ''], ['', 200, src.scenes.find((s) => s.ending).id]]) await UI.api('beta_progress', token, NVK.randomId(), Object.assign({ name: who, lines: i, ending: end }, says[i % says.length]));
    const st = await UI.api('get_story', id), D = st.data, U = NVL.units(D), fr = {};
    U.slice(0, 40).forEach((u, i) => { if (i % 7) fr[u.key] = [u.text.length > 90 ? u.text + ' ' + u.text + ' ' + u.text : 'Fr. ' + u.text, i % 11 ? NVL.fp(u.text) : 'old']; });
    D.langs = [{ code: 'fr', name: 'Français', title: 'Nuit des lanternes', on: true, lines: fr }];
    const cast = D.chars.filter((c) => c.poses.length); D.moods = ['neutral', 'happy', 'sad', 'tired'];
    const deep = D.scenes.filter((s) => !s.ending && s.id !== D.start)[Math.floor(D.scenes.length / 2)]; D.episodes = [{ scene: deep.id, title: 'The second night' }]; D.settings.released = 1;
    await UI.api('publish_story', id, 'unlisted', D, st.rev);
    const jam = (await UI.api('jam_create', 'Rainy weekend jam', 'A door that should be closed', null)).jam.code;
    const at = '#edit/' + encodeURIComponent(id) + '/';
    window.SEED = { studio: '#studio', map: at + 'map', write: at + 'write/' + encodeURIComponent(src.start), routes: at + 'routes', notes: at + 'notes', text: at + 'text', cast: at + 'cast', release: at + 'release', jam: '#jam/' + jam, jams: '#jam', settings: at + 'settings', beta: '#beta/' + token, play: '#play/' + slug, own: slug, id: id };
    return window.SEED;
  } catch (e) {
    return { error: String(e && e.message || e) };
  }
})();
