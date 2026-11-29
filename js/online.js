// Jeu en ligne : salon (créer / rejoindre / reprendre une partie, de 2 à 8 joueurs) et session reliée au serveur.
(function () {
  const S = window.PPSupa;
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const RANDOM_SIZES = [2, 4, 8];             // parties aléatoires
  const FRIEND_SIZES = [2, 3, 4, 5, 6, 7, 8]; // parties entre amis

  // Session en ligne : même interface que la session locale, mais chaque coup passe par le serveur.
  function OnlineSession(matchId, userId, firstView) {
    let v = firstView || null, chan = null, timer = null, sig = firstView ? JSON.stringify(firstView) : '';
    const take = (nv) => { const k = JSON.stringify(nv); if (k === sig) return false; sig = k; v = nv; s.onChange && s.onChange(); return true; };   // on ne redessine que si la partie a changé
    const s = {
      local: false, onChange: null,
      names: () => (v && v.names) || (v ? v.players.map((_, i) => `Joueur ${i + 1}`) : ['Joueur 1', 'Joueur 2']),
      view: () => v,
      async send(action) {
        const r = await S.callMatch({ op: 'move', match_id: matchId, action });
        if (r.ok && r.view) take(r.view);
        return r;
      },
      // target : joueur visé (Poul'espion, Poule pirate) quand il y a le choix
      play: (uid, slot, target) => s.send({ type: 'play', uid, slot, target }),
      collect: (slot, target) => s.send({ type: 'collect', slot, target }),
      discard: (uid) => s.send({ type: 'discard', uid }),
      end: () => s.send({ type: 'end' }),
      ack: () => s.send({ type: 'ack' }),
      async resign() { return S.callMatch({ op: 'resign', match_id: matchId }); },
      async claimTimeout() { const r = await S.callMatch({ op: 'claim_timeout', match_id: matchId }); if (r.ok && r.view) take(r.view); return r; },
      async refresh() {
        const { data } = await S.client.from('match_views').select('view').eq('match_id', matchId).eq('user_id', userId).maybeSingle();
        if (data && data.view) take(data.view);
      },
      start() {
        chan = S.client.channel('mv-' + matchId).on('postgres_changes', { event: '*', schema: 'public', table: 'match_views', filter: 'match_id=eq.' + matchId },
          (p) => { if (p.new && p.new.user_id === userId) take(p.new.view); }).subscribe();
        timer = setInterval(() => s.refresh(), 5000); // filet de sécurité si le temps réel se coupe
        return s.refresh();
      },
      stop() { if (chan) S.client.removeChannel(chan); clearInterval(timer); },
    };
    return s;
  }

  function mountLobby(root, { user, onBack, onStart, onInvite, waiting }) {
    let msg = '', code = waiting ? waiting.code : null, matchId = waiting ? waiting.match_id : null, searching = false, chrono = !!(waiting && waiting.chrono);
    let rsize = 2, fsize = 2, lob = null;   // tailles choisies ; lob : état du salon (joueurs présents, places, créateur)
    let found = null;                        // file aléatoire : { players, max }
    let list = [], busy = false, timer = null, tick = 0;
    async function loadList() {
      const { data } = await S.client.from('matches').select('id, code, status, mode, clock, max_players, updated_at').in('status', ['waiting', 'playing']).order('updated_at', { ascending: false });
      // Seules les parties entre amis sans chrono se reprennent ; les parties aléatoires et chronométrées ne se reprennent pas.
      list = (data || []).filter((m) => (m.status === 'playing' && !m.clock) || (m.status === 'waiting' && m.mode !== 'random')); render();
    }
    const seg = (sizes, cur, attr) => `<div class="seg">${sizes.map((k) => `<button data-${attr}="${k}" class="${k === cur ? 'on' : ''}">${k}</button>`).join('')}</div>`;
    function waitingPanel() {
      const max = lob ? lob.max : null; const ps = lob ? lob.players : [];
      const seats = max ? `<ul class="lobby-list">${Array.from({ length: max }, (_, i) => (ps[i] ? `<li>${i === 0 ? '👑 ' : ''}${esc(ps[i])}</li>` : '<li class="empty">place libre</li>')).join('')}</ul>` : '';
      const host = lob ? lob.host : !(waiting && waiting.guest);
      return `<div class="panel"><p>${host ? 'Donne ce code à tes amis :' : 'Code de la partie :'}</p><div class="code">${esc(code)}</div>
        ${max ? `<p><b>${ps.length} / ${max}</b> joueurs</p>` : ''}${seats}
        <p class="note">${host ? 'La partie démarre dès que toutes les places sont prises.' : 'En attente des autres joueurs…'}${chrono || (lob && lob.chrono) ? ' Partie avec chrono (5 min par joueur).' : ''}</p>
        ${host && lob && ps.length >= 2 && ps.length < max ? `<button class="big" data-a="startnow">Lancer maintenant à ${ps.length}</button>` : ''}
        ${host && onInvite ? '<button data-a="invite">Inviter des amis</button>' : ''}
        <button data-a="cancel" class="ghost">${host ? 'Annuler la partie' : 'Quitter le salon'}</button></div>`;
    }
    function render() {
      root.innerHTML = `<div class="page"><button class="ghost" data-a="back" style="align-self:flex-start">‹ Menu</button><h1>Jouer en ligne</h1>
        ${searching ? `<div class="panel"><h2>${rsize === 2 ? "Recherche d'un adversaire…" : `Recherche de joueurs (partie à ${rsize})…`}</h2>${found && rsize > 2 ? `<p><b>${found.players} / ${found.max}</b> joueurs trouvés</p>` : ''}<p class="note">Chrono : 5 minutes par joueur. Garde cet écran ouvert.${rsize > 2 ? " Si la partie n'est pas pleine au bout d'une minute, elle démarre avec les joueurs présents." : ''}</p><button data-a="cancel" class="ghost">Annuler</button></div>`
        : code ? waitingPanel() : `
        <div class="panel"><h2>Partie aléatoire</h2><p class="note">Nombre de joueurs :</p>${seg(RANDOM_SIZES, rsize, 'rsize')}<p class="note">Chrono de 5 minutes par joueur ; quitter la partie = l'abandonner.</p><button class="big" data-a="quick" ${busy ? 'disabled' : ''}>${rsize === 2 ? 'Trouver un adversaire' : `Trouver ${rsize - 1} joueurs`}</button></div>
        <div class="panel"><h2>Avec des amis</h2><label class="check">Joueurs <select id="fsize">${FRIEND_SIZES.map((k) => `<option value="${k}" ${k === fsize ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
          <label class="check"><input type="checkbox" id="chrono" ${chrono ? 'checked' : ''}> Avec chrono (5 min par joueur, sans reprise possible)</label><p class="note">Sans chrono, vous pouvez quitter et reprendre la partie plus tard.</p>
          <button data-a="create" ${busy ? 'disabled' : ''}>Créer une partie (code à donner)</button>
          <div class="row2" style="margin-top:8px"><input id="codein" maxlength="5" placeholder="CODE" style="text-transform:uppercase;letter-spacing:.2rem"><button data-a="join" ${busy ? 'disabled' : ''}>Rejoindre</button></div></div>`}
        <p class="err">${esc(msg)}</p>
        ${!searching && !code && list.length ? `<div class="panel"><h2>Parties entre amis à reprendre</h2>${list.map((m) => `<div class="row2" style="margin:4px 0"><span>${esc(m.code)} · ${m.status === 'waiting' ? 'en attente' : 'en cours'}${(m.max_players || 2) > 2 ? ` · ${m.max_players} joueurs` : ''}</span><button data-resume="${m.id}" data-status="${m.status}" data-code="${esc(m.code)}">${m.status === 'waiting' ? 'Voir le salon' : 'Reprendre'}</button></div>`).join('')}</div>` : ''}
        <p class="note">Connecté : ${esc(user.username)}</p></div>`;
    }
    const started = (id, view) => { clearInterval(timer); onStart(id, view); };
    // Attend que la partie démarre. File aléatoire : on rappelle le serveur pour rester visible et compléter la partie.
    // Salon entre amis : on demande qui est là (et la partie dès qu'elle a commencé).
    function waitForOpponent() {
      clearInterval(timer); tick = 0;
      const poll = async () => {
        tick++;
        if (searching) {
          const { data } = await S.client.from('match_views').select('view').eq('match_id', matchId).eq('user_id', user.id).maybeSingle();
          if (data && data.view) return started(matchId, data.view);
          if (tick % 2 === 0) {
            const r = await S.callMatch({ op: 'quick_play', size: rsize });
            if (r.ok && r.started) return started(r.match_id, r.view);
            if (r.ok && r.match_id) { matchId = r.match_id; const f = r.max ? { players: r.players, max: r.max } : found; if (JSON.stringify(f) !== JSON.stringify(found)) { found = f; render(); } }
            else if (!r.ok) { clearInterval(timer); searching = false; msg = r.error || 'Recherche impossible.'; render(); }
          }
          return;
        }
        const r = await S.callMatch({ op: 'lobby', match_id: matchId });
        if (r.ok && r.started && r.view) return started(r.match_id || matchId, r.view);
        if (r.ok && r.waiting) { const nl = { players: r.players || [], max: r.max || 2, host: !!r.host, chrono: !!r.chrono }; if (r.code) code = r.code; if (JSON.stringify(nl) !== JSON.stringify(lob)) { lob = nl; render(); } return; }
        if (!r.ok && /terminée|introuvable/.test(r.error || '')) { clearInterval(timer); code = null; matchId = null; lob = null; msg = 'Cette partie a été annulée.'; render(); loadList(); }
      };
      timer = setInterval(poll, 2000); poll();
    }
    async function stopWaiting() { clearInterval(timer); const id = matchId; searching = false; code = null; matchId = null; lob = null; found = null; if (id) await S.callMatch({ op: 'cancel_wait', match_id: id }); render(); loadList(); }
    root.onchange = (e) => { if (e.target.id === 'chrono') chrono = e.target.checked; if (e.target.id === 'fsize') fsize = +e.target.value; };
    root.onclick = async (e) => {
      const sz = e.target.closest('[data-rsize]'); if (sz) { rsize = +sz.dataset.rsize; render(); return; }
      const b = e.target.closest('[data-a], [data-resume]'); if (!b) return;
      if (b.dataset.resume) {
        matchId = b.dataset.resume;
        if (b.dataset.status === 'waiting') { code = b.dataset.code; render(); waitForOpponent(); return; }
        const { data } = await S.client.from('match_views').select('view').eq('match_id', matchId).eq('user_id', user.id).maybeSingle();
        if (data) onStart(matchId, data.view); else { msg = 'Partie introuvable.'; render(); }
        return;
      }
      const a = b.dataset.a;
      if (a === 'back') { if (searching) await stopWaiting(); clearInterval(timer); onBack(); }
      else if (a === 'cancel') await stopWaiting();
      else if (a === 'invite') { clearInterval(timer); onInvite(); }   // le salon reste ouvert : on y revient après l'invitation
      else if (a === 'startnow') {
        busy = true; const r = await S.callMatch({ op: 'start_match', match_id: matchId }); busy = false;
        if (r.ok && r.view) return started(matchId, r.view); msg = r.error || 'Impossible de lancer la partie.'; render();
      } else if (a === 'quick') {
        busy = true; msg = ''; found = null; render(); const r = await S.callMatch({ op: 'quick_play', size: rsize }); busy = false;
        if (!r.ok) { msg = r.error; render(); return; }
        if (r.started) return onStart(r.match_id, r.view);
        searching = true; matchId = r.match_id; if (r.max) found = { players: r.players, max: r.max }; render(); waitForOpponent();
      } else if (a === 'create') {
        busy = true; msg = ''; render(); const r = await S.callMatch({ op: 'create', chrono, size: fsize }); busy = false;
        if (!r.ok) { msg = r.error; render(); return; } code = r.code; matchId = r.match_id; lob = { players: [user.username], max: fsize, host: true, chrono }; render(); waitForOpponent();
      } else if (a === 'join') {
        const c = (root.querySelector('#codein').value || '').trim(); if (!c) { msg = 'Entre un code.'; render(); return; }
        busy = true; msg = ''; render(); const r = await S.callMatch({ op: 'join', code: c }); busy = false;
        if (!r.ok) { msg = r.error; render(); return; }
        if (r.view) return onStart(r.match_id, r.view);
        code = r.code || c.toUpperCase(); matchId = r.match_id; lob = null; render(); waitForOpponent();   // partie à plusieurs : on attend les autres
      }
    };
    render(); if (waiting) waitForOpponent(); else loadList();
    return { destroy() { clearInterval(timer); root.onchange = null; } };
  }
  window.PPOnline = { OnlineSession, mountLobby };
})();
