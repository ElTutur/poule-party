// Lancer : node test/game.test.js
const assert = require('assert');
const G = require('../js/game.js');
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

// partie de test : mains vides, cartes ajoutées à la main de chaque test
function fresh() {
  const s = G.createGame({ rng: () => 0.5 });
  s.players.forEach((p) => { p.hand = []; });
  return s;
}
const give = (s, pi, id) => { const c = G.makeCard(id); s.players[pi].hand.push(c); return c.uid; };
const put = (s, pi, slot, ids) => { const sl = s.players[pi].slots[slot]; ['egg', 'chick', 'hen'].forEach((k, i) => { if (ids[i]) sl[k] = G.makeCard(ids[i]); }); };

t('paquet de 45 cartes, mains de 5', () => {
  const s = G.createGame();
  assert.strictEqual(s.deck.length + s.players[0].hand.length + s.players[1].hand.length, 45);
  assert.strictEqual(s.players[0].hand.length, 5);
});
t('évolution classique et cuisson en usine', () => {
  const s = fresh();
  put(s, 0, 0, ['oeuf', 'poussin', 'poule']);
  s.players[0].factory = G.makeCard('usine_rouge');
  assert.ok(G.collect(s, 0, 0).ok);
  assert.strictEqual(s.players[0].nuggets, 2);
  assert.strictEqual(s.players[0].slots[0].egg, null);
});
t('suite d\'or complète : Poule en Or = 3x', () => {
  const s = fresh();
  put(s, 0, 0, ['oeuf_or', 'poussin_or']);
  const u = give(s, 0, 'poule_or'); s.players[0].factory = G.makeCard('usine_rouge');
  assert.ok(G.play(s, 0, u, 0).ok);
  // le tour s'est terminé : on repasse à J1 pour cuire
  s.turn = 0; s.actionUsed = false;
  assert.strictEqual(G.collectValue(s, 0, 0), 6);
});
t('Poule en Or acceptée sur suite brisée ou classique, mais compte comme classique', () => {
  const s = fresh(); s.players[0].factory = G.makeCard('usine_rouge');
  put(s, 0, 0, ['oeuf_or', 'poussin']); put(s, 0, 1, ['oeuf', 'poussin']); put(s, 0, 2, ['oeuf', 'poussin_or']);
  const u1 = give(s, 0, 'poule_or'), u2 = give(s, 0, 'poule_or'), u3 = give(s, 0, 'poule_or');
  assert.ok(G.canPlay(s, 0, s.players[0].hand.find((c) => c.uid === u1), 0) === null);
  assert.ok(G.play(s, 0, u1, 0).ok); assert.strictEqual(G.collectValue(s, 0, 0), 2);
  s.turn = 0; s.actionUsed = false; assert.ok(G.play(s, 0, u2, 1).ok); assert.strictEqual(G.collectValue(s, 0, 1), 2);
  s.turn = 0; s.actionUsed = false; assert.ok(G.play(s, 0, u3, 2).ok); assert.strictEqual(G.collectValue(s, 0, 2), 2);
});
t('Poussin en Or accepté sur un Oeuf classique (suite brisée)', () => {
  const s = fresh(); put(s, 0, 0, ['oeuf']);
  const u = give(s, 0, 'poussin_or');
  assert.ok(G.play(s, 0, u, 0).ok);
  assert.ok(!G.isChainGold(s.players[0].slots[0]));
});
t('suite brisée : autre poule acceptée', () => {
  const s = fresh(); put(s, 0, 0, ['oeuf_or', 'poussin']);
  const u = give(s, 0, 'poule'); give(s, 0, 'poule');
  assert.ok(G.play(s, 0, u, 0).ok);
});
t("Poul'épique = Poule en Or sur Oeuf en Or brisé, sinon classique", () => {
  const s = fresh(); put(s, 0, 0, ['oeuf_or', 'poussin']); put(s, 0, 1, ['oeuf', 'poussin']);
  s.players[0].factory = G.makeCard('usine');
  const a = give(s, 0, 'poule_epique'); const b = give(s, 0, 'poule_epique');
  assert.ok(G.play(s, 0, a, 0).ok);
  assert.strictEqual(G.collectValue(s, 0, 0), 3);
  s.turn = 0; s.actionUsed = false;
  assert.ok(G.play(s, 0, b, 1).ok);
  assert.strictEqual(G.collectValue(s, 0, 1), 1);
});
t("Pouss'infiltré se pose sur un Oeuf et se cuit comme une Poule", () => {
  const s = fresh(); put(s, 0, 0, ['oeuf']);
  const u = give(s, 0, 'pouss_infiltre'); s.players[0].factory = G.makeCard('usine');
  assert.ok(G.play(s, 0, u, 0).ok);
  assert.strictEqual(s.players[0].nuggets, 0); // pas de nuggets à la pose
  s.turn = 0; s.actionUsed = false;
  assert.ok(G.collect(s, 0, 0).ok);
  assert.strictEqual(s.players[0].nuggets, 1);
});
t('Blé : deux Poules sur deux Poussins dans le même tour', () => {
  const s = fresh(); put(s, 0, 0, ['oeuf', 'poussin']); put(s, 0, 1, ['oeuf', 'poussin']);
  const h1 = give(s, 0, 'poule'), h2 = give(s, 0, 'poule'), ble = give(s, 0, 'ble');
  assert.ok(G.play(s, 0, h1, 0).ok);               // action du tour
  assert.strictEqual(s.turn, 0);                    // le tour attend : Blé encore jouable
  assert.ok(!G.play(s, 0, h2, 1).ok);               // sans Blé, refusé
  assert.ok(G.play(s, 0, ble, 0).ok);               // Blé en plus de l'action
  assert.ok(G.play(s, 0, h2, 1).ok);
  assert.ok(s.players[0].slots[1].hen);
});
t('Blé en premier puis deux poules', () => {
  const s = fresh(); put(s, 0, 0, ['oeuf', 'poussin']); put(s, 0, 1, ['oeuf', 'poussin']);
  const ble = give(s, 0, 'ble'), h1 = give(s, 0, 'poule'), h2 = give(s, 0, 'poule');
  assert.ok(G.play(s, 0, ble, 0).ok);
  assert.ok(G.play(s, 0, h1, 0).ok); assert.ok(G.play(s, 0, h2, 1).ok);
});
t('Blé refusé sans Poussin libre', () => {
  const s = fresh(); const ble = give(s, 0, 'ble'); give(s, 0, 'poule');
  assert.ok(!G.play(s, 0, ble, 0).ok);
});
t('Blé refusé sans Poule en main, même avec un Poussin libre', () => {
  const s = fresh(); put(s, 0, 0, ['oeuf', 'poussin']); s.players[0].hand = [];
  const ble = give(s, 0, 'ble'); give(s, 0, 'oeuf');
  assert.ok(!G.play(s, 0, ble, 0).ok);
  assert.ok(G.targets(s, 0, ble).direct === false);
});
t('Poussin Cuistot : +1 nugget', () => {
  const s = fresh(); put(s, 0, 0, ['oeuf']); const u = give(s, 0, 'poussin_cuistot');
  G.play(s, 0, u, 0); assert.strictEqual(s.players[0].nuggets, 1);
});
t("Poul'espion révèle la main adverse", () => {
  const s = fresh(); put(s, 0, 0, ['oeuf', 'poussin']); give(s, 1, 'oeuf');
  const u = give(s, 0, 'poule_espion'); G.play(s, 0, u, 0);
  assert.deepStrictEqual(s.reveal.cards, ['oeuf']);
});
t('une seule action par tour, fin de tour change de joueur', () => {
  const s = fresh(); const a = give(s, 0, 'oeuf'); give(s, 0, 'oeuf');
  G.play(s, 0, a, 0);
  assert.strictEqual(s.turn, 1);
});
t('victoire à 20 nuggets', () => {
  const s = fresh(); s.players[0].nuggets = 15; const u = give(s, 0, 'boite');
  G.play(s, 0, u, 0); assert.strictEqual(s.winner, 0);
});
t('défausse et pioche', () => {
  const s = fresh(); s.deck = Array.from({ length: 10 }, () => G.makeCard('poule')); const u = give(s, 0, 'oeuf');
  assert.ok(G.discardDraw(s, 0, u).ok);
  assert.ok(s.players[0].hand.some((c) => c.id === 'poule')); // la carte piochée est en main
  assert.ok(!s.players[0].hand.some((c) => c.uid === u));   // la carte défaussée n'y est plus
});
console.log(`\n${n} tests réussis`);

