// Amis, blocages, signalements, invitations, profils, classement, boutique. Appelé par index.ts (clé service : toutes les écritures passent ici).
const REASONS = ['pseudo', 'triche', 'harcelement', 'autre'];
const INVITE_MINUTES = 10;
const pair = (x: string, y: string): [string, string] => (x < y ? [x, y] : [y, x]);
const cleanText = (t: any, max: number) => String(t == null ? '' : t).replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, max);
const T = (globalThis as any).PPTime;   // jours et semaines à l'heure de Paris
const isoDay = (d: Date) => T.day(d);
const weekInfo = (d: Date) => T.week(d);
const nextMidnight = (d: Date) => T.nextMidnight(d);
const USERNAME_OK = /^[A-Za-z0-9_-]{3,16}$/;
const NAME_DELAY_DAYS = 30;   // délai entre deux changements de pseudo
// « PP-7K4M-92QX », « pp7k4m92qx » ou « 7k4m 92qx » : renvoie le code complet, ou null
function normalizeCode(raw: any): string | null {
  const s = String(raw == null ? '' : raw).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const body = s.length === 10 && s.startsWith('PP') ? s.slice(2) : s.length === 8 ? s : '';
  return body ? `PP-${body.slice(0, 4)}-${body.slice(4)}` : null;
}
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function pick(list: any[], n: number, seed: string) {
  return list.map((c) => ({ c, h: hash(seed + c.id) })).sort((a, b) => a.h - b.h || (a.c.id < b.c.id ? -1 : 1)).slice(0, n).map((x) => x.c);
}

