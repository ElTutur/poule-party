// Pages de connexion : connexion, inscription, mot de passe oublié.
(function () {
  const S = window.PPSupa;
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const MSG = {
    'Invalid login credentials': 'E-mail ou mot de passe incorrect.',
    'Email not confirmed': "Confirme d'abord ton e-mail (clique sur le lien reçu).",
    'User already registered': 'Un compte existe déjà avec cet e-mail.',
  };
  const tr = (m) => MSG[m] || (/Password should be at least/.test(m) ? 'Mot de passe trop court (8 caractères minimum).' : m);

  function mount(root, { onDone, onBack }) {
    let tab = 'login', msg = '', ok = false, busy = false;
    function render() {
      root.innerHTML = `<div class="page"><button class="ghost" data-a="back" style="align-self:flex-start">‹ Menu</button><h1>Compte</h1>
        <div class="tabs"><button class="${tab === 'login' ? 'active' : ''}" data-tab="login">Connexion</button><button class="${tab === 'signup' ? 'active' : ''}" data-tab="signup">Inscription</button><button class="${tab === 'reset' ? 'active' : ''}" data-tab="reset">Mot de passe oublié</button></div>
        <form class="panel" id="f" autocomplete="on">
          ${tab === 'signup' ? '<label>Pseudo (3 à 16 caractères, lettres, chiffres, _ -)</label><input name="username" required minlength="3" maxlength="16" pattern="[A-Za-z0-9_\\-]+" autocomplete="username">' : ''}
          <label>E-mail</label><input name="email" type="email" required autocomplete="email">
          ${tab !== 'reset' ? `<label>Mot de passe</label><input name="password" type="password" required minlength="${tab === 'login' ? 1 : 8}" autocomplete="${tab === 'login' ? 'current-password' : 'new-password'}">` : ''}
          ${tab === 'signup' ? '<label>Confirmer le mot de passe</label><input name="password2" type="password" required minlength="8" autocomplete="new-password">' : ''}
          <p class="${ok ? 'okmsg' : 'err'}">${esc(msg)}</p>
          <button class="big" type="submit" ${busy ? 'disabled' : ''}>${tab === 'login' ? 'Se connecter' : tab === 'signup' ? "Créer mon compte" : 'Envoyer le lien de réinitialisation'}</button>
        </form>
        <p class="note">Tes données (e-mail, pseudo) sont stockées chez Supabase. Ton mot de passe n'est jamais lisible, même par l'administrateur.</p></div>`;
    }
    root.onclick = (e) => {
      const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; msg = ''; render(); return; }
      if (e.target.closest('[data-a="back"]')) onBack();
    };
    root.onsubmit = async (e) => {
      e.preventDefault(); if (busy) return;
      const f = Object.fromEntries(new FormData(e.target).entries()); busy = true; msg = ''; ok = false; render();
      try {
        if (tab === 'login') {
          const { error } = await S.client.auth.signInWithPassword({ email: f.email, password: f.password });
          if (error) throw error;
          const p = await S.profile();
          if (p && p.suspended) { await S.client.auth.signOut(); throw new Error('Ce compte est suspendu.'); }
          busy = false; onDone(); return;
        } else if (tab === 'signup') {
          if (f.password !== f.password2) throw new Error('Les deux mots de passe sont différents.');
          if (f.password.length < 8) throw new Error('Mot de passe trop court (8 caractères minimum).');
          const { data, error } = await S.client.auth.signUp({ email: f.email, password: f.password, options: { data: { username: f.username } } });
          if (error) throw error;
          if (data.session) { busy = false; onDone(); return; }
          ok = true; msg = 'Compte créé. Vérifie ta boîte mail et clique sur le lien de confirmation, puis connecte-toi.'; tab = 'login';
        } else {
          const { error } = await S.client.auth.resetPasswordForEmail(f.email, { redirectTo: location.origin + location.pathname });
          if (error) throw error;
          ok = true; msg = 'Si cet e-mail existe, un lien de réinitialisation vient d\'être envoyé.';
        }
      } catch (err) { msg = tr(err.message || String(err)); }
      busy = false; render();
    };
    render();
  }
  // Écran affiché quand on arrive depuis le lien « mot de passe oublié » : choisir un nouveau mot de passe.
  function mountRecovery(root, { onDone, onBack }) {
    let msg = '', busy = false;
    function render() {
      root.innerHTML = `<div class="page"><h1>Nouveau mot de passe</h1><form class="panel" id="rf" autocomplete="on"><p class="note">Choisis un nouveau mot de passe (8 caractères minimum).</p>
        <label>Nouveau mot de passe</label><input name="p1" type="password" required minlength="8" autocomplete="new-password"><label>Confirmer</label><input name="p2" type="password" required minlength="8" autocomplete="new-password">
        <p class="err">${esc(msg)}</p><button class="big" type="submit" ${busy ? 'disabled' : ''}>Enregistrer</button></form><button class="ghost" data-a="back">Annuler</button></div>`;
    }
    root.onclick = (e) => { if (e.target.closest('[data-a="back"]')) onBack(); };
    root.onsubmit = async (e) => {
      e.preventDefault(); if (busy) return; const f = Object.fromEntries(new FormData(e.target).entries());
      if (f.p1 !== f.p2) { msg = 'Les deux mots de passe sont différents.'; return render(); }
      busy = true; msg = ''; render();
      const { error } = await S.client.auth.updateUser({ password: f.p1 }); busy = false;
      if (error) { msg = tr(error.message || String(error)); return render(); }
      onDone();
    };
    render();
  }
  window.PPAuth = { mount, mountRecovery };
})();
