// Panneau d'administration. Admin : signalements, joueurs, suspension de cartes, journal. Propriétaire : en plus, création des cartes, collections, séries, boutique et règles.
(function () {
  const S = window.PPSupa;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const KINDS = { egg: 'Oeuf', chick: 'Poussin', hen: 'Poule', infiltre: "Pouss'infiltré (sur un Oeuf)", factory: 'Usine', instant: 'Objet : gagne des nuggets', ble: 'Objet : Blé (pose de Poule en plus)' };
  const RARITY = { classique: 'Classique', rare: 'Rare', or: 'Série', speciale: 'Spéciale', nugget: 'Nuggets' };
  const D = window.PPDecks;
  const slug = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const imgOf = (c) => c.image || `assets/cards/${c.id}.png`;

  function mount(root, { me, onBack, onRulesChanged }) {
    const st = { tab: 'cards', msg: '', ok: true, cards: [], cols: [], links: [], players: [], rules: {}, deckR: {}, econ: {}, editCard: null, editSeries: null, series: [], openCol: null, offers: [], reports: [], editOffer: null, pq: '', ppage: 0, hasMore: false, log: [] };
    const isOwner = me.role === 'owner'; const C = (t, o) => window.PPUI.confirm(t, o);
    const say = (m, ok = true) => { st.msg = m; st.ok = ok; };

    async function load() {
      const [c, co, l, p, r, sr] = await Promise.all([
        S.client.from('cards').select('*').order('created_at'), S.client.from('collections').select('*').order('created_at'),
        S.client.from('collection_cards').select('*'), Promise.resolve({ data: [] }), S.client.from('settings').select('*').in('key', ['rules', 'deck', 'economy']), S.client.from('series').select('*').order('sort'),
      ]);
      st.series = sr && !sr.error ? sr.data || [] : [];
      const bad = [c, co, l, p].find((x) => x.error);
      if (bad) { say('Erreur de chargement : ' + bad.error.message, false); }
      st.cards = c.data || []; st.cols = co.data || []; st.links = l.data || [];
      const set = {}; (r.data || []).forEach((x) => { set[x.key] = x.value; });
      st.rules = Object.assign({ WIN: 20, HAND: 5, SLOTS: 4, GOLD_MULT: 3 }, set.rules || {}); st.deckR = D.rules(set.deck); st.econ = D.economy(set.economy);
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
        <div class="row2"><div><label>Rareté</label><select name="rarity">${Object.entries(RARITY).map(([k, n]) => `<option value="${k}" ${(e.rarity || 'classique') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        <div><label>Maximum par deck (vide = pas de limite)</label><input name="max_per_deck" type="number" min="0" value="${esc(e.max_per_deck)}"></div></div>
        <label>Série (vide = aucune)</label><select name="series"><option value="">Aucune</option>${st.series.map((x) => `<option value="${esc(x.id)}" ${e.series === x.id ? 'selected' : ''}>${esc(x.name)} (${x.steal ? 'vole ' + x.steal : '×' + x.multiplier})</option>`).join('')}</select>
        <label>Effet spécial (aucun pour la plupart des cartes)</label><select name="fx"><option value="">Aucun</option><option value="ship" ${e.fx === 'ship' ? 'selected' : ''}>Usine « Navire » : chaque cuisson vaut sa valeur +1 ou −1 (1 chance sur 2)</option><option value="gamble" ${e.fx === 'gamble' ? 'selected' : ''}>Objet « Coffre » : 1 chance sur 2 de +valeur, 1 sur 2 de −valeur nuggets</option></select>
        <label><input type="checkbox" name="spy" style="width:auto" ${e.spy ? 'checked' : ''}> Montre la main adverse à la pose</label>
        <label><input type="checkbox" name="epic" style="width:auto" ${e.epic ? 'checked' : ''}> Compte comme Poule de la série de l'Oeuf dessous (Poul'épique)</label>
        <label><input type="checkbox" name="shop_enabled" style="width:auto" ${e.shop_enabled === false ? '' : 'checked'}> Peut apparaître dans la rotation de la boutique (décoche pour une carte d'événement)</label>
        <label>Image (PNG, format carte)</label><input name="file" type="file" accept="image/png,image/jpeg,image/webp"><p class="note">Image actuelle : ${esc(e.image || 'aucune')}</p>
        <div class="row2"><button class="big" type="submit">Enregistrer</button><button type="button" data-a="cancelcard">Annuler</button></div></form>` : '';
      return `${isOwner ? '<button data-a="newcard">+ Nouvelle carte</button>' : '<p class="note panel">Tu peux suspendre ou réactiver une carte. La création et la modification des cartes sont réservées au propriétaire.</p>'}${isOwner ? form : ''}
        <table><tr><th></th><th>Carte</th><th>Type</th><th>État</th><th></th></tr>${st.cards.map((c) => `<tr><td><img src="${esc(imgOf(c))}" alt=""></td>
        <td><b>${esc(c.name)}</b><br><span class="note">${esc(c.id)}${c.series ? ' · série ' + esc(((st.series.find((x) => x.id === c.series) || {}).name) || c.series) : ''}</span></td><td>${esc(KINDS[c.kind] || c.kind)}<br><span class="note">${esc(window.PPDecks.CATEGORY_LABEL[window.PPDecks.categoryOf(c.kind)] || '')}</span> <span class="tag rar-${esc(c.rarity)}">${esc(RARITY[c.rarity] || c.rarity)}</span></td>
        <td>${c.suspended ? '<span class="tag red">suspendue</span>' : '<span class="tag green">active</span>'}</td>
        <td>${isOwner ? `<button data-editcard="${esc(c.id)}">Modifier</button> ` : ''}<button data-susp="${esc(c.id)}" class="${c.suspended ? '' : 'danger'}">${c.suspended ? 'Réactiver' : 'Suspendre'}</button></td></tr>`).join('')}</table>
        <p class="note">Une carte suspendue est retirée des nouvelles parties (équilibrage). Les parties déjà commencées ne changent pas.</p>`;
    }
    function colsTab() {
      const open = st.cols.find((c) => c.id === st.openCol);
      const rows = open ? st.links.filter((l) => l.collection_id === open.id) : [];
      const free = open ? st.cards.filter((c) => !rows.some((r) => r.card_id === c.id)) : [];
      return `<form class="panel" id="colform"><h2>Nouvelle collection de boosters</h2><div class="row2"><input name="name" placeholder="Nom (ex. Extension Ferme)" required><input name="cards_per_pack" type="number" min="1" max="20" value="5" title="Cartes par booster"></div>
        <input name="description" placeholder="Description" style="margin-top:6px"><button type="submit" style="margin-top:6px">Créer la collection</button></form>
        <table><tr><th>Collection</th><th>Cartes</th><th>Booster</th><th></th></tr>${st.cols.map((c) => `<tr><td><b>${esc(c.name)}</b>${c.is_base ? ' <span class="tag blue">jeu de base</span>' : ''}<br><span class="note">${esc(c.description)}</span></td>
        <td>${st.links.filter((l) => l.collection_id === c.id).length}</td><td>${c.is_base ? '—' : (c.released ? '<span class="tag green">publié</span>' : '<span class="tag">brouillon</span>') + (c.purchasable ? ' <span class="tag blue">en vente</span>' : ' <span class="tag">non vendu</span>') + ` ${c.cards_per_pack}/pack`}</td>
        <td><button data-opencol="${esc(c.id)}">Gérer</button> ${c.is_base ? '' : `<button data-release="${esc(c.id)}">${c.released ? 'Dépublier' : 'Publier'}</button> <button data-sell="${esc(c.id)}">${c.purchasable ? 'Retirer de la vente' : 'Mettre en vente'}</button>`}</td></tr>`).join('')}</table>
        ${open ? `<div class="panel"><h2>${esc(open.name)}</h2><p class="note">${open.is_base ? 'Exemplaires = composition du paquet du jeu de base.' : 'Exemplaires = poids de tirage dans un booster (plus il est grand, plus la carte sort souvent). Les cartes de rareté « Spéciale » ne sortent qu\'en dernière position.'}</p>
        <table><tr><th></th><th>Carte</th><th>Exemplaires</th><th>Rareté</th><th></th></tr>${rows.map((r) => { const c = st.cards.find((x) => x.id === r.card_id) || { id: r.card_id, name: r.card_id };
          return `<tr><td><img src="${esc(imgOf(c))}" alt=""></td><td>${esc(c.name)}${c.suspended ? ' <span class="tag red">suspendue</span>' : ''}</td><td><input type="number" min="0" value="${r.copies}" data-copies="${esc(r.card_id)}" style="width:70px"></td>
          <td><span class="tag rar-${esc(c.rarity)}">${esc(RARITY[c.rarity] || c.rarity)}</span></td><td><button data-rmcard="${esc(r.card_id)}" class="danger">Retirer</button></td></tr>`; }).join('')}</table>
        ${open.is_base ? '' : `<div class="row2"><div><label>Prix du booster (🍗, vide = prix standard)</label><input id="colpn" type="number" min="0" value="${open.price_nuggets == null ? '' : open.price_nuggets}"></div><div><label>Prix en plumes d'or 🪶 (0 = aucune)</label><input id="colpp" type="number" min="0" value="${open.price_plumes || 0}"></div></div><p class="note">Un booster avec des plumes d'or n'est jamais offert : il se paie en plumes seules (🍗 à 0) ou en plumes + nuggets.</p><label>Image du booster (PNG transparent, ratio 403 × 560, idéalement 806 × 1120)</label><input id="colimg" type="file" accept="image/png,image/webp,image/jpeg"><p class="note">Image actuelle : ${esc(open.image || `assets/boosters/${open.id}.png (par défaut)`)}</p>`}<div class="row2" style="margin-top:8px"><select id="addcard">${free.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select><button data-a="addcard" ${free.length ? '' : 'disabled'}>Ajouter à la collection</button><button class="big" data-a="savecol">Enregistrer</button></div></div>` : ''}`;
    }
    const dt = (iso) => { if (!iso) return ''; const d = new Date(iso); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
    function shopTab() {
      const e = st.editOffer;
      const bundleTxt = e && e.bundle && e.bundle.cards ? Object.entries(e.bundle.cards).map(([k, n]) => `${k}:${n}`).join(', ') : '';
      const form = e ? `<form class="panel" id="offerform"><h2>${e.id ? 'Modifier l\'offre' : 'Nouvelle offre'}</h2>
        <label>Type</label><select name="kind"><option value="card" ${e.kind !== 'bundle' ? 'selected' : ''}>Une carte (promo, exclusivité, événement)</option><option value="bundle" ${e.kind === 'bundle' ? 'selected' : ''}>Un lot (cartes et/ou boosters)</option></select>
        <label>Titre</label><input name="title" required maxlength="60" value="${esc(e.title)}">
        <label>Description</label><input name="description" maxlength="200" value="${esc(e.description)}">
        <label>Carte (type « une carte »)</label><select name="card_id"><option value="">—</option>${st.cards.map((c) => `<option value="${esc(c.id)}" ${e.card_id === c.id ? 'selected' : ''}>${esc(c.name)} (${esc(RARITY[c.rarity] || c.rarity)})</option>`).join('')}</select>
        <label>Contenu du lot : identifiant:quantité, séparés par des virgules (ex. poule:2, oeuf:3)</label><input name="bundle_cards" value="${esc(bundleTxt)}">
        <label>Boosters offerts dans le lot</label><input name="bundle_boosters" type="number" min="0" max="20" value="${esc((e.bundle && e.bundle.boosters) || 0)}">
        <div class="row2"><div><label>Prix (nuggets 🍗)</label><input name="price" type="number" min="0" required value="${esc(e.price)}"></div><div><label>Prix (plumes d'or 🪶)</label><input name="price_plumes" type="number" min="0" value="${esc(e.price_plumes || 0)}"></div><div><label>Ancien prix (promo, facultatif)</label><input name="original_price" type="number" min="0" value="${esc(e.original_price)}"></div><div><label>Limite par joueur (facultatif)</label><input name="limit_per_user" type="number" min="1" value="${esc(e.limit_per_user)}"></div></div>
        <div class="row2"><div><label>Début</label><input name="starts_at" type="datetime-local" value="${dt(e.starts_at)}"></div><div><label>Fin (vide = sans fin)</label><input name="ends_at" type="datetime-local" value="${dt(e.ends_at)}"></div></div>
        <label><input type="checkbox" name="active" style="width:auto" ${e.active === false ? '' : 'checked'}> Offre active</label>
        <div class="row2"><button class="big" type="submit">Enregistrer</button><button type="button" data-a="canceloffer">Annuler</button></div></form>` : '';
      const now = Date.now();
      const status = (o) => !o.active ? '<span class="tag">désactivée</span>' : new Date(o.starts_at).getTime() > now ? '<span class="tag blue">à venir</span>' : o.ends_at && new Date(o.ends_at).getTime() <= now ? '<span class="tag red">terminée</span>' : '<span class="tag green">en cours</span>';
      return `<p class="note">La boutique propose chaque jour 2 cartes classiques et 2 rares, et chaque semaine 1 carte spéciale (automatique, selon les prix des règles). Ici : promos, lots et cartes d'événement avec dates de début et de fin.</p><button data-a="newoffer">+ Nouvelle offre</button>${form}
        <table><tr><th>Offre</th><th>Prix</th><th>Période</th><th>État</th><th></th></tr>${st.offers.map((o) => `<tr><td><b>${esc(o.title)}</b><br><span class="note">${o.kind === 'bundle' ? 'lot' : esc(o.card_id)}</span></td><td>${o.original_price ? `<s>${o.original_price}</s> ` : ''}${o.price} 🍗${o.price_plumes ? ` + ${o.price_plumes} 🪶` : ''}</td>
        <td class="note">${new Date(o.starts_at).toLocaleString('fr-FR')}<br>${o.ends_at ? '→ ' + new Date(o.ends_at).toLocaleString('fr-FR') : 'sans fin'}</td><td>${status(o)}</td><td><button data-editoffer="${o.id}">Modifier</button> <button class="danger" data-deloffer="${o.id}">Supprimer</button></td></tr>`).join('') || '<tr><td colspan="5" class="note">Aucune offre.</td></tr>'}</table>`;
    }
    function reportsTab() {
      const R = { pseudo: 'Pseudo inapproprié', triche: 'Triche', harcelement: 'Harcèlement', autre: 'Autre' };
      return `<table><tr><th>Date</th><th>Signalé</th><th>Raison</th><th>Par</th><th></th></tr>${st.reports.map((r) => `<tr><td>${new Date(r.created_at).toLocaleDateString('fr-FR')}</td><td><b>${esc(r.reported_name)}</b></td><td>${esc(R[r.reason] || r.reason)}<br><span class="note">${esc(r.details)}</span></td><td>${esc(r.reporter_name)}</td>
        <td>${r.status === 'open' ? `<button data-resolve="${r.id}">Traité</button> <button class="danger" data-ban="${r.reported}" data-to="1">Suspendre le joueur</button>` : '<span class="tag green">traité</span>'}</td></tr>`).join('') || '<tr><td colspan="5" class="note">Aucun signalement.</td></tr>'}</table>`;
    }
    const roleTag = (r) => (r === 'owner' ? '<span class="tag blue">propriétaire</span>' : r === 'admin' ? '<span class="tag blue">admin</span>' : 'joueur');
    function playersTab() {
      return `<form class="row2" id="pform"><input id="pq" placeholder="Code ami ou pseudo" value="${esc(st.pq)}" autocomplete="off"><button class="big" type="submit">Chercher</button></form>
        <table><tr><th>Joueur</th><th>Rôle</th><th>État</th><th>Inscrit le</th><th></th></tr>${st.players.map((p) => { const self = p.id === me.id; const prot = p.role === 'owner' || (p.role === 'admin' && !isOwner);
        return `<tr><td><b>${esc(p.username)}</b>${self ? ' (toi)' : ''}<br><span class="note">${esc(p.friend_code)}</span></td><td>${roleTag(p.role)}</td><td>${p.suspended ? '<span class="tag red">suspendu</span>' : '<span class="tag green">actif</span>'}</td>
        <td>${new Date(p.created_at).toLocaleDateString('fr-FR')}</td><td>${self ? '' : `${prot ? '' : `<button data-ban="${p.id}" data-to="${p.suspended ? 0 : 1}" class="${p.suspended ? '' : 'danger'}">${p.suspended ? 'Réactiver' : 'Suspendre'}</button> `}${p.role === 'owner' ? '' : `<button data-resetname="${p.id}">Réinitialiser le pseudo</button> `}${isOwner && p.role !== 'owner' ? `<button data-role="${p.id}" data-to="${p.role === 'admin' ? 'player' : 'admin'}">${p.role === 'admin' ? 'Retirer admin' : 'Rendre admin'}</button>` : ''}`}</td></tr>`; }).join('') || '<tr><td colspan="5" class="note">Aucun joueur.</td></tr>'}</table>
        <div class="row2"><button data-a="pprev" ${st.ppage ? '' : 'disabled'}>‹ Précédents</button><button data-a="pnext" ${st.hasMore ? '' : 'disabled'}>Suivants ›</button></div>
        <p class="note">Les pseudos peuvent se ressembler : le code ami identifie sans ambiguïté. ${isOwner ? 'Seul le propriétaire (toi) nomme ou retire les admins.' : 'Seul le propriétaire peut nommer ou retirer un admin.'} Suspendre un compte l'empêche de se connecter et met fin à ses parties en cours.</p>`;
    }
    function logTab() {
      return `<table><tr><th>Date</th><th>Qui</th><th>Action</th><th>Sur</th></tr>${st.log.map((l) => `<tr><td class="note">${new Date(l.created_at).toLocaleString('fr-FR')}</td><td>${esc(l.actor_name)}</td><td>${esc(l.action)}${l.details && Object.keys(l.details).length ? `<br><span class="note">${esc(JSON.stringify(l.details))}</span>` : ''}</td><td>${esc(l.target_name)}</td></tr>`).join('') || '<tr><td colspan="4" class="note">Rien pour l\'instant.</td></tr>'}</table><p class="note">Les 100 dernières actions d'administration.</p>`;
    }
    async function loadPlayers() { const r = await S.callMatch({ op: 'admin_players', q: st.pq, page: st.ppage }); if (r.ok) { st.players = r.players || []; st.hasMore = !!r.has_more; } else say(r.error || 'Chargement impossible.', false); render(); }
    async function loadLog() { const { data, error } = await S.client.from('admin_log').select('*').order('created_at', { ascending: false }).limit(100); if (error) say(error.message, false); else st.log = data || []; render(); }
    function seriesTab() {
      const e = st.editSeries;
      const form = e ? `<form class="panel" id="seriesform"><h2>${e.isNew ? 'Nouvelle série' : 'Modifier ' + esc(e.name)}</h2>
        <label>Nom</label><input name="name" required maxlength="30" value="${esc(e.name)}">
        <label>Bonus : multiplicateur de la Poule quand l'Oeuf, le Poussin et la Poule sont de cette série</label><input name="multiplier" type="number" min="1" max="20" required value="${esc(e.multiplier)}">
        <label>Vol : nuggets pris à l'adversaire à la cuisson d'une Poule de série complète, à la place du gain de l'usine (0 = aucun vol)</label><input name="steal" type="number" min="0" max="20" value="${esc(e.steal || 0)}">
        <label>Description</label><input name="description" maxlength="200" value="${esc(e.description)}">
        <div class="row2"><button class="big" type="submit">Enregistrer</button><button type="button" data-a="cancelseries">Annuler</button></div></form>` : '';
      const count = (id) => st.cards.filter((c) => c.series === id).length;
      return `<p class="note">Une série regroupe des cartes qui se jouent ensemble (comme l'Or). Crée la série ici, puis rattache les cartes depuis l'onglet Cartes : aucune modification du code n'est nécessaire.</p><button data-a="newseries">+ Nouvelle série</button>${form}
        <table><tr><th>Série</th><th>Bonus</th><th>Cartes</th><th></th></tr>${st.series.map((x) => `<tr><td><b>${esc(x.name)}</b><br><span class="note">${esc(x.id)}</span></td><td>${x.steal ? 'vole ' + x.steal : '×' + x.multiplier}</td><td>${count(x.id)}</td>
        <td><button data-editseries="${esc(x.id)}">Modifier</button> ${count(x.id) ? '' : `<button class="danger" data-delseries="${esc(x.id)}">Supprimer</button>`}</td></tr>`).join('') || '<tr><td colspan="4" class="note">Aucune série.</td></tr>'}</table>`;
    }
    function rulesTab() {
      const r = st.rules, dk = st.deckR, ec = st.econ;
      const f = (n, l, v, extra) => `<div><label>${l}</label><input type="number" name="${n}" value="${esc(v)}" ${extra || 'min="0"'}></div>`;
      return `<form class="panel" id="rulesform"><h2>Règles de la partie</h2><div class="row2">${f('WIN', 'Nuggets pour gagner', r.WIN, 'min="1"')}${f('HAND', 'Taille de la main', r.HAND, 'min="1"')}${f('SLOTS', 'Emplacements par joueur', r.SLOTS, 'min="1"')}</div><p class="note">Le bonus des suites (Or…) se règle dans l'onglet Séries.</p>
        <h2>Deck des joueurs</h2><div class="row2">${f('SIZE', 'Cartes dans le deck', dk.SIZE, 'min="1"')}${f('MIN_egg', 'Minimum oeufs', dk.MIN.egg)}${f('MIN_chick', 'Minimum poussins', dk.MIN.chick)}${f('MIN_hen', 'Minimum poules', dk.MIN.hen)}${f('MIN_factory', 'Minimum usines', dk.MIN.factory)}${f('MIN_GRAY_FACTORY', 'Minimum usines grises', dk.MIN_GRAY_FACTORY)}</div>
        <div class="row2">${Object.keys(RARITY).filter((k) => k !== 'classique').map((k) => f('CAP_' + k, 'Maximum ' + RARITY[k], dk.CAPS[k])).join('')}</div>
        <div class="row2">${['classique', 'rare', 'or', 'speciale'].map((k) => f('OBJ_' + k, 'Objets ' + RARITY[k].toLowerCase() + 's par deck', dk.OBJECT_CAPS[k])).join('')}</div>
        <h2>Nuggets et boosters</h2><div class="row2">${f('BOOSTER_PRICE', 'Prix du booster (nuggets)', ec.BOOSTER_PRICE, 'min="1"')}${f('SPECIAL_PCT', 'Chance de carte spéciale (%)', Math.round(ec.SPECIAL_CHANCE * 100), 'min="0" max="100"')}${f('DAILY_CAP', 'Nuggets 🍗 par jour qui vont dans la réserve (le reste compte pour le classement)', ec.DAILY_CAP, 'min="0"')}</div>
        <h2>Plumes d'or 🪶</h2><div class="row2">${f('PL_WIN', 'Plumes par victoire', ec.PLUMES.PER_WIN, 'min="0" max="10"')}${f('PL_CAP', 'Maximum de plumes par jour', ec.PLUMES.DAILY_CAP, 'min="0" max="50"')}${f('PL_TURNS', 'Tours minimum pour gagner une plume', ec.PLUMES.MIN_TURNS, 'min="0"')}</div>
        <div class="row2">${Object.keys(RARITY).map((k) => f('REC_' + k, 'Recyclage ' + RARITY[k], ec.RECYCLE[k])).join('')}</div>
        <h2>Boutique</h2><div class="row2">${Object.keys(RARITY).map((k) => f('SHOP_' + k, 'Prix carte ' + RARITY[k], ec.SHOP[k])).join('')}</div>
        <div class="row2">${Object.keys(RARITY).map((k) => f('SHOPPL_' + k, 'Plumes carte ' + RARITY[k], ec.SHOP_PLUMES[k], 'min="0" max="1000"')).join('')}</div>
        <div class="row2">${f('DAILY_CLASSIQUE', 'Cartes classiques du jour', ec.SHOP.DAILY_CLASSIQUE)}${f('DAILY_RARE', 'Cartes rares du jour', ec.SHOP.DAILY_RARE)}${f('DAILY_LIMIT', 'Achats max par carte du jour', ec.SHOP.DAILY_LIMIT, 'min="1"')}</div>
        <button class="big" type="submit" style="margin-top:8px">Enregistrer</button><p class="note">Les règles de partie s'appliquent aux nouvelles parties. Les règles de deck s'appliquent à l'enregistrement et au lancement d'une partie.</p></form>`;
    }
    function render() {
      const ALL = { reports: `Signalements${st.reports.filter((r) => r.status === 'open').length ? ' (' + st.reports.filter((r) => r.status === 'open').length + ')' : ''}`, players: 'Joueurs', cards: 'Cartes', log: 'Journal', cols: 'Collections', series: 'Séries', shop: 'Boutique', rules: 'Règles' };
      const T = Object.fromEntries(Object.entries(ALL).filter(([k]) => isOwner || ['reports', 'players', 'cards', 'log'].includes(k)));   // l'admin modère ; le propriétaire crée et règle
      if (!T[st.tab]) st.tab = 'cards';
      root.innerHTML = `<div class="page wide"><button class="ghost" data-a="back" style="align-self:flex-start">‹ Menu</button><h1>Administration</h1>
        <div class="tabs scroll">${Object.entries(T).map(([k, n]) => `<button data-tab="${k}" class="${st.tab === k ? 'active' : ''}">${n}</button>`).join('')}</div>
        <p class="${st.ok ? 'okmsg' : 'err'}">${esc(st.msg)}</p>${{ cards: cardsTab, cols: colsTab, series: seriesTab, shop: shopTab, reports: reportsTab, players: playersTab, log: logTab, rules: rulesTab }[st.tab]().replace(/<table>/g, '<div class="tablewrap"><table>').replace(/<\/table>/g, '</table></div>')}</div>`;
      root.querySelectorAll('.tablewrap table').forEach((t) => { const hs = [...t.rows[0].cells].map((h) => h.textContent.trim()); [...t.rows].slice(1).forEach((r) => [...r.cells].forEach((c, i) => { if (hs[i]) c.dataset.label = hs[i]; })); });   // étiquettes des colonnes pour l'affichage mobile
    }
    async function loadShop() { const r = await S.callMatch({ op: 'admin_offers' }); if (r.ok) st.offers = r.offers; else say(r.error || 'Chargement impossible.', false); render(); }
    async function loadReports() { const r = await S.callMatch({ op: 'admin_reports' }); if (r.ok) st.reports = r.reports; else say(r.error || 'Chargement impossible.', false); render(); }
    async function run(fn, okMsg) {
      const r = await fn(); if (r && r.error) say(typeof r.error === 'string' ? r.error : r.error.message, false); else { say(okMsg || 'Enregistré.'); onRulesChanged && onRulesChanged(); }
      await load();
    }

    root.onclick = async (e) => {
      const t = e.target.closest('button'); if (!t) return;
      const d = t.dataset;
      if (d.tab) { st.tab = d.tab; st.msg = ''; render(); if (d.tab === 'shop') loadShop(); if (d.tab === 'reports') loadReports(); if (d.tab === 'players') loadPlayers(); if (d.tab === 'log') loadLog(); }
      else if (d.a === 'pprev') { st.ppage = Math.max(0, st.ppage - 1); await loadPlayers(); }
      else if (d.a === 'pnext') { st.ppage++; await loadPlayers(); }
      else if (d.resetname) { if (!(await C('Réinitialiser le pseudo de ce joueur ? (il pourra le rechanger tout de suite)', { ok: 'Réinitialiser' }))) return; const r = await S.callMatch({ op: 'reset_username', user_id: d.resetname }); say(r.ok ? `Pseudo remplacé par ${r.username}.` : r.error, !!r.ok); await loadPlayers(); }
      else if (d.a === 'newseries') { st.editSeries = { isNew: true, name: '', multiplier: 3, description: '' }; render(); }
      else if (d.a === 'cancelseries') { st.editSeries = null; render(); }
      else if (d.editseries) { st.editSeries = { ...st.series.find((x) => x.id === d.editseries) }; render(); }
      else if (d.delseries) { if (!(await C('Supprimer cette série ?', { ok: 'Supprimer', danger: true }))) return; await run(() => S.client.from('series').delete().eq('id', d.delseries), 'Série supprimée.'); }
      else if (d.a === 'newoffer') { st.editOffer = { kind: 'card', title: '', description: '', price: 50, active: true }; render(); }
      else if (d.a === 'canceloffer') { st.editOffer = null; render(); }
      else if (d.editoffer) { st.editOffer = { ...st.offers.find((o) => String(o.id) === d.editoffer) }; render(); }
      else if (d.deloffer) { if (!(await C('Supprimer cette offre ?', { ok: 'Supprimer', danger: true }))) return; const r = await S.callMatch({ op: 'admin_offers', action: 'delete', id: +d.deloffer }); say(r.ok ? 'Offre supprimée.' : r.error, !!r.ok); await loadShop(); }
      else if (d.resolve) { const r = await S.callMatch({ op: 'admin_reports', action: 'resolve', id: +d.resolve }); say(r.ok ? 'Signalement traité.' : r.error, !!r.ok); await loadReports(); }
      else if (d.a === 'back') onBack();
      else if (d.a === 'newcard') { st.editCard = { isNew: true, name: '', kind: 'egg', text: '', gold: false, spy: false, epic: false, rarity: 'classique' }; render(); }
      else if (d.a === 'cancelcard') { st.editCard = null; render(); }
      else if (d.editcard) { st.editCard = { ...st.cards.find((c) => c.id === d.editcard) }; render(); }
      else if (d.susp) { const c = st.cards.find((x) => x.id === d.susp); await run(() => S.callMatch({ op: 'admin_card_suspend', card_id: c.id, suspended: !c.suspended }), c.suspended ? 'Carte réactivée.' : 'Carte suspendue.'); }
      else if (d.opencol) { st.openCol = d.opencol; render(); }
      else if (d.release) { const c = st.cols.find((x) => x.id === d.release); await run(() => S.client.from('collections').update({ released: !c.released }).eq('id', c.id), c.released ? 'Collection dépubliée.' : 'Collection publiée.'); }
      else if (d.sell) { const c = st.cols.find((x) => x.id === d.sell); await run(() => S.client.from('collections').update({ purchasable: !c.purchasable }).eq('id', c.id), c.purchasable ? 'Retirée de la vente.' : 'Mise en vente.'); }
      else if (d.rmcard) { await run(() => S.client.from('collection_cards').delete().eq('collection_id', st.openCol).eq('card_id', d.rmcard), 'Carte retirée.'); }
      else if (d.a === 'addcard') { const id = root.querySelector('#addcard').value; await run(() => S.client.from('collection_cards').insert({ collection_id: st.openCol, card_id: id, copies: 1 }), 'Carte ajoutée.'); }
      else if (d.a === 'savecol') {
        const upd = [...root.querySelectorAll('[data-copies]')].map((i) => ({ collection_id: st.openCol, card_id: i.dataset.copies, copies: Math.max(0, +i.value || 0) }));
        const open = st.cols.find((c) => c.id === st.openCol); const price = {};
        if (open && !open.is_base) { const pn = root.querySelector('#colpn').value; price.price_nuggets = pn === '' ? null : Math.max(0, Math.round(+pn)); price.price_plumes = Math.max(0, Math.round(+root.querySelector('#colpp').value || 0)); }
        const imgF = root.querySelector('#colimg');
        if (open && !open.is_base && imgF && imgF.files && imgF.files[0]) {
          const file = imgF.files[0]; const path = `boosters/${open.id}-${Date.now()}.${(file.name.split('.').pop() || 'png').toLowerCase()}`;
          const up = await S.client.storage.from('cards').upload(path, file, { upsert: true });
          if (up.error) { say("Envoi de l'image impossible : " + up.error.message, false); return render(); }
          price.image = S.client.storage.from('cards').getPublicUrl(path).data.publicUrl;
        }
        await run(async () => { const r1 = await S.client.from('collection_cards').upsert(upd); if (r1.error) return r1; return Object.keys(price).length ? S.client.from('collections').update(price).eq('id', st.openCol) : r1; }, 'Collection enregistrée.');
      }
      else if (d.ban) {
        if (!(await C(d.to === '1' ? 'Suspendre ce compte ?' : 'Réactiver ce compte ?'))) return;
        const rb = await S.callMatch({ op: 'ban', user_id: d.ban, banned: d.to === '1' }); say(rb.ok ? (d.to === '1' ? 'Compte suspendu.' : 'Compte réactivé.') : rb.error, !!rb.ok); if (st.tab === 'players') await loadPlayers(); else await loadReports();
      }
      else if (d.role) { if (!(await C(d.to === 'admin' ? 'Donner les droits administrateur à ce compte ?' : 'Retirer les droits administrateur ?'))) return; const rr = await S.callMatch({ op: 'set_role', user_id: d.role, role: d.to }); say(rr.ok ? 'Rôle modifié.' : rr.error, !!rr.ok); await loadPlayers(); }
    };
    root.onsubmit = async (e) => {
      e.preventDefault(); const f = e.target; const fd = new FormData(f);
      if (f.id === 'pform') { st.pq = root.querySelector('#pq').value.trim(); st.ppage = 0; return loadPlayers(); }
      if (f.id === 'offerform') {
        const n = (k) => (fd.get(k) === '' || fd.get(k) == null ? null : +fd.get(k));
        const bundle = { cards: {}, boosters: n('bundle_boosters') || 0 };
        for (const part of String(fd.get('bundle_cards') || '').split(',').map((x) => x.trim()).filter(Boolean)) { const [id, q] = part.split(':').map((x) => x.trim()); bundle.cards[id] = q === undefined ? 1 : +q; }
        const iso = (k) => (fd.get(k) ? new Date(fd.get(k)).toISOString() : null);
        const offer = { id: st.editOffer.id, kind: fd.get('kind'), title: fd.get('title'), description: fd.get('description'), card_id: fd.get('card_id') || null, bundle, price: n('price'), price_plumes: n('price_plumes') || 0, original_price: n('original_price'), limit_per_user: n('limit_per_user'), starts_at: iso('starts_at'), ends_at: iso('ends_at'), active: fd.has('active') };
        const r = await S.callMatch({ op: 'admin_offers', action: 'save', offer });
        if (r.ok) { st.editOffer = null; say('Offre enregistrée.'); } else say(r.error || 'Enregistrement impossible.', false);
        return loadShop();
      }
      if (f.id === 'seriesform') {
        const c = st.editSeries; const name = fd.get('name').trim(); const id = c.isNew ? slug(name) : c.id; if (!id) return say('Nom invalide.', false) || render();
        if (c.isNew && st.series.some((x) => x.id === id)) return say('Une série porte déjà ce nom.', false) || render();
        const row = { id, name, multiplier: Math.min(20, Math.max(1, Math.round(+fd.get('multiplier')) || 3)), steal: Math.min(20, Math.max(0, Math.round(+fd.get('steal')) || 0)), description: fd.get('description') || '', sort: c.isNew ? st.series.length + 1 : c.sort || 0 };
        st.editSeries = null; return run(() => S.client.from('series').upsert(row), 'Série enregistrée.');
      }
      if (f.id === 'cardform') {
        const c = st.editCard; const num = (k) => (fd.get(k) === '' || fd.get(k) == null ? null : +fd.get(k));
        { const k = fd.get('kind'), x = fd.get('fx'); if ((x === 'ship' && k !== 'factory') || (x === 'gamble' && k !== 'instant')) { say(x === 'ship' ? "L'effet « Navire » ne marche que sur une carte de type Usine." : "L'effet « Coffre » ne marche que sur un objet qui donne des nuggets.", false); return render(); } }
        const row = { name: fd.get('name').trim(), kind: fd.get('kind'), text: fd.get('text'), value: num('value'), on_play: num('on_play'), series: fd.get('series') || null, gold: fd.get('series') === 'or', spy: fd.has('spy'), epic: fd.has('epic'), rarity: fd.get('rarity'), fx: fd.get('fx') || null, max_per_deck: num('max_per_deck'), shop_enabled: fd.has('shop_enabled') };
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
        const g = (k, min) => Math.max(min === undefined ? 0 : min, Math.round(+fd.get(k)) || 0);
        const rules = { WIN: g('WIN', 1), HAND: g('HAND', 1), SLOTS: g('SLOTS', 1) };
        const deck = { SIZE: g('SIZE', 1), MIN: { egg: g('MIN_egg'), chick: g('MIN_chick'), hen: g('MIN_hen'), factory: g('MIN_factory') }, MIN_GRAY_FACTORY: g('MIN_GRAY_FACTORY'), CAPS: {}, OBJECT_CAPS: {} };
        ['classique', 'rare', 'or', 'speciale'].forEach((k) => { deck.OBJECT_CAPS[k] = g('OBJ_' + k); });
        Object.keys(RARITY).filter((k) => k !== 'classique').forEach((k) => { deck.CAPS[k] = g('CAP_' + k); });
        const econ = { BOOSTER_PRICE: g('BOOSTER_PRICE', 1), SPECIAL_CHANCE: Math.min(100, g('SPECIAL_PCT')) / 100, DAILY_CAP: g('DAILY_CAP'), PLUMES: { PER_WIN: g('PL_WIN'), DAILY_CAP: g('PL_CAP'), MIN_TURNS: g('PL_TURNS') }, SHOP_PLUMES: {}, RECYCLE: {}, SHOP: { DAILY_CLASSIQUE: g('DAILY_CLASSIQUE'), DAILY_RARE: g('DAILY_RARE'), DAILY_LIMIT: g('DAILY_LIMIT', 1) } };
        Object.keys(RARITY).forEach((k) => { econ.RECYCLE[k] = g('REC_' + k); econ.SHOP[k] = g('SHOP_' + k); econ.SHOP_PLUMES[k] = g('SHOPPL_' + k); });
        let r = await S.callMatch({ op: 'admin_rules', rules, deck, economy: econ });
        if (!r.ok && r.needs_confirm) { if (!(await C(`${r.invalid} deck(s) de joueurs deviendraient invalides avec ces règles (ils ne pourraient plus jouer en ligne avant de les corriger).\nEnregistrer quand même ?`, { ok: 'Enregistrer', danger: true }))) return; r = await S.callMatch({ op: 'admin_rules', rules, deck, economy: econ, confirm: true }); }
        say(r.ok ? 'Réglages enregistrés.' : r.error, !!r.ok); if (r.ok) onRulesChanged && onRulesChanged(); await load();
      }
    };
    load();
  }
  window.PPAdmin = { mount };
})();
