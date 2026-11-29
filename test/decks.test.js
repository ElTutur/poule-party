// Tests des règles de deck, de booster et de récompense.   Lancer :  node test/decks.test.js
const assert = require('assert'); const C = require('../js/cards.js'); const D = require('../js/decks.js');
const RAR = { poussin_cuistot: 'rare', poule_espion: 'rare', usine_rouge: 'rare', oeuf_or: 'or', poussin_or: 'or', poule_or: 'or', poule_epique: 'speciale', pouss_infiltre: 'speciale', nugget: 'classique', ble: 'classique', boite: 'rare' };
const cards = {}; for (const id in C.DEFS) cards[id] = { name: C.DEFS[id].name, kind: C.DEFS[id].kind, rarity: RAR[id] || 'classique', value: C.DEFS[id].value, max_per_deck: id === 'usine_rouge' || id === 'boite' ? 1 : null };
const base = Object.assign({}, C.DECK, { poussin: 9 }); delete base.pouss_infiltre;
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok   ' + name); };
const with_ = (o) => Object.assign({}, base, o);

t('le deck de base est valide : 45 cartes', () => { const r = D.validateDeck(base, cards, base); assert.ok(r.ok, r.errors.join(' | ')); assert.strictEqual(r.total, 45); assert.deepStrictEqual(r.kinds, { egg: 13, chick: 13, hen: 12, factory: 3 }); });
t('une carte en trop ou en moins refuse le deck', () => { assert.ok(!D.validateDeck(with_({ oeuf: 12 }), cards, null).ok); assert.ok(!D.validateDeck(with_({ oeuf: 10 }), cards, null).ok); });
t("on ne peut pas jouer des cartes qu'on ne possède pas", () => { const r = D.validateDeck(with_({ oeuf: 9, pouss_infiltre: 1 }), cards, base); assert.ok(!r.ok); assert.ok(r.errors.some((e) => /Pouss'infiltré/.test(e))); });
t('échanger une poule classique contre une rousse reste valide (recolor)', () => assert.ok(D.validateDeck(with_({ poule: 3, poule_rousse: 4 }), cards, with_({ poule_rousse: 4 })).ok));
t('minimum de poules : 8', () => { const d = with_({ poule: 0, poule_rousse: 0, poule_espion: 0, poule_or: 0, poule_epique: 0, oeuf: 14 + 4 }); const r = D.validateDeck(d, cards, null); assert.ok(r.errors.some((e) => /poules/.test(e))); });
t('minimums œufs et poussins', () => { assert.ok(D.validateDeck(with_({ oeuf: 6, poussin: 12 }), cards, null).errors.some((e) => /oeufs/.test(e))); assert.ok(D.validateDeck(with_({ poussin: 4, oeuf: 14 }), cards, null).errors.some((e) => /poussins/.test(e))); });
t('au moins 1 usine grise, une seule usine rouge', () => {
  assert.ok(D.validateDeck(with_({ usine: 0, usine_rouge: 1, ble: 5 }), cards, null).errors.some((e) => /grise/.test(e)));
  assert.ok(D.validateDeck(with_({ usine_rouge: 2, ble: 2 }), cards, null).errors.some((e) => /Usine Rouge/.test(e)));
});
t('plafonds par rareté', () => {
  assert.ok(D.validateDeck(with_({ poussin_cuistot: 5, poussin: 5 }), cards, null).errors.some((e) => /Rare/.test(e)));
  assert.ok(D.validateDeck(with_({ nugget: 3, ble: 1, oeuf: 10 }), cards, null).errors.some((e) => /Objets classiques/.test(e)));
  assert.ok(D.validateDeck(with_({ boite: 2, nugget: 1, oeuf: 10 }), cards, null).errors.some((e) => /Boîte|Objets rares|par deck/.test(e)));
  assert.ok(D.validateDeck(with_({ pouss_infiltre: 2, poussin: 7 }), cards, null).errors.some((e) => /Spéciale/.test(e)));
});
t('une carte spéciale de plus que la Poule épique est permise', () => assert.ok(D.validateDeck(with_({ pouss_infiltre: 1, poussin: 8 }), cards, null).ok));
t('pioche commune : decks additionnés sans cartes suspendues', () => {
  const m = D.mergeDecks([base, with_({ oeuf: 9, ble: 4 })], Object.assign({}, cards, { ble: Object.assign({}, cards.ble, { suspended: true }) }));
  assert.strictEqual(m.oeuf, 20); assert.strictEqual(m.ble, undefined); assert.strictEqual(m.poussin, 18);
});
t('booster : 3 cartes, la dernière est spéciale environ 1 fois sur 4', () => {
  const pool = [{ card_id: 'oeuf', weight: 10, rarity: 'classique' }, { card_id: 'poule', weight: 10, rarity: 'classique' }, { card_id: 'usine_rouge', weight: 2, rarity: 'rare' }, { card_id: 'poule_epique', weight: 3, rarity: 'speciale' }, { card_id: 'pouss_infiltre', weight: 3, rarity: 'speciale' }];
  let special = 0, firstSpecial = 0; const N = 20000;
  for (let i = 0; i < N; i++) { const b = D.drawBooster(pool, 3, 0.25); assert.strictEqual(b.length, 3); if (['poule_epique', 'pouss_infiltre'].includes(b[2])) special++; if (['poule_epique', 'pouss_infiltre'].includes(b[0]) || ['poule_epique', 'pouss_infiltre'].includes(b[1])) firstSpecial++; }
  assert.ok(Math.abs(special / N - 0.25) < 0.02, 'part de spéciales ' + special / N); assert.strictEqual(firstSpecial, 0);
});
t("booster sans carte spéciale dans la collection : tout est tiré normalement", () => assert.strictEqual(D.drawBooster([{ card_id: 'oeuf', weight: 1, rarity: 'classique' }], 3, 1).length, 3));
t('les poids sont respectés', () => { const pool = [{ card_id: 'a', weight: 9, rarity: 'classique' }, { card_id: 'b', weight: 1, rarity: 'classique' }]; let a = 0; for (let i = 0; i < 10000; i++) if (D.drawBooster(pool, 1, 0)[0] === 'a') a++; assert.ok(Math.abs(a / 10000 - 0.9) < 0.02); });
t('récompense : plafond de 100 nuggets par jour', () => {
  assert.deepStrictEqual(D.reward(22, { earned_day: '2026-11-28', earned_today: 0 }, '2026-11-28', 100), { gain: 22, score: 22, overflow: 0, capped: false, earned_today: 22 });
  assert.strictEqual(D.reward(30, { earned_day: '2026-11-28', earned_today: 90 }, '2026-11-28', 100).gain, 10);
  assert.ok(D.reward(30, { earned_day: '2026-11-28', earned_today: 90 }, '2026-11-28', 100).capped);
  assert.strictEqual(D.reward(25, { earned_day: '2026-11-27', earned_today: 100 }, '2026-11-28', 100).gain, 25);
  assert.strictEqual(D.reward(0, null, '2026-11-28', 100).gain, 0);
  const o = D.reward(30, { earned_day: '2026-11-28', earned_today: 45 }, '2026-11-28', D.economy().DAILY_CAP); assert.deepStrictEqual([D.economy().DAILY_CAP, o.gain, o.overflow, o.score], [50, 5, 25, 30], 'plafond 50 : 5 en monnaie, 25 pour le score seulement');
  assert.strictEqual(D.reward(30, { earned_day: '2026-11-28', earned_today: 50 }, '2026-11-28', 50).gain, 0);
});
t("plumes d'or : 1 par partie gagnée d'au moins 6 tours, 3 par jour", () => {
  const p = (n) => ({ plume_day: '2026-11-28', plumes_today: n });
  assert.strictEqual(D.plumeReward(true, 12, null, '2026-11-28').gain, 1);
  assert.strictEqual(D.plumeReward(false, 12, null, '2026-11-28').gain, 0, 'pas pour le perdant');
  assert.strictEqual(D.plumeReward(true, 5, null, '2026-11-28').gain, 0, 'partie trop courte');
  assert.strictEqual(D.plumeReward(true, 12, p(2), '2026-11-28').gain, 1); assert.strictEqual(D.plumeReward(true, 12, p(3), '2026-11-28').gain, 0); assert.ok(D.plumeReward(true, 12, p(3), '2026-11-28').capped);
  assert.strictEqual(D.plumeReward(true, 12, p(3), '2026-11-29').gain, 1, 'nouveau jour');
  assert.strictEqual(D.plumeReward(true, 12, null, '2026-11-28', { PLUMES: { PER_WIN: 2, DAILY_CAP: 5, MIN_TURNS: 6 } }).gain, 2, 'réglable par un admin');
});
t('prix en plumes : seules les cartes spéciales en demandent par défaut', () => {
  assert.strictEqual(D.shopPlumePrice('speciale'), 3); assert.strictEqual(D.shopPlumePrice('classique'), 0); assert.strictEqual(D.shopPrice('speciale'), 200);
  assert.strictEqual(D.economy({ SHOP_PLUMES: { or: 2 } }).SHOP_PLUMES.speciale, 3, 'les valeurs non précisées gardent leur défaut');
});
t('valeur de recyclage par rareté', () => { assert.strictEqual(D.recycleValue('classique'), 5); assert.strictEqual(D.recycleValue('speciale'), 30); assert.strictEqual(D.recycleValue('or', { RECYCLE: { or: 25 } }), 25); });
console.log(`\n${n} tests decks réussis`);
