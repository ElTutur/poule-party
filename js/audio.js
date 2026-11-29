// Lecteur de sons : musique de fond (folk de ferme) et effets, tous synthétisés par audio-synth.js au premier lancement.
// Réglages mémorisés dans l'appareil (localStorage). Sans AudioContext (vieux navigateur, tests) : tout devient silencieux sans erreur.
(function () {
  const Syn = window.PPAudioSynth; const KEY = 'pp-audio';
  const Ctx = window.AudioContext || window.webkitAudioContext;
  let prefs = { music: true, sfx: true, vol: 0.6 };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* valeurs par défaut */ }
  let ctx = null, musicGain = null, sfxGain = null, wanted = null, playing = null, unlocked = false;
  const buffers = {}, building = {}, sfxBuf = {};
  const listeners = [];
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) { /* rien */ } listeners.forEach((f) => f(prefs)); };

  function ensure() {
    if (ctx || !Ctx || !Syn) return !!ctx;
    try { ctx = new Ctx(); musicGain = ctx.createGain(); sfxGain = ctx.createGain(); musicGain.connect(ctx.destination); sfxGain.connect(ctx.destination); applyVol(); return true; } catch (e) { ctx = null; return false; }
  }
  function applyVol() { if (!ctx) return; musicGain.gain.value = prefs.music ? prefs.vol * 0.55 : 0; sfxGain.gain.value = prefs.sfx ? Math.min(1, prefs.vol * 1.2) : 0; }
  const toBuffer = (data) => { const b = ctx.createBuffer(1, data.length, Syn.SR); b.getChannelData(0).set(data); return b; };

  // Calcul de la musique par petites tranches (une mesure à la fois) pour ne jamais figer l'écran.
  function build(name) {
    if (buffers[name]) return Promise.resolve(buffers[name]);
    if (building[name]) return building[name];
    building[name] = new Promise((resolve) => {
      const t = Syn.createTheme(name); let i = 0;
      const next = () => { const t0 = Date.now(); while (i < t.steps && Date.now() - t0 < 12) t.step(i++); if (i < t.steps) setTimeout(next, 0); else { buffers[name] = toBuffer(t.data); resolve(buffers[name]); } };
      next();
    });
    return building[name];
  }
  async function refreshMusic() {
    if (!ctx || !unlocked) return;
    const want = prefs.music ? wanted : null;
    if (playing && playing.name === want) return;
    if (playing) { const p = playing; playing = null; try { p.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6); setTimeout(() => { try { p.src.stop(); } catch (e) { /* déjà arrêté */ } }, 700); } catch (e) { /* rien */ } }
    if (!want) return;
    const buf = await build(want); if (wanted !== want || !prefs.music || playing) return;
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; const g = ctx.createGain(); g.gain.value = 0; src.connect(g); g.connect(musicGain);
    src.start(); g.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.2); playing = { name: want, src, gain: g };
  }
  // Les navigateurs interdisent le son avant un geste de l'utilisateur : on débloque au premier toucher.
  function unlock() {
    if (!ensure()) return;
    const go = () => { unlocked = true; refreshMusic(); };
    if (ctx.state === 'suspended') ctx.resume().then(go).catch(() => {}); else go();
  }
  ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, () => { if (!unlocked) unlock(); else if (ctx && ctx.state === 'suspended') ctx.resume(); }, { passive: true }));
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else if (unlocked) ctx.resume(); });

  const api = {
    prefs: () => ({ ...prefs }),
    onChange: (f) => { listeners.push(f); },
    theme(name) { wanted = name || null; refreshMusic(); },                     // 'menu', 'game' ou null (silence)
    set(p) { Object.assign(prefs, p); prefs.vol = Math.max(0, Math.min(1, +prefs.vol || 0)); save(); applyVol(); refreshMusic(); },
    toggleMusic() { api.set({ music: !prefs.music }); if (prefs.music) unlock(); return prefs.music; },
    sfx(name) {
      if (!prefs.sfx || !ctx || !unlocked || !Syn.SFX_NAMES.includes(name)) return;
      try { const buf = sfxBuf[name] || (sfxBuf[name] = toBuffer(Syn.renderSfx(name))); const s = ctx.createBufferSource(); s.buffer = buf; s.connect(sfxGain); s.start(); } catch (e) { /* le son ne doit jamais gêner */ }
    },
    // Petit bouton 🔊 / 🔇 flottant, présent sur tous les écrans.
    mountButton() {
      if (document.getElementById('sound-btn') || !Ctx) return;
      const b = document.createElement('button'); b.id = 'sound-btn'; b.className = 'sound-btn ghost';
      const paint = () => { const on = prefs.music; b.textContent = on ? '🔊' : '🔇'; b.setAttribute('aria-label', on ? 'Couper la musique' : 'Activer la musique'); b.setAttribute('aria-pressed', String(on)); };
      b.onclick = () => { api.toggleMusic(); paint(); }; api.onChange(paint); paint(); document.body.appendChild(b);
    },
  };
  window.PPAudio = api;
})();
