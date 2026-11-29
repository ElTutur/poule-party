// Paramètres : pseudo (30 jours entre deux changements), code ami, son, tutoriel, confidentialité, suppression du compte.
(function () {
  const S = window.PPSupa; const U = window.PPUI; const esc = U.esc;
  const call = (b) => S.callMatch(b);
  function mount(root, { me, onBack, onTutorial, onRenamed, onDeleted }) {
    const st = { msg: '', ok: true, name: me.username, prefs: null };
    const say = (m, ok = true) => { st.msg = m; st.ok = ok; };
    const A = window.PPAudio ? window.PPAudio.prefs() : { music: false, sfx: false, vol: 0.6 };
    const nextChange = () => { if (!me.username_changed_at) return null; const t = new Date(me.username_changed_at).getTime() + 30 * 86400000; return t > Date.now() ? new Date(t) : null; };
    function render() {
      const wait = nextChange();
      root.innerHTML = `<div class="page"><button class="ghost" data-a="back" style="align-self:flex-start">‹ Retour</button><h1>Paramètres</h1>
        <p class="${st.ok ? 'okmsg' : 'err'}">${esc(st.msg)}</p>
        <form class="panel" id="nameform"><h2>Pseudo</h2><p class="note">3 à 16 caractères (lettres, chiffres, _ -). Modifiable une fois tous les 30 jours. Tes amis te retrouvent avec ton code, pas avec ton pseudo.</p>
          <div class="row2"><input name="username" value="${esc(st.name)}" minlength="3" maxlength="16" pattern="[A-Za-z0-9_\\-]+" ${wait ? 'disabled' : ''}><button class="big" type="submit" ${wait ? 'disabled' : ''}>Changer</button></div>
          ${wait ? `<p class="note">Prochain changement possible le ${wait.toLocaleDateString('fr-FR')}.</p>` : ''}</form>
        <div class="panel"><h2>Mon code ami</h2><div class="code small">${esc(me.friend_code || '—')}</div><p class="note">À donner à un ami pour qu'il t'ajoute.</p></div>
        <div class="panel"><h2>Son</h2>
          <label class="check"><input type="checkbox" id="music" ${A.music ? 'checked' : ''}> Musique de fond</label>
          <label class="check"><input type="checkbox" id="sfx" ${A.sfx ? 'checked' : ''}> Effets sonores</label>
          <label for="vol">Volume</label><input type="range" id="vol" min="0" max="100" value="${Math.round(A.vol * 100)}"></div>
        <div class="panel"><h2>Divers</h2><button data-a="tuto">Revoir le tutoriel</button></div>
        <div class="panel"><h2>Supprimer mon compte</h2><p class="note">Efface ton profil, ta collection et tes decks. Tes parties en cours sont perdues (ton adversaire les gagne). Action définitive.</p><button class="danger" data-a="delete">Supprimer mon compte</button></div></div>`;
    }
    root.onclick = async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
      if (a === 'back') return onBack();
      if (a === 'tuto') return onTutorial();
      if (a === 'delete') {
        if (!(await U.confirm('Supprimer définitivement ton compte, ta collection et tes decks ?', { ok: 'Continuer', danger: true }))) return;
        const typed = await U.prompt(`Pour confirmer, retape ton pseudo :\n${me.username}`, { ok: 'Supprimer', danger: true, max: 16 }); if (typed == null) return;
        const r = await call({ op: 'delete_account', confirm: typed });
        if (!r.ok) { say(r.error || 'Suppression impossible.', false); return render(); }
        try { await S.client.auth.signOut(); } catch (x) { /* le compte n'existe plus */ } return onDeleted();
      }
    };
    root.onchange = (e) => {
      if (!window.PPAudio) return;
      if (e.target.id === 'music') window.PPAudio.set({ music: e.target.checked }); else if (e.target.id === 'sfx') window.PPAudio.set({ sfx: e.target.checked }); else if (e.target.id === 'vol') { window.PPAudio.set({ vol: e.target.value / 100 }); window.PPAudio.sfx('coin'); }
    };
    root.oninput = (e) => { if (e.target.id === 'vol' && window.PPAudio) window.PPAudio.set({ vol: e.target.value / 100 }); };
    root.onsubmit = async (e) => {
      e.preventDefault(); const v = root.querySelector('[name="username"]').value.trim();
      const r = await call({ op: 'set_username', username: v });
      if (!r.ok) say(r.error || 'Changement impossible.', false); else { st.name = r.username || v; me.username = st.name; me.username_changed_at = new Date().toISOString(); say('Pseudo changé.'); onRenamed && onRenamed(); }
      render();
    };
    render();
    return { destroy() { root.onclick = root.onchange = root.onsubmit = root.oninput = null; } };
  }
  window.PPSettings = { mount };
})();
