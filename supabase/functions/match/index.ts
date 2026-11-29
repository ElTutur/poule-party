// Fonction serveur de Poule Party : parties en ligne (mêmes règles que le client), decks, boosters, nuggets.
// Déploiement : voir le guide d'installation.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import './cards.js';
import './game.js';
import './decks.js';
import './time.js';
import { handleSocial } from './social.ts';

const G = (globalThis as any).PPGame;
const D = (globalThis as any).PPDecks;
const T = (globalThis as any).PPTime;   // jours à l'heure de Paris
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const fail = (error: string, status = 200, extra: any = {}) => json({ ok: false, error, ...extra }, status);
const today = () => T.day(new Date());   // jour de Paris (plafonds du jour)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
    const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: u } = await asUser.auth.getUser();
    if (!u?.user) return fail('Connecte-toi pour jouer en ligne.', 401);
    const uid = u.user.id;
    const { data: me } = await db.from('profiles').select('*').eq('id', uid).maybeSingle();
    if (!me) return fail('Profil introuvable.');
    if (me.suspended) return fail('Ce compte est suspendu.', 403);
    const body = await req.json();

    // ---------- administrateur : bloquer / débloquer la connexion d'un compte ----------
    if (body.op === 'ban') {
      if (me.role !== 'admin' && me.role !== 'owner') return fail('Réservé aux administrateurs.', 403);
      if (body.user_id === uid) return fail('Tu ne peux pas te suspendre toi-même.');
      const { data: tgt } = await db.from('profiles').select('id, username, role').eq('id', String(body.user_id || '')).maybeSingle();
      if (!tgt) return fail('Joueur introuvable.');
      if (tgt.role === 'owner' || (tgt.role === 'admin' && me.role !== 'owner')) return fail('Seul le propriétaire peut suspendre un administrateur.', 403);
      const banned = !!body.banned;
      await logAdmin(db, me, banned ? 'suspendre' : 'réactiver', tgt, {});
      const r = await db.auth.admin.updateUserById(body.user_id, { ban_duration: banned ? '876000h' : 'none' });
      if (r.error) return fail(r.error.message);
      await db.from('profiles').update({ suspended: banned }).eq('id', body.user_id);
      if (banned) await db.from('matches').update({ status: 'finished' }).in('status', ['waiting', 'playing']).or(`p0.eq.${body.user_id},p1.eq.${body.user_id}`);
      return json({ ok: true });
    }

    // ---------- administrateur : suspendre / réactiver une carte (le reste de la création de cartes est réservé au propriétaire) ----------
    if (body.op === 'admin_card_suspend') {
      if (me.role !== 'admin' && me.role !== 'owner') return fail('Réservé aux administrateurs.', 403);
      const { data: c } = await db.from('cards').select('id, name, suspended').eq('id', String(body.card_id || '')).maybeSingle();
      if (!c) return fail('Carte introuvable.');
      const val = !!body.suspended;
      const { error } = await db.from('cards').update({ suspended: val }).eq('id', c.id);
      if (error) return fail(error.message);
      await logAdmin(db, me, val ? 'suspendre une carte' : 'réactiver une carte', null, { carte: c.name });
      return json({ ok: true, suspended: val });
    }

    // ---------- enregistrer / renommer / équiper un de ses 5 decks ----------
    if (body.op === 'save_deck' || body.op === 'rename_deck' || body.op === 'equip_deck') {
      const eq = await equippedSlot(db, uid);
      const slot = body.slot == null ? eq : body.slot;
      if (!Number.isInteger(slot) || slot < 1 || slot > 5) return fail('Emplacement de deck invalide.');
      const cards = cardMap(await allCards(db)); const drules = D.rules(await setting(db, 'deck', {}));
      const cur = await slotOf(db, uid, slot, eq);
      if (body.op === 'rename_deck') {
        const name = cleanName(body.name); if (!name) return fail('Donne un nom à ton deck (1 à 20 caractères).');
        const { error } = await db.from('player_deck_slots').upsert({ user_id: uid, slot, name, cards: cur.cards, updated_at: new Date().toISOString() });
        if (error) return fail(error.message);
        return json({ ok: true });
      }
      if (body.op === 'equip_deck') {
        const r = D.validateDeck(cur.cards, cards, await ownedOf(db, uid), drules);
        if (!r.ok) return fail(`Ce deck n'est pas prêt : ${r.errors[0]}`, 200, { errors: r.errors });
        const { error } = await db.from('player_decks').upsert({ user_id: uid, cards: cur.cards, slot, updated_at: new Date().toISOString() });
        if (error) return fail(error.message);
        return json({ ok: true });
      }
      const deck: Record<string, number> = {};
      for (const [id, n] of Object.entries(body.cards || {})) { if (!Number.isInteger(n) || (n as number) < 0) return fail('Quantité invalide.'); if ((n as number) > 0) deck[id] = n as number; }
      const r = D.validateDeck(deck, cards, await ownedOf(db, uid), drules);
      const hard = r.errors.filter((e: string) => /maximum par deck|Tu n'as que|Carte inconnue|Quantité/.test(e));
      if (hard.length) return fail(hard[0], 200, { errors: r.errors });
      if (slot === eq && !r.ok) return fail(r.errors[0], 200, { errors: r.errors }); // le deck équipé doit rester jouable
      const name = body.name == null ? cur.name : cleanName(body.name);
      if (!name) return fail('Nom de deck invalide (1 à 20 caractères).');
      const now = new Date().toISOString();
      const up = await db.from('player_deck_slots').upsert({ user_id: uid, slot, name, cards: deck, updated_at: now });
      if (up.error) return fail(up.error.message);
      if (slot === eq) { const { error } = await db.from('player_decks').upsert({ user_id: uid, cards: deck, slot, updated_at: now }); if (error) return fail(error.message); }
      return json({ ok: true, valid: r.ok, errors: r.ok ? [] : r.errors });
    }

    // ---------- ouvrir un booster ----------
    if (body.op === 'open_booster') {   // on ouvre un booster qu'on possède (achat : boutique)
      const { data: col } = await db.from('collections').select('*').eq('id', String(body.collection_id || '')).maybeSingle();
      if (!col || col.is_base || !col.released) return fail('Collection indisponible.');
      const econ = D.economy(await setting(db, 'economy', {}));
      const cards = cardMap(await allCards(db));
      const { data: links } = await db.from('collection_cards').select('*').eq('collection_id', col.id);
      const pool = (links || []).filter((l: any) => cards[l.card_id] && !cards[l.card_id].suspended && l.copies > 0).map((l: any) => ({ card_id: l.card_id, weight: l.copies, rarity: cards[l.card_id].rarity }));
      if (!pool.length) return fail('Cette collection est vide.');
      const took = await db.rpc('pp_take_booster', { p_user: uid, p_collection: col.id });   // retrait atomique
      if (took.error || !took.data) return fail("Tu n'as pas de booster de cette collection : tu peux en acheter dans la boutique.");
      const ids: string[] = D.drawBooster(pool, col.cards_per_pack || 3, econ.SPECIAL_CHANCE);
      const add: Record<string, number> = {};
      ids.forEach((id) => { add[id] = (add[id] || 0) + 1; });
      const { error } = await db.rpc('pp_add_cards', { p_user: uid, p_cards: add });   // ajout atomique
      if (error) { await db.rpc('pp_add_boosters', { p_user: uid, p_collection: col.id, p_qty: 1 }); return fail('Ouverture impossible, ton booster est rendu.'); }
      const { data: left } = await db.from('player_boosters').select('qty').eq('user_id', uid).eq('collection_id', col.id).maybeSingle();
      return json({ ok: true, cards: ids, left: left ? left.qty : 0 });
    }

    // ---------- recycler des cartes en nuggets (jamais les cartes du deck de base) ----------
    if (body.op === 'recycle') {
      const qty = body.qty === undefined ? 1 : body.qty;
      if (!Number.isInteger(qty) || qty < 1) return fail('Quantité invalide.');
      const cards = cardMap(await allCards(db)); const card = cards[String(body.card_id || '')];
      if (!card) return fail('Carte inconnue.');
      const econ = D.economy(await setting(db, 'economy', {}));
      const { data: baseCol } = await db.from('collections').select('id').eq('is_base', true).maybeSingle();
      const { data: bl } = baseCol ? await db.from('collection_cards').select('copies').eq('collection_id', baseCol.id).eq('card_id', card.id).maybeSingle() : { data: null };
      const baseCopies = bl ? bl.copies : 0;
      const owned = (await ownedOf(db, uid))[card.id] || 0; const extra = owned - baseCopies;
      if (qty > extra) return fail(extra > 0 ? `Tu peux recycler ${extra} exemplaire(s) de ${card.name} au maximum.` : `Aucun exemplaire de ${card.name} à recycler (les cartes du deck de base sont gardées).`);
      const took = await db.rpc('pp_take_cards', { p_user: uid, p_card: card.id, p_qty: qty, p_keep: baseCopies });   // retrait atomique : jamais plus que ce qu'on possède
      if (took.error || !took.data) return fail('Réessaie dans un instant.');
      const gain = qty * D.recycleValue(card.rarity, econ);
      const paid = await changeProfile(db, uid, (p: any) => ({ patch: { nuggets: p.nuggets + gain }, ledger: { delta: gain, reason: 'recyclage', ref: card.id } }));
      const left = owned - qty;
      const deck = await deckOf(db, uid);
      if (deck && deck[card.id] > left) { deck[card.id] = left; await db.from('player_decks').update({ cards: deck, updated_at: new Date().toISOString() }).eq('user_id', uid); }
      const { data: rows } = await db.from('player_deck_slots').select('slot, cards').eq('user_id', uid);
      for (const row of rows || []) if (row.cards && row.cards[card.id] > left) { const c2 = { ...row.cards }; if (left > 0) c2[card.id] = left; else delete c2[card.id]; await db.from('player_deck_slots').update({ cards: c2, updated_at: new Date().toISOString() }).eq('user_id', uid).eq('slot', row.slot); }
      return json({ ok: true, gain, nuggets: paid.profile ? paid.profile.nuggets : undefined });
    }

    // ---------- amis, profils, classement, boutique, invitations ----------
    const SOCIAL = ['social', 'find_player', 'friend_request', 'friend_respond', 'friend_remove', 'block', 'unblock', 'report', 'invite_send', 'inbox', 'invite_respond', 'set_prefs', 'profile_view', 'leaderboard', 'shop_list', 'shop_buy', 'admin_offers', 'admin_reports', 'set_username', 'delete_account', 'set_role', 'admin_players', 'reset_username', 'admin_rules'];
    if (SOCIAL.includes(body.op)) {
      const H = { allCards, cardMap, ownedOf, setting, changeProfile, logAdmin: (target: any, action: string, details: any = {}) => logAdmin(db, me, action, target, details), createMatch: (id: string, opts?: any) => createMatch(db, id, opts), clockMs: () => clockMs(db), joinMatch: (id: string, code: string) => joinMatch(db, id, code) };
      const r = await handleSocial(body.op, { db, uid, me, body, D, json, fail, H });
      if (r) return r;
    }

    // ---------- créer une partie ----------
    if (body.op === 'create') { const r = await createMatch(db, uid, { mode: 'friend', clockMs: body.chrono ? await clockMs(db) : null }); return r.ok ? json(r) : fail(r.error); }

    // ---------- partie aléatoire : on rejoint une partie en attente, sinon on en crée une (le client rappelle toutes les quelques secondes) ----------
    if (body.op === 'quick_play') {
      const fresh = new Date(Date.now() - 15000).toISOString();
      const { data: mineRows } = await db.from('matches').select('id, code, created_at').eq('p0', uid).eq('mode', 'random').eq('status', 'waiting').order('created_at', { ascending: false });
      const mine = (mineRows || [])[0] || null;
      for (const extra of (mineRows || []).slice(1)) await db.from('matches').update({ status: 'finished' }).eq('id', extra.id);
      const [b1, b2] = await Promise.all([db.from('blocks').select('blocked').eq('blocker', uid), db.from('blocks').select('blocker').eq('blocked', uid)]);
      const blocked = new Set([...(b1.data || []).map((r: any) => r.blocked), ...(b2.data || []).map((r: any) => r.blocker)]);
      const { data: others } = await db.from('matches').select('id, code, p0, created_at').eq('mode', 'random').eq('status', 'waiting').gte('updated_at', fresh).order('created_at', { ascending: true }).limit(10);
      const cands = (others || []).filter((m: any) => m.p0 !== uid && !blocked.has(m.p0) && (!mine || m.created_at < mine.created_at));
      for (const c of cands) {
        const r = await joinMatch(db, uid, c.code);
        if (r.ok) { if (mine) await db.from('matches').update({ status: 'finished' }).eq('id', mine.id); return json({ ok: true, started: true, match_id: r.match_id, view: r.view }); }
        if (/deck/.test(r.error || '') && /Ton deck/.test(r.error)) return fail(r.error);
      }
      if (mine) { await db.from('matches').update({ updated_at: new Date().toISOString() }).eq('id', mine.id); return json({ ok: true, waiting: true, match_id: mine.id }); }
      const r = await createMatch(db, uid, { mode: 'random', clockMs: await clockMs(db) });
      return r.ok ? json({ ok: true, waiting: true, match_id: r.match_id }) : fail(r.error);
    }
    if (body.op === 'cancel_wait') {
      await db.from('matches').update({ status: 'finished' }).eq('id', String(body.match_id || '')).eq('p0', uid).eq('status', 'waiting');
      await db.from('invites').update({ status: 'declined' }).eq('match_id', String(body.match_id || '')).eq('status', 'pending');
      return json({ ok: true });
    }

    // ---------- chrono : un joueur (ou son adversaire) constate que le temps est écoulé ----------
    if (body.op === 'claim_timeout') {
      const { data: m } = await db.from('matches').select('*').eq('id', body.match_id).maybeSingle();
      if (!m || m.status !== 'playing' || !m.clock || !m.clock.left) return fail('Rien à constater.');
      if (m.p0 !== uid && m.p1 !== uid) return fail("Tu ne fais pas partie de cette partie.", 403);
      const turn = m.clock.turn; const left = m.clock.left[turn] - (Date.now() - new Date(m.clock.since).getTime());
      if (left > 500) return json({ ok: true, running: true, left });
      const s = G.restore(m.state); const names = await namesOf(db, m.p0, m.p1);
      const views = await finishOnTime(db, m, s, turn, names);
      if (!views) return fail('Réessaie dans un instant.');
      return json({ ok: true, view: views[m.p0 === uid ? 0 : 1] });
    }

    // ---------- rejoindre une partie (lance la partie, les deux decks sont mélangés) ----------
    if (body.op === 'join') { const r = await joinMatch(db, uid, String(body.code || '')); return json(r); }

    // ---------- jouer un coup ----------
    if (body.op === 'move' || body.op === 'resign') {
      const { data: m } = await db.from('matches').select('*').eq('id', body.match_id).maybeSingle();
      if (!m || m.status === 'waiting') return fail('Partie introuvable.');
      const pi = m.p0 === uid ? 0 : m.p1 === uid ? 1 : -1;
      if (pi < 0) return fail("Tu ne fais pas partie de cette partie.", 403);
      if (m.status === 'finished') return fail('Partie terminée.');
      const names = await namesOf(db, m.p0, m.p1);
      const s = G.restore(m.state);
      const clk = m.clock && m.clock.left ? m.clock : null; const turnBefore = s.turn; const now = Date.now();
      const spent = clk ? now - new Date(clk.since).getTime() : 0;
      if (clk && body.op === 'move' && clk.left[turnBefore] - spent <= 0) { const views = await finishOnTime(db, m, s, turnBefore, names); if (!views) return fail('Coup simultané : réessaie.'); return json({ ok: true, view: views[pi], timeout: true }); }
      if (body.op === 'resign') {
        s.winner = 1 - pi; s.log.push(`Joueur ${pi + 1} abandonne`);
      } else {
        const a = body.action || {}; let r;
        if (a.type === 'play') r = G.play(s, pi, +a.uid, +a.slot || 0);
        else if (a.type === 'collect') r = G.collect(s, pi, +a.slot);
        else if (a.type === 'discard') r = G.discardDraw(s, pi, +a.uid);
        else if (a.type === 'end') r = G.end(s, pi);
        else if (a.type === 'ack') { if (s.reveal && s.reveal.for === pi) G.ackReveal(s); r = { ok: true }; }
        else r = { ok: false, error: 'Action inconnue' };
        if (!r.ok) return fail(r.error);
      }
      const finished = s.winner !== null;
      const saved = await db.from('matches').update({ state: JSON.parse(JSON.stringify(s)), status: finished ? 'finished' : 'playing', winner: finished ? s.winner : null, updated_at: new Date().toISOString(), rev: (m.rev | 0) + 1 }).eq('id', m.id).eq('rev', m.rev | 0).select('id');
      if (!saved.data || !saved.data.length) return fail('Coup simultané : réessaie dans un instant.');   // un autre coup (ou le chrono) vient d'être joué
      const rewards = finished ? await payRewards(db, m, s, body.op === 'resign' ? pi : -1) : [null, null];
      let clock2 = clk;
      if (clk && body.op === 'move' && pi === turnBefore) { // le temps de réflexion est décompté du joueur dont c'était le tour
        const left = [...clk.left]; left[turnBefore] = Math.max(0, left[turnBefore] - spent);
        clock2 = { ...clk, left, since: new Date(now).toISOString(), turn: s.turn };
        await db.from('matches').update({ clock: clock2 }).eq('id', m.id);
      }
      const views = await saveViews(db, m.id, s, m.p0, m.p1, names, rewards, finished ? null : clock2);
      return json({ ok: true, view: views[pi] });
    }
    return fail('Opération inconnue.');
  } catch (e) {
    return fail(String((e as Error).message || e), 500);
  }
});

