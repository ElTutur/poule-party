// Jeu en ligne : salon (créer / rejoindre / reprendre une partie) et session reliée au serveur.
(function () {
  const S = window.PPSupa;
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Session en ligne : même interface que la session locale, mais chaque coup passe par le serveur.
  function OnlineSession(matchId, userId, firstView) {
    let v = firstView || null, chan = null, timer = null;
    const s = {
      local: false, onChange: null,
      names: () => (v && v.names) || ['Joueur 1', 'Joueur 2'],
      view: () => v,
      async send(action) {
        const r = await S.callMatch({ op: 'move', match_id: matchId, action });
        if (r.ok && r.view) { v = r.view; s.onChange && s.onChange(); }
        return r;
      },
      play: (uid, slot) => s.send({ type: 'play', uid, slot }),
      collect: (slot) => s.send({ type: 'collect', slot }),
      discard: (uid) => s.send({ type: 'discard', uid }),
      end: () => s.send({ type: 'end' }),
      ack: () => s.send({ type: 'ack' }),
      async resign() { return S.callMatch({ op: 'resign', match_id: matchId }); },
      async refresh() {
        const { data } = await S.client.from('match_views').select('view').eq('match_id', matchId).eq('user_id', userId).maybeSingle();
        if (data && data.view) { v = data.view; s.onChange && s.onChange(); }
      },
      start() {
        chan = S.client.channel('mv-' + matchId).on('postgres_changes', { event: '*', schema: 'public', table: 'match_views', filter: 'match_id=eq.' + matchId },
          (p) => { if (p.new && p.new.user_id === userId) { v = p.new.view; s.onChange && s.onChange(); } }).subscribe();
        timer = setInterval(() => s.refresh(), 4000); // filet de sécurité si le temps réel se coupe
        return s.refresh();
      },
      stop() { if (chan) S.client.removeChannel(chan); clearInterval(timer); },
    };
    return s;
  }

  function mountLobby(root, { user, onBack, onStart, waiting }) {
    let msg = '', code = waiting ? waiting.code : null, matchId = waiting ? waiting.match_id : null, list = [], busy = false, timer = null;
    async function loadList() {
      const { data } = await S.client.from('matches').select('id, code, status, p0, p1, updated_at').in('status', ['waiting', 'playing']).order('updated_at', { ascending: false });
      list = data || []; render();
    }
    function render() {
      root.innerHTML = `<div class="page"><button class="ghost" data-a="back" style="align-self:flex-start">‹ Menu</button><h1>Jouer en ligne</h1>
        ${code ? `<div class="panel"><p>Donne ce code à ton adversaire :</p><div class="code">${esc(code)}</div><p class="note">En attente de l'adversaire… ${waiting ? 'Ton ami a reçu l\'invitation : il peut aussi saisir ce code.' : ''}</p><button data-a="cancel" class="ghost">Annuler</button></div>` : `
        <div class="panel"><h2>Créer une partie</h2><p class="note">Tu reçois un code à donner à un ami.</p><button class="big" data-a="create" ${busy ? 'disabled' : ''}>Créer une partie</button></div>
        <div class="panel"><h2>Rejoindre avec un code</h2><div class="row2"><input id="codein" maxlength="5" placeholder="CODE" style="text-transform:uppercase;letter-spacing:.2rem"><button data-a="join" ${busy ? 'disabled' : ''}>Rejoindre</button></div></div>`}
        <p class="err">${esc(msg)}</p>
        ${list.length ? `<div class="panel"><h2>Mes parties en cours</h2>${list.map((m) => `<div class="row2" style="margin:4px 0"><span>${esc(m.code)} · ${m.status === 'waiting' ? 'en attente' : 'en cours'}</span><button data-resume="${m.id}" data-status="${m.status}" data-code="${esc(m.code)}">${m.status === 'waiting' ? 'Voir le code' : 'Reprendre'}</button></div>`).join('')}</div>` : ''}
        <p class="note">Connecté : ${esc(user.username)}</p></div>`;
    }
    async function waitForOpponent() {
      clearInterval(timer);
      timer = setInterval(async () => {
        const { data } = await S.client.from('match_views').select('view').eq('match_id', matchId).eq('user_id', user.id).maybeSingle();
        if (data && data.view) { clearInterval(timer); onStart(matchId, data.view); }
      }, 2000);
    }
    root.onclick = async (e) => {
      const b = e.target.closest('[data-a], [data-resume]'); if (!b) return;
      if (b.dataset.resume) {
        matchId = b.dataset.resume;
        if (b.dataset.status === 'waiting') { code = b.dataset.code; render(); waitForOpponent(); return; }
        const { data } = await S.client.from('match_views').select('view').eq('match_id', matchId).eq('user_id', user.id).maybeSingle();
        if (data) onStart(matchId, data.view); else { msg = 'Partie introuvable.'; render(); }
        return;
      }
      const a = b.dataset.a;
      if (a === 'back') { clearInterval(timer); onBack(); }
      else if (a === 'cancel') { clearInterval(timer); code = null; render(); loadList(); }
      else if (a === 'create') {
        busy = true; msg = ''; render(); const r = await S.callMatch({ op: 'create' }); busy = false;
        if (!r.ok) { msg = r.error; render(); return; } code = r.code; matchId = r.match_id; render(); waitForOpponent();
      } else if (a === 'join') {
        const c = (root.querySelector('#codein').value || '').trim(); if (!c) { msg = 'Entre un code.'; render(); return; }
        busy = true; msg = ''; render(); const r = await S.callMatch({ op: 'join', code: c }); busy = false;
        if (!r.ok) { msg = r.error; render(); return; } onStart(r.match_id, r.view);
      }
    };
    render(); if (waiting) waitForOpponent(); else loadList();
    return { destroy() { clearInterval(timer); } };
  }
  window.PPOnline = { OnlineSession, mountLobby };
})();
