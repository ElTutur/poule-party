// Règles de collection, de deck et de booster de Poule Party : sans écran, utilisées par l'appli ET par le serveur.
(function (root) {
  const DECK_RULES = { SIZE: 45, MIN: { egg: 10, chick: 10, hen: 8, factory: 2 }, MIN_GRAY_FACTORY: 1, CAPS: { rare: 6, or: 6, speciale: 2, nugget: 4 },
    // Objets (Blé, Nugget, Boîte de Nuggets…) : nombre maximum par rareté dans un deck (3 classiques, 1 rare…).
    OBJECT_CAPS: { classique: 3, rare: 1, or: 1, speciale: 1 } };
  // DAILY_CAP : nuggets gagnés en partie qui rejoignent la monnaie du joueur chaque jour. Au-delà, ils comptent seulement pour son score (classement).
  // Plumes d'or : seconde monnaie, rare. PER_WIN par partie gagnée (au moins MIN_TURNS tours), DAILY_CAP par jour.
  const ECONOMY = { BOOSTER_PRICE: 50, SPECIAL_CHANCE: 0.25, DAILY_CAP: 50, RECYCLE: { classique: 5, rare: 15, or: 20, speciale: 30, nugget: 5 },
    PLUMES: { PER_WIN: 1, DAILY_CAP: 3, MIN_TURNS: 6 },
    // Boutique : prix d'une carte à l'unité selon sa rareté (nuggets, et plumes en plus pour les plus rares) ; nombre de cartes du jour ; achats max par carte et par jour.
    SHOP: { classique: 20, rare: 60, or: 150, speciale: 200, nugget: 20, DAILY_CLASSIQUE: 2, DAILY_RARE: 2, DAILY_LIMIT: 3 },
    SHOP_PLUMES: { classique: 0, rare: 0, or: 0, speciale: 3, nugget: 0 } };
  const RARITY_LABEL = { classique: 'Classique', rare: 'Rare', or: 'Série', speciale: 'Spéciale', nugget: 'Nuggets' };
  const KIND_LABEL = { egg: 'oeufs', chick: 'poussins', hen: 'poules', factory: 'usines' };
  // Catégories de cartes : œufs, poussins, poules, infiltrés, usines, objets (Blé, Nugget…).
  const CATEGORY_LABEL = { egg: 'Oeufs', chick: 'Poussins', hen: 'Poules', infiltre: 'Infiltrés', factory: 'Usines', object: 'Objets' };
  const categoryOf = (kind) => (kind === 'instant' || kind === 'ble' ? 'object' : kind);

  const rules = (r) => Object.assign({}, DECK_RULES, r || {}, { MIN: Object.assign({}, DECK_RULES.MIN, (r || {}).MIN), CAPS: Object.assign({}, DECK_RULES.CAPS, (r || {}).CAPS), OBJECT_CAPS: Object.assign({}, DECK_RULES.OBJECT_CAPS, (r || {}).OBJECT_CAPS) });
  const economy = (e) => Object.assign({}, ECONOMY, e || {}, { RECYCLE: Object.assign({}, ECONOMY.RECYCLE, (e || {}).RECYCLE), SHOP: Object.assign({}, ECONOMY.SHOP, (e || {}).SHOP), PLUMES: Object.assign({}, ECONOMY.PLUMES, (e || {}).PLUMES), SHOP_PLUMES: Object.assign({}, ECONOMY.SHOP_PLUMES, (e || {}).SHOP_PLUMES) });

  // deck : { id: quantité } ; cards : { id: {name, kind, rarity, value, max_per_deck} } ; owned : { id: quantité } (ou null pour ne pas vérifier)
  function countDeck(deck, cards) {
    const kinds = { egg: 0, chick: 0, hen: 0, factory: 0 }, rar = {}, cats = {}, objRar = {}; let total = 0, gray = 0;
    for (const id in deck) {
      const n = deck[id] | 0; const c = cards[id]; if (!n || !c) continue;
      total += n;
      if (kinds[c.kind] !== undefined) kinds[c.kind] += n;
      if (c.kind === 'factory' && c.rarity === 'classique') gray += n;
      rar[c.rarity] = (rar[c.rarity] || 0) + n;
      const cat = categoryOf(c.kind); cats[cat] = (cats[cat] || 0) + n;
      if (cat === 'object') objRar[c.rarity] = (objRar[c.rarity] || 0) + n;
    }
    return { total, kinds, rar, gray, cats, objRar };
  }
  function validateDeck(deck, cards, owned, r) {
    r = rules(r); const errors = []; const k = countDeck(deck, cards);
    for (const id in deck) {
      const n = deck[id];
      if (!Number.isInteger(n) || n < 0) { errors.push('Quantité invalide.'); continue; }
      const c = cards[id];
      if (!c) { if (n > 0) errors.push(`Carte inconnue : ${id}`); continue; }
      if (owned && n > (owned[id] || 0)) errors.push(`Tu n'as que ${owned[id] || 0} exemplaire(s) de ${c.name}.`);
      if (c.max_per_deck != null && n > c.max_per_deck) errors.push(`${c.name} : ${c.max_per_deck} maximum par deck.`);
    }
    if (k.total !== r.SIZE) errors.push(`Le deck doit contenir ${r.SIZE} cartes (il en a ${k.total}).`);
    for (const kind in r.MIN) if (k.kinds[kind] < r.MIN[kind]) errors.push(`Il faut au moins ${r.MIN[kind]} ${KIND_LABEL[kind] || kind} (il y en a ${k.kinds[kind]}).`);
    if (k.gray < r.MIN_GRAY_FACTORY) errors.push(`Il faut au moins ${r.MIN_GRAY_FACTORY} usine grise.`);
    for (const rar in r.CAPS) if ((k.rar[rar] || 0) > r.CAPS[rar]) errors.push(`Cartes ${RARITY_LABEL[rar] || rar} : ${r.CAPS[rar]} maximum (il y en a ${k.rar[rar]}).`);
    for (const rar in k.objRar) { const cap = r.OBJECT_CAPS[rar] || 0; if (k.objRar[rar] > cap) errors.push(`Objets ${(RARITY_LABEL[rar] || rar).toLowerCase()}s : ${cap} maximum (il y en a ${k.objRar[rar]}).`); }
    return { ok: errors.length === 0, errors, total: k.total, kinds: k.kinds, rar: k.rar, gray: k.gray, cats: k.cats, objRar: k.objRar };
  }

  // Pioche commune : on additionne les deux decks, sans les cartes suspendues ou inconnues.
  function mergeDecks(decks, cards) {
    const out = {};
    decks.forEach((d) => { for (const id in d) { const c = cards[id]; if (c && !c.suspended && d[id] > 0) out[id] = (out[id] || 0) + (d[id] | 0); } });
    return out;
  }

  function pick(list, rng) {
    const total = list.reduce((s, e) => s + e.weight, 0); if (!(total > 0)) return null;
    let x = rng() * total; for (const e of list) { x -= e.weight; if (x < 0) return e.card_id; }
    return list[list.length - 1].card_id;
  }
  // Booster : `size` cartes tirées selon leur poids ; la dernière a SPECIAL_CHANCE d'être une carte spéciale.
  // pool : [{card_id, weight, rarity}]
  function drawBooster(pool, size, chance, rng) {
    rng = rng || Math.random;
    const live = pool.filter((e) => e.weight > 0);
    const special = live.filter((e) => e.rarity === 'speciale'), normal = live.filter((e) => e.rarity !== 'speciale');
    const out = [];
    for (let i = 0; i < size; i++) {
      const last = i === size - 1;
      const from = last && special.length && rng() < chance ? special : (normal.length ? normal : live);
      const id = pick(from, rng); if (id) out.push(id);
    }
    return out;
  }

  const shopPrice = (rarity, e) => economy(e).SHOP[rarity] || 0;
  const shopPlumePrice = (rarity, e) => economy(e).SHOP_PLUMES[rarity] || 0;
  const recycleValue = (rarity, e) => economy(e).RECYCLE[rarity] || 0;
  // Nuggets d'une partie : `gain` rejoint la monnaie (dans la limite du plafond du jour), le reste (`overflow`) ne compte que pour le score. Jour = date de Paris.
  function reward(score, profile, today, cap) {
    const earned = profile && profile.earned_day === today ? (profile.earned_today | 0) : 0;
    const sc = Math.max(0, score | 0);
    const room = Math.max(0, cap - earned); const gain = Math.min(sc, room);
    return { gain, score: sc, overflow: sc - gain, capped: gain < sc, earned_today: earned + gain };
  }
  // Plumes d'or : seulement pour le gagnant d'une partie d'au moins MIN_TURNS tours, dans la limite du plafond du jour.
  function plumeReward(won, turns, profile, today, econ) {
    const pl = economy(econ).PLUMES; const earned = profile && profile.plume_day === today ? (profile.plumes_today | 0) : 0;
    if (!won || (turns | 0) < pl.MIN_TURNS || pl.PER_WIN <= 0) return { gain: 0, capped: false, plumes_today: earned };
    const gain = Math.min(pl.PER_WIN, Math.max(0, pl.DAILY_CAP - earned));
    return { gain, capped: gain < pl.PER_WIN, plumes_today: earned + gain };
  }

  const api = { DECK_RULES, ECONOMY, RARITY_LABEL, KIND_LABEL, CATEGORY_LABEL, categoryOf, rules, economy, countDeck, validateDeck, mergeDecks, drawBooster, recycleValue, shopPrice, shopPlumePrice, reward, plumeReward };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PPDecks = api;
})(typeof window !== 'undefined' ? window : globalThis);
