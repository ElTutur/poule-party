// Écrans sociaux : amis (liste, demandes, recherche, invitations), profil d'un joueur, classement.
(function () {
  const S = window.PPSupa;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const call = (body) => S.callMatch(body);
  const imgOf = (c) => c.image || `assets/cards/${c.id}.png`;
  const REASONS = { pseudo: 'Pseudo inapproprié', triche: 'Triche', harcelement: 'Harcèlement', autre: 'Autre' };
  const back = (label) => `<button class="ghost" data-a="back" style="align-self:flex-start">‹ ${label || 'Menu'}</button>`;

  // ---------- amis ----------
  function mountFriends(root, { me, onBack, onProfile, onInvited, onChanged, prefill }) {
    const st = { tab: 'friends', data: null, msg: '', ok: true, results: null, q: '', busy: false };
    const say = (m, ok = true) => { st.msg = m; st.ok = ok; };
    async function load() { const r = await call({ op: 'social' }); if (r.ok) st.data = r; else say(r.error || 'Chargement impossible.', false); render(); onChanged && onChanged(); }
    const row = (p, btns) => `<div class="crow"><div class="cname"><b>${esc(p.username)}</b></div><div class="step">${btns}</div></div>`;
    function render() {
      const d = st.data;
      if (!d) { root.innerHTML = `<div class="page">${back()}<h1>Amis</h1><p class="${st.ok ? 'note' : 'err'}">${esc(st.msg || 'Chargement…')}</p></div>`; return; }
      const T = { friends: `Amis (${d.friends.length})`, requests: `Demandes${d.incoming.length ? ` (${d.incoming.length})` : ''}`, add: 'Ajouter' };
      const body = {
        friends: () => (d.friends.length ? `<div class="panel"><label class="check"><input type="checkbox" id="chrono" ${st.chrono ? 'checked' : ''}> Avec chrono (5 min par joueur, sans reprise possible)</label><label class="check">Joueurs <select id="fsize">${[2, 3, 4, 5, 6, 7, 8].map((k) => `<option value="${k}" ${(st.size || 2) === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label><p class="note">À plus de 2 : invite plusieurs amis, ils arrivent dans le même salon.</p></div>` + d.friends.map((p) => row(p, `<button data-invite="${esc(p.id)}" ${st.busy ? 'disabled' : ''}>Inviter</button><button class="ghost" data-prof="${esc(p.id)}">Profil</button>`)).join('') : '<p class="note panel">Tu n\'as pas encore d\'amis. Va dans « Ajouter » pour entrer le code d\'un joueur.</p>')
          + (d.blocked.length ? `<h2>Joueurs bloqués</h2>${d.blocked.map((p) => row(p, `<button class="ghost" data-unblock="${esc(p.id)}">Débloquer</button>`)).join('')}` : ''),
        requests: () => (d.incoming.length ? `<h2>Reçues</h2>${d.incoming.map((p) => row(p, `<button data-accept="${esc(p.id)}">Accepter</button><button class="ghost" data-refuse="${esc(p.id)}">Refuser</button>`)).join('')}` : '<p class="note panel">Aucune demande reçue.</p>')
          + (d.outgoing.length ? `<h2>Envoyées</h2>${d.outgoing.map((p) => row(p, `<button class="ghost" data-cancel="${esc(p.id)}">Annuler</button>`)).join('')}` : ''),
        add: () => `<div class="panel"><h2>Mon code ami</h2><div class="code small">${esc(me.friend_code || '—')}</div><div class="row2"><button data-copy="code">Copier le code</button><button data-copy="link">Partager un lien</button></div><p class="note">Donne ce code (ou ce lien) à un ami : c'est le moyen sûr de t'ajouter, deux joueurs peuvent avoir des pseudos proches.</p></div>
          <form class="panel" id="searchform"><label for="q">Code d'un ami</label><div class="row2"><input id="q" maxlength="14" placeholder="PP-XXXX-XXXX" autocapitalize="characters" autocomplete="off" value="${esc(st.q)}"><button class="big" type="submit">Chercher</button></div></form>`
          + (st.results ? (st.results.length ? st.results.map((p) => row(p, p.relation === 'friend' ? '<span class="note">déjà ami</span>' : p.relation === 'pending_out' ? '<span class="note">demande envoyée</span>' : p.relation === 'pending_in' ? `<button data-accept="${esc(p.id)}">Accepter</button>` : `<button data-add="${esc(p.id)}">Ajouter</button>`) + '').join('') : '<p class="note">Aucun joueur trouvé.</p>') : ''),
      }[st.tab]();
      root.innerHTML = `<div class="page">${back()}<h1>Amis</h1><div class="tabs">${Object.entries(T).map(([k, n]) => `<button data-tab="${k}" class="${st.tab === k ? 'active' : ''}">${n}</button>`).join('')}</div><p class="${st.ok ? 'okmsg' : 'err'}">${esc(st.msg)}</p>${body}</div>`;
    }
    async function act(body, okMsg) { st.busy = true; const r = await call(body); st.busy = false; if (!r.ok) say(r.error || 'Action impossible.', false); else say(okMsg || ''); return r; }
    root.onchange = (e) => { if (e.target.id === 'chrono') st.chrono = e.target.checked; if (e.target.id === 'fsize') st.size = +e.target.value; };
    root.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
      if (d.a === 'back') return onBack();
      if (d.tab) { st.tab = d.tab; st.msg = ''; return render(); }
      if (d.copy) {
        const text = d.copy === 'code' ? me.friend_code : `${location.origin}${location.pathname}?ami=${me.friend_code}`;
        try { if (d.copy === 'link' && navigator.share) await navigator.share({ title: 'Poule Party', text: 'Ajoute-moi sur Poule Party !', url: text }); else await navigator.clipboard.writeText(text); say(d.copy === 'code' ? 'Code copié.' : 'Lien prêt à envoyer.'); } catch (x) { say('Copie impossible : ' + text, false); }
        return render();
      }
      if (d.prof) return onProfile(d.prof);
      if (d.invite) {
        const r = await act({ op: 'invite_send', user_id: d.invite, chrono: !!st.chrono, size: st.size || 2 }); if (r.ok) return onInvited({ match_id: r.match_id, code: r.code, to: r.to });
        return render();
      }
      if (d.accept) { await act({ op: 'friend_respond', user_id: d.accept, accept: true }, 'Ami ajouté !'); if (st.results) st.results.forEach((p) => { if (p.id === d.accept) p.relation = 'friend'; }); return load(); }
      if (d.refuse) { await act({ op: 'friend_respond', user_id: d.refuse, accept: false }, 'Demande refusée.'); return load(); }
      if (d.cancel) { await act({ op: 'friend_remove', user_id: d.cancel }, 'Demande annulée.'); return load(); }
      if (d.unblock) { await act({ op: 'unblock', user_id: d.unblock }, 'Joueur débloqué.'); return load(); }
      if (d.add) { const r = await act({ op: 'friend_request', user_id: d.add }, 'Demande envoyée.'); if (r.ok && st.results) st.results.forEach((p) => { if (p.id === d.add) p.relation = r.relation || 'pending_out'; }); return load(); }
    };
    root.onsubmit = async (e) => {
      e.preventDefault(); if (e.target.id !== 'searchform') return;
      st.q = root.querySelector('#q').value.trim(); if (!st.q) return; const r = await call({ op: 'find_player', q: st.q });
      if (!r.ok) { say(r.error || 'Recherche impossible.', false); st.results = null; } else { st.results = r.players; say(''); }
      render();
    };
    if (prefill) { st.tab = 'add'; st.q = prefill; call({ op: 'find_player', q: prefill }).then((r) => { st.results = r.ok ? r.players : null; if (!r.ok) say(r.error || 'Code invalide.', false); render(); }); }
    load();
    return { destroy() { root.onclick = root.onsubmit = null; } };
  }

  // ---------- profil ----------
  function mountProfile(root, { me, userId, onBack, onSettings, onChanged }) {
    const st = { p: null, cards: [], msg: '', ok: true, report: false, busy: false };
    const say = (m, ok = true) => { st.msg = m; st.ok = ok; };
    async function load() {
      const [r, c] = await Promise.all([call({ op: 'profile_view', user_id: userId === me.id ? undefined : userId }), S.client.from('cards').select('id, name, image, rarity')]);
      if (!r.ok) { say(r.error || 'Profil introuvable.', false); st.p = null; } else st.p = r;
      st.cards = (c && c.data) || []; render();
    }
    function render() {
      const p = st.p;
      if (!p) { root.innerHTML = `<div class="page">${back()}<h1>Profil</h1><p class="${st.ok ? 'note' : 'err'}">${esc(st.msg || 'Chargement…')}</p></div>`; return; }
      const self = p.relation === 'self';
      const cmap = Object.fromEntries(st.cards.map((c) => [c.id, c]));
      const grid = p.collection ? Object.entries(p.collection.cards).map(([id, n]) => { const c = cmap[id] || { id, name: id }; return `<div class="cell rar-${esc(c.rarity)}"><img src="${esc(imgOf(c))}" alt="${esc(c.name)}"><i class="dot"></i><b class="qty">×${n}</b></div>`; }).join('') : '';
      const actions = self ? '' : `<div class="row2">${p.relation === 'friend' ? '<button data-act="unfriend">Retirer des amis</button>' : p.relation === 'pending_out' ? '<button disabled>Demande envoyée</button>' : p.relation === 'pending_in' ? '<button data-act="accept">Accepter la demande</button>' : '<button data-act="add">Ajouter en ami</button>'}</div>
        <div class="row2"><button class="ghost" data-act="report">Signaler</button><button class="ghost" data-act="block">Bloquer</button></div>`;
      const report = st.report ? `<form class="panel" id="reportform"><h2>Signaler ${esc(p.username)}</h2><label for="reason">Raison</label><select id="reason">${Object.entries(REASONS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select><label for="details">Détails (facultatif)</label><textarea id="details" rows="3" maxlength="300"></textarea><div class="row2"><button class="big" type="submit">Envoyer</button><button type="button" data-act="cancelreport">Annuler</button></div></form>` : '';
      root.innerHTML = `<div class="page">${back()}<h1>${esc(p.username)}</h1>
        <div class="statgrid"><div class="stat"><b>${p.stats.total_earned}</b><span>🍗 gagnés (total)</span></div><div class="stat"><b>${p.rank ? '#' + p.rank : '—'}</b><span>classement</span></div><div class="stat"><b>${p.stats.played}</b><span>parties</span></div><div class="stat"><b>${p.stats.won}</b><span>victoires</span></div></div>
        <p class="${st.ok ? 'okmsg' : 'err'}">${esc(st.msg)}</p>${actions}${report}
        ${self ? `<div class="panel"><label class="check"><input type="checkbox" id="rankpref" ${p.prefs && p.prefs.show_in_ranking ? 'checked' : ''}> Apparaître dans le classement</label><p class="note">La collection n'est visible que par tes amis.</p><button data-act="settings">Paramètres du compte</button></div>` : ''}
        <h2>Collection${p.collection ? ` · ${p.collection.unique} cartes différentes (${p.collection.total} au total)` : ''}</h2>
        ${p.collection ? `<div class="cgrid">${grid}</div>` : '<p class="note panel">🔒 La collection de ce joueur n\'est visible que par ses amis.</p>'}</div>`;
    }
    async function act(body, okMsg) { const r = await call(body); say(r.ok ? okMsg : r.error || 'Action impossible.', !!r.ok); return r; }
    root.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return; const a = b.dataset.a || b.dataset.act;
      if (a === 'back') return onBack();
      if (a === 'settings') return onSettings();
      if (a === 'report') { st.report = true; return render(); }
      if (a === 'cancelreport') { st.report = false; return render(); }
      if (a === 'add') { await act({ op: 'friend_request', user_id: userId }, 'Demande envoyée.'); return load(); }
      if (a === 'accept') { await act({ op: 'friend_respond', user_id: userId, accept: true }, 'Ami ajouté !'); onChanged && onChanged(); return load(); }
      if (a === 'unfriend') { if (!(await window.PPUI.confirm(`Retirer ${st.p.username} de tes amis ?`, { ok: 'Retirer' }))) return; await act({ op: 'friend_remove', user_id: userId }, 'Ami retiré.'); return load(); }
      if (a === 'block') { if (!(await window.PPUI.confirm(`Bloquer ${st.p.username} ? Vous ne pourrez plus vous voir ni jouer ensemble.`, { ok: 'Bloquer', danger: true }))) return; const r = await act({ op: 'block', user_id: userId }, 'Joueur bloqué.'); if (r.ok) return onBack(); return render(); }
    };
    root.onchange = async (e) => { if (e.target.id === 'rankpref') { await act({ op: 'set_prefs', show_in_ranking: e.target.checked }, e.target.checked ? 'Tu apparais dans le classement.' : 'Tu es masqué du classement.'); load(); } };
    root.onsubmit = async (e) => {
      e.preventDefault(); if (e.target.id !== 'reportform') return;
      const r = await act({ op: 'report', user_id: userId, reason: root.querySelector('#reason').value, details: root.querySelector('#details').value }, 'Merci, ton signalement a été envoyé.');
      st.report = false; render(); return r;
    };
    load();
    return { destroy() { root.onclick = root.onchange = root.onsubmit = null; } };
  }

  // ---------- classement ----------
  function mountLeaderboard(root, { me, onBack, onProfile }) {
    const st = { d: null, msg: '' };
    async function load() { const r = await call({ op: 'leaderboard' }); if (r.ok) st.d = r; else st.msg = r.error || 'Chargement impossible.'; render(); }
    function render() {
      const d = st.d;
      if (!d) { root.innerHTML = `<div class="page">${back()}<h1>Classement</h1><p class="${st.msg ? 'err' : 'note'}">${esc(st.msg || 'Chargement…')}</p></div>`; return; }
      const medal = (n) => (n === 1 ? '🥇' : n === 2 ? '🥈' : n === 3 ? '🥉' : n);
      root.innerHTML = `<div class="page">${back()}<h1>Classement</h1><p class="note" style="text-align:center">Total de nuggets gagnés en parties.</p>
        <div class="panel mine">${d.me.hidden ? 'Tu es masqué du classement (réglage dans ton profil).' : d.me.rank ? `Tu es <b>n° ${d.me.rank}</b> avec <b>${d.me.total_earned}</b> nuggets gagnés.` : 'Joue une partie pour entrer au classement !'}</div>
        ${d.list.length ? d.list.map((r) => `<button class="crow rk ${r.you ? 'you' : ''}" data-prof="${esc(r.id)}"><b class="rnk">${medal(r.rank)}</b><span class="cname"><b>${esc(r.username)}</b>${r.you ? ' (toi)' : ''}</span><b>${r.total_earned} 🍗</b></button>`).join('') : '<p class="note panel">Personne n\'est encore classé.</p>'}</div>`;
    }
    root.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.a === 'back') onBack(); else if (b.dataset.prof) onProfile(b.dataset.prof); };
    load();
    return { destroy() { root.onclick = null; } };
  }

  window.PPSocial = { mountFriends, mountProfile, mountLeaderboard };
})();