// ---- ajouts v3 : règles injectables, restauration, vue par joueur ----
t('publicView : cache la main adverse et la pioche', () => {
  const s = G.createGame(); const v = G.publicView(s, 0);
  assert.strictEqual(v.players[0].hand.length, 5); assert.strictEqual(v.players[1].hand.length, 0);
  assert.strictEqual(v.players[1].handCount, 5); assert.strictEqual(v.deck, undefined); assert.strictEqual(v.deckCount, s.deck.length);
});
t('publicView : la révélation du Poul\'espion est visible du seul poseur', () => {
  const s = fresh(); put(s, 0, 0, ['oeuf', 'poussin']); give(s, 1, 'oeuf'); const u = give(s, 0, 'poule_espion'); G.play(s, 0, u, 0);
  assert.ok(G.publicView(s, 0).reveal); assert.strictEqual(G.publicView(s, 1).reveal, null);
});
t('restore : un état passé par JSON reste jouable', () => {
  const s = fresh(); put(s, 0, 0, ['oeuf', 'poussin']); const u = give(s, 0, 'poule');
  const back = G.restore(JSON.parse(JSON.stringify(s)));
  assert.ok(G.play(back, 0, u, 0).ok);
  const c = G.makeCard('oeuf'); assert.ok(c.uid > u);
});
t('setRules : une carte suspendue disparaît du paquet', () => {
  const C = require('../js/cards.js'); const decks = { ...C.DECK, ble: 0 };
  G.setRules({ DECK: decks }); const s = G.createGame();
  const all = [...s.deck, ...s.players[0].hand, ...s.players[1].hand];
  assert.ok(!all.some((c) => c.id === 'ble')); G.setRules({ DECK: C.DECK });
});
t('objets : un seul par tour, indépendant de l\'action, le tour attend « Fin du tour »', () => {
  const s = fresh(); const n1 = give(s, 0, 'nugget'), n2 = give(s, 0, 'nugget'), o = give(s, 0, 'oeuf');
  assert.ok(G.play(s, 0, n1).ok);                  // un objet d'abord, l'action reste disponible
  assert.strictEqual(s.actionUsed, false);
  assert.ok(!G.play(s, 0, n2).ok);                 // un seul objet par tour
  assert.ok(G.play(s, 0, o, 0).ok);                // l'action
  assert.strictEqual(s.turn, 1);                   // objet déjà joué : le tour se termine seul
  const r = fresh(); const m = give(r, 0, 'nugget'), e = give(r, 0, 'oeuf');
  assert.ok(G.play(r, 0, e, 0).ok); assert.strictEqual(r.turn, 0); // un objet reste jouable : on attend « Fin du tour »
  assert.ok(G.play(r, 0, m).ok); assert.strictEqual(r.turn, 1);
});
t('catégories de cartes', () => {
  const D = require('../js/decks.js');
  assert.strictEqual(D.categoryOf('ble'), 'object'); assert.strictEqual(D.categoryOf('instant'), 'object'); assert.strictEqual(D.categoryOf('infiltre'), 'infiltre'); assert.strictEqual(D.categoryOf('egg'), 'egg');
});
// ---------- extension Pirate : série qui vole, Coffre au trésor, Navire ----------
const ORIG = { CONFIG: G.CONFIG, DEFS: G.DEFS };
const pirateRules = () => G.setRules({
  CONFIG: Object.assign({}, ORIG.CONFIG, { SERIES: Object.assign({}, ORIG.CONFIG.SERIES, { pirate: { name: 'Pirate', mult: 1, steal: 3 } }) }),
  DEFS: Object.assign({}, ORIG.DEFS, {
    oeuf_kraken: { name: 'Oeuf de Kraken', kind: 'egg', series: 'pirate' }, poussin_requin: { name: 'Poussin requin', kind: 'chick', series: 'pirate' }, poule_megalodon: { name: 'Poule mégalodon', kind: 'hen', series: 'pirate' },
    coffre: { name: 'Coffre au trésor', kind: 'instant', fx: 'gamble', value: 3 }, navire: { name: 'Navire', kind: 'factory', fx: 'ship', value: 2 },
  }),
});
const pirateSlot = (s, pi) => { put(s, pi, 0, ['oeuf_kraken', 'poussin_requin', 'poule_megalodon']); s.players[pi].factory = G.makeCard('usine'); };
t('pirate : la série complète vole 3 nuggets à l\'adversaire (à la place du gain de l\'usine)', () => {
  pirateRules(); const s = fresh(); pirateSlot(s, 0); s.players[1].nuggets = 5; s.players[0].nuggets = 2;
  assert.strictEqual(G.collectLabel(s, 0, 0), 'vole 3');
  assert.ok(G.collect(s, 0, 0).ok); assert.strictEqual(s.players[0].nuggets, 5); assert.strictEqual(s.players[1].nuggets, 2);
});
t('pirate : l\'adversaire a moins de 3 nuggets → on prend ce qu\'il a ; aucun → gain normal de l\'usine', () => {
  pirateRules(); let s = fresh(); pirateSlot(s, 0); s.players[1].nuggets = 2;
  assert.ok(G.collect(s, 0, 0).ok); assert.strictEqual(s.players[0].nuggets, 2); assert.strictEqual(s.players[1].nuggets, 0);
  s = fresh(); pirateSlot(s, 0); s.players[1].nuggets = 0; assert.strictEqual(G.collectLabel(s, 0, 0), '+1');
  assert.ok(G.collect(s, 0, 0).ok); assert.strictEqual(s.players[0].nuggets, 1); assert.strictEqual(s.players[1].nuggets, 0);
});
t('pirate : série brisée (Poussin classique) = Poule classique, pas de vol', () => {
  pirateRules(); const s = fresh(); put(s, 0, 0, ['oeuf_kraken', 'poussin', 'poule_megalodon']); s.players[0].factory = G.makeCard('usine'); s.players[1].nuggets = 5;
  assert.ok(G.collect(s, 0, 0).ok); assert.strictEqual(s.players[0].nuggets, 1); assert.strictEqual(s.players[1].nuggets, 5);
});
t('pirate : la victoire se déclenche si le vol atteint le seuil', () => {
  pirateRules(); const s = fresh(); pirateSlot(s, 0); s.players[0].nuggets = 18; s.players[1].nuggets = 5;
  assert.ok(G.collect(s, 0, 0).ok); assert.strictEqual(s.winner, 0);
});
t('coffre au trésor : pile = +3, face = -3, jamais sous 0', () => {
  pirateRules(); let s = fresh(); s.rng = () => 0.1; let u = give(s, 0, 'coffre'); s.players[0].nuggets = 4;
  assert.ok(G.play(s, 0, u, 0).ok); assert.strictEqual(s.players[0].nuggets, 7); assert.ok(s.objectUsed && !s.actionUsed, 'objet : ne consomme pas l\'action');
  s = fresh(); s.rng = () => 0.9; u = give(s, 0, 'coffre'); s.players[0].nuggets = 5; assert.ok(G.play(s, 0, u, 0).ok); assert.strictEqual(s.players[0].nuggets, 2);
  s = fresh(); s.rng = () => 0.9; u = give(s, 0, 'coffre'); s.players[0].nuggets = 2; assert.ok(G.play(s, 0, u, 0).ok); assert.strictEqual(s.players[0].nuggets, 0);
});
t('navire : chaque cuisson rapporte 3 ou 1 nugget au hasard (Usine Rouge ±1)', () => {
  pirateRules(); let s = fresh(); put(s, 0, 0, ['oeuf', 'poussin', 'poule']); s.players[0].factory = G.makeCard('navire'); s.rng = () => 0.1;
  assert.strictEqual(G.collectLabel(s, 0, 0), '+1 ou +3'); assert.ok(G.collect(s, 0, 0).ok); assert.strictEqual(s.players[0].nuggets, 3);
  s = fresh(); put(s, 0, 0, ['oeuf', 'poussin', 'poule']); s.players[0].factory = G.makeCard('navire'); s.rng = () => 0.9; assert.ok(G.collect(s, 0, 0).ok); assert.strictEqual(s.players[0].nuggets, 1);
  s = fresh(); put(s, 0, 0, ['oeuf_or', 'poussin_or', 'poule_or']); s.players[0].factory = G.makeCard('navire'); s.rng = () => 0.1; assert.ok(G.collect(s, 0, 0).ok); assert.strictEqual(s.players[0].nuggets, 9, 'avec la série Or : (2+1) x 3');
  G.setRules(ORIG);
});

console.log('\nv3 : ' + n + ' tests au total');
