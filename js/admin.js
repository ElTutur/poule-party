// Panneau d'administration : cartes, collections de boosters, comptes joueurs, valeurs des règles. Réservé au rôle "admin".
(function () {
  const S = window.PPSupa;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const KINDS = { egg: 'Oeuf', chick: 'Poussin', hen: 'Poule', infiltre: "Pouss'infiltré (sur un Oeuf)", factory: 'Usine', instant: 'Jouée directement (nuggets)', ble: 'Blé (pose en plus)' };
  const RARITY = ['commune', 'rare', 'epique', 'legendaire'];
  const slug = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const imgOf = (c) => c.image || `assets/cards/${c.id}.png`;

  function mount(root, { me, onBack, onRulesChanged }) {
    const st = { tab: 'cards', msg: '', ok: true, cards: [], cols: [], links: [], players: [], rules: {}, editCard: null, openCol: null };
    const say = (m, ok = true) => { st.msg = m; st.ok = ok; };

    async function load() {
      const [c, co, l, p, r] = await Promise.all([
        S.client.from('cards').select('*').order('created_at'), S.client.from('collections').select('*').order('created_at'),
        S.client.from('collection_cards').select('*'), S.client.from('profiles').select('*').order('created_at', { ascending: false }), S.client.from('settings').select('*').eq('key', 'rules').maybeSingle(),
      ]);
      const bad = [c, co, l, p].find((x) => x.error);
      if (bad) { say('Erreur de chargement : ' + bad.error.message, false); }
      st.cards = c.data || []; st.cols = co.data || []; st.links = l.data || []; st.players = p.data || [];
      st.rules = Object.assign({ WIN: 20, HAND: 5, SLOTS: 4, GOLD_MULT: 3 }, (r.data && r.data.value) || {});
      render();
    }

    // ---------- onglets ----------
    function cardsTab() {
      const e = st.editCard;
      const form = e ? `<form class="panel" id="cardform"><h2>${e.isNew ? 'Nouvelle carte' : 'Modifier ' + esc(e.name)}</h2>
        <label>Nom</label><input name="name" required value="${esc(e.name)}">
        <label>Type</label><select name="kind">${Object.entries(KINDS).map(([k, n]) => `<option value="${k}" ${e.kind === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
        <label>Texte de l'effet</label><textarea name="text" rows="3">${esc(e.text)}</textarea>
        <div class="row2"><div><label>Valeur (usine : nuggets par cuisson ; directe : nuggets gagnés)</label><input name="value" type="number" min="0" value="${esc(e.value)}"></div>
        <div><label>Nuggets à la pose</label><input name="on_play" type="number" min="0" value="${esc(e.on_play)}"></div></div>
        <label><input type="checkbox" name="gold" style="width:auto" ${e.gold ? 'checked' : ''}> Carte en Or (suite d'or)</label>
        <label><input type="checkbox" name="spy" style="width:auto" ${e.spy ? 'checked' : ''}> Montre la main adverse à la pose</label>
        <label><input type="checkbox" name="epic" style="width:auto" ${e.epic ? 'checked' : ''}> Compte comme Poule en Or sur un Oeuf en Or</label>
        <label>Image (PNG, format carte)</label><input name="file" type="file" accept="image/png,image/jpeg,image/webp"><p class="note">Image actuelle : ${esc(e.image || 'aucune')}</p>
        <div class="row2"><button class="big" type="submit">Enregistrer</button><button type="button" data-a="cancelcard">Annuler</button></div></form>` : '';
      return `<button data-a="newcard">+ Nouvelle carte</button>${form}
        <table><tr><th></th><th>Carte</th><th>Type</th><th>État</th><th></th></tr>${st.cards.map((c) => `<tr><td><img src="${esc(imgOf(c))}" alt=""></td>
        <td><b>${esc(c.name)}</b><br><span class="note">${esc(c.id)}${c.gold ? ' · or' : ''}</span></td><td>${esc(KINDS[c.kind] || c.kind)}</td>
        <td>${c.suspended ? '<span class="tag red">suspendue</span>' : '<span class="tag green">active</span>'}</td>
        <td><button data-editcard="${esc(c.id)}">Modifier</button> <button data-susp="${esc(c.id)}" class="${c.suspended ? '' : 'danger'}">${c.suspended ? 'Réactiver' : 'Suspendre'}</button></td></tr>`).join('')}</table>
        <p class="note">Une carte suspendue est retirée des nouvelles parties (équilibrage). Les parties déjà commencées ne changent pas.</p>`;
    }
    function colsTab() {
      const open = st.cols.find((c) => c.id === st.openCol);
      const rows = open ? st.links.filter((l) => l.collection_id === open.id) : [];
      const free = open ? st.cards.filter((c) => !rows.some((r) => r.card_id === c.id)) : [];
      return `<form class="panel" id="colform"><h2>Nouvelle collection de boosters</h2><div class="row2"><input name="name" placeholder="Nom (ex. Extension Ferme)" required><input name="cards_per_pack" type="number" min="1" max="20" value="5" title="Cartes par booster"></div>
        <input name="description" placeholder="Description" style="margin-top:6px"><button type="submit" style="margin-top:6px">Créer la collection</button></form>
        <table><tr><th>Collection</th><th>Cartes</th><th>Booster</th><th></th></tr>${st.cols.map((c) => `<tr><td><b>${esc(c.name)}</b>${c.is_base ? ' <span class="tag blue">jeu de base</span>' : ''}<br><span class="note">${esc(c.description)}</span></td>
        <td>${st.links.filter((l) => l.collection_id === c.id).length}</td><td>${c.is_base ? '—' : (c.released ? '<span class="tag green">publié</span>' : '<span class="tag">brouillon</span>') + ` ${c.cards_per_pack}/pack`}</td>
        <td><button data-opencol="${esc(c.id)}">Gérer</button> ${c.is_base ? '' : `<button data-release="${esc(c.id)}">${c.released ? 'Dépublier' : 'Publier'}</button>`}</td></tr>`).join('')}</table>
        ${open ? `<div class="panel"><h2>${esc(open.name)}</h2><p class="note">${open.is_base ? 'Exemplaires = composition du paquet du jeu de base.' : 'Exemplaires = poids de tirage dans un booster.'}</p>
        <table><tr><th></th><th>Carte</th><th>Exemplaires</th><th>Rareté</th><th></th></tr>${rows.map((r) => { const c = st.cards.find((x) => x.id === r.card_id) || { id: r.card_id, name: r.card_id };
          return `<tr><td><img src="${esc(imgOf(c))}" alt=""></td><td>${esc(c.name)}${c.suspended ? ' <span class="tag red">suspendue</span>' : ''}</td><td><input type="number" min="0" value="${r.copies}" data-copies="${esc(r.card_id)}" style="width:70px"></td>
          <td><select data-rarity="${esc(r.card_id)}">${RARITY.map((x) => `<option ${x === r.rarity ? 'selected' : ''}>${x}</option>`).join('')}</select></td><td><button data-rmcard="${esc(r.card_id)}" class="danger">Retirer</button></td></tr>`; }).join('')}</table>
        <div class="row2" style="margin-top:8px"><select id="addcard">${free.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select><button data-a="addcard" ${free.length ? '' : 'disabled'}>Ajouter à la collection</button><button class="big" data-a="savecol">Enregistrer</button></div></div>` : ''}`;
    }
    function playersTab() {
      return `<table><tr><th>Pseudo</th><th>Rôle</th><th>État</th><th>Inscrit le</th><th></th></tr>${st.players.map((p) => { const self = p.id === me.id;
        return `<tr><td><b>${esc(p.username)}</b>${self ? ' (toi)' : ''}</td><td>${p.role === 'admin' ? '<span class="tag blue">admin</span>' : 'joueur'}</td><td>${p.suspended ? '<span class="tag red">suspendu</span>' : '<span class="tag green">actif</span>'}</td>
        <td>${new Date(p.created_at).toLocaleDateString('fr-FR')}</td><td>${self ? '' : `<button data-ban="${p.id}" data-to="${p.suspended ? 0 : 1}" class="${p.suspended ? '' : 'danger'}">${p.suspended ? 'Réactiver' : 'Suspendre'}</button> <button data-role="${p.id}" data-to="${p.role === 'admin' ? 'player' : 'admin'}">${p.role === 'admin' ? 'Retirer admin' : 'Rendre admin'}</button>`}</td></tr>`; }).join('')}</table>
        <p class="note">Suspendre un compte l'empêche de se connecter et met fin à ses parties en cours. Les e-mails ne sont visibles que dans le tableau de bord Supabase.</p>`;
    }
    function rulesTab() {
      const r = st.rules; const f = (k, l) => `<label>${l}</label><input type="number" min="1" name="${k}" value="${r[k]}">`;
      return `<form class="panel" id="rulesform"><h2>Valeurs des règles</h2>${f('WIN', 'Nuggets pour gagner')}${f('HAND', 'Taille de la main')}${f('SLOTS', "Emplacements d'évolution par joueur")}${f('GOLD_MULT', 'Multiplicateur de la Poule en Or')}
        <button class="big" type="submit" style="margin-top:8px">Enregistrer</button><p class="note">S'applique aux nouvelles parties.</p></form>`;
    }
    function render() {
      const T = { cards: 'Cartes', cols: 'Collections', players: 'Joueurs', rules: 'Règles' };
      root.innerHTML = `<div class="page wide"><button class="ghost" data-a="back" style="align-self:flex-start">‹ Menu</button><h1>Administration</h1>
        <div class="tabs">${Object.entries(T).map(([k, n]) => `<button data-tab="${k}" class="${st.tab === k ? 'active' : ''}">${n}</button>`).join('')}</div>
        <p class="${st.ok ? 'okmsg' : 'err'}">${esc(st.msg)}</p>${{ cards: cardsTab, cols: colsTab, players: playersTab, rules: rulesTab }[st.tab]()}</div>`;
    }
    async function run(fn, okMsg) {
      const r = await fn(); if (r && r.error) say(typeof r.error === 'string' ? r.error : r.error.message, false); else { say(okMsg || 'Enregistré.'); onRulesChanged && onRulesChanged(); }
      await load();
    }

    root.onclick = async (e) => {
      const t = e.target.closest('button'); if (!t) return;
      const d = t.dataset;
      if (d.tab) { st.tab = d.tab; st.msg = ''; render(); }
      else if (d.a === 'back') onBack();
      else if (d.a === 'newcard') { st.editCard = { isNew: true, name: '', kind: 'egg', text: '', gold: false, spy: false, epic: false }; render(); }
      else if (d.a === 'cancelcard') { st.editCard = null; render(); }
      else if (d.editcard) { st.editCard = { ...st.cards.find((c) => c.id === d.editcard) }; render(); }
      else if (d.susp) { const c = st.cards.find((x) => x.id === d.susp); await run(() => S.client.from('cards').update({ suspended: !c.suspended }).eq('id', c.id), c.suspended ? 'Carte réactivée.' : 'Carte suspendue.'); }
      else if (d.opencol) { st.openCol = d.opencol; render(); }
      else if (d.release) { const c = st.cols.find((x) => x.id === d.release); await run(() => S.client.from('collections').update({ released: !c.released }).eq('id', c.id), c.released ? 'Collection dépubliée.' : 'Collection publiée.'); }
      else if (d.rmcard) { await run(() => S.client.from('collection_cards').delete().eq('collection_id', st.openCol).eq('card_id', d.rmcard), 'Carte retirée.'); }
      else if (d.a === 'addcard') { const id = root.querySelector('#addcard').value; await run(() => S.client.from('collection_cards').insert({ collection_id: st.openCol, card_id: id, copies: 1 }), 'Carte ajoutée.'); }
      else if (d.a === 'savecol') {
        const upd = [...root.querySelectorAll('[data-copies]')].map((i) => ({ collection_id: st.openCol, card_id: i.dataset.copies, copies: Math.max(0, +i.value || 0), rarity: root.querySelector(`[data-rarity="${i.dataset.copies}"]`).value }));
        await run(() => S.client.from('collection_cards').upsert(upd), 'Collection enregistrée.');
      }
      else if (d.ban) {
        if (!confirm(d.to === '1' ? 'Suspendre ce compte ?' : 'Réactiver ce compte ?')) return;
        await run(() => S.callMatch({ op: 'ban', user_id: d.ban, banned: d.to === '1' }), d.to === '1' ? 'Compte suspendu.' : 'Compte réactivé.');
      }
      else if (d.role) { if (!confirm(d.to === 'admin' ? 'Donner les droits administrateur à ce compte ?' : 'Retirer les droits administrateur ?')) return; await run(() => S.client.from('profiles').update({ role: d.to }).eq('id', d.role), 'Rôle modifié.'); }
    };
    root.onsubmit = async (e) => {
      e.preventDefault(); const f = e.target; const fd = new FormData(f);
      if (f.id === 'cardform') {
        const c = st.editCard; const num = (k) => (fd.get(k) === '' || fd.get(k) == null ? null : +fd.get(k));
        const row = { name: fd.get('name').trim(), kind: fd.get('kind'), text: fd.get('text'), value: num('value'), on_play: num('on_play'), gold: fd.has('gold'), spy: fd.has('spy'), epic: fd.has('epic') };
        row.id = c.isNew ? slug(row.name) : c.id; if (!row.id) return say('Nom invalide.', false) || render();
        if (c.isNew && st.cards.some((x) => x.id === row.id)) return say('Une carte porte déjà cet identifiant.', false) || render();
        const file = fd.get('file');
        if (file && file.size) {
          const path = `${row.id}-${Date.now()}.${(file.name.split('.').pop() || 'png').toLowerCase()}`;
          const up = await S.client.storage.from('cards').upload(path, file, { upsert: true });
          if (up.error) return say("Envoi de l'image impossible : " + up.error.message, false) || render();
          row.image = S.client.storage.from('cards').getPublicUrl(path).data.publicUrl;
        } else if (!c.isNew) row.image = c.image;
        st.editCard = null; await run(() => S.client.from('cards').upsert(row), 'Carte enregistrée.');
      } else if (f.id === 'colform') {
        const name = fd.get('name').trim(); await run(() => S.client.from('collections').insert({ id: slug(name), name, description: fd.get('description') || '', cards_per_pack: +fd.get('cards_per_pack') || 5 }), 'Collection créée (brouillon).');
      } else if (f.id === 'rulesform') {
        const v = {}; ['WIN', 'HAND', 'SLOTS', 'GOLD_MULT'].forEach((k) => { v[k] = Math.max(1, +fd.get(k) || 1); });
        await run(() => S.client.from('settings').upsert({ key: 'rules', value: v }), 'Règles enregistrées.');
      }
    };
    load();
  }
  window.PPAdmin = { mount };
})();
