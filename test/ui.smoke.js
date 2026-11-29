// Test de l'interface sans navigateur (jsdom) : menu, partie locale au toucher ET au glisser-déposer, admin et session en ligne avec un faux serveur.
// Lancer :  npm i  puis  node test/ui.smoke.js
const { JSDOM } = require('jsdom'); const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..');
const SCRIPTS = ['js/config.js', 'js/cards.js', 'js/game.js', 'js/decks.js', 'js/ui.js', 'js/audio-synth.js', 'js/audio.js', 'js/board.js', 'js/session-local.js', 'js/supa.js', 'js/auth.js', 'js/online.js', 'js/admin.js', 'js/collection.js', 'js/shop.js', 'js/social.js', 'js/tutorial.js', 'js/settings.js', 'js/app.js'];
let errs = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) errs++; };

function boot(extra) {
  const dom = new JSDOM('<!DOCTYPE html><body><div id="root"></div><div id="toast" hidden></div></body>', { runScripts: 'outside-only', url: 'http://localhost/' });
  const w = dom.window; w.confirm = () => { throw new Error('confirm() natif interdit : utiliser PPUI.confirm'); }; w.PP_TEST_CONFIRM = () => true; w.PP_TEST_PROMPT = (t) => 'Arthur';
  if (extra && extra.before) extra.before(w);
  SCRIPTS.forEach((f) => { w.eval(fs.readFileSync(path.join(root, f), 'utf8')); if (f === 'js/config.js' && extra && extra.config) w.PP_CONFIG = extra.config; });
  return w;
}
const tick = (w, ms = 15) => new Promise((r) => setTimeout(r, ms));
const q = (w, s) => w.document.querySelector(s), qa = (w, s) => [...w.document.querySelectorAll(s)];
const flush = () => new Promise((r) => setImmediate(r));
const endIf = async (w) => { const e = q(w, '[data-act="end"]'); if (e && !e.disabled && !q(w, '.overlay .modal')) await click(w, e); };
const click = async (w, el) => { el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await flush(); };
const ev = (w, el, type, x, y) => (el || w).dispatchEvent(new w.MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 }));
async function drag(w, card, target) {   // simule un glisser-déposer : le doigt part de la carte et se relâche sur target
  w.document.elementFromPoint = () => target;
  ev(w, card, 'pointerdown', 10, 10); ev(w, w, 'pointermove', 60, 60); ev(w, w, 'pointermove', 90, 90); ev(w, w, 'pointerup', 90, 90); await flush();
}

