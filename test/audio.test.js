const assert = require('assert'); const A = require('../js/audio-synth.js'); let n = 0;
const t = (name, f) => { f(); n++; console.log('ok  ', name); };
const stats = (d) => { let p = 0, s = 0; for (const v of d) { const a = Math.abs(v); if (a > p) p = a; s += v * v; } return { peak: p, rms: Math.sqrt(s / d.length), bad: d.some((v) => !Number.isFinite(v)) }; };
t('chaque thème musical : non silencieux, sans saturation, sans valeur invalide, boucle sans claquement', () => {
  for (const name of A.THEME_NAMES) {
    const d = A.renderTheme(name); const s = stats(d);
    assert.ok(!s.bad && s.peak <= 1 && s.peak > 0.3 && s.rms > 0.02, name + JSON.stringify(s));
    assert.ok(d.length / A.SR > 30 && d.length / A.SR < 120, 'durée ' + d.length / A.SR);
    assert.ok(Math.abs(d[0] - d[d.length - 1]) < 0.25, 'raccord de boucle');
  }
});
t('thème calculable par étapes, même résultat', () => { const a = A.createTheme('game'); for (let i = 0; i < a.steps; i++) a.step(i); const b = A.renderTheme('game'); assert.ok(a.data.every((v, i) => v === b[i])); });
t('chaque effet : audible, sans saturation, court', () => { for (const name of A.SFX_NAMES) { const d = A.renderSfx(name); const s = stats(d); assert.ok(!s.bad && s.peak > 0.05 && s.peak <= 0.91 && d.length / A.SR < 3, name + JSON.stringify(s)); } });
t('la note jouée est à la bonne hauteur (La 440 Hz)', () => {
  const b = new Float32Array(A.SR); A.pluck(b, 0, 69, 0.9, 0.5, { rand: A.mulberry(1), decay: 0.999, soft: 0.2 });
  let best = 0, bl = 0; for (let l = 20; l < 120; l++) { let s = 0; for (let i = 3000; i < 9000; i++) s += b[i] * b[i + l]; if (s > best) { best = s; bl = l; } }
  const f = A.SR / bl; assert.ok(Math.abs(f - 440) < 12, 'f=' + f);
});
console.log(`\n${n} tests audio réussis`);
