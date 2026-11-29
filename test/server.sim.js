// Simule la fonction serveur (supabase/functions/match/index.ts) avec une base de données en mémoire.
// Lancer :  npm i esbuild jsdom  puis  node test/server.sim.js
const esbuild = require('esbuild'); const path = require('path'); const assert = require('assert');
const root = path.join(__dirname, '..');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok   ' + name); };

// ---------- base de données en mémoire ----------
const CARDS = require(path.join(root, 'js/cards.js')); const D = require(path.join(root, 'js/decks.js'));
const RAR = { poussin_cuistot: 'rare', poule_espion: 'rare', usine_rouge: 'rare', oeuf_or: 'or', poussin_or: 'or', poule_or: 'or', poule_epique: 'speciale', pouss_infiltre: 'speciale', nugget: 'classique', ble: 'classique', boite: 'rare' };
const T = require(path.join(root, 'supabase/functions/match/time.js'));
const DB = { admin_log: [], series: [{ id: 'or', name: 'Or', multiplier: 3 }], profiles: [], matches: [], match_views: [], cards: [], collections: [], collection_cards: [], settings: [], player_cards: [], player_boosters: [], player_decks: [], player_deck_slots: [], nugget_ledger: [], player_stats: [], player_prefs: [], friendships: [], blocks: [], reports: [], invites: [], shop_offers: [], shop_purchases: [] };
Object.entries(CARDS.DEFS).forEach(([id, d]) => DB.cards.push({ id, name: d.name, kind: d.kind, gold: !!d.gold, series: d.gold ? 'or' : null, text: d.text, value: d.value ?? null, on_play: d.onPlay ?? null, spy: !!d.spy, epic: !!d.epic, image: null, suspended: false, rarity: RAR[id] || 'classique', max_per_deck: id === 'usine_rouge' ? 1 : null }));
const BASE = Object.assign({}, CARDS.DECK, { poussin: 9 }); delete BASE.pouss_infiltre;
DB.collections.push({ id: 'base', is_base: true, released: true, purchasable: false, cards_per_pack: 5, created_at: 1 }, { id: 'collection_1', is_base: false, released: true, purchasable: true, cards_per_pack: 3, created_at: 2 }, { id: 'vieille', is_base: false, released: true, purchasable: false, cards_per_pack: 3, created_at: 0 });
Object.entries(BASE).forEach(([card_id, copies]) => DB.collection_cards.push({ collection_id: 'base', card_id, copies }));
Object.keys(CARDS.DEFS).forEach((card_id) => DB.collection_cards.push({ collection_id: 'collection_1', card_id, copies: 5 }, { collection_id: 'vieille', card_id, copies: 5 }));
DB.settings.push({ key: 'rules', value: { WIN: 20 } });
['A', 'B', 'C', 'D', 'ADM', 'OWN'].forEach((u, i) => { DB.profiles.push({ id: u, username: 'user' + u, role: u === 'ADM' ? 'admin' : u === 'OWN' ? 'owner' : 'player', suspended: false, nuggets: 0, plumes: 0, free_boosters: 0, earned_day: null, earned_today: 0, friend_code: `PP-${(u + 'XXXX').slice(0, 4)}-2222`, username_changed_at: null, created_at: new Date(1e12 + i * 1000).toISOString() }); if (u !== 'C' && u !== 'OWN') { Object.entries(BASE).forEach(([card_id, qty]) => DB.player_cards.push({ user_id: u, card_id, qty })); DB.player_decks.push({ user_id: u, cards: { ...BASE } }); } });
const PK = { settings: ['key'], player_cards: ['user_id', 'card_id'], player_boosters: ['user_id', 'collection_id'], player_decks: ['user_id'], player_deck_slots: ['user_id', 'slot'], player_stats: ['user_id'], player_prefs: ['user_id'], blocks: ['blocker', 'blocked'], shop_purchases: ['user_id', 'key'], friendships: ['a', 'b'], match_views: ['match_id', 'player_index'] };
let nid = 0;
function builder(table) {
  const q = { op: 'select', filters: [], payload: null, single: false, returning: false, order: null };
  const run = () => {
    const rows = DB[table]; const match = (r) => q.filters.every((f) => (f.k === 'eq' ? r[f.c] === f.v : f.k === 'in' ? f.v.includes(r[f.c]) : f.k === 'gte' ? String(r[f.c]) >= f.v : f.k === 'contains' ? Array.isArray(r[f.c]) && f.v.every((x) => r[f.c].includes(x)) : f.k === 'ilike' ? (() => { let v = String(f.v).replace(/\\(.)/g, '$1').toLowerCase(); const s = String(r[f.c] || '').toLowerCase(); const a = v.startsWith('%'), b = v.endsWith('%'); v = v.replace(/^%|%$/g, ''); return a && b ? s.includes(v) : a ? s.endsWith(v) : b ? s.startsWith(v) : s === v; })() : true));
    if (q.op === 'select') { let out = rows.filter(match).map((r) => ({ ...r })); if (q.order) out.sort((a, b) => (q.asc ? (a[q.order] > b[q.order] ? 1 : -1) : (b[q.order] > a[q.order] ? 1 : -1))); if (q.lim) out = out.slice(0, q.lim); return { data: q.single ? out[0] || null : out, error: null }; }
    if (q.op === 'insert') { const dflt = table === 'matches' ? { id: 'id' + (++nid), status: 'waiting', state: null, p1: null, rewarded: false, rev: 0, created_at: new Date(Date.now() + nid).toISOString(), updated_at: new Date(Date.now() + nid).toISOString() } : table === 'invites' ? { id: ++nid, status: 'pending', created_at: new Date().toISOString() } : table === 'reports' ? { id: ++nid, status: 'open', created_at: new Date().toISOString() } : table === 'shop_offers' ? { id: ++nid, active: true, starts_at: new Date(Date.now() - 1000).toISOString(), created_at: new Date().toISOString() } : {}; if ((table === 'friendships' || table === 'player_stats') && rows.some((x) => (table === 'friendships' ? x.a === q.payload.a && x.b === q.payload.b : x.user_id === q.payload.user_id))) return { data: null, error: { message: 'dup' } }; const r = { ...dflt, ...q.payload }; if (table === 'matches' && rows.some((x) => x.code === r.code)) return { data: null, error: { message: 'dup' } }; rows.push(r); return { data: q.single ? { ...r } : [r], error: null }; }
    if (q.op === 'delete') { const hit = rows.filter(match); hit.forEach((r) => rows.splice(rows.indexOf(r), 1)); return { data: null, error: null }; }
    if (q.op === 'update') { const hit = rows.filter(match); hit.forEach((r) => Object.assign(r, q.payload)); return { data: q.returning ? hit.map((r) => ({ ...r })) : null, error: null }; }
    if (q.op === 'upsert') { (Array.isArray(q.payload) ? q.payload : [q.payload]).forEach((p) => { const keys = PK[table]; const i = rows.findIndex((r) => keys.every((k) => r[k] === p[k])); if (i >= 0) Object.assign(rows[i], p); else rows.push({ ...p }); }); return { data: null, error: null }; }
  };
  const b = { select() { q.returning = q.op !== 'select'; return b; }, insert(p) { q.op = 'insert'; q.payload = p; return b; }, update(p) { q.op = 'update'; q.payload = p; return b; }, upsert(p) { q.op = 'upsert'; q.payload = p; return b; }, delete() { q.op = 'delete'; return b; }, ilike(c, v) { q.filters.push({ k: 'ilike', c, v }); return b; }, limit(n) { q.lim = n; return b; },
    eq(c, v) { q.filters.push({ k: 'eq', c, v }); return b; }, in(c, v) { q.filters.push({ k: 'in', c, v }); return b; }, gte(c, v) { q.filters.push({ k: 'gte', c, v }); return b; }, contains(c, v) { q.filters.push({ k: 'contains', c, v }); return b; }, or() { return b; }, order(c, o) { q.order = c; q.asc = !!(o && o.ascending); return b; },
    maybeSingle() { q.single = true; return Promise.resolve(run()); }, single() { q.single = true; return Promise.resolve(run()); }, then(res, rej) { return Promise.resolve(run()).then(res, rej); } };
  return b;
}
const banned = [];
const deleted = [];
const rpcs = {
  pp_add_boosters: ({ p_user, p_collection, p_qty }) => { const r = DB.player_boosters.find((x) => x.user_id === p_user && x.collection_id === p_collection); if (r) r.qty += p_qty; else DB.player_boosters.push({ user_id: p_user, collection_id: p_collection, qty: p_qty }); },
  pp_take_booster: ({ p_user, p_collection }) => { const r = DB.player_boosters.find((x) => x.user_id === p_user && x.collection_id === p_collection); if (!r || r.qty < 1) return false; r.qty -= 1; return true; },
  pp_add_cards: ({ p_user, p_cards }) => { Object.entries(p_cards).forEach(([id, n]) => { const r = DB.player_cards.find((x) => x.user_id === p_user && x.card_id === id); if (r) r.qty += n; else DB.player_cards.push({ user_id: p_user, card_id: id, qty: n }); }); return null; },
  pp_take_cards: ({ p_user, p_card, p_qty, p_keep }) => { const r = DB.player_cards.find((x) => x.user_id === p_user && x.card_id === p_card); if (!r || p_qty <= 0 || r.qty - p_qty < (p_keep || 0)) return false; r.qty -= p_qty; return true; },
};
global.__fakeSupabase = { createClient: (url, key, opts) => ({ from: builder, rpc: async (name, args) => ({ data: rpcs[name](args), error: null }), auth: {
  getUser: async () => { const h = (opts && opts.global && opts.global.headers.Authorization) || ''; const id = h.replace('Bearer ', ''); return { data: { user: id ? { id } : null } }; },
  admin: { updateUserById: async (id, o) => { banned.push([id, o.ban_duration]); return {}; }, deleteUser: async (id) => { deleted.push(id); const i = DB.profiles.findIndex((p) => p.id === id); if (i >= 0) DB.profiles.splice(i, 1); DB.matches.forEach((m) => { if (m.p0 === id) m.p0 = null; if (m.p1 === id) m.p1 = null; }); DB.match_views = DB.match_views.filter((v) => v.user_id !== id); return {}; } } } }) };

