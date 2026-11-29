// Écran « Collection et boosters » : construire son deck, voir ses cartes, recycler les doubles, ouvrir des boosters.
(function () {
  const S = window.PPSupa, D = window.PPDecks;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const imgOf = (c) => c.image || `assets/cards/${c.id}.png`;
  const KIND_ORDER = { egg: 0, chick: 1, infiltre: 2, hen: 3, factory: 4, instant: 5, ble: 6 };
  const RAR_ORDER = { classique: 0, rare: 1, or: 2, speciale: 3, nugget: 4 };
  const tagOf = (r) => `<span class="tag rar-${esc(r)}">${esc(D.RARITY_LABEL[r] || r)}</span>`;

  function mount(root, { me, onBack, onChanged, onShop, tab }) {
    const st = { slot: 1, drafts: {}, get draft() { return this.drafts[this.slot] || (this.drafts[this.slot] = {}); }, set draft(v) { this.drafts[this.slot] = v; }, tab: tab || 'deck', colF: 'all', rarF: 'all', catF: 'all', serF: 'all', ownF: 'all', q: '', sheet: false, sort: { deck: { by: 'kind', dir: 'asc' }, collection: { by: 'rarity', dir: 'desc' } }, sel: null, data: null, msg: '', ok: true, busy: false, reveal: null };
    const say = (m, ok = true) => { st.msg = m; st.ok = ok; };
    const cardsMap = () => Object.fromEntries(st.data.cards.map((c) => [c.id, c]));
    const baseCopies = () => { const base = st.data.collections.find((c) => c.is_base); const o = {}; st.data.links.filter((l) => base && l.collection_id === base.id).forEach((l) => { o[l.card_id] = l.copies; }); return o; };
    const sameDeck = (a, b) => { const k = new Set([...Object.keys(a), ...Object.keys(b)]); for (const i of k) if ((a[i] || 0) !== (b[i] || 0)) return false; return true; };

    async function load(keepDraft) {
      try { st.data = await S.loadCollection(me.id); } catch (e) { say('Chargement impossible : ' + e.message, false); st.data = st.data || null; }
      if (st.data) {
        if (!keepDraft) { st.drafts = {}; st.data.decks.forEach((d) => { st.drafts[d.slot] = Object.assign({}, d.cards); }); if (!st.touched) st.slot = st.data.active; }
        else st.data.decks.forEach((d) => { if (!st.drafts[d.slot]) st.drafts[d.slot] = Object.assign({}, d.cards); });
      }
      render();
    }
    // ---------- filtres et tri : une seule barre pour les deux onglets ----------
    const SORTS = { kind: 'Type de carte', rarity: 'Rareté', name: 'Nom', qty: 'Quantité possédée' };
    const norm = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    function applyFilters(cards, tab) {
      const owned = st.data.owned; const q = norm(st.q.trim()); const colSet = st.colF !== 'all' ? new Set(st.data.links.filter((l) => l.collection_id === st.colF && l.copies > 0).map((l) => l.card_id)) : null;
      let out = cards.filter((c) => (!colSet || colSet.has(c.id)) && (st.rarF === 'all' || c.rarity === st.rarF) && (st.catF === 'all' || D.categoryOf(c.kind) === st.catF) && (st.serF === 'all' || (c.series || 'none') === st.serF) && (!q || norm(c.name).includes(q) || norm(c.text).includes(q)));
      if (tab === 'collection') out = out.filter((c) => st.ownF === 'all' || (st.ownF === 'owned') === ((owned[c.id] || 0) > 0));
      const s = st.sort[tab], m = s.dir === 'asc' ? 1 : -1, o = st.data.owned;
      const base = { kind: (a, b) => (KIND_ORDER[a.kind] - KIND_ORDER[b.kind]) || (RAR_ORDER[a.rarity] - RAR_ORDER[b.rarity]), rarity: (a, b) => RAR_ORDER[a.rarity] - RAR_ORDER[b.rarity], name: () => 0, qty: (a, b) => (o[a.id] || 0) - (o[b.id] || 0) }[s.by];
      return out.sort((a, b) => m * (base(a, b) || 0) || a.name.localeCompare(b.name));
    }
    function activeFilters() {
      const serN = (id) => (id === 'none' ? 'Sans série' : ((st.data.series || []).find((x) => x.id === id) || {}).name || id);
      const a = [];
      if (st.colF !== 'all') a.push(['col', (st.data.collections.find((c) => c.id === st.colF) || {}).name || st.colF]);
      if (st.rarF !== 'all') a.push(['rar', D.RARITY_LABEL[st.rarF] || st.rarF]);
      if (st.catF !== 'all') a.push(['cat', D.CATEGORY_LABEL[st.catF] || st.catF]);
      if (st.serF !== 'all') a.push(['ser', serN(st.serF)]);
      if (st.tab === 'collection' && st.ownF !== 'all') a.push(['own', st.ownF === 'owned' ? 'Possédées' : 'Manquantes']);
      return a;
    }
    function filterBar(tab) {
      const s = st.sort[tab], act = activeFilters();
      return `<div class="filterbar"><input id="q" type="search" placeholder="Chercher une carte…" value="${esc(st.q)}" autocomplete="off">
        <button class="filterbtn${act.length ? ' on' : ''}" data-a="sheet" aria-haspopup="dialog">Filtres${act.length ? ` <b>${act.length}</b>` : ''}</button>
        <select id="sortby" aria-label="Trier par">${Object.entries(SORTS).map(([k, n]) => `<option value="${k}"${s.by === k ? ' selected' : ''}>${n}</option>`).join('')}</select>
        <button class="dirbtn" data-a="dir" aria-label="${s.dir === 'asc' ? 'Ordre croissant' : 'Ordre décroissant'}" title="Inverser l'ordre">${s.dir === 'asc' ? '↑' : '↓'}</button></div>
        ${act.length ? `<div class="pills">${act.map(([k, l]) => `<button class="pill-f" data-clear="${k}">${esc(l)} ✕</button>`).join('')}<button class="pill-f clear" data-clear="all">Tout effacer</button></div>` : ''}`;
    }
    function sheetHtml() {
      if (!st.sheet) return '';
      const cols = st.data.collections.filter((c) => c.is_base || c.released); const seriesList = st.data.series || [];
      const chip = (attr, val, label, on) => `<button class="chip${on ? ' on' : ''}" data-${attr}="${esc(val)}">${esc(label)}</button>`;
      const grp = (title, chips) => `<div class="fgroup"><h3>${title}</h3><div class="chips">${chips}</div></div>`;
      return `<div class="overlay sheet-overlay" data-a="closesheet"><div class="sheet" role="dialog" aria-label="Filtres"><div class="sheet-head"><h2>Filtres</h2><button class="ghost" data-a="closesheet">Fermer</button></div>
        ${grp('Collection', [['all', 'Toutes']].concat(cols.map((c) => [c.id, c.name])).map(([v, l]) => chip('col', v, l, st.colF === v)).join(''))}
        ${grp('Rareté', [['all', 'Toutes']].concat(Object.keys(RAR_ORDER).map((r) => [r, D.RARITY_LABEL[r] || r])).map(([v, l]) => chip('rar', v, l, st.rarF === v)).join(''))}
        ${grp('Catégorie', [['all', 'Toutes']].concat(Object.entries(D.CATEGORY_LABEL)).map(([v, l]) => chip('cat', v, l, st.catF === v)).join(''))}
        ${seriesList.length ? grp('Série', [['all', 'Toutes']].concat(seriesList.map((x) => [x.id, x.name]), [['none', 'Sans série']]).map(([v, l]) => chip('ser', v, l, st.serF === v)).join('')) : ''}
        ${st.tab === 'collection' ? grp('Possession', [['all', 'Toutes'], ['owned', 'Possédées'], ['missing', 'Manquantes']].map(([v, l]) => chip('own', v, l, st.ownF === v)).join('')) : ''}
        <div class="row2"><button data-clear="all">Tout effacer</button><button class="big" data-a="closesheet">Voir les cartes</button></div></div></div>`;
    }
    const dirty = () => { if (!st.data) return false; const s = st.data.decks.find((d) => d.slot === st.slot); return !!s && !sameDeck(st.draft, s.cards); };

    function header() {
      const p = st.data.profile || {};
      return `<div class="panel row2"><span>🍗 <b>${p.nuggets || 0}</b> · 🪶 <b>${p.plumes || 0}</b></span><span>🎁 <b>${Object.values(st.data.boosters || {}).reduce((s, n) => s + n, 0)}</b> booster${Object.values(st.data.boosters || {}).reduce((s, n) => s + n, 0) > 1 ? 's' : ''}</span></div>`;
    }
    function deckTab() {
      const map = cardsMap(), r = st.data.deckRules, owned = st.data.owned;
      const res = D.validateDeck(st.draft, map, owned, r), k = D.countDeck(st.draft, map);
      const chk = (ok, label) => `<li class="${ok ? 'good' : 'bad'}">${ok ? '✔' : '✖'} ${label}</li>`;
      const fl = applyFilters(st.data.cards.filter((c) => (owned[c.id] || 0) > 0), 'deck');
      const list = fl.map((c) => {
        const n = st.draft[c.id] || 0, have = owned[c.id] || 0, max = c.max_per_deck;
        return `<div class="crow"><img src="${esc(imgOf(c))}" alt=""><div class="cname"><b>${esc(c.name)}</b> ${tagOf(c.rarity)}${c.suspended ? ' <span class="tag red">suspendue</span>' : ''}<br><span class="note">${esc(c.text || '')}</span><br><span class="note">${esc(D.CATEGORY_LABEL[D.categoryOf(c.kind)] || '')}${c.series ? ' · série ' + esc(((st.data.series || []).find((x) => x.id === c.series) || {}).name || c.series) : ''} · possédées : ${have}${max != null ? ` · max ${max} par deck` : ''}</span></div>
          <div class="step"><button data-dec="${esc(c.id)}" ${n <= 0 ? 'disabled' : ''}>−</button><b>${n}</b><button data-inc="${esc(c.id)}" ${n >= have || (max != null && n >= max) ? 'disabled' : ''}>+</button></div></div>`;
      }).join('');
      const saved = st.data.decks.find((d) => d.slot === st.slot), active = st.data.active, isActive = st.slot === active;
      const hardErr = res.errors.some((e) => /maximum par deck|Tu n'as que|Carte inconnue|Quantité/.test(e));
      const changed = !sameDeck(st.draft, saved.cards); const savedRes = D.validateDeck(saved.cards, map, owned, r);
      const bar = `<div class="chips decks">${st.data.decks.map((d) => `<button class="chip${d.slot === st.slot ? ' on' : ''}" data-slot="${d.slot}">${d.slot === st.data.active ? '⭐ ' : ''}${esc(d.name)}</button>`).join('')}</div>
        <div class="sortrow"><label for="dname">Nom</label><input id="dname" maxlength="20" value="${esc(saved.name)}"><button data-a="rename" ${st.busy ? 'disabled' : ''}>Renommer</button></div>`;
      const sticky = `<div class="deckbar${res.ok ? ' ok' : ''}"><b class="count">${k.total}/${r.SIZE}</b><span class="dstate">${changed ? 'non enregistré' : isActive ? '⭐ équipé' : 'enregistré'}</span><button data-a="resetdeck" ${changed ? '' : 'disabled'}>Annuler</button><button class="big" data-a="savedeck" ${(res.ok || (!isActive && !hardErr)) && changed && !st.busy ? '' : 'disabled'}>Enregistrer</button></div>`;
      return `${bar}${sticky}<div class="panel"><h2>Deck : ${k.total}/${r.SIZE} cartes</h2>
        <ul class="checks">${chk(k.total === r.SIZE, `${k.total}/${r.SIZE} cartes`)}${Object.keys(r.MIN).map((kd) => chk(k.kinds[kd] >= r.MIN[kd], `${D.KIND_LABEL[kd]} : ${k.kinds[kd]} (minimum ${r.MIN[kd]})`)).join('')}
        ${chk(k.gray >= r.MIN_GRAY_FACTORY, `usines grises : ${k.gray} (minimum ${r.MIN_GRAY_FACTORY})`)}
        ${Object.keys(r.OBJECT_CAPS).filter((rar) => (res.objRar[rar] || 0) > 0 || rar === 'classique' || rar === 'rare').map((rar) => chk((res.objRar[rar] || 0) <= r.OBJECT_CAPS[rar], `objets ${(D.RARITY_LABEL[rar] || rar).toLowerCase()}s : ${res.objRar[rar] || 0} (maximum ${r.OBJECT_CAPS[rar]})`)).join('')}
        ${Object.keys(r.CAPS).map((rar) => chk((k.rar[rar] || 0) <= r.CAPS[rar], `${D.RARITY_LABEL[rar]} : ${k.rar[rar] || 0} (maximum ${r.CAPS[rar]})`)).join('')}</ul>
        ${res.errors.filter((e) => /maximum par deck|Tu n'as que|Carte inconnue|Quantité/.test(e)).map((e) => `<p class="err">${esc(e)}</p>`).join('')}
        ${!isActive ? `<button class="big wide" data-a="equip" ${savedRes.ok && !changed && !st.busy ? '' : 'disabled'}>Équiper ce deck pour jouer</button>${!savedRes.ok ? '<p class="note">Ce deck n\'est pas complet : tu peux l\'enregistrer en brouillon, mais il faudra le compléter pour l\'équiper.</p>' : changed ? '<p class="note">Enregistre d\'abord tes changements.</p>' : ''}` : (!res.ok && !changed ? '<p class="note">Ton deck équipé n\'est plus valide : corrige-le pour jouer en ligne.</p>' : '<p class="note">⭐ C\'est ton deck équipé : il sera utilisé pour tes parties.</p>')}</div>
        <p class="note">Pendant une partie, ton deck et celui de ton adversaire sont mélangés. Un recolor compte comme la carte classique qu'il remplace.</p>${filterBar('deck')}${list || '<p class="note panel">Aucune carte ne correspond à ces filtres.</p>'}`;
    }
    function collectionTab() {
      const map = cardsMap(), owned = st.data.owned, base = baseCopies(), econ = st.data.economy;
      const cols = st.data.collections.filter((c) => c.is_base || c.released);
      const inCol = (cid) => new Set(st.data.links.filter((l) => l.collection_id === cid && l.copies > 0).map((l) => l.card_id));
      const colSets = Object.fromEntries(cols.map((c) => [c.id, inCol(c.id)]));
      const visible = (c) => !c.suspended || (owned[c.id] || 0) > 0;
      let pool = st.data.cards.filter(visible);
      if (st.colF !== 'all' && colSets[st.colF]) pool = pool.filter((c) => colSets[st.colF].has(c.id));
      const prog = (cs) => { const arr = [...cs].filter((id) => map[id] && visible(map[id])); const got = arr.filter((id) => (owned[id] || 0) > 0).length; return { got, total: arr.length }; };
      const seriesList = st.data.series || []; const serName = (id) => ((seriesList.find((x) => x.id === id) || {}).name) || id;
      const list = applyFilters(pool, 'collection');
      const pr = st.colF !== 'all' && colSets[st.colF] ? prog(colSets[st.colF]) : prog(new Set(pool.map((c) => c.id)));
      const pct = pr.total ? Math.round((100 * pr.got) / pr.total) : 0;
      const grid = list.map((c) => {
        const n = owned[c.id] || 0;
        return n > 0
          ? `<button class="cell rar-${esc(c.rarity)}${st.sel === c.id ? ' sel' : ''}" data-sel="${esc(c.id)}" aria-label="${esc(c.name)}, ${n} exemplaire${n > 1 ? 's' : ''}"><img src="${esc(imgOf(c))}" alt=""><i class="dot"></i><b class="qty">×${n}</b></button>`
          : `<button class="cell locked rar-${esc(c.rarity)}${st.sel === c.id ? ' sel' : ''}" data-sel="${esc(c.id)}" aria-label="${esc(c.name)} (non débloquée)"><img src="${esc(imgOf(c))}" alt=""><i class="dot"></i><svg class="lock" width="34" height="34" viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><rect x="7" y="15" width="20" height="14" rx="3" fill="#fff6dc"/><path d="M11 15v-4a6 6 0 0112 0v4"/></svg></button>`;
      }).join('');
      let detail = '';
      const sc = st.sel && map[st.sel];
      if (sc) {
        const have = owned[sc.id] || 0, extra = have - (base[sc.id] || 0), val = D.recycleValue(sc.rarity, econ);
        const kd = (D.CATEGORY_LABEL[D.categoryOf(sc.kind)] || '') + (sc.series ? ` · série ${serName(sc.series)}` : '');
        detail = `<div class="panel detail"><img src="${esc(imgOf(sc))}" alt="" class="${have ? '' : 'gray'}"><div><b>${esc(sc.name)}</b> ${tagOf(sc.rarity)} <span class="note">${esc(kd)}</span><p class="desc">${esc(sc.text || 'Pas de description.')}</p>${have ? `<span class="note">${have} exemplaire${have > 1 ? 's' : ''}${extra > 0 ? ` · ${extra} en plus du deck de base` : ' · cartes du deck de base : gardées'}</span><br>${extra > 0 ? `<button data-recycle="${esc(sc.id)}" ${st.busy ? 'disabled' : ''}>Recycler 1 → +${val} 🍗</button>` : ''}` : '<span class="note">🔒 Pas encore débloquée : tu peux l\'obtenir dans les boosters.</span>'}</div></div>`;
      }
      return `<div class="panel progress"><div class="row2"><b>${st.colF === 'all' ? 'Toutes les collections' : esc((cols.find((c) => c.id === st.colF) || {}).name)}</b><span style="text-align:right"><b>${pr.got} / ${pr.total}</b> débloquées</span></div><div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div></div>
        ${filterBar('collection')}
        <p class="note">Les cartes grisées avec un cadenas ne sont pas encore débloquées. Touche une carte pour voir les détails.</p>${detail}
        <div class="cgrid">${grid || '<p class="note">Aucune carte.</p>'}</div>`;
    }
    const packImg = (c) => `<img class="pack" src="${esc(c.image || `assets/boosters/${c.id}.png`)}" alt="" onerror="this.outerHTML='<span class=&quot;gift&quot;>🎁</span>'">`;
    function boostersTab() {
      const map = cardsMap(), mine = st.data.boosters || {};
      const cols = st.data.collections.filter((c) => !c.is_base && c.released).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
      if (!cols.length) return '<p class="note">Aucun booster n\'existe pour le moment.</p>';
      const total = Object.values(mine).reduce((s, n) => s + n, 0);
      const have = cols.filter((c) => mine[c.id] > 0);
      const nOf = (c) => st.data.links.filter((l) => l.collection_id === c.id && l.copies > 0 && map[l.card_id]).length;
      const own = have.length
        ? have.map((c) => `<div class="panel row2"><span class="packrow">${packImg(c)}<span><b>${esc(c.name)}</b><br><span class="note">${c.cards_per_pack} cartes par booster</span></span></span><span><b>× ${mine[c.id]}</b> <button class="big" data-open="${esc(c.id)}" ${st.busy ? 'disabled' : ''}>Ouvrir</button></span></div>`).join('')
        : '<p class="note panel">Tu n\'as aucun booster pour le moment. Tu peux en acheter dans la boutique.</p>';
      const all = cols.map((c, i) => `<div class="panel"><div class="packrow">${packImg(c)}<div><h3>${esc(c.name)} ${i === 0 ? '<span class="tag green">la plus récente</span>' : ''} ${c.purchasable ? '<span class="tag blue">en vente</span>' : '<span class="tag">plus en vente</span>'}</h3>
          <p class="note">${esc(c.description || '')}${c.description ? '<br>' : ''}${c.cards_per_pack} cartes par booster · ${nOf(c)} cartes possibles · la dernière peut être spéciale${mine[c.id] ? ` · tu en as ${mine[c.id]}` : ''}</p>
          ${c.purchasable && onShop ? `<button data-a="shop">Voir en boutique</button>` : ''}</div></div></div>`).join('');
      return `<h2>Mes boosters ${total ? `(${total})` : ''}</h2>${own}<h2>Tous les boosters</h2><p class="note">Ceux qui existent ou ont existé. Les achats se font dans la boutique.</p>${all}`;
    }
    // ---------- ouverture d'un booster : le paquet tremble, se déchire, puis les cartes se retournent ----------
    const snd = (n) => { try { window.PPAudio && window.PPAudio.sfx(n); } catch (e) { /* le son ne doit jamais gêner */ } };
    const calm = () => { try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } };
    let revealTimer = null;
    function startReveal(colId, cards) {
      clearTimeout(revealTimer); const token = (st.reveal = { col: colId, cards, stage: calm() ? 'cards' : 'pack', flipped: new Set(), token: Math.random() }).token;
      if (st.reveal.stage === 'pack') { snd('booster'); revealTimer = setTimeout(() => { if (st.reveal && st.reveal.token === token) toCards(); }, 1900); }
      else autoFlip(token);
    }
    function toCards() { if (!st.reveal || st.reveal.stage === 'cards') return; st.reveal.stage = 'cards'; render(); autoFlip(st.reveal.token); }
    function flip(i) {
      const r = st.reveal; if (!r || r.flipped.has(i)) return; r.flipped.add(i); snd('click');
      const el = root.querySelector(`[data-flip="${i}"]`); if (el) el.classList.add('flipped');
      const done = root.querySelector('#revealdone'); if (done) done.classList.toggle('ready', r.flipped.size >= r.cards.length);
      const all = root.querySelector('[data-a="flipall"]'); if (all) all.hidden = r.flipped.size >= r.cards.length;
    }
    function autoFlip(token) {   // les cartes se retournent seules, une par une ; on peut aussi les toucher
      const step = (k) => { revealTimer = setTimeout(() => { const r = st.reveal; if (!r || r.token !== token) return; flip(k); if (k + 1 < r.cards.length) step(k + 1); }, k === 0 ? 700 : 650); };
      step(0);
    }
    function revealModal() {
      const r = st.reveal; if (!r) return '';
      const map = cardsMap(); const col = st.data.collections.find((c) => c.id === r.col) || { id: r.col, name: 'Booster' };
      if (r.stage === 'pack') {
        const src = esc(col.image || `assets/boosters/${col.id}.png`);
        return `<div class="overlay opening" data-a="skipopen"><div class="packstage"><div class="packwrap">
          <img class="pack half top" src="${src}" alt=""><img class="pack half bottom" src="${src}" alt="" onerror="this.closest('.packwrap').classList.add('nopic')"><span class="packfallback">🎁</span><span class="burst"></span></div><p class="note" style="color:#fff">Touche pour passer</p></div></div>`;
      }
      return `<div class="overlay"><div class="modal revealed"><h2>🎉 ${esc(col.name)}</h2><div class="row big">${r.cards.map((id, i) => { const c = map[id] || { id, name: id, rarity: 'classique' };
        return `<div class="flipcard ${c.rarity === 'speciale' ? 'special' : ''} ${r.flipped.has(i) ? 'flipped' : ''}" data-flip="${i}" role="button" tabindex="0" aria-label="Carte ${i + 1}"><div class="flipin"><div class="face back"><img src="assets/cards/dos.png" alt=""></div>
          <div class="face front"><img src="${esc(imgOf(c))}" alt="${esc(c.name)}"><span class="cap">${esc(c.name)}<br>${tagOf(c.rarity)}</span></div></div></div>`; }).join('')}</div>
        <button data-a="flipall" ${r.flipped.size >= r.cards.length ? 'hidden' : ''}>Tout retourner</button>
        <button class="big ${r.flipped.size >= r.cards.length ? 'ready' : ''}" id="revealdone" data-a="closereveal">Super !</button></div></div>`;
    }
    function render() {
      if (!st.data) { root.innerHTML = `<div class="page"><button class="ghost" data-a="back" style="align-self:flex-start">‹ Menu</button><h1>Collection</h1><p class="${st.ok ? 'note' : 'err'}">${esc(st.msg || 'Chargement…')}</p></div>`; return; }
      const T = { deck: 'Mon deck', collection: 'Mes cartes', boosters: 'Boosters' };
      root.innerHTML = `<div class="page"><button class="ghost" data-a="back" style="align-self:flex-start">‹ Menu</button><h1>Collection</h1>${header()}
        <div class="tabs">${Object.entries(T).map(([k, n]) => `<button data-tab="${k}" class="${st.tab === k ? 'active' : ''}">${n}</button>`).join('')}</div>
        <p class="${st.ok ? 'okmsg' : 'err'}">${esc(st.msg)}</p>${{ deck: deckTab, collection: collectionTab, boosters: boostersTab }[st.tab]()}</div>${sheetHtml()}${revealModal()}`;
      const qi = root.querySelector('#q'); if (qi && st.qFocus) { qi.focus(); qi.setSelectionRange(qi.value.length, qi.value.length); }
    }
    async function act(fn) {
      st.busy = true; render();
      try { return await fn(); } finally { st.busy = false; }
    }

    root.onclick = async (e) => {
      const fc = e.target.closest('[data-flip]'); if (fc && st.reveal) return flip(+fc.dataset.flip);
      if (e.target.closest('[data-a="skipopen"]') && st.reveal && st.reveal.stage === 'pack') { clearTimeout(revealTimer); return toCards(); }
      const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
      if (d.a === 'back') { if (dirty() && !(await window.PPUI.confirm('Ton deck a des changements non enregistrés. Quitter quand même ?', { ok: 'Quitter', cancel: 'Rester' }))) return; return onBack(); }
      if (d.tab) { st.tab = d.tab; st.msg = ''; st.sheet = false; return render(); }
      if (d.slot) { if (+d.slot !== st.slot && dirty() && !(await window.PPUI.confirm('Ce deck a des changements non enregistrés. Les garder en brouillon et changer de deck ?\n(Ils restent visibles tant que tu ne quittes pas cet écran.)', { ok: 'Changer de deck', cancel: 'Rester' }))) return; st.slot = +d.slot; st.touched = true; st.msg = ''; return render(); }
      if (d.a === 'sheet') { st.sheet = true; return render(); }
      if (d.a === 'closesheet') { if (e.target.closest('.sheet') && !b.dataset.a) return; st.sheet = false; return render(); }
      if (d.a === 'dir') { const s = st.sort[st.tab]; s.dir = s.dir === 'asc' ? 'desc' : 'asc'; return render(); }
      if (d.clear) { const all = d.clear === 'all'; if (all || d.clear === 'col') st.colF = 'all'; if (all || d.clear === 'rar') st.rarF = 'all'; if (all || d.clear === 'cat') st.catF = 'all'; if (all || d.clear === 'ser') st.serF = 'all'; if (all || d.clear === 'own') st.ownF = 'all'; if (all) st.q = ''; return render(); }
      if (d.col) { st.colF = d.col; return render(); }
      if (d.rar) { st.rarF = d.rar; return render(); }
      if (d.cat) { st.catF = d.cat; return render(); }
      if (d.ser) { st.serF = d.ser; return render(); }
      if (d.own) { st.ownF = d.own; return render(); }
      if (d.sel) { st.sel = st.sel === d.sel ? null : d.sel; return render(); }
      if (d.inc) { st.draft[d.inc] = (st.draft[d.inc] || 0) + 1; st.msg = ''; return render(); }
      if (d.dec) { st.draft[d.dec] = Math.max(0, (st.draft[d.dec] || 0) - 1); if (!st.draft[d.dec]) delete st.draft[d.dec]; st.msg = ''; return render(); }
      if (d.a === 'resetdeck') { st.draft = Object.assign({}, st.data.decks.find((x) => x.slot === st.slot).cards); st.msg = ''; return render(); }
      if (d.a === 'closereveal') { clearTimeout(revealTimer); st.reveal = null; return render(); }
      if (d.a === 'flipall') { const r = st.reveal; if (r) { clearTimeout(revealTimer); r.token = Math.random(); r.cards.forEach((x, k) => flip(k)); } return; }
      if (d.a === 'shop') return onShop && onShop();
      if (d.a === 'rename') {
        const nm = (root.querySelector('#dname') || {}).value;
        const r = await act(() => S.callMatch({ op: 'rename_deck', slot: st.slot, name: nm }));
        if (!r || !r.ok) say((r && r.error) || 'Renommage impossible.', false); else say('Deck renommé.');
        return load(true);
      }
      if (d.a === 'equip') {
        const r = await act(() => S.callMatch({ op: 'equip_deck', slot: st.slot }));
        if (!r || !r.ok) say((r && r.error) || 'Impossible d\'équiper ce deck.', false); else say('Deck équipé.');
        return load(true);
      }
      if (d.a === 'savedeck') {
        const r = await act(() => S.callMatch({ op: 'save_deck', slot: st.slot, cards: st.draft }));
        if (!r || !r.ok) say((r && r.error) || 'Enregistrement impossible.', false); else say(r.valid === false ? 'Brouillon enregistré (deck incomplet).' : 'Deck enregistré.');
        return load(true);
      }
      if (d.recycle) {
        const r = await act(() => S.callMatch({ op: 'recycle', card_id: d.recycle, qty: 1 }));
        if (!r || !r.ok) say((r && r.error) || 'Recyclage impossible.', false); else { say(`+${r.gain} nuggets.`); onChanged && onChanged(); }
        return load();
      }
      if (d.open) {
        const r = await act(() => S.callMatch({ op: 'open_booster', collection_id: d.open }));
        if (!r || !r.ok) say((r && r.error) || 'Ouverture impossible.', false); else { startReveal(d.open, r.cards); say(''); onChanged && onChanged(); }
        return load();
      }
    };
    root.onchange = (e) => { if (e.target.id === 'sortby') { st.sort[st.tab].by = e.target.value; render(); } };
    root.oninput = (e) => { if (e.target.id === 'q') { st.q = e.target.value; st.qFocus = true; render(); st.qFocus = false; } };
    root.onsubmit = null;
    load();
    return { destroy() { root.onclick = root.onchange = root.oninput = null; } };
  }
  window.PPCollection = { mount };
})();