export async function handleSocial(op: string, x: any): Promise<Response | null> {
  const { db, uid, body, D, json, fail, H } = x;
  const isAdm = x.me.role === 'admin' || x.me.role === 'owner';

  // ---------- aides ----------
  const blocks = async () => {
    const [m, t] = await Promise.all([db.from('blocks').select('blocked').eq('blocker', uid), db.from('blocks').select('blocker').eq('blocked', uid)]);
    return { byMe: new Set((m.data || []).map((r: any) => r.blocked)), byThem: new Set((t.data || []).map((r: any) => r.blocker)) };
  };
  const friendRow = async (other: string) => { const [a, b] = pair(uid, other); const { data } = await db.from('friendships').select('*').eq('a', a).eq('b', b).maybeSingle(); return data; };
  const relOf = (row: any) => (!row ? 'none' : row.status === 'accepted' ? 'friend' : row.requested_by === uid ? 'pending_out' : 'pending_in');
  const myRows = async () => { const [p, q] = await Promise.all([db.from('friendships').select('*').eq('a', uid), db.from('friendships').select('*').eq('b', uid)]); return [...(p.data || []), ...(q.data || [])]; };
  const otherOf = (r: any) => (r.a === uid ? r.b : r.a);
  const namesFor = async (ids: string[]) => { if (!ids.length) return {} as Record<string, any>; const { data } = await db.from('profiles').select('id, username, suspended').in('id', ids); return Object.fromEntries((data || []).map((p: any) => [p.id, p])); };
  const userOk = async (id: any) => { if (typeof id !== 'string' || !id) return null; const { data } = await db.from('profiles').select('id, username, suspended').eq('id', id).maybeSingle(); return data && !data.suspended ? data : null; };
  const ranking = async () => {
    const [s, hid] = await Promise.all([db.from('player_stats').select('*').order('total_earned', { ascending: false }).limit(2000), db.from('player_prefs').select('user_id').eq('show_in_ranking', false)]);
    const hidden = new Set((hid.data || []).map((r: any) => r.user_id));
    return { rows: (s.data || []).filter((r: any) => !hidden.has(r.user_id)), hidden, all: s.data || [] };
  };

  // ---------- amis ----------
  if (op === 'social') {
    const rows = await myRows(); const bl = await blocks();
    const names = await namesFor([...rows.map(otherOf), ...bl.byMe]);
    const nm = (id: string) => (names[id] ? names[id].username : 'Joueur');
    const live = (r: any) => names[otherOf(r)] && !names[otherOf(r)].suspended && !bl.byMe.has(otherOf(r)) && !bl.byThem.has(otherOf(r));
    return json({ ok: true,
      friends: rows.filter((r) => r.status === 'accepted' && live(r)).map((r) => ({ id: otherOf(r), username: nm(otherOf(r)) })).sort((a, b) => a.username.localeCompare(b.username)),
      incoming: rows.filter((r) => r.status === 'pending' && r.requested_by !== uid && live(r)).map((r) => ({ id: otherOf(r), username: nm(otherOf(r)) })),
      outgoing: rows.filter((r) => r.status === 'pending' && r.requested_by === uid && live(r)).map((r) => ({ id: otherOf(r), username: nm(otherOf(r)) })),
      blocked: [...bl.byMe].map((id) => ({ id, username: nm(id) })) });
  }
  if (op === 'find_player') {
  // on retrouve un joueur par son code ami complet (plus de recherche par début de pseudo : on ne peut plus lister les joueurs)
    const code = normalizeCode(body.q);
    if (!code) return fail('Entre le code ami complet, par exemple PP-7K4M-92QX.');
    const { data: p } = await db.from('profiles').select('id, username, suspended').eq('friend_code', code).maybeSingle();
    const bl = await blocks(); const rows = await myRows();
    const ok = p && p.id !== uid && !p.suspended && !bl.byMe.has(p.id) && !bl.byThem.has(p.id);
    return json({ ok: true, players: ok ? [{ id: p.id, username: p.username, relation: relOf(rows.find((r: any) => otherOf(r) === p.id)) }] : [] });
  }
  if (op === 'friend_request') {
    const target = await userOk(body.user_id);
    if (!target || target.id === uid) return fail('Joueur introuvable.');
    const bl = await blocks(); if (bl.byMe.has(target.id) || bl.byThem.has(target.id)) return fail("Tu ne peux pas ajouter ce joueur.");
    const row = await friendRow(target.id);
    if (row && row.status === 'accepted') return fail('Vous êtes déjà amis.');
    if (row && row.requested_by === uid) return fail('Demande déjà envoyée.');
    const [a, b] = pair(uid, target.id);
    if (row) { await db.from('friendships').update({ status: 'accepted' }).eq('a', a).eq('b', b); return json({ ok: true, relation: 'friend' }); } // il t'avait déjà invité
    const mine = (await myRows()).filter((r) => r.status === 'pending' && r.requested_by === uid);
    if (mine.length >= 30) return fail("Trop de demandes en attente : attends des réponses.");
    const { error } = await db.from('friendships').insert({ a, b, requested_by: uid, status: 'pending' });
    if (error) return fail('Demande impossible.');
    return json({ ok: true, relation: 'pending_out' });
  }
  if (op === 'friend_respond') {
    const row = await friendRow(String(body.user_id || ''));
    if (!row || row.status !== 'pending' || row.requested_by === uid) return fail('Demande introuvable.');
    if (body.accept) await db.from('friendships').update({ status: 'accepted' }).eq('a', row.a).eq('b', row.b);
    else await db.from('friendships').delete().eq('a', row.a).eq('b', row.b);
    return json({ ok: true });
  }
  if (op === 'friend_remove') {
    const [a, b] = pair(uid, String(body.user_id || '')); await db.from('friendships').delete().eq('a', a).eq('b', b); return json({ ok: true });
  }
  if (op === 'block' || op === 'unblock') {
    const id = String(body.user_id || ''); if (!id || id === uid) return fail('Joueur invalide.');
    if (op === 'unblock') { await db.from('blocks').delete().eq('blocker', uid).eq('blocked', id); return json({ ok: true }); }
    if (!(await userOk(id))) return fail('Joueur introuvable.');
    await db.from('blocks').upsert({ blocker: uid, blocked: id });
    const [a, b] = pair(uid, id); await db.from('friendships').delete().eq('a', a).eq('b', b);
    await db.from('invites').update({ status: 'declined' }).eq('from_user', uid).eq('to_user', id).eq('status', 'pending');
    await db.from('invites').update({ status: 'declined' }).eq('from_user', id).eq('to_user', uid).eq('status', 'pending');
    return json({ ok: true });
  }
  if (op === 'report') {
    const id = String(body.user_id || ''); if (!id || id === uid) return fail('Joueur invalide.');
    if (!REASONS.includes(body.reason)) return fail('Choisis une raison.');
    if (!(await userOk(id))) return fail('Joueur introuvable.');
    const { data: open } = await db.from('reports').select('id').eq('reporter', uid).eq('status', 'open');
    if ((open || []).length >= 10) return fail("Tu as déjà beaucoup de signalements en attente. Merci de patienter.");
    const { error } = await db.from('reports').insert({ reporter: uid, reported: id, reason: body.reason, details: cleanText(body.details, 300) });
    if (error) return fail('Signalement impossible.');
    return json({ ok: true });
  }

  // ---------- compte : pseudo, suppression ----------
  if (op === 'set_username') {
    const name = String(body.username == null ? '' : body.username).trim();
    if (!USERNAME_OK.test(name)) return fail('Pseudo : 3 à 16 caractères (lettres, chiffres, _ ou -).');
    if (name === x.me.username) return fail("C'est déjà ton pseudo.");
    const wait = (x.me.username_changed_at ? new Date(x.me.username_changed_at).getTime() : 0) + NAME_DELAY_DAYS * 86400000 - Date.now();
    if (wait > 0) return fail(`Tu pourras changer de pseudo dans ${Math.ceil(wait / 86400000)} jour(s).`);
    const { data: same } = await db.from('profiles').select('id, username').ilike('username', name.replace(/[%_\\]/g, '\\$&')).limit(5);
    if ((same || []).some((p: any) => p.id !== uid && String(p.username).toLowerCase() === name.toLowerCase())) return fail('Ce pseudo est déjà pris.');
    const { error } = await db.from('profiles').update({ username: name, username_changed_at: new Date().toISOString() }).eq('id', uid);
    if (error) return fail('Ce pseudo est déjà pris.');
    return json({ ok: true, username: name });
  }
  if (op === 'delete_account') {
    if (x.me.role === 'owner') return fail("Le propriétaire ne peut pas supprimer son compte : transfère d'abord ce rôle.");
    if (String(body.confirm == null ? '' : body.confirm).trim().toLowerCase() !== String(x.me.username).toLowerCase()) return fail('Écris ton pseudo exact pour confirmer.');
    // parties en cours : terminées, l'adversaire est déclaré vainqueur
    const [a, b] = await Promise.all([db.from('matches').select('id, p0, p1, status').eq('p0', uid).in('status', ['waiting', 'playing']), db.from('matches').select('id, p0, p1, status').eq('p1', uid).in('status', ['waiting', 'playing'])]);
    for (const m of [...(a.data || []), ...(b.data || [])]) {
      const mine = m.p0 === uid ? 0 : 1; const other = mine === 0 ? m.p1 : m.p0;
      await db.from('matches').update({ status: 'finished', winner: m.status === 'playing' ? 1 - mine : null, rewarded: true, updated_at: new Date().toISOString() }).eq('id', m.id);
      if (m.status === 'playing' && other) {
        const { data: v } = await db.from('match_views').select('view').eq('match_id', m.id).eq('user_id', other).maybeSingle();
        if (v && v.view) await db.from('match_views').update({ view: { ...v.view, winner: 1 - mine, clock: undefined }, updated_at: new Date().toISOString() }).eq('match_id', m.id).eq('user_id', other);
      }
    }
    const r = await db.auth.admin.deleteUser(uid);
    if (r && r.error) return fail('Suppression impossible : ' + r.error.message);
    return json({ ok: true });
  }

  // ---------- administration : rôles, joueurs, règles ----------
  if (op === 'set_role') {
    if (x.me.role !== 'owner') return fail('Réservé au propriétaire.', 403);
    const role = body.role === 'admin' ? 'admin' : body.role === 'player' ? 'player' : null; if (!role) return fail('Rôle invalide.');
    const { data: t } = await db.from('profiles').select('id, username, role').eq('id', String(body.user_id || '')).maybeSingle();
    if (!t || t.id === uid) return fail('Joueur introuvable.');
    if (t.role === 'owner') return fail('Le propriétaire ne peut pas être modifié.');
    const { error } = await db.from('profiles').update({ role }).eq('id', t.id); if (error) return fail(error.message);
    await H.logAdmin(t, role === 'admin' ? 'nommer admin' : 'retirer admin', {});
    return json({ ok: true, role });
  }
  if (op === 'admin_players') {
    if (!isAdm) return fail('Réservé aux administrateurs.', 403);
    const q = cleanText(body.q, 24); const page = Math.max(0, body.page | 0); const size = 20;
    let query = db.from('profiles').select('id, username, role, suspended, created_at, friend_code');
    if (q) { const isCode = /^pp[\s-]?[a-z0-9]{4}[\s-]?[a-z0-9]{4}$/i.test(q); query = isCode ? query.eq('friend_code', normalizeCode(q)) : query.ilike('username', '%' + q.replace(/[%_\\]/g, '') + '%'); }
    const { data } = await query.order('created_at', { ascending: false }).limit((page + 1) * size + 1);
    const rows = data || [];
    return json({ ok: true, page, players: rows.slice(page * size, (page + 1) * size), has_more: rows.length > (page + 1) * size });
  }
  if (op === 'reset_username') {
    if (!isAdm) return fail('Réservé aux administrateurs.', 403);
    const { data: t } = await db.from('profiles').select('id, username, role').eq('id', String(body.user_id || '')).maybeSingle();
    if (!t) return fail('Joueur introuvable.');
    if (t.role === 'owner' || (t.role === 'admin' && x.me.role !== 'owner')) return fail('Seul le propriétaire peut modifier un administrateur.', 403);
    let name = ''; for (let k = 0; k < 8; k++) { name = 'joueur' + String(Math.floor(Math.random() * 9000) + 1000); const { data: c } = await db.from('profiles').select('id').eq('username', name).maybeSingle(); if (!c) break; }
    const { error } = await db.from('profiles').update({ username: name, username_changed_at: null }).eq('id', t.id); if (error) return fail(error.message);
    await H.logAdmin(t, 'réinitialiser le pseudo', { ancien: t.username, nouveau: name });
    return json({ ok: true, username: name });
  }
  if (op === 'admin_rules') {   // enregistre les réglages après vérification, et prévient si des decks de joueurs deviendraient invalides
    if (x.me.role !== 'owner') return fail('Réservé au propriétaire.', 403);
    const int = (v: any, lo: number, hi: number) => Number.isInteger(v) && v >= lo && v <= hi;
    const r = body.rules || {}, dk = body.deck || {}, ec = body.economy || {};
    if (!int(r.WIN, 5, 200) || !int(r.HAND, 3, 10) || !int(r.SLOTS, 2, 8)) return fail('Règles de partie hors limites (victoire 5 à 200, main 3 à 10, emplacements 2 à 8).');
    if (!int(dk.SIZE, 10, 200)) return fail('Taille de deck : 10 à 200.');
    const sub = (o: any, lo: number, hi: number) => Object.values(o || {}).every((v: any) => int(v, lo, hi));
    if (!sub(dk.MIN, 0, dk.SIZE) || !sub(dk.CAPS, 0, dk.SIZE) || !sub(dk.OBJECT_CAPS, 0, dk.SIZE) || !int(dk.MIN_GRAY_FACTORY, 0, dk.SIZE)) return fail('Réglages de deck hors limites.');
    if (!int(ec.BOOSTER_PRICE, 1, 100000) || !int(ec.DAILY_CAP, 0, 10000) || !(typeof ec.SPECIAL_CHANCE === 'number' && ec.SPECIAL_CHANCE >= 0 && ec.SPECIAL_CHANCE <= 1)) return fail('Réglages économiques hors limites.');
    if (!sub(ec.RECYCLE, 0, 100000) || !sub(ec.SHOP, 0, 100000) || !sub(ec.SHOP_PLUMES, 0, 1000)) return fail('Prix hors limites.');
    const pl = ec.PLUMES || {}; if (!int(pl.PER_WIN, 0, 10) || !int(pl.DAILY_CAP, 0, 50) || !int(pl.MIN_TURNS, 0, 100)) return fail("Plumes d'or hors limites.");
    // decks équipés qui ne passeraient plus
    const cards = H.cardMap(await H.allCards(db)); const drules = D.rules(dk);
    const { data: decks } = await db.from('player_decks').select('user_id, cards').limit(500);
    let invalid = 0; for (const row of decks || []) { const owned = await H.ownedOf(db, row.user_id); if (!D.validateDeck(row.cards || {}, cards, owned, drules).ok) invalid++; }
    if (invalid > 0 && !body.confirm) return json({ ok: false, needs_confirm: true, invalid, total: (decks || []).length, error: `${invalid} deck(s) équipé(s) deviendraient invalides.` });
    const { error } = await db.from('settings').upsert([{ key: 'rules', value: r }, { key: 'deck', value: dk }, { key: 'economy', value: ec }]); if (error) return fail(error.message);
    await H.logAdmin(null, 'régler les règles', { decks_invalides: invalid });
    return json({ ok: true, invalid });
  }

  // ---------- invitations ----------
  if (op === 'invite_send') {
    const target = await userOk(body.user_id); if (!target) return fail('Joueur introuvable.');
    const row = await friendRow(target.id); if (!row || row.status !== 'accepted') return fail('Tu ne peux inviter que tes amis.');
    const bl = await blocks(); if (bl.byMe.has(target.id) || bl.byThem.has(target.id)) return fail("Tu ne peux pas inviter ce joueur.");
    const { data: sent } = await db.from('invites').select('*').eq('from_user', uid).eq('status', 'pending');
    const since = Date.now() - INVITE_MINUTES * 60000;
    const recent = (sent || []).filter((i: any) => new Date(i.created_at).getTime() >= since);
    if (recent.filter((i: any) => i.to_user !== target.id).length >= 5) return fail("Trop d'invitations en attente.");
    let m: any = null;
    const chrono = !!body.chrono;
    const { data: waiting } = await db.from('matches').select('id, code, mode, clock').eq('p0', uid).eq('status', 'waiting').order('created_at', { ascending: false });
    const same = (waiting || []).find((w: any) => w.mode !== 'random' && !!w.clock === chrono);
    if (same) m = { match_id: same.id, code: same.code };
    else { const r = await H.createMatch(uid, { mode: 'friend', clockMs: chrono ? await H.clockMs() : null }); if (!r.ok) return fail(r.error); m = r; }
    await db.from('invites').update({ status: 'declined' }).eq('from_user', uid).eq('to_user', target.id).eq('status', 'pending');
    const { error } = await db.from('invites').insert({ from_user: uid, to_user: target.id, match_id: m.match_id, code: m.code });
    if (error) return fail('Invitation impossible.');
    return json({ ok: true, match_id: m.match_id, code: m.code, to: target.username });
  }
  if (op === 'inbox') {
    const { data: inv } = await db.from('invites').select('*').eq('to_user', uid).eq('status', 'pending');
    const since = Date.now() - INVITE_MINUTES * 60000;
    let list = (inv || []).filter((i: any) => new Date(i.created_at).getTime() >= since);
    const bl = await blocks(); list = list.filter((i: any) => !bl.byMe.has(i.from_user) && !bl.byThem.has(i.from_user));
    if (list.length) { const { data: ms } = await db.from('matches').select('id').in('id', list.map((i: any) => i.match_id)).eq('status', 'waiting'); const ok = new Set((ms || []).map((r: any) => r.id)); list = list.filter((i: any) => ok.has(i.match_id)); }
    const names = await namesFor(list.map((i: any) => i.from_user));
    const rows = await myRows(); const requests = rows.filter((r) => r.status === 'pending' && r.requested_by !== uid && !bl.byMe.has(otherOf(r)) && !bl.byThem.has(otherOf(r))).length;
    const { data: pr } = await db.from('player_prefs').select('*').eq('user_id', uid).maybeSingle();
    const [l0, l1] = await Promise.all([db.from('matches').select('id, clock').eq('p0', uid).eq('status', 'playing'), db.from('matches').select('id, clock').eq('p1', uid).eq('status', 'playing')]);
    const live = [...(l0.data || []), ...(l1.data || [])].find((r: any) => r.clock && r.clock.left);
    const { data: bo } = await db.from('player_boosters').select('qty').eq('user_id', uid);
    const boosters = (bo || []).reduce((s: number, r: any) => s + (r.qty | 0), 0);
    return json({ ok: true, requests, boosters, live: live ? live.id : null, prefs: { tutorial_done: !!(pr && pr.tutorial_done), show_in_ranking: pr ? pr.show_in_ranking !== false : true },
      invites: list.map((i: any) => ({ id: i.id, from_id: i.from_user, from_name: names[i.from_user] ? names[i.from_user].username : 'Un ami', created_at: i.created_at })) });
  }
  if (op === 'invite_respond') {
    const { data: inv } = await db.from('invites').select('*').eq('id', body.invite_id).eq('to_user', uid).eq('status', 'pending').maybeSingle();
    if (!inv) return fail("Cette invitation n'existe plus.");
    if (!body.accept) { await db.from('invites').update({ status: 'declined' }).eq('id', inv.id); return json({ ok: true }); }
    if (Date.now() - new Date(inv.created_at).getTime() > INVITE_MINUTES * 60000) { await db.from('invites').update({ status: 'declined' }).eq('id', inv.id); return fail('Cette invitation a expiré.'); }
    const bl = await blocks(); if (bl.byMe.has(inv.from_user) || bl.byThem.has(inv.from_user)) return fail("Invitation indisponible.");
    const r = await H.joinMatch(uid, inv.code);
    await db.from('invites').update({ status: r.ok ? 'accepted' : 'declined' }).eq('id', inv.id);
    return json(r);
  }

  // ---------- profil, préférences, classement ----------
  if (op === 'set_prefs') {
    const { data: cur } = await db.from('player_prefs').select('*').eq('user_id', uid).maybeSingle();
    const next = { user_id: uid, tutorial_done: cur ? !!cur.tutorial_done : false, show_in_ranking: cur ? cur.show_in_ranking !== false : true, updated_at: new Date().toISOString() };
    if (typeof body.tutorial_done === 'boolean') next.tutorial_done = body.tutorial_done;
    if (typeof body.show_in_ranking === 'boolean') next.show_in_ranking = body.show_in_ranking;
    const { error } = await db.from('player_prefs').upsert(next); if (error) return fail(error.message);
    return json({ ok: true, prefs: { tutorial_done: next.tutorial_done, show_in_ranking: next.show_in_ranking } });
  }
  if (op === 'profile_view') {
    const id = body.user_id ? String(body.user_id) : uid; const self = id === uid;
    const target = self ? { id: uid, username: x.me.username } : await userOk(id);
    if (!target) return fail('Profil introuvable.');
    const bl = await blocks(); if (!self && (bl.byMe.has(id) || bl.byThem.has(id))) return fail('Profil indisponible.');
    const row = self ? null : await friendRow(id); const relation = self ? 'self' : relOf(row);
    const { data: st } = await db.from('player_stats').select('*').eq('user_id', id).maybeSingle();
    const { data: pr } = await db.from('player_prefs').select('*').eq('user_id', id).maybeSingle();
    const { data: pf } = await db.from('profiles').select('created_at').eq('id', id).maybeSingle();
    const rk = await ranking(); const idx = rk.rows.findIndex((r: any) => r.user_id === id);
    let collection: any = null;
    if (self || relation === 'friend') {
      const owned = await H.ownedOf(db, id); const cards = Object.fromEntries(Object.entries(owned).filter(([, n]) => (n as number) > 0));
      collection = { cards, unique: Object.keys(cards).length, total: Object.values(cards).reduce((s: number, n: any) => s + n, 0) };
    }
    return json({ ok: true, id, username: target.username, created_at: pf ? pf.created_at : null, relation,
      stats: { total_earned: st ? st.total_earned : 0, played: st ? st.played : 0, won: st ? st.won : 0 },
      rank: idx >= 0 ? idx + 1 : null, ranked: !(pr && pr.show_in_ranking === false), collection,
      prefs: self ? { tutorial_done: !!(pr && pr.tutorial_done), show_in_ranking: !(pr && pr.show_in_ranking === false) } : undefined });
  }
  if (op === 'leaderboard') {
    const rk = await ranking();
    const top = rk.rows.slice(0, 80); const names = await namesFor(top.map((r: any) => r.user_id));
    const list = top.filter((r: any) => names[r.user_id] && !names[r.user_id].suspended).slice(0, 50).map((r: any, i: number) => ({ rank: i + 1, id: r.user_id, username: names[r.user_id].username, total_earned: r.total_earned, you: r.user_id === uid }));
    const idx = rk.rows.findIndex((r: any) => r.user_id === uid); const mine = rk.all.find((r: any) => r.user_id === uid);
    return json({ ok: true, list, me: { rank: idx >= 0 ? idx + 1 : null, total_earned: mine ? mine.total_earned : 0, hidden: rk.hidden.has(uid) } });
  }

  // ---------- boutique ----------
  if (op === 'shop_list' || op === 'shop_buy') {
    const now = new Date(); const cat = await catalog(x, now);
    const { data: bought } = await db.from('shop_purchases').select('*').eq('user_id', uid);
    const qtyOf = (key: string) => ((bought || []).find((r: any) => r.key === key) || { qty: 0 }).qty;
    const dress = (o: any) => ({ ...o, bought: qtyOf(o.key) });
    if (op === 'shop_list') {
      const { data: p } = await db.from('profiles').select('nuggets, plumes').eq('id', uid).maybeSingle();
      const { data: inv } = await db.from('player_boosters').select('collection_id, qty').eq('user_id', uid);
      const inventory = Object.fromEntries((inv || []).filter((r: any) => r.qty > 0).map((r: any) => [r.collection_id, r.qty]));
      return json({ ok: true, now: now.toISOString(), nuggets: p ? p.nuggets : 0, plumes: p ? p.plumes | 0 : 0, daily: { ends_at: cat.dailyEnd, offers: cat.daily.map(dress) }, weekly: { ends_at: cat.weeklyEnd, offers: cat.weekly.map(dress) }, offers: cat.offers.map(dress), boosters: cat.boosters.map((b: any) => ({ ...b, have: inventory[b.collection_id] || 0 })) });
    }
    const offer = [...cat.daily, ...cat.weekly, ...cat.offers, ...cat.boosters].find((o: any) => o.key === String(body.key || ''));
    if (!offer) return fail("Cette offre n'existe plus.");
    if (offer.limit != null && qtyOf(offer.key) >= offer.limit) return fail('Limite atteinte pour cette offre.');
    const qty = offer.kind === 'booster' ? Math.min(10, Math.max(1, body.qty | 0 || 1)) : 1;
    const cost = offer.price * qty, plumes = (offer.price_plumes | 0) * qty;
    const bundleBoosters = offer.kind === 'bundle' ? (offer.bundle.boosters | 0) : 0;
    if (bundleBoosters && !cat.latestId) return fail('Aucun booster disponible pour ce lot pour le moment.');
    const boosterGive = offer.kind === 'booster' ? { id: offer.collection_id, n: qty } : bundleBoosters ? { id: cat.latestId, n: bundleBoosters } : null;
    const paid = await H.changeProfile(db, uid, (p: any) => {
      if (p.nuggets < cost) return { error: `Il faut ${cost} nuggets (tu en as ${p.nuggets}).` };
      if ((p.plumes | 0) < plumes) return { error: `Il faut ${plumes} plume(s) d'or (tu en as ${p.plumes | 0}).` };
      return { patch: { nuggets: p.nuggets - cost, plumes: (p.plumes | 0) - plumes }, ledger: [cost > 0 ? { delta: -cost, reason: 'boutique', ref: offer.key } : null, plumes > 0 ? { delta: -plumes, reason: 'boutique', ref: offer.key, currency: 'plumes' } : null] };
    });
    if (paid.error) return fail(paid.error);
    const refund = async () => { await H.changeProfile(db, uid, (p: any) => ({ patch: { nuggets: p.nuggets + cost, plumes: (p.plumes | 0) + plumes } })); return fail('Achat impossible, tu as été remboursé.'); };
    const give: Record<string, number> = offer.kind === 'card' ? { [offer.card_id]: 1 } : offer.kind === 'bundle' ? { ...(offer.bundle.cards || {}) } : {};
    if (Object.keys(give).length) {
      const { error } = await db.rpc('pp_add_cards', { p_user: uid, p_cards: give });   // ajout atomique
      if (error) return await refund();
    }
    if (boosterGive) {
      const { error } = await db.rpc('pp_add_boosters', { p_user: uid, p_collection: boosterGive.id, p_qty: boosterGive.n });
      if (error) { for (const [cid, n] of Object.entries(give)) await db.rpc('pp_take_cards', { p_user: uid, p_card: cid, p_qty: n, p_keep: 0 }); return await refund(); }
    }
    if (offer.kind !== 'booster') await db.from('shop_purchases').upsert({ user_id: uid, key: offer.key, qty: qtyOf(offer.key) + 1, updated_at: new Date().toISOString() });
    return json({ ok: true, nuggets: paid.profile.nuggets, plumes: paid.profile.plumes | 0, gave: { cards: give, boosters: boosterGive ? boosterGive.n : 0, collection: boosterGive ? boosterGive.id : null } });
  }

  // ---------- administration : offres de la boutique et signalements ----------
  if (op === 'admin_offers' || op === 'admin_reports') {
    if (op === 'admin_offers' ? x.me.role !== 'owner' : !isAdm) return fail(op === 'admin_offers' ? 'Réservé au propriétaire.' : 'Réservé aux administrateurs.', 403);
    if (op === 'admin_reports') {
      if (body.action === 'resolve') { await db.from('reports').update({ status: 'done' }).eq('id', body.id); await H.logAdmin(null, 'traiter un signalement', { id: body.id }); return json({ ok: true }); }
      const { data } = await db.from('reports').select('*').order('created_at', { ascending: false }).limit(100);
      const ids = [...new Set((data || []).flatMap((r: any) => [r.reporter, r.reported]).filter(Boolean))] as string[]; const names = await namesFor(ids);
      return json({ ok: true, reports: (data || []).map((r: any) => ({ ...r, reporter_name: names[r.reporter] ? names[r.reporter].username : '?', reported_name: names[r.reported] ? names[r.reported].username : '?' })) });
    }
    if (body.action === 'delete') { await db.from('shop_offers').delete().eq('id', body.id); await H.logAdmin(null, 'supprimer une offre', { id: body.id }); return json({ ok: true }); }
    if (body.action === 'save') {
      const o = body.offer || {}; const cards = H.cardMap(await H.allCards(db));
      const kind = o.kind === 'bundle' ? 'bundle' : 'card'; const title = cleanText(o.title, 60); if (!title) return fail('Donne un titre à l\'offre.');
      const price = Number(o.price); if (!Number.isInteger(price) || price < 0 || price > 100000) return fail('Prix invalide.');
      const orig = o.original_price == null || o.original_price === '' ? null : Number(o.original_price); if (orig !== null && (!Number.isInteger(orig) || orig < 0)) return fail('Ancien prix invalide.');
      const lim = o.limit_per_user == null || o.limit_per_user === '' ? null : Number(o.limit_per_user); if (lim !== null && (!Number.isInteger(lim) || lim < 1)) return fail('Limite par joueur invalide.');
      const pp = o.price_plumes == null || o.price_plumes === '' ? 0 : Number(o.price_plumes); if (!Number.isInteger(pp) || pp < 0 || pp > 1000) return fail("Prix en plumes d'or invalide.");
      const row: any = { kind, title, description: cleanText(o.description, 200), price, price_plumes: pp, original_price: orig, limit_per_user: lim, active: o.active !== false, card_id: null, bundle: {} };
      for (const k of ['starts_at', 'ends_at']) { if (o[k]) { const d = new Date(o[k]); if (isNaN(d.getTime())) return fail('Date invalide.'); row[k] = d.toISOString(); } else if (k === 'ends_at') row[k] = null; }
      if (kind === 'card') { if (!cards[o.card_id]) return fail('Choisis une carte.'); row.card_id = o.card_id; }
      else {
        const b: any = { cards: {}, boosters: 0 };
        for (const [id, n] of Object.entries(o.bundle && o.bundle.cards || {})) { if (!cards[id] || !Number.isInteger(n) || (n as number) < 1 || (n as number) > 99) return fail('Lot invalide : carte ou quantité.'); b.cards[id] = n; }
        b.boosters = Number(o.bundle && o.bundle.boosters) | 0; if (b.boosters < 0 || b.boosters > 20) return fail('Boosters : 0 à 20.');
        if (!Object.keys(b.cards).length && !b.boosters) return fail('Le lot est vide.');
        row.bundle = b;
      }
      const r = o.id ? await db.from('shop_offers').update(row).eq('id', o.id) : await db.from('shop_offers').insert(row);
      if (r.error) return fail(r.error.message); await H.logAdmin(null, o.id ? 'modifier une offre' : 'créer une offre', { titre: title }); return json({ ok: true });
    }
    const { data } = await db.from('shop_offers').select('*').order('created_at', { ascending: false }); return json({ ok: true, offers: data || [] });
  }
  return null;
}