// ---------- charge la fonction ----------
let handler; global.Deno = { env: { get: (k) => ({ SUPABASE_URL: 'http://x', SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_ROLE_KEY: 's' }[k]) }, serve: (h) => { handler = h; } };
global.PPGame = require(path.join(root, 'js/game.js')); global.PPDecks = D; global.PPTime = T;
const codeP = esbuild.build({ entryPoints: [path.join(root, 'supabase/functions/match/index.ts')], bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent', plugins: [{ name: 'fakes', setup(b) {
  b.onResolve({ filter: /^https:/ }, () => ({ path: 'fake-sb', namespace: 'fake' })); b.onLoad({ filter: /.*/, namespace: 'fake' }, () => ({ contents: 'module.exports = globalThis.__fakeSupabase;', loader: 'js' }));
  b.onResolve({ filter: /^\.\/(cards|game|decks|time)\.js$/ }, () => ({ path: 'noop', namespace: 'noop' })); b.onLoad({ filter: /.*/, namespace: 'noop' }, () => ({ contents: '', loader: 'js' })); } }] });
const call = async (user, body) => { const r = await handler(new Request('http://x', { method: 'POST', headers: { Authorization: 'Bearer ' + user }, body: JSON.stringify(body) })); return r.json(); };
const G = global.PPGame; const prof = (id) => DB.profiles.find((p) => p.id === id); const owned = (u) => Object.fromEntries(DB.player_cards.filter((r) => r.user_id === u).map((r) => [r.card_id, r.qty]));
const cardsMap = () => Object.fromEntries(DB.cards.map((c) => [c.id, c]));

// joue une partie complète avec le serveur ; retourne la ligne de partie finie
async function playOut(matchId, a, b) {
  for (let i = 0; i < 4000; i++) {
    const row = DB.matches.find((x) => x.id === matchId); if (row.status === 'finished') return row;
    const turn = row.state.turn; const u = turn === 0 ? a : b; const v = DB.match_views.find((x) => x.match_id === matchId && x.user_id === u).view; G.setRules(v.rules);
    const cards = v.players[turn].hand; let done = false;
    for (const c of cards) { const tg = G.targets(v, turn, c.uid); const slots = tg.direct ? [0] : tg.slots; if (slots.length) { const r = await call(u, { op: 'move', match_id: matchId, action: { type: 'play', uid: c.uid, slot: slots[0] } }); if (r.ok) { done = true; break; } } }
    if (!done) { const col = v.players[turn].slots.findIndex((_, k) => G.canCollect(v, turn, k)); if (col >= 0) done = (await call(u, { op: 'move', match_id: matchId, action: { type: 'collect', slot: col } })).ok; }
    if (!done && cards.length) done = (await call(u, { op: 'move', match_id: matchId, action: { type: 'discard', uid: cards[0].uid } })).ok;
    const r2 = DB.matches.find((x) => x.id === matchId); if (r2.state.turn === turn && r2.status === 'playing') await call(u, { op: 'move', match_id: matchId, action: { type: 'end' } });
  }
  throw new Error('partie trop longue');
}

