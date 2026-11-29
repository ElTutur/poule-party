// Navigation de l'appli : menu, entraînement, comptes, salon en ligne, collection, boutique, amis, profil, classement, administration.
(function () {
  const G = window.PPGame, S = window.PPSupa;
  const root = document.getElementById('root');
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const isAdm = (p) => !!p && (p.role === 'admin' || p.role === 'owner');
  const aud = (n) => { try { window.PPAudio && window.PPAudio.theme(n); } catch (e) { /* le son ne doit jamais gêner */ } };
  // Lien reçu d'un ami (?ami=PP-XXXX-XXXX) : on garde le code, on nettoie l'adresse.
  const pending = { friend: null };
  try { const u = new URL(location.href); const c = u.searchParams.get('ami'); if (c && /^[A-Za-z0-9 -]{6,16}$/.test(c)) { pending.friend = c; u.searchParams.delete('ami'); history.replaceState(null, '', u.pathname + (u.search || '') + u.hash); } } catch (e) { /* adresse inhabituelle */ }
  const recoveryLink = () => /type=recovery/.test(location.hash) || /type=recovery/.test(location.search);
  const state = { profile: null, current: null, rulesFrom: 'intégrées', inbox: { requests: 0, invites: [], prefs: null }, inGame: false, poll: null };

  function leave() { aud(null); if (state.current && state.current.destroy) state.current.destroy(); state.current = null; state.inGame = false; state.homeShown = false; root.onclick = root.onsubmit = root.onchange = root.oninput = null; root.innerHTML = ''; }
  function mountScreen(mod, opts) { leave(); state.current = mod(root, opts); }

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
  // Demandes d'amis, invitations reçues, préférences (tutoriel vu ?). Interrogé toutes les quelques secondes.
  async function refreshInbox() {
    if (!state.profile) { state.inbox = { requests: 0, invites: [], prefs: null }; return; }
    try { const r = await S.callMatch({ op: 'inbox' }); if (r && r.ok) state.inbox = { requests: r.requests | 0, boosters: r.boosters | 0, invites: Array.isArray(r.invites) ? r.invites : [], prefs: r.prefs || null, live: r.live || null }; } catch (e) { /* hors ligne */ }
    renderBanner();
  }
  // Temps réel : une nouvelle demande d'ami ou invitation met l'accueil à jour tout de suite ; le sondage lent ne sert que de filet de sécurité.
  function startRealtime() {
    if (state.chan || !state.profile || !S.client.channel) return;
    try {
      const ping = () => { if (!state.inGame) refreshInbox().then(() => { if (state.homeShown) home(); }); };
      state.chan = S.client.channel('inbox-' + state.profile.id).on('postgres_changes', { event: '*', schema: 'public', table: 'invites' }, ping).on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, ping).subscribe();
    } catch (e) { /* on garde le sondage */ }
  }
  function stopRealtime() { if (state.chan) { try { S.client.removeChannel(state.chan); } catch (e) { /* rien */ } state.chan = null; } }
  function startPolling() {
    startRealtime();
    clearInterval(state.poll);
    state.poll = setInterval(async () => {
      if (!state.profile || document.visibilityState !== 'visible' || state.inGame) return;
      const before = state.inbox.requests + state.inbox.invites.length; await refreshInbox();
      if (state.homeShown && before !== state.inbox.requests + state.inbox.invites.length) home();
    }, 60000);
  }
  function renderBanner() {
    let el = document.getElementById('invite-banner');
    const inv = !state.inGame && state.inbox.invites[0];
    if (!inv) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'invite-banner'; el.className = 'banner'; document.body.appendChild(el); }
    el.innerHTML = `<span>🎮 <b>${esc(inv.from_name)}</b> t'invite à jouer !</span><button data-inv="yes">Accepter</button><button class="ghost" data-inv="no">Refuser</button>`;
    el.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return; const accept = b.dataset.inv === 'yes'; el.remove();
      const r = await S.callMatch({ op: 'invite_respond', invite_id: inv.id, accept });
      state.inbox.invites = state.inbox.invites.filter((i) => i.id !== inv.id);
      if (accept && r.ok) return r.view ? online(r.match_id, r.view) : lobby({ match_id: r.match_id, code: r.code });   // partie à plusieurs : on attend les autres
      if (accept) { home(r.error || 'Invitation impossible.'); return; }
      renderBanner();
    };
  }

  function home(msg) {
    leave(); state.homeShown = true; aud('menu');
    const p = state.profile, en = S.enabled, ib = state.inbox;
    const social = (ib.requests || 0) + (ib.invites ? ib.invites.length : 0);
    const top = p ? `<div class="topbar"><button class="who-pill" data-go="profile"><i class="avatar"></i><b>${esc(p.username)}</b>${p.role === 'owner' ? ' <span class="tag blue">propriétaire</span>' : p.role === 'admin' ? ' <span class="tag blue">admin</span>' : ''}</button><span class="coin-pill" title="Nuggets"><i class="coin"></i>${p.nuggets || 0}</span><span class="coin-pill" title="Plumes d'or">🪶 ${p.plumes || 0}</span></div>` : '';
    const ico = (path, fill) => `<svg width="38" height="38" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
    const tile = (go, icon, label, badge) => `<button class="tile" data-go="${go}">${icon}${label}${badge ? `<span class="badge">${badge}</span>` : ''}</button>`;
    const tiles = !en ? '' : p
      ? `<div class="tiles">${tile('collection', ico('<rect x="5" y="9" width="20" height="27" rx="3" fill="#ffd54a"/><rect x="14" y="4" width="20" height="27" rx="3" fill="#fff"/>'), 'Collection', ib.boosters ? `${ib.boosters} booster${ib.boosters > 1 ? 's' : ''}` : '')}
        ${tile('shop', ico('<path d="M6 14h28l-2 20H8z" fill="#ffd54a"/><path d="M13 14a7 7 0 0114 0"/>'), 'Boutique')}
        ${tile('friends', ico('<circle cx="14" cy="14" r="5"/><circle cx="28" cy="16" r="4"/><path d="M4 33c1-8 17-8 18 0M22 33c1-6 13-6 14 0"/>'), 'Amis', social ? String(social) : '')}
        ${tile('ranking', ico('<path d="M10 34V20h6v14M17 34V8h6v26M24 34V16h6v18" fill="#ffd54a"/>'), 'Classement')}</div>
        <button class="link" data-go="local">Entraînement (2 joueurs, 1 écran)</button>`
      : `<button class="link" data-go="local">Entraînement (2 joueurs, 1 écran)</button>`;
    root.innerHTML = `<div class="page home">${top}
      <div class="hero"><img class="logo" src="assets/cards/dos.png" alt=""><h1>Poule Party</h1><span class="tagline">Le jeu de cartes de la ferme</span></div>
      ${msg ? `<p class="err">${esc(msg)}</p>` : ''}
      ${en ? `<button class="cta" data-go="${p ? 'online' : 'auth'}"><svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><path d="M7 3l16 10L7 23z" fill="currentColor"/></svg>${p ? 'Jouer en ligne' : 'Se connecter / Créer un compte'}</button>` : `<p class="note panel">Mode hors ligne : les comptes et le jeu en ligne s'activent en renseignant <code>js/config.js</code> (voir le guide d'installation).</p><button class="cta" data-go="local">Entraînement</button>`}
      ${tiles}
      <div class="spacer"></div>
      <div class="foot">${isAdm(p) ? '<button class="link" data-go="admin">Administration</button>' : '<span></span>'}${p ? '<button class="link" data-go="tuto">Tutoriel</button><button class="link" data-go="logout">Se déconnecter</button>' : ''}</div>
      ${isAdm(p) ? `<p class="note" style="text-align:center">Règles : ${state.rulesFrom}</p>` : ''}</div>`;
    root.onclick = async (e) => {
      const b = e.target.closest('[data-go]'); if (!b) return;
      const go = b.dataset.go; state.homeShown = false;
      const needAuth = (next) => { if (!state.profile) { auth(next); return true; } return false; };
      if (go === 'local') local();
      else if (go === 'auth') auth();
      else if (go === 'online') { if (!needAuth('online')) lobby(); }
      else if (go === 'collection') { if (!needAuth('collection')) collection(); }
      else if (go === 'shop') shop();
      else if (go === 'friends') friends();
      else if (go === 'ranking') ranking();
      else if (go === 'profile') profile(state.profile.id);
      else if (go === 'tuto') tutorial(true);
      else if (go === 'admin') admin();
      else if (go === 'logout') { await S.client.auth.signOut(); stopRealtime(); state.profile = null; state.inbox = { requests: 0, invites: [], prefs: null }; renderBanner(); home(); }
    };
  }

  function local(fresh) {
    aud('game');
    const saved = fresh ? null : window.PPLocalSession.saved();
    if (saved) {
      leave(); root.innerHTML = `<div class="page"><button class="ghost" data-a="back" style="align-self:flex-start">‹ Menu</button><h1>Entraînement</h1><div class="panel"><h2>Une partie est en cours</h2><p class="note">Tu peux la reprendre là où tu l'avais laissée.</p><button class="big" data-a="resume">Reprendre la partie</button><button data-a="new">Nouvelle partie</button></div></div>`;
      root.onclick = (e) => { const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a; if (a === 'back') home(); else if (a === 'new') { try { localStorage.removeItem('pp-local-game'); } catch (x) { /* rien */ } local(true); } else if (a === 'resume') { leave(); state.inGame = true; renderBanner(); aud('game'); state.current = window.PPBoard.mount(root, window.PPLocalSession(saved), { onBack: () => home() }); } };
      return;
    }
    leave(); state.inGame = true; renderBanner(); aud('game'); state.current = window.PPBoard.mount(root, window.PPLocalSession(), { onBack: () => home() });
  }
  function auth(next) {
    leave(); window.PPAuth.mount(root, { onBack: () => home(), onDone: async () => { await refreshProfile(); await refreshRules(); if (!state.profile) return home('Connexion impossible.'); await refreshInbox(); startPolling(); if (state.inbox.prefs && !state.inbox.prefs.tutorial_done) return tutorial(false, next); goNext(next); } });
  }
  function goNext(next) { next === 'online' ? lobby() : next === 'collection' ? collection() : next === 'friends' ? friends() : home(); }
  function tutorial(replay, next) {
    mountScreen(window.PPTutorial.mount, { onDone: async () => {
      if (state.profile && !(state.inbox.prefs && state.inbox.prefs.tutorial_done)) { await S.callMatch({ op: 'set_prefs', tutorial_done: true }); if (state.inbox.prefs) state.inbox.prefs.tutorial_done = true; }
      replay ? home() : goNext(next);
    } });
  }
  function lobby(waiting) {
    mountScreen(window.PPOnline.mountLobby, { user: state.profile, waiting, onBack: () => home(), onStart: (matchId, view) => online(matchId, view), onInvite: () => friends() });
  }
  async function online(matchId, view) {
    leave(); state.inGame = true; renderBanner(); aud('game');
    const session = window.PPOnline.OnlineSession(matchId, state.profile.id, view);
    const board = window.PPBoard.mount(root, session, { onBack: async () => {
      const v = session.view();
      if (v && v.clock && v.winner === null && !(v.players[v.me] && v.players[v.me].out)) { // partie chronométrée : pas de reprise, quitter = abandonner
        if (!(await window.PPUI.confirm('Quitter cette partie chronométrée = l\'abandonner (sans nuggets ; à plusieurs, la partie continue pour les autres). Continuer ?', { ok: 'Abandonner', cancel: 'Continuer la partie', danger: true }))) return;
        await session.resign();
      }
      session.stop(); state.inGame = false; lobby();
    } });
    state.current = { destroy() { session.stop(); board.destroy(); } };
    await session.start();
  }
  function collection(tab) {
    mountScreen(window.PPCollection.mount, { me: state.profile, tab, onBack: () => home(), onChanged: () => refreshProfile(), onShop: () => shop() });
  }
  function shop() {
    mountScreen(window.PPShop.mount, { me: state.profile, onBack: () => home(), onChanged: () => refreshProfile(), onBoosters: () => collection('boosters') });
  }
  function friends() {
    const prefill = pending.friend; pending.friend = null;
    mountScreen(window.PPSocial.mountFriends, { me: state.profile, prefill, onBack: () => { refreshInbox(); home(); }, onChanged: () => refreshInbox(),
      onProfile: (id) => profile(id, friends), onInvited: (r) => lobby({ match_id: r.match_id, code: r.code }) });
  }
  function profile(id, back) {
    mountScreen(window.PPSocial.mountProfile, { me: state.profile, userId: id, onBack: () => (back ? back() : home()), onSettings: () => settings(id), onChanged: () => refreshInbox() });
  }
  function settings(backId) {
    mountScreen(window.PPSettings.mount, { me: state.profile, onBack: () => profile(backId || state.profile.id), onTutorial: () => tutorial(true),
      onRenamed: () => refreshProfile(), onDeleted: () => { stopRealtime(); clearInterval(state.poll); state.profile = null; state.inbox = { requests: 0, invites: [], prefs: null }; renderBanner(); home('Ton compte a été supprimé.'); } });
  }
  // Arrivée par le lien « mot de passe oublié » : on propose de choisir un nouveau mot de passe.
  function recovery() {
    state.recovering = true;
    mountScreen(window.PPAuth.mountRecovery, { onBack: async () => { state.recovering = false; await S.client.auth.signOut(); state.profile = null; home(); },
      onDone: async () => { state.recovering = false; try { history.replaceState(null, '', location.pathname); } catch (e) { /* rien */ } await refreshProfile(); await refreshInbox(); startPolling(); home('Mot de passe changé.'); } });
  }
  function ranking() {
    mountScreen(window.PPSocial.mountLeaderboard, { me: state.profile, onBack: () => home(), onProfile: (id) => profile(id, ranking) });
  }
  function admin() {
    leave(); window.PPAdmin.mount(root, { me: state.profile, onBack: () => home(), onRulesChanged: () => refreshRules() });
  }

  async function boot() {
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
    root.innerHTML = '<div class="page"><h1>Poule Party</h1><p class="note" style="text-align:center">Chargement…</p></div>';
    if (window.PPAudio) window.PPAudio.mountButton();
    if (S.enabled) S.client.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') state.profile = null; else if (ev === 'PASSWORD_RECOVERY') { state.recoveryEvent = true; if (state.booted) recovery(); } });
    await refreshProfile(); await refreshRules();
    if (S.enabled && state.profile && (state.recoveryEvent || recoveryLink())) { state.booted = true; return recovery(); }
    await refreshInbox(); startPolling(); state.booted = true;
    if (pending.friend && S.enabled) { if (!state.profile) return auth('friends'); return friends(); }
    if (state.profile && state.inbox.live) { // une partie chronométrée est en cours (page rechargée) : on y retourne tout de suite
      const { data } = await S.client.from('match_views').select('view').eq('match_id', state.inbox.live).eq('user_id', state.profile.id).maybeSingle();
      if (data && data.view) return online(state.inbox.live, data.view);
    }
    if (state.profile && state.inbox.prefs && !state.inbox.prefs.tutorial_done) return tutorial(false);
    home();
  }
  window.PPApp = { boot, home };
  boot();
})();
