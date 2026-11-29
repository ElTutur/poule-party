// Jours et semaines à l'heure de Paris.
const assert = require('assert'); const T = require('../supabase/functions/match/time.js');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok - ' + name); };
t('le jour change à minuit à Paris, pas à minuit UTC (hiver)', () => {
  assert.strictEqual(T.day(new Date('2026-12-01T22:59:00Z')), '2026-12-01');
  assert.strictEqual(T.day(new Date('2026-12-01T23:00:00Z')), '2026-12-02');
});
t('idem en été (UTC+2)', () => {
  assert.strictEqual(T.day(new Date('2026-07-01T21:59:00Z')), '2026-07-01');
  assert.strictEqual(T.day(new Date('2026-07-01T22:00:00Z')), '2026-07-02');
});
t('minuit suivant : bon instant UTC, hiver et été', () => {
  assert.strictEqual(T.nextMidnight(new Date('2026-12-01T10:00:00Z')), '2026-12-01T23:00:00.000Z');
  assert.strictEqual(T.nextMidnight(new Date('2026-07-01T10:00:00Z')), '2026-07-01T22:00:00.000Z');
});
t('passage à l\'heure d\'été (29 mars 2026) et d\'hiver (25 octobre 2026)', () => {
  assert.strictEqual(T.nextMidnight(new Date('2026-03-29T10:00:00Z')), '2026-03-29T22:00:00.000Z');   // le 29 mars dure 23 h
  assert.strictEqual(T.nextMidnight(new Date('2026-03-28T10:00:00Z')), '2026-03-28T23:00:00.000Z');
  assert.strictEqual(T.nextMidnight(new Date('2026-10-25T10:00:00Z')), '2026-10-25T23:00:00.000Z');   // le 25 octobre dure 25 h
  assert.strictEqual(T.nextMidnight(new Date('2026-10-24T10:00:00Z')), '2026-10-24T22:00:00.000Z');
});
t('semaine : du lundi 00:00 Paris au lundi suivant', () => {
  const w = T.week(new Date('2026-11-29T11:00:00Z')); // dimanche
  assert.strictEqual(w.key, '2026-11-23'); assert.strictEqual(w.end, '2026-11-29T23:00:00.000Z');
  const w2 = T.week(new Date('2026-11-29T23:30:00Z')); // lundi 00:30 à Paris
  assert.strictEqual(w2.key, '2026-11-30');
});
console.log(`\n${n} tests heure de Paris réussis`);