(async () => {
  const code = (await codeP).outputFiles[0].text; new Function('require', 'module', 'exports', code)(require, { exports: {} }, {});
  let jb;
  await t('créer une partie renvoie un code ; sans deck prêt : refusé', async () => {
    const r = await call('C', { op: 'create' }); assert.ok(!r.ok && /deck/.test(r.error));
    const m = await call('A', { op: 'create' }); assert.ok(m.ok && /^[A-Z2-9]{5}$/.test(m.code)); jb = { code: m.code };
  });
  await t('on ne peut pas rejoindre sa propre partie ni un code inconnu', async () => { assert.ok(!(await call('A', { op: 'join', code: jb.code })).ok); assert.ok(!(await call('B', { op: 'join', code: 'ZZZZZ' })).ok); });
  await t('rejoindre : pioche commune de 90 cartes, mains cachées', async () => {
    const j = await call('B', { op: 'join', code: jb.code.toLowerCase() }); assert.ok(j.ok); jb.id = j.match_id;
    const st = DB.matches.find((x) => x.id === jb.id).state; assert.strictEqual(st.deck.length + st.players[0].hand.length + st.players[1].hand.length, 90);
    const va = DB.match_views.find((v) => v.user_id === 'A').view; assert.strictEqual(va.players[0].hand.length, 5); assert.strictEqual(va.players[1].hand.length, 0); assert.strictEqual(va.deck, undefined);
    assert.ok(!JSON.stringify(DB.match_views.map((v) => v.view)).includes('"state"'));
  });
  await t('une troisième personne ne peut pas rejoindre ; hors tour et hors partie refusés', async () => {
    assert.ok(!(await call('D', { op: 'join', code: jb.code })).ok);
    const vb = DB.match_views.find((v) => v.user_id === 'B').view;
    assert.ok(!(await call('B', { op: 'move', match_id: jb.id, action: { type: 'discard', uid: vb.players[1].hand[0].uid } })).ok);
    assert.ok(!(await call('C', { op: 'move', match_id: jb.id, action: { type: 'end' } })).ok);
  });
  await t('une partie complète jouée par le serveur se termine ; nuggets marqués versés une seule fois', async () => {
    const row = await playOut(jb.id, 'A', 'B'); assert.strictEqual(row.status, 'finished'); assert.ok(row.winner === 0 || row.winner === 1); assert.ok(row.rewarded);
    const sc = row.state.players.map((p) => p.nuggets); assert.ok(sc[row.winner] >= 20);
    assert.strictEqual(prof('A').nuggets, Math.min(sc[0], 50)); assert.strictEqual(prof('B').nuggets, Math.min(sc[1], 50));
    assert.strictEqual(DB.player_stats.find((s) => s.user_id === 'A').total_earned, sc[0], 'le score compte en entier pour le classement');
    const win = row.winner === 0 ? 'A' : 'B'; const los = win === 'A' ? 'B' : 'A'; assert.strictEqual(prof(win).plumes, row.state.turnCount >= 6 ? 1 : 0, 'le gagnant reçoit une plume'); assert.strictEqual(prof(los).plumes, 0);
    const led = DB.nugget_ledger.filter((l) => l.reason === 'partie'); assert.ok(led.length >= 1);
    const vw = DB.match_views.find((v) => v.user_id === 'A' && v.match_id === jb.id).view; assert.strictEqual(vw.reward.gain, prof('A').nuggets);
    const before = prof('A').nuggets; assert.ok(!(await call('A', { op: 'move', match_id: jb.id, action: { type: 'end' } })).ok); assert.strictEqual(prof('A').nuggets, before);
  });
  await t("l'abandon : l'adversaire garde ses nuggets, celui qui abandonne reçoit 0", async () => {
    const a0 = prof('A').nuggets, b0 = prof('B').nuggets, pl0 = prof('B').plumes; prof('A').earned_today = 0; prof('B').earned_today = 0;
    const c = await call('A', { op: 'create' }); const j = await call('B', { op: 'join', code: c.code }); const r = await call('A', { op: 'resign', match_id: j.match_id });
    assert.ok(r.ok); const row = DB.matches.find((x) => x.id === j.match_id); assert.strictEqual(row.winner, 1); assert.strictEqual(prof('A').nuggets, a0); assert.strictEqual(prof('B').nuggets, b0 + row.state.players[1].nuggets);
    assert.strictEqual(prof('B').plumes, pl0, 'abandon dès le 1er tour : pas de plume (partie trop courte)');
  });
  await t('plafond de 50 nuggets en monnaie par jour (heure de Paris) : le surplus ne compte que pour le score', async () => {
    const p = prof('B'); p.earned_day = T.day(new Date()); p.earned_today = 45; const n0 = p.nuggets; const s0 = DB.player_stats.find((s) => s.user_id === 'B').total_earned;
    const c = await call('A', { op: 'create' }); const j = await call('B', { op: 'join', code: c.code }); await playOut(j.match_id, 'A', 'B');
    const row = DB.matches.find((x) => x.id === j.match_id); const sc = row.state.players[1].nuggets;
    assert.ok(p.nuggets - n0 <= 5, 'gain ' + (p.nuggets - n0)); assert.strictEqual(p.nuggets - n0, Math.min(sc, 5)); assert.ok(p.earned_today <= 50);
    assert.strictEqual(DB.player_stats.find((s) => s.user_id === 'B').total_earned - s0, sc, 'score complet pour le classement');
    const vw = DB.match_views.find((v) => v.user_id === 'B' && v.match_id === j.match_id).view; assert.strictEqual(vw.reward.overflow, sc - Math.min(sc, 5));
  });
  await t("plumes d'or : au plus 3 par jour", async () => {
    for (const u of ['A', 'B']) { prof(u).plume_day = T.day(new Date()); prof(u).plumes_today = 3; } const pa = prof('A').plumes, pb = prof('B').plumes;
    const c = await call('A', { op: 'create' }); const j = await call('B', { op: 'join', code: c.code }); await playOut(j.match_id, 'A', 'B');
    assert.strictEqual(prof('A').plumes, pa); assert.strictEqual(prof('B').plumes, pb); for (const u of ['A', 'B']) prof(u).plumes_today = 0;
  });
  const boosters = (u) => ((DB.player_boosters.find((r) => r.user_id === u && r.collection_id === 'collection_1') || {}).qty) || 0;
  await t("boutique : acheter un booster le range dans l'inventaire (nuggets débités), sans l'ouvrir", async () => {
    prof('D').nuggets = 0;
    const l = await call('D', { op: 'shop_list' }); const b = l.boosters.find((x) => x.collection_id === 'collection_1'); assert.ok(b, 'booster en vente dans la boutique'); assert.strictEqual(b.price, 50); assert.ok(!l.boosters.some((x) => x.collection_id === 'vieille'), 'collection plus en vente absente de la boutique');
    const no = await call('D', { op: 'shop_buy', key: b.key }); assert.ok(!no.ok && /50 nuggets/.test(no.error)); assert.strictEqual(boosters('D'), 0);
    prof('D').nuggets = 120; const ok = await call('D', { op: 'shop_buy', key: b.key }); assert.ok(ok.ok, ok.error); assert.strictEqual(prof('D').nuggets, 70); assert.strictEqual(boosters('D'), 1);
    assert.ok(DB.nugget_ledger.some((r) => r.user_id === 'D' && r.delta === -50 && r.reason === 'boutique'));
    const two = await call('D', { op: 'shop_buy', key: b.key, qty: 1 }); assert.ok(two.ok); assert.strictEqual(prof('D').nuggets, 20); assert.strictEqual(boosters('D'), 2);
    assert.strictEqual((await call('D', { op: 'shop_list' })).boosters.find((x) => x.collection_id === 'collection_1').have, 2);
  });
  await t('ouvrir un booster : consomme un booster possédé, ajoute 3 cartes ; sans booster : refusé', async () => {
    const before = Object.values(owned('D')).reduce((a, b) => a + b, 0);
    const r = await call('D', { op: 'open_booster', collection_id: 'collection_1' }); assert.ok(r.ok, r.error); assert.strictEqual(r.cards.length, 3); assert.strictEqual(r.left, 1); assert.strictEqual(boosters('D'), 1);
    assert.strictEqual(Object.values(owned('D')).reduce((a, b) => a + b, 0), before + 3);
    await call('D', { op: 'open_booster', collection_id: 'collection_1' }); assert.strictEqual(boosters('D'), 0);
    const none = await call('D', { op: 'open_booster', collection_id: 'collection_1' }); assert.ok(!none.ok && /boutique/.test(none.error)); assert.strictEqual(prof('D').nuggets, 20, 'rien débité');
  });
  await t('collections de base ou inconnues : refusées ; un booster d\'une ancienne collection reste ouvrable', async () => {
    assert.ok(!(await call('D', { op: 'open_booster', collection_id: 'base' })).ok); assert.ok(!(await call('D', { op: 'open_booster', collection_id: 'nope' })).ok);
    DB.player_boosters.push({ user_id: 'D', collection_id: 'vieille', qty: 1 });
    const old = await call('D', { op: 'open_booster', collection_id: 'vieille' }); assert.ok(old.ok, old.error); assert.strictEqual(old.left, 0);
  });
  await t('enregistrer un deck : valide accepté, invalide ou non possédé refusé', async () => {
    assert.ok((await call('D', { op: 'save_deck', cards: BASE })).ok);
    const bad = await call('D', { op: 'save_deck', cards: { ...BASE, oeuf: 9 } }); assert.ok(!bad.ok && bad.errors.length);
    assert.ok(!(await call('D', { op: 'save_deck', cards: { ...BASE, oeuf: 9, pouss_infiltre: 1 } })).ok || (owned('D').pouss_infiltre || 0) >= 1);
    assert.ok(!(await call('D', { op: 'save_deck', cards: { ...BASE, oeuf: -1 } })).ok);
  });
  await t('5 decks : brouillon, nom, équiper', async () => {
    const slotRow = (u, n) => DB.player_deck_slots.find((r) => r.user_id === u && r.slot === n);
    assert.ok(!(await call('D', { op: 'save_deck', slot: 6, cards: BASE })).ok); assert.ok(!(await call('D', { op: 'save_deck', slot: 0, cards: BASE })).ok);
    const draft = await call('D', { op: 'save_deck', slot: 2, cards: { oeuf: 3, poule: 2 } });
    assert.ok(draft.ok && draft.valid === false && draft.errors.length, 'un brouillon incomplet est gardé');
    assert.strictEqual(slotRow('D', 2).name, 'Deck 2'); assert.strictEqual(DB.player_decks.find((r) => r.user_id === 'D').slot || 1, 1, 'le deck équipé ne change pas');
    assert.ok(!(await call('D', { op: 'equip_deck', slot: 2 })).ok, 'un brouillon ne peut pas être équipé');
    assert.ok(!(await call('D', { op: 'equip_deck', slot: 3 })).ok, 'un emplacement vide ne peut pas être équipé');
    assert.ok(!(await call('D', { op: 'save_deck', slot: 1, cards: { oeuf: 3 } })).ok, 'le deck équipé doit rester jouable');
    assert.ok(!(await call('D', { op: 'save_deck', slot: 2, cards: { ...BASE, oeuf: -1 } })).ok);
    assert.ok(!(await call('D', { op: 'save_deck', slot: 2, cards: { zzz: 1 } })).ok, 'carte inconnue refusée');
    const full = await call('D', { op: 'save_deck', slot: 2, cards: BASE, name: 'Mon deck rapide' });
    assert.ok(full.ok && full.valid === true && slotRow('D', 2).name === 'Mon deck rapide');
    assert.ok((await call('D', { op: 'equip_deck', slot: 2 })).ok); assert.strictEqual(DB.player_decks.find((r) => r.user_id === 'D').slot, 2);
    assert.deepStrictEqual(DB.player_decks.find((r) => r.user_id === 'D').cards, BASE);
    assert.ok(!(await call('D', { op: 'save_deck', cards: { oeuf: 3 } })).ok, 'sans slot : le deck équipé (2) doit rester jouable');
    assert.ok((await call('D', { op: 'rename_deck', slot: 3, name: '  Test  ' })).ok && slotRow('D', 3).name === 'Test');
    assert.ok(!(await call('D', { op: 'rename_deck', slot: 3, name: '' })).ok); assert.ok(!(await call('D', { op: 'rename_deck', slot: 3, name: 'x'.repeat(21) })).ok);
    assert.ok((await call('D', { op: 'rename_deck', slot: 3, name: '<b>Hé</b>' })).ok && !/[<>]/.test(slotRow('D', 3).name));
    assert.ok((await call('D', { op: 'save_deck', slot: 1, cards: BASE })).ok);
    assert.ok((await call('D', { op: 'equip_deck', slot: 1 })).ok);
  });
  await t('recycler : jamais les cartes du deck de base ; les doubles rapportent selon la rareté', async () => {
    const o = owned('D'); const id = 'poule'; assert.ok(!(await call('C', { op: 'recycle', card_id: id, qty: 1 })).ok);
    const none = await call('D', { op: 'recycle', card_id: 'ble', qty: 1 }); const extraBle = (o.ble || 0) - (BASE.ble || 0);
    if (extraBle <= 0) assert.ok(!none.ok); 
    D_give('D', 'poule_espion', 2); prof('D').nuggets = 0;
    const r = await call('D', { op: 'recycle', card_id: 'poule_espion', qty: 1 }); assert.ok(r.ok, r.error); assert.strictEqual(r.gain, 15); assert.strictEqual(prof('D').nuggets, 15);
    assert.ok(!(await call('D', { op: 'recycle', card_id: 'poule_espion', qty: 5 })).ok);
    assert.ok(!(await call('D', { op: 'recycle', card_id: 'poule_espion', qty: 0 })).ok);
    // deux recyclages simultanés du dernier double : un seul passe, les cartes du deck de base ne sont jamais touchées
    const row = DB.player_cards.find((x) => x.user_id === 'D' && x.card_id === 'poule_rousse'); row.qty = (BASE.poule_rousse || 0) + 1; const before = row.qty; const rs = await Promise.all([call('D', { op: 'recycle', card_id: 'poule_rousse', qty: 1 }), call('D', { op: 'recycle', card_id: 'poule_rousse', qty: 1 })]);
    assert.strictEqual(rs.filter((r) => r.ok).length, 1); assert.strictEqual(owned('D').poule_rousse, before - 1);
  });
  await t('une carte suspendue reste hors de la pioche', async () => {
    DB.cards.find((c) => c.id === 'ble').suspended = true;
    const c = await call('A', { op: 'create' }); const j = await call('B', { op: 'join', code: c.code }); assert.ok(j.ok);
    const st = DB.matches.find((x) => x.id === j.match_id).state; const all = [...st.deck, ...st.players[0].hand, ...st.players[1].hand];
    assert.ok(!all.some((x) => x.id === 'ble')); assert.strictEqual(all.length, 88); DB.cards.find((c) => c.id === 'ble').suspended = false;
  });
  await t("les réglages de l'administrateur s'appliquent (nuggets pour gagner)", async () => {
    DB.settings[0].value = { WIN: 7, GOLD_MULT: 5 }; const c = await call('A', { op: 'create' }); const j = await call('B', { op: 'join', code: c.code });
    assert.strictEqual(DB.matches.find((x) => x.id === j.match_id).state.rules.CONFIG.WIN, 7); assert.strictEqual(j.view.rules.CONFIG.GOLD_MULT, 5); DB.settings[0].value = { WIN: 20 };
  });
  await t('deck de l\'adversaire invalide : on ne peut pas rejoindre', async () => {
    DB.player_decks.find((d) => d.user_id === 'A').cards = { ...BASE, oeuf: 3 };
    const c = await call('B', { op: 'create' }); const j = await call('A', { op: 'join', code: c.code }); assert.ok(!j.ok && /deck/.test(j.error));
    DB.player_decks.find((d) => d.user_id === 'A').cards = { ...BASE };
  });
  await t('amis : demande, acceptation, demande croisée, recherche', async () => {
    assert.ok(!(await call('A', { op: 'friend_request', user_id: 'A' })).ok, 'pas soi-même'); assert.ok(!(await call('A', { op: 'friend_request', user_id: 'ZZZ' })).ok);
    assert.ok((await call('A', { op: 'friend_request', user_id: 'B' })).ok); assert.ok(!(await call('A', { op: 'friend_request', user_id: 'B' })).ok, 'déjà envoyée');
    let sb = await call('B', { op: 'social' }); assert.strictEqual(sb.incoming.length, 1); assert.strictEqual(sb.incoming[0].id, 'A');
    assert.strictEqual((await call('B', { op: 'inbox' })).requests, 1);
    assert.ok(!(await call('A', { op: 'friend_respond', user_id: 'B', accept: true })).ok, "l'envoyeur ne peut pas accepter");
    assert.ok((await call('B', { op: 'friend_respond', user_id: 'A', accept: true })).ok);
    sb = await call('B', { op: 'social' }); assert.deepStrictEqual(sb.friends.map((f) => f.id), ['A']); assert.strictEqual((await call('A', { op: 'social' })).friends[0].id, 'B');
    assert.ok((await call('C', { op: 'friend_request', user_id: 'A' })).ok); assert.ok((await call('A', { op: 'friend_request', user_id: 'C' })).ok, 'demande croisée = amis');
    assert.strictEqual((await call('A', { op: 'social' })).friends.length, 2);
    const f = await call('D', { op: 'find_player', q: prof('A').friend_code }); assert.ok(f.ok && f.players.length === 1 && f.players[0].id === 'A' && f.players[0].relation === 'none');
    assert.strictEqual((await call('A', { op: 'find_player', q: prof('B').friend_code })).players[0].relation, 'friend');
  });
  await t('invitations : seulement entre amis, acceptation lance la partie', async () => {
    assert.ok(!(await call('A', { op: 'invite_send', user_id: 'D' })).ok, 'pas ami');
    const inv = await call('A', { op: 'invite_send', user_id: 'B' }); assert.ok(inv.ok && inv.code && inv.match_id);
    const box = await call('B', { op: 'inbox' }); assert.strictEqual(box.invites.length, 1); assert.strictEqual(box.invites[0].from_name, 'userA');
    assert.strictEqual((await call('C', { op: 'inbox' })).invites.length, 0);
    assert.ok(!(await call('C', { op: 'invite_respond', invite_id: box.invites[0].id, accept: true })).ok, "pas pour un autre joueur");
    const acc = await call('B', { op: 'invite_respond', invite_id: box.invites[0].id, accept: true });
    assert.ok(acc.ok && acc.match_id === inv.match_id && acc.view, 'rejoint');
    assert.strictEqual(DB.matches.find((m) => m.id === inv.match_id).status, 'playing');
    assert.strictEqual((await call('B', { op: 'inbox' })).invites.length, 0);
    const again = await call('A', { op: 'invite_send', user_id: 'B' }); assert.ok(again.ok && again.match_id !== inv.match_id, 'nouvelle partie pour une nouvelle invitation');
    const b2 = await call('B', { op: 'inbox' }); assert.ok((await call('B', { op: 'invite_respond', invite_id: b2.invites[0].id, accept: false })).ok); assert.strictEqual((await call('B', { op: 'inbox' })).invites.length, 0);
    DB.matches.find((m) => m.id === inv.match_id).status = 'finished'; DB.matches.find((m) => m.id === again.match_id).status = 'finished';
  });
  await t('blocage et signalement', async () => {
    assert.ok((await call('C', { op: 'block', user_id: 'A' })).ok);
    assert.strictEqual((await call('A', { op: 'social' })).friends.some((f) => f.id === 'C'), false, "l'amitié disparaît");
    assert.ok(!(await call('A', { op: 'friend_request', user_id: 'C' })).ok); assert.ok(!(await call('A', { op: 'profile_view', user_id: 'C' })).ok);
    assert.ok(!(await call('A', { op: 'find_player', q: prof('C').friend_code })).players.length, 'introuvable pour le bloqué');
    assert.ok((await call('C', { op: 'unblock', user_id: 'A' })).ok); assert.ok((await call('A', { op: 'friend_request', user_id: 'C' })).ok);
    assert.ok((await call('C', { op: 'friend_respond', user_id: 'A', accept: false })).ok);
    assert.ok(!(await call('A', { op: 'report', user_id: 'A', reason: 'triche' })).ok); assert.ok(!(await call('A', { op: 'report', user_id: 'B', reason: 'zzz' })).ok);
    assert.ok((await call('A', { op: 'report', user_id: 'B', reason: 'triche', details: '<b>x</b> ' + 'y'.repeat(400) })).ok);
    const r = await call('ADM', { op: 'admin_reports' }); assert.ok(r.ok && r.reports.length === 1 && r.reports[0].reported_name === 'userB' && r.reports[0].details.length <= 300 && !/[<>]/.test(r.reports[0].details));
    assert.ok(!(await call('A', { op: 'admin_reports' })).ok, 'réservé aux admins');
    assert.ok((await call('ADM', { op: 'admin_reports', action: 'resolve', id: r.reports[0].id })).ok); assert.strictEqual(DB.reports[0].status, 'done');
  });
  await t('profil, confidentialité, préférences, classement', async () => {
    const own = await call('A', { op: 'profile_view' }); assert.ok(own.ok && own.relation === 'self' && own.collection && own.collection.unique > 0 && own.prefs);
    const friend = await call('A', { op: 'profile_view', user_id: 'B' }); assert.ok(friend.collection, 'un ami voit la collection');
    const stranger = await call('D', { op: 'profile_view', user_id: 'A' }); assert.ok(stranger.ok && stranger.collection === null && stranger.relation === 'none', "un inconnu ne voit pas la collection");
    assert.ok(stranger.stats.played >= 1, 'les parties jouées sont comptées');
    assert.strictEqual((await call('D', { op: 'inbox' })).prefs.tutorial_done, false);
    assert.ok((await call('D', { op: 'set_prefs', tutorial_done: true })).ok); assert.strictEqual((await call('D', { op: 'inbox' })).prefs.tutorial_done, true);
    const lb = await call('D', { op: 'leaderboard' }); assert.ok(lb.ok && lb.list.length >= 2);
    for (let i = 1; i < lb.list.length; i++) assert.ok(lb.list[i - 1].total_earned >= lb.list[i].total_earned, 'trié par nuggets gagnés');
    const top = lb.list[0].id;
    assert.ok((await call(top, { op: 'set_prefs', show_in_ranking: false })).ok);
    const lb2 = await call('D', { op: 'leaderboard' }); assert.ok(!lb2.list.some((r) => r.id === top), 'masqué du classement');
    const mine = await call(top, { op: 'leaderboard' }); assert.ok(mine.me.hidden === true);
    assert.ok((await call(top, { op: 'set_prefs', show_in_ranking: true })).ok);
  });
  await t('boutique : cartes du jour, semaine, limites, offres admin', async () => {
    const l = await call('D', { op: 'shop_list' }); assert.ok(l.ok);
    assert.strictEqual(l.daily.offers.length, 4); assert.strictEqual(l.weekly.offers.length, 1);
    assert.deepStrictEqual(l.daily.offers.map((o) => o.key), (await call('D', { op: 'shop_list' })).daily.offers.map((o) => o.key), 'la rotation est stable dans la journée');
    assert.strictEqual(l.weekly.offers[0].rarity, 'speciale'); assert.strictEqual(l.weekly.offers[0].price, 200); assert.strictEqual(l.weekly.offers[0].price_plumes, 3);
    assert.ok(l.daily.offers.every((o) => o.price === (o.rarity === 'rare' ? 60 : 20)));
    prof('D').nuggets = 500; const o = l.daily.offers[0]; const before = owned('D')[o.card_id] || 0;
    const b1 = await call('D', { op: 'shop_buy', key: o.key }); assert.ok(b1.ok && prof('D').nuggets === 500 - o.price && (owned('D')[o.card_id] || 0) === before + 1);
    assert.ok(DB.nugget_ledger.some((r) => r.reason === 'boutique' && r.delta === -o.price));
    await call('D', { op: 'shop_buy', key: o.key }); await call('D', { op: 'shop_buy', key: o.key });
    assert.ok(!(await call('D', { op: 'shop_buy', key: o.key })).ok, 'limite par jour');
    assert.ok(!(await call('D', { op: 'shop_buy', key: 'daily:1999-01-01:oeuf' })).ok, 'offre inconnue');
    prof('D').nuggets = 100; assert.ok(!(await call('D', { op: 'shop_buy', key: l.weekly.offers[0].key })).ok, 'pas assez de nuggets'); assert.strictEqual(prof('D').nuggets, 100);
    prof('D').nuggets = 500; prof('D').plumes = 2; const wk = await call('D', { op: 'shop_buy', key: l.weekly.offers[0].key }); assert.ok(!wk.ok && /plume/.test(wk.error), 'pas assez de plumes'); assert.strictEqual(prof('D').nuggets, 500);
    prof('D').plumes = 3; const wk2 = await call('D', { op: 'shop_buy', key: l.weekly.offers[0].key }); assert.ok(wk2.ok, wk2.error); assert.strictEqual(prof('D').nuggets, 300); assert.strictEqual(prof('D').plumes, 0);
    assert.ok(DB.nugget_ledger.some((r) => r.user_id === 'D' && r.currency === 'plumes' && r.delta === -3 && r.reason === 'boutique'));
    prof('D').nuggets = 100;
    assert.ok(!(await call('D', { op: 'admin_offers', action: 'save', offer: { kind: 'card', title: 'x', price: 1, card_id: 'oeuf' } })).ok, 'réservé au propriétaire');
    assert.ok(!(await call('ADM', { op: 'admin_offers', action: 'save', offer: { kind: 'card', title: 'x', price: 1, card_id: 'oeuf' } })).ok, 'un admin ne crée pas d\'offre');
    assert.ok(!(await call('OWN', { op: 'admin_offers', action: 'save', offer: { kind: 'card', title: 'x', price: -1, card_id: 'oeuf' } })).ok);
    assert.ok(!(await call('OWN', { op: 'admin_offers', action: 'save', offer: { kind: 'bundle', title: 'x', price: 5, bundle: { cards: {}, boosters: 0 } } })).ok, 'lot vide');
    assert.ok((await call('OWN', { op: 'admin_offers', action: 'save', offer: { kind: 'card', title: 'Poule Halloween (promo)', price: 30, original_price: 60, card_id: 'poule_espion', ends_at: new Date(Date.now() + 86400000).toISOString() } })).ok);
    assert.ok((await call('OWN', { op: 'admin_offers', action: 'save', offer: { kind: 'bundle', title: 'Lot ferme', price: 80, limit_per_user: 1, bundle: { cards: { poule: 2 }, boosters: 1 } } })).ok);
    assert.ok((await call('OWN', { op: 'admin_offers', action: 'save', offer: { kind: 'card', title: 'Expirée', price: 5, card_id: 'oeuf', ends_at: new Date(Date.now() - 1000).toISOString() } })).ok);
    const l2 = await call('D', { op: 'shop_list' }); assert.strictEqual(l2.offers.length, 2, "l'offre expirée est cachée");
    const promo = l2.offers.find((x) => x.original_price === 60); assert.strictEqual(promo.price, 30);
    prof('D').nuggets = 200; const fb = boosters('D'); const pb = owned('D').poule || 0;
    const lot = l2.offers.find((x) => x.kind === 'bundle'); assert.ok((await call('D', { op: 'shop_buy', key: lot.key })).ok);
    assert.strictEqual(prof('D').nuggets, 120); assert.strictEqual(boosters('D'), fb + 1, 'le booster du lot va dans l\'inventaire (collection la plus récente)'); assert.strictEqual(owned('D').poule, pb + 2);
    assert.ok(!(await call('D', { op: 'shop_buy', key: lot.key })).ok, 'limite 1 par joueur');
    const all = await call('OWN', { op: 'admin_offers' }); assert.strictEqual(all.offers.length, 3);
    assert.ok((await call('OWN', { op: 'admin_offers', action: 'delete', id: all.offers[0].id })).ok); assert.strictEqual(DB.shop_offers.length, 2);
  });

  await t('partie aléatoire : le premier attend, le second le rejoint, chrono de 5 minutes pour chacun', async () => {
    const a = await call('A', { op: 'quick_play' }); assert.ok(a.ok && a.waiting && a.match_id);
    const a2 = await call('A', { op: 'quick_play' }); assert.ok(a2.waiting && a2.match_id === a.match_id); // rappel : même partie, pas de doublon
    assert.strictEqual(DB.matches.filter((m) => m.p0 === 'A' && m.status === 'waiting').length, 1);
    const b = await call('B', { op: 'quick_play' }); assert.ok(b.ok && b.started && b.match_id === a.match_id && b.view.clock.left[0] === 300000 && b.view.clock.left[1] === 300000);
    const m = DB.matches.find((x) => x.id === a.match_id); assert.strictEqual(m.mode, 'random'); assert.strictEqual(m.status, 'playing');
    const va = DB.match_views.find((v) => v.match_id === a.match_id && v.user_id === 'A').view; assert.ok(va.clock && va.clock.turn === 0);
    jb.rand = a.match_id;
  });
  await t('chrono : le temps de réflexion est décompté, puis temps écoulé = défaite sans nuggets', async () => {
    const m = DB.matches.find((x) => x.id === jb.rand); const nug = prof('A').nuggets;
    // 10 s ont passé au tour du joueur 1
    m.clock.since = new Date(Date.now() - 10000).toISOString();
    const v = DB.match_views.find((x) => x.match_id === jb.rand && x.user_id === 'A').view; G.setRules(v.rules);
    const c = v.players[0].hand.find((k) => G.def(k).kind === 'egg') || v.players[0].hand[0];
    const r = await call('A', { op: 'move', match_id: jb.rand, action: { type: 'discard', uid: c.uid } }); assert.ok(r.ok);
    const m2 = DB.matches.find((x) => x.id === jb.rand); assert.ok(m2.clock.left[0] <= 290500 && m2.clock.left[0] >= 289000, 'décompte : ' + m2.clock.left[0]);
    // le chrono du joueur dont c'est le tour est épuisé : l'adversaire le constate
    const turn = m2.clock.turn; m2.clock.since = new Date(Date.now() - 400000).toISOString();
    const early = await call(turn === 0 ? 'B' : 'A', { op: 'claim_timeout', match_id: jb.rand }); assert.ok(early.ok && early.view && early.view.winner === 1 - turn);
    const fin = DB.matches.find((x) => x.id === jb.rand); assert.strictEqual(fin.status, 'finished'); assert.strictEqual(fin.winner, 1 - turn);
    const loserId = turn === 0 ? 'A' : 'B'; const lv = DB.match_views.find((x) => x.match_id === jb.rand && x.user_id === loserId).view; assert.ok(lv.reward && lv.reward.timeout && lv.reward.gain === 0);
    assert.ok(!(await call('A', { op: 'claim_timeout', match_id: jb.rand })).ok); // déjà terminée
  });
  await t('chrono : un coup joué après le temps écoulé est refusé et fait perdre', async () => {
    const a = await call('A', { op: 'quick_play' }); const b = await call('B', { op: 'quick_play' }); assert.ok(b.started);
    const live = await call('A', { op: 'inbox' }); assert.strictEqual(live.live, a.match_id); // retour automatique sur une partie chronométrée
    const m = DB.matches.find((x) => x.id === a.match_id); m.clock.since = new Date(Date.now() - 400000).toISOString();
    const v = DB.match_views.find((x) => x.match_id === a.match_id && x.user_id === 'A').view;
    const r = await call('A', { op: 'move', match_id: a.match_id, action: { type: 'discard', uid: v.players[0].hand[0].uid } });
    assert.ok(r.ok && r.timeout && r.view.winner === 1); assert.strictEqual(DB.matches.find((x) => x.id === a.match_id).status, 'finished');
    assert.strictEqual((await call('A', { op: 'inbox' })).live, null);
  });
  await t('partie aléatoire : annuler l\'attente, et ne pas retomber sur un joueur bloqué', async () => {
    const a = await call('A', { op: 'quick_play' }); assert.ok(a.waiting);
    assert.ok((await call('A', { op: 'cancel_wait', match_id: a.match_id })).ok); assert.strictEqual(DB.matches.find((x) => x.id === a.match_id).status, 'finished');
    const b = await call('B', { op: 'quick_play' }); assert.ok(b.waiting && b.match_id !== a.match_id); // l'annulée n'est plus proposée
    DB.blocks.push({ blocker: 'A', blocked: 'B' });
    const a2 = await call('A', { op: 'quick_play' }); assert.ok(a2.waiting && a2.match_id !== b.match_id); // A est bloqué avec B : pas de rencontre
    DB.blocks.splice(DB.blocks.findIndex((x) => x.blocker === 'A' && x.blocked === 'B'), 1);
    DB.matches.filter((x) => x.status === 'waiting').forEach((x) => { x.status = 'finished'; });
  });
  await t('partie entre amis : chrono en option, sans chrono la partie est reprenable', async () => {
    const c1 = await call('A', { op: 'create', chrono: true }); assert.deepStrictEqual(DB.matches.find((x) => x.id === c1.match_id).clock, { total_ms: 300000 });
    const j1 = await call('B', { op: 'join', code: c1.code }); assert.ok(j1.ok && j1.view.clock && j1.view.clock.left[0] === 300000);
    const c2 = await call('A', { op: 'create' }); assert.strictEqual(DB.matches.find((x) => x.id === c2.match_id).clock, null);
    const j2 = await call('B', { op: 'join', code: c2.code }); assert.ok(j2.ok && !j2.view.clock && DB.matches.find((x) => x.id === c2.match_id).mode === 'friend');
    assert.ok(!(await call('A', { op: 'claim_timeout', match_id: c2.match_id })).ok); // sans chrono : rien à constater
    DB.matches.filter((x) => x.status !== 'finished').forEach((x) => { x.status = 'finished'; });
  });
  // ---------- multijoueur : 3 à 8 joueurs ----------
  const seatsRow = (id) => { const m = DB.matches.find((x) => x.id === id); return m.players; };
  async function playOutN(matchId) {
    for (let i = 0; i < 6000; i++) {
      const row = DB.matches.find((x) => x.id === matchId); if (row.status === 'finished') return row;
      const turn = row.state.turn; const u = row.players[turn]; const v = DB.match_views.find((x) => x.match_id === matchId && x.user_id === u).view; G.setRules(v.rules);
      const cards = v.players[turn].hand; let done = false;
      for (const c of cards) { const tg = G.targets(v, turn, c.uid); const slots = tg.direct ? [0] : tg.slots; const pt = G.playTargets(v, turn, c.uid);
        if (slots.length) { const r = await call(u, { op: 'move', match_id: matchId, action: { type: 'play', uid: c.uid, slot: slots[0], target: pt.length > 1 ? pt[pt.length - 1] : undefined } }); if (r.ok) { done = true; break; } } }
      if (!done) { const col = v.players[turn].slots.findIndex((_, k) => G.canCollect(v, turn, k)); if (col >= 0) { const ch = G.collectTargets(v, turn, col); done = (await call(u, { op: 'move', match_id: matchId, action: { type: 'collect', slot: col, target: ch.length > 1 ? ch[0] : undefined } })).ok; } }
      if (!done && cards.length) done = (await call(u, { op: 'move', match_id: matchId, action: { type: 'discard', uid: cards[0].uid } })).ok;
      const r2 = DB.matches.find((x) => x.id === matchId); if (r2.state.turn === turn && r2.status === 'playing') await call(u, { op: 'move', match_id: matchId, action: { type: 'end' } });
    }
    throw new Error('partie trop longue');
  }
  await t('multi : salon entre amis à 4 places, le créateur lance à 3 ; pioche de 3 decks', async () => {
    ['A', 'B', 'D', 'ADM'].forEach((u) => { prof(u).earned_today = 0; });
    const c = await call('A', { op: 'create', size: 4 }); assert.ok(c.ok); assert.strictEqual(DB.matches.find((x) => x.id === c.match_id).max_players, 4);
    const jb2 = await call('B', { op: 'join', code: c.code }); assert.ok(jb2.ok && jb2.waiting && jb2.players === 2 && jb2.max === 4 && !jb2.view);
    assert.ok((await call('B', { op: 'join', code: c.code })).waiting, 'rejoindre deux fois : déjà dedans');
    assert.ok(!(await call('B', { op: 'start_match', match_id: c.match_id })).ok, 'seul le créateur lance');
    const jd = await call('D', { op: 'join', code: c.code }); assert.ok(jd.waiting && jd.players === 3);
    const lob = await call('D', { op: 'lobby', match_id: c.match_id }); assert.ok(lob.ok && lob.waiting && lob.max === 4 && !lob.host); assert.deepStrictEqual(lob.players, ['userA', 'userB', 'userD']);
    assert.ok(!(await call('C', { op: 'lobby', match_id: c.match_id })).ok, 'pas pour les autres');
    const st = await call('A', { op: 'start_match', match_id: c.match_id }); assert.ok(st.ok && st.started && st.view.playerCount === 3);
    const m = DB.matches.find((x) => x.id === c.match_id); assert.strictEqual(m.status, 'playing'); assert.deepStrictEqual(m.players, ['A', 'B', 'D']);
    assert.strictEqual(m.state.deck.length + m.state.players.reduce((a, p) => a + p.hand.length, 0), 135);
    assert.strictEqual(DB.match_views.filter((x) => x.match_id === c.match_id).length, 3);
    const vd = DB.match_views.find((x) => x.match_id === c.match_id && x.user_id === 'D').view; assert.strictEqual(vd.me, 2); assert.strictEqual(vd.players[0].hand.length, 0); assert.strictEqual(vd.players[2].hand.length, 5);
    assert.ok((await call('D', { op: 'lobby', match_id: c.match_id })).started, 'le salon renvoie la partie commencée');
    assert.ok(!(await call('ADM', { op: 'join', code: c.code })).ok, 'trop tard pour entrer');
    jb.multi = c.match_id;
  });
  await t('multi : un joueur abandonne, la partie continue ; fin de partie : gains pour chacun, 0 pour celui parti', async () => {
    const id = jb.multi; const n0 = { A: prof('A').nuggets, B: prof('B').nuggets, D: prof('D').nuggets };
    const r = await call('B', { op: 'resign', match_id: id }); assert.ok(r.ok && r.view.players[1].out && r.view.winner === null);
    const m = DB.matches.find((x) => x.id === id); assert.strictEqual(m.status, 'playing'); assert.ok(!(await call('B', { op: 'resign', match_id: id })).ok);
    assert.ok(!(await call('B', { op: 'move', match_id: id, action: { type: 'end' } })).ok, 'un joueur parti ne joue plus');
    const row = await playOutN(id); assert.ok(row.winner === 0 || row.winner === 2);
    assert.strictEqual(prof('B').nuggets, n0.B, 'parti : rien'); 
    const sc = row.state.players.map((p) => p.nuggets);
    assert.strictEqual(prof('A').nuggets, n0.A + Math.min(sc[0], 50)); assert.strictEqual(prof('D').nuggets, n0.D + Math.min(sc[2], 50));
    const vb = DB.match_views.find((x) => x.match_id === id && x.user_id === 'B').view; assert.ok(vb.reward.resigned && vb.reward.gain === 0 && vb.reward.rank === 3);
    const vw = DB.match_views.find((x) => x.match_id === id && x.user_id === seatsRow(id)[row.winner]).view; assert.strictEqual(vw.reward.rank, 1); assert.deepStrictEqual(vw.standings.length, 3);
  });
  await t('multi : la dernière place prise lance la partie ; le Poul\'espion vise le joueur choisi', async () => {
    const c = await call('A', { op: 'create', size: 3 }); await call('B', { op: 'join', code: c.code }); const j = await call('D', { op: 'join', code: c.code });
    assert.ok(j.ok && j.started && j.view.playerCount === 3);
    const m = DB.matches.find((x) => x.id === c.match_id); const s = m.state;
    s.players[0].hand[0] = { uid: 9001, id: 'poule_espion' }; s.players[0].slots[0] = { egg: { uid: 9002, id: 'oeuf' }, chick: { uid: 9003, id: 'poussin' }, hen: null };
    const no = await call('A', { op: 'move', match_id: c.match_id, action: { type: 'play', uid: 9001, slot: 0 } }); assert.ok(!no.ok && /espionner/.test(no.error));
    const yes = await call('A', { op: 'move', match_id: c.match_id, action: { type: 'play', uid: 9001, slot: 0, target: 2 } }); assert.ok(yes.ok, yes.error);
    assert.strictEqual(yes.view.reveal.of, 2); assert.deepStrictEqual(yes.view.reveal.cards, m.state.players[2].hand.map((x) => x.id));
    m.status = 'finished';
  });
  await t('multi : chrono à 3 : temps écoulé = le joueur sort, la partie continue avec le chrono du suivant', async () => {
    const c = await call('A', { op: 'create', size: 3, chrono: true }); await call('B', { op: 'join', code: c.code }); const j = await call('D', { op: 'join', code: c.code });
    assert.deepStrictEqual(j.view.clock.left, [300000, 300000, 300000]);
    const m = DB.matches.find((x) => x.id === c.match_id); m.clock.since = new Date(Date.now() - 400000).toISOString();
    const r = await call('D', { op: 'claim_timeout', match_id: c.match_id }); assert.ok(r.ok && r.view.players[0].out && r.view.winner === null);
    const m2 = DB.matches.find((x) => x.id === c.match_id); assert.strictEqual(m2.status, 'playing'); assert.strictEqual(m2.clock.turn, 1); assert.strictEqual(m2.clock.left[0], 0);
    assert.strictEqual((await call('A', { op: 'inbox' })).live, null, 'plus de retour automatique pour celui qui est sorti');
    assert.strictEqual((await call('B', { op: 'inbox' })).live, c.match_id);
    await call('B', { op: 'resign', match_id: c.match_id }); const fin = DB.matches.find((x) => x.id === c.match_id);
    assert.strictEqual(fin.status, 'finished'); assert.strictEqual(fin.winner, 2);
    const va = DB.match_views.find((x) => x.match_id === c.match_id && x.user_id === 'A').view; assert.ok(va.reward.timeout);
  });
  await t('multi : file aléatoire à 4 : regroupement par taille, départ quand c\'est plein', async () => {
    const a = await call('A', { op: 'quick_play', size: 4 }); assert.ok(a.waiting && a.max === 4);
    const b2 = await call('B', { op: 'quick_play', size: 2 }); assert.ok(b2.waiting && b2.match_id !== a.match_id, 'pas la même taille');
    const b = await call('B', { op: 'quick_play', size: 4 }); assert.ok(b.waiting && b.match_id === a.match_id && b.players === 2);
    assert.strictEqual(DB.matches.find((x) => x.id === b2.match_id).status, 'finished', 'la file à 2 de B est quittée');
    const d = await call('D', { op: 'quick_play', size: 4 }); assert.strictEqual(d.match_id, a.match_id);
    const z = await call('ADM', { op: 'quick_play', size: 4 }); assert.ok(z.started && z.view.playerCount === 4 && z.view.clock.left.length === 4);
    DB.matches.find((x) => x.id === a.match_id).status = 'finished';
  });
  await t('multi : file à 8 pas remplie : départ après le délai avec les joueurs présents ; les absents sont retirés', async () => {
    const a = await call('A', { op: 'quick_play', size: 8 }); await call('B', { op: 'quick_play', size: 8 }); await call('D', { op: 'quick_play', size: 8 });
    const m = DB.matches.find((x) => x.id === a.match_id); assert.strictEqual(m.players.length, 3);
    m.seen.D = new Date(Date.now() - 60000).toISOString();   // D a fermé l'appli
    const a2 = await call('A', { op: 'quick_play', size: 8 }); assert.ok(a2.waiting && a2.players === 2, 'D retiré de la file');
    m.created_at = new Date(Date.now() - 120000).toISOString();
    const a3 = await call('A', { op: 'quick_play', size: 8 }); assert.ok(a3.started && a3.view.playerCount === 2, 'lancée à 2 faute de monde');
    DB.matches.find((x) => x.id === a.match_id).status = 'finished';
  });
  await t('multi : invitations : plusieurs amis dans le même salon ; quitter le salon libère la place', async () => {
    DB.friendships.push({ a: 'A', b: 'ADM', status: 'accepted', requested_by: 'A' }, { a: 'ADM', b: 'A', status: 'accepted', requested_by: 'A' });
    const i1 = await call('A', { op: 'invite_send', user_id: 'B', size: 3 }); assert.ok(i1.ok, i1.error);
    assert.strictEqual(DB.matches.find((x) => x.id === i1.match_id).max_players, 3);
    const i2 = await call('A', { op: 'invite_send', user_id: 'ADM' }); assert.ok(i2.ok, i2.error); assert.strictEqual(i2.match_id, i1.match_id, 'même salon');
    const ib = await call('B', { op: 'inbox' }); const rb = await call('B', { op: 'invite_respond', invite_id: ib.invites[0].id, accept: true }); assert.ok(rb.ok && rb.waiting, 'en attente du 3e');
    assert.ok((await call('B', { op: 'cancel_wait', match_id: i1.match_id })).ok); assert.deepStrictEqual(DB.matches.find((x) => x.id === i1.match_id).players, ['A']);
    assert.strictEqual(DB.matches.find((x) => x.id === i1.match_id).status, 'waiting', 'le salon reste ouvert');
    assert.ok((await call('A', { op: 'cancel_wait', match_id: i1.match_id })).ok); assert.strictEqual(DB.matches.find((x) => x.id === i1.match_id).status, 'finished', 'le créateur annule');
  });

  await t('suspendre un compte : refusé aux joueurs, accepté pour un admin ; un compte suspendu ne peut plus rien faire', async () => {
    assert.ok(!(await call('A', { op: 'ban', user_id: 'B', banned: true })).ok);
    assert.ok((await call('ADM', { op: 'ban', user_id: 'B', banned: true })).ok); assert.deepStrictEqual(banned[0], ['B', '876000h']); assert.strictEqual(prof('B').suspended, true);
    assert.ok(!(await call('ADM', { op: 'ban', user_id: 'ADM', banned: true })).ok); assert.ok(!(await call('B', { op: 'create' })).ok);
  });

  await t('coups simultanés : un seul passe, la partie reste cohérente', async () => {
    const c = await call('A', { op: 'create' }); const j = await call('D', { op: 'join', code: c.code }); assert.ok(j.ok, j.error);
    const v = DB.match_views.find((x) => x.match_id === j.match_id && x.user_id === 'A').view; const h = v.players[0].hand;
    const rs = await Promise.all([call('A', { op: 'move', match_id: j.match_id, action: { type: 'discard', uid: h[0].uid } }), call('A', { op: 'move', match_id: j.match_id, action: { type: 'discard', uid: h[1].uid } })]);
    assert.strictEqual(rs.filter((r) => r.ok).length, 1, JSON.stringify(rs.map((r) => r.error || 'ok')));
    assert.strictEqual(DB.matches.find((x) => x.id === j.match_id).rev, 1);
    DB.matches.find((x) => x.id === j.match_id).status = 'finished';
  });
  await t("booster spécial : vendu en plumes d'or (et en nuggets si le prix l'exige)", async () => {
    DB.collections.push({ id: 'speciale', is_base: false, released: true, purchasable: true, cards_per_pack: 3, created_at: 0.5, price_nuggets: 0, price_plumes: 2 });
    ['poule_epique', 'pouss_infiltre', 'oeuf_or'].forEach((card_id) => DB.collection_cards.push({ collection_id: 'speciale', card_id, copies: 3 }));
    const p = prof('D'); p.nuggets = 0; p.plumes = 1; const have = () => ((DB.player_boosters.find((r) => r.user_id === 'D' && r.collection_id === 'speciale') || {}).qty) || 0;
    const key = 'booster:speciale';
    const no = await call('D', { op: 'shop_buy', key }); assert.ok(!no.ok && /plume/.test(no.error)); assert.strictEqual(p.plumes, 1); assert.strictEqual(have(), 0);
    p.plumes = 2; const yes = await call('D', { op: 'shop_buy', key }); assert.ok(yes.ok, yes.error); assert.strictEqual(p.plumes, 0); assert.strictEqual(have(), 1);
    assert.ok(DB.nugget_ledger.some((r) => r.user_id === 'D' && r.currency === 'plumes' && r.delta === -2 && r.reason === 'boutique'));
    const nb = Object.values(owned('D')).reduce((a, b) => a + b, 0); assert.ok((await call('D', { op: 'open_booster', collection_id: 'speciale' })).ok); assert.strictEqual(Object.values(owned('D')).reduce((a, b) => a + b, 0), nb + 3);
    DB.collections.find((c) => c.id === 'speciale').price_nuggets = 30; p.plumes = 5; p.nuggets = 10; assert.ok(!(await call('D', { op: 'shop_buy', key })).ok); assert.strictEqual(p.plumes, 5);
    p.nuggets = 30; assert.ok((await call('D', { op: 'shop_buy', key })).ok); assert.strictEqual(p.nuggets, 0); assert.strictEqual(p.plumes, 3); assert.strictEqual(have(), 1);
    DB.collections.splice(DB.collections.findIndex((c) => c.id === 'speciale'), 1); DB.player_boosters = DB.player_boosters.filter((r) => r.collection_id !== 'speciale'); p.plumes = 0;
  });
  await t('code ami : retrouver un joueur par son code complet, jamais par un début de pseudo', async () => {
    const mine = prof('D').friend_code; assert.match(mine, /^PP-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    const f = await call('A', { op: 'find_player', q: mine.toLowerCase().replace(/-/g, ' ') }); assert.ok(f.ok && f.players.length === 1 && f.players[0].id === 'D');
    assert.ok(!(await call('A', { op: 'find_player', q: 'user' })).ok, 'plus de recherche par début de pseudo'); assert.ok(!(await call('A', { op: 'find_player', q: 'userD' })).ok);
    assert.strictEqual((await call('A', { op: 'find_player', q: 'PP-ZZZZ-9999' })).players.length, 0); assert.strictEqual((await call('D', { op: 'find_player', q: mine })).players.length, 0, 'pas soi-même');
  });
  await t('pseudo : format, unicité sans tenir compte des majuscules, délai de 30 jours', async () => {
    for (const bad of ['a', 'x'.repeat(17), '<b>ok</b>', 'avec espace']) assert.ok(!(await call('D', { op: 'set_username', username: bad })).ok, bad);
    assert.ok(!(await call('D', { op: 'set_username', username: 'USERA' })).ok, 'déjà pris, même en majuscules');
    assert.ok((await call('D', { op: 'set_username', username: 'Fermier_D' })).ok); assert.strictEqual(prof('D').username, 'Fermier_D');
    const again = await call('D', { op: 'set_username', username: 'Autre' }); assert.ok(!again.ok && /jour/.test(again.error));
    prof('D').username_changed_at = new Date(Date.now() - 31 * 86400000).toISOString(); assert.ok((await call('D', { op: 'set_username', username: 'userD' })).ok);
  });
  await t('admin : liste des joueurs, recherche par code ou pseudo, réinitialisation de pseudo', async () => {
    assert.ok(!(await call('A', { op: 'admin_players' })).ok, 'réservé aux admins');
    const all = await call('ADM', { op: 'admin_players' }); assert.ok(all.ok && all.players.length >= 5 && all.players.every((p) => p.friend_code) && all.has_more === false);
    assert.deepStrictEqual((await call('ADM', { op: 'admin_players', q: prof('A').friend_code })).players.map((p) => p.id), ['A']);
    assert.ok((await call('ADM', { op: 'admin_players', q: 'usera' })).players.some((p) => p.id === 'A'));
    assert.ok(!(await call('A', { op: 'reset_username', user_id: 'D' })).ok);
    const r = await call('ADM', { op: 'reset_username', user_id: 'A' }); assert.ok(r.ok && /^joueur\d{4}$/.test(prof('A').username) && prof('A').username_changed_at === null); prof('A').username = 'userA';
    assert.ok(!(await call('ADM', { op: 'reset_username', user_id: 'OWN' })).ok, "un admin ne touche pas au propriétaire");
    assert.ok(DB.admin_log.some((l) => l.action === 'réinitialiser le pseudo'));
  });
  await t('rôles : seul le propriétaire nomme les admins ; un admin ne suspend pas un admin', async () => {
    assert.ok(!(await call('ADM', { op: 'set_role', user_id: 'D', role: 'admin' })).ok, 'un admin ne nomme personne'); assert.ok(!(await call('OWN', { op: 'set_role', user_id: 'OWN', role: 'player' })).ok);
    assert.ok(!(await call('OWN', { op: 'set_role', user_id: 'D', role: 'chef' })).ok);
    assert.ok((await call('OWN', { op: 'set_role', user_id: 'D', role: 'admin' })).ok); assert.strictEqual(prof('D').role, 'admin');
    assert.ok(!(await call('ADM', { op: 'ban', user_id: 'D', banned: true })).ok, 'un admin ne suspend pas un autre admin'); assert.ok(!(await call('D', { op: 'ban', user_id: 'OWN', banned: true })).ok);
    assert.ok(!(await call('ADM', { op: 'ban', user_id: 'OWN', banned: true })).ok, 'ni le propriétaire');
    assert.ok((await call('OWN', { op: 'ban', user_id: 'D', banned: true })).ok); assert.ok((await call('OWN', { op: 'ban', user_id: 'D', banned: false })).ok); prof('D').suspended = false;
    assert.ok((await call('OWN', { op: 'set_role', user_id: 'D', role: 'player' })).ok); assert.strictEqual(prof('D').role, 'player');
    assert.ok(DB.admin_log.length >= 3 && DB.admin_log.every((l) => l.actor_name));
  });
  await t('réglages admin : limites vérifiées, decks qui deviendraient invalides signalés', async () => {
    const ok = { rules: { WIN: 20, HAND: 5, SLOTS: 4 }, deck: D.rules({}), economy: D.economy({}) };
    assert.ok(!(await call('A', { op: 'admin_rules', ...ok })).ok, 'réservé au propriétaire'); assert.ok(!(await call('ADM', { op: 'admin_rules', ...ok })).ok, 'un admin ne règle pas le jeu');
    assert.ok(!(await call('OWN', { op: 'admin_rules', ...ok, rules: { ...ok.rules, WIN: 0 } })).ok);
    assert.ok(!(await call('OWN', { op: 'admin_rules', ...ok, economy: { ...ok.economy, SPECIAL_CHANCE: 2 } })).ok);
    const bad = { ...ok, deck: D.rules({ SIZE: 44 }) }; const w = await call('OWN', { op: 'admin_rules', ...bad }); assert.ok(!w.ok && w.needs_confirm && w.invalid >= 1, JSON.stringify(w));
    assert.ok(!DB.settings.some((s) => s.key === 'deck'), 'rien enregistré sans confirmation');
    assert.ok((await call('OWN', { op: 'admin_rules', ...bad, confirm: true })).ok); assert.strictEqual(DB.settings.find((s) => s.key === 'deck').value.SIZE, 44);
    assert.ok((await call('OWN', { op: 'admin_rules', ...ok })).ok); assert.strictEqual(DB.settings.find((s) => s.key === 'deck').value.SIZE, 45);
  });
  await t('extension pirate : le serveur transmet les effets (vol de série, coffre, navire) aux règles de la partie', async () => {
    DB.series.push({ id: 'pirate', name: 'Pirate', multiplier: 1, steal: 3 });
    DB.cards.push({ id: 'coffre_t', name: 'Coffre', kind: 'instant', gold: false, series: null, text: '', value: 3, on_play: null, spy: false, epic: false, image: null, suspended: false, rarity: 'rare', fx: 'gamble' });
    const c = await call('A', { op: 'create' }); assert.ok(c.code, JSON.stringify(c)); const j = await call('D', { op: 'join', code: c.code }); assert.ok(j.ok, j.error);
    const rules = j.view.rules; assert.strictEqual(rules.CONFIG.SERIES.pirate.steal, 3); assert.strictEqual(rules.DEFS.coffre_t.fx, 'gamble');
    DB.series.pop(); DB.cards.pop(); DB.matches.find((x) => x.id === j.match_id).status = 'finished';
  });
  await t("suspendre une carte : admin ou propriétaire seulement, journalisé ; l'inbox compte les boosters", async () => {
    assert.ok(!(await call('D', { op: 'admin_card_suspend', card_id: 'ble', suspended: true })).ok, 'un joueur ne suspend pas');
    assert.ok(!(await call('ADM', { op: 'admin_card_suspend', card_id: 'nope', suspended: true })).ok);
    assert.ok((await call('ADM', { op: 'admin_card_suspend', card_id: 'ble', suspended: true })).ok); assert.strictEqual(DB.cards.find((c) => c.id === 'ble').suspended, true);
    assert.ok(DB.admin_log.some((l) => l.action === 'suspendre une carte'));
    assert.ok((await call('OWN', { op: 'admin_card_suspend', card_id: 'ble', suspended: false })).ok); assert.strictEqual(DB.cards.find((c) => c.id === 'ble').suspended, false);
    DB.player_boosters.push({ user_id: 'C', collection_id: 'collection_1', qty: 2 }); assert.strictEqual((await call('C', { op: 'inbox' })).boosters, 2);
    DB.player_boosters = DB.player_boosters.filter((r) => r.user_id !== 'C');
  });
  await t('suppression de compte : pseudo à confirmer, parties en cours terminées, propriétaire protégé', async () => {
    const c = await call('A', { op: 'create' }); const j = await call('D', { op: 'join', code: c.code }); assert.ok(j.ok, j.error);
    assert.ok(!(await call('D', { op: 'delete_account', confirm: 'nope' })).ok); assert.ok(!(await call('OWN', { op: 'delete_account', confirm: 'userOWN' })).ok, 'le propriétaire ne se supprime pas');
    assert.ok((await call('D', { op: 'delete_account', confirm: ' USERD ' })).ok); assert.ok(!prof('D'), 'profil supprimé'); assert.deepStrictEqual(deleted, ['D']);
    const m = DB.matches.find((x) => x.id === j.match_id); assert.strictEqual(m.status, 'finished'); assert.strictEqual(m.winner, 0);
    assert.strictEqual(DB.match_views.find((v) => v.match_id === j.match_id && v.user_id === 'A').view.winner, 0, "l'adversaire voit sa victoire");
    assert.ok(!(await call('D', { op: 'inbox' })).ok);
  });
  await t('sans connexion : refusé', async () => { assert.ok(!(await call('', { op: 'create' })).ok); });
  console.log(`\n${n} tests serveur réussis`);
})().catch((e) => { console.error('\nFAIL', e.message, e.stack.split('\n').slice(1, 3).join('\n')); process.exit(1); });
function D_give(u, card_id, qty) { const r = DB.player_cards.find((x) => x.user_id === u && x.card_id === card_id); if (r) r.qty += qty; else DB.player_cards.push({ user_id: u, card_id, qty }); }
