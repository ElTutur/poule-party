// Navigation de l'appli : menu, partie locale, comptes, salon en ligne, administration.
(function () {
  const G = window.PPGame, S = window.PPSupa;
  const root = document.getElementById('root');
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const state = { profile: null, current: null, rulesFrom: 'intégrées' };

  function leave() { if (state.current && state.current.destroy) state.current.destroy(); state.current = null; root.onclick = root.onsubmit = null; root.innerHTML = ''; }

  // Règles du serveur (cartes suspendues, valeurs réglées par l'admin) si on est connecté à Supabase.
  async function refreshRules() {
    if (!S.enabled) return;
    try { const r = await S.loadRules(); if (r) { G.setRules(r); state.rulesFrom = 'serveur'; } } catch (e) { /* on garde les règles intégrées */ }
  }
  async function refreshProfile() {
    state.profile = null;
    if (!S.enabled) return;
    try { state.profile = await S.profile(); } catch (e) { /* hors ligne */ }
    if (state.profile && state.profile.suspended) { await S.client.auth.signOut(); state.profile = null; }
  }

  function home(msg) {
    leave();
    const p = state.profile;
    const account = !S.enabled
      ? `<p class="note panel">Mode hors ligne : les comptes et le jeu en ligne s'activent en renseignant <code>js/config.js</code> (voir le guide d'installation).</p>`
      : p ? `<div class="panel row2"><span>Connecté : <b>${esc(p.username)}</b>${p.role === 'admin' ? ' <span class="tag blue">admin</span>' : ''}<br>🪙 <b>${p.nuggets || 0}</b> nuggets${p.free_boosters ? ` · 🎁 ${p.free_boosters} booster offert` : ''}</span><button data-go="logout">Se déconnecter</button></div>` : '';
    root.innerHTML = `<div class="page home"><img class="logo" src="assets/cards/dos.png" alt=""><h1>Poule Party</h1>
      ${msg ? `<p class="err">${esc(msg)}</p>` : ''}
      <div class="menu">
        ${S.enabled ? `<button data-go="online">Jouer en ligne</button>${p ? '<button data-go="collection">Collection et boosters</button>' : '<button data-go="auth">Se connecter / Créer un compte</button>'}` : ''}
        <button data-go="local" class="ghost">Entraînement (2 joueurs, 1 écran)</button>
        ${p && p.role === 'admin' ? '<button data-go="admin">Administration</button>' : ''}
      </div>${account}
      <p class="note" style="text-align:center">Règles : ${state.rulesFrom} · prototype</p></div>`;
    root.onclick = async (e) => {
      const b = e.target.closest('[data-go]'); if (!b) return;
      const go = b.dataset.go;
      if (go === 'local') local();
      else if (go === 'auth') auth();
      else if (go === 'online') { if (!state.profile) auth('online'); else lobby(); }
      else if (go === 'collection') { if (!state.profile) auth('collection'); else collection(); }
      else if (go === 'admin') admin();
      else if (go === 'logout') { await S.client.auth.signOut(); state.profile = null; home(); }
    };
  }

  function local() { leave(); state.current = window.PPBoard.mount(root, window.PPLocalSession(), { onBack: () => home() }); }
  function auth(next) {
    leave(); window.PPAuth.mount(root, { onBack: () => home(), onDone: async () => { await refreshProfile(); await refreshRules(); if (!state.profile) return home('Connexion impossible.'); next === 'online' ? lobby() : next === 'collection' ? collection() : home(); } });
  }
  function lobby() {
    leave(); state.current = window.PPOnline.mountLobby(root, { user: state.profile, onBack: () => home(), onStart: (matchId, view) => online(matchId, view) });
  }
  async function online(matchId, view) {
    leave();
    const session = window.PPOnline.OnlineSession(matchId, state.profile.id, view);
    const board = window.PPBoard.mount(root, session, { onBack: () => { session.stop(); lobby(); } });
    state.current = { destroy() { session.stop(); board.destroy(); } };
    await session.start();
  }
  function collection() {
    leave(); state.current = window.PPCollection.mount(root, { me: state.profile, onBack: () => home(), onChanged: () => refreshProfile() });
  }
  function admin() {
    leave(); window.PPAdmin.mount(root, { me: state.profile, onBack: () => home(), onRulesChanged: () => refreshRules() });
  }

  async function boot() {
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
    root.innerHTML = '<div class="page"><h1>Poule Party</h1><p class="note" style="text-align:center">Chargement…</p></div>';
    await refreshProfile(); await refreshRules();
    if (S.enabled) S.client.auth.onAuthStateChange(async (ev) => { if (ev === 'SIGNED_OUT') { state.profile = null; } });
    home();
  }
  window.PPApp = { boot, home };
  boot();
})();