// Crée une partie en attente (si le deck équipé est prêt) : renvoie { ok, match_id, code } ou { ok:false, error }.
async function createMatch(db: any, uid: string, opts: { mode?: string; clockMs?: number | null } = {}): Promise<any> {
  const cards = cardMap(await allCards(db)); const drules = D.rules(await setting(db, 'deck', {}));
  const problem = await deckProblem(db, uid, cards, drules);
  if (problem) return { ok: false, error: `Ton deck n'est pas prêt : ${problem}` };
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let k = 0; k < 6; k++) {
    const code = Array.from({ length: 5 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
    const { data, error } = await db.from('matches').insert({ code, p0: uid, mode: opts.mode || 'friend', clock: opts.clockMs ? { total_ms: opts.clockMs } : null }).select('id, code').single();
    if (!error) return { ok: true, match_id: data.id, code: data.code };
  }
  return { ok: false, error: 'Impossible de créer la partie, réessaie.' };
}
// Rejoint une partie par son code : mélange les deux decks et lance la partie.
async function joinMatch(db: any, uid: string, rawCode: string): Promise<any> {
  const code = String(rawCode || '').trim().toUpperCase();
  const { data: m } = await db.from('matches').select('*').eq('code', code).maybeSingle();
  if (!m) return { ok: false, error: 'Code inconnu.' };
  if (m.p0 === uid) return { ok: false, error: "C'est ta propre partie : donne le code à un ami." };
  if (m.status !== 'waiting' || m.p1) return { ok: false, error: 'Cette partie est déjà commencée.' };
  const cardRows = await allCards(db); const cards = cardMap(cardRows); const drules = D.rules(await setting(db, 'deck', {}));
  const mine = await deckProblem(db, uid, cards, drules);
  if (mine) return { ok: false, error: `Ton deck n'est pas prêt : ${mine}` };
  if (await deckProblem(db, m.p0, cards, drules)) return { ok: false, error: "Le deck de l'adversaire n'est pas prêt. Réessaie dans un instant." };
  const pile = D.mergeDecks([await deckOf(db, m.p0), await deckOf(db, uid)], cards);
  const rules = await loadRules(db, cardRows, pile);
  G.setRules(rules);
  const s = G.createGame();
  const names = await namesOf(db, m.p0, uid);
  const stored = JSON.parse(JSON.stringify(s));
  const clock = m.clock && m.clock.total_ms ? { total_ms: m.clock.total_ms, left: [m.clock.total_ms, m.clock.total_ms], since: new Date().toISOString(), turn: 0 } : null;
  await db.from('matches').update({ p1: uid, status: 'playing', state: stored, clock, updated_at: new Date().toISOString() }).eq('id', m.id);
  const views = await saveViews(db, m.id, s, m.p0, uid, names, [null, null], clock);
  return { ok: true, match_id: m.id, view: views[1] };
}
// Durée du chrono par joueur (réglage 'match' { clock_seconds }, 5 minutes par défaut).
async function clockMs(db: any): Promise<number> { const st = await setting(db, 'match', {}); const sec = Number(st.clock_seconds); return (Number.isFinite(sec) && sec >= 30 && sec <= 3600 ? sec : 300) * 1000; }
// Fin de partie sur le temps : le joueur dont le chrono est à zéro perd, sans nuggets.
async function finishOnTime(db: any, m: any, s: any, loser: number, names: string[]) {
  s.winner = 1 - loser; s.log.push(`Joueur ${loser + 1} n'a plus de temps`);
  const saved = await db.from('matches').update({ state: JSON.parse(JSON.stringify(s)), status: 'finished', winner: s.winner, updated_at: new Date().toISOString(), rev: (m.rev | 0) + 1 }).eq('id', m.id).eq('rev', m.rev | 0).select('id');
  if (!saved.data || !saved.data.length) return null;   // un coup vient d'être joué : le chrono ne tranche pas
  const rewards = await payRewards(db, m, s, loser, true);
  const left = [...(m.clock.left || [0, 0])]; left[loser] = 0;
  await db.from('matches').update({ clock: { ...m.clock, left } }).eq('id', m.id);
  return saveViews(db, m.id, s, m.p0, m.p1, names, rewards, null);
}
// Statistiques du classement : nuggets gagnés au total, parties jouées et gagnées.
async function bumpStats(db: any, uid: string, gain: number, won: boolean) {   // gain = score de la partie : compte en entier pour le classement, plafond ou non
  for (let i = 0; i < 4; i++) {
    const { data: st } = await db.from('player_stats').select('*').eq('user_id', uid).maybeSingle();
    if (!st) { const { error } = await db.from('player_stats').insert({ user_id: uid, total_earned: gain, played: 1, won: won ? 1 : 0 }); if (!error) return; continue; }
    const { data: upd } = await db.from('player_stats').update({ total_earned: st.total_earned + gain, played: st.played + 1, won: st.won + (won ? 1 : 0), updated_at: new Date().toISOString() }).eq('user_id', uid).eq('played', st.played).eq('total_earned', st.total_earned).select('user_id');
    if (upd && upd.length) return;
  }
}

// ---------- aides ----------
async function allCards(db: any) { const { data, error } = await db.from('cards').select('*'); if (error) throw new Error(error.message); return data || []; }
const cardMap = (rows: any[]) => Object.fromEntries(rows.map((c) => [c.id, c]));
async function setting(db: any, key: string, def: any) { const { data } = await db.from('settings').select('*').eq('key', key).maybeSingle(); return data && data.value ? data.value : def; }
async function ownedOf(db: any, uid: string) { const { data } = await db.from('player_cards').select('card_id, qty').eq('user_id', uid); return Object.fromEntries((data || []).map((r: any) => [r.card_id, r.qty])) as Record<string, number>; }
const cleanName = (n: any) => { const t = String(n == null ? '' : n).replace(/[\u0000-\u001f<>]/g, '').trim(); return t.length >= 1 && t.length <= 20 ? t : ''; };
async function equippedSlot(db: any, uid: string): Promise<number> { const { data } = await db.from('player_decks').select('slot').eq('user_id', uid).maybeSingle(); return data && data.slot ? data.slot : 1; }
// Un emplacement : sa ligne, ou (pour le deck équipé sans ligne) le deck équipé lui-même ; sinon vide.
async function slotOf(db: any, uid: string, slot: number, eq: number): Promise<{ name: string; cards: Record<string, number> }> {
  const { data } = await db.from('player_deck_slots').select('name, cards').eq('user_id', uid).eq('slot', slot).maybeSingle();
  if (data) return { name: data.name || `Deck ${slot}`, cards: data.cards || {} };
  return { name: `Deck ${slot}`, cards: slot === eq ? ((await deckOf(db, uid)) || {}) : {} };
}
async function deckOf(db: any, uid: string) { const { data } = await db.from('player_decks').select('cards').eq('user_id', uid).maybeSingle(); return data ? data.cards : null; }
async function deckProblem(db: any, uid: string, cards: any, drules: any): Promise<string | null> {
  const deck = await deckOf(db, uid);
  if (!deck) return 'prépare ton deck dans « Collection et boosters ».';
  const r = D.validateDeck(deck, cards, await ownedOf(db, uid), drules);
  return r.ok ? null : r.errors[0];
}
// Modifie le profil (nuggets, boosters offerts) de façon sûre : on réessaie si une autre action l'a modifié entre-temps.
async function changeProfile(db: any, uid: string, compute: (p: any) => any): Promise<any> {
  for (let i = 0; i < 4; i++) {
    const { data: p } = await db.from('profiles').select('*').eq('id', uid).maybeSingle();
    if (!p) return { error: 'Profil introuvable.' };
    const r = compute(p); if (r.error) return { error: r.error };
    const patch = r.patch || {};
    const { data: upd } = await db.from('profiles').update(patch).eq('id', uid).eq('nuggets', p.nuggets).eq('free_boosters', p.free_boosters).eq('plumes', p.plumes).select('id');
    if (upd && upd.length) {
      for (const l of [].concat(r.ledger || []).filter((x: any) => x && x.delta)) await db.from('nugget_ledger').insert({ user_id: uid, ...l });
      return { profile: { ...p, ...patch }, info: r.info || {} };
    }
  }
  return { error: 'Réessaie dans un instant.' };
}
// Récompense de fin de partie : les nuggets marqués rejoignent la monnaie dans la limite du plafond du jour (le reste compte seulement
// pour le score et le classement) ; le gagnant d'une vraie partie reçoit aussi des plumes d'or. Celui qui abandonne ne reçoit rien. Une seule fois par partie.
async function payRewards(db: any, m: any, s: any, resigned: number, timeout = false) {
  const { data: flag } = await db.from('matches').update({ rewarded: true }).eq('id', m.id).eq('rewarded', false).select('id');
  if (!flag || !flag.length) return [null, null];
  const econ = D.economy(await setting(db, 'economy', {}));
  const out: any[] = [];
  for (const i of [0, 1]) {
    const id = i === 0 ? m.p0 : m.p1; let result: any = null, plume: any = null;
    if (!id) { out.push(null); continue; }   // compte supprimé
    const score = resigned === i ? 0 : s.players[i].nuggets;
    const r = await changeProfile(db, id, (p: any) => {
      const rw = D.reward(score, p, today(), econ.DAILY_CAP); const pr = D.plumeReward(s.winner === i, s.turnCount, p, today(), econ); result = rw; plume = pr;
      const patch: any = { nuggets: p.nuggets + rw.gain, earned_day: today(), earned_today: rw.earned_today };
      if (pr.gain > 0) { patch.plumes = (p.plumes | 0) + pr.gain; patch.plume_day = today(); patch.plumes_today = pr.plumes_today; }
      return { patch, ledger: [rw.gain > 0 ? { delta: rw.gain, reason: 'partie', ref: m.id } : null, pr.gain > 0 ? { delta: pr.gain, reason: 'partie', ref: m.id, currency: 'plumes' } : null] };
    });
    if (!r.error) await bumpStats(db, id, result.score, s.winner === i);
    out.push(r.error ? null : { gain: result.gain, score: result.score, overflow: result.overflow, capped: result.capped, plume: plume.gain, plume_capped: plume.capped, resigned: resigned === i, timeout: timeout && resigned === i });
  }
  return out;
}
// Journal des actions d'administration (qui, quoi, sur qui).
async function logAdmin(db: any, me: any, action: string, target: any, details: any = {}) {
  try { await db.from('admin_log').insert({ actor: me.id, actor_name: me.username, action, target: target ? target.id : null, target_name: target ? target.username : '', details }); } catch (_e) { /* le journal ne bloque jamais l'action */ }
}
async function namesOf(db: any, a: string, b: string) {
  const { data } = await db.from('profiles').select('id, username').in('id', [a, b]);
  const name = (id: string) => (data || []).find((p: any) => p.id === id)?.username || 'Joueur';
  return [name(a), name(b)];
}
async function saveViews(db: any, matchId: string, s: any, p0: string, p1: string, names: string[], rewards: any[] = [null, null], clock: any = null) {
  const clk = clock && clock.left ? { total: clock.total_ms, left: clock.left, since: clock.since, turn: clock.turn, now: new Date().toISOString() } : undefined;
  const views = [0, 1].map((i) => ({ ...G.publicView(s, i), names, reward: rewards[i] || undefined, clock: clk }));
  await db.from('match_views').upsert([
    { match_id: matchId, player_index: 0, user_id: p0, view: views[0], updated_at: new Date().toISOString() },
    { match_id: matchId, player_index: 1, user_id: p1, view: views[1], updated_at: new Date().toISOString() },
  ]);
  return views;
}
// Règles de la partie : tous les modèles de cartes, la pioche commune des deux joueurs, et les réglages de l'administrateur.
async function loadRules(db: any, cardRows: any[], pile: Record<string, number>) {
  const st = await setting(db, 'rules', {});
  const DEFS: any = {};
  for (const c of cardRows) {
    DEFS[c.id] = { name: c.name, kind: c.kind, gold: c.gold, series: c.series || undefined, text: c.text, image: c.image || undefined, spy: c.spy || undefined, epic: c.epic || undefined, fx: c.fx || undefined, rarity: c.rarity };
    if (c.value != null) DEFS[c.id].value = c.value;
    if (c.on_play != null) DEFS[c.id].onPlay = c.on_play;
  }
  const SERIES: Record<string, any> = {};
  try { const sr = await db.from('series').select('*'); if (!sr.error && sr.data) sr.data.forEach((r: any) => { SERIES[r.id] = { name: r.name, mult: r.multiplier, steal: r.steal | 0 }; }); } catch (_e) { /* table absente : repli sur l'Or */ }
  if (!SERIES.or) SERIES.or = { name: 'Or', mult: 3 };
  return { CONFIG: { WIN: 20, HAND: 5, SLOTS: 4, GOLD_MULT: 3, SERIES, ...st }, DEFS, DECK: pile };
}
