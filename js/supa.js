// Accès à Supabase (comptes, cartes, parties). Si js/config.js est vide, tout reste en mode hors ligne.
(function () {
  const cfg = window.PP_CONFIG || {};
  const enabled = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase);
  const client = enabled ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } }) : null;

  async function profile() {
    if (!client) return null;
    const { data: { session } } = await client.auth.getSession();
    if (!session) return null;
    const { data, error } = await client.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
    if (error || !data) return null;
    return { ...data, email: session.user.email };
  }

  // Règles actuelles du jeu de base, telles que l'administrateur les a réglées (cartes non suspendues, nombre d'exemplaires, valeurs).
  async function loadRules() {
    if (!client) return null;
    const [cards, cc, base, st, ser] = await Promise.all([
      client.from('cards').select('*'), client.from('collection_cards').select('*'),
      client.from('collections').select('id').eq('is_base', true).maybeSingle(), client.from('settings').select('*').eq('key', 'rules').maybeSingle(),
      client.from('series').select('*'),
    ]);
    if (cards.error || cc.error || !base.data) return null;
    return buildRules(cards.data, cc.data.filter((r) => r.collection_id === base.data.id), st.data && st.data.value, ser && !ser.error ? ser.data : null);
  }
  function buildRules(cards, links, settings, series) {
    const DEFS = {}; const live = new Set();
    cards.forEach((c) => {
      DEFS[c.id] = { name: c.name, kind: c.kind, gold: c.gold, series: c.series || undefined, text: c.text, image: c.image || undefined, spy: c.spy || undefined, epic: c.epic || undefined, fx: c.fx || undefined };
      if (c.value != null) DEFS[c.id].value = c.value;
      if (c.on_play != null) DEFS[c.id].onPlay = c.on_play;
      if (!c.suspended) live.add(c.id);
    });
    const DECK = {}; links.forEach((l) => { if (live.has(l.card_id) && l.copies > 0) DECK[l.card_id] = l.copies; });
    const SERIES = {}; (series || []).forEach((r) => { SERIES[r.id] = { name: r.name, mult: r.multiplier, steal: r.steal | 0 }; });
    if (!series) SERIES.or = { name: 'Or', mult: 3 };
    return { CONFIG: Object.assign({ WIN: 20, HAND: 5, SLOTS: 4, GOLD_MULT: 3, SERIES }, settings || {}), DEFS, DECK };
  }


  // Tout ce qu'il faut pour l'écran Collection : cartes, cartes possédées, deck, collections de boosters, réglages, solde de nuggets.
  async function loadCollection(uid) {
    const [cards, owned, deck, cols, links, st, prof, slots, ser, bst] = await Promise.all([
      client.from('cards').select('*'), client.from('player_cards').select('card_id, qty').eq('user_id', uid),
      client.from('player_decks').select('cards, slot').eq('user_id', uid).maybeSingle(), client.from('collections').select('*').order('created_at'),
      client.from('collection_cards').select('*'), client.from('settings').select('*').in('key', ['deck', 'economy']), client.from('profiles').select('*').eq('id', uid).maybeSingle(), client.from('player_deck_slots').select('*').eq('user_id', uid), client.from('series').select('*').order('sort'), client.from('player_boosters').select('collection_id, qty').eq('user_id', uid),
    ]);
    const bad = [cards, owned, deck, cols, links, st, prof, slots].find((x) => x.error);
    if (bad) throw new Error(bad.error.message);
    const set = {}; (st.data || []).forEach((r) => { set[r.key] = r.value; });
    const D = window.PPDecks;
    // 5 emplacements : la ligne de chaque emplacement ; le deck équipé sans ligne reprend le deck équipé.
    const active = deck.data && deck.data.slot ? deck.data.slot : 1;
    const decks = [1, 2, 3, 4, 5].map((n) => { const row = (slots.data || []).find((r) => r.slot === n); return { slot: n, name: (row && row.name) || `Deck ${n}`, cards: row ? row.cards || {} : (n === active && deck.data ? deck.data.cards : {}) }; });
    return { cards: cards.data || [], owned: Object.fromEntries((owned.data || []).map((r) => [r.card_id, r.qty])), deck: deck.data ? deck.data.cards : {}, decks, active,
      series: ser && !ser.error ? ser.data || [] : [], boosters: Object.fromEntries(((bst && !bst.error && bst.data) || []).filter((r) => r.qty > 0).map((r) => [r.collection_id, r.qty])), collections: cols.data || [], links: links.data || [], deckRules: D.rules(set.deck), economy: D.economy(set.economy), profile: prof.data };
  }

  async function callMatch(body) {
    const { data, error } = await client.functions.invoke('match', { body });
    if (error) {
      let msg = error.message || 'Erreur serveur';
      try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch (e) { /* garde le message */ }
      return { ok: false, error: msg };
    }
    return data;
  }

  window.PPSupa = { enabled, client, profile, loadRules, buildRules, loadCollection, callMatch };
})();