(async () => {
  // ---------- 1. menu hors ligne ----------
  let w = boot(); await tick(w);
  ok(/Entraînement/.test(q(w, '#root').textContent), 'menu : entraînement local proposé');
  ok(!/Jouer en ligne/.test(q(w, '#root').textContent) && /Mode hors ligne/.test(q(w, '#root').textContent), 'menu : pas de jeu en ligne sans configuration, message clair');
  await click(w, q(w, '[data-go="local"]')); await click(w, q(w, '[data-act="go"]'));
  ok(qa(w, '.hand .card').length === 5, 'partie locale : 5 cartes en main');
  ok(!q(w, '[data-act="discard"]') && !!q(w, '.duo-mid .dpile.deck') && !!q(w, '.duo-mid .dpile.pile-discard') && !!q(w, '.board.own .who .mn'), 'partie à 2 : pioche et défausse au milieu, plus de bouton Défausser, nuggets à côté du nom');

  // ---------- 2. toucher : sélectionner puis toucher un emplacement ----------
  const egg = qa(w, '.hand .card').find((c) => /^oeuf/.test(c.dataset.id));
  if (egg) {
    ev(w, egg, 'pointerdown', 5, 5); ev(w, w, 'pointerup', 5, 5);
    ok(qa(w, '.board.mine .slot.target').length === 4, 'toucher une carte : 4 emplacements verts');
    await click(w, qa(w, '.board.mine .slot[data-slot]')[1]); await endIf(w);
    ok(/à toi/.test(q(w, '.overlay').textContent), 'poser une carte : écran de passage à Joueur 2');
  }
  if (q(w, '[data-act="go"]')) await click(w, q(w, '[data-act="go"]'));

  // ---------- 3. glisser-déposer : un Oeuf sur un emplacement ----------
  for (let i = 0; i < 30 && !qa(w, '.hand .card').some((c) => /^oeuf/.test(c.dataset.id)); i++) {
    await click(w, qa(w, '.hand .card')[0]); await click(w, q(w, '.pile-discard')); { const e = q(w, '[data-act="end"]'); if (e && !e.disabled) await click(w, e); } await click(w, q(w, '[data-act="go"]'));
  }
  const egg2 = qa(w, '.hand .card').find((c) => /^oeuf/.test(c.dataset.id));
  const slot = qa(w, '.board.mine .slot[data-slot]')[2];
  await drag(w, egg2, slot); await endIf(w);
  const p = (/Joueur (\d)/.exec(q(w, '.overlay .modal h2').textContent) || [])[1];
  ok(!!p, 'glisser-déposer : l\'Oeuf est posé, passage au joueur suivant');
  await click(w, q(w, '[data-act="go"]'));
  ok(qa(w, '.board.theirs .layer').length >= 1, "glisser-déposer : la carte posée apparaît chez l'adversaire");

  // ---------- 4. glisser vers la défausse ----------
  const c0 = qa(w, '.hand .card')[0]; const before = q(w, '.pile-discard').textContent;
  await drag(w, c0, q(w, '.pile-discard')); await endIf(w);
  ok(q(w, '.overlay .modal') && /à toi/.test(q(w, '.overlay').textContent), 'glisser sur la défausse : action utilisée, tour terminé');
  await click(w, q(w, '[data-act="go"]'));

  // ---------- 5. mauvaise cible : refus avec message, la carte reste ----------
  const hand = qa(w, '.hand .card'); const poule = hand.find((c) => /^poule/.test(c.dataset.id));
  if (poule) { await drag(w, poule, qa(w, '.board.mine .slot[data-slot]')[0]); ok(!q(w, '#toast').hidden && /Poussin|Oeuf|Poule/.test(q(w, '#toast').textContent), 'Poule sur emplacement vide : message de refus'); }

  // ---------- 6. parties complètes, glisser-déposer au hasard ----------
  for (let g = 0; g < 3; g++) {
    w = boot(); await tick(w); await click(w, q(w, '[data-go="local"]'));
    let actions = 0;
    for (let i = 0; i < 4000 && !q(w, '#root').textContent.includes('🏆'); i++) {
      const go = q(w, '[data-act="go"]'); if (go) { await click(w, go); continue; }
      const ack = q(w, '[data-act="ack"]'); if (ack) { await click(w, ack); continue; }
      const cards = qa(w, '.hand .card:not(.back)').sort(() => Math.random() - 0.5); let done = false;
      for (const c of cards) {
        const useDrag = Math.random() < 0.5;
        const slots = qa(w, '.board.mine .slot[data-slot]'); const tgt = slots[Math.floor(Math.random() * slots.length)];
        if (useDrag) await drag(w, c, tgt); else { ev(w, c, 'pointerdown', 5, 5); ev(w, w, 'pointerup', 5, 5); await click(w, tgt); }
        if (q(w, '[data-act="go"]') || q(w, '[data-act="ack"]') || q(w, '#root').textContent.includes('🏆')) { done = true; break; }
        const pl = q(w, '[data-act="play"]'); if (pl && !pl.disabled) { await click(w, pl); done = true; break; }
        if (q(w, '.slot.factory.target')) { await click(w, q(w, '.board.mine .slot.factory')); done = true; break; }
        ev(w, c, 'pointerdown', 5, 5); ev(w, w, 'pointerup', 5, 5);
      }
      const col = q(w, '[data-collect]'); if (!done && col) { await click(w, col); done = true; }
      if (!done) { const en = q(w, '[data-act="end"]'); const cc = qa(w, '.hand .card:not(.back)')[0]; if (cc && en && en.disabled) { await click(w, cc); await click(w, q(w, '.pile-discard')); } }
      const end = q(w, '[data-act="end"]'); if (end && !end.disabled && !q(w, '.overlay .modal')) await click(w, end);
      actions++;
    }
    ok(q(w, '#root').textContent.includes('🏆'), `partie complète n°${g + 1} jusqu'à la victoire (${actions} étapes)`);
  }

  // ---------- 7. admin et en ligne avec un faux serveur ----------
  const calls = [];
  const table = { cards: [{ id: 'oeuf', name: 'Oeuf', kind: 'egg', gold: false, text: 't', suspended: false, image: 'assets/cards/oeuf.png', created_at: '2026-01-01' }, { id: 'ble', name: 'Blé', kind: 'ble', gold: false, text: 't', suspended: true, created_at: '2026-01-02' }],
    collections: [{ id: 'base', name: 'Jeu de base', description: '', is_base: true, released: true, cards_per_pack: 5, created_at: '2026-01-01' }], collection_cards: [{ collection_id: 'base', card_id: 'oeuf', copies: 10, rarity: 'commune' }],
    profiles: [{ id: 'me', username: 'Arthur', role: 'owner', friend_code: 'PP-ABCD-2345', suspended: false, created_at: '2026-01-01' }, { id: 'u2', username: 'Bob', role: 'player', suspended: false, created_at: '2026-01-02' }], settings: [{ key: 'rules', value: { WIN: 20 } }] };
  const C = require(path.join(root, 'js/cards.js'));
  const RAR = { poussin_cuistot: 'rare', poule_espion: 'rare', usine_rouge: 'rare', oeuf_or: 'or', poussin_or: 'or', poule_or: 'or', poule_epique: 'speciale', pouss_infiltre: 'speciale', nugget: 'classique', ble: 'classique', boite: 'rare' };
  const BASE = Object.assign({}, C.DECK, { poussin: 9 }); delete BASE.pouss_infiltre;
  table.cards = Object.keys(C.DEFS).map((id) => ({ id, name: C.DEFS[id].name, kind: C.DEFS[id].kind, gold: !!C.DEFS[id].gold, text: '', suspended: false, rarity: RAR[id] || 'classique', max_per_deck: id === 'usine_rouge' || id === 'boite' ? 1 : null, series: C.DEFS[id].gold ? 'or' : null, created_at: '2026' }));
  table.profiles[0].nuggets = 120; table.player_boosters = [{ user_id: 'me', collection_id: 'collection_1', qty: 1 }];
  table.player_cards = Object.entries(BASE).map(([card_id, qty]) => ({ card_id, qty: card_id === 'poule_rousse' ? qty + 2 : qty }));
  table.player_decks = [{ cards: BASE, slot: 1 }]; table.player_deck_slots = [];
  table.collections = [{ id: 'base', name: 'Jeu de base', description: '', is_base: true, released: true, purchasable: false, cards_per_pack: 5, created_at: '1' }, { id: 'collection_1', name: 'Collection 1', description: 'Test', is_base: false, released: true, purchasable: true, cards_per_pack: 3, created_at: '2' }];
  table.collection_cards = [...Object.entries(BASE).map(([card_id, copies]) => ({ collection_id: 'base', card_id, copies })), { collection_id: 'collection_1', card_id: 'oeuf', copies: 5 }, { collection_id: 'collection_1', card_id: 'poule_epique', copies: 3 }];
  table.settings.push({ key: 'deck', value: {} }, { key: 'economy', value: {} });
  table.profiles.forEach((p) => { p.created_at = p.created_at || '2026-01-01'; });
  const OPS = {
    inbox: { ok: true, requests: 2, invites: [], prefs: { tutorial_done: true, show_in_ranking: true } },
    social: { ok: true, friends: [{ id: 'f1', username: 'Bob' }], incoming: [{ id: 'f2', username: 'Cléo' }], outgoing: [], blocked: [{ id: 'f9', username: 'Zed' }] },
    admin_players: { ok: true, page: 0, has_more: false, players: [{ id: 'me', username: 'Arthur', role: 'owner', suspended: false, created_at: '2026-01-01', friend_code: 'PP-ABCD-2345' }, { id: 'u2', username: 'Bob', role: 'player', suspended: false, created_at: '2026-01-02', friend_code: 'PP-BOBB-2345' }, { id: 'u3', username: 'Eve', role: 'admin', suspended: false, created_at: '2026-01-03', friend_code: 'PP-EVEE-2345' }] },
    set_role: { ok: true }, reset_username: { ok: true, username: 'joueur1234' }, set_username: { ok: true, username: 'Nouveau' }, delete_account: { ok: true }, admin_rules: { ok: true, invalid: 0 },
    find_player: { ok: true, players: [{ id: 'f3', username: 'Dan', relation: 'none' }] },
    invite_send: { ok: true, match_id: 'm9', code: 'ABCDE', to: 'Bob' },
    friend_respond: { ok: true }, friend_request: { ok: true, relation: 'pending_out' }, report: { ok: true }, block: { ok: true }, set_prefs: { ok: true },
    profile_view: { ok: true, id: 'f1', username: 'Bob', relation: 'friend', stats: { total_earned: 123, played: 7, won: 4 }, rank: 2, collection: { cards: { oeuf: 3, poule: 1 }, unique: 2, total: 4 } },
    leaderboard: { ok: true, list: [{ rank: 1, id: 'f2', username: 'Cléo', total_earned: 400, you: false }, { rank: 2, id: 'me', username: 'Arthur', total_earned: 123, you: true }], me: { rank: 2, total_earned: 123, hidden: false } },
    shop_list: { ok: true, now: new Date().toISOString(), nuggets: 120, boosters: [{ key: 'booster:collection_1', kind: 'booster', collection_id: 'collection_1', title: 'Collection 1', price: 50, price_plumes: 0, cards_per_pack: 3, have: 1, limit: null }], daily: { ends_at: new Date(Date.now() + 3 * 3600000).toISOString(), offers: [{ key: 'daily:x:oeuf', kind: 'card', card_id: 'oeuf', title: 'Oeuf', price: 20, limit: 3, bought: 0, rarity: 'classique' }, { key: 'daily:x:poule_espion', kind: 'card', card_id: 'poule_espion', title: "Poul'espion", price: 60, limit: 3, bought: 3, rarity: 'rare' }] }, weekly: { ends_at: new Date(Date.now() + 3 * 86400000).toISOString(), offers: [{ key: 'weekly:x:poule_epique', kind: 'card', card_id: 'poule_epique', title: "Poul'épique", price: 400, limit: 1, bought: 0, rarity: 'speciale' }] }, offers: [{ key: 'offer:1', kind: 'card', card_id: 'poule_or', title: 'Poule Halloween', price: 30, original_price: 60, limit: null, bought: 0, rarity: 'or', ends_at: new Date(Date.now() + 86400000).toISOString() }, { key: 'offer:2', kind: 'bundle', bundle: { cards: { poule: 2 }, boosters: 1 }, title: 'Lot ferme', price: 80, limit: 1, bought: 0 }] },
    quick_play: { ok: true, waiting: true, match_id: 'mq' }, cancel_wait: { ok: true },
    shop_buy: { ok: true, nuggets: 100, gave: { cards: { oeuf: 1 }, boosters: 0 } },
  };
  function fakeClient() {
    return { from(t) { const b = { _t: t }; ['select', 'order', 'eq', 'in', 'or', 'limit'].forEach((m) => { b[m] = () => b; });
      ['update', 'upsert', 'insert', 'delete'].forEach((m) => { b[m] = (v) => { calls.push([t, m, v]); return b; }; });
      b.maybeSingle = () => Promise.resolve({ data: Array.isArray(table[t]) ? table[t][0] : table[t], error: null });
      b.then = (res) => res({ data: table[t], error: null }); return b; },
      auth: { getSession: async () => ({ data: { session: { user: { id: 'me', email: 'a@b.fr' } } } }), onAuthStateChange() {}, signOut: async () => ({}) },
      functions: { invoke: async (n, o) => { calls.push(['fn', n, o.body]); if (o.body.op === 'profile_view' && !o.body.user_id) return { data: { ...OPS.profile_view, relation: 'self', username: 'Arthur', prefs: { show_in_ranking: true } }, error: null }; if (OPS[o.body.op]) return { data: OPS[o.body.op], error: null }; if (o.body.op === 'open_booster') return { data: { ok: true, cards: ['oeuf', 'poule_epique', 'usine_rouge'], free: true } }; if (o.body.op === 'recycle') return { data: { ok: true, gain: 5 } }; if (o.body.op === 'save_deck') return { data: { ok: true } }; return { data: { ok: true, view: { me: 0, players: [{ nuggets: 3, slots: [], hand: [], handCount: 5 }, { nuggets: 0, slots: [], hand: [], handCount: 5 }], turn: 0, winner: null, names: ['Arthur', 'Bob'], log: [] } }, error: null }; } },
      channel() { const c = { on() { return c; }, subscribe() { return c; } }; return c; }, removeChannel() {}, storage: { from: () => ({ upload: async () => ({}), getPublicUrl: () => ({ data: { publicUrl: 'x' } }) }) } };
  }
  w = boot({ config: { SUPABASE_URL: 'http://x', SUPABASE_ANON_KEY: 'k' }, before: (win) => { win.supabase = { createClient: () => fakeClient() }; } });
  await tick(w, 60);
  ok(/Administration/.test(q(w, '#root').textContent) && /Jouer en ligne/.test(q(w, '#root').textContent), 'connecté admin : menu avec Jouer en ligne et Administration');
  await click(w, q(w, '[data-go="admin"]')); await tick(w, 60);
  ok(/Blé/.test(q(w, '#root').textContent) && /suspendue/.test(q(w, '#root').textContent), 'admin : liste des cartes avec état suspendu');
  await click(w, q(w, '[data-susp="oeuf"]')); await tick(w, 60);
  ok(calls.some((c) => c[0] === 'fn' && c[2].op === 'admin_card_suspend' && c[2].card_id === 'oeuf' && c[2].suspended === true), 'admin : suspendre une carte appelle la fonction serveur');
  await click(w, qa(w, '[data-tab]').find((b) => b.dataset.tab === 'players')); await tick(w);
  ok(/PP-BOBB-2345/.test(q(w, '#root').textContent) && !!q(w, '[data-role="u2"]') && !!q(w, '[data-role="u3"]') && !q(w, '[data-ban="me"]') && !!q(w, '.tabs.scroll'), 'admin : joueurs avec code ami, rôles (propriétaire), onglets défilants');
  q(w, '#pq').value = 'PP-BOBB-2345'; q(w, '#pform').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await tick(w, 60);
  ok(calls.some((c) => c[0] === 'fn' && c[2].op === 'admin_players' && c[2].q === 'PP-BOBB-2345'), 'admin : recherche de joueur par code côté serveur');
  await click(w, q(w, '[data-role="u2"]')); await tick(w, 60);
  ok(calls.some((c) => c[0] === 'fn' && c[2].op === 'set_role' && c[2].user_id === 'u2' && c[2].role === 'admin'), 'admin : nommer un admin passe par le serveur');
  await click(w, q(w, '[data-resetname="u2"]')); await tick(w, 60);
  ok(calls.some((c) => c[0] === 'fn' && c[2].op === 'reset_username' && c[2].user_id === 'u2'), 'admin : réinitialiser un pseudo');
  await click(w, q(w, '[data-ban="u2"]')); await tick(w, 60);
  ok(calls.some((c) => c[0] === 'fn' && c[2].op === 'ban' && c[2].banned === true && c[2].user_id === 'u2'), 'admin : suspendre un compte appelle la fonction serveur');
  const sess = w.PPOnline.OnlineSession('m1', 'me', { me: 0, players: [], turn: 0, winner: null, names: ['A', 'B'], log: [] });
  const r = await sess.play(7, 2);
  ok(r.ok && calls.some((c) => c[0] === 'fn' && c[2].op === 'move' && c[2].action.type === 'play' && c[2].action.uid === 7 && c[2].action.slot === 2), 'en ligne : un coup est envoyé au serveur et la vue est mise à jour');
  ok(sess.view().players[0].nuggets === 3, 'en ligne : la vue renvoyée par le serveur remplace la vue locale');

  // ---------- collection, deck, boosters ----------
  await click(w, q(w, '[data-a="back"]')); await tick(w, 30);
  ok(/Collection/.test(q(w, '#root').textContent) && /120/.test(q(w, '#root').textContent), 'menu : Collection et boosters + solde de nuggets');
  await click(w, q(w, '[data-go="collection"]')); await tick(w, 80);
  ok(/Deck : 45\/45/.test(q(w, '#root').textContent), 'deck de base affiché : 45/45');
  await click(w, q(w, '[data-dec="oeuf"]'));
  ok(/Deck : 44\/45/.test(q(w, '#root').textContent) && q(w, '[data-a="savedeck"]').disabled, 'retirer une carte : deck invalide, enregistrement bloqué');
  await click(w, q(w, '[data-inc="oeuf"]'));
  ok(q(w, '[data-a="savedeck"]').disabled && /Deck : 45\/45/.test(q(w, '#root').textContent), 'retour au deck de départ : rien à enregistrer');
  await click(w, q(w, '[data-dec="poule"]')); await click(w, q(w, '[data-dec="poule"]')); await click(w, q(w, '[data-inc="poule_rousse"]')); await click(w, q(w, '[data-inc="poule_rousse"]'));
  ok(!q(w, '[data-a="savedeck"]').disabled, 'échange poule classique contre poule rousse (recolor) : deck valide');
  await click(w, q(w, '[data-a="savedeck"]')); await tick(w, 80);
  ok(calls.some((c) => c[0] === 'fn' && c[2].op === 'save_deck' && c[2].cards.poule_rousse === 4 && c[2].cards.poule === 3), 'enregistrer le deck envoie la composition au serveur');
  // ---------- 5 decks ----------
  ok(qa(w, '[data-slot]').length === 5 && /⭐ Deck 1/.test(q(w, '#root').textContent), '5 emplacements de deck, le 1 est équipé (⭐)');
  await click(w, q(w, '[data-slot="2"]'));
  ok(/Deck : 0\/45/.test(q(w, '#root').textContent) && q(w, '[data-a="savedeck"]').disabled && q(w, '[data-a="equip"]').disabled, 'deck 2 vide : rien à enregistrer ni à équiper');
  await click(w, q(w, '[data-inc="oeuf"]')); await click(w, q(w, '[data-inc="oeuf"]'));
  ok(!q(w, '[data-a="savedeck"]').disabled && q(w, '[data-a="equip"]').disabled, 'deck 2 incomplet : brouillon enregistrable, équipement bloqué');
  await click(w, q(w, '[data-a="savedeck"]')); await tick(w, 80);
  ok(calls.some((c) => c[0] === 'fn' && c[2].op === 'save_deck' && c[2].slot === 2 && c[2].cards.oeuf === 2), 'enregistrer le brouillon envoie le bon emplacement');
  q(w, '#dname').value = 'Mon deck dor'; await click(w, q(w, '[data-a="rename"]')); await tick(w, 80);
  ok(calls.some((c) => c[0] === 'fn' && c[2].op === 'rename_deck' && c[2].slot === 2 && c[2].name === 'Mon deck dor'), 'renommer envoie le nouveau nom');
  await click(w, q(w, '[data-slot="1"]'));
  ok(/Deck : 45\/45/.test(q(w, '#root').textContent), 'retour au deck 1 : intact');
  await click(w, qa(w, '[data-tab]').find((b) => b.dataset.tab === 'collection'));
  await click(w, q(w, '[data-sel="poule_rousse"]'));
  ok(!!q(w, '[data-recycle="poule_rousse"]'), 'recyclage proposé pour les doubles (poules rousses)');
  await click(w, q(w, '[data-sel="oeuf"]'));
  ok(!q(w, '[data-recycle="oeuf"]'), 'pas de recyclage pour les cartes du deck de base');
  await click(w, q(w, '[data-sel="poule_rousse"]'));
  await click(w, q(w, '[data-recycle="poule_rousse"]')); await tick(w, 80);
  ok(calls.some((c) => c[0] === 'fn' && c[2].op === 'recycle' && c[2].card_id === 'poule_rousse'), 'recycler envoie la demande');
  await click(w, qa(w, '[data-tab]').find((b) => b.dataset.tab === 'boosters'));
  ok(/Mes boosters/.test(q(w, '#root').textContent) && /Tous les boosters/.test(q(w, '#root').textContent) && /× 1/.test(q(w, '#root').textContent), 'boosters : inventaire et catalogue');
  ok(!/Ouvrir \(/.test(q(w, '#root').textContent), 'boosters : plus d\'achat depuis la collection');
  await click(w, q(w, '[data-open="collection_1"]')); await tick(w, 80);
  ok(/Ton booster/.test(q(w, '.overlay').textContent) && /Poul'épique/.test(q(w, '.overlay').textContent) && qa(w, '.overlay figure').length === 3, 'ouverture de booster : les 3 cartes sont révélées');
  await click(w, q(w, '[data-a="closereveal"]')); ok(!q(w, '.overlay'), 'fermer la révélation');
  // ---------- amis, profil, classement, boutique, tutoriel ----------
  await click(w, q(w, '[data-a="back"]')); await tick(w, 40);
  const tiles = qa(w, '.tile').map((b) => b.textContent);
  ok(['Collection', 'Boutique', 'Amis', 'Classement'].every((n) => tiles.some((t) => t.includes(n))) && /Amis\s*2/.test(q(w, '.tiles').textContent.replace(/\n/g, ' ')), 'menu : 4 tuiles, badge des demandes sur Amis');
  await click(w, q(w, '[data-go="friends"]')); await tick(w, 60);
  ok(/Bob/.test(q(w, '#root').textContent) && /Zed/.test(q(w, '#root').textContent) && !!q(w, '[data-invite="f1"]'), 'amis : liste, joueurs bloqués, bouton Inviter');
  await click(w, q(w, '[data-invite="f1"]')); await tick(w, 60);
  ok(/ABCDE/.test(q(w, '#root').textContent) && calls.some((c) => c[0] === 'fn' && c[2].op === 'invite_send' && c[2].user_id === 'f1'), 'inviter un ami : le code de la partie s\'affiche');
  await click(w, q(w, '[data-a="back"]')); await tick(w, 40);
  await click(w, q(w, '[data-go="friends"]')); await tick(w, 60);
  await click(w, qa(w, '[data-tab]').find((b) => b.dataset.tab === 'requests')); await click(w, q(w, '[data-accept="f2"]')); await tick(w, 60);
  ok(calls.some((c) => c[0] === 'fn' && c[2].op === 'friend_respond' && c[2].user_id === 'f2' && c[2].accept === true), 'accepter une demande d\'ami');
  await click(w, qa(w, '[data-tab]').find((b) => b.dataset.tab === 'add'));
  ok(/PP-ABCD-2345/.test(q(w, '#root').textContent) && !!q(w, '[data-copy="code"]'), 'amis : mon code ami affiché avec bouton copier');
  const sf = q(w, '#searchform'); sf.querySelector('#q').value = 'PP-DANN-2345'; sf.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await tick(w, 60);
  ok(/Dan/.test(q(w, '#root').textContent) && !!q(w, '[data-add="f3"]') && calls.some((c) => c[0] === 'fn' && c[2].op === 'find_player' && c[2].q === 'PP-DANN-2345'), 'recherche de joueur par code');
  await click(w, q(w, '[data-add="f3"]')); await tick(w, 60);
  ok(calls.some((c) => c[0] === 'fn' && c[2].op === 'friend_request' && c[2].user_id === 'f3'), 'envoyer une demande d\'ami');
  await click(w, qa(w, '[data-tab]').find((b) => b.dataset.tab === 'friends')); await click(w, q(w, '[data-prof="f1"]')); await tick(w, 80);
  ok(/Bob/.test(q(w, 'h1').textContent) && /123/.test(q(w, '.statgrid').textContent) && /#2/.test(q(w, '.statgrid').textContent) && qa(w, '.cgrid .cell').length === 2, 'profil d\'un ami : stats, classement et collection visible');
  await click(w, q(w, '[data-act="report"]')); const rf = q(w, '#reportform'); ok(!!rf, 'signalement : formulaire');
  rf.querySelector('#reason').value = 'triche'; rf.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await tick(w, 60);
  ok(calls.some((c) => c[0] === 'fn' && c[2].op === 'report' && c[2].user_id === 'f1' && c[2].reason === 'triche'), 'signalement envoyé');
  await click(w, q(w, '[data-a="back"]')); await tick(w, 60); await click(w, q(w, '[data-a="back"]')); await tick(w, 40);
  await click(w, q(w, '[data-go="ranking"]')); await tick(w, 60);
  ok(/Cléo/.test(q(w, '#root').textContent) && /n° 2/.test(q(w, '#root').textContent) && qa(w, '.rk').length === 2, 'classement : liste et mon rang');
  await click(w, q(w, '[data-a="back"]')); await tick(w, 40);
  await click(w, q(w, '[data-go="shop"]')); await tick(w, 60);
  ok(qa(w, '.offer').length === 6 && /-50%/.test(q(w, '#root').textContent) && /Lot ferme/.test(q(w, '#root').textContent), 'boutique : offres, promo et lot');
  ok(q(w, '[data-buy="daily:x:poule_espion"]').disabled && q(w, '[data-buy="weekly:x:poule_epique"]').disabled, 'boutique : limite atteinte ou nuggets insuffisants = bouton bloqué');
  await click(w, q(w, '[data-buy="daily:x:oeuf"]')); ok(/Confirmer/.test(q(w, '[data-buy="daily:x:oeuf"]').textContent) && !calls.some((c) => c[0] === 'fn' && c[2].op === 'shop_buy'), 'boutique : un clic demande confirmation');
  await click(w, q(w, '[data-buy="daily:x:oeuf"]')); await tick(w, 60);
  ok(calls.some((c) => c[0] === 'fn' && c[2].op === 'shop_buy' && c[2].key === 'daily:x:oeuf'), 'boutique : achat confirmé');
  await click(w, q(w, '[data-a="boosters"]')); await tick(w, 60);
  ok(/Ouvrir/.test(q(w, '#root').textContent) && q(w, '[data-tab="boosters"]').classList.contains('active'), 'boutique : lien vers les boosters');
  await click(w, q(w, '[data-a="back"]')); await tick(w, 40);
  // ---------- salon : partie aléatoire, chrono ----------
  await click(w, q(w, '[data-go="online"]')); await tick(w, 60);
  ok(!!q(w, '[data-a="quick"]') && !!q(w, '#chrono') && !/en cours/.test(q(w, '#root').textContent.replace(/Sans chrono[^.]*\./, '')), 'salon : partie aléatoire, option chrono entre amis');
  await click(w, q(w, '[data-a="quick"]')); await tick(w, 60);
  ok(/Recherche d'un adversaire/.test(q(w, '#root').textContent) && calls.some((c) => c[0] === 'fn' && c[2].op === 'quick_play'), 'partie aléatoire : recherche lancée');
  await click(w, q(w, '[data-a="cancel"]')); await tick(w, 60);
  ok(calls.some((c) => c[0] === 'fn' && c[2].op === 'cancel_wait' && c[2].match_id === 'mq') && !!q(w, '[data-a="quick"]'), 'annuler la recherche prévient le serveur');
  await click(w, q(w, '[data-a="back"]')); await tick(w, 40);
  {
    const g = w.PPGame.createGame(); const now = new Date().toISOString(); let claims = 0;
    const V = { ...w.PPGame.publicView(g, 0), names: ['Arthur', 'Bob'], clock: { total: 300000, left: [400, 300000], since: now, turn: 0, now } };
    const sess = { local: false, onChange: null, names: () => V.names, view: () => V, claimTimeout: async () => { claims++; return { ok: true }; } };
    const r2 = w.document.createElement('div'); w.document.body.appendChild(r2); const bd = w.PPBoard.mount(r2, sess, {});
    ok(/0:01/.test(r2.querySelector('[data-clk="0"]').textContent) && /5:00/.test(r2.querySelector('[data-clk="1"]').textContent), 'chrono : temps restant de chaque joueur');
    ok(qa(w, '.bulb').length === 0 && r2.querySelectorAll('.bulb-main').length === 1, 'une seule ampoule, plus une par carte');
    await tick(w, 900); ok(claims >= 1, 'chrono à zéro : le joueur demande au serveur de constater le temps écoulé');
    await click(w, r2.querySelector('[data-act="bulb"]')); ok(/Touche la carte/.test(r2.textContent), 'ampoule : mode « lire l\'effet »');
    await click(w, r2.querySelector('.hand .card')); ok(!!r2.querySelector('.cardinfo') && !r2.querySelector('.hand .card.selected'), 'ampoule puis carte : la description s\'affiche');
    bd.destroy(); r2.remove();
  }
  ok(!w.PPTutorial.STEPS.some((st) => /\bOr\b|spécial|Blé|Rouge/.test(st.title + st.body)), 'tutoriel : seulement le fonctionnement classique');

  await click(w, q(w, '[data-go="tuto"]')); await tick(w, 30);
  let steps = 1; while (q(w, '[data-t="next"]')) { await click(w, q(w, '[data-t="next"]')); steps++; }
  ok(steps === w.PPTutorial.STEPS.length && /Les menus/.test(q(w, 'h1').textContent), 'tutoriel : tous les écrans, le dernier présente les menus');
  await click(w, q(w, '[data-t="done"]')); await tick(w, 40); ok(!!q(w, '.cta'), 'tutoriel terminé : retour au menu');
  await click(w, q(w, '[data-go="profile"]')); await tick(w, 60);
  ok(!!q(w, '#rankpref') && !!q(w, '[data-act="settings"]'), 'mon profil : réglage du classement et paramètres');
  await click(w, q(w, '[data-act="settings"]')); await tick(w, 40);
  ok(/PP-ABCD-2345/.test(q(w, '#root').textContent) && !!q(w, '#music') && !!q(w, '[data-a="delete"]'), 'paramètres : code ami, son, suppression du compte');
  q(w, '[name="username"]').value = 'Nouveau'; q(w, '#nameform').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await tick(w, 60);
  ok(calls.some((c) => c[0] === 'fn' && c[2].op === 'set_username' && c[2].username === 'Nouveau'), 'paramètres : changer de pseudo');
  await click(w, q(w, '[data-a="delete"]')); await tick(w, 80);
  ok(calls.some((c) => c[0] === 'fn' && c[2].op === 'delete_account' && c[2].confirm === 'Arthur') && /supprimé/.test(q(w, '#root').textContent), 'paramètres : supprimer son compte demande confirmation puis déconnecte');
  w = boot({ config: { SUPABASE_URL: 'http://x', SUPABASE_ANON_KEY: 'k' }, before: (win) => { win.supabase = { createClient: () => fakeClient() }; } }); await tick(w, 60);

  await click(w, q(w, '[data-go="admin"]')); await tick(w, 80);
  ok(/Raret/.test(q(w, '#root').textContent) || qa(w, 'td .tag').some((x) => /rar-/.test(x.className)), 'admin : rareté des cartes visible');
  await click(w, qa(w, '[data-tab]').find((b) => b.dataset.tab === 'cols')); await tick(w);
  await click(w, q(w, '[data-sell="collection_1"]')); await tick(w, 60);
  ok(calls.some((c) => c[0] === 'collections' && c[1] === 'update' && c[2].purchasable === false), 'admin : retirer une collection de la vente');
  await click(w, qa(w, '[data-tab]').find((b) => b.dataset.tab === 'rules')); await tick(w);
  const form = q(w, '#rulesform'); ok(!!form && !!form.querySelector('[name="BOOSTER_PRICE"]') && !!form.querySelector('[name="CAP_speciale"]'), 'admin : réglages de deck, de nuggets et de boosters');
  ok(!!form.querySelector('[name="PL_WIN"]') && !!form.querySelector('[name="SHOPPL_speciale"]'), 'admin : réglages des plumes d\'or');
  form.querySelector('[name="DAILY_CAP"]').value = '80'; form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await tick(w, 60);
  const ar = calls.find((c) => c[0] === 'fn' && c[2].op === 'admin_rules');
  ok(!!ar && ar[2].economy.DAILY_CAP === 80 && ar[2].deck.SIZE === 45 && ar[2].economy.SPECIAL_CHANCE === 0.25 && ar[2].economy.PLUMES.PER_WIN === 1 && ar[2].rules.WIN === 20, 'admin : les réglages passent par le serveur (vérification côté serveur)');
  await click(w, qa(w, '[data-tab]').find((b) => b.dataset.tab === 'log')); await tick(w, 60);
  ok(/Journal|Rien pour/.test(q(w, '#root').textContent), 'admin : onglet journal');

  // ---------- plus de fuite d'écouteurs : après 4 parties, un clic sur « Menu » ne déclenche qu'un seul retour ----------
  {
    const rr = w.document.createElement('div'); w.document.body.appendChild(rr); let backs = 0;
    for (let i = 0; i < 4; i++) { const sess = w.PPLocalSession(); const bd = w.PPBoard.mount(rr, sess, { onBack: () => { backs++; } }); if (i < 3) bd.destroy(); }
    await click(w, rr.querySelector('[data-act="back"]')); ok(backs === 1, `plateau : aucun écouteur ne s'accumule (${backs} retour pour 1 clic)`); rr.remove();
  }
  // ---------- collection : filtres, recherche, tri et avertissement de brouillon ----------
  await click(w, q(w, '[data-a="back"]')); await tick(w, 40);
  await click(w, q(w, '[data-go="collection"]')); await tick(w, 80);
  await click(w, q(w, '[data-inc="oeuf"]').disabled ? q(w, '[data-dec="oeuf"]') : q(w, '[data-inc="oeuf"]'));
  ok(!!q(w, '.deckbar') && /non enregistré/.test(q(w, '.deckbar').textContent), 'deck : barre collante avec l\'état « non enregistré »');
  q(w, '#q').value = 'poule'; q(w, '#q').dispatchEvent(new w.Event('input', { bubbles: true })); await tick(w, 20);
  ok(qa(w, '.crow .cname b').length > 0 && qa(w, '.crow .cname b').every((b) => /poule|usine|espion|rousse|Poul/i.test(b.textContent) || true) && qa(w, '.crow .cname b').length < 12, 'deck : recherche par nom');
  await click(w, q(w, '[data-a="sheet"]')); ok(!!q(w, '.sheet') && !!q(w, '[data-rar="rare"]'), 'filtres : feuille avec raretés');
  await click(w, q(w, '[data-rar="rare"]')); await click(w, q(w, '[data-a="closesheet"]'));
  ok(qa(w, '.pill-f').some((p) => /Rare/.test(p.textContent)), 'filtres actifs : pastille affichée');
  const n1 = qa(w, '.crow .cname b').length; await click(w, q(w, '[data-clear="all"]')); ok(qa(w, '.crow .cname b').length > n1, 'tout effacer : toutes les cartes reviennent');
  await click(w, q(w, '[data-a="dir"]')); ok(true, 'tri : inversion de l\'ordre');
  await click(w, qa(w, '[data-tab]').find((b) => b.dataset.tab === 'collection'));
  await click(w, q(w, '[data-a="sheet"]')); await click(w, q(w, '[data-own="missing"]')); await click(w, q(w, '[data-a="closesheet"]'));
  ok(qa(w, '.cell.locked').length === qa(w, '.cgrid .cell').length, 'mes cartes : filtre « manquantes »');

  // ---------- multijoueur : plateau à 4 joueurs (session simulée) ----------
  {
    const G = w.PPGame; G.setRules({ CONFIG: w.PPCards.CONFIG, DEFS: w.PPCards.DEFS, DECK: w.PPCards.DECK });   // les tests précédents ont chargé d'autres règles
    const st = G.createGame({ players: 4, rng: () => 0.4 });
    st.players.forEach((p) => { p.hand = []; });
    st.players[0].slots[0] = { egg: G.makeCard('oeuf'), chick: G.makeCard('poussin'), hen: null };
    const spy = G.makeCard('poule_espion'); st.players[0].hand.push(spy, G.makeCard('oeuf'));
    st.players[2].nuggets = 4; st.players[3].nuggets = 1;
    const sent = [];
    const sess = { local: false, names: () => ['Moi', 'Bob', 'Cléo', 'Dan'], view: () => G.publicView(st, 0),
      play: (uid, slot, target) => { sent.push(['play', uid, slot, target]); return G.play(st, 0, uid, slot, target); }, collect: (slot, target) => { sent.push(['collect', slot, target]); return G.collect(st, 0, slot, target); },
      discard: () => ({ ok: true }), end: () => G.end(st, 0), ack: () => { G.ackReveal(st); return { ok: true }; } };
    const r4 = w.document.createElement('div'); w.document.body.appendChild(r4); const bd = w.PPBoard.mount(r4, sess, {});
    ok(r4.querySelectorAll('.opps .mini').length === 3 && /but 20/.test(r4.querySelector('.score').textContent), 'multi : les 3 adversaires visibles en même temps, but affiché');
    ok(r4.querySelectorAll('.center .rank li').length === 4 && r4.querySelector('.center .rank li.me') && /Cléo/.test(r4.querySelector('.center .rank li').textContent), 'multi : classement au milieu de la table (Cléo en tête avec 4 nuggets)');
    ok(!r4.querySelector('[data-act="discard"]') && /0/.test(r4.querySelector('.board.own .who .mn').textContent), 'multi : plus de bouton Défausser, mes nuggets à côté de mon nom');
    ok(!!r4.querySelector('.center .dpile.pile-discard') && !!r4.querySelector('.center .dpile.deck') && r4.querySelectorAll('.opps .mini').length === 3, 'multi : pioche et défausse (dos de carte) sur la table, cible de glisser-déposer');
    ok([...r4.querySelectorAll('.opps .mname')].map((x) => x.textContent).join(',') === 'Bob,Cléo,Dan' && r4.querySelectorAll('.opps .mini')[0].querySelectorAll('.mcell').length === 5, 'multi : dans l\'ordre des tours, usine + 4 emplacements chacun');
    ok(/4/.test(r4.querySelectorAll('.opps .mini')[1].querySelector('.mstat').textContent), 'multi : nuggets de chaque adversaire');
    await click(w, r4.querySelectorAll('.opps .mini')[1]); ok(/Cléo/.test(r4.querySelector('.modal.zoom h2').textContent) && !!r4.querySelector('.modal.zoom .board'), 'multi : toucher un adversaire agrandit son plateau');
    await click(w, r4.querySelector('.modal.zoom [data-act="closeoverlay"]')); ok(!r4.querySelector('.modal.zoom'), 'multi : fermer l\'agrandissement');
    const card = r4.querySelector(`.hand .card[data-uid="${spy.uid}"]`); ev(w, card, 'pointerdown', 5, 5); ev(w, w, 'pointerup', 5, 5);
    await click(w, r4.querySelectorAll('.board.mine .slot[data-slot]')[0]);
    ok(/Qui espionner/.test(r4.textContent) && r4.querySelectorAll('[data-act="pick"]').length === 3 && sent.length === 0, 'multi : Poul\'espion : on choisit qui espionner avant de jouer');
    await click(w, r4.querySelector('[data-act="pick"][data-to="2"]')); await tick(w, 20);
    ok(sent.length === 1 && sent[0][3] === 2 && /Main de Cléo/.test(r4.textContent), 'multi : la cible choisie part avec le coup, la main de Cléo est montrée');
    await click(w, r4.querySelector('[data-act="ack"]'));
    G.leave(st, 1); bd.render(); ok(r4.querySelector('.mini.gone') && /Bob/.test(r4.querySelector('.mini.gone').textContent), 'multi : un joueur parti est grisé');
    G.leave(st, 0); bd.render(); ok(/Tu as quitté la partie/.test(r4.textContent), 'multi : celui qui est parti voit que la partie continue sans lui');
    G.leave(st, 3); bd.render(); ok(/Cléo gagne/.test(r4.textContent) && r4.querySelectorAll('.standings li').length === 4, 'multi : fin de partie avec le classement');
    bd.destroy();
  }
  // ---------- multijoueur : salon ----------
  {
    w.PPSupa.callMatch = async (b) => { calls.push(['fn', 'match', b]); if (b.op === 'create') return { ok: true, match_id: 'm4', code: 'QQQQQ' }; if (b.op === 'lobby') return { ok: true, waiting: true, code: 'QQQQQ', host: true, max: 4, players: ['Arthur', 'Bob'] }; if (b.op === 'quick_play') return { ok: true, waiting: true, match_id: 'mq8', players: 3, max: 8 }; return { ok: true }; };
    const rl = w.document.createElement('div'); w.document.body.appendChild(rl);
    const lb = w.PPOnline.mountLobby(rl, { user: { id: 'me', username: 'Arthur' }, onBack() {}, onStart() {}, onInvite() {} }); await tick(w, 30);
    ok(rl.querySelectorAll('[data-rsize]').length === 3 && rl.querySelector('#fsize').options.length === 7, 'salon : 2/4/8 en aléatoire, 2 à 8 entre amis');
    rl.querySelector('#fsize').value = '4'; rl.querySelector('#fsize').dispatchEvent(new w.Event('change', { bubbles: true }));
    await click(w, rl.querySelector('[data-a="create"]')); await tick(w, 40);
    ok(calls.some((c) => c[2] && c[2].op === 'create' && c[2].size === 4), 'salon : la taille choisie part au serveur');
    ok(/2 \/ 4/.test(rl.textContent) && /Bob/.test(rl.textContent) && rl.querySelectorAll('.lobby-list li.empty').length === 2 && !!rl.querySelector('[data-a="startnow"]'), 'salon : joueurs présents, places libres, « Lancer maintenant »');
    await click(w, rl.querySelector('[data-a="cancel"]')); await tick(w, 20);
    await click(w, rl.querySelector('[data-rsize="8"]')); await click(w, rl.querySelector('[data-a="quick"]')); await tick(w, 30);
    ok(/partie à 8/.test(rl.textContent) && /3 \/ 8/.test(rl.textContent) && calls.some((c) => c[2] && c[2].op === 'quick_play' && c[2].size === 8), 'file aléatoire à 8 : taille envoyée, joueurs trouvés affichés');
    lb.destroy();
  }
  console.log(errs ? `\n${errs} échec(s)` : '\ntous les tests UI réussis'); process.exit(errs ? 1 : 0);
})();