// Catalogue du moment : cartes du jour (2 classiques + 2 rares), carte spéciale de la semaine, offres de l'administrateur (promos, lots, événements).
async function catalog(x: any, now: Date) {
  const { db, D, H } = x; const econ = D.economy(await H.setting(db, 'economy', {}));
  const all = await H.allCards(db);
  const ok = (r: string) => all.filter((c: any) => c.shop_enabled !== false && !c.suspended && c.rarity === r);
  const day = isoDay(now), wk = weekInfo(now);
  const card = (c: any, key: string, limit: number, ends: string) => ({ key, kind: 'card', card_id: c.id, title: c.name, description: '', price: D.shopPrice(c.rarity, econ), price_plumes: D.shopPlumePrice(c.rarity, econ), original_price: null, limit, ends_at: ends, rarity: c.rarity });
  const dEnd = nextMidnight(now);
  const daily = [...pick(ok('classique'), econ.SHOP.DAILY_CLASSIQUE, 'd' + day), ...pick(ok('rare'), econ.SHOP.DAILY_RARE, 'd' + day)].map((c) => card(c, `daily:${day}:${c.id}`, econ.SHOP.DAILY_LIMIT, dEnd));
  const weekly = pick(ok('speciale'), 1, 'w' + wk.key).map((c) => card(c, `weekly:${wk.key}:${c.id}`, 1, wk.end));
  const { data } = await db.from('shop_offers').select('*').eq('active', true).order('created_at', { ascending: false });
  const t = now.getTime();
  const cm = H.cardMap(all);
  const offers = (data || []).filter((o: any) => new Date(o.starts_at).getTime() <= t && (!o.ends_at || new Date(o.ends_at).getTime() > t))
    .filter((o: any) => o.kind === 'bundle' || cm[o.card_id])
    .map((o: any) => ({ key: `offer:${o.id}`, kind: o.kind, card_id: o.card_id, bundle: o.bundle || {}, title: o.title, description: o.description, price: o.price, price_plumes: o.price_plumes | 0, original_price: o.original_price, limit: o.limit_per_user, ends_at: o.ends_at, rarity: o.kind === 'card' && cm[o.card_id] ? cm[o.card_id].rarity : undefined }));
  // boosters : tous ceux qui sont en vente (le plus récent d'abord) ; `latestId` = collection la plus récente (destination des boosters offerts dans un lot)
  const { data: cols } = await db.from('collections').select('*').eq('released', true).eq('is_base', false).order('created_at', { ascending: false });
  const boosters = (cols || []).filter((c: any) => c.purchasable).map((c: any) => ({ key: `booster:${c.id}`, kind: 'booster', collection_id: c.id, title: c.name, description: c.description || '', cards_per_pack: c.cards_per_pack || 3, price: c.price_nuggets == null ? econ.BOOSTER_PRICE : c.price_nuggets, price_plumes: c.price_plumes | 0, limit: null }));
  return { daily, weekly, offers, boosters, latestId: (cols || [])[0] ? cols[0].id : null, dailyEnd: dEnd, weeklyEnd: wk.end };
}
