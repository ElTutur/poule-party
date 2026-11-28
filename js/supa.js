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
    const [cards, cc, base, st] = await Promise.all([
      client.from('cards').select('*'), client.from('collection_cards').select('*'),
      client.from('collections').select('id').eq('is_base', true).maybeSingle(), client.from('settings').select('*').eq('key', 'rules').maybeSingle(),
    ]);
    if (cards.error || cc.error || !base.data) return null;
    return buildRules(cards.data, cc.data.filter((r) => r.collection_id === base.data.id), st.data && st.data.value);
  }
  function buildRules(cards, links, settings) {
    const DEFS = {}; const live = new Set();
    cards.forEach((c) => {
      DEFS[c.id] = { name: c.name, kind: c.kind, gold: c.gold, text: c.text, image: c.image || undefined, spy: c.spy || undefined, epic: c.epic || undefined };
      if (c.value != null) DEFS[c.id].value = c.value;
      if (c.on_play != null) DEFS[c.id].onPlay = c.on_play;
      if (!c.suspended) live.add(c.id);
    });
    const DECK = {}; links.forEach((l) => { if (live.has(l.card_id) && l.copies > 0) DECK[l.card_id] = l.copies; });
    return { CONFIG: Object.assign({ WIN: 20, HAND: 5, SLOTS: 4, GOLD_MULT: 3 }, settings || {}), DEFS, DECK };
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

  window.PPSupa = { enabled, client, profile, loadRules, buildRules, callMatch };
})();
