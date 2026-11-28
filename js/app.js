// Navigation de l'appli : menu, partie locale, comptes, salon en ligne, administration.
(function () {
  const G = window.PPGame, S = window.PPSupa;
  const root = document.getElementById('root');
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const state = { profile: null, current: null, rulesFrom: 'intégrées' };

  function leave() { if (state.current && state.current.destroy) state.current.destroy(); state.current = null; root.onclick = root.onsubmit = root.onchange = null; root.innerHTML = ''; }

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
    const p = state.profile, en = S.enabled;
    const top = p ? `<div class="topbar"><span class="who-pill"><i class="avatar"></i><b>${esc(p.username)}</b>${p.role === 'admin' ? ' <span class="tag blue">admin</span>' : ''}</span><span class="coin-pill"><i class="coin"></i>${p.nuggets || 0}</span></div>` : '';
    const tiles = !en ? '' : p
      ? `<div class="tiles"><button class="tile" data-go="collection"><svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="9" width="20" height="27" rx="3" fill="#ffd54a"/><rect x="14" y="4" width="20" height="27" rx="3" fill="#fff"/></svg>Collection${p.free_boosters ? `<span class="badge">${p.free_boosters} offert${p.free_boosters > 1 ? 's' : ''}</span>` : ''}</button>
        <button class="tile" data-go="local"><svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><circle cx="13" cy="14" r="5"/><circle cx="28" cy="14" r="5"/><path d="M4 33c1-8 17-8 18 0M20 33c1-8 15-8 16 0"/></svg>Entraînement</button></div>`
      : `<button class="tile wide" data-go="auth">Se connecter / Créer un compte</button><button class="link" data-go="local">Entraînement (2 joueurs, 1 écran)</button>`;
    root.innerHTML = `<div class="page home">${top}
      <div class="hero"><img class="logo" src="assets/cards/dos.png" alt=""><h1>Poule Party</h1><span class="tagline">Le jeu de cartes de la ferme</span></div>
      ${msg ? `<p class="err">${esc(msg)}</p>` : ''}
      ${en ? '<button class="cta" data-go="online"><svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><path d="M7 3l16 10L7 23z" fill="currentColor"/></svg>Jouer en ligne</button>' : `<p class="note panel">Mode hors ligne : les comptes et le jeu en ligne s'activent en renseignant <code>js/config.js</code> (voir le guide d'installation).</p><button class="cta" data-go="local">Entraînement</button>`}
      ${tiles}
      <div class="spacer"></div>
      <div class="foot">${p && p.role === 'admin' ? '<button class="link" data-go="admin">Administration</button>' : '<span></span>'}${p ? '<button class="link" data-go="logout">Se déconnecter</button>' : ''}</div>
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
