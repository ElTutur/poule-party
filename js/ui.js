// Petits éléments d'interface partagés : fenêtre de confirmation (à la place de confirm(), moche et bloquante) et échappement HTML.
(function () {
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // PPUI.confirm('Texte', { ok: 'Supprimer', cancel: 'Annuler', danger: true }) → Promise<boolean>
  // Pour les tests : window.PP_TEST_CONFIRM = (texte) => true/false court-circuite la fenêtre.
  function confirmBox(text, o) {
    o = o || {};
    if (typeof window.PP_TEST_CONFIRM === 'function') return Promise.resolve(!!window.PP_TEST_CONFIRM(text));
    return new Promise((resolve) => {
      const wrap = document.createElement('div'); wrap.className = 'overlay confirm-overlay'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true');
      wrap.innerHTML = `<div class="modal"><p class="confirm-text">${esc(text).replace(/\n/g, '<br>')}</p><div class="row2"><button class="ghost" data-c="no">${esc(o.cancel || 'Annuler')}</button><button class="big ${o.danger ? 'danger' : ''}" data-c="yes">${esc(o.ok || 'Confirmer')}</button></div></div>`;
      const done = (v) => { document.removeEventListener('keydown', key); wrap.remove(); resolve(v); };
      const key = (e) => { if (e.key === 'Escape') done(false); };
      wrap.addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) done(b.dataset.c === 'yes'); else if (e.target === wrap) done(false); });
      document.addEventListener('keydown', key); document.body.appendChild(wrap); const y = wrap.querySelector('[data-c="no"]'); if (y) y.focus();
    });
  }
  // Fenêtre avec une saisie (ex. : retaper son pseudo pour supprimer son compte). Renvoie le texte saisi, ou null si annulé.
  function prompt(text, o) {
    o = o || {};
    if (typeof window.PP_TEST_PROMPT === 'function') return Promise.resolve(window.PP_TEST_PROMPT(text));
    return new Promise((resolve) => {
      const wrap = document.createElement('div'); wrap.className = 'overlay confirm-overlay'; wrap.setAttribute('role', 'dialog');
      wrap.innerHTML = `<form class="modal"><p class="confirm-text">${esc(text).replace(/\n/g, '<br>')}</p><input name="v" autocomplete="off" ${o.max ? `maxlength="${+o.max}"` : ''} placeholder="${esc(o.placeholder || '')}"><div class="row2"><button type="button" class="ghost" data-c="no">Annuler</button><button class="big ${o.danger ? 'danger' : ''}" type="submit">${esc(o.ok || 'Valider')}</button></div></form>`;
      const done = (v) => { wrap.remove(); resolve(v); };
      wrap.addEventListener('click', (e) => { if (e.target.closest('[data-c="no"]') || e.target === wrap) done(null); });
      wrap.addEventListener('submit', (e) => { e.preventDefault(); done(wrap.querySelector('input').value); });
      document.body.appendChild(wrap); wrap.querySelector('input').focus();
    });
  }
  window.PPUI = { confirm: confirmBox, prompt, esc };
})();
