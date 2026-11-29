// Synthèse sonore de Poule Party : musique « folk de ferme » et effets, entièrement générés par code (aucun fichier audio, aucun droit à payer).
// Cordes pincées (algorithme de Karplus-Strong), basse, pas de danse, grelot : on calcule des échantillons mono à 22 050 Hz.
// Sans écran ni navigateur : utilisable (et testé) avec node. Pour changer d'ambiance, modifier THEMES ci-dessous, ou voir audio.js (fichiers audio).
(function (root) {
  const SR = 22050;
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // Corde pincée. buf : tampon mono (on y ajoute le son, en bouclant au bout : la fin d'une note recouvre le début de la boucle).
  // o : { rand, decay (0.99 sec … 0.9995 long), soft (0 brillant … 0.8 sourd) }
  function pluck(buf, start, midi, dur, amp, o) {
    o = o || {}; const L = buf.length; const rand = o.rand || Math.random;
    const nf = SR / mtof(midi) - 0.5;                       // 0,5 échantillon de retard vient du filtre moyenneur
    let N = Math.floor(nf), d = nf - N; if (d < 0.1) { N -= 1; d += 1; }
    const C = (1 - d) / (1 + d);                            // filtre passe-tout : accorde la note au centième près
    const line = new Float32Array(N); for (let i = 0; i < N; i++) line[i] = rand() * 2 - 1;
    const soft = o.soft == null ? 0.3 : o.soft; for (let i = 1; i < N; i++) line[i] = line[i] * (1 - soft) + line[i - 1] * soft;
    const decay = o.decay == null ? 0.997 : o.decay; const n = Math.round(dur * SR); const rel = Math.max(1, Math.min(n, Math.round(0.04 * SR)));
    let idx = 0, pos = ((start % L) + L) % L, x1 = 0, y1 = 0;
    for (let k = 0; k < n; k++) {
      const a = line[idx]; const b = line[idx + 1 === N ? 0 : idx + 1];
      const s = (a + b) * 0.5 * decay; const y = C * s + x1 - C * y1; x1 = s; y1 = y; line[idx] = y;
      let g = amp; if (k > n - rel) g *= (n - k) / rel;
      buf[pos] += a * g; if (++pos === L) pos = 0; if (++idx === N) idx = 0;
    }
  }
  // sinusoïde qui s'éteint (grelot, cloche) ; f2 : fréquence de fin (glissando)
  function tone(buf, start, f, dur, amp, o) {
    o = o || {}; const L = buf.length; const n = Math.round(dur * SR); const f2 = o.f2 || f; let ph = 0; const tau = o.tau || dur / 4; let pos = start % L;
    for (let k = 0; k < n; k++) {
      const t = k / SR; const fr = f + (f2 - f) * (k / n); ph += (2 * Math.PI * fr) / SR;
      const atk = Math.min(1, k / (0.004 * SR)); const rel = k > n - 200 ? (n - k) / 200 : 1;
      buf[pos] += (Math.sin(ph) + (o.h || 0) * Math.sin(ph * 2)) * amp * Math.exp(-t / tau) * atk * rel;
      if (++pos === L) pos = 0;
    }
  }
  // souffle filtré (grelot, friture, glissement) : hp = 0 doux … 1 très aigu
  function noise(buf, start, dur, amp, o) {
    o = o || {}; const L = buf.length; const n = Math.round(dur * SR); const rand = o.rand || Math.random; const hp = o.hp == null ? 0.5 : o.hp; const tau = o.tau || dur / 3; let prev = 0, pos = start % L;
    for (let k = 0; k < n; k++) {
      const w = rand() * 2 - 1; const hpv = w - prev * hp; prev = w;
      const atk = Math.min(1, k / (o.atk ? o.atk * SR : 8)); buf[pos] += hpv * amp * Math.exp(-(k / SR) / tau) * atk;
      if (++pos === L) pos = 0;
    }
  }
  const thump = (buf, start, amp) => tone(buf, start, 120, 0.16, amp, { f2: 50, tau: 0.05 });   // pied qui frappe le plancher

  // ---------- accords ----------
  const CH = {
    G: { bass: [43, 50], strum: [55, 59, 62, 67], up: [62, 67, 71] },
    C: { bass: [48, 43], strum: [52, 55, 60, 64], up: [60, 64, 67] },
    D: { bass: [50, 45], strum: [57, 62, 66, 69], up: [62, 66, 69] },
    A: { bass: [45, 40], strum: [52, 57, 61, 64], up: [57, 61, 64] },
    Bm: { bass: [47, 42], strum: [54, 59, 62, 66], up: [59, 62, 66] },
    Dg: { bass: [38, 45], arp: [50, 54, 57, 62] }, Ag: { bass: [33, 40], arp: [45, 52, 57, 61] }, Bmg: { bass: [35, 42], arp: [47, 54, 59, 62] }, Gg: { bass: [31, 38], arp: [43, 50, 55, 59] },
  };
  // mélodies : [temps, note MIDI, durée en temps]
  const MEL_MENU = [
    [[0, 71, 1], [1, 74, 1], [2, 71, 0.5], [2.5, 69, 0.5], [3, 67, 1]],
    [[0, 69, 1], [1, 72, 1], [2, 76, 1], [3, 72, 1]],
    [[0, 71, 1], [1, 74, 1], [2, 79, 1.5], [3.5, 74, 0.5]],
    [[0, 74, 2], [2, 69, 1], [3, 66, 1]],
    [[0, 71, 0.5], [0.5, 74, 0.5], [1, 76, 1], [2, 74, 1], [3, 71, 1]],
    [[0, 72, 1], [1, 76, 1], [2, 79, 1], [3, 76, 1]],
    [[0, 74, 1], [1, 72, 0.5], [1.5, 71, 0.5], [2, 71, 1], [3, 69, 1]],
    [[0, 67, 3]],
  ];
  const MEL_GAME = [
    [[0, 78, 2], [2, 76, 1], [3, 74, 1]], [[0, 76, 2], [2, 73, 2]], [[0, 78, 2], [2, 74, 2]], [[0, 71, 2], [2, 74, 2]],
    [[0, 78, 1], [1, 81, 1], [2, 78, 2]], [[0, 76, 2], [2, 73, 1], [3, 76, 1]], [[0, 74, 2], [2, 71, 2]], [[0, 73, 3]],
  ];

  const THEMES = {
    // accueil : entraînant, rythme de banjo (basse, accord, basse, accord) + pied + grelot
    menu: { bpm: 104, bars: 16, seed: 7, echo: 0.2, peak: 0.8, prog: ['G', 'C', 'G', 'D', 'G', 'C', 'D', 'G'],
      bar(i, c) {
        const ch = CH[this.prog[i % 8]]; const R = (b) => c.at(i, b);
        pluck(c.data, R(0), ch.bass[0], 1.2, 0.34, { rand: c.rand, decay: 0.9985, soft: 0.6 }); thump(c.data, R(0), 0.2);
        pluck(c.data, R(2), ch.bass[1], 1.0, 0.3, { rand: c.rand, decay: 0.9985, soft: 0.6 }); thump(c.data, R(2), 0.13);
        [1, 3].forEach((b) => ch.strum.forEach((m, k) => pluck(c.data, R(b) + k * 200, m, 0.9, 0.13, { rand: c.rand, decay: 0.993, soft: 0.15 })));
        [1.5, 3.5].forEach((b) => ch.up.forEach((m, k) => pluck(c.data, R(b) + k * 140, m, 0.5, 0.075, { rand: c.rand, decay: 0.992, soft: 0.2 })));
        for (let h = 0; h < 8; h++) noise(c.data, R(h * 0.5), 0.07, h % 2 ? 0.05 : 0.028, { rand: c.rand, hp: 0.9, tau: 0.02 });
        (MEL_MENU[i % 8]).forEach(([b, m, len]) => pluck(c.data, R(b), i >= 8 && i < 12 ? m - 12 : m, Math.min(2, len * c.spb * 1.8), 0.27, { rand: c.rand, decay: 0.9987, soft: 0.1 }));
      } },
    // partie : calme, arpèges de guitare, mélodie rare, sans percussions : on se concentre
    game: { bpm: 84, bars: 16, seed: 21, echo: 0.28, peak: 0.7, prog: ['Dg', 'Ag', 'Bmg', 'Gg', 'Dg', 'Ag', 'Gg', 'Ag'],
      bar(i, c) {
        const ch = CH[this.prog[i % 8]]; const R = (b) => c.at(i, b); const a = ch.arp;
        const order = [-1, 1, 2, 3, 0, 3, 2, 1];   // -1 : basse
        order.forEach((o, k) => { if (o < 0) pluck(c.data, R(k * 0.5), ch.bass[0], 1.6, 0.3, { rand: c.rand, decay: 0.9988, soft: 0.6 }); else pluck(c.data, R(k * 0.5), o === 0 ? ch.bass[1] + 12 : a[o], 1.1, o === 0 ? 0.12 : 0.15, { rand: c.rand, decay: 0.995, soft: 0.25 }); });
        (MEL_GAME[i % 8]).forEach(([b, m, len]) => pluck(c.data, R(b), i >= 8 && i < 12 ? m - 12 : m, Math.min(2.6, len * c.spb * 1.8), 0.2, { rand: c.rand, decay: 0.9989, soft: 0.2 }));
        if (i % 2 === 0) for (let h = 1; h < 8; h += 2) noise(c.data, R(h * 0.5), 0.06, 0.018, { rand: c.rand, hp: 0.9, tau: 0.02 });
      } },
  };
  function finish(data, T) {
    const L = data.length, d1 = Math.round(0.19 * SR), m = T.echo; const copy = Float32Array.from(data);
    for (let n = 0; n < L; n++) data[n] += m * copy[(n - d1 + L) % L] + m * m * copy[(n - 2 * d1 + 2 * L) % L];
    let peak = 0; for (let n = 0; n < L; n++) { const v = Math.abs(data[n]); if (v > peak) peak = v; }
    const g = peak > 0 ? T.peak / peak : 1; for (let n = 0; n < L; n++) data[n] *= g;
  }
  // Une musique se calcule par petites étapes (une par mesure + une finale) pour ne pas figer l'écran.
  function createTheme(name) {
    const T = THEMES[name]; if (!T) throw new Error('thème inconnu : ' + name);
    const spb = 60 / T.bpm; const L = Math.round(T.bars * 4 * spb * SR); const data = new Float32Array(L); const rand = mulberry(T.seed);
    const c = { data, spb, rand, at: (bar, beat) => Math.round((bar * 4 + beat) * spb * SR) };
    return { name, sr: SR, data, bpm: T.bpm, steps: T.bars + 1, step(i) { if (i < T.bars) T.bar(i, c); else finish(data, T); } };
  }
  function renderTheme(name) { const t = createTheme(name); for (let i = 0; i < t.steps; i++) t.step(i); return t.data; }

  // ---------- effets sonores et jingles ----------
  const SFX = {
    play: (b, r) => { tone(b, 0, 210, 0.11, 0.55, { f2: 110, tau: 0.035 }); noise(b, 0, 0.012, 0.35, { rand: r, hp: 0.3, tau: 0.004 }); },        // carte posée : « toc »
    oppPlay: (b, r) => { tone(b, 0, 260, 0.09, 0.28, { f2: 150, tau: 0.03 }); noise(b, 0, 0.01, 0.15, { rand: r, hp: 0.3, tau: 0.004 }); },
    discard: (b, r) => { noise(b, 0, 0.17, 0.22, { rand: r, hp: 0.75, tau: 0.06, atk: 0.04 }); },
    cook: (b, r) => { noise(b, 0, 0.32, 0.2, { rand: r, hp: 0.95, tau: 0.14, atk: 0.03 }); tone(b, Math.round(0.12 * SR), 1318, 0.3, 0.2, { tau: 0.09 }); },
    coin: (b) => { tone(b, 0, 988, 0.16, 0.3, { tau: 0.06, h: 0.3 }); tone(b, Math.round(0.07 * SR), 1319, 0.28, 0.3, { tau: 0.1, h: 0.3 }); },
    buy: (b) => { tone(b, 0, 1175, 0.14, 0.26, { tau: 0.05, h: 0.3 }); tone(b, Math.round(0.07 * SR), 1568, 0.16, 0.26, { tau: 0.06, h: 0.3 }); tone(b, Math.round(0.15 * SR), 2093, 0.3, 0.24, { tau: 0.12, h: 0.2 }); },
    turn: (b, r) => { pluck(b, 0, 79, 0.5, 0.32, { rand: r, decay: 0.994, soft: 0.2 }); pluck(b, Math.round(0.13 * SR), 83, 0.6, 0.32, { rand: r, decay: 0.994, soft: 0.2 }); },
    error: (b) => { tone(b, 0, 130, 0.16, 0.26, { f2: 95, tau: 0.08, h: 0.8 }); },
    click: (b) => { tone(b, 0, 760, 0.04, 0.16, { tau: 0.012 }); },
    booster: (b, r) => { [67, 71, 74, 79, 83].forEach((m, k) => pluck(b, Math.round(k * 0.075 * SR), m, 0.9, 0.3, { rand: r, decay: 0.995, soft: 0.15 })); tone(b, Math.round(0.4 * SR), 2637, 0.5, 0.13, { tau: 0.2 }); },
    win: (b, r) => { [[0, 67], [0.14, 71], [0.28, 74], [0.42, 79]].forEach(([t, m]) => pluck(b, Math.round(t * SR), m, 1.2, 0.3, { rand: r, decay: 0.996, soft: 0.15 })); [55, 59, 62, 67, 71].forEach((m, k) => pluck(b, Math.round((0.62 + k * 0.012) * SR), m, 1.8, 0.2, { rand: r, decay: 0.997, soft: 0.2 })); },
    lose: (b, r) => { [[0, 64], [0.3, 60], [0.62, 57]].forEach(([t, m]) => pluck(b, Math.round(t * SR), m, 1.3, 0.3, { rand: r, decay: 0.996, soft: 0.45 })); },
  };
  const SFX_LENGTH = { play: 0.2, oppPlay: 0.2, discard: 0.25, cook: 0.5, coin: 0.4, buy: 0.5, turn: 0.8, error: 0.25, click: 0.08, booster: 1.1, win: 2.6, lose: 2.2 };
  function renderSfx(name) {
    if (!SFX[name]) throw new Error('effet inconnu : ' + name);
    const b = new Float32Array(Math.round(SFX_LENGTH[name] * SR)); SFX[name](b, mulberry(name.length * 977 + 5));
    let peak = 0; for (let n = 0; n < b.length; n++) { const v = Math.abs(b[n]); if (v > peak) peak = v; }
    if (peak > 0.9) for (let n = 0; n < b.length; n++) b[n] *= 0.9 / peak;
    return b;
  }
  const api = { SR, mtof, pluck, createTheme, renderTheme, renderSfx, THEME_NAMES: Object.keys(THEMES), SFX_NAMES: Object.keys(SFX), mulberry };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PPAudioSynth = api;
})(typeof window !== 'undefined' ? window : globalThis);
