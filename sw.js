// Service worker : garde le jeu disponible hors ligne. Les appels au serveur (comptes, parties) ne sont jamais mis en cache.
const CACHE = 'poule-party-v22';
const ASSETS = ['./', './index.html', './css/style.css', './manifest.webmanifest', './js/config.js', './js/vendor/supabase.js', './js/cards.js', './js/game.js', './js/decks.js', './js/ui.js', './js/audio-synth.js', './js/audio.js', './js/settings.js', './js/board.js', './js/session-local.js', './js/supa.js', './js/auth.js', './js/online.js', './js/admin.js', './js/collection.js', './js/shop.js', './js/social.js', './js/tutorial.js', './js/app.js',
  ...['baloo-2-latin-600-normal', 'baloo-2-latin-800-normal', 'nunito-latin-600-normal', 'nunito-latin-800-normal'].map((f) => `./fonts/${f}.woff2`),
  ...['oeuf', 'oeuf_or', 'poussin', 'poussin_or', 'poussin_cuistot', 'pouss_infiltre', 'poule', 'poule_rousse', 'poule_or', 'poule_espion', 'poule_epique', 'usine', 'usine_rouge', 'nugget', 'boite', 'ble', 'dos', 'oeuf_pirate', 'poussin_pirate', 'poule_pirate', 'oeuf_kraken', 'poussin_requin', 'poule_megalodon', 'coffre_tresor', 'navire'].map((i) => `./assets/cards/${i}.png`), './assets/boosters/collection_1.png', './assets/boosters/pirates.png', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // serveur Supabase : toujours en direct
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
